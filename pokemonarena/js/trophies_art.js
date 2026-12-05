// pokemonarena/js/trophies_art.js -- the TROPHIES' pictures: the ROM's own ITEM ICONS, decoded at runtime (trophies.js names the item of each trophy).
//
// WHERE THEY ARE (this ROM, Pokemon SoulGold v1.1.1, an Emerald-engine expansion build): the item table is tables.js LAYOUT.items (930 records of 0x2c bytes from file offset 0x7451c4;
// the test checks the two agree). In each record the word at +0x24 points at the item's ICON PICTURE and the word at +0x28 at its PALETTE:
//   picture  24x24 pixels = 3x3 tiles of 4bpp = 288 bytes once decompressed (the expansion's "smol" codec here; gfxcodec.js decompressAny also takes LZ77)
//   palette  16 colours, raw BGR555 (32 bytes); colour 0 is transparent
// Nothing is drawn, recoloured or scaled here: the pixels are the ROM's. A record whose pointers or data are not what is described above is refused (TrophyArtError), never guessed at.
//
// Pure ES module (browser + Node): ROM bytes in, RGBA out. No DOM, no clock, no storage.

import { decompressAny, tilesToBitmap, readPalette, bitmapToRGBA } from './gfxcodec.js';

/** The item table (the same numbers as tables.js LAYOUT.items; not imported from there, to keep the pack decoder out of the hub's first paint). */
export const ITEM_TABLE = 0x7451c4, ITEM_STRIDE = 0x2c, ITEM_COUNT = 930;
/** Where an item record keeps its icon: the picture pointer and the palette pointer. */
export const ICON_PIC = 0x24, ICON_PAL = 0x28;
/** An item icon: 3x3 tiles of 4bpp. */
export const ICON_TILES = 3, ICON_SIZE = 24, ICON_BYTES = ICON_TILES * ICON_TILES * 32;

export class TrophyArtError extends Error { constructor(m) { super(m); this.name = 'TrophyArtError'; } }

const u32 = (rom, o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0;
function fileOf(rom, p, what) {
  if (p < 0x08000000 || p >= 0x08000000 + rom.length) throw new TrophyArtError(what + ': not a ROM pointer 0x' + p.toString(16));
  return p - 0x08000000;
}

/** Where item `id`'s icon is: { record, pic, pal } (file offsets). Throws TrophyArtError for an id outside the table or a pointer outside the ROM. */
export function itemIconAt(rom, id) {
  if (!Number.isInteger(id) || id < 1 || id >= ITEM_COUNT) throw new TrophyArtError('no item ' + id);
  const record = ITEM_TABLE + id * ITEM_STRIDE;
  if (record + ITEM_STRIDE > rom.length) throw new TrophyArtError('the item table is outside this ROM');
  return { record, pic: fileOf(rom, u32(rom, record + ICON_PIC), 'item ' + id + ' picture'), pal: fileOf(rom, u32(rom, record + ICON_PAL), 'item ' + id + ' palette') };
}

/** Item `id`'s icon as the ROM has it: { width: 24, height: 24, rgba, kind } (kind: how the picture was compressed). Throws TrophyArtError when the ROM does not hold one there. */
export function itemIcon(rom, id) {
  const at = itemIconAt(rom, id);
  let d = null;
  try { d = decompressAny(rom, at.pic); } catch (_e) { d = null; }
  if (!d || !d.data || d.data.length !== ICON_BYTES) throw new TrophyArtError('item ' + id + ': no 24x24 icon at 0x' + at.pic.toString(16));
  if (at.pal + 32 > rom.length) throw new TrophyArtError('item ' + id + ': the palette is outside this ROM');
  const bm = tilesToBitmap(d.data, ICON_TILES, ICON_TILES);
  return { width: ICON_SIZE, height: ICON_SIZE, rgba: bitmapToRGBA(bm, readPalette(rom, at.pal, 16), { transparent0: true }), kind: d.kind };
}
