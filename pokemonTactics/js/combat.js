// pokemonTactics/js/combat.js -- the Combat interface (CONTRACT.md §6) over the Arena's battle engine, unchanged.
//
//   createCombat(pack) -> { forecast, resolve, pickCounter, ruleset }
//     forecast(att, def, moveId)          -> { min, max, critMin, critMax, hitPct, critOdds }   pure: no RNG, no state change
//     resolve(att, def, moveId, rand)     -> { hit, crit, roll, damage }   draws: accuracy rand(100) only when hitPct < 100; on a hit crit rand(critOdds), then roll rand(16)
//     pickCounter(def, att, moveIds)      -> moveId | null                 best ai.moveValue frac*acc, ties to the lowest index in moveIds
//     accuracy(att, def, moveId, state?)  -> hitPct                        the staged accuracy of a status move (status.js useStatus); [genre:terrain] less the defender's AVO
//     selfHit(unit, roll)                 -> damage                        confusion's 40-power typeless physical hit on itself (engine.js canMove)
// A unit's major status (unit.st, engine ST codes) is written into the battle too, so burn halves physical and frostbite special damage (engine_exec.js).
//
// How: one cached 1v1 createBattle({ pack, ruleset, teams: [[att.rec], [def.rec]], validate: false }) per attacker/defender pair (keyed by ids AND records, so a
// new stage with the same ids never reuses a stale battle). Before each preview the units' current hp and stages are written into b.s.sides[k].team[0]
// (hp, sg); b.s.rng is never touched and the battle is never stepped, so previewDamage (engine.js: a scratch copy with an RNG that throws) is the only engine call.
// The ruleset is the Arena's standard one with level.battle = null (each Pokemon at its own level); validate:false is required (a party member of trainer 19
// knows a ROM move below the Arena's level gate, CONTRACT.md §11). Damage is NOT capped at the target's hp: sim.js caps it.
// Accuracy mirrors engine_exec.js checkAccuracy without abilities, items or weather. Pure ES module: no DOM, no clock, no storage.

import { createBattle, E } from '../../pokemonarena/js/engine.js';
import { applyAccStage } from '../../pokemonarena/js/engine_calc.js';
import { STAT_STAGE_RATIOS } from '../../pokemonarena/js/engine_data.js';
import { resolveRuleset } from '../../pokemonarena/js/rules.js';
import { moveValue } from '../../pokemonarena/js/ai.js';
import { itemReason } from '../../pokemonarena/js/engine_support.js';
import { heldOf } from './items.js';
// [genre:terrain] begin
import { terrainFx, applyFx, fxDamage } from './terrain_fx.js';
// [genre:terrain] end
// [rules:break] begin
import { typeEffectiveness } from '../../pokemonarena/js/tables.js';
// [rules:break] end
// [track-b:support] begin
import { supportOf } from './support.js';
// [track-b:support] end
import { fhFx } from './facing.js';   // [fh:combat] FFT facing (side / back) and height (high ground) on HIT, DMG and the crit stage
// [cx:combat] begin -- rule feature 'charge' (charge.js: the ROM's two-turn moves, semi-invulnerable targets) and 'rescue' (rescue.js: a carrier's HIT)
import { chargeMoveMeta } from './units.js';
import { reachMult } from './charge.js';
import { carryHit } from './rescue.js';
const featOnC = (s, f) => !!(s && Array.isArray(s.feat) && s.feat.indexOf(f) >= 0);
// [cx:combat] end

const STAGE_KEYS = ['atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva'];

/** The Combat implementation for one pack. */
export function createCombat(pack, host = null) {
  const ruleset = JSON.parse(JSON.stringify(resolveRuleset('arena-gen3-standard')));
  ruleset.id = 'tactics-m1';
  ruleset.level.battle = null;
  const cache = new Map();

  function battleFor(att, def) {
    const key = att.id + '|' + def.id + '|' + JSON.stringify(att.rec) + '|' + JSON.stringify(def.rec);
    let b = cache.get(key);
    if (!b) { b = createBattle({ pack, ruleset, teams: [[att.rec], [def.rec]], validate: false }); cache.set(key, b); }
    return b;
  }
  // (items track) the item a unit holds works in the engine only when it works on the grid (items.js GRID_HOLD); anything else is carried, not used
  const gridItem = (id) => (Number.isInteger(id) && id > 0 && pack.items[id] && heldOf(pack.items[id].holdEffect) && itemReason(pack, id) === null ? id : 0);
  function write(mon, unit) {
    mon.hp = unit.hp;
    mon.it = gridItem(unit.item !== undefined ? unit.item : unit.rec && unit.rec.heldItem);
    const sg = {};
    for (const k of STAGE_KEYS) sg[k] = unit.stages && Number.isInteger(unit.stages[k]) ? unit.stages[k] : 0;
    mon.sg = sg;
    mon.s = Number.isInteger(unit.st) ? unit.st : 0;
  }
  function prepared(att, def) {
    const b = battleFor(att, def);
    write(b.s.sides[0].team[0], att);
    write(b.s.sides[1].team[0], def);
    return b;
  }
  function moveOf(moveId) {
    const mv = Number.isInteger(moveId) ? pack.moves[moveId] : undefined;
    if (!mv) throw new RangeError('unknown move ' + String(moveId));
    return mv;
  }
  /** The accuracy check's percentage after stages, or 100 when the move cannot miss (accuracy 0) or the staged value reaches 100. Never below 1. */
  function hitPctOf(mv, att, def) {
    if (mv.accuracy === 0 || mv.accuracy === undefined) return carryHit(att, 100);   // [cx:combat] (carryHit: a carrier's HIT is halved, rescue.js)
    const acc = applyAccStage(mv.accuracy, ((att.stages && att.stages.acc) || 0) - ((def.stages && def.stages.eva) || 0));
    return carryHit(att, acc >= 100 ? 100 : Math.max(1, acc));                          // [cx:combat]
  }
  // [cx:combat] begin -- a semi-invulnerable defender (sim.js: unit.sinv, feature 'charge'): the move's factor on it (0 = it cannot reach it)
  const sinvOf = (state, def) => (featOnC(state, 'charge') && def && def.sinv ? def.sinv : null);
  function sinvForecast(r, state, def, moveId) {
    const k = sinvOf(state, def);
    if (!k) return r;
    const x = reachMult(pack, moveId, k);
    if (!x) return { ...r, min: 0, max: 0, critMin: 0, critMax: 0, hitPct: 0, sinv: { kind: k, mult: 0 } };
    return { ...r, min: r.min * x, max: r.max * x, critMin: r.critMin * x, critMax: r.critMax * x, sinv: { kind: k, mult: x } };
  }
  // [cx:combat] end
  // the crit stage: the move's own, plus the attacker's held item (Scope Lens, Leek, Lucky Punch: the engine's critBoost hook)
  function critOddsOf(mv, b, extra = 0) {   // [fh:combat] (extra: a back attack's +1)
    let st = (mv.critStage | 0) + (extra | 0);
    if (b) { const u = b.s.sides[0].team[0], f = b.itFn(u, 'critBoost'); if (f) st += f(b, { user: u, target: b.s.sides[1].team[0], mv, id: mv.id }) | 0; }
    return E.critOdds[Math.max(0, Math.min(3, st))];
  }

  // [genre:terrain] begin -- with the sim state, the defender's cell (and the high ground) changes DMG and HIT (terrain_fx.js; RULES.md)
  const typesOf = (u) => { const sp = pack.species[u.species]; return sp ? [...new Set(sp.types)].map((t) => (pack.types[t] ? pack.types[t].name : '')) : []; };
  const fxOf0 = (state, att, def) => (state && state.terrain && !state.plain ? terrainFx(state, def, att, typesOf) : null);
  // [track-b:support] begin -- a ranked pair within range (support.js): the attacker's support HIT and the defender's support AVO ride on the terrain's
  // AVO (avo = terrain AVO + defender's support AVO - attacker's support HIT); tavo keeps the terrain's own part for the forecast's terrain mark
  const fxOf = (state, att, def) => fhFx(state, att, def, fxOf1(state, att, def));   // [fh:combat] the facing / height bonus on top (facing.js; none without 'fh')
  const fxOf1 = (state, att, def) => {
    const t = fxOf0(state, att, def);
    if (!state || state.plain) return t;
    const sa = supportOf(state, att), sd = supportOf(state, def);
    if (!sa.hit && !sd.avo) return t;
    const base = t || { cls: 'ground', def: 0, avo: 0, key: 'txFlat' };
    return { ...base, avo: base.avo + sd.avo - sa.hit, tavo: base.avo, sup: { hit: sa.hit, avo: sd.avo } };
  };
  // [track-b:support] end
  const sure = (mv) => mv.accuracy === 0 || mv.accuracy === undefined;
  // [genre:terrain] end
  function forecast(att, def, moveId, state = null) {
    const mv = moveOf(moveId), b = prepared(att, def);
    const pv = (roll, crit) => b.previewDamage(0, moveId, { roll, crit });
    const fx = fxOf(state, att, def);
    const r = applyFx({ min: pv(15, false), max: pv(0, false), critMin: pv(15, true), critMax: pv(0, true), hitPct: hitPctOf(mv, att, def), critOdds: critOddsOf(mv, b, fx && fx.crit) }, fx, sure(mv));   // [genre:terrain] (applyFx) [fh:combat] (crit)
    if (fx && fx.fh) return sinvForecast({ ...r, terrain: { def: fx.tdef, avo: sure(mv) ? 0 : fx.tavo }, ...(fx.sup ? { support: { ...fx.sup } } : {}), fh: { ...fx.fh } }, state, def, moveId);   // [fh:combat] the terrain's own part, and the facing / height part [cx:combat] (sinvForecast)
    return sinvForecast(fx && fx.sup ? { ...r, terrain: { def: fx.def, avo: sure(mv) ? 0 : fx.tavo }, support: { ...fx.sup } } : r, state, def, moveId);   // [track-b:support] [cx:combat] (sinvForecast)
  }

  function resolve(att, def, moveId, rand, state = null) {
    const fx = fxOf(state, att, def);                                                       // [genre:terrain]
    const mv = moveOf(moveId), hitPct = fx && !sure(mv) ? Math.max(0, Math.min(100, hitPctOf(mv, att, def) - fx.avo)) : hitPctOf(mv, att, def);   // [genre:terrain]
    if (hitPct < 100 && !(rand(100) < hitPct)) return { hit: false, crit: false, roll: -1, damage: 0 };
    const b = prepared(att, def);
    const crit = rand(critOddsOf(mv, b, fx && fx.crit)) === 0;   // [fh:combat] (a back attack's crit stage)
    const roll = rand(16);
    return { hit: true, crit, roll, damage: fxDamage(b.previewDamage(0, moveId, { roll, crit }), fx) };   // [genre:terrain] (fxDamage)
  }

  const abName = (id) => (pack.abilities[id] ? pack.abilities[id].name : '');
  function view(unit, mon, withFrac) {
    const v = { level: unit.level, stats: { hp: unit.maxHp, ...unit.stats }, ty: mon.ty.slice(), stages: { ...unit.stages }, status: unit.st | 0, ab: abName(mon.ab) };
    if (withFrac) v.hpFrac = unit.maxHp > 0 ? unit.hp / unit.maxHp : 0;
    return v;
  }
  function pickCounter(def, att, moveIds) {
    if (!Array.isArray(moveIds) || !moveIds.length) return null;
    const b = battleFor(def, att);
    const me = view(def, b.s.sides[0].team[0], false), foe = view(att, b.s.sides[1].team[0], true);
    let best = null, bestV = -Infinity;
    for (const id of moveIds) {
      const r = moveValue(pack, id, me, foe, 0), v = r.frac * r.acc;
      if (v > bestV) { bestV = v; best = id; }
    }
    return best;
  }

  /* ---- (items track) the held-item hooks the grid runs: the Arena engine's own item code on a SCRATCH copy of a battle (Battle.scratch: its own
   *  state, an RNG that throws), so nothing random is drawn and no cached battle changes. Each returns what happened, or null when nothing did. ---- */
  function solo(unit) {
    const b = battleFor(unit, unit).scratch();
    const me = b.s.sides[0].team[0], other = b.s.sides[1].team[0];
    write(me, unit); other.hp = 0;                       // (the other side is out: no Unnerve, nothing to hit)
    return { b, me };
  }
  const STAGE_KEYS2 = STAGE_KEYS;
  function outcome(unit, b, me, it0) {
    const consumed = it0 > 0 && !me.it;
    const stages = {}; let moved = false;
    for (const k of STAGE_KEYS2) { const was = (unit.stages && unit.stages[k]) | 0; if ((me.sg[k] | 0) !== was) { stages[k] = me.sg[k] | 0; moved = true; } }
    if (me.hp === unit.hp && !consumed && !moved) return null;
    return { hp: Math.max(0, me.hp), consumed, stages: moved ? stages : null };
  }
  /** After the holder took damage (and is still standing): a berry at its HP threshold (onHp). */
  function itemOnHp(unit) {
    const { b, me } = solo(unit), it0 = me.it, f = b.itFn(me, 'onHp');
    if (!f || me.hp <= 0) return null;
    f(b, me, unit.hp);
    return outcome(unit, b, me, it0);
  }
  /** At the start of the holder's own phase: Leftovers, Black Sludge (residual). */
  function itemTurn(unit) {
    const { b, me } = solo(unit), it0 = me.it, f = b.itFn(me, 'residual');
    if (!f || me.hp <= 0) return null;
    f(b, me);
    return outcome(unit, b, me, it0);
  }
  /** A hit that would knock the holder out from full HP: Focus Sash leaves it at 1. -> true when the sash holds (and is used up). */
  function itemSash(unit, damage) {
    if (!(damage >= unit.hp) || unit.hp !== unit.maxHp) return false;
    const { b, me } = solo(unit), f = b.itFn(me, 'sash');
    return !!(f && f(b, me, {}));
  }
  /** After the holder's own attack dealt `total` damage: Life Orb's recoil, Shell Bell's heal (afterAttack). */
  function itemAfter(unit, total) {
    const { b, me } = solo(unit), it0 = me.it, f = b.itFn(me, 'afterAttack');
    if (!f || me.hp <= 0 || !(total > 0)) return null;
    const mv = unit.moves && unit.moves[0] ? pack.moves[unit.moves[0].id] : null;
    f(b, { user: me, total, id: mv ? mv.id : 0, mv, cat: mv ? mv.category : 0 });
    return outcome(unit, b, me, it0);
  }
  /** The HP an in-battle medicine restores (its ROM holdEffectParam; 255 = all), or 0 when the item is not an HP medicine. */
  function medicine(itemId) {
    const it = Number.isInteger(itemId) ? pack.items[itemId] : null;
    if (!it || it.holdEffect !== 0 || !(it.holdEffectParam > 0) || medicinePocket(itemId) !== 1) return 0;
    return it.holdEffectParam;
  }
  const medicinePocket = (id) => (host && host.pocketOf ? host.pocketOf(id) : -1);

  /** [genre:terrain] with the sim state, the defender's terrain AVO comes off a status move's HIT too (as off a damaging or a foeStat move's) */
  function accuracy(att, def, moveId, state = null) {
    const mv = moveOf(moveId), fx = fxOf(state, att, def), h = hitPctOf(mv, att, def);
    if (sinvOf(state, def) && !reachMult(pack, moveId, def.sinv)) return 0;                   // [cx:combat] the target is out of the move's reach
    return fx && !sure(mv) ? Math.max(0, Math.min(100, h - fx.avo)) : h;
  }
  /** engine.js canMove's confusion hit: floor(floor(floor(2L/5+2) * 40 * A / D) / 50) + 2 with the unit's own staged Attack and Defense, then the roll
   *  (100 - roll) percent; burn halves it as it halves any physical hit. */
  function selfHit(u, roll) {
    const sr = (v, k) => { const r = STAT_STAGE_RATIOS[6 + Math.max(-6, Math.min(6, (u.stages && u.stages[k]) | 0))]; return Math.floor((v * r[0]) / r[1]); };
    const A = Math.max(1, sr(u.stats.atk, 'atk')), D = Math.max(1, sr(u.stats.def, 'def'));
    let d = Math.floor(Math.floor(Math.floor((2 * u.level) / 5 + 2) * 40 * A / D) / 50) + 2;
    d = Math.floor((d * (100 - (roll | 0))) / 100);
    if (u.st === 3) d = Math.floor(d / 2);
    return Math.max(1, d);
  }

  // [rules:break] begin -- the ROM type chart's multiplier of moveId on def (UQ4.12, 0x1000 = 1x; game.js env.eff's rule): sim.js breaks() reads it
  function typeMult(att, def, moveId) {
    const mv = pack.moves[moveId], sp = pack.species[def.species];
    if (!mv || !sp) return 0x1000;
    let m = 0x1000;
    for (const d of [...new Set(sp.types)]) m = Math.floor((m * typeEffectiveness(pack, mv.type, d)) / 0x1000);
    return m;
  }
  // [rules:break] end
  // [cx:combat] begin -- the ROM rules the sim asks for (feature 'charge': the two-turn move's meta, a move's reach on a semi-invulnerable target;
  // feature 'rescue': the ROM Pokedex weight)
  const chargeMeta = (moveId) => chargeMoveMeta(pack, moveId);
  const invOf = (moveId, sinv) => reachMult(pack, moveId, sinv);
  const weightOf = (species) => (pack.species[species] ? pack.species[species].weight | 0 : 0);
  // [cx:combat] end
  return { forecast, resolve, pickCounter, accuracy, selfHit, ruleset, itemOnHp, itemTurn, itemSash, itemAfter, medicine, typesOf /* [genre:terrain] */, typeMult /* [rules:break] */, chargeMeta, invOf, weightOf /* [cx:combat] */ };
}
