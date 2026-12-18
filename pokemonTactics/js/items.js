// pokemonTactics/js/items.js -- HELD ITEMS, THE BAG'S ITEMS AND DROPS, FROM THE ROM (items + drops track).
//
//   const K = createItemKit(rom, pack);     // one per ROM (the icons are decoded on first use and kept)
//   K.info(id)      -> { id, name, desc, pocket, holdEffect, param, hold: bool (works when held on the grid), heal: int (in-battle HP medicine, 0 = no) }
//   K.icon(id)      -> { width: 24, height: 24, rgba }     the ROM's own item icon (a TM / HM: the ROM's disc in its move type's colours; a missing icon draws item 0's "?")
//   K.mini(id)      -> { width: 12, height: 12, rgba }     the same icon at half size (every other ROM pixel): the map marker over a carrier
//   pocketOf(rom, id), heldOf(pack, holdEffect)          the record fields read here (see ITEM_REC)
//   [mart] K.info(id) also carries price (the record's +0 u32), battleUsage (+0x22), type (+0x21), ball (+6 secondaryId of a Poke Ball, else 0),
//          fieldUse (+8, the field-use function pointer) and effect (effectOf: the ROM item-effect bytes at the +0x10 pointer, decoded)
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
export const TM_ICON = Object.freeze({ tm: 0x67a8b0, hm: 0x67a994, typePal: 36 });   // [bag-rom] the TM / HM discs; the type record's TM / HM palette
// [mart] begin -- the rest of the 44-byte record this track reads (pokeemerald-expansion struct Item, checked against this ROM's bytes: Poke Ball +6 = 1,
// Potion +0x22 = 1, Revive +0x22 = 9, Escape Rope +0x21 = 2; the dump is in tools/pokemonTactics_mart_test.mjs)
export const ITEM_REC3 = Object.freeze({ price: 0x00, secondary: 0x06, fieldUse: 0x08, effect: 0x10, type: 0x21, battleUsage: 0x22 });
/** battleUsage values (the expansion's EFFECT_ITEM_*), as this ROM's records carry them. */
export const USE = Object.freeze({ NONE: 0, RESTORE_HP: 1, CURE_STATUS: 2, HEAL_AND_CURE: 3, INCREASE_STAT: 4, SET_MIST: 5, SET_FOCUS_ENERGY: 6, ESCAPE: 7, THROW_BALL: 8, REVIVE: 9, RESTORE_PP: 10 });
/** The ITEM3 status bits of an item-effect record's byte 3 -> status.js st codes (1 sleep, 2 poison, 3 burn, 4 freeze, 5 paralysis, 6 toxic, 7 frostbite);
 *  bit 0x01 is confusion (status.js conf). Freeze's bit also cures frostbite, poison's also toxic (the expansion's Ice Heal / Antidote). */
export const CURE_BITS = Object.freeze([[0x20, [1]], [0x10, [2, 6]], [0x08, [3]], [0x04, [4, 7]], [0x02, [5]]]);
/** The X items' byte 1 = the stat (the expansion's STAT_ order) -> the grid's stage key. */
export const X_STAT = Object.freeze({ 1: 'atk', 2: 'def', 3: 'spe', 4: 'spa', 5: 'spd', 6: 'acc', 7: 'eva' });
/** Decode the item-effect bytes at `at` (file offset; -1 = none) of an item whose battleUsage is `use` and holdEffectParam `param` -> the effect, or null.
 *  The layout (pokeemerald-expansion item_effects.h): byte 0 bits 0x30 Dire Hit; byte 1 the X item's stat; byte 3 the status cures (CURE_BITS, 0x01
 *  confusion, 0x40 level up, 0x80 Guard Spec.); byte 4 bits 0x01 / 0x02 EVs, 0x04 heal HP, 0x08 heal PP, 0x10 PP of one move, 0x40 revive; byte 5 EVs and
 *  friendship; then one byte of data per data-carrying bit, in bit order from byte 4 bit 0 (EV HP, EV Atk, HP amount, PP amount), then byte 5's. An HP
 *  amount of 255 is all of it, 254 half (a revive), 253 the level-up amount; a PP amount of 127 (0x7F) is all of it. */
export function effectOf(rom, at, use, param) {
  const e = { use, hp: 0, cure: 0, conf: false, revive: 0, stages: null, focus: 0, mist: false, pp: 0, ppOne: false, escape: use === USE.ESCAPE, ball: use === USE.THROW_BALL, levelUp: false };
  if (!(at >= 0) || at + 7 > rom.length) return use ? e : null;
  const b = rom.subarray(at, at + 16);
  for (const [bit, sts] of CURE_BITS) if (b[3] & bit) for (const st of sts) e.cure |= 1 << st;
  e.conf = !!(b[3] & 0x01);
  e.levelUp = !!(b[3] & 0x40);
  e.mist = !!(b[3] & 0x80);
  if (b[0] & 0x30) e.focus = 2;                         // Dire Hit: Focus Energy (+2 critical-hit stages, the Generation III Focus Energy: INFERRED from the expansion source)
  if (use === USE.INCREASE_STAT && X_STAT[b[1]]) e.stages = { [X_STAT[b[1]]]: param | 0 };
  let k = 6;
  const take = () => b[k++];
  if (b[4] & 0x01) take(); if (b[4] & 0x02) take();
  if (b[4] & 0x04) { const v = take(); if (v === 253) e.levelUp = true; else if (b[4] & 0x40) e.revive = v === 255 ? 'full' : 'half'; else e.hp = v; }   // (Rare Candy: 0x44 + 253, the level-up heal)
  if (b[4] & 0x08) { const v = take(); e.pp = v === 0x7f ? 'full' : v; e.ppOne = !!(b[4] & 0x10); }
  return e;
}
// [mart] end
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
// [t5] begin -- (rule feature 'held', F120) hold effects the grid plays ITSELF, never handed to the engine (combat.js gridItem reads GRID only, so a battle
// without the feature is unchanged): 22 BrightPowder (combat.js hitPctOf), 23 White Herb and 30 King's Rock (sim.js); and three that act OFF the grid,
// read by campaign.js after a battle: 25 Exp. Share, 37 Everstone, 39 Lucky Egg (the ROM's hold-effect ids; the progress test checks them by name)
export const TACTICS_HOLD = Object.freeze([22, 23, 30]);
export const HOLD = Object.freeze({ BRIGHT_POWDER: 22, WHITE_HERB: 23, EXP_SHARE: 25, KINGS_ROCK: 30, EVERSTONE: 37, LUCKY_EGG: 39 });
export const OFFGRID_HOLD = Object.freeze([HOLD.EXP_SHARE, HOLD.EVERSTONE, HOLD.LUCKY_EGG]);
/** May a member hold an item with this hold effect (it does something: on the grid, under 'held', or off the grid)? */
export function holdable(holdEffect) { return GRID.has(holdEffect) || TACTICS_HOLD.includes(holdEffect) || OFFGRID_HOLD.includes(holdEffect); }
// [t5] end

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
    const hold = (heldOf(it.holdEffect) && itemReason(pack, id) === null) || TACTICS_HOLD.includes(it.holdEffect) || OFFGRID_HOLD.includes(it.holdEffect);   // [t5] (+ 'held''s three and the off-grid three)
    const heal = pocket === POCKET.MEDICINE && it.holdEffect === 0 && it.holdEffectParam > 0 ? it.holdEffectParam : 0;
    // [mart] the price, the battle use, the ball id, the field use and the effect (ITEM_REC3)
    const a = recOf(id), battleUsage = rom[a + ITEM_REC3.battleUsage], ep = u32(rom, a + ITEM_REC3.effect);
    const effect = effectOf(rom, ep >= 0x08000000 && ep - 0x08000000 < rom.length ? ep - 0x08000000 : -1, battleUsage, it.holdEffectParam);
    v = Object.freeze({ id, name: it.name, desc: it.desc || '', pocket, holdEffect: it.holdEffect, param: it.holdEffectParam, hold, heal,
      price: it.price >>> 0, battleUsage, type: rom[a + ITEM_REC3.type], ball: pocket === POCKET.BALLS && battleUsage === USE.THROW_BALL ? rom[a + ITEM_REC3.secondary] : 0, fieldUse: u32(rom, a + ITEM_REC3.fieldUse), effect });
    infos.set(id, v);
    return v;
  }
  // [bag-rom] a TM / HM record has no icon of its own: the expansion's GetItemIconPic draws the TM or the HM disc (its literal pool at 0x189E7C:
  // 0x67A8B0, 0x67A994) in the colours of the move's type (the type record's paletteTMHM, +36 in the 40-byte type table; raw, 16 colours)
  const machOf = new Map((pack.machines || []).filter((m) => m && m.item > 0).map((m) => [m.item, m]));
  function disc(id) {
    const m = machOf.get(id), mv = m && pack.moves ? pack.moves[m.move] : null;
    if (!m || !mv) return null;
    const pal = u32(rom, LAYOUT.types.offset + (mv.type | 0) * LAYOUT.types.stride + TM_ICON.typePal);
    if (pal < 0x08000000 || pal - 0x08000000 + 32 > rom.length) return null;
    const d = decompressAny(rom, m.kind === 'HM' ? TM_ICON.hm : TM_ICON.tm);
    if (!d || d.data.length < 288) return null;
    return { width: 24, height: 24, rgba: bitmapToRGBA(tilesToBitmap(d.data, 3, 3), readPalette(rom, pal - 0x08000000, 16)) };
  }
  function decode(id) {
    const a = recOf(id), pic = u32(rom, a + ITEM_REC.icon), pal = u32(rom, a + ITEM_REC.pal);
    if (machOf.has(id)) { const dv = disc(id); if (dv) return dv; }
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
