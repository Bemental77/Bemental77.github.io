// pokemonTactics/js/dexnav.js -- (dexnav) THE POKeGEAR'S DEXNAV: SoulGold's own (RULES.md "The Pokégear"). SoulGold is a pokeemerald-expansion hack and
// its DexNav is the expansion's (src/dexnav.c), read here where this ROM shows it:
//
//   the app          the Pokégear's RIGHT app (its name "DexNav" at 0x087C4E6C), there once flags 0x98D and 0x36B are set (the Pokégear's code)
//   the screen       the place's wild Pokemon: the land table's species (up to 12) and the water table's (up to 5), each once, in the table's order;
//                    one not seen yet shows as "?"; the cursor's Pokemon: its name or "--------" (0x084D876C), "SEARCH Lv. {STR_VAR_1}" (0x084D88C8, its Lv the ROM's glyph 0x34,
//                    the times it was found by the DexNav), "Capture first!" (0x084D8794) until it is caught
//   the search       A on a Pokemon seen: the Pokégear closes and the Pokemon hides on a cell of its kind (grass for land, water for water) near
//                    the player, the cell marked; walk onto it to meet it (a wild battle). The ROM's lines (the DexNav's field scripts, 0x0836F3B2..):
//                      no cell of that kind near           "It couldn't be found nearby.\nTry looking in a different area!"
//                      running within SNEAK cells of it    "The Pokémon got away!\nTry moving more slowly."
//                      TIMEOUT frames without reaching it  "There is no reaction.\nThe signal was lost!"
//                      leaving the map                     "The Pokémon got away!"
// INFERRED from the expansion's source (not read from this hack's code): the counts 12 / 5, the hiding cell's distance (DEXNAV_RANGE: 3 to 8 cells
// away), SNEAK 4 cells, TIMEOUT 15 seconds; the level is drawn in the Pokemon's own table slot's range (site choice: no search-level bonus, no
// potential, Hidden Ability or Egg Move -- this game's wild Pokemon have none of them).
// Pure ES module: no DOM, no clock, no storage.

export const DEXNAV_ROM = Object.freeze({
  emer: Object.freeze({
    flags: Object.freeze([0x98d, 0x36b]), title: 0x7c4e6c,
    none: 0x4d876c, capture: 0x4d8794, level: 0x4d88c8,
    lines: Object.freeze({ notFound: 0x36f3b2, slowly: 0x36f3f0, away: 0x36f41e, lost: 0x36f434, dark: 0x36f45f }),
    landMax: 12, waterMax: 5, near: 3, far: 8, sneak: 4, timeout: 900, levelMax: 9999,
  }),
});

/** the area's Pokemon: each species once, in the table's slot order, up to landMax / waterMax -> { land: [{ species, min, max }], water: [...] } */
export function dexnavList(T, header) {
  const one = (tab, max) => {
    const out = [];
    if (!tab || !Array.isArray(tab.slots)) return out;
    for (const s of tab.slots) {
      if (!s || !(s.species > 0)) continue;
      const e = out.find((x) => x.species === s.species);
      if (e) { e.min = Math.min(e.min, s.min); e.max = Math.max(e.max, s.max); continue; }
      if (out.length < max) out.push({ species: s.species, min: s.min, max: s.max });
    }
    return out;
  };
  return { land: one(header && header.land, T.landMax), water: one(header && header.water, T.waterMax) };
}
/** a hiding cell of `kind` between near and far cells (Manhattan) of the player, drawn with `rnd` from those `isKind(x, y)` says are of it -> {x, y} | null */
export function hideCell(T, px, py, isKind, rnd) {
  const cells = [];
  for (let dy = -T.far; dy <= T.far; dy++) for (let dx = -T.far; dx <= T.far; dx++) {
    const d = Math.abs(dx) + Math.abs(dy);
    if (d < T.near || d > T.far) continue;
    if (isKind(px + dx, py + dy)) cells.push({ x: px + dx, y: py + dy });
  }
  return cells.length ? cells[rnd() % cells.length] : null;
}
/** the search's state (c.owDexnav) */
export function searchStart(species, kind, cell, map, min, max) { return { species, kind, x: cell.x, y: cell.y, map: { ...map }, min, max, t: 0 }; }
/** one step of the player during a search -> 'found' (on the cell) | 'slowly' (ran within SNEAK cells) | 'away' (another map) | null */
export function searchStep(T, D, at, running) {
  if (at.map.group !== D.map.group || at.map.num !== D.map.num) return 'away';
  if (at.x === D.x && at.y === D.y) return 'found';
  if (running && Math.abs(at.x - D.x) + Math.abs(at.y - D.y) <= T.sneak) return 'slowly';
  return null;
}
/** one frame of a search -> 'lost' when its time is up */
export function searchTick(T, D) { D.t++; return D.t >= T.timeout ? 'lost' : null; }
/** the level met: the slot's range (rnd: a draw) */
export function searchLevel(D, rnd) { const span = Math.max(0, (D.max | 0) - (D.min | 0)); return (D.min | 0) + (span ? rnd() % (span + 1) : 0); }
