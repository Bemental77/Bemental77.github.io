// pokemonTactics/js/drops.js -- the two pure rules behind a WILD unit's held item (items track), shared by sim.js (CORE: it rolls them when a stage
// begins) and items.js. No imports, no ROM: the item ids come in from the caller (the ROM's species record, pack.species[s].heldItems).
//
//   wildHeld({ common, rare }, r)  the Gen III wild held-item rule: common at 50 %, rare at 5 %, nothing otherwise; both slots the same item: always
//   dropDraw(seed, k)              one deterministic draw 0..99 for roll k of a stage seeded `seed`: the engine's LCG on its OWN state, so the sim's
//                                  rng (state.rng, which every fight draws from) is never advanced by it and no replay of an item-less stage changes

export function wildHeld(heldItems, r) {
  const c = (heldItems && heldItems.common) | 0, x = (heldItems && heldItems.rare) | 0;
  if (c && c === x) return c;
  if (r < 50) return c;
  if (r < 55) return x;
  return 0;
}
export function dropDraw(seed, k) {
  let s = ((seed >>> 0) ^ Math.imul((k | 0) + 1, 0x9E3779B1)) >>> 0;
  s = (Math.imul(s, 0x41C64E6D) + 0x6073) >>> 0;
  s = (Math.imul(s, 0x41C64E6D) + 0x6073) >>> 0;
  return (s >>> 16) % 100;
}
