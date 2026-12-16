// pokemonTactics/js/fog.js -- FOG OF WAR (Fire Emblem's), a SITE RULE (RULES.md "Fog of war"). Optional per stage (story.manifest.json `fog`).
//
//   state.fog = { sight }     present only on a fog stage (absent: every foe is seen, the rules as before)
//   unit.eye                  the sight bonus a unit carries on a fog stage (mapx_stage.js eyeOf: +1 for a Dark or Ghost type, +1 for base Speed >= 100)
//   sightOf(state, u)         how far u sees: state.fog.sight (default SIGHT) + u.eye, in steps (Manhattan distance; walls do not block sight)
//   seenSet(state, side = 0)  the cells side `side` sees (every cell within sightOf of one of its living units) -> Set, or null when there is no fog
//   isHidden(state, u, seen)  a living unit of the OTHER side standing on a cell not in `seen` (always false without fog)
//   hiddenIds(state)          the ids of the foes the player (side 0) cannot see -> Set (empty without fog)
//   ambushCut(state, u, path) moving along `path`, the first cell a living foe stands on (hidden: the player could not know) ends the walk on the
//                             last cell before it that no other unit stands on -> { to, path, foe } | null (null: no foe on the path)
// The player is side 0; the foes (side 1) are not fogged: the enemy AI sees every cell (as Fire Emblem's does). Pure: no imports, no DOM, no clock.

export const SIGHT = 3;

export function sightOf(state, u) { return ((state.fog && state.fog.sight) | 0 || SIGHT) + (u.eye | 0); }

export function seenSet(state, side = 0) {
  if (!state || !state.fog) return null;
  const { w, h } = state.terrain, out = new Set();
  for (const u of state.units) {
    if (u.side !== side || !u.alive || u.cell < 0) continue;
    const r = sightOf(state, u), ux = u.cell % w, uy = (u.cell / w) | 0;
    for (let y = Math.max(0, uy - r); y <= Math.min(h - 1, uy + r); y++) {
      const k = r - Math.abs(y - uy);
      for (let x = Math.max(0, ux - k); x <= Math.min(w - 1, ux + k); x++) out.add(y * w + x);
    }
  }
  return out;
}

export function isHidden(state, u, seen) { return !!(state.fog && seen && u.side !== 0 && u.alive && u.cell >= 0 && !seen.has(u.cell)); }

export function hiddenIds(state) {
  const out = new Set();
  if (!state || !state.fog) return out;
  const seen = seenSet(state, 0);
  for (const u of state.units) if (isHidden(state, u, seen)) out.add(u.id);
  return out;
}

export function ambushCut(state, u, path) {
  if (!state.fog || u.side !== 0 || !path || path.length < 2) return null;
  const at = (c) => state.units.find((o) => o.alive && o.cell === c && o.id !== u.id) || null;
  for (let i = 1; i < path.length; i++) {
    const o = at(path[i]);
    if (!o || o.side === u.side) continue;
    let j = i - 1;
    while (j > 0 && at(path[j])) j--;                // (an ally on the cell before: back along the path to a free one; the start is always free)
    return { to: path[j], path: path.slice(0, j + 1), foe: o.id };
  }
  return null;
}
