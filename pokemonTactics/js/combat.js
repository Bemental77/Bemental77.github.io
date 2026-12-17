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
import { applyAccStage, pokeMod, chain } from '../../pokemonarena/js/engine_calc.js';
import { STAT_STAGE_RATIOS, EFFECTS, T as TY } from '../../pokemonarena/js/engine_data.js';
import { MOVE_KINDS } from '../../pokemonarena/js/engine_moves.js';
import { targetsOf } from './reach.js';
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
import { actOn } from './rules_features.js';   // [act] the act-then-move rules (rule feature 'act')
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
    if (mon.v) mon.v.ff = unit.ff ? 1 : 0;                  // (rules version 3) Flash Fire's boost, once a Fire move fed it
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
  /** The accuracy check's percentage (engine_exec.js checkAccuracy, as a percent instead of a draw): 100 when the move cannot miss, else the move's
   *  accuracy at the accuracy / evasion stages (Keen Eye ignores a raised evasion), then the ability and item modifiers (Compound Eyes, Hustle,
   *  Sand Veil's 'evade' hook ...), never below 1. OHKO moves: 0 against a higher level, else 30 + the level difference (ohkoHit). No weather on the
   *  grid. With no battle (`b` null, the rules of version 2) only the stages apply, as before. */
  // [t5] (rule feature 'held') BrightPowder on the defender: the engine's own 'evade' value, x3686/4096 (engine_items.js), on a move that can miss
  const holdOf = (id) => (Number.isInteger(id) && id > 0 && pack.items[id] ? pack.items[id].holdEffect | 0 : 0);
  const bright = (def, state) => featOnC(state, 'held') && holdOf(def.item) === 22;
  function hitPctOf(mv, att, def, b = null, state = null) {   // [t5] (state: the battle's rule features)
    const ef = EFFECTS[mv.effect], K = ef ? MOVE_KINDS[ef.kind] : null;
    if (b && K && K.ohko) {
      if (def.level > att.level) return 0;
      const base = mv.type === TY.ICE && !(pack.species[att.species] && pack.species[att.species].types.includes(TY.ICE)) ? 20 : 30;
      return Math.max(1, Math.min(100, base + att.level - def.level));
    }
    if (mv.accuracy === 0 || mv.accuracy === undefined) return carryHit(att, 100);   // [cx:combat] (carryHit: a carrier's HIT is halved, rescue.js)
    let aStage = (att.stages && att.stages.acc) || 0, eStage = (def.stages && def.stages.eva) || 0;
    if (!b) { let acc0 = applyAccStage(mv.accuracy, aStage - eStage); if (bright(def, state)) acc0 = Math.floor((acc0 * 3686) / 4096); return carryHit(att, acc0 >= 100 ? 100 : Math.max(1, acc0)); }   // [cx:combat] [t5] (BrightPowder)
    const sb = b.scratch(), user = sb.act(0), t = sb.act(1);
    const c = sb.makeCtx(0, mv, ef, K || {}, {});
    { const sh = sb.abFn(user, 'sureHit'); if (sh && sh(sb, c)) return carryHit(att, 100); }   // [cx:combat]
    if (sb.abFn(user, 'noGuard') || sb.abFn(t, 'noGuard')) return carryHit(att, 100);
    if (sb.abFn(user, 'ignoreEva')) eStage = eStage > 0 ? 0 : eStage;
    if (sb.abFn(t, 'unaware', true)) aStage = 0;
    if (sb.abFn(user, 'unaware')) eStage = 0;
    let acc = applyAccStage(K && K.acc ? K.acc(c) : mv.accuracy, aStage - eStage);
    const mods = [];
    const af = sb.abFn(user, 'acc'); if (af) { const r = af(sb, c); if (r) mods.push(r); }
    const efn = sb.abFn(t, 'evade', true); if (efn) { const r = efn(sb, c); if (r) mods.push(r); }
    const ia = sb.itFn(user, 'acc'); if (ia) { const r = ia(sb, c); if (r) mods.push(r); }
    const ie = sb.itFn(t, 'evade'); if (ie) { const r = ie(sb, c); if (r) mods.push(r); }
    if (bright(def, state)) mods.push(3686);                                             // [t5] BrightPowder (never handed to the engine: items.js TACTICS_HOLD)
    if (mods.length) acc = pokeMod(acc, chain(mods));
    return carryHit(att, acc >= 100 ? 100 : Math.max(1, acc));                          // [cx:combat]
  }
  /** ONE hit's damage, as engine.js previewDamage computes it, plus what rules version 3 needs from the real hit (engine_exec.js runDamage):
   *    o.roll / o.crit   as previewDamage;   o.bp   a power already drawn (Magnitude, Present);   o.hit   the strike index (Triple Kick's power)
   *    o.chain           Rollout / Fury Cutter: how many times in a row the unit has used it
   *  and the target's ABILITY immunities in runDamage's order (the 'immune' hook -- Levitate, Volt / Water Absorb, Flash Fire, Wonder Guard,
   *  Soundproof --, then 'firstHit', then the powder rule). -> { d, immune: null | 'ability' | 'powder', sb (the scratch battle the hook ran on) } */
  function calc(b, moveId, o) {
    const mv = pack.moves[moveId], ef = EFFECTS[mv.effect], K = ef ? MOVE_KINDS[ef.kind] : null;
    if (!K || !K.dmg) return { d: b.previewDamage(0, moveId, { roll: o.roll, crit: o.crit }), immune: null };
    const sb = b.scratch();
    const user = sb.act(0), target = sb.act(1);
    if (user.hp <= 0 || target.hp <= 0) return { d: 0, immune: null };
    if (o.chain > 0) { if (ef.kind === 'furycutter') user.v.fc = o.chain; else if (ef.kind === 'rollout') user.v.roll = { mv: moveId, n: o.chain }; }
    const c = sb.makeCtx(0, mv, ef, K, {});
    c.crit = !!o.crit; c.roll = Number.isInteger(o.roll) ? o.roll : 0;
    const tc = sb.abFn(user, 'moveType');
    if (tc) { const nt = tc(sb, user, c); if (nt !== undefined && nt !== c.type) { c.type = nt.type !== undefined ? nt.type : nt; if (nt.boost) c.typeBoost = nt.boost; } }
    if (K.type) { const nt = K.type(c); if (nt !== undefined) c.type = nt; }
    if (K.cat) { const nc = K.cat(c); if (nc !== undefined) c.cat = nc; }
    if (o.bp > 0) c.bp = o.bp; else if (K.previewPrep) K.previewPrep(c); else if (K.prep) K.prep(c);
    if (c.skip) return { d: 0, immune: null };
    if (K.perHit) K.perHit(c, o.hit | 0);
    let ee = sb.typeEff(c.type, target, c);
    c.effInfo = ee; c.eff = ee.prod;
    if (ee.prod === 0) { const f0 = sb.abFn(target, 'immune', true); return { d: 0, immune: f0 && f0(sb, c) ? 'ability' : null, sb }; }
    const imf = sb.abFn(target, 'immune', true);
    if (imf && imf(sb, c)) return { d: 0, immune: 'ability', sb };
    if (mv.power > 0) { const fh = sb.abFn(target, 'firstHit', true); if (fh && fh(sb, c)) return { d: 0, immune: 'ability', sb }; }
    if (mv.flags.powder && (sb.hasType(target, TY.GRASS) || sb.abFn(target, 'overcoat', true) || sb.itFn(target, 'goggles'))) return { d: 0, immune: 'powder', sb };
    if (K.damage) { const f = K.previewDamage ? K.previewDamage(c) : K.damage(c); return { d: f >= 0 ? f : 0, immune: null }; }
    let d = sb.calcDamage(c);
    if (K.survive1 && d >= target.hp) d = target.hp - 1;
    return { d, immune: null };
  }
  /** What an absorbing ability did on the scratch battle (Volt / Water Absorb heal, Flash Fire's flag, Lightning Rod / Motor Drive / Sap Sipper's
   *  stage): { hp, stages, ff } or null. */
  function absorbOf(def, sb) {
    if (!sb) return null;
    const m = sb.act(1), stages = {};
    let moved = false;
    for (const k of STAGE_KEYS) { const was = (def.stages && def.stages[k]) | 0; if ((m.sg[k] | 0) !== was) { stages[k] = m.sg[k] | 0; moved = true; } }
    const ff = !!(m.v && m.v.ff) && !def.ff;
    if (m.hp === def.hp && !moved && !ff) return null;
    return { hp: Math.max(0, Math.min(def.maxHp, m.hp)), stages: moved ? stages : null, ff };
  }
  /** Rules version 3 modifiers on a hit's damage: a SCREEN on the defender (Reflect: physical, Light Screen: special, Aurora Veil: both) halves it;
   *  a unit on GUARD takes 2/3; a both-foes move (code 6) that will hit more than one unit does 3/4 to each (the ROM's doubles spread rule). */
  function modsOf(att, def, mv, state) {
    if (!actOn(state)) return 1;
    let f = 1;
    const sc = def.scr;
    if (sc && mv.category !== 2) { const cat = mv.category; if ((sc[2] | 0) > 0 || (sc[cat] | 0) > 0) f *= 0.5; }
    if (def.guard === 'guard') f *= 2 / 3;                                                 // GUARD (sim.js): 2/3 damage until its next phase
    if (mv.target === 6) {
      const k = att.moves ? att.moves.findIndex((x) => x.id === mv.id) : -1;
      if (k >= 0 && state.units && state.units.some((x) => x.id === att.id)) {
        const n = targetsOf(state, att.id, k, att.cell, def.cell).length;
        if (n > 1) f *= 0.75;
      }
    }
    return f;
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
  const v3 = (state) => !!(state && state.terrain && actOn(state));
  const chainOf = (att, mv) => (att.chain && att.chain.mv === mv.id ? att.chain.n | 0 : 0);
  // the crit stage: the move's own, plus the attacker's held item (Scope Lens, Leek, Lucky Punch: the engine's critBoost hook)
  function critOddsOf(mv, b, att = null, extra = 0) {   // [fh:combat] (extra: a back attack's +1)
    let st = (mv.critStage | 0) + ((att && att.focus) | 0) + (extra | 0);                 // [items3] Dire Hit: unit.focus critical-hit stages (item_use.js)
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
  /** The forecast's extra parts: the terrain's own part and the support (track-b), the facing / height part (fh: fx.fh, the terrain DEF then fx.tdef),
   *  then a semi-invulnerable target's factor (charge: sinvForecast). (integrated v1: one place for both rules paths) */
  function dressOf(r, fx, mv, state, def, moveId) {
    let out = r;
    if (fx && fx.fh) out = { ...r, terrain: { def: fx.tdef, avo: sure(mv) ? 0 : fx.tavo }, ...(fx.sup ? { support: { ...fx.sup } } : {}), fh: { ...fx.fh } };
    else if (fx && fx.sup) out = { ...r, terrain: { def: fx.def, avo: sure(mv) ? 0 : fx.tavo }, support: { ...fx.sup } };
    return sinvForecast(out, state, def, moveId);
  }
  function forecast(att, def, moveId, state = null) {
    const mv = moveOf(moveId), b = prepared(att, def);
    if (!v3(state)) {                                                                       // the rules of versions 1-2 (and no state): as before
      const pv = (roll, crit) => b.previewDamage(0, moveId, { roll, crit });
      const fx = fxOf(state, att, def);
      const r = applyFx({ min: pv(15, false), max: pv(0, false), critMin: pv(15, true), critMax: pv(0, true), hitPct: hitPctOf(mv, att, def, null, state), critOdds: critOddsOf(mv, b, att, fx && fx.crit) /* [items3] (att: Dire Hit) [fh:combat] */ }, fx, sure(mv));   // [genre:terrain] (applyFx)
      return dressOf(r, fx, mv, state, def, moveId);                                         // [track-b:support] [fh:combat] [cx:combat]
    }
    const chainN = chainOf(att, mv), f = modsOf(att, def, mv, state);
    const first = calc(b, moveId, { roll: 0, crit: false, chain: chainN });
    if (first.immune) return { min: 0, max: 0, critMin: 0, critMax: 0, hitPct: 100, critOdds: critOddsOf(mv, b, att), immune: first.immune };   // (an ability immunity: no facing / reach part)
    const pv = (roll, crit) => Math.floor(calc(b, moveId, { roll, crit, chain: chainN }).d * f);
    const fx = fxOf(state, att, def);
    let out = applyFx({ min: pv(15, false), max: pv(0, false), critMin: pv(15, true), critMax: pv(0, true), hitPct: hitPctOf(mv, att, def, b, state), critOdds: critOddsOf(mv, b, att, fx && fx.crit) /* [items3] (att: Dire Hit) [fh:combat] (crit) */ }, fx, sure(mv) || hitPctOf(mv, att, def, b, state) === 0);
    if (hitPctOf(mv, att, def, b, state) === 0) out.hitPct = 0;                                    // (an OHKO move on a higher level: it cannot hit)
    return dressOf(out, fx, mv, state, def, moveId);                                         // [track-b:support] [fh:combat] [cx:combat]
  }

  /** -> { hit, crit, roll, damage, immune?, absorb?, heal? }. Rules version 3 (a state that is not plain): the ability immunity first (no draw), then
   *  accuracy, then a random power (Magnitude, Present: the engine's own tables), then the crit and the roll. `o.hit` = the strike index. */
  function resolve(att, def, moveId, rand, state = null, o = null) {
    const fx = fxOf(state, att, def);                                                       // [genre:terrain]
    const mv = moveOf(moveId);
    if (!v3(state)) {
      const hitPct = fx && !sure(mv) ? Math.max(0, Math.min(100, hitPctOf(mv, att, def, null, state) - fx.avo)) : hitPctOf(mv, att, def, null, state);   // [genre:terrain]
      if (hitPct < 100 && !(rand(100) < hitPct)) return { hit: false, crit: false, roll: -1, damage: 0 };
      const b = prepared(att, def);
      const crit = rand(critOddsOf(mv, b, att, fx && fx.crit)) === 0;
      const roll = rand(16);
      return { hit: true, crit, roll, damage: fxDamage(b.previewDamage(0, moveId, { roll, crit }), fx) };   // [genre:terrain] (fxDamage)
    }
    const b = prepared(att, def), chainN = chainOf(att, mv), hitIdx = o && o.hit ? o.hit | 0 : 0;
    const probe = calc(b, moveId, { roll: 0, crit: false, chain: chainN, hit: hitIdx });
    if (probe.immune) return { hit: true, crit: false, roll: -1, damage: 0, immune: probe.immune, absorb: absorbOf(def, probe.sb) };
    const h0 = hitPctOf(mv, att, def, b, state);
    const hitPct = fx && !sure(mv) && h0 > 0 ? Math.max(0, Math.min(100, h0 - fx.avo)) : h0;
    if (!(o && o.noAcc) && (hitPct <= 0 || (hitPct < 100 && !(rand(100) < hitPct)))) return { hit: false, crit: false, roll: -1, damage: 0 };   // (o.noAcc: a later strike of a multi-strike move: one accuracy check, as the ROM)
    const ef = EFFECTS[mv.effect];
    let bp = 0;
    if (ef && ef.kind === 'magnitude') { const r = rand(100); const lv = r < 5 ? 4 : r < 15 ? 5 : r < 35 ? 6 : r < 65 ? 7 : r < 85 ? 8 : r < 95 ? 9 : 10; bp = [10, 30, 50, 70, 90, 110, 150][lv - 4]; }
    if (ef && ef.kind === 'present') {
      const r = rand(100);
      if (r >= 80) return { hit: true, crit: false, roll: -1, damage: 0, heal: Math.max(1, Math.floor(def.maxHp / 4)) };   // (Present heals the target 1/4)
      bp = r < 40 ? 40 : r < 70 ? 80 : 120;
    }
    const K = ef ? MOVE_KINDS[ef.kind] : null;
    const crit = K && K.noCrit ? false : rand(critOddsOf(mv, b, att, fx && fx.crit)) === 0;
    const roll = rand(16);
    const d = calc(b, moveId, { roll, crit, chain: chainN, bp, hit: hitIdx }).d;
    return { hit: true, crit, roll, damage: fxDamage(Math.floor(d * modsOf(att, def, mv, state)), fx) };   // [genre:terrain] (fxDamage)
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
    const mv = moveOf(moveId), fx = fxOf(state, att, def), h = v3(state) ? hitPctOf(mv, att, def, prepared(att, def), state) : hitPctOf(mv, att, def, null, state);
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

  /* ---- rules version 3: the ROM engine's ABILITY hooks on the grid (RULES.md "Abilities"). Each runs on a scratch copy of the pair's battle;
   *  the ones that are random draw through `rand` (sim.js rand on state.rng), so a replay draws the same numbers. ---- */
  /** The defender's hit reaction after a damaging hit that dealt `dealt` (Static, Poison Point, Flame Body, Effect Spore, Rough Skin on CONTACT;
   *  Weak Armor, Stamina, Justified ...): -> { att: { st, hp, stages }, def: { stages } } (only what changed) or null. */
  function onHit(att, def, moveId, dealt, rand) {
    const b = prepared(att, def).scratch();
    b.rand = rand;
    const um = b.act(0), dm = b.act(1);
    const f = b.abFn(dm, 'onHit', true);
    if (!f) return null;
    const mv = moveOf(moveId), ef = EFFECTS[mv.effect], K = (ef && MOVE_KINDS[ef.kind]) || {};
    const c = b.makeCtx(0, mv, ef, K, {});
    f(b, c, dealt);
    const diff = (unit, m) => {
      const out = {};
      if ((m.s | 0) !== ((unit.st | 0))) out.st = m.s | 0;
      if (m.hp !== unit.hp) out.hp = Math.max(0, m.hp);
      const sg = {}; let moved = false;
      for (const k of STAGE_KEYS) { const was = (unit.stages && unit.stages[k]) | 0; if ((m.sg[k] | 0) !== was) { sg[k] = m.sg[k] | 0; moved = true; } }
      if (moved) out.stages = sg;
      return Object.keys(out).length ? out : null;
    };
    const a = diff(att, um), d = diff(def, dm);
    return a || d ? { att: a, def: d } : null;
  }
  /** Intimidate (and any other 'onStart' entry ability that lowers the foe: the engine's own hook) of `holder` on `foe`: -> { stages } or null;
   *  the foe's own ability may block it (Own Tempo, Inner Focus, Oblivious, Clear Body ...). */
  function intimidate(holder, foe) {
    if (holder.ability !== 'Intimidate') return null;
    const b = prepared(holder, foe).scratch();
    const hm = b.act(0), fm = b.act(1), f = b.abFn(hm, 'onStart');
    if (!f) return null;
    f(b, hm);
    const stages = {}; let moved = false;
    for (const k of STAGE_KEYS) { const was = (foe.stages && foe.stages[k]) | 0; if ((fm.sg[k] | 0) !== was) { stages[k] = fm.sg[k] | 0; moved = true; } }
    return moved ? { stages } : { stages: null, blocked: true };
  }
  /** The flags status.js afterHit and sim.js read: the defender's Shield Dust / Inner Focus / Sturdy, the attacker's Serene Grace / Rock Head. */
  function abilityFlags(att, def) {
    const b = prepared(att, def), um = b.act(0), dm = b.act(1);
    return { shieldDust: !!b.abFn(dm, 'shieldDust', true), innerFocus: !!b.abFn(dm, 'innerFocus', true), sturdy: !!b.abFn(dm, 'sturdy', true),
      serene: !!b.abFn(um, 'serene'), rockHead: !!b.abFn(um, 'rockHead') };
  }
  /** A status move's own immunity (engine_moves.js status.use): a POWDER move on a Grass type (or Overcoat), an Electric status move on a target its
   *  type cannot touch (Thunder Wave on a Ground type). -> 'immune' or null. */
  function statusImmune(att, def, moveId) {
    const mv = moveOf(moveId), b = prepared(att, def), t = b.act(1);
    if (mv.flags && mv.flags.powder && (b.hasType(t, TY.GRASS) || b.abFn(t, 'overcoat', true) || b.itFn(t, 'goggles'))) return 'immune';
    if (mv.type === TY.ELECTRIC && b.typeEff(TY.ELECTRIC, t, null).prod === 0) return 'immune';
    return null;
  }

  // [catch] begin -- what a THROW reads (catch.js): the ball id of a bag item (the SoulGold item record's +6, pocket 3; host.ballOf reads the ROM) and
  // the target species' ROM catch rate (this zone's ROM: SoulGold +0x08, Ultra Violet +8), types and base Speed
  function ball(itemId) {
    if (!Number.isInteger(itemId) || !(itemId > 0) || !(host && host.ballOf) || medicinePocket(itemId) !== 3) return -1;
    const b = host.ballOf(itemId);
    return Number.isInteger(b) && b >= 0 ? b : -1;
  }
  function catchInfo(unit) {
    const sp = pack.species[unit.species];
    return { rate: sp ? sp.catchRate | 0 : 0, types: sp ? typesOf(unit) : [], baseSpe: sp && sp.baseStats ? sp.baseStats.spe | 0 : 0 };
  }
  // [catch] end
  // [items3] begin -- the bag item's effect on the grid (items.js effectOf: the ROM item-effect bytes), for item_use.js; null = none
  const itemEffect = (itemId) => (host && host.effectOf ? host.effectOf(itemId) : null);
  // [items3] end
  // [cx:combat] begin -- the ROM rules the sim asks for (feature 'charge': the two-turn move's meta, a move's reach on a semi-invulnerable target;
  // feature 'rescue': the ROM Pokedex weight)
  const chargeMeta = (moveId) => chargeMoveMeta(pack, moveId);
  const invOf = (moveId, sinv) => reachMult(pack, moveId, sinv);
  const weightOf = (species) => (pack.species[species] ? pack.species[species].weight | 0 : 0);
  // [cx:combat] end
  // [t5] (rule feature 'struggle', F22) the ROM's Struggle, by its name in the pack (sim.js struggleSync); 0 when the pack has none
  const struggleId = Math.max(0, pack.moves.findIndex((mv) => mv && mv.name === 'Struggle'));
  return { struggleId, holdOf /* [t5] */, forecast, resolve, pickCounter, accuracy, selfHit, ruleset, itemOnHp, itemTurn, itemSash, itemAfter, medicine, typesOf /* [genre:terrain] */, typeMult /* [rules:break] */, ball, catchInfo /* [catch] */, itemEffect /* [items3] */,
    onHit, intimidate, abilityFlags, statusImmune /* [act] */, chargeMeta, invOf, weightOf /* [cx:combat] */ };
}
