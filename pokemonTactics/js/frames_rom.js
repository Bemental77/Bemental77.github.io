// pokemonTactics/js/frames_rom.js -- THE WINDOW FRAMES, READ FROM THE ROM (RULES.md "The party menu", OPTIONS: FRAME): SoulGold's twenty text-window
// frames (the games' OPTIONS > FRAME, "Changes dialogue and text-window borders"), each nine 8 x 8 tiles (the four corners, the four sides, the middle)
// in its own 16 colours. Nothing ROM-derived is written here: offsets only.
//
//   const F = createFrameArt(sgBytes);
//   F.count                 -> 20 (0 when the ROM is not the one read)
//   F.drawWindow(base)      -> (frame, k, x, y, w, h, o) => draws window (x, y, w, h)'s interior with frame k (1..20) round it; base for k 0
//
//   SoulGold v1.1.1 (an Emerald-engine hack): the frame table 0x111B918 (20 x { tiles, palette }: the expansion's gWindowFrames; read by the code at
//     0x25D434), the tiles raw 4bpp (9 tiles, 0x120 bytes), the palettes raw (16 colours). FOUND by its shape (20 pairs, tiles 0x120 apart, every
//     palette a BGR555 one) and LOOKED AT: the twenty frames of the games' OPTIONS.
// The frame's 8-px ring is drawn so its outer 6 px stand where the site's own 6-px ring stands (its inner 2 px go under the interior's fill), so no
// layout moves. Pure ES module: no DOM, no clock, no storage.

export const FRAME_ROM = Object.freeze({ table: 0x111b918, count: 20 });

const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/** The 20 frames: each 9 tiles of { rgba 8 x 8 } (index 0 of the palette clear), or null. */
export function readFrames(rom, at = FRAME_ROM) {
  if (!rom || rom.length < at.table + at.count * 8) return null;
  const out = [];
  for (let k = 0; k < at.count; k++) {
    const tp = u32(rom, at.table + k * 8), pp = u32(rom, at.table + k * 8 + 4);
    if (tp < 0x08000000 || pp < 0x08000000) return null;
    const t = tp - 0x08000000, p = pp - 0x08000000;
    if (t + 0x120 > rom.length || p + 32 > rom.length) return null;
    const col = [];
    for (let i = 0; i < 16; i++) { const c = rom[p + i * 2] | (rom[p + i * 2 + 1] << 8); if (c & 0x8000) return null; col.push([(c & 31) << 3, ((c >> 5) & 31) << 3, ((c >> 10) & 31) << 3]); }
    const tiles = [];
    for (let ti = 0; ti < 9; ti++) {
      const rgba = new Uint8Array(8 * 8 * 4);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const b = rom[t + ti * 32 + y * 4 + (x >> 1)], v = x & 1 ? b >> 4 : b & 15;
        if (!v) continue;
        const o = (y * 8 + x) * 4, c = col[v];
        rgba[o] = c[0]; rgba[o + 1] = c[1]; rgba[o + 2] = c[2]; rgba[o + 3] = 255;
      }
      tiles.push(rgba);
    }
    out.push({ tiles, fill: col[1] });
  }
  return out;
}

function crop(rgba, w, h) { if (w === 8 && h === 8) return rgba; const out = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) out.set(rgba.subarray(y * 32, y * 32 + w * 4), y * w * 4); return out; }

export function createFrameArt(rom) {
  let frames;
  const get = () => { if (frames === undefined) { try { frames = readFrames(rom); } catch (_e) { frames = null; } } return frames; };
  /** a window drawer: frame k (1..count) round the interior (x, y, w, h), the interior filled as the base drawer fills it; k 0 (or no frames): base */
  function drawWindow(base, white) {
    return (f, k, x, y, w, h, o = {}) => {
      const F = get(), fr = F && k >= 1 && k <= F.length ? F[k - 1] : null;
      if (!fr) return base(f, x, y, w, h, o);
      const T = fr.tiles, X0 = x - 8, Y0 = y - 8;
      for (let xx = 0; xx < w; xx += 8) { const cw = Math.min(8, w - xx); f.blit(cw, 8, crop(T[1], cw, 8), x + xx, Y0); f.blit(cw, 8, crop(T[7], cw, 8), x + xx, y + h); }
      for (let yy = 0; yy < h; yy += 8) { const ch = Math.min(8, h - yy); f.blit(8, ch, crop(T[3], 8, ch), X0, y + yy); f.blit(8, ch, crop(T[5], 8, ch), x + w, y + yy); }
      f.blit(8, 8, T[0], X0, Y0); f.blit(8, 8, T[2], x + w, Y0); f.blit(8, 8, T[6], X0, y + h); f.blit(8, 8, T[8], x + w, y + h);
      if (o.exact) f.rect(x, y, w, h, o.fill || white);                // [party-styles] the game's own window: the ring's 8 px all show
      else f.rect(x - 2, y - 2, w + 4, h + 4, o.fill || white);        // the interior (and the frame's inner 2 px: the site's 6-px ring's place)
    };
  }
  return { get count() { const F = get(); return F ? F.length : 0; }, drawWindow };
}
