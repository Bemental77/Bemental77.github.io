// pokemonTactics/js/facing.js -- [fh] FACING AND HEIGHT (Final Fantasy Tactics'), rules feature 'fh' (rules_features.js; RULES.md "Facing and height").
// A SITE RULE SET adapted from FFT to Pokemon accuracy. Every number below is a site choice; where FFT is the source, the comment says what FFT does.
//
//   FACE / HEIGHT                     the numbers (below)
//   fhOn(state)                       is the 'fh' feature on in this state (and not a version-1 'plain' state)
//   dirOf(dx, dy)                     the DIRS index (0 down, 1 up, 2 left, 3 right) of a step / a look along (dx, dy): the longer axis, a tie vertical
//   faceToward(w, from, to)           the DIRS index a unit on `from` turns to when it looks at `to` (-1 when from === to)
//   pathFace(w, path, keep)           the DIRS index of a walk's LAST step (a ledge jump is a step of 2), or `keep` when the path did not move
//   relOf(w, def, attCell)            where `attCell` stands as seen from `def` (its cell and face): 'front' | 'side' | 'back'
//   hDiff(t, a, b)                    t.e[a] - t.e[b] when both cells have a REAL height (not 0 / 15, the ROM's "any level"), else 0
//   fillFaces(state)                  every unit on the map (and every reinforcement still to come) with no face looks at the nearest foe
//   nearestFoeFace(state, u, cell)    the face a unit on `cell` takes to look at the nearest living unit of the other side (down when none)
//   fhFx(state, att, def, base)       the combat bonus (combat.js fxOf): base = the terrain + support fx (or null) -> the fx with facing and height
//   cellRange(state, u, m, from, to)  the farthest a move reaches toward `to` from `from` under the height rule (0: cannot reach it at all)
//   reachFh(state, u, occ, budget)    Dijkstra over (cell, carried height): climbing costs movement (reach.js calls it when the feature is on)
//   pathFh(r, cell)                   the walk to `cell` along reachFh's own predecessor chain
// Pure ES module: imports terrain.js only. No DOM, no clock, no randomness. Nothing ROM-derived is written here.

import { DIRS, DELTA, stepTo } from './terrain.js';

/** Facing (FFT: a unit's evasion works fully only from the FRONT; from the side it loses part of it and from the BACK it has none -- the
 *  WotL walkthrough quoted in the research: class evade "effective only against attacks from the FRONT", shield evade "from the front and side" but
 *  "NOT from the back"). Pokemon units have no class or shield evade, so the site gives the attacker HIT instead, and from the back the defender's
 *  terrain AVO does not count either (nothing covers a back), and the critical-hit stage rises by one (a blow it never sees coming). */
export const FACE = Object.freeze({
  side: Object.freeze({ hit: 10, crit: 0, noTerrain: false }),
  back: Object.freeze({ hit: 20, crit: 1, noTerrain: true }),
});
/** Height (FFT: ranged weapons reach farther from above, melee cannot reach a big height gap, and the map's height shapes every move). The ROM's own
 *  elevation (0..15 per metatile, 0 and 15 = "any level") is the height. All site numbers:
 *   hit / dmg   an attacker standing HIGHER than its target: +10 HIT and +10 % damage (the mirror of the defender's high-ground DEF 10 / AVO 10, terrain_fx.js)
 *   rangeUp     a ranged (non-contact) move from higher ground reaches 1 tile farther (1-3)
 *   rangeDown   a ranged move aimed at a cell 2 or more levels ABOVE the user reaches only 1 tile
 *   melee       a contact move cannot reach a cell 2 or more levels above or below the user (Flying users can)
 *   climb       each level climbed costs 1 more movement (Flying units and a unit coming out of water pay nothing) */
export const HEIGHT = Object.freeze({ hit: 10, dmg: 10, rangeUp: 1, rangeDown: 2, melee: 2, climb: 1 });

export const fhOn = (s) => !!(s && !s.plain && Array.isArray(s.feat) && s.feat.indexOf('fh') >= 0);
export const real = (e) => Number.isInteger(e) && e !== 0 && e !== 15;
const flying = (u) => !!(u && u.traits && u.traits.flying);

export function dirOf(dx, dy) {
  if (dx === 0 && dy === 0) return -1;
  if (Math.abs(dy) >= Math.abs(dx)) return dy > 0 ? 0 : 1;
  return dx < 0 ? 2 : 3;
}
export function faceToward(w, from, to) {
  if (!(from >= 0) || !(to >= 0) || from === to) return -1;
  return dirOf((to % w) - (from % w), ((to / w) | 0) - ((from / w) | 0));
}
export function pathFace(w, path, keep) {
  if (!Array.isArray(path) || path.length < 2) return keep;
  const f = faceToward(w, path[path.length - 2], path[path.length - 1]);
  return f < 0 ? keep : f;
}
/** front when the attacker is more ahead than aside, back when more behind than aside, else side (an exact diagonal is the side). */
export function relOf(w, def, attCell) {
  const fd = DELTA[DIRS[Number.isInteger(def.face) && def.face >= 0 && def.face < 4 ? def.face : 0]];
  const vx = (attCell % w) - (def.cell % w), vy = ((attCell / w) | 0) - ((def.cell / w) | 0);
  const dot = vx * fd[0] + vy * fd[1], cross = Math.abs(vx * fd[1] - vy * fd[0]);
  return dot > cross ? 'front' : -dot > cross ? 'back' : 'side';
}
export function hDiff(t, a, b) {
  if (!t || !(a >= 0) || !(b >= 0)) return 0;
  const ea = t.e[a], eb = t.e[b];
  return real(ea) && real(eb) ? ea - eb : 0;
}
export function nearestFoeFace(s, u, cell) {
  const w = s.terrain.w;
  let best = null, bd = Infinity;
  for (const o of s.units) {
    if (!o.alive || o.cell < 0 || o.side === u.side) continue;
    const d = Math.abs((o.cell % w) - (cell % w)) + Math.abs(((o.cell / w) | 0) - ((cell / w) | 0));
    if (d < bd || (d === bd && o.cell < best.cell)) { bd = d; best = o; }
  }
  const f = best ? faceToward(w, cell, best.cell) : -1;
  return f < 0 ? 0 : f;
}
export function fillFaces(s) {
  if (!fhOn(s)) return;
  for (const u of s.units) if (u.alive && u.cell >= 0 && !Number.isInteger(u.face)) u.face = nearestFoeFace(s, u, u.cell);
  for (const r of s.reserve || []) if (!Number.isInteger(r.unit.face)) r.unit.face = nearestFoeFace(s, r.unit, r.cell);
}

/** combat.js: the attack's facing and height bonus on top of the terrain + support fx. Returns `base` untouched when neither applies (FRONT, level). */
export function fhFx(s, att, def, base) {
  if (!fhOn(s) || !att || !def || !(att.cell >= 0) || !(def.cell >= 0) || att.cell === def.cell) return base;
  const t = s.terrain, rel = relOf(t.w, def, att.cell), F = FACE[rel] || null;
  const up = hDiff(t, att.cell, def.cell) > 0;
  if (!F && !up) return base;
  const b = base || { cls: t.cls[def.cell], def: 0, avo: 0, key: 'txFlat' };
  const tavo = Number.isInteger(b.tavo) ? b.tavo : b.avo - (b.sup ? b.sup.avo - b.sup.hit : 0);   // the terrain's own AVO (support.js rides on it)
  const tdef = b.def;
  let avo = b.avo, def2 = b.def;
  if (F) { avo -= F.hit; if (F.noTerrain) avo -= tavo; }
  if (up) { avo -= HEIGHT.hit; def2 -= HEIGHT.dmg; }
  return { ...b, avo, def: def2, tavo: F && F.noTerrain ? 0 : tavo, tdef, crit: F ? F.crit : 0,
    fh: { rel, hit: F ? F.hit : 0, crit: F ? F.crit : 0, high: up ? HEIGHT.hit : 0, dmg: up ? HEIGHT.dmg : 0 } };
}

/** The reach of move m (target code 1 or 6) used from `from` toward the cell `to` under the height rule. */
export function cellRange(s, u, m, from, to, base0 = null) {   // (integrated v1) base0: the move's own top range (reach.js rangeOf under 'act')
  const base = Number.isInteger(base0) ? base0 : m.contact ? 1 : 2;
  const d = hDiff(s.terrain, from, to);
  if (m.contact) return Math.abs(d) >= HEIGHT.melee && !flying(u) ? 0 : base;
  if (d > 0) return base + HEIGHT.rangeUp;
  if (-d >= HEIGHT.rangeDown) return 1;
  return base;
}

/* ---- climbing: Dijkstra over (cell, carried height). The carried height is the last REAL height the unit stood on (a cell of "any level", 0 / 15,
 * carries it on: stairs and ramps); stepping onto a higher real height costs HEIGHT.climb per level more than the step's own cost. Flying units carry
 * nothing; water clears it (a swimmer climbs out for free). Queue order (cost, cell, carried); every step costs at least 1, so a bucket per cost
 * sorted by state index is the exact (cost, cell, carried) order. ---- */
const NS = 16;                                                  // carried: -1 (none) .. 14 -> slot 0 .. 15
export function reachFh(s, u, occ, budget) {
  const t = s.terrain, n = t.w * t.h, N = n * NS;
  const sc = new Array(N).fill(-1), sp = new Array(N).fill(-1), done = new Uint8Array(N);
  const fly = flying(u);
  const carry0 = !fly && real(t.e[u.cell]) && t.cls[u.cell] !== 'water' ? t.e[u.cell] : -1;
  const s0 = u.cell * NS + carry0 + 1;
  sc[s0] = 0;
  const buckets = []; for (let c = 0; c <= budget; c++) buckets.push([]);
  buckets[0].push(s0);
  for (let c = 0; c <= budget; c++) {
    const b = buckets[c];
    b.sort((x, y) => x - y);
    for (let i = 0; i < b.length; i++) {
      const st = b[i];
      if (done[st] || sc[st] !== c) continue;
      if (i > 0 && b[i - 1] === st) continue;
      done[st] = 1;
      const cur = (st / NS) | 0, carry = (st % NS) - 1;
      for (const dir of DIRS) {
        const step = stepTo(t, u, cur, dir);
        if (!step) continue;
        const o = occ[step.to];
        if (o && o.side !== u.side) continue;
        const e2 = t.e[step.to];
        let climb = 0, carry2 = carry;
        if (fly || t.cls[step.to] === 'water') carry2 = -1;
        else if (real(e2)) { if (carry >= 0 && e2 > carry) climb = (e2 - carry) * HEIGHT.climb; carry2 = e2; }
        const nc = c + step.cost + climb;
        if (nc > budget) continue;
        const ns = step.to * NS + carry2 + 1;
        if (sc[ns] < 0 || nc < sc[ns]) { sc[ns] = nc; sp[ns] = st; buckets[nc].push(ns); }
      }
    }
  }
  const cost = new Array(n).fill(-1), prev = new Array(n).fill(-1), best = new Array(n).fill(-1);
  for (let st = 0; st < N; st++) {
    if (sc[st] < 0) continue;
    const cell = (st / NS) | 0;
    if (cost[cell] < 0 || sc[st] < cost[cell]) { cost[cell] = sc[st]; best[cell] = st; prev[cell] = sp[st] >= 0 ? (sp[st] / NS) | 0 : -1; }
  }
  const stops = [];
  for (let i = 0; i < n; i++) if (cost[i] >= 0 && !occ[i]) stops.push(i);
  return { cost, prev, stops, fh: { best, sp } };
}
export function pathFh(r, cell) {
  const out = [];
  for (let st = r.fh.best[cell]; st >= 0; st = r.fh.sp[st]) out.push((st / NS) | 0);
  return out.reverse();
}
