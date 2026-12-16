// pokemonTactics/js/turnwheel.js -- THE TURNWHEEL (Fire Emblem: Three Houses' Divine Pulse / Echoes' Mila's Turnwheel): take back your own last actions.
//
//   Before the first command of each of the player's unit actions the model pushes the sim state as canonical JSON (sim.js canonicalJSON) with the command-log length it had,
//   onto a stack of at most DEPTH. The stack is emptied when the phase passes, so only your own phase can be rewound. A map has CHARGES rewinds.
//   RNG: the sim's RNG state is part of the state, so a rewound attack rolls exactly as it did (the Turnwheel cannot reroll luck; RULES.md).
//
//   push(wheel, sim, logLen, unit) -> wheel      at the FIRST command of a unit's action only (genre.js), so one entry = one whole move + act
//   pop(wheel) -> wheel                          a cancelled move takes its own entry back
//   target(wheel, n) -> { sim, logLen, k, unit } the state n unit actions back (1 .. depth) and the unit whose action that undoes
//   fresh(charges?) -> wheel                     { stack: [], charges }
// Pure ES module; wheels are plain JSON (they live in the model and the save keeps `charges`).

import { canonicalJSON } from './sim.js';

export const DEPTH = 16;
export const CHARGES = 3;

export function fresh(charges = CHARGES) { return { stack: [], charges: Number.isInteger(charges) && charges >= 0 ? charges : CHARGES }; }
export function push(w, sim, logLen, unit = null) {
  const stack = w.stack.concat([{ s: canonicalJSON(sim), n: logLen, u: unit }]);
  return { ...w, stack: stack.length > DEPTH ? stack.slice(stack.length - DEPTH) : stack };
}
export function pop(w) { return { ...w, stack: w.stack.slice(0, -1) }; }
export function clear(w) { return { ...w, stack: [] }; }
export function depth(w) { return w ? w.stack.length : 0; }
export function target(w, n) {
  const k = Math.max(1, Math.min(depth(w), n | 0));
  const e = w.stack[w.stack.length - k];
  return { sim: JSON.parse(e.s), logLen: e.n, k, unit: e.u || null };
}
