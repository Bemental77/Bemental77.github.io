// pokemonTactics/js/initiative.js -- THE INITIATIVE STRIP: a READ-ONLY preview of who acts next. It changes no turn order (turn.js stays Fire Emblem's
// phases); it is built so a later Final Fantasy Tactics charge-time order (turnOrder('ct')) can feed the same strip.
//
//   nextActors(sim, side, n = 6) -> unit ids    the order foe_ai.js takes them in this phase: the side's living units that have not acted (rules 3: or still have MOV after acting), by slot
//   bySpeed(sim) -> [{ id, side, spe }]          every living unit by its Speed after stages (the Gen III stage table), fastest first;
//                                                ties: the lower side, then the lower slot (the player can see who outspeeds whom)
// Pure ES module.

import { actOn } from './rules_features.js';   // [act] the act-then-move rules (rule feature 'act')
import { carrySpeed } from './rescue.js';   // [cx:rescue]

export const STRIP = 6;
const STAGE = (s) => (s >= 0 ? (2 + s) / 2 : 2 / (2 - s));

export function nextActors(sim, side, n = STRIP) {
  return sim.units.filter((u) => u.side === side && u.alive && (!u.acted || (actOn(sim) && (u.canto | 0) > 0))).sort((a, b) => a.slot - b.slot).slice(0, n).map((u) => u.id);
}
export function speedOf(u) { return carrySpeed(u, Math.floor(u.stats.spe * STAGE(Math.max(-6, Math.min(6, (u.stages && u.stages.spe) | 0))))); }   // [cx:rescue] (carrySpeed: a carrier's Spd is halved, rescue.js)
export function bySpeed(sim) {
  return sim.units.filter((u) => u.alive).map((u) => ({ id: u.id, side: u.side, slot: u.slot, spe: speedOf(u) }))
    .sort((a, b) => b.spe - a.spe || a.side - b.side || a.slot - b.slot).map(({ id, side, spe }) => ({ id, side, spe }));
}
