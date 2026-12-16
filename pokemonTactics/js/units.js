// pokemonTactics/js/units.js -- Unit records and MoveMeta from the pack (CONTRACT.md §4).
//
//   levelUpMoves(pack, species, level) -> int[]          the last four distinct level-up moves at or below `level` (tower_sets.js levelUpMoves, copied)
//   moveMeta(pack, moveId) -> MoveMeta                   { id, pp, maxPp, target, contact, kind: 'damage'|'selfStat'|'off', self }
//   squadUnits(pack, { species: int[], level }) -> Unit[]   the player's squad, ids P0.. (nature 0, ability slot 0, no item, EV 0, IV 31: site choices)
//   foeUnits(pack, trainer) -> Unit[]                    a trainers_rom.js Trainer's party, ids F0.. (ROM moves as given; none -> levelUpMoves)
//   tacticsRuleset() -> ruleset                          the Arena's standard ruleset with level.battle = null (each Pokemon fights at its own level)
//   SURF_MOVE                                            the move id that lets a unit enter water (checked against the ROM's name by the ROM test)
//
// Stats are battleStats at the unit's own level under tacticsRuleset(), so they equal what combat.js's battles hold (the ROM test compares them).
// Every value is plain JSON (no typed arrays). NOTHING ROM-DERIVED IS WRITTEN HERE: ids and rules only. Pure ES module: no DOM, no clock, no storage.

import { resolveRuleset, battleStats, engineSupports } from '../../pokemonarena/js/rules.js';
import { learnableMoves } from '../../pokemonarena/js/tables.js';
import { EFFECTS, ADDITIONAL } from '../../pokemonarena/js/engine_data.js';

export const SURF_MOVE = 57;
export const PLAYER_IV = 31;          // site choice (CONTRACT.md §4): the Arena's famous sets use 31
const STAGES0 = () => ({ atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 });
const STAT6 = (v) => ({ hp: v, atk: v, def: v, spa: v, spd: v, spe: v });
const DAMAGE_TARGETS = [1, 6, 11];
/** Damaging moves whose ROM mechanics are more than one previewDamage hit with no effect on the user (a charge turn, a semi-invulnerable turn,
 *  recoil, draining, a crash, a self-KO, a recharge or rampage turn, several strikes, a delayed or switching hit). M1 resolves a move as ONE
 *  previewDamage hit, so these would be played wrong; they are 'off' (greyed) until M2 runs them. Site choice (RULES.md). */
export const OFF_EFFECT_KINDS = Object.freeze(['semiinvuln', 'solarbeam', 'twoturn', 'recoil', 'drain', 'crash', 'mindblown', 'skydrop', 'futuresight', 'uturn',
  'finalgambit', 'triplekick', 'popbomb']);
/** Why a damaging move is 'off' in M1, or null. Engine facts used: bytes[5] bit 0 = 2-5 hits, bit 1 = the user faints (engine_exec.js hitsOf,
 *  the Explosion rule); ADDITIONAL k 'recharge' / 'rampage'. */
export function offReason(mv) {
  const ef = EFFECTS[mv.effect];
  if (ef && OFF_EFFECT_KINDS.includes(ef.kind)) return ef.kind;
  if (mv.strikeCount > 1 || (mv.bytes && (mv.bytes[5] & 1))) return 'multihit';
  if (mv.bytes && (mv.bytes[5] & 2)) return 'selfko';
  for (const a of mv.additional || []) { const ad = ADDITIONAL[a.effect]; if (ad && (ad.k === 'recharge' || ad.k === 'rampage')) return ad.k; }
  return null;
}

/** The ruleset Tactics battles run under: a JSON copy of the Arena's standard one, id 'tactics-m1', level.battle = null. */
export function tacticsRuleset() {
  const R = JSON.parse(JSON.stringify(resolveRuleset('arena-gen3-standard')));
  R.id = 'tactics-m1';
  R.level.battle = null;
  return R;
}
let rulesetMemo = null;
const ruleset = () => (rulesetMemo || (rulesetMemo = tacticsRuleset()));

/** The last four distinct level-up moves a species knows at `level` (copied rule of tower_sets.js levelUpMoves). */
export function levelUpMoves(pack, species, level) {
  const sp = pack.species[species];
  if (!sp) return [];
  const out = [];
  for (const [mv, lv] of sp.levelUp) { if (lv > level || out.includes(mv)) continue; out.push(mv); if (out.length > 4) out.shift(); }
  return out;
}

/** What Tactics knows about one move (CONTRACT.md §4 `kind` rule). */
export function moveMeta(pack, moveId) {
  const mv = pack.moves[moveId];
  if (!mv) throw new RangeError('unknown move ' + String(moveId));
  const ef = EFFECTS[mv.effect];
  let kind = 'off', self = null, foe = null;
  if (mv.category !== 2 && DAMAGE_TARGETS.includes(mv.target) && engineSupports(pack).moves.has(moveId)) kind = offReason(mv) ? 'off' : 'damage';
  else if (mv.target === 7 && ef && ef.kind === 'stats' && ef.self) { kind = 'selfStat'; self = { ...ef.self }; }
  // a status move that only changes the TARGET's stat stages (Leer, Growl, Tail Whip, Sand Attack, Smokescreen, String Shot, Screech, Charm...): aimed like a
  // non-contact move at a foe; its stage changes are applied by sim.js after the ROM accuracy check
  else if (mv.category === 2 && (mv.target === 1 || mv.target === 6) && ef && ef.kind === 'stats' && ef.foe && !ef.self) { kind = 'foeStat'; foe = { ...ef.foe }; }
  return { id: moveId, pp: mv.pp, maxPp: mv.pp, target: mv.target, contact: !!(mv.flags && mv.flags.contact), kind, self, foe };
}

const typeIdOf = (pack, name) => { const t = pack.types.find((x) => x && x.name === name); return t ? t.id : -1; };
const genderFor = (sp) => (sp.genderRatio === 255 ? '-' : sp.genderRatio === 254 ? 'F' : 'M');          // (as tower_sets.js genderFor)

function makeUnit(pack, side, slot, rec) {
  const sp = pack.species[rec.species];
  if (!sp) throw new RangeError('unknown species ' + String(rec.species));
  const st = battleStats({ species: rec.species, level: rec.level, nature: rec.nature, ivs: rec.iv, evs: rec.ev }, pack, ruleset());
  const fly = typeIdOf(pack, 'Flying'), wat = typeIdOf(pack, 'Water');
  const learn = learnableMoves(pack, rec.species);
  return {
    id: (side === 0 ? 'P' : 'F') + slot, side, slot,
    species: rec.species, level: rec.level,
    traits: { flying: sp.types.includes(fly), water: sp.types.includes(wat), surf: !!learn && learn.all.includes(SURF_MOVE) },
    baseSpe: sp.baseStats.spe,
    maxHp: st.hp, hp: st.hp,
    stats: { atk: st.atk, def: st.def, spa: st.spa, spd: st.spd, spe: st.spe },
    stages: STAGES0(),
    moves: rec.moves.map((m) => moveMeta(pack, m.id)),
    rec,
    item: rec.heldItem | 0,             // (items track) the item the unit CARRIES now (0 = none): what it holds in battle and what a foe drops (items.js)
    cell: -1, elev: 0,
    alive: true, moved: false, acted: false, from: -1,
  };
}

/** The player's squad at one level: ids P0.., moves = levelUpMoves. */
export function squadUnits(pack, squad) {
  const level = squad.level;
  return squad.species.map((species, slot) => {
    const sp = pack.species[species];
    if (!sp) throw new RangeError('unknown species ' + String(species));
    const moves = levelUpMoves(pack, species, level);
    if (!moves.length) throw new RangeError('species ' + species + ' knows no move at L' + level);
    const rec = { species, level, nature: 0, abilitySlot: 0, heldItem: 0, moves: moves.map((id) => ({ id, ppUps: 0 })), ev: STAT6(0), iv: STAT6(PLAYER_IV), gender: genderFor(sp) };
    return makeUnit(pack, 0, slot, rec);
  });
}

/** A ROM trainer's party as foe units: ids F0.., the ROM's moves, item, ability slot, nature, IVs and EVs as given. */
export function foeUnits(pack, trainer) {
  return trainer.party.map((p, slot) => {
    const sp = pack.species[p.species];
    if (!sp) throw new RangeError('unknown species ' + String(p.species));
    const ids = p.moves.length ? p.moves.slice() : levelUpMoves(pack, p.species, p.level);
    const rec = { species: p.species, level: p.level, nature: p.nature, abilitySlot: p.abilitySlot, heldItem: p.heldItem, moves: ids.map((id) => ({ id, ppUps: 0 })), ev: { ...p.ev }, iv: { ...p.iv }, gender: genderFor(sp) };
    return makeUnit(pack, 1, slot, rec);
  });
}

/** The campaign's deployed roster: ids P0.., each member at its own level, the player's record rule (as squadUnits), at its carried HP (member.hp). */
export function memberUnits(pack, members) {
  return members.map((mb, slot) => {
    const sp = pack.species[mb.species];
    if (!sp) throw new RangeError('unknown species ' + String(mb.species));
    const moves = levelUpMoves(pack, mb.species, mb.level);
    if (!moves.length) throw new RangeError('species ' + mb.species + ' knows no move at L' + mb.level);
    const rec = { species: mb.species, level: mb.level, nature: 0, abilitySlot: 0, heldItem: mb.held | 0, moves: moves.map((id) => ({ id, ppUps: 0 })), ev: STAT6(0), iv: STAT6(PLAYER_IV), gender: genderFor(sp) };
    const u = makeUnit(pack, 0, slot, rec);
    if (Number.isInteger(mb.hp)) u.hp = Math.max(1, Math.min(u.maxHp, mb.hp));       // the HP the member carries on the world map (absent = full)
    return u;
  });
}

/** Several ROM trainers' parties as ONE foe army: ids F0.. in trainer order then party order; each unit starts at its own trainer's anchor cell
 *  (`anchor`, read by sim.createState) and remembers its trainer (`trainer`: the index in `trainers`). */
export function armyUnits(pack, trainers, anchors) {
  const out = [];
  trainers.forEach((t, ti) => {
    for (const u of foeUnits(pack, t)) { u.slot = out.length; u.id = 'F' + u.slot; u.anchor = anchors[ti]; u.trainer = ti; out.push(u); }
  });
  return out;
}

/* ---- items track: WILD units. A wild Pokemon's held item comes from the ROM's species record (heldItems: common / rare) and is rolled when the stage
 *  begins, by sim.createState (the items.js wildHeld rule on the stage seed's own draw), so a carrier's marker shows the result before any fight. ---- */
/** Wild foes: ids F<slot>.., the player's record rule at the given level (levelUpMoves, IV 0); `wild` = the species' ROM held-item slots. */
export function wildUnits(pack, list, anchor) {
  return list.map((w, slot) => {
    const sp = pack.species[w.species];
    if (!sp) throw new RangeError('unknown species ' + String(w.species));
    const moves = levelUpMoves(pack, w.species, w.level);
    const rec = { species: w.species, level: w.level, nature: 0, abilitySlot: 0, heldItem: 0, moves: moves.map((id) => ({ id, ppUps: 0 })), ev: STAT6(0), iv: STAT6(0), gender: genderFor(sp) };
    const u = makeUnit(pack, 1, slot, rec);
    u.wild = { common: sp.heldItems ? sp.heldItems.common | 0 : 0, rare: sp.heldItems ? sp.heldItems.rare | 0 : 0 };
    if (Number.isInteger(anchor)) u.anchor = anchor;
    return u;
  });
}
