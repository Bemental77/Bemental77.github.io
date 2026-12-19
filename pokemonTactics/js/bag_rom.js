// pokemonTactics/js/bag_rom.js -- THE BAG SCREEN, READ FROM THE ROM (RULES.md "The BAG's pockets and menus"): SoulGold's own bag screen, its two
// background layers (the windows over the sand, and the sand behind them) and the bag picture, one frame per pocket. Nothing ROM-derived is
// written here: offsets only.
//
//   const A = createBagArt(sgBytes);
//   A.screen()   -> { width: 240, height: 160, rgba } | null      the two layers, composed (the window layer's colour 0 shows the sand)
//   A.bag(frame) -> { width: 64, height: 64, rgba } | null        frame 0..5 (index 0 of the palette is clear)
//
//   SoulGold v1.1.1 (an Emerald-engine hack; its bag code's literal pool at 0xA2E8C..0xA2EAC): the screen's 80 tiles 0x6A1EA0 (smol), the window
//     layer's 32x32 map 0x6A1DF0 and the sand layer's 0x6A1B2C (smol tilemaps), the window palette 0x6A2210 (the player's; 0x6A21D0 is the
//     other one: its stripes red), the sand palette 0x6A1814. The bag picture: the sprite sheets of tag 100 at 0x75F150 / 0x75F158 (0x3000 bytes,
//     six 64x64 frames), palettes at 0x75F140 / 0x75F148; the grey bag (sheet 0x6A2744, palette 0x6A2270) is the one that matches the blue
//     windows. The game's player is the ROM's boy (checkplayergender reads 0 in script_vm.js), so that is the one drawn.
// Pure ES module: no DOM, no clock, no storage.

import { decompressAny, smolTilemapDecode, renderTilemap } from '../../pokemonarena/js/gfxcodec.js';

export const BAG_ROM = Object.freeze({ tiles: 0x6a1ea0, front: 0x6a1df0, back: 0x6a1b2c, frontPal: 0x6a2210, backPal: 0x6a1814, bag: 0x6a2744, bagPal: 0x6a2270 });
// [bagdark] the hack's Battle/Bag UI DARK: the same bag code's second literal pool (0x18CB80..0x18CBB8) loads one of four window palettes, the light
//   pair 0x6A21D0 / 0x6A2210 or the dark pair 0x6A2150 / 0x6A2190 (the player's: 0x6A2190, dark grey windows); each is followed by its text
//   palette (+0x20): colour 1 the letters, colour 2 their shadow (light: black on 0xD0D0C8; dark: white on 0x707888)
export const BAG_DARK_PAL = 0x6a2190;
export const BAG_FRAMES = 6;
const W = 240, H = 160;

function pal16(rom, at) {
  const out = [];
  for (let i = 0; i < 16; i++) { const c = rom[at + i * 2] | (rom[at + i * 2 + 1] << 8); out.push([(c & 31) << 3, ((c >> 5) & 31) << 3, ((c >> 10) & 31) << 3]); }
  return out;
}

/** The bag screen's background (240 x 160), or null when the bytes are not what was read (a wrong ROM is drawn as nothing). */
export function readBagScreen(rom, at = BAG_ROM) {
  if (!rom || rom.length < at.bagPal + 32) return null;
  const t = decompressAny(rom, at.tiles);
  if (!t || t.data.length !== 80 * 32) return null;
  const front = smolTilemapDecode(rom, at.front), back = smolTilemapDecode(rom, at.back);
  if (front.entries.length !== 1024 || back.entries.length !== 1024) return null;
  const rgba = new Uint8Array(W * H * 4);
  const layer = (entries, col, clear) => {
    const bm = renderTilemap(t.data, entries, 32, 32);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = bm.pixels[y * 256 + x] & 15;
      if (clear && !v) continue;
      const p = (y * W + x) * 4, c = col[v];
      rgba[p] = c[0]; rgba[p + 1] = c[1]; rgba[p + 2] = c[2]; rgba[p + 3] = 255;
    }
  };
  layer(back.entries, pal16(rom, at.backPal), false);
  layer(front.entries, pal16(rom, at.frontPal), true);
  return { width: W, height: H, rgba };
}

/** The bag picture's six 64 x 64 frames (sprite tiles, 8 x 8 tiles a frame, row-major), or null. */
export function readBagFrames(rom, at = BAG_ROM) {
  if (!rom || rom.length < at.bagPal + 32) return null;
  const r = decompressAny(rom, at.bag);
  if (!r || r.data.length !== 0x3000) return null;
  const col = pal16(rom, at.bagPal), out = [];
  for (let f = 0; f < BAG_FRAMES; f++) {
    const rgba = new Uint8Array(64 * 64 * 4);
    for (let t = 0; t < 64; t++) {
      const tx = (t % 8) * 8, ty = Math.floor(t / 8) * 8, base = (f * 64 + t) * 32;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const b = r.data[base + y * 4 + (x >> 1)], v = x & 1 ? b >> 4 : b & 15;
        if (!v) continue;
        const p = ((ty + y) * 64 + tx + x) * 4, c = col[v];
        rgba[p] = c[0]; rgba[p + 1] = c[1]; rgba[p + 2] = c[2]; rgba[p + 3] = 255;
      }
    }
    out.push({ width: 64, height: 64, rgba });
  }
  return out;
}

/** [bagdark] the bag's letters: the window palette's text palette (+0x20), colour 1 and 2 -> { fg, shadow } ([r,g,b] each), or null */
export function readBagText(rom, dark = false) {
  const at = (dark ? BAG_DARK_PAL : BAG_ROM.frontPal) + 0x20;
  if (!rom || rom.length < at + 32) return null;
  const p = pal16(rom, at);
  return { fg: p[1], shadow: p[2] };
}

export function createBagArt(rom) {
  let scr, dk, frames, txt = {};
  return {
    screen(dark = false) {
      if (dark) { if (dk === undefined) { try { dk = readBagScreen(rom, { ...BAG_ROM, frontPal: BAG_DARK_PAL }); } catch (_e) { dk = null; } } return dk; }
      if (scr === undefined) { try { scr = readBagScreen(rom); } catch (_e) { scr = null; } } return scr;
    },
    text(dark = false) { const k = dark ? 'd' : 'l'; if (!(k in txt)) { try { txt[k] = readBagText(rom, dark); } catch (_e) { txt[k] = null; } } return txt[k]; },
    bag(k) { if (frames === undefined) { try { frames = readBagFrames(rom); } catch (_e) { frames = null; } } return frames ? frames[((k | 0) % BAG_FRAMES + BAG_FRAMES) % BAG_FRAMES] : null; },
  };
}
