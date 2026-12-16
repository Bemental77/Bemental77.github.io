// pokemonTactics/js/items.js -- HELD ITEMS, THE BAG'S ITEMS AND DROPS, FROM THE ROM (items + drops track).
//
//   const K = createItemKit(rom, pack);     // one per ROM (the icons are decoded on first use and kept)
//   K.info(id)      -> { id, name, desc, pocket, holdEffect, param, hold: bool (works when held on the grid), heal: int (in-battle HP medicine, 0 = no) }
//   K.icon(id)      -> { width: 24, height: 24, rgba }     the ROM's own item icon (a missing icon -- the TM/HM records -- draws item 0's "?" icon)
//   K.mini(id)      -> { width: 12, height: 12, rgba }     the same icon at half size (every other ROM pixel): the map marker over a carrier
//   pocketOf(rom, id), heldOf(pack, holdEffect)          the record fields read here (see ITEM_REC)
//   wildHeld, dropDraw                                   re-exported from drops.js (the wild held-item rule and its seeded draw)
//
// ROM FACTS USED (pokemonarena/js/tables.js decodes name / desc / price / holdEffect / holdEffectParam; the rest is read here from the same 44-byte record):
//   +0x1e  bits 3..7 = the bag POCKET (0 Items, 1 Medicine, 2 Battle items, 3 Poke Balls, 4 TMs/HMs, 5 Mega stones, 6 Berries, 7 Key items)
//   +0x24  the icon picture pointer (GBA bus address, compressed 3x3 tiles of 4bpp, decompressAny), +0x28 the icon palette pointer (16 BGR555, raw)
//   holdEffectParam of an HP medicine (pocket 1, holdEffect 0) is the HP it restores: Potion 20, Super Potion 60, Hyper Potion 120, 255 = all of it
//   (the ROM's own descriptions say the same; the items test checks the numbers against them).
// NOTHING ROM-DERIVED IS WRITTEN HERE: offsets, field positions, hold-effect ids and rules only. Pure ES module: no DOM, no clock, no storage.

import { LAYOUT } from '../../pokemonarena/js/tables.js';
import { decompressAny, tilesToBitmap, readPalette, bitmapToRGBA } from '../../pokemonarena/js/gfxcodec.js';
import { itemReason } from '../../pokemonarena/js/engine_support.js';

export const ITEM_REC = Object.freeze({ flags: 0x1e, icon: 0x24, pal: 0x28 });
export const POCKET = Object.freeze({ ITEMS: 0, MEDICINE: 1, BATTLE: 2, BALLS: 3, TMS: 4, MEGA: 5, BERRIES: 6, KEY: 7 });
/** The bag's pocket order (the ROM's own pocket numbers; the bag lists Medicine, Berries and Battle items first, as they matter on the grid). */
export const POCKET_ORDER = Object.freeze([1, 6, 2, 0, 3, 4, 5, 7]);
/**
 * THE HOLD EFFECTS THAT WORK ON THE GRID (site rule, RULES.md "Items"). Each one is the Arena engine's own hook, run by combat.js:
 *   damage modifiers read by previewDamage (bp / atk / final / def): 43 type items, 89 Plates, 62 Muscle Band, 64 Wise Glasses, 59 Expert Belt,
 *     42 Light Ball, 47 Thick Club, 91 Eviolite, 60 Life Orb (+ its recoil, afterAttack); critBoost: 40 Scope Lens / Razor Claw, 45 Lucky Punch, 48 Leek;
 *   after a hit (onHp): 1 Oran, 82 Sitrus, 10-14 the pinch berries, 15-19 the stat berries; the holder's phase start (residual): 41 Leftovers, 72 Black Sludge;
 *   a KO from full HP (sash): 67 Focus Sash; after its own attack (afterAttack): 44 Shell Bell.
 * Everything else (a choice lock, a status cure with no status on the grid, weather, switching ...) would be played wrong or not at all, so it is
 * shown greyed in the bag ("NO EFFECT") and cannot be equipped. A foe still CARRIES what the ROM gives it (and drops it), whatever it is.
 */
export const GRID_HOLD = Object.freeze([1, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 40, 41, 42, 43, 44, 45, 47, 48, 59, 60, 62, 64, 67, 72, 82, 89, 91]);
const GRID = new Set(GRID_HOLD);

const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const recOf = (id) => LAYOUT.items.offset + id * LAYOUT.items.stride;
const okId = (id) => Number.isInteger(id) && id > 0 && id < LAYOUT.items.count;

export function pocketOf(rom, id) { return Number.isInteger(id) && id >= 0 && id < LAYOUT.items.count ? rom[recOf(id) + ITEM_REC.flags] >> 3 : -1; }
/** Does an item with this hold effect work when held on the grid? */
export function heldOf(holdEffect) { return GRID.has(holdEffect); }

export { wildHeld, dropDraw } from './drops.js';

export function createItemKit(rom, pack) {
  const icons = new Map(), minis = new Map(), infos = new Map();
  function info(id) {
    let v = infos.get(id);
    if (v) return v;
    const it = okId(id) ? pack.items[id] : null;
    if (!it) return null;
    const pocket = pocketOf(rom, id);
    const hold = heldOf(it.holdEffect) && itemReason(pack, id) === null;
    const heal = pocket === POCKET.MEDICINE && it.holdEffect === 0 && it.holdEffectParam > 0 ? it.holdEffectParam : 0;
    v = Object.freeze({ id, name: it.name, desc: it.desc || '', pocket, holdEffect: it.holdEffect, param: it.holdEffectParam, hold, heal });
    infos.set(id, v);
    return v;
  }
  function decode(id) {
    const a = recOf(id), pic = u32(rom, a + ITEM_REC.icon), pal = u32(rom, a + ITEM_REC.pal);
    if (pic < 0x08000000 || pal < 0x08000000 || pic - 0x08000000 >= rom.length || pal - 0x08000000 >= rom.length) return null;
    const d = decompressAny(rom, pic - 0x08000000);
    if (!d || d.data.length < 288) return null;
    const bm = tilesToBitmap(d.data, 3, 3);
    return { width: 24, height: 24, rgba: bitmapToRGBA(bm, readPalette(rom, pal - 0x08000000, 16)) };
  }
  function icon(id) {
    const k = Number.isInteger(id) && id >= 0 && id < LAYOUT.items.count ? id : 0;
    let v = icons.get(k);
    if (!v) { v = decode(k) || (k ? icon(0) : null); icons.set(k, v); }
    return v;
  }
  function mini(id) {
    let v = minis.get(id);
    if (v) return v;
    const src = icon(id); if (!src) return null;
    const out = new Uint8Array(12 * 12 * 4);
    for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
      // every other ROM pixel; when the even one is transparent the odd neighbour is taken, so a thin outline survives the halving
      const pick = [[2 * x, 2 * y], [2 * x + 1, 2 * y], [2 * x, 2 * y + 1], [2 * x + 1, 2 * y + 1]].map(([sx, sy]) => (sy * 24 + sx) * 4).find((s) => src.rgba[s + 3]);
      if (pick === undefined) continue;
      const o = (y * 12 + x) * 4; out[o] = src.rgba[pick]; out[o + 1] = src.rgba[pick + 1]; out[o + 2] = src.rgba[pick + 2]; out[o + 3] = 255;
    }
    v = { width: 12, height: 12, rgba: out };
    minis.set(id, v);
    return v;
  }
  return { info, icon, mini, pocketOf: (id) => pocketOf(rom, id) };
}
