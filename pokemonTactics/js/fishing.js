// pokemonTactics/js/fishing.js -- FISHING in the story overworld: the ROM's own rods, bite odds, dots, lines and fishing tables.
//
// Read from the two ROMs' own fishing task (their step tables: SoulGold 0x5c8de4, Ultra Violet 0x35b8cc):
//   * the rod is the ROM's key item (SoulGold 711 / 712 / 713, Ultra Violet 262 / 263 / 264), given by the ROM's own scripts into the story's items;
//     the best one held is the one used (site choice: the BAG's REGISTER / SELECT is not drawn, so A facing water with nothing else there casts it)
//   * cast: 60 frames, then the dots: rand % 10 + 4 of them (at most 10), one every 20 frames; A while they show does nothing (both ROMs)
//   * the bite: none on a map with no fishing table ("Not even a nibble..."); else SoulGold bites at 25 / 50 / 75 % by rod (Old / Good / Super), twice
//     that (at most 100) when the lead has Suction Cups or Sticky Hold; Ultra Violet at 50 % (Random() & 1)
//   * SoulGold: "Oh! A bite!" under the dots, then A (no time limit: the ROM's step 7 goes to its A-press step, not the reel window) -> "A Pokemon's on
//     the hook!"; Ultra Violet: straight to "A POKeMON's on the hook!" (its bite step jumps over the reel window to the hook)
//   * the hook line, then the wild battle: the fishing table's slots by rod (ChooseWildMonIndex_Fishing: FISH_ODDS), the level within the slot's range
import { FISH_ODDS } from './wild_ow.js';

export const FISH_ROM = Object.freeze({
  emer: Object.freeze({ rods: Object.freeze({ 711: 'old', 712: 'good', 713: 'super' }), bite: Object.freeze({ old: 25, good: 50, super: 75 }),
    twice: Object.freeze([21, 60]) /* ABILITY_SUCTION_CUPS, ABILITY_STICKY_HOLD */, waitA: true, dotPx: 8, dot: Object.freeze([0xaf, 0xff]),
    text: Object.freeze({ nibble: 0x5c8e44, bite: 0x5c8e84, hook: 0x5c8e90 }) }),
  frlg: Object.freeze({ rods: Object.freeze({ 262: 'old', 263: 'good', 264: 'super' }), bite: Object.freeze({ old: 50, good: 50, super: 50 }),
    twice: Object.freeze([]), waitA: false, dotPx: 12, dotAt: 0x35b918, text: Object.freeze({ nibble: 0x41d169, hook: 0x41d14e }) }),
});
export const FISH_T = Object.freeze({ cast: 60, dot: 20 });
/** the fishing table's slots each rod draws from: [first, count] (slots 0-1, 2-4, 5-9) */
export const FISH_SLOTS = Object.freeze({ old: Object.freeze([0, 2]), good: Object.freeze([2, 3]), super: Object.freeze([5, 5]) });
const ORDER = ['super', 'good', 'old'];

/** the best rod in the story's items -> 'super' | 'good' | 'old' | null */
export function bestRod(engine, items) {
  const F = FISH_ROM[engine]; if (!F || !items) return null;
  const held = new Set(Object.entries(F.rods).filter(([id]) => (items[String(id)] | 0) > 0).map(([, r]) => r));
  return ORDER.find((r) => held.has(r)) || null;
}
/** the item id of `rod` in that ROM */
export const rodItem = (engine, rod) => { const F = FISH_ROM[engine]; const e = F && Object.entries(F.rods).find(([, r]) => r === rod); return e ? +e[0] : 0; };

/** the bite chance in percent: the ROM's by rod, doubled (at most 100) for the lead's ability where the ROM does */
export function biteOdds(engine, rod, leadAbilityId = 0) {
  const F = FISH_ROM[engine]; if (!F || !F.bite[rod]) return 0;
  const b = F.bite[rod];
  return F.twice.includes(leadAbilityId | 0) ? Math.min(100, b * 2) : b;
}

/** a new cast: `r` a random number -> the fishing state (the dots it will need) */
export function fishStart(rod, r, has) {
  return { phase: 'cast', t: 0, rod, dots: 0, need: Math.min(10, ((r >>> 0) % 10) + 4), has: !!has };
}

/** one frame. `roll` () -> a random number. -> 'bite' | 'nibble' | 'hook' when the phase changes to it, else null */
export function fishTick(F, engine, roll, odds) {
  F.t++;
  if (F.phase === 'cast') { if (F.t >= FISH_T.cast) { F.phase = 'dots'; F.t = 0; } return null; }
  if (F.phase !== 'dots' || F.t < FISH_T.dot) return null;
  F.t = 0;
  if (F.dots < F.need) { F.dots++; return null; }
  const R = FISH_ROM[engine];
  const bit = F.has && (engine === 'frlg' ? (roll() & 1) === 0 : (1 + (roll() % 100)) <= odds);
  F.phase = !bit ? 'nibble' : R && R.waitA ? 'bite' : 'hook';
  return F.phase;
}

/** the fishing table's sub-table for `rod` and its odds -> { table: { rate, slots }, odds } | null */
export function rodTable(tab, rod) {
  const s = FISH_SLOTS[rod]; if (!tab || !s || !Array.isArray(tab.slots) || tab.slots.length < s[0] + s[1]) return null;
  return { table: { rate: tab.rate | 0, slots: tab.slots.slice(s[0], s[0] + s[1]) }, odds: [...FISH_ODDS[rod]] };
}

/** the wild Pokemon on the hook: the slot by the rod's odds, the level within its range -> { slot, species, level } */
export function fishPick(sub, r1, r2) {
  let x = (r1 >>> 0) % 100, s = 0;
  while (s < sub.odds.length - 1 && x >= sub.odds[s]) { x -= sub.odds[s]; s++; }
  const sl = sub.table.slots[Math.min(s, sub.table.slots.length - 1)];
  const lo = Math.min(sl.min, sl.max), hi = Math.max(sl.min, sl.max);
  return { slot: s, species: sl.species, level: lo + ((r2 >>> 0) % (hi - lo + 1)) };
}

/** the ROM line at `addr` (to its 0xFF; control codes dropped) */
export function fishLine(rom, addr, decode) {
  if (!(addr > 0 && rom && addr < rom.length)) return '';
  let e = addr; while (e < rom.length && rom[e] !== 0xff && e - addr < 120) e++;
  const out = [];
  for (let i = addr; i < e; i++) { if (rom[i] === 0xfc) { i++; continue; } if (rom[i] >= 0xf7) continue; out.push(rom[i]); }
  return decode(Uint8Array.from([...out, 0xff])).trim();
}
/** the ROM's dot: its glyph code (SoulGold: the code's own constant; Ultra Violet: the string at dotAt) */
export function fishDot(engine, rom) {
  const F = FISH_ROM[engine]; if (!F) return 0;
  return F.dotAt ? (rom && F.dotAt < rom.length ? rom[F.dotAt] : 0) : F.dot[0];
}
/** the three lines of this ROM (a ROM whose bytes there are not those lines: none, and no fishing) */
export function fishTexts(engine, rom, decode) {
  const F = FISH_ROM[engine]; if (!F) return null;
  const t = {}; for (const [k, a] of Object.entries(F.text)) t[k] = fishLine(rom, a, decode);
  if (!/hook/i.test(t.hook || '') || !/nibble/i.test(t.nibble || '')) return null;
  return t;
}
