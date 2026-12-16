// pokemonTactics/js/waves.js -- REINFORCEMENTS (Fire Emblem's), a SITE RULE (RULES.md "Reinforcements"). Optional per stage (story.manifest.json
// `reinforce`). The waves live in the sim state, so they are replayed, hashed and saved with the battle.
//
//   state.reserve = [{ turn, cell, unit }]   the foes still to come (absent when none): `unit` a whole Unit record (cell -1), `cell` the wave's anchor
//   arrive(state, events)    when a phase begins: on the ENEMY phase of turn `turn` (or later) each due unit takes the free cell nearest its anchor
//                            that it can stand on (reach.js spawnCells: BFS, the anchor first) and is put on the map with `acted` set: it shows up at
//                            the start of the enemy phase and acts from the next one. A unit with no free cell is dropped. Emits { t:'arrive', unit, cell }.
//   pending(state)           how many foes are still to come; a rout is not won while any are (sim.js)
//   nextWave(state)          { turn, cells } of the soonest wave still to come, or null (the STATUS line and the warning marker)
//   initReserve(st, waves, prep)   createState: waves [{ turn, cell, units }] -> st.reserve (each unit made ready by `prep`, as the starting units are)
// Pure: imports reach.js only.

import { spawnCells } from './reach.js';

export function initReserve(st, waves, prep) {
  if (!Array.isArray(waves) || !waves.length) return;
  const out = [];
  for (const w of waves) for (const u0 of w.units || []) {
    const u = JSON.parse(JSON.stringify(u0));
    u.cell = -1; u.elev = 0; u.alive = true; u.moved = false; u.acted = false; u.from = -1;
    prep(u);
    out.push({ turn: Math.max(1, w.turn | 0), cell: w.cell | 0, unit: u });
  }
  if (out.length) st.reserve = out;
}

export function pending(s) { return s.reserve ? s.reserve.length : 0; }

export function nextWave(s) {
  if (!s.reserve || !s.reserve.length) return null;
  const turn = Math.min(...s.reserve.map((r) => r.turn));
  return { turn, cells: [...new Set(s.reserve.filter((r) => r.turn === turn).map((r) => r.cell))] };
}

export function arrive(s, events) {
  if (!s.reserve || s.phase !== 1) return;
  const due = s.reserve.filter((r) => r.turn <= s.turn);
  if (!due.length) return;
  s.reserve = s.reserve.filter((r) => r.turn > s.turn);
  if (!s.reserve.length) delete s.reserve;
  for (const r of due) {
    const taken = s.units.filter((o) => o.alive && o.cell >= 0).map((o) => o.cell);
    const got = spawnCells(s.terrain, r.unit, r.cell, 1, taken);
    if (!got.length) continue;
    const u = r.unit;
    u.cell = got[0]; u.elev = s.terrain.e[u.cell]; u.anchor = r.cell;
    u.moved = true; u.acted = true; u.from = -1;
    s.units.push(u);
    events.push({ t: 'arrive', unit: u.id, cell: u.cell });
  }
}
