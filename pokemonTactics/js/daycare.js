// pokemonTactics/js/daycare.js -- THE DAY CARE (RULES.md "The Day Care"): the games' Day-Care, at the node whose ROM maps hold the Day-Care
// house (Johto: Route 34, SoulGold's Emerald-engine Day Care, two Pokemon and Eggs; Kanto: Route 5, FireRed's Day-Care Man, one Pokemon, no Eggs).
// Pure ES module: every function returns a new run and never changes its input; no DOM, no clock, no storage.
//
// The games' rules (pokeemerald daycare.c, the same in FireRed's Route 5 house):
//   a Pokemon left there gains 1 EXP for each step the player takes; it never evolves there, and a move it learns when its four are full pushes
//     its oldest move out (DaycarePokemon_LearnMoves); taking it back costs $100 + $100 for each level it grew; it comes back healed;
//   every 256 steps, two Pokemon left together may make an Egg, at their compatibility in percent: an Undiscovered (no-eggs) Pokemon, two Dittos,
//     two of one gender, or no egg group in common (Ditto aside) never do; with Ditto 20; the same species 50; two species 20 (the player's own
//     Pokemon both: one trainer ID). The Egg is the first species of the mother's line (the non-Ditto parent's);
//   an Egg hatches after its species' egg cycles x 256 steps, at level 5.
// Steps here (site choice: the map is nodes, not tiles): each road walked on the world map counts STEPS_PER_ROAD steps.
//
// The run's shape (every field optional):
//   run.care   { mons: [{ m: Member, lv: its level when left }], steps: steps toward the next Egg check, egg: { species } | null }
//   run.eggs   [{ species, left: steps until it hatches }]   (the Eggs carried; at most EGGS_MAX)

import { gainExp } from './progress.js';
import { placeCatches } from './pc.js';
import { MAX_ROSTER } from './progress.js';
const maxPpOf = (pack, id) => (pack.moves[id] ? pack.moves[id].pp | 0 : 0);   // (progress.js keeps its own)
import { romFill } from './mart.js';

export const DAYCARE = Object.freeze({
  johto: Object.freeze({ node: 'route34', slots: 2, eggs: true, rom: 'sg' }),
  'kanto-uv': Object.freeze({ node: 'route5', slots: 1, eggs: false, rom: 'uv' }),
});
export const STEPS_PER_ROAD = 128, EGG_CHECK = 256, EGGS_MAX = 6, HATCH_LEVEL = 5;
export const dayCareAt = (zone, nodeId) => { const d = DAYCARE[zone]; return d && d.node === nodeId ? d : null; };

/** The Day-Care's lines (file offsets; romFill fills {FD}01 the player, 02 the Pokemon, 03 the number / price). */
export const DC_TEXT = Object.freeze({
  sg: Object.freeze({ eggFound: 0x338502, gotEgg: 0x338649, intro: 0x3387ce, which: 0x338823, fine: 0x33884a, oneMore: 0x338889, comeAgain: 0x3388f0,
    noMoney: 0x33890c, grown: 0x3389a6, teamFull: 0x3389c9, whichBack: 0x338a01, cost: 0x338a23, perfect: 0x338a4f, tookBack: 0x338a6d,
    justOne: 0x338a95, takeBack: 0x338ad0, hatched: 0xf4101d }),
  uv: Object.freeze({ intro: 0x19dd66, comeAgain: 0x19ddb2, which: 0x19ddbe, fine: 0x19ddf9, notYet: 0x19de3c, cost: 0x19de80, perfect: 0x19deaf,
    tookBack: 0x19decf, justOne: 0x19def5, grown: 0x19df56, teamFull: 0x19dfc2, noMoney: 0x19e001, hatched: 0x41b6fd }),
});

/** a Day-Care line from its ROM: {FD}01 the player, vals[0] the Pokemon, vals[1] the number (the hatch line's leading spaces trimmed) */
export function dcLine(rom, kind, key, vals = [], player = '') { const o = DC_TEXT[kind] && DC_TEXT[kind][key]; return o && rom ? romFill(rom, o, vals, { 1: player }).replace(/^\s+/, '') : ''; }

const clone = (v) => JSON.parse(JSON.stringify(v));
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

/** run.care read as a record (an old save has none) */
export function careOf(run) {
  const C = run && run.care && typeof run.care === 'object' ? run.care : {};
  return { mons: Array.isArray(C.mons) ? C.mons : [], steps: isInt(C.steps, 0, 1e9) ? C.steps : 0, egg: C.egg && Number.isInteger(C.egg.species) ? C.egg : null };
}
export const eggsOf = (run) => (Array.isArray(run && run.eggs) ? run.eggs : []);

/** party member k left at the Day-Care. why: 'one' (the last Pokemon in the party), 'full' (the Day-Care's places taken), 'none' */
export function leave(run0, k, slots) {
  const run = clone(run0), C = careOf(run);
  if (!run.roster[k]) return { run: run0, ok: false, why: 'none' };
  if (run.roster.length <= 1) return { run: run0, ok: false, why: 'one' };
  if (C.mons.length >= slots) return { run: run0, ok: false, why: 'full' };
  const [m] = run.roster.splice(k, 1);
  C.mons.push({ m, lv: m.level });
  run.care = C;
  return { run, ok: true };
}

/** what taking Day-Care Pokemon i back costs: { levels grown, price } (the games: $100 + $100 a level) */
export function priceOf(cm) { const levels = Math.max(0, cm.m.level - cm.lv); return { levels, price: 100 + 100 * levels }; }

/** Day-Care Pokemon i taken back into the party, paid for and healed. why: 'money', 'party' (the party full), 'none' */
export function takeBack(run0, i, pack) {
  const run = clone(run0), C = careOf(run), cm = C.mons[i];
  if (!cm) return { run: run0, ok: false, why: 'none' };
  const { levels, price } = priceOf(cm);
  if (run.roster.length >= MAX_ROSTER) return { run: run0, ok: false, why: 'party', levels, price };
  if ((run.money | 0) < price) return { run: run0, ok: false, why: 'money', levels, price };
  const m = cm.m;
  delete m.hp; delete m.st; delete m.sc;
  if (Array.isArray(m.moves)) m.pp = m.moves.map((id) => maxPpOf(pack, id));
  C.mons.splice(i, 1);
  run.roster.push(m);
  run.money = (run.money | 0) - price;
  run.care = C;
  return { run, ok: true, member: m, levels, price };
}

/* ---- Eggs ---- */
const groupsOf = (pack, s) => ((pack.species[s] || {}).eggGroups || []).filter((g) => g !== undefined && g !== null);
const isDitto = (pack, s) => (pack.species[s] || {}).natDex === 132;
/** the egg group the games call Undiscovered (no Eggs): the group Ditto's and the legendaries' tables give; read from the pack: a species with no
 *  group, or with the group number that marks "no eggs" in the ROM's table (Emerald's EGG_GROUP_UNDISCOVERED = 15) */
const UNDISCOVERED = 15;
const noEggs = (pack, s) => { const g = groupsOf(pack, s); return !g.length || g.includes(UNDISCOVERED); };
function genderOf(pack, m) {
  if (m.gender) return m.gender;
  const r = (pack.species[m.species] || {}).genderRatio;
  return r === 255 ? '-' : r === 254 ? 'F' : r === 0 ? 'M' : null;   // an older member with no gender: either
}
/** two Pokemon's compatibility in percent (the player's own: one trainer ID) */
export function compat(pack, a, b) {
  if (!a || !b || noEggs(pack, a.species) || noEggs(pack, b.species)) return 0;
  const da = isDitto(pack, a.species), db = isDitto(pack, b.species);
  if (da && db) return 0;
  if (da || db) return 20;
  const ga = genderOf(pack, a), gb = genderOf(pack, b);
  if (ga === '-' || gb === '-') return 0;
  if (ga && gb && ga === gb) return 0;
  if (!groupsOf(pack, a.species).some((g) => groupsOf(pack, b.species).includes(g))) return 0;
  return a.species === b.species ? 50 : 20;
}
/** the first species of s's line (the species nothing evolves into it from) */
export function baseOf(pack, s) {
  let cur = s;
  for (let n = 0; n < 4; n++) {
    const from = pack.species.findIndex((sp) => sp && (sp.evolutions || []).some((e) => e.target === cur));
    if (from <= 0) break;
    cur = from;
  }
  return cur;
}
/** the Egg two Pokemon make: the mother's line (with Ditto: the other parent's) */
export function eggSpecies(pack, a, b) {
  if (isDitto(pack, a.species)) return baseOf(pack, b.species);
  if (isDitto(pack, b.species)) return baseOf(pack, a.species);
  const mom = genderOf(pack, a) === 'F' ? a : genderOf(pack, b) === 'F' ? b : a;
  return baseOf(pack, mom.species);
}
export const hatchSteps = (pack, s) => Math.max(1, (pack.species[s] || {}).eggCycles | 0) * EGG_CHECK;

/** the Egg the Day-Care holds, carried away (the Day-Care Man's "You do want it, yes?" answered YES). why: 'none', 'full' */
export function takeEgg(run0, pack) {
  const run = clone(run0), C = careOf(run), E = eggsOf(run).slice();
  if (!C.egg) return { run: run0, ok: false, why: 'none' };
  if (E.length >= EGGS_MAX) return { run: run0, ok: false, why: 'full' };
  E.push({ species: C.egg.species, left: hatchSteps(pack, C.egg.species) });
  C.egg = null; run.care = C; run.eggs = E;
  return { run, ok: true };
}

/** the player walks `steps` steps: the Day-Care Pokemon grow (1 EXP a step), an Egg may be made (one check each 256 steps, `rand(k)` -> 0..99),
 *  the Eggs carried count down and hatch. -> { run, grew: [{ i, levels }], egg: bool, hatched: [{ species, to, index }] } */
export function walk(run0, pack, steps, { eggs = true, rand = () => 99, maxHpOf = null, seed = null } = {}) {
  let run = clone(run0);
  const C = careOf(run), grew = [], hatched = [];
  let egg = false;
  if (steps <= 0) return { run: run0, grew, egg, hatched };
  for (const [i, cm] of C.mons.entries()) {
    const g = gainExp(pack, cm.m, steps, { hold: true, friend: false });   // (friend) no friendship from the Day-Care's levels
    const m = g.member;
    for (const id of g.ask) { if (!Array.isArray(m.moves) || m.moves.includes(id)) continue; m.moves.shift(); m.pp.shift(); m.moves.push(id); m.pp.push(maxPpOf(pack, id)); }
    cm.m = m;
    if (g.levels.length) grew.push({ i, levels: g.levels.length });
  }
  if (eggs && C.mons.length === 2 && !C.egg) {
    const pct = compat(pack, C.mons[0].m, C.mons[1].m);
    let s = C.steps + steps, k = 0;
    while (s >= EGG_CHECK && !C.egg) { s -= EGG_CHECK; if (pct > 0 && rand(k++) < pct) C.egg = { species: eggSpecies(pack, C.mons[0].m, C.mons[1].m) }; }
    C.steps = C.egg ? 0 : s; egg = !!C.egg;
  }
  if (C.mons.length || C.egg || run.care) run.care = C;
  const left = [];
  for (const e of eggsOf(run)) {
    const n = e.left - steps;
    if (n > 0) { left.push({ species: e.species, left: n }); continue; }
    const p = placeCatches(run, [{ species: e.species, level: HATCH_LEVEL }], pack, maxHpOf, Number.isInteger(seed) ? (seed + hatched.length * 7919) >>> 0 : null);
    run = { ...p.run, eggs: run.eggs };
    hatched.push({ species: e.species, to: p.placed[0].to, index: p.placed[0].index });
  }
  if (run.eggs !== undefined || left.length) run.eggs = left;
  return { run, grew, egg, hatched };
}
