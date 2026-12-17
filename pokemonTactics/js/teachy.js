// pokemonTactics/js/teachy.js -- THE TEACHY TV, read from the Ultra Violet ROM (FireRed's teachy_tv.c data and code, at offsets measured on this
// ROM; RULES.md "The Teachy TV and HOW TO PLAY").
//
//   readTeachy(uv) -> { titles, cancel, programs: [{ id, title, texts: [addr...] }], hello, gfx: { tiles, base, frame, pal } } | throws TeachyError
//   teachyPicture(t) -> { width: 240, height: 160, rgba }   the TV: the frame layer drawn over the screen layer, both decoded from the ROM
//   TEACHY                                                    the offsets (pinned; every one checked by readTeachy)
//   pocketNamesSg(sg) -> [8 ROM addresses]                   SoulGold's bag pocket names, by the kit's pocket number (items.js POCKET): the BAG
//                                                             names the pocket of the item under its cursor (Key Items ...)
//
// What the ROM holds (all MEASURED on pokemonUltraViolet.gba by following pointers, then pinned here):
//   - the program list: two ListMenuItem tables ({ const u8 *name, s32 id }) -- the full one (6 programs + CANCEL, id -2) and a SHORT one with the
//     first four programs (battle, status problems, type matchups, catching) + CANCEL. This game uses the short one: it has no TM CASE (TMs teach
//     nothing on the grid) and no SELECT registration (the world map's SELECT opens the BAG), so the ROM's own short list is the list that applies.
//   - the greeting every program prints first (a literal of the code that runs each program's third step, 0x15B4B0),
//   - each program's opening and closing words (two tables of six pointers, in list-id order),
//   - the lines the POKe DUDE says during each scripted battle (one table of 22 pointers: 4 + 5 + 7 + 6 for the four battle programs, the first line
//     of the status and catching programs listed twice -- read once here),
//   - the TV's picture: the background tiles, two tilemaps (the screen and the frame) and four palettes, all LZ77, from the literal pool of the code
//     that loads them (0x15AE98..0x15AEAC).
// The scripted battles themselves (the POKe DUDE's RATTATA against a PIDGEY ...) are NOT reproduced: a program shows the ROM's words in the TV's
// message box, over the TV's own screen. NOTHING ROM-DERIVED IS WRITTEN HERE: offsets and counts only. Pure ES module.

import { lz77Decode } from '../../pokemonarena/js/gfxcodec.js';

export const TEACHY = Object.freeze({
  item: 366,                                   // FireRed's ITEM_TEACHY_TV (the old man's gift; checked: the kit item of the same ROM name)
  listShort: 0x479340, listFull: 0x479308,     // ListMenuItem tables
  helloRef: 0x15b4b0,                          // the code literal holding the greeting's address
  intros: 0x479560, outros: 0x479578, programCount: 6,
  dudeLines: 0x4791a8, dudeGroups: Object.freeze([4, 5, 7, 6]),    // the scripted battles' lines, per battle program (list ids 0..3)
  gfxRefs: Object.freeze({ tiles: 0x15ae98, frame: 0x15ae9c, base: 0x15aea4, pal: 0x15aeac }),   // the code's literal pool
  cancelId: -2,                                // LIST_CANCEL
});

/** SoulGold's pocket-name pointer table (8 entries, the kit's pocket order: Items, Medicine, Battle Items, Poke Balls, TMs & HMs, Mega Stones, Berries,
 *  Key Items; MEASURED: the bag code loads it from two literal pools, 0x18CA5C and 0x18D95C). */
export const SG_POCKET_NAMES = Object.freeze({ table: 0xf445c0, count: 8, refs: Object.freeze([0x18ca5c, 0x18d95c]) });

export class TeachyError extends Error { constructor(m) { super('teachy: ' + m); this.name = 'TeachyError'; } }

const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const s32 = (b, o) => u32(b, o) | 0;
function ptr(b, o, what) {
  const v = u32(b, o);
  if (v < 0x08000000 || v - 0x08000000 >= b.length) throw new TeachyError(what + ': no ROM pointer at 0x' + o.toString(16));
  return v - 0x08000000;
}
/** a ROM string must end (0xFF) within `max` bytes */
function text(b, a, what, max = 2048) {
  for (let i = a; i < Math.min(b.length, a + max); i++) if (b[i] === 0xff) return a;
  throw new TeachyError(what + ': no string at 0x' + a.toString(16));
}
function lz(b, a, what) {
  if (b[a] !== 0x10) throw new TeachyError(what + ': not LZ77 at 0x' + a.toString(16));
  const d = lz77Decode(b, a);
  return d.data || d;
}

export function readTeachy(uv) {
  if (!uv || uv.length < 0x500000) throw new TeachyError('no ROM');
  const T = TEACHY;
  // the short list: { name, id } x (4 programs, then CANCEL)
  const titles = [];
  let cancel = -1;
  for (let k = 0; k < 8; k++) {
    const o = T.listShort + 8 * k, id = s32(uv, o + 4), a = text(uv, ptr(uv, o, 'list ' + k), 'list ' + k, 64);
    if (id === T.cancelId) { cancel = a; break; }
    if (id !== k) throw new TeachyError('list entry ' + k + ' has id ' + id);
    titles.push(a);
  }
  if (cancel < 0 || titles.length !== T.dudeGroups.length) throw new TeachyError('the short list is not 4 programs + CANCEL');
  // the full list starts with the same programs (a check that both tables are the ROM's lists)
  for (let k = 0; k < titles.length; k++) if (ptr(uv, T.listFull + 8 * k, 'full list') !== titles[k]) throw new TeachyError('the full list differs at ' + k);
  const hello = text(uv, ptr(uv, T.helloRef, 'greeting'), 'greeting');
  const dude = [];
  let at = 0;
  for (const n of T.dudeGroups) {
    const g = [];
    for (let i = 0; i < n; i++) { const a = text(uv, ptr(uv, T.dudeLines + 4 * (at + i), 'dude line'), 'dude line'); if (g[g.length - 1] !== a) g.push(a); }
    dude.push(g); at += n;
  }
  const programs = titles.map((title, id) => ({
    id, title,
    texts: [hello, text(uv, ptr(uv, T.intros + 4 * id, 'intro ' + id), 'intro ' + id), ...dude[id], text(uv, ptr(uv, T.outros + 4 * id, 'outro ' + id), 'outro ' + id)],
  }));
  const R = T.gfxRefs;
  const tiles = lz(uv, ptr(uv, R.tiles, 'tiles'), 'tiles'), frame = lz(uv, ptr(uv, R.frame, 'frame'), 'frame'), base = lz(uv, ptr(uv, R.base, 'base'), 'base');
  const pal = lz(uv, ptr(uv, R.pal, 'palette'), 'palette');
  if (tiles.length % 32 || frame.length !== 2048 || base.length !== 2048 || pal.length !== 128) throw new TeachyError('picture sizes ' + [tiles.length, frame.length, base.length, pal.length]);
  return { titles, cancel, programs, hello, gfx: { tiles, frame, base, pal } };
}

/** The TV picture (240x160): the screen layer (base), then the frame layer over it (its colour 0 is transparent), 32x32-tile maps, 4bpp tiles,
 *  the tile entry's palette number into the ROM's four palettes. The visible corner is the top-left 30x20 tiles, as the GBA shows it at scroll 0. */
export function teachyPicture(t) {
  const { tiles, frame, base, pal } = t.gfx, W = 240, H = 160, out = new Uint8Array(W * H * 4);
  const col = (i) => { const v = pal[2 * i] | (pal[2 * i + 1] << 8); return [((v & 31) * 255 / 31) | 0, (((v >> 5) & 31) * 255 / 31) | 0, (((v >> 10) & 31) * 255 / 31) | 0]; };
  const nTiles = tiles.length / 32;
  for (const [map, over] of [[base, false], [frame, true]]) {
    for (let ty = 0; ty < 20; ty++) for (let tx = 0; tx < 30; tx++) {
      const e = map[2 * (ty * 32 + tx)] | (map[2 * (ty * 32 + tx) + 1] << 8), t = e & 0x3ff, hf = (e >> 10) & 1, vf = (e >> 11) & 1, p = e >> 12;
      if (t >= nTiles) continue;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const sx = hf ? 7 - x : x, sy = vf ? 7 - y : y, b = tiles[t * 32 + sy * 4 + (sx >> 1)], ci = sx & 1 ? b >> 4 : b & 15;
        if (!ci && over) continue;
        const c = col((p & 3) * 16 + ci), o = ((ty * 8 + y) * W + tx * 8 + x) * 4;
        out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
      }
    }
  }
  return { width: W, height: H, rgba: out };
}

/** SoulGold's pocket names: [ROM address of each name] (throws TeachyError when the table is not where it was measured) */
export function pocketNamesSg(sg) {
  const P = SG_POCKET_NAMES;
  for (const r of P.refs) if (u32(sg, r) !== 0x08000000 + P.table) throw new TeachyError('the pocket-name table is not loaded at 0x' + r.toString(16));
  const out = [];
  for (let i = 0; i < P.count; i++) out.push(text(sg, ptr(sg, P.table + 4 * i, 'pocket ' + i), 'pocket ' + i, 32));
  return out;
}
