// pokemonTactics/js/storage.js -- THE PC'S BOXES (RULES.md "The PC"): the games' storage system, 14 boxes of 30 places (6 x 5), each box with
// a name and a wallpaper. Pure ES module: every function returns a new run and never changes its input; no DOM, no clock, no storage.
//
// The run's shape (no new save schema: every field here is optional, and a run without them reads as the games' new PC):
//   run.box          Member[]   every stored Pokemon, in any order (pc.js / progress.js: at most BOX_MAX = 14 x 30)
//   member.bx        0..13      the box it is in             } set by layout(); a member without them (a catch, an older save) takes
//   member.slot      0..29      its place in that box       }  the first free place from the current box on, as the games store a catch
//   run.boxes        { cur, names: string[14] | null, walls: int[14] | null }   the box shown last; a name set with NAME; a wallpaper chosen
//
//   BOXES, PER_BOX, COLS, ROWS, NAME_MAX
//   layout(run)                        -> run with every stored member's bx / slot set (unique), run.boxes present
//   boxOf(run, b)                      -> Member|null [30] (the box's places, null = empty)
//   counts(run)                        -> int[14]
//   boxName(run, b, romWord)           -> the name set, or the ROM's default ("BOX" + n)
//   wallOf(run, b, defaults)           -> the wallpaper index (a chosen one, or defaults(b))
//   deposit(run, k, b, slot?)          -> { run, ok, why }   party member k into box b (a place given, or the first free)
//   withdraw(run, b, slot)             -> { run, ok, why }   into the party
//   place(run, from, to)               -> { run, ok, why }   from / to = { box: b, slot } or { party: k }: a move, a shift (swap), a store, a take
//   release(run, b, slot)              -> { run, ok }
//   rename(run, b, name) / setWall(run, b, w) / setCur(run, b)

import { MAX_ROSTER } from './progress.js';

export const BOXES = 14, PER_BOX = 30, COLS = 6, ROWS = 5, NAME_MAX = 8;
const clone = (v) => JSON.parse(JSON.stringify(v));
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

function boxesOf(run) {
  const B = run.boxes && typeof run.boxes === 'object' ? run.boxes : {};
  return {
    cur: isInt(B.cur, 0, BOXES - 1) ? B.cur : 0,
    names: Array.isArray(B.names) && B.names.length === BOXES ? B.names.map((s) => (typeof s === 'string' && s.length <= NAME_MAX ? s : '')) : null,
    walls: Array.isArray(B.walls) && B.walls.length === BOXES ? B.walls.map((w) => (Number.isInteger(w) && w >= 0 ? w : -1)) : null,
  };
}

/** every stored member placed: a member whose (bx, slot) is valid and not yet taken keeps it; the rest take the first free place from the
 *  current box on (wrapping), in their order in run.box */
export function layout(run0) {
  const run = clone(run0);
  run.box = Array.isArray(run.box) ? run.box : [];
  run.boxes = boxesOf(run);
  const taken = new Set(), loose = [];
  run.box.forEach((m, i) => {
    const k = m && isInt(m.bx, 0, BOXES - 1) && isInt(m.slot, 0, PER_BOX - 1) ? m.bx * PER_BOX + m.slot : -1;
    if (k >= 0 && !taken.has(k)) taken.add(k); else loose.push(i);
  });
  let at = run.boxes.cur * PER_BOX;
  for (const i of loose) {
    let n = 0;
    while (taken.has(at) && n < BOXES * PER_BOX) { at = (at + 1) % (BOXES * PER_BOX); n++; }
    if (taken.has(at)) break;                                       // (never: run.box is at most BOX_MAX)
    taken.add(at); run.box[i].bx = Math.floor(at / PER_BOX); run.box[i].slot = at % PER_BOX;
  }
  return run;
}
const laid = (run) => (run.boxes && run.box.every((m) => isInt(m.bx, 0, BOXES - 1) && isInt(m.slot, 0, PER_BOX - 1)) ? clone(run) : layout(run));
const indexAt = (run, b, s) => run.box.findIndex((m) => m.bx === b && m.slot === s);

export function boxOf(run0, b) {
  const run = laid(run0), out = Array(PER_BOX).fill(null);
  for (const m of run.box) if (m.bx === b) out[m.slot] = m;
  return out;
}
export function counts(run0) {
  const run = laid(run0), out = Array(BOXES).fill(0);
  for (const m of run.box) out[m.bx]++;
  return out;
}
export function boxName(run, b, romWord) {
  const B = boxesOf(run);
  return (B.names && B.names[b]) || String(romWord || 'BOX') + (b + 1);
}
export function wallOf(run, b, defaults) {
  const B = boxesOf(run);
  return B.walls && B.walls[b] >= 0 ? B.walls[b] : defaults(b);
}
const firstFree = (run, b) => { const t = new Set(run.box.filter((m) => m.bx === b).map((m) => m.slot)); for (let s = 0; s < PER_BOX; s++) if (!t.has(s)) return s; return -1; };

export function deposit(run0, k, b, slot = -1) {
  const run = laid(run0);
  if (!run.roster[k]) return { run: run0, ok: false, why: 'none' };
  if (run.roster.length <= 1) return { run: run0, ok: false, why: 'last-one' };
  const s = slot >= 0 ? slot : firstFree(run, b);
  if (s < 0) return { run: run0, ok: false, why: 'box-full' };
  if (indexAt(run, b, s) >= 0) return place(run0, { party: k }, { box: b, slot: s });
  const [m] = run.roster.splice(k, 1);
  m.bx = b; m.slot = s; run.box.push(m);
  return { run, ok: true };
}
export function withdraw(run0, b, s) {
  const run = laid(run0), i = indexAt(run, b, s);
  if (i < 0) return { run: run0, ok: false, why: 'none' };
  if (run.roster.length >= MAX_ROSTER) return { run: run0, ok: false, why: 'party-full' };
  const [m] = run.box.splice(i, 1);
  delete m.bx; delete m.slot;
  run.roster.push(m);
  return { run, ok: true };
}
/** the games' MOVE: from / to are places; a Pokemon put where one already is changes places with it (SHIFT); one put on the party side joins
 *  the party (or takes that party member's place, which goes to the box place it came from) */
export function place(run0, from, to) {
  const run = laid(run0);
  const get = (p) => (p.party !== undefined ? run.roster[p.party] || null : run.box[indexAt(run, p.box, p.slot)] || null);
  const a = get(from), bm = get(to);
  if (!a) return { run: run0, ok: false, why: 'none' };
  if (from.party !== undefined && to.party !== undefined) {                       // within the party: swap order
    const r = run.roster;
    if (!r[to.party]) { r.splice(from.party, 1); r.push(a); } else { r[from.party] = r[to.party]; r[to.party] = a; }
    return { run, ok: true };
  }
  if (from.box !== undefined && to.box !== undefined) {                           // box to box (any box): move, or shift with the one there
    if (bm) { bm.bx = from.box; bm.slot = from.slot; }
    a.bx = to.box; a.slot = to.slot;
    return { run, ok: true };
  }
  if (from.party !== undefined) {                                                 // party -> box place
    if (!bm && run.roster.length <= 1) return { run: run0, ok: false, why: 'last-one' };
    run.roster.splice(from.party, 1, ...(bm ? [bm] : []));
    if (bm) { run.box.splice(run.box.indexOf(bm), 1); delete bm.bx; delete bm.slot; }
    a.bx = to.box; a.slot = to.slot; run.box.push(a);
    return { run, ok: true };
  }
  // box place -> party
  const i = run.box.indexOf(a);
  if (!bm) {
    if (run.roster.length >= MAX_ROSTER) return { run: run0, ok: false, why: 'party-full' };
    run.box.splice(i, 1); delete a.bx; delete a.slot; run.roster.push(a);
    return { run, ok: true };
  }
  run.box.splice(i, 1); delete a.bx; delete a.slot;
  run.roster.splice(to.party, 1, a);
  bm.bx = from.box; bm.slot = from.slot; run.box.push(bm);
  return { run, ok: true };
}
export function release(run0, b, s) {
  const run = laid(run0), i = indexAt(run, b, s);
  if (i < 0) return { run: run0, ok: false };
  run.box.splice(i, 1);
  return { run, ok: true };
}
export function rename(run0, b, name) {
  const run = laid(run0);
  const nm = String(name || '').slice(0, NAME_MAX);
  if (!run.boxes.names) run.boxes.names = Array(BOXES).fill('');
  run.boxes.names[b] = nm;
  return run;
}
export function setWall(run0, b, w) {
  const run = laid(run0);
  if (!run.boxes.walls) run.boxes.walls = Array(BOXES).fill(-1);
  run.boxes.walls[b] = w;
  return run;
}
export function setCur(run0, b) { const run = laid(run0); run.boxes.cur = ((b % BOXES) + BOXES) % BOXES; return run; }
