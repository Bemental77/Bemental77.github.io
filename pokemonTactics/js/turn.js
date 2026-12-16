// pokemonTactics/js/turn.js -- turnOrder(): who may act and when the phase passes (CONTRACT.md section 8).
// CORE module. Pure, no imports. M1 has only Fire Emblem phases ('fe'); FFT charge time can be added later as another kind.

import { actOn } from './rules_features.js';   // [act] the act-then-move rules (rule feature 'act')
export const ORDERS = Object.freeze(['fe']);

export function turnOrder(kind = 'fe') {
  if (kind !== 'fe') throw new Error('turnOrder: unknown kind ' + kind);
  const canAct = (state, unitId) => {
    for (const u of state.units) if (u.id === unitId) return u.side === state.phase && u.alive && (!u.acted || (actOn(state) && (u.canto | 0) > 0));   // (rules version 3: a unit that acted may still move -- sim.js 'move', act then move)
    return false;
  };
  return Object.freeze({
    kind,
    canAct,
    /** FE: the phase is over when no unit of state.phase can act. */
    phaseOver(state) {
      for (const u of state.units) if (canAct(state, u.id)) return false;
      return true;
    },
    /** FE: the other side; the turn number grows when the phase returns to side 0. */
    advance(state) {
      const phase = state.phase === 0 ? 1 : 0;
      return { phase, turn: phase === 0 ? state.turn + 1 : state.turn };
    },
  });
}
