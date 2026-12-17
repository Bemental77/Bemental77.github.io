// pokemonTactics/js/reach.js -- MOV, Dijkstra reach and path, attack shapes, target lists, spawn BFS.
// CORE module (CONTRACT.md section 5). Pure; imports only terrain.js. Every loop runs in DIRS order and every tie goes to the
// lower cell index (CONTRACT.md section 1).

import { DIRS, neighbor, stepTo, canStand } from './terrain.js';
import { seenSet, isHidden } from './fog.js';   // [mapx:fog]
import { actOn } from './rules_features.js';   // [act] the act-then-move rules (rule feature 'act')
import { fhOn, reachFh, pathFh, cellRange, HEIGHT } from './facing.js';   // [fh:reach] climbing costs movement; a move's reach depends on the height difference

/** MOV = 4, +1 if base Speed >= 100, -1 if base Speed <= 50, +1 for Flying types (plan section 2; a site choice); then the unit's Speed
 *  STAGES move it (site choice, RULES.md "Speed"): +1 MOV per 2 stages up (Agility, Rock Polish: +2 stages = +1 MOV), -1 MOV per stage down
 *  (String Shot -1, Scary Face and Cotton Spore -2). Never below 1. */
export function movOf(unit, state = null) {
  let m = 4;
  if (unit.baseSpe >= 100) m += 1;
  if (unit.baseSpe <= 50) m -= 1;
  if (unit.traits && unit.traits.flying) m += 1;
  const sg = state && !actOn(state) ? 0 : (unit.stages && unit.stages.spe) | 0;   // (a version-1 battle: MOV from the species only)
  if (sg > 0) m += Math.floor(sg / 2);
  else if (sg < 0) m += sg;
  return Math.max(1, m);
}

/** CANTER (site choice, RULES.md "A turn"): the MOV a unit keeps after it has MOVED and then acted. Flying types and base Speed >= 100: 2 (Engage's
 *  Canter); everyone else 0. A unit that acts WITHOUT moving first keeps its whole MOV (Final Fantasy Tactics: act, then move). */
export function canterOf(unit) {
  return (unit.traits && unit.traits.flying) || unit.baseSpe >= 100 ? 2 : 0;
}

/** A move's range on the grid (site choice, RULES.md "Range"): [lo, hi] in cells.
 *    contact moves 1; a status or stat-lowering move (Leer, Growl, Thunder Wave, Sleep Powder) 1-3; a SOUND move (Growl, Screech, Roar ...) 1-3;
 *    every other non-contact move 1-2. Code 11 (all adjacent) is the four cells around the user and is not ranged. */
export function rangeOf(m) {
  if (!m) return [1, 1];
  if (m.contact) return [1, 1];
  if (m.kind === 'status' || m.kind === 'foeStat' || m.sound) return [1, 3];
  return [1, 2];
}

export function unitById(state, id) {
  for (const u of state.units) if (u.id === id) return u;
  return null;
}

/** The living unit standing on `cell`, or null. */
export function unitAt(state, cell) {
  if (cell < 0) return null;
  for (const u of state.units) if (u.alive && u.cell === cell) return u;
  return null;
}

function manhattan(w, a, b) { return Math.abs((a % w) - (b % w)) + Math.abs(((a / w) | 0) - ((b / w) | 0)); }

/** Dijkstra from the unit's cell with budget movOf(unit) (or, for a unit that has already acted, its remaining `canto`). Queue order (cost,
 *  cell). Enemies block; allies are passable but are not stops. Returns { cost[] (-1 = not reached), prev[] (-1), stops[] ascending, start included }. */
export function reach(state, unitId, budgetOverride) {
  const u = unitById(state, unitId);
  const t = state.terrain;
  const n = t.w * t.h;
  const cost = new Array(n).fill(-1), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
  if (!u || !u.alive || u.cell < 0) return { cost, prev, stops: [] };
  const occ = new Array(n).fill(null);
  // [mapx:fog] begin -- on a fog stage the player's units walk as if the foes they cannot see were not there (sim.js stops the walk at one: the ambush)
  const seen = state.fog && u.side === 0 ? seenSet(state, 0) : null;
  for (const o of state.units) if (o.alive && o.cell >= 0 && o.id !== u.id && !isHidden(state, o, seen)) occ[o.cell] = o;
  // [mapx:fog] end
  const budget = Number.isInteger(budgetOverride) ? budgetOverride : u.acted && (u.canto | 0) > 0 ? u.canto | 0 : movOf(u, state);
  if (fhOn(state)) return reachFh(state, u, occ, budget);   // [fh:reach] (integrated v1: the canto budget too)
  cost[u.cell] = 0;
  for (;;) {
    let cur = -1;
    for (let i = 0; i < n; i++) if (cost[i] >= 0 && !done[i] && (cur < 0 || cost[i] < cost[cur])) cur = i;   // (cost, cell) order
    if (cur < 0) break;
    done[cur] = true;
    for (const dir of DIRS) {
      const s = stepTo(t, u, cur, dir);
      if (!s) continue;
      const nc = cost[cur] + s.cost;
      if (nc > budget) continue;
      const o = occ[s.to];
      if (o && o.side !== u.side) continue;              // an enemy cannot be entered or passed
      if (cost[s.to] < 0 || nc < cost[s.to]) { cost[s.to] = nc; prev[s.to] = cur; }
    }
  }
  const stops = [];
  for (let i = 0; i < n; i++) if (cost[i] >= 0 && !occ[i]) stops.push(i);
  return { cost, prev, stops };
}

/** start .. cell inclusive (ledge cells are jumped and never appear); [] when not reached. */
export function pathTo(r, cell) {
  if (!(cell >= 0 && cell < r.cost.length) || r.cost[cell] < 0) return [];
  if (r.fh) return pathFh(r, cell);                         // [fh:reach] the walk along the (cell, height) chain
  const out = [];
  for (let c = cell; c >= 0; c = r.prev[c]) out.push(c);
  return out.reverse();
}

/** Cells a target may be chosen on for unit.moves[moveIndex] used from fromCell, ascending. */
export function shapeCells(state, unitId, moveIndex, fromCell) {
  const u = unitById(state, unitId);
  const m = u && u.moves[moveIndex];
  if (!m || m.kind === 'off') return [];
  if (m.gk === 'firstturn' && (u.used | 0) > 0 && actOn(state)) return [];   // (rules version 3) Fake Out: the unit's first action of the battle only
  if (m.kind === 'selfStat') return [fromCell];
  if (m.kind !== 'damage' && m.kind !== 'foeStat' && m.kind !== 'status') return [];     // (foeStat / status moves are aimed as a damaging one of their target code)
  if (m.target === 11) return [fromCell];
  if (m.target !== 1 && m.target !== 6) return [];
  const { w, h } = state.terrain;
  const [lo, hi] = !actOn(state) ? [1, m.contact ? 1 : 2] : rangeOf(m);     // (a version-1 battle keeps the old 1 / 1-2 ranges)
  const fh = fhOn(state), hh = fh && !m.contact ? hi + HEIGHT.rangeUp : hi;   // [fh:reach] (a ranged move from higher ground reaches 1 farther; cellRange decides per cell)
  const out = [];
  const fx = fromCell % w, fy = (fromCell / w) | 0;
  for (let y = Math.max(0, fy - hh); y <= Math.min(h - 1, fy + hh); y++) {
    for (let x = Math.max(0, fx - hh); x <= Math.min(w - 1, fx + hh); x++) {
      const d = Math.abs(x - fx) + Math.abs(y - fy);
      if (d >= lo && d <= (fh ? cellRange(state, u, m, fromCell, y * w + x, hi) : hi)) out.push(y * w + x);   // [fh:reach]
    }
  }
  return out;
}

/** Can unit.moves[moveIndex], used from fromCell, strike `cell`? For code 11 (hits everyone adjacent) that is adjacency;
 *  otherwise membership of shapeCells. Used by the counter rule and the AI's counter estimate. */
export function strikes(state, unitId, moveIndex, fromCell, cell) {
  const u = unitById(state, unitId);
  const m = u && u.moves[moveIndex];
  if (!m || m.kind !== 'damage') return false;
  if (m.target === 11) return manhattan(state.terrain.w, fromCell, cell) === 1;
  return shapeCells(state, unitId, moveIndex, fromCell).indexOf(cell) >= 0;
}

/** Unit ids hit, in the pinned hit order. The user itself is never in the list except for selfStat. */
export function targetsOf(state, unitId, moveIndex, fromCell, targetCell) {
  const u = unitById(state, unitId);
  const m = u && u.moves[moveIndex];
  if (!m || m.kind === 'off') return [];
  if (m.kind === 'selfStat') return [unitId];
  if (m.kind !== 'damage' && m.kind !== 'foeStat' && m.kind !== 'status') return [];     // (foeStat / status moves are aimed as a damaging one of their target code)
  const { w, h } = state.terrain;
  const foeAt = (cell) => { const o = unitAt(state, cell); return o && o.id !== unitId && o.side !== u.side ? o : null; };
  if (m.target === 1) { const p = foeAt(targetCell); return p ? [p.id] : []; }
  if (m.target === 6) {
    const p = foeAt(targetCell);
    if (!p) return [];
    const out = [p.id];
    for (const dir of DIRS) { const o = foeAt(neighbor(w, h, targetCell, dir)); if (o) out.push(o.id); }
    return out;
  }
  if (m.target === 11) {
    const out = [];
    for (const dir of DIRS) { const o = unitAt(state, neighbor(w, h, fromCell, dir)); if (o && o.id !== unitId) out.push(o.id); }
    return out;
  }
  return [];
}

/** BFS from anchor in DIRS order through cells standable for unitLike (elevation ignored). The anchor comes first if
 *  standable; cells in `taken` are walked through but not returned. Returns the first `count` cells. */
/** [deploy5] the cells `u` can walk to from `from` (the plain step rule, terrain.js stepTo: ledges one way; no units in the way), as a 0/1 array. */
export function walkable(terrain, u, from) {
  const seen = new Uint8Array(terrain.w * terrain.h), q = [from];
  seen[from] = 1;
  for (let i = 0; i < q.length; i++) for (const dir of DIRS) { const s = stepTo(terrain, u, q[i], dir); if (s && !seen[s.to]) { seen[s.to] = 1; q.push(s.to); } }
  return seen;
}
/** [deploy5] a start cell that joins the squad's ground: `from` is a cell `u` can walk to from the start (`home`), or it can walk onto one. A walled
 *  pocket the standable-cell BFS reaches (spawnCells counts any standable neighbour) is neither. `area`: walkable(terrain, u, home), when known. */
export function joinsStart(terrain, u, from, home, area = null) {
  const F = area || walkable(terrain, u, home);
  if (F[from]) return true;
  const seen = new Uint8Array(F.length), q = [from];
  seen[from] = 1;
  for (let i = 0; i < q.length; i++) for (const dir of DIRS) {
    const s = stepTo(terrain, u, q[i], dir);
    if (!s || seen[s.to]) continue;
    if (F[s.to]) return true;
    seen[s.to] = 1; q.push(s.to);
  }
  return false;
}
/** (the full merge) the cells unitLike can stand on, nearest the anchor first (a BFS over EVERY cell, standable or not), none taken. spawnCells' BFS
 *  only walks cells the unit stands on, so a side whose anchor is water has none for a land Pokemon: VERSUS lists every story stage, and on a sea
 *  route (Route 40) a land team could not be placed at all (createState threw). createState asks this only where spawnCells found nothing, so no
 *  start that placed before moves. */
export function nearestStandCells(terrain, unitLike, anchor, taken) {
  const tk = new Set(taken || []), n = terrain.w * terrain.h, out = [];
  if (!(anchor >= 0 && anchor < n)) return out;
  const seen = new Array(n).fill(false), q = [anchor]; seen[anchor] = true;
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi];
    if (!tk.has(c) && canStand(terrain, unitLike, c)) out.push(c);   // (written apart from spawnCells' line: the rules test's mutant R13 edits that one)
    for (const dir of DIRS) { const nb = neighbor(terrain.w, terrain.h, c, dir); if (nb >= 0 && !seen[nb]) { seen[nb] = true; q.push(nb); } }
  }
  return out;
}
export function spawnCells(terrain, unitLike, anchor, count, taken) {
  const tk = new Set(taken || []);
  const n = terrain.w * terrain.h;
  const out = [];
  if (!(anchor >= 0 && anchor < n) || count <= 0) return out;
  const seen = new Array(n).fill(false);
  const q = [anchor];
  seen[anchor] = true;
  for (let qi = 0; qi < q.length && out.length < count; qi++) {
    const c = q[qi];
    if (canStand(terrain, unitLike, c) && !tk.has(c)) out.push(c);
    for (const dir of DIRS) {
      const nb = neighbor(terrain.w, terrain.h, c, dir);
      if (nb < 0 || seen[nb] || !canStand(terrain, unitLike, nb)) continue;
      seen[nb] = true;
      q.push(nb);
    }
  }
  return out;
}
