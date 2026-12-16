// pokemonTactics/js/progress.js -- THE CAMPAIGN'S PROGRESSION AND ITS SAVE: EXP, level-ups, learnsets, evolution, recruits (all from the ROM's tables
// through the pack), and the versioned save record. Pure ES module: no DOM, no clock, no storage (boot.js does the localStorage reads and writes).
//
//   Member = { species, level, exp }        one Pokemon of the player's roster (moves are NOT stored: a member knows the last four level-up moves of its
//                                           level, the ROM learnset, so the newest four are learned automatically)
//   expAt(pack, species, level)             the ROM growth-rate table: EXP needed for `level` (pack.exp[species.growthRate][level])
//   expGain(pack, foeSpecies, foeLevel)     EXP for knocking out one foe: the Gen III trainer-battle formula, floor(floor(yield * L / 7) * 3 / 2)
//   gainExp(pack, member, exp)              -> { member, levels: [new levels], evolved: [{ from, to, level }], learned: [move ids] }
//   newMember(pack, species, level)         a member at the start of its level
//   evolutionAt(pack, species, level)       the ROM evolution a member at `level` takes (plain level-up evolution, method 1, no condition) or null
//   SAVE: encodeSave(run, battle) / decodeSave(pack, text, storyLen) -> the run or null (never throws), schema 2 (items track: the bag and each
//         member's held item); a schema-1 save is MIGRATED on load (an empty bag, nothing held), never refused
//
// Site choices (RULES.md): the KO-er takes all the EXP of its knock-out; nothing else gives EXP; a fainted unit is back after the stage.

import { levelUpMoves } from './units.js';

export const SAVE_SCHEMA = 2;
export const SAVE_SCHEMAS_READ = Object.freeze([1, 2]);
export const MAX_ROSTER = 12;

export function expAt(pack, species, level) {
  const sp = pack.species[species];
  const row = sp && pack.exp && pack.exp[sp.growthRate];
  if (!row) return 0;
  return row[Math.max(1, Math.min(100, level))] | 0;
}
export function expGain(pack, foeSpecies, foeLevel) {
  const sp = pack.species[foeSpecies];
  if (!sp) return 0;
  return Math.floor((Math.floor((sp.expYield * foeLevel) / 7) * 3) / 2);
}
export function evolutionAt(pack, species, level) {
  const sp = pack.species[species];
  if (!sp) return null;
  for (const e of sp.evolutions || []) {
    if (e.method === 1 && e.param > 0 && (!e.conditions || e.conditions.length === 0) && level >= e.param && pack.species[e.target]) return e.target;
  }
  return null;
}
export function newMember(pack, species, level) { return { species, level, exp: expAt(pack, species, level), held: 0 }; }

export function gainExp(pack, member, exp) {
  const m = { ...member, exp: member.exp + Math.max(0, exp | 0) };
  const levels = [], evolved = [], learned = [];
  const before = new Set(levelUpMoves(pack, m.species, m.level));
  while (m.level < 100 && m.exp >= expAt(pack, m.species, m.level + 1)) {
    m.level++; levels.push(m.level);
    const to = evolutionAt(pack, m.species, m.level);
    if (to !== null) { evolved.push({ from: m.species, to, level: m.level }); m.species = to; }
  }
  for (const id of levelUpMoves(pack, m.species, m.level)) if (!before.has(id)) learned.push(id);
  return { member: m, levels, evolved, learned };
}

/** The recruits a cleared stage offers: each defeated trainer's party member once (species + ROM level), in party order, duplicates of the same
 *  species and level kept once. */
export function recruitOptions(trainers) {
  const out = [], seen = new Set();
  for (const t of trainers) for (const p of t.trainer.party) { const k = p.species + ':' + p.level; if (!seen.has(k)) { seen.add(k); out.push({ species: p.species, level: p.level }); } }
  return out;
}

/* ------------------------------------------------------------------------------------------------ the save */
// { v: 2, kind: 'tactics.campaign', run: { starter, roster: Member[] (+ held), cleared, bag }, battle: null | { stage, deploy: int[], roster, seed, commands, bag }, at }
const isInt = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const okItem = (pack, id) => isInt(id, 1, 65535) && !!(pack.items && pack.items[id]);
function okMember(pack, m) { return m && typeof m === 'object' && isInt(m.species, 1, 65535) && !!pack.species[m.species] && isInt(m.level, 1, 100) && isInt(m.exp, 0, 0x7fffffff)
  && (m.held === undefined || m.held === 0 || okItem(pack, m.held)); }
/** A bag: { [itemId]: count 1..999 }, every id a ROM item. */
export function validBag(pack, bag) {
  if (!bag || typeof bag !== 'object' || Array.isArray(bag)) return false;
  return Object.entries(bag).every(([k, n]) => /^[0-9]+$/.test(k) && okItem(pack, Number(k)) && isInt(n, 1, 999));
}
/** A schema-1 save in the schema-2 shape: an empty bag, nothing held (the battle in progress starts from the same empty bag). */
export function migrateSave(s) {
  if (!s || typeof s !== 'object' || s.v !== 1) return s;
  const out = JSON.parse(JSON.stringify(s));
  out.v = SAVE_SCHEMA;
  if (out.run && typeof out.run === 'object') {
    out.run.bag = {};
    if (Array.isArray(out.run.roster)) out.run.roster = out.run.roster.map((m) => (m && typeof m === 'object' ? { ...m, held: 0 } : m));
  }
  if (out.battle && typeof out.battle === 'object') {
    out.battle.bag = {};
    if (Array.isArray(out.battle.roster)) out.battle.roster = out.battle.roster.map((m) => (m && typeof m === 'object' ? { ...m, held: 0 } : m));
  }
  return out;
}
export function validRun(pack, run, storyLen) {
  if (!run || typeof run !== 'object') return false;
  if (!isInt(run.starter, 1, 65535) || !pack.species[run.starter]) return false;
  if (!Array.isArray(run.roster) || run.roster.length < 1 || run.roster.length > MAX_ROSTER || !run.roster.every((m) => okMember(pack, m))) return false;
  if (!isInt(run.cleared, 0, storyLen)) return false;
  if (run.bag !== undefined && !validBag(pack, run.bag)) return false;          // (no bag yet: an empty one)
  return true;
}
function validBattle(run, b, storyLen) {
  if (b === null || b === undefined) return true;
  if (typeof b !== 'object' || !isInt(b.stage, 0, storyLen - 1) || b.stage > run.cleared) return false;
  if (!Array.isArray(b.deploy) || b.deploy.length < 1 || !b.deploy.every((i) => isInt(i, 0, run.roster.length - 1)) || new Set(b.deploy).size !== b.deploy.length) return false;
  if (!isInt(b.seed, 0, 0xffffffff) || !Array.isArray(b.commands) || !b.commands.every((c) => c && typeof c === 'object' && typeof c.t === 'string')) return false;
  if (!Array.isArray(b.roster) || b.roster.length !== b.deploy.length) return false;
  return true;
}
export function encodeSave(run, battle = null, at = 0) {
  return JSON.stringify({ v: SAVE_SCHEMA, kind: 'tactics.campaign', run, battle, at });
}
/** The run (and the suspended battle, if any) from a saved string, or null for anything that is not a whole, valid schema-1 save. Never throws. */
export function decodeSave(pack, text, storyLen) {
  let s;
  try { s = JSON.parse(text); } catch (_e) { return null; }
  if (!s || typeof s !== 'object' || !SAVE_SCHEMAS_READ.includes(s.v) || s.kind !== 'tactics.campaign') return null;
  s = migrateSave(s);
  if (s.battle && typeof s.battle === 'object' && s.battle.bag !== undefined && !validBag(pack, s.battle.bag)) return null;
  if (!validRun(pack, s.run, storyLen)) return null;
  if (s.battle && !validBattle(s.run, s.battle, storyLen)) return null;
  if (s.battle && !s.battle.roster.every((m) => okMember(pack, m))) return null;
  return { run: s.run, battle: s.battle || null, at: Number.isFinite(s.at) ? s.at : 0 };
}
