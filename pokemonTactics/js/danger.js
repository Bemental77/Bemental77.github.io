// pokemonTactics/js/danger.js -- THE DANGER ZONE (Fire Emblem's "all enemies' range"): every cell a side's living units could strike this phase.
//
//   dangerOf(sim, unitId) -> cells[] ascending   one unit: its move stops (reach.js, as if it had not moved) and every cell one of its damaging or status moves
//                                                 with PP can strike from one of them (reach.js shapeCells; code 11 the four cells around the stop).
//                                                 Walls and ledges are never in it (no unit can stand there).
//   dangerCells(sim, side = 1) -> cells[]        the union over that side's living units (the OR of dangerOf)
//   edges(cells, w, h) -> [{ c, n, s, w, e }]     which sides of each cell border a cell outside the set (the outline screen.js draws)
// Pure: reads a sim state only. No DOM, no clock, no randomness.

import { reach, shapeCells } from './reach.js';
import { neighbor, DIRS } from './terrain.js';
import { seenSet, isHidden } from './fog.js';   // [mapx:fog]

const open = (t, c) => c >= 0 && c < t.w * t.h && t.cls[c] !== 'wall' && t.cls[c] !== 'ledge';

export function dangerOf(sim, unitId) {
  const u = sim.units.find((x) => x.id === unitId);
  if (!u || !u.alive || u.cell < 0) return [];
  const t = sim.terrain;
  const stops = reach(sim, u.id).stops;
  const seen = new Set(stops);
  for (const stop of stops) {
    u.moves.forEach((mv, k) => {
      if ((mv.kind !== 'damage' && mv.kind !== 'status') || !(mv.pp > 0)) return;   // (a status move -- sleep, poison, paralysis -- threatens a cell too)
      const cells = mv.target === 11 ? DIRS.map((d) => neighbor(t.w, t.h, stop, d)) : shapeCells(sim, u.id, k, stop);
      for (const c of cells) if (open(t, c)) seen.add(c);
    });
  }
  return [...seen].sort((a, b) => a - b);
}

export function dangerCells(sim, side = 1) {
  const all = new Set();
  const seen = sim.fog && side !== 0 ? seenSet(sim, 0) : null;   // [mapx:fog] a foe the player cannot see adds nothing to the danger zone
  for (const u of sim.units) if (u.side === side && u.alive && u.cell >= 0 && !isHidden(sim, u, seen)) for (const c of dangerOf(sim, u.id)) all.add(c);
  return [...all].sort((a, b) => a - b);
}

export function edges(cells, w, h) {
  const set = new Set(cells), out = [];
  for (const c of cells) {
    const side = (d) => { const n = neighbor(w, h, c, d); return n < 0 || !set.has(n); };
    out.push({ c, n: side('up'), s: side('down'), w: side('left'), e: side('right') });
  }
  return out;
}
