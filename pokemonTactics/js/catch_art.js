// pokemonTactics/js/catch_art.js -- WHAT CATCHING READS FROM THE ROM BEYOND THE PACK (SoulGold, the BPEE expansion layout): an item's ball id, the ball
// sprites a throw flies on the grid, and the catch lines. Every zone throws SoulGold items (RULES.md "Zones": the bag is SoulGold's), so these are
// SoulGold's everywhere.
//
//   ballIdOf(rom, itemId)       -> the ball id (item record +6, `secondaryId`) of a pocket-3 item, else -1
//   createBallArt(rom)          -> { frames(ballId) -> [{ width: 16, height: 16, rgba } x3] (closed, half open, open) | null }
//   catchLines(rom)             -> { gotcha, close, almost, appeared, broke, thief, blocked, fled, dex }   ROM templates ({39} / {0} = the Pokemon)
//   pcLines(rom)                -> { withdraw, deposit, move }   the PC's menu lines
//
// ROM FACTS USED (read from the bytes by the catch decode, 2026-12-16; offsets only):
//   ball graphics: 28 records of 44 bytes at file 0x7bb0bc, indexed by ball id: CompressedSpriteSheet { u32 data, u16 size 0x180, u16 tag },
//     SpritePalette { u32 data, u16 tag, u16 _ } ...; the data is compressed (gfxcodec decompressAny) 384 bytes = three 16x16 4bpp frames of 2x2 tiles;
//     the palette is 16 raw BGR555 colours (LoadBallGfx 0x081d8648);
//   catch lines (the battle message table): 0x441cf4 "Gotcha! {39} was caught!", 0x441d34 "Gah! It was so close, too!", 0x441d50 "Aargh! Almost had
//     it!", 0x441d68 "Aww! It appeared to be caught!", 0x441d88 "Oh no! The Pokemon broke free!", 0x441de8 "Don't be a thief!", 0x441dfc "The Trainer
//     blocked your Poke Ball!", 0x44221c "The wild {0} fled!", 0x441ca4 "{39}'s data has been added to the Pokedex!".
// NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module: no DOM, no clock, no storage.

import { LAYOUT } from '../../pokemonarena/js/tables.js';
import { decompressAny, tilesToBitmap, readPalette, bitmapToRGBA } from '../../pokemonarena/js/gfxcodec.js';
import { decodeTemplate } from '../../pokemonarena/js/battle_text.js';

export const BALL_ITEM = Object.freeze({ secondaryId: 6, flags: 0x1e });
export const BALL_GFX = Object.freeze({ table: 0x7bb0bc, stride: 44, count: 28, tiles: 0, pal: 8, bytes: 0x180 });
export const CATCH_TEXT = Object.freeze({ gotcha: 0x441cf4, close: 0x441d34, almost: 0x441d50, appeared: 0x441d68, broke: 0x441d88, thief: 0x441de8,
  blocked: 0x441dfc, fled: 0x44221c, dex: 0x441ca4 });

const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const filePtr = (rom, p) => (p >= 0x08000000 && p - 0x08000000 < rom.length ? p - 0x08000000 : -1);

export function ballIdOf(rom, itemId) {
  if (!Number.isInteger(itemId) || itemId <= 0 || itemId >= LAYOUT.items.count) return -1;
  const a = LAYOUT.items.offset + itemId * LAYOUT.items.stride;
  if ((rom[a + BALL_ITEM.flags] >> 3) !== 3) return -1;
  return rom[a + BALL_ITEM.secondaryId];
}

export function createBallArt(rom) {
  const memo = new Map();
  function decode(ball) {
    if (!Number.isInteger(ball) || ball < 0 || ball >= BALL_GFX.count) return null;
    const r = BALL_GFX.table + ball * BALL_GFX.stride, t = filePtr(rom, u32(rom, r + BALL_GFX.tiles)), p = filePtr(rom, u32(rom, r + BALL_GFX.pal));
    if (t < 0 || p < 0) return null;
    const d = decompressAny(rom, t);
    if (!d || d.data.length < BALL_GFX.bytes) return null;
    const pal = readPalette(rom, p, 16), out = [];
    for (let k = 0; k < 3; k++) {
      const bm = tilesToBitmap(d.data.subarray(k * 128, k * 128 + 128), 2, 2);
      out.push({ width: 16, height: 16, rgba: bitmapToRGBA(bm, pal) });
    }
    return out;
  }
  return {
    frames(ball) { if (!memo.has(ball)) memo.set(ball, decode(ball)); return memo.get(ball); },
  };
}

/** The PC's own menu lines (the storage system's): 0xf21404 "Withdraw Pokemon", 0xf213c8 "Deposit Pokemon", 0xf21390 "Move Pokemon". */
export const PC_TEXT = Object.freeze({ withdraw: 0xf21404, deposit: 0xf213c8, move: 0xf21390 });
export function pcLines(rom) {
  const out = {};
  for (const [k, off] of Object.entries(PC_TEXT)) out[k] = decodeTemplate(rom, off);
  return out;
}
export function catchLines(rom) {
  const out = {};
  for (const [k, off] of Object.entries(CATCH_TEXT)) out[k] = decodeTemplate(rom, off).replace(/\\p$/, '');
  return out;
}
