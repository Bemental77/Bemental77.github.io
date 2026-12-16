// pokemonTactics/js/charge_sim.js -- FFT CHARGE TIME on the grid (rule feature 'charge'): the sim side of charge.js. Pure rules over a sim state;
// the ROM rules come in through the Combat (combat.chargeMeta, combat.invOf), so a fake combat without them leaves every move as it was.
//
//   upgradeMoves(units, combat)        createState: each 'off' move the ROM makes a two-turn / recharge move becomes its charge MoveMeta (chg | rch)
//   declare(s, u, k, cell, events)     FIGHT with a charging move: PP spent now (the ROM's first turn spends it), the aim (cell) kept in u.chg =
//                                      { k, id, cell }, u.sinv set for Fly / Bounce (air), Dig (ground), Dive (water), the charge turn's own stat
//                                      raise (Skull Bash: +1 Defense). No damage, no counter, no draw.
//   reach(s, att, def, moveId, combat) -> 0 | 1 | 2   a move on a semi-invulnerable defender: 0 it misses (no draw), else its damage factor
//   pending(s, side) -> [{ unit, k, id, cell, cells }]  the charges that side's units will release, and the cells each would strike NOW
//   areaOf(s, u, k, cell) -> cells     the cells a charge aimed at `cell` covers (target code 1: the cell; 6: it and the four around it; 11: the
//                                      four around the user)
// The release itself (sim.js upkeepLoop, [cx:sim]): at the START of the charging unit's side's next phase, after the status upkeep. A unit the
// upkeep stopped (sleep, freeze, flinch, a confusion self-hit, full paralysis: status.js sets acted) loses the charge (the ROM's attackcanceler).
// Otherwise it strikes whoever stands in the area then (FFT's panel target: a unit that walked out is missed, one that walked in is hit), and that
// is its turn (acted + moved). A recharging unit (u.rch, set by a hit of a recharge move) spends its next turn: 'cant.recharge'.
// State keys (absent on a battle that never used them): unit.chg, unit.sinv, unit.rch. Events: { t: 'charge', unit, move, cell, sinv? },
// { t: 'release', unit, move, cell, none? }, { t: 'chargeLost', unit, move }, { t: 'recharge', unit }. Pure ES module.

import { neighbor, DIRS } from './terrain.js';

const STAT_ORDER = ['atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva'];

const CHARGE_GK = ['semiinvuln', 'solarbeam', 'twoturn', 'recharge'];   // (integrated v1) units.js CHARGE_OFF as 'act' grid kinds (gk)
export function upgradeMoves(units, combat) {
  if (!combat || !combat.chargeMeta) return;
  for (const u of units) {
    (u.moves || []).forEach((mv, k) => {
      if (!mv || !(mv.kind === 'off' || (mv.gk && CHARGE_GK.includes(mv.gk)))) return;   // (integrated v1) an 'act' grid kind of a charge move becomes charge time too
      const up = combat.chargeMeta(mv.id);
      if (up) u.moves[k] = { ...up, pp: mv.pp, maxPp: mv.maxPp };
    });
  }
}

export function declare(s, u, k, cell, events) {
  const m = u.moves[k];
  m.pp -= 1;
  u.chg = { k, id: m.id, cell };
  if (m.chg === 'air' || m.chg === 'ground' || m.chg === 'water') u.sinv = m.chg;
  events.push({ t: 'charge', unit: u.id, move: m.id, cell, ...(u.sinv ? { sinv: u.sinv } : {}), pp: m.pp });
  if (m.cself) for (const st of STAT_ORDER) {
    if (!(st in m.cself)) continue;
    const before = u.stages[st] | 0, after = Math.max(-6, Math.min(6, before + m.cself[st]));
    u.stages[st] = after;
    events.push({ t: 'stat', unit: u.id, move: m.id, stat: st, delta: after - before, stage: after, want: m.cself[st], pp: m.pp });
  }
}

export function reach(s, att, def, moveId, combat) {
  if (!def || !def.sinv) return 1;
  return combat && combat.invOf ? combat.invOf(moveId, def.sinv) | 0 : 0;
}

export function areaOf(s, u, k, cell) {
  const m = u.moves[k], { w, h } = s.terrain;
  if (!m) return [];
  if (m.target === 11) return DIRS.map((d) => neighbor(w, h, u.cell, d)).filter((c) => c >= 0);
  if (m.target === 6) return [cell, ...DIRS.map((d) => neighbor(w, h, cell, d)).filter((c) => c >= 0)];
  return [cell];
}

export function pending(s, side = null) {
  const out = [];
  for (const u of s.units) {
    if (!u.alive || !u.chg || (side !== null && u.side !== side)) continue;
    out.push({ unit: u.id, side: u.side, k: u.chg.k, id: u.chg.id, cell: u.chg.cell, sinv: u.sinv || null, cells: areaOf(s, u, u.chg.k, u.chg.cell) });
  }
  return out;
}
