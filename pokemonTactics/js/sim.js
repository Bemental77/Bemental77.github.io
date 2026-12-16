// pokemonTactics/js/sim.js -- the pure stage state machine: (state, command, combat) -> { state, events }.
// CORE module (CONTRACT.md section 8). Never mutates its input; throws SimError on an illegal command. Every value in State and
// in events is JSON (arrays of integers, strings, booleans, null). Combat comes in through the Combat interface (section 6);
// the only random draws are the ones combat.resolve makes through the closure handed to it, on state.rng.

import { classifyGrid } from './terrain.js';
import { reach, pathTo, shapeCells, targetsOf, spawnCells, strikes, unitById } from './reach.js';
import { turnOrder } from './turn.js';
import { wildHeld, dropDraw } from './drops.js';
// [genre:objective] begin
import { check as objectiveCheck } from './objective.js';
/** The battle rules version: 2 = the tactics-genre rules (terrain DEF/AVO, objectives) and the status layer (status.js: conditions, secondary effects, drain / recoil, status moves). The versus handshake and its saved match carry it, so two builds
 *  with different combat rules refuse each other instead of drifting OUT OF SYNC. A state with `plain: 1` plays the rules of version 1 (no terrain
 *  bonuses, no status layer): a battle saved before version 2 replays under the rules it was played with. */
// [rules:features] begin -- RULES_VERSION 3 = the version-2 rules plus a NAMED FEATURE SET (CONTRACT.md "Rule features"). A state carries the
// features it is played under (state.feat, sorted; absent = none, so every version-2 state hashes as before); a save carries them (genre.ft), the versus
// hello carries their key, and a new feature is a new name in RULE_FEATURES, never a renumbering.
export const RULES_VERSION = 3;
export const GENRE_RULES = 2;                               // a save whose genre.gr is at least this plays the genre rules (below: plain)
import { RULES_FEATURES as RF_ALL } from './rules_features.js';
export const RULE_FEATURES = RF_ALL;   // what this build plays a NEW battle under (rules_features.js, sorted): 'break' (Engage's BREAK, below), 'catch' (catch.js), 'curve' (curve.js), 'mapx' (fog.js, waves.js), 'sup' (support.js)
export const featKey = (list) => (Array.isArray(list) ? list.slice().sort().join(',') : '');
export const featOn = (s, f) => !!(s && Array.isArray(s.feat) && s.feat.indexOf(f) >= 0);
// [rules:features] end
// [genre:objective] end
// [track-b:rules] begin -- (integrated) track B's names for the one feature list above: 'sup' = supports (support.js: a ranked pair's HIT / AVO within 3 tiles)
export const rulesTag = (features = RULE_FEATURES) => featKey([...features]);
// [track-b:rules] end
// [catch] begin -- the rule feature 'catch' (catch.js): THROW and the wild flight
import { doThrow, fleeCheck } from './catch.js';
// [catch] end
import { statusDefaults, afterHit, useStatus, upkeep } from './status.js';
// [mapx:sim] begin -- Track C: reinforcements (waves.js) and fog of war (fog.js), rule feature 'mapx' (rules_features.js)
import { initReserve, arrive, pending } from './waves.js';
import { ambushCut } from './fog.js';
export { RULES_FEATURES } from './rules_features.js';
// [mapx:sim] end
import { useItem3 } from './item_use.js';                    // [items3] the ITEM action under the rule feature 'items3' (item_use.js)

export const SIM_VERSION = 1;
export const STAT_ORDER = Object.freeze(['atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva']);
export const ERROR_CODES = Object.freeze(['over', 'not-your-phase', 'no-unit', 'fainted', 'already-acted', 'already-moved', 'not-moved',
  'unreachable', 'move-off', 'no-pp', 'bad-target', 'no-targets', 'bad-command', 'no-item', 'item-off', 'full-hp',
  'not-wild', 'out-of-range', 'barred' /* [catch] */,
  'no-effect' /* [items3] */]);

export class SimError extends Error {
  constructor(code, msg) { super(msg ? code + ': ' + msg : code); this.name = 'SimError'; this.code = code; }
}

function clone(v) { return JSON.parse(JSON.stringify(v)); }

/** The engine's generator (engine_exec.js rand) on state.rng: advances it and returns (s >>> 16) % n. */
export function rand(state, n) {
  const s = (Math.imul(state.rng, 0x41C64E6D) + 0x6073) >>> 0;
  state.rng = s;
  return (s >>> 16) % n;
}

export function createState({ seed, raw, anchors, units, order = 'fe', bag = null, objective = null, plain = false, feat = null, fog = null, waves = null, dex = null, barred = null, dark = false }) {   // [genre:objective] (plain) [rules:features] (feat) [mapx:sim] (fog, waves) [catch] (dex, barred, dark)
  turnOrder(order);                                         // throws on an unknown kind
  const terrain = classifyGrid(raw);
  const us = clone(units);
  const taken = [];
  for (const side of [0, 1]) {
    const mine = us.filter((u) => u.side === side).sort((a, b) => a.slot - b.slot);
    for (const u of mine) {
      // one cell per unit, in slot order, so each unit's own standability (water) applies. Among the cells in spawnCells (BFS) order, the first
      // one with no unit directly above or below it is taken (site choice: a 32x32 follower stands on a 16x16 cell, so a unit one cell south
      // covers the one north of it); only when every candidate has such a neighbour does the plain BFS order decide.
      const got = spawnCells(terrain, u, Number.isInteger(u.anchor) && u.anchor >= 0 ? u.anchor : anchors[side], terrain.w * terrain.h, taken);   // (a unit may carry its own anchor: the campaign's trainers each start at their own ROM object)
      if (!got.length) throw new Error('createState: no spawn cell for ' + u.id);
      const stacked = (c) => taken.indexOf(c - terrain.w) >= 0 || taken.indexOf(c + terrain.w) >= 0;
      const free = got.find((c) => !stacked(c));
      u.cell = free === undefined ? got[0] : free;
      u.elev = terrain.e[u.cell];
      taken.push(u.cell);
    }
  }
  for (const u of us) {
    u.alive = true; u.moved = false; u.acted = false; u.from = -1;
    if (!u.stages) u.stages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 };
    if (u.hp === undefined) u.hp = u.maxHp;
    // (items track) a WILD unit's held item: the ROM species' common / rare slots by the Gen III rule, on the stage seed's own draw (drops.js)
    if (u.wild && !(u.item > 0)) u.item = wildHeld(u.wild, dropDraw(seed, u.slot));
    statusDefaults(u);                                      // status.js: st, sc, conf, flinch, immune, item, berry
  }
  const st = { v: SIM_VERSION, seed: seed >>> 0, rng: seed >>> 0, turn: 1, phase: 0, over: null, order, terrain, units: us };
  if (bag) st.bag = clone(bag);                              // (items track) the player's bag for this stage: the ITEM command spends from it
  // [genre:objective] begin -- the stage's objective (objective.js) lives in the state: replayed, hashed and saved with it; absent = rout
  if (objective && objective.kind && objective.kind !== 'rout') st.objective = clone(objective);
  if (plain) {                                               // a pre-version-2 save: no terrain bonuses (combat.js fxOf), and no status layer (status.js):
    st.plain = 1;                                            // the moves are what version 1 made of them (a status move, a draining or a recoil move is 'off')
    for (const u of us) for (const mv of u.moves || []) if (mv.kind === 'status' || mv.drain !== undefined || mv.recoil !== undefined) { mv.kind = 'off'; delete mv.inflict; delete mv.conf; delete mv.drain; delete mv.recoil; }
  }
  // [genre:objective] end
  if (!plain && Array.isArray(feat) && feat.length) st.feat = feat.slice().sort();   // [rules:features]
  // [mapx:sim] begin -- a fog stage's sight, and the reinforcement waves still to come (made ready as the starting foes were)
  if (fog) st.fog = { sight: Math.max(1, fog.sight | 0 || 3) };
  initReserve(st, waves, (u) => {
    if (!u.stages) u.stages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 };
    if (u.hp === undefined) u.hp = u.maxHp;
    if (u.wild && !(u.item > 0)) u.item = wildHeld(u.wild, dropDraw(seed, u.slot));
    statusDefaults(u);
    if (plain) for (const mv of u.moves || []) if (mv.kind === 'status' || mv.drain !== undefined || mv.recoil !== undefined) { mv.kind = 'off'; delete mv.inflict; delete mv.conf; delete mv.drain; delete mv.recoil; }
  });
  // [mapx:sim] end
  // [catch] begin -- the rule feature 'catch' (THROW, the wild flight): only what a throw can read is kept, and only when there is something to keep, so
  // a state without the feature is byte-identical to one built before it (its hash, its replay): the caught species among the wild units (the Repeat
  // Ball), the barred species among them (the starter families), and a dark map (the Dusk Ball).
  if (featOn(st, 'catch')) {
    const wildSp = new Set([...us, ...(st.reserve || []).map((r) => r.unit)].filter((u) => u && u.side === 1 && u.wild).map((u) => u.species));
    const pick = (list) => [...new Set((list || []).filter((sp) => Number.isInteger(sp) && wildSp.has(sp)))].sort((a, b) => a - b);
    const d = pick(dex), b = pick(barred);
    if (d.length) st.dex = d;
    if (b.length) st.barred = b;
    if (dark) st.dark = 1;
  }
  // [catch] end
  return st;
}

function needUnit(s, id) {
  const u = unitById(s, id);
  if (!u) throw new SimError('no-unit', String(id));
  if (!u.alive) throw new SimError('fainted', u.id);
  if (u.side !== s.phase) throw new SimError('not-your-phase', u.id);
  return u;
}

function clampStage(v) { return v < -6 ? -6 : v > 6 ? 6 : v; }

/** One hit of att's move `moveId` on def; emits hit (+ faint), then (status.js afterHit) the berry, the secondary effects, drain and recoil. */
function strike(s, att, def, moveId, counter, combat, events) {
  if (!att.alive) return 0;                                  // (recoil can faint the user before a spread move's later targets)
  const r = combat.resolve(att, def, moveId, (n) => rand(s, n), s);          // [genre:terrain] the state: the defender's terrain
  let dealt = r.hit ? Math.min(Math.max(0, r.damage | 0), def.hp) : 0;
  let sash = false;
  if (dealt > 0 && dealt >= def.hp && def.item > 0 && combat.itemSash && combat.itemSash(def, dealt)) { dealt = def.hp - 1; sash = true; }   // (items track) Focus Sash
  def.hp -= dealt;
  const m = att.moves.find((x) => x.id === moveId);
  events.push({ t: 'hit', unit: att.id, target: def.id, move: moveId, counter, hit: !!r.hit, crit: !!(r.hit && r.crit), roll: r.hit ? r.roll : -1,
    damage: dealt, hp: def.hp, pp: m ? m.pp : 0 });
  if (sash) { events.push({ t: 'item', unit: def.id, item: def.item, kind: 'sash', from: def.hp + dealt, hp: def.hp, consumed: true }); def.item = 0; }
  if (def.hp <= 0) {
    def.hp = 0; def.alive = false; def.cell = -1;
    def.st = 0; def.sc = 0; def.conf = 0; def.flinch = 0;
    events.push({ t: 'faint', unit: def.id });
    dropOf(s, def, att, events);
  } else if (dealt > 0) itemHook(s, def, combat.itemOnHp ? combat.itemOnHp(def) : null, 'hp', events);
  if (r.hit && m && !s.plain) afterHit(att, def, m, dealt, counter, (n) => rand(s, n), events);   // status.js: the cure berry, secondary effects, drain, recoil (none under the rules of version 1)
  return dealt;
}

/* ---- (items track) held items on the grid. The ROM-side combat.js runs the Arena engine's own item hooks (null = nothing happened); sim.js applies the
 * result and says so in events. A fake combat without these methods (the CORE rules test) leaves every item inert. ---- */
function itemHook(s, u, r, kind, events) {
  if (!r) return;
  const item = u.item, from = u.hp;
  u.hp = Math.max(0, Math.min(u.maxHp, r.hp | 0));
  events.push({ t: 'item', unit: u.id, item, kind, from, hp: u.hp, consumed: !!r.consumed });
  if (r.stages) for (const st of STAT_ORDER) if (st in r.stages) {
    const before = u.stages[st] | 0, after = clampStage(r.stages[st]);
    u.stages[st] = after;
    events.push({ t: 'stat', unit: u.id, item, stat: st, delta: after - before, stage: after });
  }
  if (r.consumed) u.item = 0;
  if (u.hp <= 0) { u.alive = false; u.cell = -1; events.push({ t: 'faint', unit: u.id }); }
}
/** A foe knocked out while carrying an item drops it into the player's loot (Fire Emblem's drop): the stage's spoils, taken at the stage's end. */
function dropOf(s, def, by, events) {
  if (def.side !== 1 || !(def.item > 0)) return;
  if (!s.loot) s.loot = [];
  s.loot.push({ item: def.item, from: def.id, by: by ? by.id : null });
  events.push({ t: 'drop', unit: def.id, item: def.item, by: by ? by.id : null });
  def.item = 0;
}
/** The ITEM command: an HP medicine from the bag on the unit itself (Fire Emblem's Vulnerary); combat.medicine says how much (0 = not a medicine). */
function useItem(s, u, cmd, combat, events) {
  const id = cmd.item;
  if (!s.bag || !Number.isInteger(id) || !((s.bag[id] | 0) > 0)) throw new SimError('no-item', u.id + ' item ' + id);
  const amount = combat.medicine ? combat.medicine(id) | 0 : 0;
  if (!(amount > 0)) throw new SimError('item-off', String(id));
  if (u.hp >= u.maxHp) throw new SimError('full-hp', u.id);
  s.bag[id] = (s.bag[id] | 0) - 1;
  if (s.bag[id] <= 0) delete s.bag[id];
  const from = u.hp;
  u.hp = Math.min(u.maxHp, u.hp + (amount >= 255 ? u.maxHp : amount));
  events.push({ t: 'use', unit: u.id, item: id, from, hp: u.hp });
}

function fight(s, u, cmd, combat, events) {
  const k = cmd.move;
  const m = u.moves[k];
  if (!m || m.kind === 'off') throw new SimError('move-off', u.id + ' move ' + k);
  if (!(m.pp > 0)) throw new SimError('no-pp', u.id + ' move ' + k);
  if (shapeCells(s, u.id, k, u.cell).indexOf(cmd.target) < 0) throw new SimError('bad-target', u.id + ' -> ' + cmd.target);
  const tids = targetsOf(s, u.id, k, u.cell, cmd.target);
  if (!tids.length) throw new SimError('no-targets', u.id + ' -> ' + cmd.target);
  m.pp -= 1;                                                 // once per use, however many targets
  if (m.kind === 'selfStat') {
    const self = m.self || {};
    for (const st of STAT_ORDER) {
      if (!(st in self)) continue;
      const before = u.stages[st] | 0;
      const after = clampStage(before + self[st]);
      u.stages[st] = after;
      events.push({ t: 'stat', unit: u.id, move: m.id, stat: st, delta: after - before, stage: after, pp: m.pp });
    }
    return;
  }
  if (m.kind === 'status') {                                 // status.js: no damage, no counter
    useStatus(u, m, tids.map((id) => unitById(s, id)), combat.accuracy ? { ...combat, accuracy: (a, d, id) => combat.accuracy(a, d, id, s) } : combat /* [genre:terrain] AVO */, (n) => rand(s, n), events);
    return;
  }
  if (m.kind === 'foeStat') {
    // the target's stages move after the move's accuracy (combat.forecast hitPct, with the accuracy/evasion stages); no damage, no counter
    const foe = m.foe || {};
    for (const tid of tids) {
      const def = unitById(s, tid);
      if (!def || !def.alive || def.side === u.side) continue;
      const pct = combat.forecast(u, def, m.id, s).hitPct;                    // [genre:terrain]
      const hit = !(pct < 100) || rand(s, 100) < pct;
      events.push({ t: 'hit', unit: u.id, target: def.id, move: m.id, counter: false, status: true, hit, crit: false, roll: -1, damage: 0, hp: def.hp, pp: m.pp });
      if (!hit) continue;
      for (const st of STAT_ORDER) {
        if (!(st in foe)) continue;
        const before = def.stages[st] | 0, after = clampStage(before + foe[st]);
        def.stages[st] = after;
        events.push({ t: 'stat', unit: def.id, by: u.id, move: m.id, stat: st, delta: after - before, stage: after, pp: m.pp });
      }
    }
    return;
  }
  let total = 0;
  for (const tid of tids) {
    const def = unitById(s, tid);
    if (!def || !def.alive) continue;
    total += strike(s, u, def, m.id, false, combat, events);
  }
  if (u.alive && total > 0 && u.item > 0 && combat.itemAfter) itemHook(s, u, combat.itemAfter(u, total), 'after', events);   // (items track) Life Orb, Shell Bell
  // FE counter: codes 1 and 6 only, from the primary target only, once, and never countered itself.
  if (m.target !== 1 && m.target !== 6) return;
  const p = unitById(s, tids[0]);
  if (!p || !p.alive || p.side === u.side || !u.alive) return;
  // [rules:break] begin -- Engage's BREAK: a super-effective hit that dealt damage to the primary target cancels its counter for this combat
  const ph = events.find((e) => e.t === 'hit' && e.target === p.id && e.unit === u.id && !e.counter);   // this command's hit on the primary
  if (breaks(s, u, p, m.id, ph ? ph.damage : 0, combat)) { events.push({ t: 'break', unit: p.id, by: u.id, move: m.id }); return; }
  // [rules:break] end
  const ids = [];
  for (let j = 0; j < p.moves.length; j++) {
    const pm = p.moves[j];
    if (pm.kind === 'damage' && pm.pp > 0 && strikes(s, p.id, j, p.cell, u.cell)) ids.push(pm.id);
  }
  if (!ids.length) return;
  const pick = combat.pickCounter(p, u, ids);
  if (pick === null || pick === undefined || ids.indexOf(pick) < 0) return;
  const pm = p.moves.find((x) => x.id === pick && x.kind === 'damage' && x.pp > 0);
  pm.pp -= 1;
  const back = strike(s, p, u, pick, true, combat, events);
  if (p.alive && back > 0 && p.item > 0 && combat.itemAfter) itemHook(s, p, combat.itemAfter(p, back), 'after', events);
}

// [rules:break] begin
/** Does att's hit with moveId (dealt = the damage it did) BREAK def (feature 'break'): super effective by the ROM type chart (combat.typeMult, UQ4.12,
 *  above 0x1000) and at least 1 HP dealt. A combat with no typeMult (the CORE fake) never breaks. */
export function breaks(s, att, def, moveId, dealt, combat) {
  return featOn(s, 'break') && dealt > 0 && !!combat.typeMult && combat.typeMult(att, def, moveId) > 0x1000;
}
// [rules:break] end

export function step(state, command, combat) {
  const s = clone(state);
  const events = [];
  if (s.over) throw new SimError('over');
  const order = turnOrder(s.order || 'fe');
  const cmd = command || {};
  switch (cmd.t) {
    case 'move': {
      const u = needUnit(s, cmd.unit);
      if (u.acted) throw new SimError('already-acted', u.id);
      if (u.moved) throw new SimError('already-moved', u.id);
      const r = reach(s, u.id);
      if (r.stops.indexOf(cmd.to) < 0) throw new SimError('unreachable', u.id + ' -> ' + cmd.to);
      const from = u.cell;
      // [mapx:sim] begin -- fog: a walk into a foe the player could not see stops on the cell before it (the ambush); that move cannot be cancelled
      delete u.amb;
      const amb = s.fog ? ambushCut(s, u, pathTo(r, cmd.to)) : null;
      if (amb) { u.from = from; u.cell = amb.to; u.elev = s.terrain.e[amb.to]; u.moved = true; u.amb = 1; events.push({ t: 'move', unit: u.id, from, to: amb.to, path: amb.path, ambush: amb.foe }); break; }
      // [mapx:sim] end
      u.from = from; u.cell = cmd.to; u.elev = s.terrain.e[cmd.to]; u.moved = true;
      events.push({ t: 'move', unit: u.id, from, to: cmd.to, path: pathTo(r, cmd.to) });
      break;
    }
    case 'cancel': {
      const u = needUnit(s, cmd.unit);
      if (u.acted) throw new SimError('already-acted', u.id);
      if (!u.moved) throw new SimError('not-moved', u.id);
      if (u.amb) throw new SimError('already-moved', u.id + ' (ambushed)');   // [mapx:sim]
      u.cell = u.from; u.elev = s.terrain.e[u.cell]; u.moved = false; u.from = -1;
      events.push({ t: 'cancel', unit: u.id, to: u.cell });
      break;
    }
    case 'fight': {
      const u = needUnit(s, cmd.unit);
      if (u.acted) throw new SimError('already-acted', u.id);
      fight(s, u, cmd, combat, events);
      u.acted = true;
      break;
    }
    case 'item': {                                           // (items track) a bag medicine, the unit's action
      const u = needUnit(s, cmd.unit);
      if (u.acted) throw new SimError('already-acted', u.id);
      if (featOn(s, 'items3')) useItem3(s, u, cmd, combat, events, (c, m) => { throw new SimError(c, m); }); else useItem(s, u, cmd, combat, events);   // [items3]
      u.acted = true;
      break;
    }
    // [catch] begin -- THROW (the rule feature 'catch' only): a Poke Ball from the bag at a wild Pokemon 1..2 cells away (catch.js); the unit's action
    case 'throw': {
      if (!featOn(s, 'catch')) throw new SimError('bad-command', 'throw');   // [catch] a battle played without the feature has no THROW
      const u = needUnit(s, cmd.unit);
      if (u.acted) throw new SimError('already-acted', u.id);
      doThrow(s, u, cmd, combat, (n) => rand(s, n), events, SimError);
      u.acted = true;
      break;
    }
    // [catch] end
    case 'wait': {
      const u = needUnit(s, cmd.unit);
      if (u.acted) throw new SimError('already-acted', u.id);
      u.acted = true;
      events.push({ t: 'wait', unit: u.id });
      break;
    }
    case 'end': {
      for (const u of s.units) {
        if (!order.canAct(s, u.id)) continue;
        u.acted = true;
        events.push({ t: 'wait', unit: u.id });
      }
      break;
    }
    default:
      throw new SimError('bad-command', String(cmd.t));
  }
  // win / lose after the whole exchange (counter included); player victory first
  const alive = [0, 0];
  for (const u of s.units) if (u.alive) alive[u.side]++;
  // [genre:objective] begin -- boss / seize decide before the rout (objective.js); the loss when every unit of yours is down stays below
  const ob = alive[0] > 0 ? objectiveCheck(s, 'cmd') : null;
  if (ob) s.over = { winner: ob.winner };
  // [genre:objective] end
  if (s.over) { /* decided by the objective */ } else if (alive[1] === 0 && !pending(s) /* [mapx:sim] foes still to come */) s.over = { winner: 0 };
  else if (alive[0] === 0) s.over = { winner: 1 };
  if (s.over) { events.push({ t: 'over', winner: s.over.winner }); return { state: s, events }; }
  if (order.phaseOver(s)) {
    const nx = order.advance(s);
    s.phase = nx.phase; s.turn = nx.turn;
    for (const u of s.units) if (u.side === s.phase) { u.moved = false; u.acted = false; u.from = -1; }
    events.push({ t: 'phase', side: s.phase, turn: s.turn });
    arrive(s, events);                                       // [mapx:sim] the reinforcements due this enemy phase
    upkeepLoop(s, order, combat, events);
  }
  return { state: s, events };
}

/** status.js upkeep for the side whose phase just began; a side none of whose units may act passes straight on (bounded). Under the rules of
 *  version 1 (state.plain) there is no status layer: the turn-start items only, as that version played. */
function upkeepLoop(s, order, combat, events) {
  for (let guard = 0; guard < 8; guard++) {
    if (featOn(s, 'catch') && s.phase === 1) fleeCheck(s, (n) => rand(s, n), events);   // [catch] a wild Pokemon at 1/4 HP or less, unpinned, flees (catch.js)
    // (items track) the new phase's units' turn-start items (Leftovers, Black Sludge), in unit order, then status.js upkeep
    if (combat && combat.itemTurn) for (const u of s.units) if (u.side === s.phase && u.alive && u.item > 0) itemHook(s, u, combat.itemTurn(u), 'turn', events);
    if (!s.plain) upkeep(s, s.phase, combat, (n) => rand(s, n), events);
    const has = (side) => s.units.some((x) => x.alive && x.side === side) || (side === 1 && pending(s) > 0);   // [mapx:sim] (foes still to come)
    const w = !has(1) ? 0 : !has(0) ? 1 : -1;
    if (w >= 0) { s.over = { winner: w }; events.push({ t: 'over', winner: w }); return; }
    // [genre:objective] begin -- defend / survive decide when a phase passes (objective.js)
    const obp = objectiveCheck(s, 'phase');
    if (obp) { s.over = { winner: obp.winner }; events.push({ t: 'over', winner: s.over.winner }); return; }
    // [genre:objective] end
    if (!order.phaseOver(s)) return;
    const nx = order.advance(s);
    s.phase = nx.phase; s.turn = nx.turn;
    for (const x of s.units) if (x.side === s.phase) { x.moved = false; x.acted = false; x.from = -1; }
    events.push({ t: 'phase', side: s.phase, turn: s.turn });
    arrive(s, events);                                       // [mapx:sim]
  }
}

/** JSON.stringify with object keys sorted recursively; arrays keep their order. */
export function canonicalJSON(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map((x) => (x === undefined ? 'null' : canonicalJSON(x))).join(',') + ']';
  const keys = Object.keys(v).filter((k) => v[k] !== undefined).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJSON(v[k])).join(',') + '}';
}

/** FNV-1a 32 over the UTF-16 code units of a string -> 8 lowercase hex. */
export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

export function hash(state) { return fnv1a(canonicalJSON(state)); }

/** createState, then step for each command (enemy-phase commands included; the AI is not re-run). */
export function replay({ seed, raw, anchors, units, commands, order, bag = null, objective = null, plain = false, feat = null, fog = null, waves = null, dex = null, barred = null, dark = false }, combat) {   // [mapx:sim] (fog, waves) [catch] (dex, barred, dark)
  let state = createState({ seed, raw, anchors, units, order, bag, objective, plain, feat, fog, waves, dex, barred, dark });   // [rules:features] (feat)   // [genre:objective] (objective) [catch]
  const events = [];
  for (const c of commands || []) {
    const r = step(state, c, combat);
    state = r.state;
    for (const e of r.events) events.push(e);
  }
  return { state, events, hash: hash(state) };
}
