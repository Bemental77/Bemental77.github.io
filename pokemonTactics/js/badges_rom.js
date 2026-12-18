// pokemonTactics/js/badges_rom.js -- THE GYM BADGES' PICTURES, READ FROM THE ROMS (RULES.md "The trainer card"): the eight badge icons the
// zone's own ROM draws on its TRAINER CARD, with the palette its trainer card loads for them. Nothing ROM-derived is written here: offsets only.
//
//   const B = createBadgeArt({ sg, uv: () => bytes | null });
//   B.badges(romKind) -> [8 x { width: 16, height: 16, rgba }] | null   (index 0 of the palette is clear)
//
//   SoulGold ('sg', an Emerald-engine hack): the trainer card's Johto badges, 0x13BBFA0 (smol-compressed, 0x400 bytes: 32 4bpp tiles), their
//     palette the 16 colours at 0x13BBCA8 (beside the Kanto badges' at 0x13BBCFC and the Kanto badge tiles at 0x13BBD70; the trainer card code
//     reads the tiles' pointers at 0x267FA4 / 0x268160).
//   Ultra Violet ('uv', FireRed): the trainer card's Kanto badges, 0x3CD5E8 (LZ77, 0x400 bytes; pointer at 0x89530), palette 0x3CD2E0 (pointer
//     at 0x8ADC0, loaded to BG palette 3). FireRed's card draws them in its grey stamped look; that is the ROM's own palette.
//   The 32 tiles are a 128x16 strip, row-major (16 tiles a row): badge k is tiles 2k, 2k+1 over 16+2k, 17+2k.
// Pure ES module: no DOM, no clock, no storage.

import { decompressAny } from '../../pokemonarena/js/gfxcodec.js';

export const BADGE_ROM = Object.freeze({
  sg: Object.freeze({ gfx: 0x13bbfa0, pal: 0x13bbca8 }),
  uv: Object.freeze({ gfx: 0x3cd5e8, pal: 0x3cd2e0 }),
});
const STRIP = 16, SIZE = 0x400;

/** The eight 16x16 badge pictures of one ROM (or null when its bytes are not what was read: a wrong ROM is drawn as nothing). */
export function readBadges(rom, at) {
  if (!rom || !at || at.pal + 32 > rom.length) return null;
  const r = decompressAny(rom, at.gfx);
  if (!r || r.data.length !== SIZE) return null;
  const d = r.data, col = [];
  for (let i = 0; i < 16; i++) { const c = rom[at.pal + i * 2] | (rom[at.pal + i * 2 + 1] << 8); col.push([(c & 31) << 3, ((c >> 5) & 31) << 3, ((c >> 10) & 31) << 3]); }
  const out = [];
  for (let k = 0; k < 8; k++) {
    const rgba = new Uint8Array(16 * 16 * 4);
    const tiles = [[2 * k, 0, 0], [2 * k + 1, 8, 0], [STRIP + 2 * k, 0, 8], [STRIP + 2 * k + 1, 8, 8]];
    for (const [t, ox, oy] of tiles) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const byte = d[t * 32 + y * 4 + (x >> 1)], v = x & 1 ? byte >> 4 : byte & 15;
      if (!v) continue;
      const p = ((oy + y) * 16 + ox + x) * 4, c = col[v];
      rgba[p] = c[0]; rgba[p + 1] = c[1]; rgba[p + 2] = c[2]; rgba[p + 3] = 255;
    }
    out.push({ width: 16, height: 16, rgba });
  }
  return out;
}

export function createBadgeArt({ sg = null, uv = () => null } = {}) {
  const cache = new Map();
  function badges(kind) {
    if (cache.has(kind)) return cache.get(kind);
    let b = null;
    try { b = readBadges(kind === 'uv' ? uv() : sg, BADGE_ROM[kind] || null); } catch (_e) { b = null; }
    if (b || kind !== 'uv' || uv()) cache.set(kind, b);   // (Ultra Violet's bytes may come later: not cached as missing)
    return b;
  }
  return { badges };
}
