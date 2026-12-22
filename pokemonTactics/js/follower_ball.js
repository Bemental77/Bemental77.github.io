// pokemonTactics/js/follower_ball.js -- [follow-ball] the Poke Ball a FOLLOWER comes out of and goes back into (SoulGold v1.1.1), read from the ROM at
// run time. Measured on the running game (the site's own mGBA core on the ROM; OAM and VRAM frame by frame):
//   - after a door or a warp, after a battle and after surfing, the follower stays in its ball until the player's next step on land; on that step
//     it comes out on the tile the player leaves: the ball's frames 1, 2, 3 (one frame each), a blank frame, the Pokemon's own picture all white
//     for two frames, then its picture (RELEASE);
//   - when the player starts to surf it goes back in on its tile: its picture all white for four frames, the ball's frames 4, 3, 2, 1 (one each),
//     frame 0 for four, then nothing (RECALL).
// The ball is the one the Pokemon was caught in: the ball's own object-event graphics. Ball 1 (POKE BALL) and 0: the graphics info at 0x4EAEE0;
// ball b >= 2: the array at 0x4EA01C, 36 bytes a ball (b - 2); checked for all 27 balls on the running game. A graphics info: +2 u16 palette tag,
// +0x1C the frame table ({ data*, u32 size }, 16 x 32 px, 256 bytes, 4bpp, 2 x 4 tiles); the palette is the object-event palette table's entry
// for that tag (0x4E9C84: { data*, u16 tag } until tag 0x11FF).
// Pure ES module: no DOM, no clock, no storage. NOTHING ROM-DERIVED IS WRITTEN HERE: offsets only.

export const BALL_GFX_POKE = 0x4eaee0, BALL_GFX_ARRAY = 0x4ea01c, BALL_GFX_SIZE = 0x24, OBJ_PAL_TABLE = 0x4e9c84, PAL_TAG_END = 0x11ff;
export const BALLS = 27;
/** the release, frame by frame from the step's first frame: a ball frame, null (a blank frame), 'white' or 'mon' */
export const RELEASE = Object.freeze([{ ball: 1 }, { ball: 2 }, { ball: 3 }, null, 'white', 'white']);
/** the recall, frame by frame from the start of the surf: then nothing */
export const RECALL = Object.freeze(['white', 'white', 'white', 'white', { ball: 4 }, { ball: 3 }, { ball: 2 }, { ball: 1 }, { ball: 0 }, { ball: 0 }, { ball: 0 }, { ball: 0 }]);

const u16 = (r, o) => r[o] | (r[o + 1] << 8);
const u32 = (r, o) => (r[o] | (r[o + 1] << 8) | (r[o + 2] << 16) | (r[o + 3] << 24)) >>> 0;
const ptr = (r, o) => { const p = u32(r, o) - 0x08000000; return p >= 0 && p < r.length ? p : -1; };
const rgb = (c) => [((c & 31) << 3) | ((c & 31) >> 2), (((c >> 5) & 31) << 3) | (((c >> 5) & 31) >> 2), (((c >> 10) & 31) << 3) | (((c >> 10) & 31) >> 2)];

/** -> the ball's graphics info offset for a Pokemon's ball (the ROM's ball id 1..27, catch.js BALL; anything else: the POKE BALL) */
export const ballGfxAt = (ball) => (Number.isInteger(ball) && ball >= 2 && ball <= BALLS ? BALL_GFX_ARRAY + (ball - 2) * BALL_GFX_SIZE : BALL_GFX_POKE);

/** -> { frames: [rgba 16 x 32] x 5, w: 16, h: 32 } or null */
export function readBall(rom, ball) {
  if (!rom || rom.length < OBJ_PAL_TABLE + 8) return null;
  const g = ballGfxAt(ball), tag = u16(rom, g + 2), imgs = ptr(rom, g + 0x1c);
  if (imgs < 0) return null;
  let pal = -1;
  for (let o = OBJ_PAL_TABLE; o + 8 <= rom.length; o += 8) { const t = u16(rom, o + 4); if (t === PAL_TAG_END) break; if (t === tag) { pal = ptr(rom, o); break; } }
  if (pal < 0) return null;
  const P = []; for (let i = 0; i < 16; i++) P.push(rgb(u16(rom, pal + i * 2)));
  const frames = [];
  for (let k = 0; k < 5; k++) {
    const d = ptr(rom, imgs + k * 8); if (d < 0 || d + 256 > rom.length) return null;
    const out = new Uint8Array(16 * 32 * 4);
    for (let t = 0; t < 8; t++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const b = rom[d + t * 32 + y * 4 + (x >> 1)], v = x & 1 ? b >> 4 : b & 15; if (!v) continue;
      const px = (t & 1) * 8 + x, py = (t >> 1) * 8 + y, o = (py * 16 + px) * 4, c = P[v];
      out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
    }
    frames.push(out);
  }
  return { frames, w: 16, h: 32 };
}
/** a picture all white (the game's all-white palette): every pixel drawn, white */
export function whiten(s) {
  const out = new Uint8Array(s.rgba.length);
  for (let q = 0; q < out.length; q += 4) if (s.rgba[q + 3]) { out[q] = 255; out[q + 1] = 255; out[q + 2] = 255; out[q + 3] = 255; }
  return { width: s.width, height: s.height, rgba: out };
}
