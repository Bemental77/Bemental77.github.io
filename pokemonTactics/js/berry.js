// pokemonTactics -- (berry) SoulGold's berry trees: planting, mulch, watering, growth over real time, the yield and the pick
//
// The ROM's own berry-tree script (the Emerald engine's BerryTreeScript, 54 map objects in SoulGold: graphics id 60, the tree's id in the
// object's trainer-range field) runs unchanged in town.js; this module is the save data and the routines its specials call, read from the
// ROM where the ROM has the numbers. Pure ES module: no DOM, no clock (the caller passes the minutes), no storage.
//
// READ FROM THE ROM (SoulGold, the Emerald-expansion engine; offsets in BERRY_ROM.emer):
//   gBerries (28 bytes a berry, berry b at table + (b - 1) * 28, b 1..68; its item is 513 + b): +10 the most berries a tree gives,
//     +11 (low nibble) the fewest, +20 the growth time in hours
//   the new game's 42 setberrytree commands (the trees that start with berries on them: tree id, berry, stage 5)
//   GetStageDurationByBerryType: a stage lasts growth x 15 minutes (180 for a berry past the table); GROWTH MULCH x 3/4, DAMP
//     MULCH x 3/2; once the berries are out the stage lasts x 4 (STABLE MULCH: x 6)
//   BerryTreeGrow: planted -> sprouted -> taller -> flowering -> berries (the yield is worked out as the flowers turn to berries); berries left
//     on the tree drop and it sprouts again, the 10th time (GOOEY MULCH: the 15th) it is gone
//   CalcBerryYield (0x80ee7a0): the fewest (+2 with RICH or AMAZE MULCH) with no water; each stage watered adds a share of the difference
//   the water routine's table (0x476fcc): one watering mark for each of planted, sprouted, taller (and the expansion's trunk and buds stages),
//     flowering; nothing once the berries are out
//   ApplyMulch (special 0x237): the mulch is the item's id - 179 (GROWTH MULCH 180 .. AMAZE MULCH 187)
//   the sprite: gBerryTreePicTablePointers (one 9-picture table a berry, 16x16 then 16x32 pictures, 4bpp), the palette slot a stage
//     (gBerryTreePaletteSlotTablePointers; slot 2..5 = the four shared NPC palettes 0x1103..0x1106), the five stage anims (graphics id 60)
//
// SITE CHOICES (RULES.md "Berry trees"): a tree left alone longer than 71 stages, SURPRISE and BOOST MULCH, and the soil's moisture
// are not kept (the ROM's script never asks for them); time runs by the device's clock, as the ROM's real-time clock does.

export const BERRY_ROM = Object.freeze({
  emer: Object.freeze({
    table: 0x4771a4, stride: 28, count: 68, item0: 513,
    mulch0: 179, mulches: [180, 181, 182, 183, 184, 185, 186, 187],
    newTrees: 0x3174de, trees: 128,
    items: 0x7451c4, itemStride: 0x2c, itemName: 0x14, itemPlural: 0x18,
    pics: 0x4e8d00, slots: 0x4e8bf0, gfx: [60, 61], palTags: [0, 0, 0x1103, 0x1104, 0x1105, 0x1106],
    anims: [[0], [1, 2], [3, 4], [5, 5, 6, 6], [7, 7, 8, 8]], animFrames: [32, 32, 48, 32, 48],
  }),
});

// the tree's stages (berry_tree.h)
export const STAGE = Object.freeze({ none: 0, planted: 1, sprouted: 2, taller: 3, flowering: 4, berries: 5 });
const MULCH = Object.freeze({ growth: 1, damp: 2, stable: 3, gooey: 4, rich: 5, amaze: 8 });
const WATER_BIT = [0, 1, 2, 4, 8, 0, 4, 4];   // the water routine's table by stage (0x476fcc): flowering gives the 4th mark, berries none

const u32 = (rom, o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0;
const ptr = (rom, o) => { const p = u32(rom, o); return p >= 0x08000000 && p - 0x08000000 < rom.length ? p - 0x08000000 : -1; };

/** a berry's numbers (gBerries): the most and fewest berries, the growth time in hours; null past the table */
export function berryInfo(rom, T, b) {
  if (!(b >= 1 && b <= T.count)) return null;
  const o = T.table + (b - 1) * T.stride;
  return { b, item: T.item0 + b, max: rom[o + 10], min: rom[o + 11] & 15, growth: rom[o + 20] };
}
/** the berry an item is (0: not a berry) */
export const berryOfItem = (T, item) => (item > T.item0 && item <= T.item0 + T.count ? item - T.item0 : 0);
/** the item a berry is (a berry past the table: the first berry's item, the ROM's own fallback) */
export const itemOfBerry = (T, b) => (b >= 1 && b <= T.count ? T.item0 + b : T.item0 + 1);
/** an item's name / plural name in the ROM (file offsets; -1 none) */
export const itemNameAt = (rom, T, item, plural = false) => ptr(rom, T.items + item * T.itemStride + (plural ? T.itemPlural : T.itemName));

/** the trees the new game sets (the setberrytree commands: [tree id, berry, stage]) */
export function newTrees(rom, T) {
  const out = [];
  for (let a = T.newTrees; rom[a] === 0x8a && out.length < T.trees; a += 4) out.push([rom[a + 1], rom[a + 2], rom[a + 3]]);
  return out;
}

/** how long a stage lasts, in minutes (GetStageDurationByBerryType with the mulch) */
export function stageMinutes(rom, T, b, m = 0) {
  const info = berryInfo(rom, T, b);
  let t = info ? info.growth * 15 : 180;
  if (m === MULCH.growth) t = Math.floor((t * 3) / 4); else if (m === MULCH.damp) t = Math.floor((t * 3) / 2);
  return t;
}

const blank = () => ({ b: 0, st: 0, m: 0, y: 0, w: 0, rg: 0, stop: 0, left: 0 });
const popcount = (w) => (w & 1) + ((w >> 1) & 1) + ((w >> 2) & 1) + ((w >> 3) & 1);

/** CalcBerryYield: rnd() a 16-bit random number */
export function calcYield(rom, T, tree, rnd) {
  const info = berryInfo(rom, T, tree.b);
  if (!info) return 0;
  const min = info.min + (tree.m === MULCH.rich || tree.m === MULCH.amaze ? 2 : 0), max = info.max;
  if (min >= max) return max & 31;
  const water = popcount(tree.w);
  if (!water) return min & 31;
  const lo = (max - min) * (water - 1), hi = (max - min) * water, r = lo + (rnd() % (hi - lo + 1));
  return (min + ((r % 4) >= 2 ? ((r / 4) | 0) + 1 : (r / 4) | 0)) & 31;
}

/** the berry trees' save data: { trees: { id: tree }, at: minutes } seeded from the new game's setberrytree list */
export function newBerryState(rom, T, mins, rnd) {
  const s = { trees: {}, at: mins | 0 };
  for (const [id, b, st] of newTrees(rom, T)) s.trees[id] = plantAt(rom, T, b, st, rnd, false);
  return s;
}
/** PlantBerryTree: a tree at a stage (the berries stage works its yield out); allowGrowth false: it waits until it is talked to */
function plantAt(rom, T, b, st, rnd, grow, m = 0) {
  const t = { ...blank(), b, st, m, left: stageMinutes(rom, T, b, m) };
  if (st === STAGE.berries) { t.y = calcYield(rom, T, t, rnd); t.left *= t.m === MULCH.stable ? 6 : 4; }
  if (!grow) t.stop = 1;
  return t;
}
export const treeOf = (s, id) => (s.trees[id] ? s.trees[id] : (s.trees[id] = blank()));

/** BerryTreeGrow: one stage on (false: it cannot grow) */
function grow(rom, T, t, rnd) {
  if (t.stop || !t.st) return false;
  if (t.st === STAGE.berries) {
    t.w = 0; t.y = 0; t.st = STAGE.sprouted;
    if (++t.rg >= (t.m === MULCH.gooey ? 15 : 10)) Object.assign(t, blank());
    return true;
  }
  if (t.st === STAGE.flowering) t.y = calcYield(rom, T, t, rnd);
  t.st++;
  return true;
}
/** the clock moves on to `mins`: every growing tree goes through the stages the minutes gone cover (BerryTreeTimeUpdate) */
export function advance(rom, T, s, mins, rnd) {
  const gone = Math.max(0, (mins | 0) - (s.at | 0));
  s.at = Math.max(s.at | 0, mins | 0);
  if (!gone) return s;
  for (const t of Object.values(s.trees)) {
    if (!t.b || !t.st || t.stop) continue;
    let time = gone;
    while (time > 0) {
      if (t.left > time) { t.left -= time; break; }
      time -= t.left;
      t.left = stageMinutes(rom, T, t.b, t.m);
      if (!grow(rom, T, t, rnd)) break;
      if (!t.st) break;                                    // gone: the soil is bare again
      if (t.st === STAGE.berries) t.left *= t.m === MULCH.stable ? 6 : 4;
    }
  }
  return s;
}

/** GetBerryTreeData (special 0x34): [stage, stages watered, berries] -- talking to a tree lets it grow (AllowBerryTreeGrowth) */
export function treeData(t) { t.stop = 0; return [t.st, popcount(t.w), t.st === STAGE.berries ? t.y : 0]; }
/** PlantBerryTree from the bag (special 0x38): the mulch put down first stays */
export function plant(rom, T, t, b, rnd) { const m = t.m; Object.assign(t, plantAt(rom, T, b, STAGE.planted, rnd, true, m)); return t; }
/** ApplyMulch (special 0x237) */
export function mulch(T, t, item) { t.m = (item - T.mulch0) & 15; return t; }
/** the water routine (special 0x3b): this stage's mark */
export function water(t) { t.w |= WATER_BIT[t.st] || 0; return t; }
/** RemoveBerryTree (special 0x3a): bare soil */
export function clear(t) { Object.assign(t, blank()); return t; }

/** the tree's sprite: its picture this tick (16x16 or 16x32 RGBA) in the stage's palette; null for bare soil */
export function berryPic(rom, T, b, st, tick, paletteOf) {
  if (!(st >= 1 && st <= 5)) return null;
  const bi = b >= 1 && b <= T.count ? b : 0;
  const table = ptr(rom, T.pics + 4 * bi), slots = ptr(rom, T.slots + 4 * bi);
  if (table < 0) return null;
  const seq = T.anims[st - 1], f = seq[Math.floor((tick | 0) / T.animFrames[st - 1]) % seq.length];
  const data = ptr(rom, table + 8 * f), size = u32(rom, table + 8 * f + 4) & 0xffff;
  if (data < 0) return null;
  const slot = slots >= 0 ? rom[slots + st - 1] : 2, pal = paletteOf(T.palTags[slot] || T.palTags[2]);
  if (!pal) return null;
  const width = 16, height = size >= 256 ? 32 : 16, tw = 2, rgba = new Uint8Array(width * height * 4);
  for (let t = 0; t < tw * (height >> 3); t++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const v = rom[data + t * 32 + y * 4 + (x >> 1)], idx = x & 1 ? v >> 4 : v & 15;
    if (!idx) continue;
    const px = (t % tw) * 8 + x, py = Math.floor(t / tw) * 8 + y, c = pal[idx], d = (py * width + px) * 4;
    const r = c & 31, g = (c >> 5) & 31, bl = (c >> 10) & 31;
    rgba[d] = (r << 3) | (r >> 2); rgba[d + 1] = (g << 3) | (g >> 2); rgba[d + 2] = (bl << 3) | (bl >> 2); rgba[d + 3] = 255;
  }
  return { width, height, rgba };
}
