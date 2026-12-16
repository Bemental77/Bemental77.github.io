// pokemonTactics/js/charge.js -- THE ROM'S TWO-TURN MOVES AS FINAL FANTASY TACTICS CHARGE TIME, and who can reach a semi-invulnerable Pokemon
// (rule feature 'charge', rules_features.js). This file reads the ROM's MOVE RECORDS only (no grid, no state): which moves charge, which put the
// user in the air / underground / underwater, which must recharge, and which moves still reach a semi-invulnerable target and for how much.
//
//   chargeSpec(pack, moveId) -> null | { chg: 'charge'|'air'|'ground'|'water', cself?: { stat: n } } | { rch: 1 }
//   reachMult(pack, moveId, sinv) -> 0 | 1 | 2       0: the move misses a target that is `sinv` ('air' | 'ground' | 'water'); else its damage factor
//   reachList(pack, sinv) -> [[moveId, mult], ...]   every move of the pack that reaches `sinv` (the forecast's, the tests')
//   sinvOfMove(moveId) -> 'air'|'ground'|'water'|null   which semi-invulnerable state a semi-invulnerable move gives its user
//
// TWO ROMS, TWO ENGINES (one zone = one ROM, RULES.md "Zones"):
//  * The Johto zone runs on the SoulGold hack, whose engine is pokeemerald-expansion's: a move's own FLAGS byte says whether it connects with a
//    semi-invulnerable target (move.bytes[8] bit 3 underground, bit 4 underwater, bits 5/6 airborne: the Arena engine's hitsInvulnFlag,
//    pokemonarena/js/engine_exec.js), and Earthquake / Magnitude, Surf / Whirlpool and Gust / Twister do double (engine_data.js NAMED.invulnDouble).
//    Its two-turn moves are its effect ids' kinds (engine_data.js EFFECTS: 'twoturn', 'solarbeam', 'semiinvuln') and its recharge the ADDITIONAL kind
//    'recharge'.
//  * The Kanto zone runs on Ultra Violet, a FireRed hack: FireRed's own engine, whose rules are the decomp's (pret/pokefirered @ ce6406d8):
//      - data/battle_scripts_1.s:240-243   BattleScript_EffectHit: jumpifnotmove MOVE_SURF; jumpifnostatus3 STATUS3_UNDERWATER; HITMARKER_IGNORE_UNDERWATER; sDMG_MULTIPLIER 2
//      - data/battle_scripts_1.s:829-833   BattleScript_EffectTrap: jumpifnotmove MOVE_WHIRLPOOL; ... STATUS3_UNDERWATER; HITMARKER_IGNORE_UNDERWATER; sDMG_MULTIPLIER 2
//      - data/battle_scripts_1.s:1822-1825 BattleScript_EffectTwister: STATUS3_ON_AIR; HITMARKER_IGNORE_ON_AIR; sDMG_MULTIPLIER 2
//      - data/battle_scripts_1.s:1837-1839 BattleScript_EffectEarthquake (and Magnitude, :1679-1687, which jumps into the same loop): STATUS3_UNDERGROUND; x2
//      - data/battle_scripts_1.s:1888-1891 BattleScript_EffectGust: STATUS3_ON_AIR; HITMARKER_IGNORE_ON_AIR; sDMG_MULTIPLIER 2
//      - data/battle_scripts_1.s:1916-1918 BattleScript_EffectThunder: HITMARKER_IGNORE_ON_AIR (no multiplier: x1)
//      - data/battle_scripts_1.s:2704-2705 BattleScript_EffectSkyUppercut: HITMARKER_IGNORE_ON_AIR (x1)
//      - src/battle_script_commands.c:966-991 AccuracyCalcHelper: any other move MISSES a target with STATUS3_ON_AIR / UNDERGROUND / UNDERWATER,
//        before any random draw
//      - src/battle_script_commands.c:1024 + data/battle_scripts_1.s:761-765: Fissure (EFFECT_OHKO, accuracycheck NO_ACC_CALC_CHECK_LOCK_ON) FAILS on
//        any semi-invulnerable target. (So Fissure reaches a digging Pokemon in Johto -- the hack's flags say so -- and not in Kanto.)
//      - src/battle_script_commands.c:8618-8632 setsemiinvulnerablebit: MOVE_FLY / MOVE_BOUNCE -> STATUS3_ON_AIR, MOVE_DIG -> UNDERGROUND,
//        MOVE_DIVE -> UNDERWATER (by move id)
//      - data/battle_scripts_1.s:777-806 (Razor Wind), 1061-1066 (Sky Attack), 1807-1819 (Skull Bash: +1 Defense on the charging turn),
//        1899-1914 (Solar Beam), 1969-2004 (Fly / Dig / Dive / Bounce): the first turn charges and spends the PP (BattleScriptFirstChargingTurn,
//        :794-806, ppreduce), the second strikes with HITMARKER_NO_PPDEDUCT
//      - data/battle_scripts_1.s:1107-1110 BattleScript_EffectRecharge: MOVE_EFFECT_RECHARGE, set by the hit (a miss does not recharge)
//    The Ultra Violet pack (rom_frlg.js loadFrlgPack) keeps each move's FireRed effect id from the Ultra Violet ROM (`effect3`), so the Kanto rules
//    run on that ROM's own effect bytes, with the effect ids of include/constants/battle_move_effects.h.
// The ids below are the decomp's constants (include/constants/moves.h, battle_move_effects.h): rules, not ROM content. Moves 1-354 have the same ids
// in both ROMs (rom_frlg.js; the uv test compares the names). Pure ES module: no DOM, no clock, no randomness.

import { EFFECTS, ADDITIONAL, NAMED } from '../../pokemonarena/js/engine_data.js';

export const MOVE = Object.freeze({ FLY: 19, SURF: 57, DIG: 91, WHIRLPOOL: 250, DIVE: 291, BOUNCE: 340 });
/** include/constants/battle_move_effects.h (pokefirered) */
export const EFFECT3 = Object.freeze({ HIT: 0, RAZOR_WIND: 39, TRAP: 42, SKY_ATTACK: 75, RECHARGE: 80, MAGNITUDE: 126, SKULL_BASH: 145, TWISTER: 146,
  EARTHQUAKE: 147, GUST: 149, SOLAR_BEAM: 151, THUNDER: 152, SEMI_INVULNERABLE: 155, SKY_UPPERCUT: 207 });
export const SINV = Object.freeze(['air', 'ground', 'water']);
const SG_SKULL_BASH_DEF = 1295, SG_METEOR_BEAM_SPA = 1297, SG_ELECTRO_SHOT = 3345;   // engine_data.js ADDITIONAL: the charge turn's own stat raise

export function sinvOfMove(id) {
  if (id === MOVE.FLY || id === MOVE.BOUNCE) return 'air';
  if (id === MOVE.DIG) return 'ground';
  if (id === MOVE.DIVE) return 'water';
  return null;
}
const isUv = (mv) => !!mv && mv.rom === 'uv' && Number.isInteger(mv.effect3);

export function chargeSpec(pack, moveId) {
  const mv = pack && pack.moves ? pack.moves[moveId] : null;
  if (!mv || mv.category === 2) return null;
  if (isUv(mv)) {
    const e = mv.effect3;
    if (e === EFFECT3.RAZOR_WIND || e === EFFECT3.SKY_ATTACK || e === EFFECT3.SOLAR_BEAM) return { chg: 'charge' };
    if (e === EFFECT3.SKULL_BASH) return { chg: 'charge', cself: { def: 1 } };
    if (e === EFFECT3.SEMI_INVULNERABLE) { const k = sinvOfMove(moveId); return k ? { chg: k } : null; }
    if (e === EFFECT3.RECHARGE) return { rch: 1 };
    return null;
  }
  const ef = EFFECTS[mv.effect], kind = ef && ef.kind;
  const adds = (id) => (mv.additional || []).some((a) => a.effect === id);
  if (kind === 'twoturn' || kind === 'solarbeam') {
    const out = { chg: 'charge' };
    if (adds(SG_SKULL_BASH_DEF)) out.cself = { def: 1 };
    else if (adds(SG_METEOR_BEAM_SPA) || adds(SG_ELECTRO_SHOT)) out.cself = { spa: 1 };
    return out;
  }
  if (kind === 'semiinvuln') { const k = sinvOfMove(moveId); return k ? { chg: k } : null; }
  for (const a of mv.additional || []) { const ad = ADDITIONAL[a.effect]; if (ad && ad.k === 'recharge') return { rch: 1 }; }
  return null;
}

const named = new Map();
function doubles(pack, sinv) {
  let m = named.get(pack);
  if (!m) {
    m = {};
    const byName = new Map();
    for (const mv of pack.moves) if (mv && !byName.has(mv.name)) byName.set(mv.name, mv.id);
    for (const k of SINV) m[k] = new Set((NAMED.invulnDouble[k] || []).map((n) => byName.get(n)).filter((x) => x !== undefined));
    named.set(pack, m);
  }
  return m[sinv];
}

export function reachMult(pack, moveId, sinv) {
  const mv = pack && pack.moves ? pack.moves[moveId] : null;
  if (!mv || SINV.indexOf(sinv) < 0) return 0;
  if (isUv(mv)) {
    const e = mv.effect3;
    if (sinv === 'air') return e === EFFECT3.GUST || e === EFFECT3.TWISTER ? 2 : e === EFFECT3.THUNDER || e === EFFECT3.SKY_UPPERCUT ? 1 : 0;
    if (sinv === 'ground') return e === EFFECT3.EARTHQUAKE || e === EFFECT3.MAGNITUDE ? 2 : 0;
    return (moveId === MOVE.SURF && e === EFFECT3.HIT) || (moveId === MOVE.WHIRLPOOL && e === EFFECT3.TRAP) ? 2 : 0;
  }
  const b = mv.bytes ? mv.bytes[8] | 0 : 0;
  const hits = sinv === 'ground' ? (b & 8) !== 0 : sinv === 'water' ? (b & 16) !== 0 : (b & (32 | 64)) !== 0;
  if (!hits) return 0;
  return doubles(pack, sinv).has(moveId) ? 2 : 1;
}

export function reachList(pack, sinv) {
  const out = [];
  for (const mv of pack.moves) { if (!mv) continue; const k = reachMult(pack, mv.id, sinv); if (k) out.push([mv.id, k]); }
  return out;
}
