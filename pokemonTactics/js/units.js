// pokemonTactics/js/units.js -- Unit records and MoveMeta from the pack (CONTRACT.md §4).
//
//   levelUpMoves(pack, species, level) -> int[]          the last four distinct level-up moves at or below `level` (tower_sets.js levelUpMoves, copied)
//   moveMeta(pack, moveId) -> MoveMeta                   { id, pp, maxPp, target, contact, kind: 'damage'|'selfStat'|'status'|'off', self, ... }
//     damage: + fx (the ROM's secondary effects Tactics runs: [{ k: 'status'|'confuse'|'flinch'|'tri'|'stat', s?, foe?, self?, chance }]),
//             drain / recoil (percent of the damage dealt, the engine's MOVE_ARGS) when the move has them
//     status: a category-2 move aimed at foes (target 1 or 6) that inflicts a major status (inflict: engine ST code), confuses (conf: true)
//             or lowers the foe's stats (foe: { stat: delta })
//   squadUnits(pack, { species: int[], level }) -> Unit[]   the player's squad, ids P0.. (nature 0, ability slot 0, no item, EV 0, IV 31: site choices)
//   foeUnits(pack, trainer) -> Unit[]                    a trainers_rom.js Trainer's party, ids F0.. (ROM moves as given; none -> levelUpMoves)
//   tacticsRuleset() -> ruleset                          the Arena's standard ruleset with level.battle = null (each Pokemon fights at its own level)
//   SURF_MOVE                                            the move id that lets a unit enter water (checked against the ROM's name by the ROM test)
//
// Stats are battleStats at the unit's own level under tacticsRuleset(), so they equal what combat.js's battles hold (the ROM test compares them).
// Every value is plain JSON (no typed arrays). NOTHING ROM-DERIVED IS WRITTEN HERE: ids and rules only. Pure ES module: no DOM, no clock, no storage.

import { resolveRuleset, battleStats, engineSupports } from '../../pokemonarena/js/rules.js';
import { learnableMoves } from '../../pokemonarena/js/tables.js';
import { EFFECTS, ADDITIONAL, compileData, T } from '../../pokemonarena/js/engine_data.js';
import { ST } from './status.js';
import { ABILITIES } from '../../pokemonarena/js/engine_abilities.js';
import { chargeSpec } from './charge.js';   // [cx:charge]

export const SURF_MOVE = 57;
export const PLAYER_IV = 31;          // site choice (CONTRACT.md §4): the Arena's famous sets use 31
const STAGES0 = () => ({ atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 });
const STAT6 = (v) => ({ hp: v, atk: v, def: v, spa: v, spd: v, spe: v });
const DAMAGE_TARGETS = [1, 5, 6, 11];          // (5 = "a random foe": Thrash, Outrage, Petal Dance -- aimed on the grid as a single-target move, code 1)
/** Damaging moves whose ROM mechanics are more than one previewDamage hit. Rules version 3 gives each a GRID version (sim.js; RULES.md "Moves"), so
 *  this list is what is still 'off': none of the engine kinds below has a grid rule yet. Site choice (RULES.md). */
export const OFF_EFFECT_KINDS = Object.freeze([]);
// [cx:charge] begin -- under rule feature 'charge' these 'off' reasons play as FFT charge time (charge.js): the move is a 'damage' move with chg / rch
export const CHARGE_OFF = Object.freeze(['semiinvuln', 'solarbeam', 'twoturn', 'recharge']);   // (integrated v1) the LEGACY offReason codes (offReason(mv, true)); under 'charge' these play as charge time, not as the 'act' grid kind (gk)
/** The MoveMeta a two-turn or recharge move has under rule feature 'charge' ({ ...damage meta, chg | rch, cself? }), or null (not one, or not run). */
export function chargeMoveMeta(pack, moveId) {
  const spec = chargeSpec(pack, moveId);
  if (!spec) return null;
  const m = moveMeta(pack, moveId, { charge: true });
  return m.kind === 'damage' ? { ...m, ...spec } : null;
}
// [cx:charge] end
/** The grid version of each damaging move kind that is more than one plain hit (RULES.md "Moves", site choices):
 *    multihit / triplekick / popbomb  N strikes in one exchange (shown xN), N drawn by the engine's own 35/35/15/15 rule or the ROM strike count
 *    recharge / twoturn / solarbeam / semiinvuln / skydrop   the hit lands NOW and the user is LOCKED (loses) its next phase: the charge or the
 *                                     recharge turn, as flinch costs a phase
 *    rampage     the hit, then the user is confused (the ROM's end-of-rampage fatigue)
 *    crash       a miss costs the user 1/2 of its max HP (engine 'crash' onMiss)
 *    mindblown   the user loses 1/2 of its max HP after using it (Mind Blown, Steel Beam)
 *    selfko / finalgambit   the user faints after the move (Explosion, Self-Destruct, Final Gambit)
 *    uturn       hit-and-run: the user keeps its whole MOV after the hit (the switch, on a grid)
 *    futuresight the damage is rolled now and lands at the start of the user's side's NEXT phase on that target
 *    firstturn   Fake Out: only the user's first action of the battle
 *    ohko        hits only a target of the same or lower level, at 30 + (level difference) percent
 *    suckerpunch hits only a target that can strike back at the user (it is "about to attack")
 *    focuspunch  fails if the user took damage since its own last phase (it lost its focus)
 *    rollout / furycutter   a CHAIN: each consecutive use by the same unit doubles the power (the engine's own power rule)
 *  -> { kind: string } or null for a plain hit. */
export function gridKind(mv) {
  const ef = EFFECTS[mv.effect];
  const k = ef ? ef.kind : '';
  if (['triplekick', 'popbomb', 'recharge', 'twoturn', 'solarbeam', 'semiinvuln', 'skydrop', 'rampage', 'crash', 'mindblown', 'finalgambit', 'uturn', 'futuresight',
    'firstturn', 'ohko', 'suckerpunch', 'focuspunch', 'rollout', 'furycutter'].includes(k)) return k;
  if (mv.strikeCount > 1 || (mv.bytes && (mv.bytes[5] & 1))) return 'multihit';
  if (mv.bytes && (mv.bytes[5] & 2)) return 'selfko';
  for (const a of mv.additional || []) { const ad = ADDITIONAL[a.effect]; if (ad && (ad.k === 'recharge' || ad.k === 'rampage')) return ad.k; }
  return null;
}
/** Why a damaging move is 'off', or null. Rules version 3 runs every engine kind on the grid (gridKind), so only a kind in OFF_EFFECT_KINDS is off.
 *  `legacy` = the rules of versions 1-2 (a saved battle): the old list (several strikes, a self-KO, a charge, recharge, rampage turn ... were off). */
export const LEGACY_OFF_KINDS = Object.freeze(['semiinvuln', 'solarbeam', 'twoturn', 'crash', 'mindblown', 'skydrop', 'futuresight', 'uturn',
  'finalgambit', 'triplekick', 'popbomb']);
export function offReason(mv, legacy = false) {
  const ef = EFFECTS[mv.effect];
  const list = legacy ? LEGACY_OFF_KINDS : OFF_EFFECT_KINDS;
  if (ef && list.includes(ef.kind)) return ef.kind;
  if (!legacy) return null;
  if (mv.strikeCount > 1 || (mv.bytes && (mv.bytes[5] & 1))) return 'multihit';
  if (mv.bytes && (mv.bytes[5] & 2)) return 'selfko';
  for (const a of mv.additional || []) { const ad = ADDITIONAL[a.effect]; if (ad && (ad.k === 'recharge' || ad.k === 'rampage')) return ad.k; }
  return null;
}
/** The self-targeted status moves the grid runs as kind 'selfStat' with a `sx` (self effect) field (RULES.md "Moves", site choices):
 *    heal    Recover, Soft-Boiled, Roost, Synthesis ... : the ROM fraction of max HP (1/2; Life Dew 1/4); no weather on the grid
 *    rest    full HP, then asleep 2 phases (the ROM's Rest)
 *    protect Protect, Detect and the other guards: until the user's next phase, the first attack aimed at it does nothing (and draws no counter)
 *    endure  until the user's next phase, a hit that would knock it out leaves it at 1 HP
 *    screen  Reflect / Light Screen / Aurora Veil: the user and every ally within 2 cells take half damage from physical / special / both hits
 *            until the end of the user side's second phase from now */
const SELF_FX = { heal: 'heal', rest: 'rest', protect: 'protect', endure: 'endure', screen: 'screen' };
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
export function moveMeta(pack, moveId, opts = null) {   // [cx:charge] opts.charge: the two-turn / recharge kinds play (rule feature 'charge')
  const mv = pack.moves[moveId];
  if (!mv) throw new RangeError('unknown move ' + String(moveId));
  const ef = EFFECTS[mv.effect];
  let kind = 'off', self = null, foe = null;
  const extra = {};
  const supported = engineSupports(pack).moves.has(moveId);
  if (mv.category !== 2 && DAMAGE_TARGETS.includes(mv.target) && supported) {
    kind = offReason(mv) ? 'off' : 'damage';
    // [cx:charge] (integrated v1) under rule feature 'charge' (opts.charge) a two-turn / recharge move is FFT charge time (chg / rch, charge.js), so it
    // carries no 'act' grid kind: the charge rule, not the act lock, plays it
    const chargeKind = !!(opts && opts.charge && CHARGE_OFF.includes(offReason(mv, true)));
    const gk = kind === 'damage' && !chargeKind ? gridKind(mv) : null;
    if (gk) extra.gk = gk;
    if (gk === 'multihit' || gk === 'triplekick' || gk === 'popbomb') extra.hits = mv.strikeCount > 1 ? [mv.strikeCount, mv.strikeCount] : gk === 'triplekick' ? [3, 3] : gk === 'popbomb' ? [10, 10] : [2, 5];
    if (kind === 'damage') {
      const args = compileData(pack).args;
      if (ef && ef.kind === 'drain' && Number.isInteger(args.drain[moveId])) extra.drain = args.drain[moveId];
      if (ef && ef.kind === 'recoil' && Number.isInteger(args.recoil[moveId])) extra.recoil = args.recoil[moveId];
      if ((ef && (ef.kind === 'drain' || ef.kind === 'recoil')) && extra.drain === undefined && extra.recoil === undefined) kind = 'off';   // no percent: not run
      const fx = secondariesOf(mv);
      if (fx.length) extra.fx = fx;
    }
  } else if (mv.target === 7 && ef && ef.kind === 'stats' && ef.self) { kind = 'selfStat'; self = { ...ef.self }; }
  else if (mv.target === 7 && ef && SELF_FX[ef.kind] && supported) {
    kind = 'selfStat'; self = {}; extra.sx = SELF_FX[ef.kind];
    if (ef.kind === 'heal') extra.frac = ef.w === 'quarter' ? 4 : 2;
    if (ef.kind === 'screen') extra.screen = ef.screen === 'reflect' ? 0 : ef.screen === 'light' ? 1 : 2;
  }
  // a status move that only changes the TARGET's stat stages (Leer, Growl, Tail Whip, Sand Attack, Smokescreen, String Shot, Screech, Charm...): kind
  // 'foeStat', aimed like a non-contact move at a foe; sim.js applies the stages after the ROM accuracy check
  else if (mv.category === 2 && (mv.target === 1 || mv.target === 6) && ef && ef.kind === 'stats' && ef.foe && !ef.self) { kind = 'foeStat'; foe = { ...ef.foe }; }
  else if (mv.category === 2 && (mv.target === 1 || mv.target === 6) && supported && ef) {
    const args = compileData(pack).args;
    if (ef.kind === 'status' && STATUS_OK.includes(args.statusType[moveId])) { kind = 'status'; extra.inflict = args.statusType[moveId]; }
    else if (ef.kind === 'confuse') { kind = 'status'; extra.conf = true; }
  }
  const target = mv.target === 5 ? 1 : mv.target;                            // (a random foe: aimed as a single target)
  if (mv.target === 5) extra.rnd = 1;                                          // [act] (sim.js legacyMoves: 'off' in a battle without the rule feature 'act')
  if (mv.flags && mv.flags.sound) extra.sound = true;                          // (reach.js rangeOf: a sound move carries 1-3)
  return { id: moveId, pp: mv.pp, maxPp: mv.pp, target, contact: !!(mv.flags && mv.flags.contact), kind, self, foe, ...extra };
}

const STATUS_OK = [ST.SLP, ST.PSN, ST.BRN, ST.PAR, ST.TOX];
/** The ROM secondary effects of a damaging move that Tactics runs (engine_data.js ADDITIONAL kinds status / confuse / flinch / tri / stat), in table
 *  order, each with its ROM chance (0 = always). Other kinds are left out (they do nothing in Tactics). */
export function secondariesOf(mv) {
  const out = [];
  for (const a of mv.additional || []) {
    const ad = ADDITIONAL[a.effect];
    if (!ad) continue;
    const chance = a.chance | 0;
    if (ad.k === 'status') out.push({ k: 'status', s: ad.s, chance });
    else if (ad.k === 'confuse' || ad.k === 'flinch' || ad.k === 'tri') out.push({ k: ad.k, chance });
    else if (ad.k === 'stat' && (ad.foe || ad.self)) out.push(ad.self ? { k: 'stat', self: { ...ad.self }, chance } : { k: 'stat', foe: { ...ad.foe }, chance });
  }
  return out;
}

/** The engine ST codes a species' types block (engine_exec.js setStatus: Fire burn; Ice freeze and frostbite; Poison and Steel poison; Electric paralysis). */
export function statusBlocks(pack, species) {
  const ty = pack.species[species].types, out = [];
  if (ty.includes(T.FIRE)) out.push(ST.BRN);
  if (ty.includes(T.ICE)) out.push(ST.FRZ, ST.FBT);
  if (ty.includes(T.POISON) || ty.includes(T.STEEL)) out.push(ST.PSN, ST.TOX);
  if (ty.includes(T.ELECTRIC)) out.push(ST.PAR);
  return out;
}

/** What a held item does in Tactics: the ROM's berries by hold-effect id (engine_items.js HOLD): Oran-type heal of `param` HP and Sitrus 1/4 at half
 *  HP or less, the status cures, Persim (confusion) and Lum (all). null for any other item. */
/** status.js runs only the CURE side of a berry (Persim, Lum, Cheri...); an HP berry (Oran, Sitrus) is the items track's, run through the Arena engine
 *  (combat.itemOnHp), so it is never eaten twice. */
export function cureBerry(b) { return b && (b.cures || b.conf) ? b : null; }
export function berryOf(pack, itemId) {
  const it = itemId ? pack.items[itemId] : null;
  if (!it) return null;
  const he = it.holdEffect, p = it.holdEffectParam | 0;
  if (he === 1) return { heal: p || 10 };
  if (he === 82) return { quarter: true };
  if (he === 2) return { cures: [ST.PAR] };
  if (he === 3) return { cures: [ST.SLP] };
  if (he === 4) return { cures: [ST.PSN, ST.TOX] };
  if (he === 5) return { cures: [ST.BRN] };
  if (he === 6) return { cures: [ST.FRZ, ST.FBT] };
  if (he === 8) return { conf: true };
  if (he === 9) return { cures: [ST.SLP, ST.PSN, ST.BRN, ST.FRZ, ST.PAR, ST.TOX, ST.FBT], conf: true };
  return null;
}

/** The unit's ability, as the engine's battles give it (engine.js: species.abilities[rec.abilitySlot] || 0) -> { ability: ROM name or '', abilityId }. */
export function abilityOf(pack, species, slot) {
  const sp = pack.species[species];
  const list = (sp && sp.abilities) || [];
  const id = list[slot | 0] || 0;
  return { abilityId: id, ability: id && pack.abilities[id] ? pack.abilities[id].name : '' };
}
/** The status codes (and -1 = confusion) the unit's ABILITY blocks: the engine's own statusImmune / confuseImmune hooks (Limber, Insomnia, Vital
 *  Spirit, Immunity, Magma Armor, Water Veil, Own Tempo ...), asked with no weather (the grid has none). */
export function abilityBlocks(name) {
  const h = name && ABILITIES[name];
  if (!h) return [];
  const out = [];
  const b = { wx: () => 0, terrain: () => 0, terrainActs: () => false };
  if (h.statusImmune) for (const st of [ST.SLP, ST.PSN, ST.BRN, ST.FRZ, ST.PAR, ST.TOX, ST.FBT]) { try { if (h.statusImmune(b, {}, st)) out.push(st); } catch (e) { /* a hook that needs a battle: not modelled */ } }
  if (h.confuseImmune) out.push(-1);
  return out;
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
    immune: [...new Set([...statusBlocks(pack, rec.species), ...abilityBlocks(abilityOf(pack, rec.species, rec.abilitySlot).ability)])],
    immune0: statusBlocks(pack, rec.species),   // [act] the type-only blocks: a battle without the rule feature 'act' (sim.js legacyMoves); createState removes it
    ...abilityOf(pack, rec.species, rec.abilitySlot),
    item: rec.heldItem | 0, berry: cureBerry(berryOf(pack, rec.heldItem | 0)),
    rec,
    item: rec.heldItem | 0,             // (items track) the item the unit CARRIES now (0 = none): what it holds in battle and what a foe drops (items.js)
    cell: -1, elev: 0,
    alive: true, moved: false, acted: false, from: -1,
  };
}

/** The player's squad at one level: ids P0.., moves = levelUpMoves. (quickr) `side` 1: the same rule for the foe side (ids F0..: the random quick battle's
 *  foes are built exactly like yours, so neither side is stronger by its IVs, nature or moves). */
export function squadUnits(pack, squad, side = 0) {
  const level = squad.level;
  return squad.species.map((species, slot) => {
    const sp = pack.species[species];
    if (!sp) throw new RangeError('unknown species ' + String(species));
    const moves = levelUpMoves(pack, species, level);
    if (!moves.length) throw new RangeError('species ' + species + ' knows no move at L' + level);
    const rec = { species, level, nature: 0, abilitySlot: 0, heldItem: 0, moves: moves.map((id) => ({ id, ppUps: 0 })), ev: STAT6(0), iv: STAT6(PLAYER_IV), gender: genderFor(sp) };
    return makeUnit(pack, side, slot, rec);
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
    // [t5] a member's OWN moves, IVs, EVs, nature, gender and ability (progress.js rollMember / gainExp / teach); a member without them: the last four
    // level-up moves of its level, IV 31, EV 0, nature 0, as before
    const own = Array.isArray(mb.moves) && mb.moves.length > 0 && mb.moves.every((id) => !!pack.moves[id]);
    const moves = own ? mb.moves.slice() : levelUpMoves(pack, mb.species, mb.level);
    if (!moves.length) throw new RangeError('species ' + mb.species + ' knows no move at L' + mb.level);
    const iv = mb.iv ? { ...STAT6(PLAYER_IV), ...mb.iv } : STAT6(PLAYER_IV), ev = mb.ev ? { ...STAT6(0), ...mb.ev } : STAT6(0);
    const slotA = Number.isInteger(mb.abilitySlot) ? mb.abilitySlot : Number.isInteger(mb.ability) ? mb.ability : 0;
    const rec = { species: mb.species, level: mb.level, nature: Number.isInteger(mb.nature) ? mb.nature : 0, abilitySlot: slotA, heldItem: mb.held | 0, moves: moves.map((id) => ({ id, ppUps: 0 })), ev, iv, gender: mb.gender || genderFor(sp) };
    const u = makeUnit(pack, 0, slot, rec);
    if (Number.isInteger(mb.hp)) u.hp = Math.max(1, Math.min(u.maxHp, mb.hp));       // the HP the member carries on the world map (absent = full)
    if (own && Array.isArray(mb.pp) && mb.pp.length === u.moves.length) u.moves.forEach((mv, k) => { mv.pp = Math.max(0, Math.min(mv.maxPp, mb.pp[k] | 0)); });   // [t5] the PP it carries ('carry')
    if (mb.st > 0) { u.st = mb.st | 0; u.sc = u.st === 6 /* TOX */ ? 1 : u.st === 1 /* SLP */ ? mb.sc | 0 : 0; }   // [t5] a status carried between battles ('carry'; a Center / HOME clears it); [t5-fix] a TOX counter starts again at 1, only a sleep keeps a count
    if (Array.isArray(mb.bond) && mb.bond.length) u.bond = mb.bond.map(([l, r]) => ['P' + l, r]);   // [track-b:support] the ranks this battle began with (support.js)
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
