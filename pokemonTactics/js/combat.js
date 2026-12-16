// pokemonTactics/js/combat.js -- the Combat interface (CONTRACT.md §6) over the Arena's battle engine, unchanged.
//
//   createCombat(pack) -> { forecast, resolve, pickCounter, ruleset }
//     forecast(att, def, moveId)          -> { min, max, critMin, critMax, hitPct, critOdds }   pure: no RNG, no state change
//     resolve(att, def, moveId, rand)     -> { hit, crit, roll, damage }   draws: accuracy rand(100) only when hitPct < 100; on a hit crit rand(critOdds), then roll rand(16)
//     pickCounter(def, att, moveIds)      -> moveId | null                 best ai.moveValue frac*acc, ties to the lowest index in moveIds
//     accuracy(att, def, moveId)          -> hitPct                        the staged accuracy of a status move (status.js useStatus)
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

const STAGE_KEYS = ['atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva'];

/** The Combat implementation for one pack. */
export function createCombat(pack) {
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
  function write(mon, unit) {
    mon.hp = unit.hp;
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
    if (mv.accuracy === 0 || mv.accuracy === undefined) return 100;
    const acc = applyAccStage(mv.accuracy, ((att.stages && att.stages.acc) || 0) - ((def.stages && def.stages.eva) || 0));
    return acc >= 100 ? 100 : Math.max(1, acc);
  }
  const critOddsOf = (mv) => E.critOdds[Math.max(0, Math.min(3, mv.critStage | 0))];

  function forecast(att, def, moveId) {
    const mv = moveOf(moveId), b = prepared(att, def);
    const pv = (roll, crit) => b.previewDamage(0, moveId, { roll, crit });
    return { min: pv(15, false), max: pv(0, false), critMin: pv(15, true), critMax: pv(0, true), hitPct: hitPctOf(mv, att, def), critOdds: critOddsOf(mv) };
  }

  function resolve(att, def, moveId, rand) {
    const mv = moveOf(moveId), hitPct = hitPctOf(mv, att, def);
    if (hitPct < 100 && !(rand(100) < hitPct)) return { hit: false, crit: false, roll: -1, damage: 0 };
    const crit = rand(critOddsOf(mv)) === 0;
    const roll = rand(16);
    const b = prepared(att, def);
    return { hit: true, crit, roll, damage: b.previewDamage(0, moveId, { roll, crit }) };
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

  function accuracy(att, def, moveId) { return hitPctOf(moveOf(moveId), att, def); }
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

  return { forecast, resolve, pickCounter, accuracy, selfHit, ruleset };
}
