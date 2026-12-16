// pokemonTactics/js/sim.js -- the pure stage state machine: (state, command, combat) -> { state, events }.
// CORE module (CONTRACT.md section 8). Never mutates its input; throws SimError on an illegal command. Every value in State and
// in events is JSON (arrays of integers, strings, booleans, null). Combat comes in through the Combat interface (section 6);
// the only random draws are the ones combat.resolve makes through the closure handed to it, on state.rng.

import { classifyGrid } from './terrain.js';
import { reach, pathTo, shapeCells, targetsOf, spawnCells, strikes, unitById, movOf, canterOf } from './reach.js';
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
// [act] begin -- the rule feature 'act' (tfix-1's rules, RULES.md): act-then-move and Canter, Speed (follow-up hits, MOV from Speed stages), counters
// that respect sleep / freeze / flinch / paralysis / confusion, the ROM abilities on the grid, per-move ranges, and a grid version of every multi-strike,
// charge, recharge, rampage, crash, self-KO, delayed, first-turn, OHKO and chain move plus Recover-type heals, Protect / Detect / Endure and the screens.
// It was written as a RULES_VERSION 3 on a base where 3 did not exist yet; on the integrated build version 3 is the feature set, so it is the FEATURE
// 'act' instead: a battle saved before it (its feature list has no 'act') resumes under the rules it was played with.
import { actOn } from './rules_features.js';
export { actOn };
// [act] end
import { statusDefaults, afterHit, useStatus, upkeep, setStatus, confuse, counterBlock, doubles, ST } from './status.js';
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
    for (const u of us) for (const mv of u.moves || []) if (mv.kind === 'status' || mv.drain !== undefined || mv.recoil !== undefined || mv.gk || mv.sx || mv.target === 5) { mv.kind = 'off'; delete mv.inflict; delete mv.conf; delete mv.drain; delete mv.recoil; }
    // (rules version 3 move kinds -- gk, sx -- were 'off' in version 1)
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
  // [act] begin -- a battle played WITHOUT the rule feature 'act' (saved before it, or a version-1 plain one): its moves and immunities are what
  // they were before those rules (units.js: the old 'off' list, no grid kinds, no self heals / guards, a random-foe move off, no ability blocks)
  const legacy = !actOn(st);
  for (const u of [...us, ...(st.reserve || []).map((r) => r.unit)]) {
    if (!u || typeof u !== 'object') continue;
    if (legacy) legacyMoves(u);
    delete u.immune0;
    for (const mv of u.moves || []) delete mv.rnd;
  }
  // [act] end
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

/** [act] One unit as the rules before the feature 'act' built it (units.js before rules 3): the old 'off' kinds; a grid kind that was a plain hit stays
 *  one (no gk); a self heal / guard / screen (sx) and a random-foe move were 'off'; only its types block statuses. */
const LEGACY_OFF_GK = ['semiinvuln', 'solarbeam', 'twoturn', 'crash', 'mindblown', 'skydrop', 'futuresight', 'uturn', 'finalgambit', 'triplekick', 'popbomb', 'multihit', 'selfko', 'recharge', 'rampage'];
function legacyMoves(u) {
  for (const mv of u.moves || []) {
    if (mv.sx || mv.rnd || (mv.gk && LEGACY_OFF_GK.includes(mv.gk))) { mv.kind = 'off'; mv.self = null; delete mv.sx; delete mv.frac; delete mv.screen; }
    delete mv.gk; delete mv.hits; delete mv.sound;
  }
  if (Array.isArray(u.immune0)) u.immune = u.immune0.slice();
  delete u.ability; delete u.abilityId;                     // (the ROM ability is read on the grid only under 'act')
}

function needUnit(s, id) {
  const u = unitById(s, id);
  if (!u) throw new SimError('no-unit', String(id));
  if (!u.alive) throw new SimError('fainted', u.id);
  if (u.side !== s.phase) throw new SimError('not-your-phase', u.id);
  return u;
}

function clampStage(v) { return v < -6 ? -6 : v > 6 ? 6 : v; }

/** One hit of att's move `moveId` on def; emits hit (+ faint), then (status.js afterHit) the berry, the secondary effects, drain and recoil.
 *  Rules version 3 (a state that is not plain) adds, in this order: the target's ability immunity (no damage; an absorber heals or boosts), Endure /
 *  Sturdy (a hit that would knock it out from full HP leaves 1), the ability flags of afterHit (Shield Dust, Inner Focus, Serene Grace, Rock Head),
 *  the target's hit reaction (Static, Poison Point, Flame Body, Rough Skin ...), and the chain of Rollout / Fury Cutter. `o.hit` = the strike index
 *  of a multi-strike move; `o.later` = Future Sight: the damage is rolled now and kept for later (returns it, nothing changes now). */
function strike(s, att, def, moveId, counter, combat, events, o = null) {
  if (!att.alive) return 0;                                  // (recoil can faint the user before a spread move's later targets)
  const v3 = actOn(s);
  const R = (n) => rand(s, n);
  const r = v3 ? combat.resolve(att, def, moveId, R, s, o) : combat.resolve(att, def, moveId, R, s);          // [genre:terrain] the state: the defender's terrain
  const m = att.moves.find((x) => x.id === moveId);
  if (v3 && r.immune) {
    events.push({ t: 'hit', unit: att.id, target: def.id, move: moveId, counter, hit: true, crit: false, roll: -1, damage: 0, hp: def.hp, pp: m ? m.pp : 0, status: true, immune: r.immune });
    events.push({ t: 'fail', unit: def.id, why: 'immune', st: -1 });
    const ab = r.absorb;
    if (ab) {
      if (ab.hp > def.hp) { const n = ab.hp - def.hp; def.hp = ab.hp; events.push({ t: 'heal', unit: def.id, why: 'ability', amount: n, hp: def.hp }); }
      if (ab.stages) for (const st of STAT_ORDER) if (st in ab.stages) { const before = def.stages[st] | 0, after = clampStage(ab.stages[st]); def.stages[st] = after; events.push({ t: 'stat', unit: def.id, stat: st, delta: after - before, stage: after, want: after - before }); }
      if (ab.ff) def.ff = 1;
    }
    if (m && (m.gk === 'rollout' || m.gk === 'furycutter')) att.chain = null;
    return 0;
  }
  if (v3 && r.heal > 0) {                                     // Present's heal
    const n = Math.min(def.maxHp - def.hp, r.heal);
    events.push({ t: 'hit', unit: att.id, target: def.id, move: moveId, counter, hit: true, crit: false, roll: -1, damage: 0, hp: def.hp, pp: m ? m.pp : 0, status: true });
    if (n > 0) { def.hp += n; events.push({ t: 'heal', unit: def.id, why: 'move', amount: n, hp: def.hp }); }
    return 0;
  }
  let dealt = r.hit ? Math.min(Math.max(0, r.damage | 0), def.hp) : 0;
  if (o && o.later) {                                         // Future Sight: rolled now, lands at the start of the user's side's next phase
    if (!s.later) s.later = [];
    if (r.hit) s.later.push({ by: att.id, target: def.id, move: moveId, side: att.side, damage: Math.max(0, r.damage | 0), crit: !!r.crit });
    events.push({ t: 'smove', unit: att.id, target: def.id, move: moveId, pp: m ? m.pp : 0, later: true });
    if (!r.hit) events.push({ t: 'miss', unit: att.id, target: def.id });
    return 0;
  }
  let sash = false, held = '';
  const flags = v3 && combat.abilityFlags ? combat.abilityFlags(att, def) : null;
  if (dealt > 0 && dealt >= def.hp && def.item > 0 && combat.itemSash && combat.itemSash(def, dealt)) { dealt = def.hp - 1; sash = true; }   // (items track) Focus Sash
  else if (v3 && dealt > 0 && dealt >= def.hp && def.guard === 'endure') { dealt = def.hp - 1; held = 'endure'; }
  else if (v3 && dealt > 0 && dealt >= def.hp && def.hp === def.maxHp && def.hp > 1 && flags && flags.sturdy) { dealt = def.hp - 1; held = 'sturdy'; }
  def.hp -= dealt;
  events.push({ t: 'hit', unit: att.id, target: def.id, move: moveId, counter, hit: !!r.hit, crit: !!(r.hit && r.crit), roll: r.hit ? r.roll : -1,
    damage: dealt, hp: def.hp, pp: m ? m.pp : 0 });
  if (held) events.push({ t: 'endure', unit: def.id, why: held });
  if (sash) { events.push({ t: 'item', unit: def.id, item: def.item, kind: 'sash', from: def.hp + dealt, hp: def.hp, consumed: true }); def.item = 0; }
  if (v3 && dealt > 0) def.hurt = 1;                          // (Focus Punch: it took damage since its own phase)
  if (def.hp <= 0) {
    def.hp = 0; def.alive = false; def.cell = -1;
    def.st = 0; def.sc = 0; def.conf = 0; def.flinch = 0;
    events.push({ t: 'faint', unit: def.id });
    dropOf(s, def, att, events);
  } else if (dealt > 0) itemHook(s, def, combat.itemOnHp ? combat.itemOnHp(def) : null, 'hp', events);
  if (r.hit && m && !s.plain) afterHit(att, def, m, dealt, counter, R, events, flags);   // status.js: the cure berry, secondary effects, drain, recoil (none under the rules of version 1)
  if (v3 && r.hit && dealt > 0 && combat.onHit && att.alive) reaction(s, att, def, combat.onHit(att, def, moveId, dealt, R), events);
  if (v3 && m && (m.gk === 'rollout' || m.gk === 'furycutter')) {
    if (!r.hit) att.chain = null;
    else { const n = (att.chain && att.chain.mv === moveId ? att.chain.n | 0 : 0) + 1; att.chain = m.gk === 'rollout' && n >= 5 ? null : { mv: moveId, n: Math.min(n, m.gk === 'rollout' ? 4 : 2) }; }   // (the engine's power: x2 per use, Rollout 5 uses, Fury Cutter x4 at most)
  }
  return dealt;
}

/** (rules version 3) what the defender's hit-reaction ability did (combat.onHit: the engine's own hook): a status on the attacker (through status.js
 *  setStatus, so the grid's immunities and sleep length apply), HP lost by it (Rough Skin), stat stages on either. */
function reaction(s, att, def, r, events) {
  if (!r) return;
  const R = (n) => rand(s, n);
  if (r.att) {
    if (r.att.st && !att.st && att.alive) setStatus(att, r.att.st, R, events, def.id);
    if (Number.isInteger(r.att.hp) && r.att.hp < att.hp && att.alive) {
      const d = att.hp - r.att.hp;
      att.hp = r.att.hp;
      events.push({ t: 'recoil', unit: att.id, damage: d, hp: att.hp, by: def.id, why: 'ability' });
      if (att.hp <= 0) { att.hp = 0; att.alive = false; att.cell = -1; att.st = 0; att.sc = 0; att.conf = 0; att.flinch = 0; events.push({ t: 'faint', unit: att.id }); }
    }
    if (r.att.stages && att.alive) for (const st of STAT_ORDER) if (st in r.att.stages) { const before = att.stages[st] | 0, after = clampStage(r.att.stages[st]); att.stages[st] = after; events.push({ t: 'stat', unit: att.id, by: def.id, stat: st, delta: after - before, stage: after, want: after - before }); }
  }
  if (r.def && r.def.stages && def.alive) for (const st of STAT_ORDER) if (st in r.def.stages) { const before = def.stages[st] | 0, after = clampStage(r.def.stages[st]); def.stages[st] = after; events.push({ t: 'stat', unit: def.id, stat: st, delta: after - before, stage: after, want: after - before }); }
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

/** (rules version 3) a self-targeted status move with an `sx` (units.js SELF_FX): heal, Rest, Protect / Detect, Endure, a screen. */
function selfFx(s, u, m, events) {
  events.push({ t: 'self', unit: u.id, move: m.id, pp: m.pp, sx: m.sx });
  if (m.sx === 'heal' || m.sx === 'rest') {
    if (u.hp >= u.maxHp || (m.sx === 'rest' && u.st === ST.SLP)) { events.push({ t: 'fail', unit: u.id, why: 'full', st: -1 }); return; }
    const n = m.sx === 'rest' ? u.maxHp - u.hp : Math.min(u.maxHp - u.hp, Math.max(1, Math.floor(u.maxHp / (m.frac || 2))));
    u.hp += n;
    events.push({ t: 'heal', unit: u.id, why: 'move', amount: n, hp: u.hp });
    if (m.sx === 'rest') { u.st = ST.SLP; u.sc = 2; u.conf = 0; events.push({ t: 'status', unit: u.id, st: ST.SLP, by: u.id }); }
    return;
  }
  if (m.sx === 'protect' || m.sx === 'endure') {
    // a guard used by the unit's previous action fails (the ROM's consecutive-use rule, made certain on the grid)
    if (u.lastSx === m.sx) { events.push({ t: 'fail', unit: u.id, why: 'failed', st: -1 }); return; }
    u.guard = m.sx;
    events.push({ t: 'guard', unit: u.id, kind: m.sx });
    return;
  }
  if (m.sx === 'screen') {
    const W = s.terrain.w, d = (a, b) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
    const got = [];
    for (const x of s.units) if (x.alive && x.side === u.side && x.cell >= 0 && d(x.cell, u.cell) <= 2) { x.scr = { ...(x.scr || {}), [m.screen | 0]: 2 }; got.push(x.id); }
    events.push({ t: 'screen', unit: u.id, kind: m.screen | 0, units: got });
  }
}

/** The number of strikes of a multi-strike move (the engine's hitsOf: the ROM strike count, else 2-5 at 35/35/15/15, Skill Link 5). */
function strikesOf(s, u, m) {
  if (!m.hits) return 1;
  if (m.hits[0] === m.hits[1]) return m.hits[0];
  if (u.ability === 'Skill Link') return 5;
  const r = rand(s, 100);
  return r < 35 ? 2 : r < 70 ? 3 : r < 85 ? 4 : 5;
}

/** One attack of `m` by u on the target list (every strike of a multi-strike move); the total damage dealt. */
function attack(s, u, m, tids, combat, events, counter) {
  let total = 0, primaryHit = false;
  for (const tid of tids) {
    const def = unitById(s, tid);
    if (!def || !def.alive) continue;
    if (actOn(s) && def.guard === 'protect' && def.side !== u.side) {          // Protect / Detect: the attack does nothing to it
      events.push({ t: 'hit', unit: u.id, target: def.id, move: m.id, counter, hit: true, crit: false, roll: -1, damage: 0, hp: def.hp, pp: m.pp, status: true, protect: true });
      events.push({ t: 'guarded', unit: def.id });
      continue;
    }
    if (actOn(s) && m.gk === 'futuresight') { strike(s, u, def, m.id, counter, combat, events, { later: true }); continue; }
    const n = !actOn(s) ? 1 : strikesOf(s, u, m);
    let landed = 0;
    for (let i = 0; i < n; i++) {
      if (!def.alive || !u.alive) break;
      const before = events.length;
      const perHitAcc = m.gk === 'triplekick' || m.gk === 'popbomb';
      const dealt = strike(s, u, def, m.id, counter, combat, events, !actOn(s) ? null : { hit: i, noAcc: i > 0 && !perHitAcc });
      total += dealt;
      const ev = events.slice(before).find((e) => e.t === 'hit');
      if (!ev || !ev.hit || ev.immune) break;
      landed++;
    }
    if (n > 1) events.push({ t: 'hits', unit: u.id, target: def.id, n: landed });
    if (tid === tids[0]) primaryHit = landed > 0;
  }
  return { total, primaryHit };
}

/** The counter the primary target answers with (rules version 3: never asleep, frozen or flinched; its "counter with" choice when that move can
 *  reach; else combat.pickCounter), as move ids, or [] -- shared with the forecast (model.js) and the AI (counterMoves). */
export function counterMoves(s, p, u, ignoreBlock = false) {
  if (!p || !p.alive || !u || !u.alive || p.side === u.side) return [];
  if (actOn(s) && !ignoreBlock && counterBlock(p)) return [];
  const ids = [];
  for (let j = 0; j < p.moves.length; j++) {
    const pm = p.moves[j];
    if (pm.kind === 'damage' && pm.pp > 0 && strikes(s, p.id, j, p.cell, u.cell)) ids.push(pm.id);
  }
  if (actOn(s) && Number.isInteger(p.ctr) && p.moves[p.ctr] && ids.indexOf(p.moves[p.ctr].id) >= 0) return [p.moves[p.ctr].id];   // the player's "counter with" (F114)
  return ids;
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
  const v3 = actOn(s);
  if (v3) {
    u.used = (u.used | 0) + 1;
    if (u.chain && u.chain.mv !== m.id) u.chain = null;     // a chain (Rollout, Fury Cutter) is consecutive uses only
  }
  if (m.kind === 'selfStat') {
    if (v3 && m.sx) { selfFx(s, u, m, events); u.lastSx = m.sx; return; }
    const self = m.self || {};
    for (const st of STAT_ORDER) {
      if (!(st in self)) continue;
      const before = u.stages[st] | 0;
      const after = clampStage(before + self[st]);
      u.stages[st] = after;
      events.push({ t: 'stat', unit: u.id, move: m.id, stat: st, delta: after - before, stage: after, pp: m.pp });
    }
    if (v3) u.lastSx = null;
    return;
  }
  if (v3) u.lastSx = null;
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
  // (rules version 3) moves that can fail before they hit: Sucker Punch needs a target that can strike back; Focus Punch fails once the user took
  // damage since its own last phase
  if (v3 && (m.gk === 'suckerpunch' || m.gk === 'focuspunch')) {
    const p = unitById(s, tids[0]);
    const fails = m.gk === 'focuspunch' ? !!u.hurt : !(p && counterMoves(s, p, u).length);
    if (fails) {
      events.push({ t: 'smove', unit: u.id, target: tids[0], move: m.id, pp: m.pp });
      events.push(m.gk === 'focuspunch' ? { t: 'cant', unit: u.id, why: 'focus' } : { t: 'fail', unit: u.id, why: 'failed', st: -1 });
      return;
    }
  }
  const first = attack(s, u, m, tids, combat, events, false);
  const total = first.total;
  if (u.alive && total > 0 && u.item > 0 && combat.itemAfter) itemHook(s, u, combat.itemAfter(u, total), 'after', events);   // (items track) Life Orb, Shell Bell
  if (v3) afterUse(s, u, m, first.primaryHit, events);
  // FE counter: codes 1 and 6 only, from the primary target only, once, and never countered itself.
  if (m.target !== 1 && m.target !== 6) { clearFlinch(s); return; }
  if (v3 && (m.gk === 'futuresight' || m.gk === 'selfko' || m.gk === 'finalgambit')) { clearFlinch(s); return; }
  const p = unitById(s, tids[0]);
  if (!p || p.side === u.side || !u.alive) { clearFlinch(s); return; }      // (a fainted primary: counterMoves gives nothing)
  if (v3 && p.guard === 'protect') { clearFlinch(s); return; }
  // [rules:break] begin -- Engage's BREAK: a super-effective hit that dealt damage to the primary target cancels its counter for this combat
  const ph = p.alive ? events.find((e) => e.t === 'hit' && e.target === p.id && e.unit === u.id && !e.counter) : null;   // this command's hit on the primary
  const broke = !!(p.alive && breaks(s, u, p, m.id, ph ? ph.damage : 0, combat));
  if (broke) events.push({ t: 'break', unit: p.id, by: u.id, move: m.id });
  // [rules:break] end
  let countered = null;
  if (broke) countered = null;                                               // [rules:break] (no counter; an act follow-up of the attacker still comes)
  else if (v3) {
    const blk = counterBlock(p);
    if (blk) { if (counterMoves(s, p, u, true).length) events.push({ t: 'cant', unit: p.id, why: blk, counter: true }); }
    else countered = counterOnce(s, p, u, combat, events);
  } else countered = counterOnce(s, p, u, combat, events);
  // (rules version 3) FOLLOW-UP: the faster unit strikes once more (status.js doubles): the attacker with the same move (no PP), else the counter
  if (v3 && m.target === 1 && u.alive && p.alive && !['uturn', 'recharge', 'twoturn', 'solarbeam', 'semiinvuln', 'skydrop', 'crash', 'mindblown'].includes(m.gk)) {
    if (doubles(u, p) && strikes(s, u.id, k, u.cell, p.cell)) { events.push({ t: 'double', unit: u.id }); attack(s, u, m, [p.id], combat, events, false); }
    else if (countered && doubles(p, u) && p.alive && u.alive && !counterBlock(p)) {
      const j = p.moves.findIndex((x) => x.id === countered && x.kind === 'damage');
      if (j >= 0 && strikes(s, p.id, j, p.cell, u.cell)) { events.push({ t: 'double', unit: p.id }); strike(s, p, u, countered, true, combat, events, { hit: 0 }); }
    }
  }
  clearFlinch(s);
}

/** The counter itself: paralysis stops it 1 in 4 and confusion makes it a self-hit 33 in 100 (rules version 3, on state.rng); -> the move id used. */
function counterOnce(s, p, u, combat, events) {
  const ids = counterMoves(s, p, u);
  if (!ids.length) return null;
  const pick = ids.length === 1 && actOn(s) && Number.isInteger(p.ctr) ? ids[0] : combat.pickCounter(p, u, ids);
  if (pick === null || pick === undefined || ids.indexOf(pick) < 0) return null;
  if (actOn(s)) {
    if (p.st === ST.PAR && rand(s, 4) === 0) { events.push({ t: 'cant', unit: p.id, why: 'par', counter: true }); return null; }
    if (p.conf > 0 && rand(s, 100) < 33) {
      const roll = rand(s, 16), d = Math.min(p.hp, combat.selfHit ? combat.selfHit(p, roll) : Math.max(1, Math.floor(p.maxHp / 8)));
      p.hp -= d;
      events.push({ t: 'confhit', unit: p.id, damage: d, hp: p.hp, counter: true });
      if (p.hp <= 0) { p.hp = 0; p.alive = false; p.cell = -1; p.st = 0; p.sc = 0; p.conf = 0; p.flinch = 0; events.push({ t: 'faint', unit: p.id }); }
      return null;
    }
  }
  const pm = p.moves.find((x) => x.id === pick && x.kind === 'damage' && x.pp > 0);
  pm.pp -= 1;
  const back = strike(s, p, u, pick, true, combat, events, !actOn(s) ? null : { hit: 0 });
  if (p.alive && back > 0 && p.item > 0 && combat.itemAfter) itemHook(s, p, combat.itemAfter(p, back), 'after', events);
  return pick;
}

/** A flinch only ever costs the counter of the exchange it happened in (rules version 3): it is cleared when the exchange ends. */
function clearFlinch(s) { if (actOn(s)) for (const x of s.units) if (x.flinch) x.flinch = 0; }

/** (rules version 3) what a damaging move does to its user after it is used (units.js gridKind). */
function afterUse(s, u, m, hit, events) {
  if (!u.alive) return;
  const R = (n) => rand(s, n);
  const loseHp = (n, why) => {
    const d = Math.min(u.hp, Math.max(1, n | 0));
    u.hp -= d;
    events.push({ t: 'recoil', unit: u.id, damage: d, hp: u.hp, why });
    if (u.hp <= 0) { u.hp = 0; u.alive = false; u.cell = -1; u.st = 0; u.sc = 0; u.conf = 0; u.flinch = 0; events.push({ t: 'faint', unit: u.id }); }
  };
  switch (m.gk) {
    case 'recharge': case 'twoturn': case 'solarbeam': case 'semiinvuln': case 'skydrop': u.lock = 1; break;
    case 'rampage': if (hit) confuse(u, R, events, u.id); break;
    case 'crash': if (!hit) loseHp(Math.floor(u.maxHp / 2), 'crash'); break;
    case 'mindblown': loseHp(Math.floor((u.maxHp + 1) / 2), 'mindblown'); break;
    case 'selfko': case 'finalgambit':
      u.hp = 0; u.alive = false; u.cell = -1; u.st = 0; u.sc = 0; u.conf = 0; u.flinch = 0; events.push({ t: 'faint', unit: u.id }); break;
    case 'uturn': if (hit) u.pivot = 1; break;
    default: break;
  }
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
      // (rules version 3) ACT, THEN MOVE: a unit that has acted may still move with the MOV it kept (u.canto: all of it when it acted where it
      // stood, Final Fantasy Tactics' rule; Canter 2 for a Flying or a fast unit that moved first, Engage's); that move ends it
      const after = u.acted && actOn(s) && (u.canto | 0) > 0;
      if (u.acted && !after) throw new SimError('already-acted', u.id);
      if (u.moved && !after) throw new SimError('already-moved', u.id);
      const r = reach(s, u.id);
      if (r.stops.indexOf(cmd.to) < 0) throw new SimError('unreachable', u.id + ' -> ' + cmd.to);
      const from = u.cell;
      // [mapx:sim] begin -- fog: a walk into a foe the player could not see stops on the cell before it (the ambush); that move cannot be cancelled
      delete u.amb;
      const amb = s.fog ? ambushCut(s, u, pathTo(r, cmd.to)) : null;
      if (amb) { u.from = from; u.cell = amb.to; u.elev = s.terrain.e[amb.to]; u.moved = true; u.amb = 1; events.push({ t: 'move', unit: u.id, from, to: amb.to, path: amb.path, ambush: amb.foe }); break; }
      // [mapx:sim] end
      u.from = from; u.cell = cmd.to; u.elev = s.terrain.e[cmd.to]; u.moved = true;
      if (after) u.canto = 0;
      events.push(after ? { t: 'move', unit: u.id, from, to: cmd.to, path: pathTo(r, cmd.to), canto: true } : { t: 'move', unit: u.id, from, to: cmd.to, path: pathTo(r, cmd.to) });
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
      kept(s, u);
      break;
    }
    case 'item': {                                           // (items track) a bag medicine, the unit's action
      const u = needUnit(s, cmd.unit);
      if (u.acted) throw new SimError('already-acted', u.id);
      if (featOn(s, 'items3')) useItem3(s, u, cmd, combat, events, (c, m) => { throw new SimError(c, m); }); else useItem(s, u, cmd, combat, events);   // [items3]
      u.acted = true;
      if (actOn(s)) { u.chain = null; u.lastSx = null; }
      kept(s, u);
      break;
    }
    case 'guard': {                                          // (rules version 3) GUARD: the unit's action; it takes 2/3 damage until its next phase
      if (!actOn(s)) throw new SimError('bad-command', 'guard');
      const u = needUnit(s, cmd.unit);
      if (u.acted) throw new SimError('already-acted', u.id);
      u.acted = true; u.canto = 0; u.guard = 'guard'; u.chain = null; u.lastSx = null;
      events.push({ t: 'guard', unit: u.id, kind: 'guard' });
      break;
    }
    case 'equip': {                                          // (rules version 3) "counter with": which move the unit strikes back with; not an action
      if (!actOn(s)) throw new SimError('bad-command', 'equip');
      const u = needUnit(s, cmd.unit);
      const k = cmd.move;
      if (k !== null && !(Number.isInteger(k) && u.moves[k] && u.moves[k].kind === 'damage')) throw new SimError('move-off', u.id + ' move ' + k);
      if (k === null) delete u.ctr; else u.ctr = k;
      events.push({ t: 'equip', unit: u.id, move: k });
      return { state: s, events };
    }
    // [catch] begin -- THROW (the rule feature 'catch' only): a Poke Ball from the bag at a wild Pokemon 1..2 cells away (catch.js); the unit's action
    case 'throw': {
      if (!featOn(s, 'catch')) throw new SimError('bad-command', 'throw');   // [catch] a battle played without the feature has no THROW
      const u = needUnit(s, cmd.unit);
      if (u.acted) throw new SimError('already-acted', u.id);
      doThrow(s, u, cmd, combat, (n) => rand(s, n), events, SimError);
      u.acted = true;
      if (actOn(s)) { u.chain = null; u.lastSx = null; }   // (integrated) [act] a throw is an action like an ITEM: act, then move with the MOV kept
      kept(s, u);
      break;
    }
    // [catch] end
    case 'wait': {
      const u = needUnit(s, cmd.unit);
      if (u.acted && !(actOn(s) && (u.canto | 0) > 0)) throw new SimError('already-acted', u.id);
      if (!u.acted && actOn(s)) { u.chain = null; u.lastSx = null; }
      u.acted = true;
      if (actOn(s)) u.canto = 0;
      events.push({ t: 'wait', unit: u.id });
      break;
    }
    case 'end': {
      for (const u of s.units) {
        if (!order.canAct(s, u.id)) continue;
        u.acted = true;
        if (actOn(s)) u.canto = 0;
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
    passPhase(s, order, events);
    arrive(s, events);                                       // [mapx:sim] the reinforcements due this enemy phase
    upkeepLoop(s, order, combat, events);
  }
  return { state: s, events };
}

/** The MOV a unit keeps after its action (rules version 3; reach.js movOf / canterOf): all of it when it acted without moving, Canter when it moved
 *  first, all of it after a hit-and-run (U-turn); none when it is down, locked, or the stage is over. */
function kept(s, u) {
  if (!actOn(s)) return;
  const pivot = !!u.pivot;
  delete u.pivot;
  u.canto = !u.alive || s.over ? 0 : pivot || !u.moved ? movOf(u, s) : canterOf(u);
  if (u.canto > 0 && reach(s, u.id).stops.length <= 1) u.canto = 0;        // (nowhere to go: the unit is done)
}

/** The phase passes to the other side: the side that just played forgets the damage it took before its phase (Focus Punch), the new side's
 *  units are fresh. */
function passPhase(s, order, events) {
  const was = s.phase;
  const nx = order.advance(s);
  s.phase = nx.phase; s.turn = nx.turn;
  for (const u of s.units) {
    if (u.side === s.phase) { u.moved = false; u.acted = false; u.from = -1; if (actOn(s) && u.canto) u.canto = 0; }
    if (actOn(s) && u.side === was && u.hurt) u.hurt = 0;
  }
  events.push({ t: 'phase', side: s.phase, turn: s.turn });
}

/** (rules version 3) the start of `side`'s phase, before status.js upkeep: its guards and screens wear off, Future Sight lands, Intimidate
 *  (once per holder and foe, on foes within 2 cells), and a unit locked by a recharge or charge turn loses this phase. */
function startOfPhase(s, combat, events) {
  const side = s.phase, W = s.terrain.w;
  const d = (a, b) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
  for (const u of s.units) {
    if (u.side !== side) continue;
    if (u.guard) u.guard = null;
    if (u.scr) { const n = {}; for (const k of Object.keys(u.scr)) if ((u.scr[k] | 0) > 1) n[k] = (u.scr[k] | 0) - 1; u.scr = Object.keys(n).length ? n : null; }
  }
  if (s.later && s.later.length) {
    const keep = [];
    for (const f of s.later) {
      if (f.side !== side) { keep.push(f); continue; }
      const t = unitById(s, f.target);
      if (!t || !t.alive) continue;
      const dealt = Math.min(t.hp, f.damage);
      t.hp -= dealt;
      events.push({ t: 'hit', unit: f.by, target: t.id, move: f.move, counter: false, hit: true, crit: f.crit, roll: -1, damage: dealt, hp: t.hp, pp: 0, later: true });
      if (dealt > 0) t.hurt = 1;
      if (t.hp <= 0) { t.hp = 0; t.alive = false; t.cell = -1; t.st = 0; t.sc = 0; t.conf = 0; t.flinch = 0; events.push({ t: 'faint', unit: t.id }); dropOf(s, t, unitById(s, f.by), events); }
    }
    s.later = keep.length ? keep : undefined;
  }
  if (combat && combat.intimidate) {
    for (const u of s.units) {
      if (u.side !== side || !u.alive || u.cell < 0 || !u.ability) continue;
      for (const f of s.units) {
        if (f.side === side || !f.alive || f.cell < 0 || d(u.cell, f.cell) > 2 || (u.intim && u.intim.indexOf(f.id) >= 0)) continue;
        const r = combat.intimidate(u, f);
        if (!r) break;                                          // (not an Intimidate holder)
        u.intim = [...(u.intim || []), f.id];
        events.push({ t: 'intimidate', unit: u.id, target: f.id, blocked: !r.stages });
        if (r.stages) for (const st of STAT_ORDER) if (st in r.stages) { const before = f.stages[st] | 0, after = clampStage(r.stages[st]); f.stages[st] = after; events.push({ t: 'stat', unit: f.id, by: u.id, stat: st, delta: after - before, stage: after, want: after - before }); }
      }
    }
  }
  for (const u of s.units) if (u.side === side && u.alive && u.lock) { u.lock = 0; u.acted = true; events.push({ t: 'cant', unit: u.id, why: 'recharge' }); }
}

/** status.js upkeep for the side whose phase just began; a side none of whose units may act passes straight on (bounded). Under the rules of
 *  version 1 (state.plain) there is no status layer: the turn-start items only, as that version played. */
function upkeepLoop(s, order, combat, events) {
  for (let guard = 0; guard < 8; guard++) {
    if (featOn(s, 'catch') && s.phase === 1) fleeCheck(s, (n) => rand(s, n), events);   // [catch] a wild Pokemon at 1/4 HP or less, unpinned, flees (catch.js)
    // (items track) the new phase's units' turn-start items (Leftovers, Black Sludge), in unit order, then status.js upkeep
    if (combat && combat.itemTurn) for (const u of s.units) if (u.side === s.phase && u.alive && u.item > 0) itemHook(s, u, combat.itemTurn(u), 'turn', events);
    if (actOn(s)) startOfPhase(s, combat, events);
    if (!s.plain) upkeep(s, s.phase, combat, (n) => rand(s, n), events);
    const has = (side) => s.units.some((x) => x.alive && x.side === side) || (side === 1 && pending(s) > 0);   // [mapx:sim] (foes still to come)
    const w = !has(1) ? 0 : !has(0) ? 1 : -1;
    if (w >= 0) { s.over = { winner: w }; events.push({ t: 'over', winner: w }); return; }
    // [genre:objective] begin -- defend / survive decide when a phase passes (objective.js)
    const obp = objectiveCheck(s, 'phase');
    if (obp) { s.over = { winner: obp.winner }; events.push({ t: 'over', winner: s.over.winner }); return; }
    // [genre:objective] end
    if (!order.phaseOver(s)) return;
    passPhase(s, order, events);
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
