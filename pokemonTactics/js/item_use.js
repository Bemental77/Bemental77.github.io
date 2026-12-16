// pokemonTactics/js/item_use.js -- THE ITEM ACTION UNDER RULES VERSION 3 (the MART track): a bag item used in battle, on the user or on an ally next
// to it (Fire Emblem's Vulnerary, Final Fantasy Tactics' Item). CORE: pure, deterministic, JSON in and out; sim.js calls it from ONE line of its
// `item` case when the state plays the rule feature 'items3' (featOn; a state without it keeps sim.js's own HP-only, on-yourself useItem, so old saves replay unchanged).
//
//   useItem3(s, u, cmd, combat, events, fail)   s: the (cloned) sim state, u: the acting unit, cmd = { t: 'item', unit, item, target?, move?, cell? },
//                                               combat.itemEffect(id) -> effect (items.js effectOf shape) or null; fail(code, msg) throws the SimError.
//   itemTargets(s, u, id, combat)               -> [unit id] who the item can be used on now (the ITEM menu's target list; [] = greyed)
//   reviveCell(s, u, t)                         -> the cell a revived ally comes back on (or -1)
//
// THE RULES (RULES.md "Money, Marts, items"; every amount is the ROM item's own effect bytes, items.js effectOf):
//   target    the user (the default) or a living ally on a cell next to it (Manhattan distance 1); a REVIVE's target is a fainted ally, who comes back on
//             `cmd.cell` (a free cell next to the user it can stand on) or the first such cell in DIRS order; it comes back having moved and acted.
//   HP        255 = all of it; else that many HP (Potion 20 ...). Full HP -> no-effect (unless the item also cures something it has).
//   cure      status.js st by the effect's cure mask (and confusion when conf); nothing to cure -> no-effect.
//   revive    'half' = floor(maxHp / 2) (at least 1), 'full' = maxHp; status, stages and confusion cleared.
//   stages    X items: + the ROM's stage count on one stat (clamped to +6); already +6 -> no-effect.
//   focus     Dire Hit: unit.focus = 2 (critical-hit stages, combat.js reads it); already focused -> no-effect.
//   PP        Ether / Max Ether (one move: cmd.move, the move's index) / Elixir / Max Elixir (every move): that many PP (127 = all); full -> no-effect.
//   escape    Poke Doll / Fluffy Tail: only on a stage whose foes are ALL wild (unit.wild); the battle ends { winner: -1, fled: true }.
//   anything else (a ball, a Guard Spec. -- Mist has no grid rule --, an item with no battle use) -> item-off.
// Events: { t: 'use', unit, item, target, from, hp } for HP, then per effect { t: 'cure', unit: target, st, item, bag: true } /
// { t: 'stat', unit: target, item, stat, delta, stage } / { t: 'focus', unit: target, item } / { t: 'pp', unit: target, item, move, from, pp } /
// { t: 'revive', unit: target, item, cell, hp } / { t: 'escape', unit, item }.

import { unitById, unitAt } from './reach.js';
import { DIRS, neighbor, canStand } from './terrain.js';

export const ITEM3_ERRORS = Object.freeze(['no-item', 'item-off', 'no-effect', 'bad-target']);
const STAGE_MAX = 6;
const manhattan = (w, a, b) => Math.abs((a % w) - (b % w)) + Math.abs(((a / w) | 0) - ((b / w) | 0));

export function reviveCell(s, u, t, want = -1) {
  const T = s.terrain, w = T.w, h = T.h;
  const free = (c) => c >= 0 && !unitAt(s, c) && canStand(T, t, c);
  const ring = DIRS.map((d) => neighbor(w, h, u.cell, d)).filter((c) => c >= 0);
  if (Number.isInteger(want) && want >= 0) return ring.includes(want) && free(want) ? want : -1;
  for (const c of ring) if (free(c)) return c;
  return -1;
}
const allWild = (s) => s.units.filter((x) => x.side !== 0).every((x) => !!x.wild) && (s.reserve || []).every((r) => !r.unit || r.unit.side === 0 || !!r.unit.wild);   // (the reinforcements still to come count too: waves.js)
const hasCure = (e, t) => (e.cure && (t.st | 0) > 0 && (e.cure & (1 << t.st)) !== 0) || (e.conf && (t.conf | 0) > 0);
const ppGain = (e, mv) => (mv && mv.maxPp > mv.pp ? (e.pp === 'full' ? mv.maxPp - mv.pp : Math.min(e.pp | 0, mv.maxPp - mv.pp)) : 0);

/** Would item effect `e` do anything to unit t (alive, or fainted for a revive)? The ITEM menu greys an item no unit in reach can use. */
function worksOn(s, u, e, t, move) {
  if (!e) return false;
  if (e.revive) return !t.alive && t.side === u.side && reviveCell(s, u, t) >= 0;
  if (!t.alive) return false;
  if (e.escape) return t.id === u.id && allWild(s);
  if (e.hp && t.hp < t.maxHp) return true;
  if (hasCure(e, t)) return true;
  if (e.stages) return Object.keys(e.stages).some((k) => ((t.stages && t.stages[k]) | 0) < STAGE_MAX);
  if (e.focus) return !(t.focus > 0);
  if (e.pp) return e.ppOne ? (Number.isInteger(move) ? ppGain(e, t.moves[move]) > 0 : t.moves.some((mv) => ppGain(e, mv) > 0)) : t.moves.some((mv) => ppGain(e, mv) > 0);
  return false;
}
/** [mart] The HP an effect's HP byte restores on a unit / member of max HP `max`: 255 all, 254 half, 252 a quarter (the expansion's
 *  ITEM6_HEAL_HP_FULL / _HALF / _QUARTER: their meaning is INFERRED from the engine family, checked against Sitrus Berry's description), else the byte. */
export function hpGain(e, max) {
  const v = e ? e.hp | 0 : 0;
  if (v === 255) return max;
  if (v === 254) return Math.max(1, Math.floor(max / 2));
  if (v === 252) return Math.max(1, Math.floor(max / 4));
  return v;
}
/** The effect an item has on the grid (null: none -- item-off). */
export function gridEffect(combat, id) {
  const e = combat && combat.itemEffect ? combat.itemEffect(id) : null;
  if (!e || e.ball || e.mist) return null;
  if (e.hp || e.cure || e.conf || e.revive || e.stages || e.focus || e.pp || e.escape) return e;
  return null;
}
export function itemTargets(s, u, id, combat) {
  const e = gridEffect(combat, id);
  if (!e) return [];
  const w = s.terrain.w;
  return s.units.filter((t) => t.side === u.side && (t.id === u.id || (e.revive ? !t.alive : (t.alive && manhattan(w, t.cell, u.cell) === 1))) && worksOn(s, u, e, t)).map((t) => t.id);
}

export function useItem3(s, u, cmd, combat, events, fail) {
  const id = cmd.item;
  if (!s.bag || !Number.isInteger(id) || !((s.bag[id] | 0) > 0)) fail('no-item', u.id + ' item ' + id);
  const e = gridEffect(combat, id);
  if (!e) fail('item-off', String(id));
  const t = cmd.target === undefined || cmd.target === null ? u : unitById(s, cmd.target);
  if (!t || t.side !== u.side) fail('bad-target', u.id + ' -> ' + cmd.target);
  if (e.revive) { if (t.alive || t.id === u.id) fail('bad-target', u.id + ' -> ' + t.id); }
  else if (!t.alive || (t.id !== u.id && manhattan(s.terrain.w, t.cell, u.cell) !== 1)) fail('bad-target', u.id + ' -> ' + t.id);
  if (e.escape && t.id !== u.id) fail('bad-target', u.id + ' -> ' + t.id);
  if (e.escape && !allWild(s)) fail('no-effect', 'escape: not every foe is wild');
  const move = Number.isInteger(cmd.move) ? cmd.move : undefined;
  if (e.pp && e.ppOne && (move === undefined || !t.moves[move])) fail('bad-target', u.id + ' move ' + cmd.move);
  if (!worksOn(s, u, e, t, move)) fail('no-effect', t.id + ' item ' + id);
  let cell = -1;
  if (e.revive) { cell = reviveCell(s, u, t, Number.isInteger(cmd.cell) ? cmd.cell : -1); if (cell < 0) fail('bad-target', 'no free cell next to ' + u.id); }
  s.bag[id] = (s.bag[id] | 0) - 1;
  if (s.bag[id] <= 0) delete s.bag[id];
  if (e.escape) {
    events.push({ t: 'escape', unit: u.id, item: id });
    s.over = { winner: -1, fled: true };
    return;
  }
  if (e.revive) {
    t.alive = true; t.cell = cell; t.elev = s.terrain.e[cell];
    t.hp = e.revive === 'full' ? t.maxHp : Math.max(1, Math.floor(t.maxHp / 2));
    t.st = 0; t.sc = 0; t.conf = 0; t.flinch = 0; t.moved = true; t.acted = true; t.from = -1;
    t.stages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 };
    if (t.focus) delete t.focus;
    events.push({ t: 'revive', unit: t.id, by: u.id, item: id, cell, hp: t.hp });
    return;
  }
  events.push({ t: 'use', unit: u.id, item: id, target: t.id, from: t.hp, hp: t.hp });
  const use = events[events.length - 1];
  if (e.hp && t.hp < t.maxHp) { t.hp = Math.min(t.maxHp, t.hp + hpGain(e, t.maxHp)); use.hp = t.hp; }
  if (e.cure && (t.st | 0) > 0 && (e.cure & (1 << t.st)) !== 0) { const st = t.st; t.st = 0; t.sc = 0; events.push({ t: 'cure', unit: t.id, st, item: id, bag: true }); }
  if (e.conf && (t.conf | 0) > 0) { t.conf = 0; events.push({ t: 'cure', unit: t.id, st: -1, item: id, bag: true }); }
  if (e.stages) for (const k of Object.keys(e.stages)) {
    const before = (t.stages[k] | 0), after = Math.min(STAGE_MAX, before + (e.stages[k] | 0));
    t.stages[k] = after;
    events.push({ t: 'stat', unit: t.id, item: id, stat: k, delta: after - before, stage: after, want: e.stages[k] | 0 });
  }
  if (e.focus) { t.focus = e.focus; events.push({ t: 'focus', unit: t.id, item: id }); }
  if (e.pp) {
    const list = e.ppOne ? [move] : t.moves.map((_, k) => k);
    for (const k of list) { const mv = t.moves[k], g = ppGain(e, mv); if (g > 0) { const from = mv.pp; mv.pp += g; events.push({ t: 'pp', unit: t.id, item: id, move: k, from, pp: mv.pp }); } }
  }
}
