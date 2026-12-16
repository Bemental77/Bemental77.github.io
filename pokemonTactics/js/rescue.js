// pokemonTactics/js/rescue.js -- FIRE EMBLEM'S RESCUE / DROP on the grid (rule feature 'rescue', rules_features.js). Pure rules over a sim state.
//
// Fire Emblem (GBA): "A unit can carry an ally whose Con is no more than its Aid. The carrier's Skl and Spd are halved. A dropped unit counts as
// having already moved that turn." (fireemblemwiki.org/wiki/Rescue_(command), cited in the FE audit). Pokemon have no Con / Aid: the ROM Pokedex
// WEIGHT stands in for both (combat.weightOf: SoulGold's species record, Ultra Violet's gPokedexEntries), so a Pokemon carries an adjacent ally that
// weighs LESS than itself. Fire Emblem's GBA rescue has no MOV penalty; the carrier's Spd is halved (initiative.js speedOf: the Speed shown in the
// strip and the STATUS panel) and its Skl is halved, which in Fire Emblem is the Skl x 2 of HIT: here the carrier's HIT is halved (combat.js
// hitPctOf -> carryHit). Site mapping, RULES.md "Charge time and rescue".
//
//   carryHit(att, pct) -> pct            a carrier's HIT (halved, at least 1); anyone else's unchanged
//   carrySpeed(u, spe) -> spe            a carrier's Speed (halved)
//   rescueTargets(state, unitId, weightOf, from?) -> ids   the adjacent allies the unit could pick up from `from` (default its cell)
//   dropCells(state, unitId, from?) -> cells               the free cells beside `from` the unit it carries could stand on
//   rescue(s, u, cell, weightOf, events)       sim.js 'rescue' command body ({ t: 'rescue', unit, to: the ally's cell }): u.held = its id, ally.by = u.id,
//                                              the ally off the map (cell -1)
//   drop(s, u, cell, events)                   sim.js 'drop' command body: the carried unit on `cell`, done for this turn, facing away from
//                                              its carrier (the direction it was set down in) when facing is on (feature 'fh')
//   carrierDown(s, carrier, cell, events)      the carrier fainted at `cell`: the carried unit is set down there, or (when it cannot stand there,
//                                              e.g. a non-swimmer over water) on the nearest free cell it can stand on (Manhattan distance, then cell
//                                              index): Fire Emblem puts a rescued unit whose carrier falls on the nearest tile it may occupy
//   settle(s, events)                          every carrier that fainted by any path other than a hit (poison, burn, recoil, a confused self-hit, an
//                                              item) sets its unit down where it fell (u.fellAt, written by status.js / sim.js at the faint); sim.js
//                                              runs it after every command and every upkeep, so no unit is ever left carried by a fainted carrier
// A RESCUE or DROP only crosses a legal step: the carrier could step onto the ally's cell (terrain.js stepTo: no wall, no height a walker
// cannot climb), and the carried unit could step from the carrier's cell onto the drop cell.
// State keys (only on a battle that uses them, so every other state hashes as before): unit.held (the carried unit's id), unit.by (its carrier's id).
// Events: { t: 'rescue', unit, target, from }  { t: 'unload', unit, target, cell, fell? }. No draw is made. Pure ES module.

import { DIRS, neighbor, canStand, stepTo } from './terrain.js';

export const CARRY_DIV = 2;

export function carryHit(att, pct) { return att && att.held ? Math.max(1, Math.floor(pct / CARRY_DIV)) : pct; }
export function carrySpeed(u, spe) { return u && u.held ? Math.floor(spe / CARRY_DIV) : spe; }

const unitOf = (s, id) => s.units.find((u) => u.id === id) || null;
const occupied = (s, c) => s.units.some((o) => o.alive && o.cell === c);
const busy = (u) => !!(u.held || u.by || u.chg || u.sinv);
/** can `unit` take the one step from `at` in `dir` onto the adjacent `cell` (no wall, no ledge jump, no height it cannot climb) */
const joined = (t, unit, at, dir, cell) => { const st = stepTo(t, unit, at, dir); return !!st && st.to === cell; };
const fhOn = (s) => !!(s && !s.plain && Array.isArray(s.feat) && s.feat.indexOf('fh') >= 0);
/** the nearest free cell `o` can stand on, from `cell` (Manhattan distance, then cell index); -1 when there is none */
function landing(s, o, cell) {
  const t = s.terrain, W = t.w, n = t.w * t.h;
  if (cell >= 0 && canStand(t, o, cell) && !occupied(s, cell)) return cell;
  let best = -1, bd = Infinity;
  const x0 = cell >= 0 ? cell % W : 0, y0 = cell >= 0 ? (cell / W) | 0 : 0;
  for (let c = 0; c < n; c++) {
    if (!canStand(t, o, c) || occupied(s, c)) continue;
    const d = Math.abs((c % W) - x0) + Math.abs(((c / W) | 0) - y0);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

export function rescueTargets(state, unitId, weightOf, from = null) {
  const u = unitOf(state, unitId);
  if (!u || !u.alive || u.cell < 0 || busy(u) || !weightOf) return [];
  const at = from === null || from === undefined ? u.cell : from, { w, h } = state.terrain, wu = weightOf(u.species) | 0, out = [];
  for (const d of DIRS) {
    const c = neighbor(w, h, at, d);
    if (c < 0) continue;
    const o = state.units.find((x) => x.alive && x.cell === c && x.id !== u.id);
    if (o && o.side === u.side && !busy(o) && (weightOf(o.species) | 0) < wu && joined(state.terrain, u, at, d, c)) out.push(o.id);
  }
  return out;
}

export function dropCells(state, unitId, from = null) {
  const u = unitOf(state, unitId), c0 = u && u.held ? unitOf(state, u.held) : null;
  if (!u || !c0 || !c0.alive || u.cell < 0) return [];
  const at = from === null || from === undefined ? u.cell : from, t = state.terrain, out = [];
  for (const d of DIRS) {
    const c = neighbor(t.w, t.h, at, d);
    if (c >= 0 && canStand(t, c0, c) && !occupied(state, c) && joined(t, c0, at, d, c)) out.push(c);
  }
  return out.sort((a, b) => a - b);
}

export function rescue(s, u, cell, weightOf, events) {
  const o = s.units.find((x) => x.alive && x.cell === cell && cell >= 0) || null;
  if (!o || rescueTargets(s, u.id, weightOf).indexOf(o.id) < 0) return false;
  const from = o.cell;
  u.held = o.id; o.by = u.id; o.cell = -1; o.acted = true; o.moved = true;
  events.push({ t: 'rescue', unit: u.id, target: o.id, from });
  return true;
}

export function drop(s, u, cell, events) {
  if (dropCells(s, u.id).indexOf(cell) < 0) return false;
  const o = unitOf(s, u.held);
  delete u.held; delete o.by;
  o.cell = cell; o.elev = s.terrain.e[cell]; o.acted = true; o.moved = true; o.from = -1;
  if (fhOn(s)) { const d = DIRS.findIndex((x) => neighbor(s.terrain.w, s.terrain.h, u.cell, x) === cell); if (d >= 0) o.face = d; }   // [fh] it faces the way it was set down
  events.push({ t: 'unload', unit: u.id, target: o.id, cell });
  return true;
}

export function carrierDown(s, carrier, cell, events) {
  const o = carrier.held ? unitOf(s, carrier.held) : null;
  delete carrier.held;
  if (!o) return;
  delete o.by;
  if (!o.alive) return;
  const at = landing(s, o, cell);
  if (at < 0) { o.hp = 0; o.alive = false; o.cell = -1; events.push({ t: 'faint', unit: o.id }); return; }   // (no cell on the whole map it can stand on)
  o.cell = at; o.elev = s.terrain.e[at]; o.acted = true; o.moved = true; o.from = -1;
  events.push({ t: 'unload', unit: carrier.id, target: o.id, cell: at, fell: true });
}

export function settle(s, events) {
  for (const c of s.units) {
    if (c.alive || !c.held) { if (c.fellAt !== undefined && !c.held) delete c.fellAt; continue; }
    const at = Number.isInteger(c.fellAt) ? c.fellAt : -1;
    delete c.fellAt;
    carrierDown(s, c, at, events);
  }
  // (a carried unit whose carrier no longer holds it: set down on the nearest cell to the top-left; no state the commands make reaches this)
  for (const o of s.units) {
    if (!o.by) continue;
    const by = o.by, c = unitOf(s, by);
    if (c && c.alive && c.held === o.id) continue;
    carrierDown(s, { id: by, held: o.id }, -1, events);
  }
}
