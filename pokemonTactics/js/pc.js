// pokemonTactics/js/pc.js -- WHERE A CAUGHT POKEMON GOES (RULES.md "Catching"): the party (the roster, at most MAX_ROSTER) or the PC box, the
// Pokedex's seen / caught lists, and the PC's withdraw / deposit / swap at a Pokemon Center. Pure ES module: every function returns new objects and
// never changes its input; no DOM, no clock, no storage. NOTHING ROM-DERIVED IS WRITTEN HERE.
//
// The run's pinned shape (save schema 6; progress.js owns the schema, its migration and its validation):
//   run.box   Member[]  at most BOX_MAX (the ROM PC's 14 boxes x 30)
//   run.dex   { seen: int[], caught: int[] }   sorted, unique ROM species
//   member.nick?  a nickname of at most NICK_MAX characters
//
//   dexOf(run)                            -> the run's dex, or (a run from before catching) the starter and the roster's species, seen and caught
//   seeAll(run, species[])                -> run with those species seen
//   memberOfCatch(pack, c, maxHpOf)       -> the Member a catch becomes: its level, its HP as it was caught (a Heal Ball's: full), its held item
//   placeCatches(run, caught, pack, maxHpOf) -> { run, placed: [{ species, level, to: 'party' | 'box', index }] }   party first while it has room
//   setNick(run, where, nick)             -> run with that member's nickname (where = { to, index }; '' removes it)
//   withdraw(run, k) / deposit(run, k) / swap(run, rosterK, boxK)   -> { run, ok, why }

import { newMember, rollMember, MAX_ROSTER } from './progress.js';   // [t5] (rollMember: rule feature 'genes')

export const BOX_MAX = 420;
export const NICK_MAX = 10;
const clone = (v) => JSON.parse(JSON.stringify(v));
const sortedUnique = (xs) => [...new Set(xs.filter((x) => Number.isInteger(x) && x > 0))].sort((a, b) => a - b);

export function dexOf(run) {
  if (run.dex && Array.isArray(run.dex.seen) && Array.isArray(run.dex.caught)) return { seen: run.dex.seen.slice(), caught: run.dex.caught.slice() };
  const own = sortedUnique([run.starter, ...(run.roster || []).map((m) => m.species), ...(run.box || []).map((m) => m.species)]);
  return { seen: own.slice(), caught: own.slice() };
}
export function seeAll(run, species) {
  const r = clone(run), d = dexOf(r);
  d.seen = sortedUnique([...d.seen, ...species]);
  r.dex = d;
  return r;
}
export function memberOfCatch(pack, c, maxHpOf, seed = null) {   // [t5] seed (an integer): the catch rolls its genes (rule feature 'genes': progress.js rollMember)
  const m = Number.isInteger(seed) ? rollMember(pack, c.species, c.level, seed) : newMember(pack, c.species, c.level);
  const max = maxHpOf ? maxHpOf(m) : c.maxHp;
  if (Number.isInteger(c.hp) && c.hp >= 1 && c.hp < c.maxHp) m.hp = Math.max(1, Math.min(max, c.hp));       // a Heal Ball's catch comes with full HP (catch.js)
  if (Number.isInteger(c.held) && c.held > 0 && pack.items && pack.items[c.held]) m.held = c.held;
  if (Number.isInteger(c.ball) && c.ball >= 1 && c.ball <= 27) m.ball = c.ball;   // [follow-ball] the ball it was caught in (its follower comes out of it)
  return m;
}
export function placeCatches(run, caught, pack, maxHpOf = null, seed = null) {   // [t5] seed: genes rolled per catch (seed + its index)
  const r = clone(run), placed = [], d = dexOf(r);
  if (!Array.isArray(r.box)) r.box = [];
  for (const [i, c] of (caught || []).entries()) {
    const m = memberOfCatch(pack, c, maxHpOf, Number.isInteger(seed) ? (seed + i * 0x9e3779b1) >>> 0 : null);
    d.seen = sortedUnique([...d.seen, c.species]);
    d.caught = sortedUnique([...d.caught, c.species]);
    if (r.roster.length < MAX_ROSTER) { r.roster.push(m); placed.push({ species: c.species, level: c.level, to: 'party', index: r.roster.length - 1 }); }
    else if (r.box.length < BOX_MAX) { r.box.push(m); placed.push({ species: c.species, level: c.level, to: 'box', index: r.box.length - 1 }); }
    else placed.push({ species: c.species, level: c.level, to: 'none', index: -1 });             // (a full PC: the ROM's "BOX ... was full")
  }
  r.dex = d;
  return { run: r, placed };
}
export function cleanNick(s) { return String(s || '').replace(/[\u0000-\u001f]/g, '').slice(0, NICK_MAX).trim(); }
export function setNick(run, where, nick) {
  const r = clone(run), list = where && where.to === 'box' ? r.box : r.roster, m = list && list[where.index];
  if (!m) return r;
  const n = cleanNick(nick);
  if (n) m.nick = n; else delete m.nick;
  return r;
}
export function withdraw(run, k) {
  const r = clone(run);
  if (!Array.isArray(r.box) || !r.box[k]) return { run, ok: false, why: 'no-member' };
  if (r.roster.length >= MAX_ROSTER) return { run, ok: false, why: 'party-full' };
  r.roster.push(r.box.splice(k, 1)[0]);
  return { run: r, ok: true, why: null };
}
export function deposit(run, k) {
  const r = clone(run);
  if (!Array.isArray(r.box)) r.box = [];
  if (!r.roster[k]) return { run, ok: false, why: 'no-member' };
  if (r.roster.length <= 1) return { run, ok: false, why: 'last-one' };
  if (r.box.length >= BOX_MAX) return { run, ok: false, why: 'box-full' };
  r.box.push(r.roster.splice(k, 1)[0]);
  return { run: r, ok: true, why: null };
}
export function swap(run, rk, bk) {
  const r = clone(run);
  if (!r.roster[rk] || !Array.isArray(r.box) || !r.box[bk]) return { run, ok: false, why: 'no-member' };
  const t = r.roster[rk]; r.roster[rk] = r.box[bk]; r.box[bk] = t;
  return { run: r, ok: true, why: null };
}
