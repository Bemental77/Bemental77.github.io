// pokemonTactics/js/party_rom.js -- [party-rom] SoulGold's own PARTY screens, read from the ROM. The hack's OPTIONS > Party menu has three styles;
// all three are built here:
//   HGSS  the cyan screen: background tilemap 0x73C564 (smol, 32 x 32), tiles 0x73C850, palette 0x73C650 (eleven 16-colour banks), named by the
//         party menu code's literal pool at 0x17F080; each slot a 14 x 5-tile window drawn from the tile array 0x73B624 (0x73B66C: the one with no
//         HP bar, for an empty slot)
//   BW    the dark screen: tilemap 0x79F1AC, tiles 0x79F4A8, palette 0x79F2A8 (the copy of the party menu code whose pool is at 0x1CB420); slot
//         array 0x79E394 (0x79E3DC with no HP bar)
//   CUSTOM the hack's own list: background tilemap 0x1118400 (smol), tiles 0x11186B4, palette 0x1118554, named by the literal pool at
//         0x24EB40 of the code that loads it (0x824EA1A); that code then patches two banks with its own literals (pool 0x24EB28: bank 5's colours
//         1, 5..8 and bank 9's). Read from the running game (palette RAM, BG0..BG2 and OAM in each state): six rows, 14 x 3-tile windows of BG1's
//         own tiles (64, 65 x 12, 68 / 69, 70 x 12, 71 / 72, 73 x 12, 76) at tile x 2, y 2 + 3i, each in a bank of its own built from the ROM banks
//         (customColours); the highlighted row (the cursor's, or the member picked up to SWITCH) slides 8 px left; the name at (32, 4) of its
//         window, the gender mark at (91, 4), a 64-px HP bar at (32, 12) (two rows of colour 10, empty part 13), "cur/ max" and Lv on the line
//         below. Beside the list: the highlighted member's species, level, held item ("Held Item" at 0x11174A4, "None" at 0xF4493C, the string the
//         code's pool at 0x24C6B4 names), its front picture at (160, 50) over a shadow of the same shape at (165, 52) in OBJ colour 0x1118058;
//         the cursor arrow 0x1118174 (16 x 16, OBJ palette 0x11181B8) at (0, rowY + 5); a status (FNT: the boxed "X FNT") from the sheet 0x1118238
//         (eight 32 x 8 marks, the same order as the battle's status icons) in that palette, at (76, 15) of the row. No CANCEL: B goes back;
//         UP / DOWN wrap. A held item: the 8 x 8 mark 0x11181D8 (in that palette) at (20, 16) of the row, and the item's own icon beside "Held
//         Item" at (216, 124). Its lines (given, taken, swapped) in the style's own dark box: sprites of the sheet 0x11180C4 (40 tiles: an end, the
//         other end, a middle piece; the arrow's palette) laid y 112 / 128 across the screen, the words white on 0x6551DC's colours 1 / 2.
// WHAT WAS READ FROM THE RUNNING GAME (the site's own mGBA core on the ROM and a save it wrote: palette RAM and BG0 of the party screen in each
// style and state). Each slot is a window of its own 16-colour bank; the game builds that bank from the ROM palette's banks, the same rule in
// both styles: bank 3 as it is; the slot under the cursor takes colours 1, 7, 8 from bank 6 and 4, 5, 6 from bank 7; a fainted member 1 and 4..8
// from bank 5 (under the cursor: 1, 7, 8 from bank 6 and 4, 5, 6 from bank 9); the member picked up to SWITCH 1 and 4..8 from bank 10, and the
// slot it would go to (the cursor) from bank 6. The HP bar is colours 9 (its lower two rows) and 10 (its top row) of bank 3 (green), 4 (yellow),
// or 5 (red); its empty part colours 2 and 13; its length 48 x HP / max HP, rounded down, at least 1. Its place, x 56..103, y 22..24 of the window; the letters colour 3 on shadow colour 2. The windows
// stand at tile x 1 / 15, y 0 / 5 / 10 (left) and 1 / 6 / 11 (right), slots in reading order (1 left, 2 right, 3 left ..).
// BW draws its windows' layer (BG0: the windows and their words) blended over the background: the running game's BLDCNT 0x3F41, BLDALPHA 0x0810,
// colour = layer x 16/16 + background x 8/16, as the site's mGBA core draws it (each 5-bit colour widened to 8 bits, c << 3 | c >> 2, then
// summed and capped at 255; checked pixel by pixel on the running game); HGSS blends nothing. The Poke Balls are sprites from the tables beside each
// style's ball palette pointer (0x73BA70, 0x79E7E0): sheet 0x73C42C (closed, open) in palette 0x73C368; BW's sheet 0x79F19C is blank.
// Pure ES module: no DOM, no clock, no storage.

import { decompressAny, smolDecode, smolTilemapDecode, renderTilemap } from '../../pokemonarena/js/gfxcodec.js';
import { decodeText } from '../../pokemonarena/js/charset.js';

export const PARTY_STYLES = Object.freeze({
  hgss: Object.freeze({ tilemap: 0x73c564, tiles: 0x73c850, palette: 0x73c650, slot: 0x73b624, empty: 0x73b66c, ball: 0x73c42c, ballPal: 0x73c368 }),
  bw: Object.freeze({ tilemap: 0x79f1ac, tiles: 0x79f4a8, palette: 0x79f2a8, slot: 0x79e394, empty: 0x79e3dc, ball: 0x79f19c, ballPal: 0x79f0d8, blend: Object.freeze([16, 8]) }),
  custom: Object.freeze({ kind: 'custom', tilemap: 0x1118400, tiles: 0x11186b4, palette: 0x1118554, patch: 0x24eb28, arrow: 0x1118174, arrowPal: 0x11181b8, shadowPal: 0x1118058, status: 0x1118238,
    held: 0x11174a4, none: 0xf4493c, mark: 0x11181d8, msgSheet: 0x11180c4, msgPal: 0x6551dc }),
});
export const PARTY_STYLE_IDS = Object.freeze(['hgss', 'bw', 'custom']);
/** [party-custom] the Custom list's rows: window i at (16, 16 + 24i), 112 x 24 (the highlighted one drawn 8 px left) */
export const CUSTOM_ROWS = Object.freeze([0, 1, 2, 3, 4, 5].map((i) => Object.freeze({ x: 16, y: 16 + 24 * i, w: 112, h: 24 })));
export const CUSTOM_BAR = Object.freeze({ x: 32, y: 12, w: 64 });
export const PARTY_ROM = PARTY_STYLES.hgss;
export const PARTY_SLOTS = Object.freeze([[8, 0], [120, 8], [8, 40], [120, 48], [8, 80], [120, 88]].map(([x, y]) => Object.freeze({ x, y, w: 112, h: 40 })));
export const PARTY_CANCEL = Object.freeze({ x: 187, y: 136, w: 52, h: 16 });
export const SLOT_BAR = Object.freeze({ x: 56, y: 22, w: 48 });
const W = 240, H = 160;

function pal(rom, at) {
  const out = [];
  for (let i = 0; i < 176; i++) { const c = rom[at + i * 2] | (rom[at + i * 2 + 1] << 8); out.push([(c & 31) << 3, ((c >> 5) & 31) << 3, ((c >> 10) & 31) << 3]); }
  return out;
}
/** a slot's 16 colours for its state: 'normal' | 'sel' | 'grey' (fainted) | 'greySel' | 'held' (picked up to switch) | 'target' | 'empty' */
export function slotColours(C, state, hp = 'green') {
  const b = (bank, i) => C[bank * 16 + i], out = [];
  for (let i = 0; i < 16; i++) out.push(b(3, i));
  const set = (bank, ids) => { for (const i of ids) out[i] = b(bank, i); };
  if (state === 'sel') { set(6, [1, 7, 8]); set(7, [4, 5, 6]); }
  else if (state === 'grey') set(5, [1, 4, 5, 6, 7, 8]);
  else if (state === 'greySel') { set(6, [1, 7, 8]); set(9, [4, 5, 6]); }
  else if (state === 'held') set(10, [1, 4, 5, 6, 7, 8]);
  else if (state === 'target') set(6, [1, 4, 5, 6, 7, 8]);
  const hb = hp === 'red' ? 5 : hp === 'yellow' ? 4 : 3; out[9] = b(hb, 9); out[10] = b(hb, 10);
  return out;
}

/** -> { draw(states, cancelOn) -> rgba, slot(state, ratio) -> rgba 112 x 40 (transparent where the window is clear), text(state) -> {fg, shadow} } or null */
export function readPartyScreen(rom, at = PARTY_ROM) {
  if (!rom || rom.length < at.palette + 352) return null;
  const t = smolDecode(rom, at.tiles), m = smolTilemapDecode(rom, at.tilemap);
  if (!t || !m || m.entries.length !== 1024) return null;
  const bm = renderTilemap(t.data, m.entries, 32, 32), P = bm.pixels, C = pal(rom, at.palette), T = t.data, nT = T.length >> 5;
  const ok = (a) => { for (let i = 0; i < 70; i++) if (rom[a + i] >= nT) return false; return true; };
  if (!ok(at.slot) || !ok(at.empty)) return null;
  const cache = new Map();
  const bg = (cancelOn) => {
    const k = 'bg' + (cancelOn ? 1 : 0); let out = cache.get(k); if (out) return out;
    out = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = P[y * 256 + x]; let bank = v >> 4; const ix = v & 15;
      if (cancelOn && bank === 1 && ix >= 13 && x >= PARTY_CANCEL.x - 3 && y >= PARTY_CANCEL.y) bank = 2;   // the selected CANCEL: bank 2
      const c = C[bank * 16 + ix], o = (y * W + x) * 4; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
    }
    cache.set(k, out); return out;
  };
  const slot = (state, ratio = 1) => {
    const empty = state === 'empty', r = Math.max(0, Math.min(1, ratio)), hp = r > 0.5 ? 'green' : r > 0.2 ? 'yellow' : 'red';
    const fill = empty ? 0 : r > 0 ? Math.max(1, Math.floor(SLOT_BAR.w * r)) : 0, k = 's' + state + ':' + fill + ':' + hp;
    let out = cache.get(k); if (out) return out;
    const col = slotColours(C, empty ? 'normal' : state, hp), arr = empty ? at.empty : at.slot;
    out = new Uint8Array(112 * 40 * 4);
    for (let ty = 0; ty < 5; ty++) for (let tx = 0; tx < 14; tx++) {
      const tile = rom[arr + ty * 14 + tx];
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const b = T[tile * 32 + y * 4 + (x >> 1)], v = x & 1 ? b >> 4 : b & 15; if (!v) continue;
        const c = col[v], o = ((ty * 8 + y) * 112 + tx * 8 + x) * 4; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
      }
    }
    if (!empty) for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < SLOT_BAR.w; dx++) {
      const full = dx < fill, c = col[dy === 0 ? (full ? 10 : 13) : (full ? 9 : 2)], o = ((SLOT_BAR.y + dy) * 112 + SLOT_BAR.x + dx) * 4;
      out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
    }
    if (cache.size > 96) cache.delete(cache.keys().next().value);
    cache.set(k, out); return out;
  };
  // the Poke Ball sprite at each window's top left (and left of CANCEL): sheet `ball` (two 32 x 32 frames, closed / open under the cursor) in the
  // palette `ballPal`, from the sprite tables beside the palette's pointer (0x73BA70 / 0x79E7E0). BW's sheet is blank: that style shows no balls.
  let ballSheet = null; try { ballSheet = at.ball ? decompressAny(rom, at.ball).data : null; } catch (_e) { ballSheet = null; }
  const BP = at.ballPal ? pal(rom, at.ballPal).slice(0, 16) : null;
  const ball = (open) => {
    const k = 'ball' + (open ? 1 : 0); if (cache.has(k)) return cache.get(k);
    let out = null;
    if (ballSheet && BP && ballSheet.length >= 1024) {
      out = new Uint8Array(32 * 32 * 4); let any = false;
      for (let t = 0; t < 16; t++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const b = ballSheet[((open ? 16 : 0) + t) * 32 + y * 4 + (x >> 1)], v = x & 1 ? b >> 4 : b & 15; if (!v) continue;
        const c = BP[v], o = ((((t >> 2) * 8) + y) * 32 + (t & 3) * 8 + x) * 4; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255; any = true;
      }
      if (!any) out = null;
    }
    cache.set(k, out); return out;
  };
  return {
    bg, slot, ball, blend: at.blend || null,
    text: (state) => { const c = slotColours(C, state); return { fg: c[3], shadow: c[2] }; },
    /** the gender mark's colours: colours 11 (letters) and 12 (shadow) of bank 3 (male) or 4 (female), as the game loads them into the window */
    gender: (g) => { const b = g === 'F' ? 4 : 3; return { fg: C[b * 16 + 11], shadow: C[b * 16 + 12] }; },
    /** the old one-call picture (v1.1.52's): the background with the windows of `states` over it */
    draw(states = [], cancelOn = false) {
      const out = Uint8Array.from(bg(cancelOn));
      PARTY_SLOTS.forEach((s, i) => { const st = states[i] || 'empty', sl = slot(st); for (let y = 0; y < 40; y++) for (let x = 0; x < 112; x++) { const q = (y * 112 + x) * 4; if (!sl[q + 3]) continue; const o = ((s.y + y) * W + s.x + x) * 4; out[o] = sl[q]; out[o + 1] = sl[q + 1]; out[o + 2] = sl[q + 2]; } });
      return out;
    },
  };
}

const u16 = (rom, a) => rom[a] | (rom[a + 1] << 8);
const rgb = (c) => [(c & 31) << 3, ((c >> 5) & 31) << 3, ((c >> 10) & 31) << 3];
/** [party-custom] the Custom screen's palette: the ROM's eleven banks, then the loading code's own patch (its literal pool `patch`): bank 5's
 *  colours 1 and 5..8, bank 9's the same (as the running game's palette RAM shows them) */
export function customPalette(rom, at = PARTY_STYLES.custom) {
  const C = pal(rom, at.palette), p = at.patch;
  const put = (bank, ix, a) => { C[bank * 16 + ix] = rgb(u16(rom, a)); };
  put(5, 1, p); put(5, 5, p + 4); put(5, 6, p + 6); put(5, 7, p + 8); put(5, 8, p + 10);
  put(9, 1, p + 12); put(9, 5, p + 16); put(9, 6, p + 18); put(9, 7, p + 20); put(9, 8, p + 22);
  return C;
}
/** [party-custom] a Custom row's 16 colours: bank 3; the highlighted row 1, 7, 8 from bank 6 and 4, 5, 6 from bank 7, its letters bank 7's 4 on its 3;
 *  a fainted member 1 and 4..8 from (patched) bank 5, highlighted from bank 9 (letters bank 9's 4 on its 3); the HP bar's 9 and 10 from bank 3 / 4 / 5
 *  (green / yellow / red); the gender mark's 14 and 15 from colours 11 and 12 of bank 3 (male) or 4 (female) */
export function customColours(C, { hi = false, grey = false, hp = 'green', gender = 'M' } = {}) {
  const b = (bank, i) => C[bank * 16 + i], out = [];
  for (let i = 0; i < 16; i++) out.push(b(3, i));
  const set = (bank, ids) => { for (const i of ids) out[i] = b(bank, i); };
  if (grey) { set(hi ? 9 : 5, [1, 4, 5, 6, 7, 8]); if (hi) { out[2] = b(9, 4); out[3] = b(9, 3); } }
  else if (hi) { set(6, [1, 7, 8]); set(7, [4, 5, 6]); out[2] = b(7, 4); out[3] = b(7, 3); }
  const hb = hp === 'red' ? 5 : hp === 'yellow' ? 4 : 3; out[9] = b(hb, 9); out[10] = b(hb, 10);
  const gb = gender === 'F' ? 4 : 3; out[14] = b(gb, 11); out[15] = b(gb, 12);
  return out;
}
const romText = (rom, at, max = 24) => { let e = at; while (e < at + max && rom[e] !== 0xff) e++; if (rom[e] !== 0xff) return null; const t = decodeText(rom.subarray(at, e + 1)); return t && /^[\x20-\x7e]+$/.test(t) ? t : null; };
const ROW_TILES = Object.freeze([[64, 65, 68], [69, 70, 71], [72, 73, 76]]);
/** [party-custom] the status sheet's row for a status code (model.js ST; 8 = FNT): the order of the game's status icons */
export const CUSTOM_ST_ROW = Object.freeze({ 1: 2, 2: 0, 3: 4, 4: 3, 5: 1, 6: 0, 7: 7, 8: 6 });
/** [party-custom] -> { kind: 'custom', bg() -> rgba, row(opts, ratio) -> rgba 112 x 24 (clear outside the window), text(opts) -> {fg, shadow},
 *  gender(opts) -> {fg, shadow}, panel: {name, level} colours, heldLabel, noneLabel, arrow -> rgba 16 x 16, shadow -> [r, g, b] } or null */
export function readCustomScreen(rom, at = PARTY_STYLES.custom) {
  if (!rom || rom.length < at.palette + 352 || rom.length < at.patch + 24) return null;
  let t = null; try { t = decompressAny(rom, at.tiles); } catch (_e) { t = null; }
  const m = smolTilemapDecode(rom, at.tilemap), T = t && t.data;
  if (!T || T.length < 77 * 32 || !m || m.entries.length !== 1024) return null;
  const C = customPalette(rom, at), bm = renderTilemap(T, m.entries, 32, 32), P = bm.pixels, cache = new Map();
  const heldLabel = romText(rom, at.held), noneLabel = romText(rom, at.none);
  if (!heldLabel || !noneLabel) return null;
  const bg = () => {
    let out = cache.get('bg'); if (out) return out;
    out = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = P[y * 256 + x], c = C[(v >> 4) * 16 + (v & 15)], o = (y * W + x) * 4; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255; }
    cache.set('bg', out); return out;
  };
  const hpOf = (r) => (r > 0.5 ? 'green' : r > 0.2 ? 'yellow' : 'red');
  const row = (o = {}, ratio = 1) => {
    const r = Math.max(0, Math.min(1, ratio)), fill = r > 0 ? Math.max(1, Math.floor(CUSTOM_BAR.w * r)) : 0, hp = hpOf(r);
    const k = 'r' + (o.hi ? 1 : 0) + (o.grey ? 1 : 0) + ':' + fill + ':' + hp; let out = cache.get(k); if (out) return out;
    const col = customColours(C, { ...o, hp });
    out = new Uint8Array(112 * 24 * 4);
    for (let ty = 0; ty < 3; ty++) for (let tx = 0; tx < 14; tx++) {
      const tile = ROW_TILES[ty][tx === 0 ? 0 : tx === 13 ? 2 : 1];
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const b = T[tile * 32 + y * 4 + (x >> 1)], v = x & 1 ? b >> 4 : b & 15; if (!v) continue;
        const c = col[v], q = ((ty * 8 + y) * 112 + tx * 8 + x) * 4; out[q] = c[0]; out[q + 1] = c[1]; out[q + 2] = c[2]; out[q + 3] = 255;
      }
    }
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < CUSTOM_BAR.w; dx++) {
      const c = col[dx < fill ? 10 : 13], q = ((CUSTOM_BAR.y + dy) * 112 + CUSTOM_BAR.x + dx) * 4; out[q] = c[0]; out[q + 1] = c[1]; out[q + 2] = c[2]; out[q + 3] = 255;
    }
    if (cache.size > 96) cache.delete(cache.keys().next().value);
    cache.set(k, out); return out;
  };
  let arrow = null;
  try {
    const A = decompressAny(rom, at.arrow).data, AP = pal(rom, at.arrowPal).slice(0, 16);
    if (A && A.length >= 128) {
      arrow = new Uint8Array(16 * 16 * 4);
      for (let tl = 0; tl < 4; tl++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const b = A[tl * 32 + y * 4 + (x >> 1)], v = x & 1 ? b >> 4 : b & 15; if (!v) continue;
        const c = AP[v], q = ((((tl >> 1) * 8) + y) * 16 + (tl & 1) * 8 + x) * 4; arrow[q] = c[0]; arrow[q + 1] = c[1]; arrow[q + 2] = c[2]; arrow[q + 3] = 255;
      }
    }
  } catch (_e) { arrow = null; }
  let stSheet = null, AP = null; try { stSheet = decompressAny(rom, at.status).data; AP = pal(rom, at.arrowPal).slice(0, 16); } catch (_e) { stSheet = null; }
  /** a status mark, 32 x 8: the sheet's row CUSTOM_ST_ROW[st] in the arrow's palette (OBJ palette 0 on the running game's screen) */
  const status = (st) => {
    const r = CUSTOM_ST_ROW[st], k = 'st' + st; if (cache.has(k)) return cache.get(k);
    let out = null;
    if (r !== undefined && stSheet && stSheet.length >= (r + 1) * 128) {
      out = new Uint8Array(32 * 8 * 4);
      for (let tl = 0; tl < 4; tl++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const b = stSheet[(r * 4 + tl) * 32 + y * 4 + (x >> 1)], v = x & 1 ? b >> 4 : b & 15; if (!v) continue;
        const c = AP[v], q = (y * 32 + tl * 8 + x) * 4; out[q] = c[0]; out[q + 1] = c[1]; out[q + 2] = c[2]; out[q + 3] = 255;
      }
    }
    cache.set(k, out); return out;
  };
  const tile4 = (S, t, out, ow, ox, oy, P0, hf = false, vf = false) => {   // one 8 x 8 tile of sheet S into out (ow wide) at (ox, oy)
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const sx = hf ? 7 - x : x, sy = vf ? 7 - y : y, b = S[t * 32 + sy * 4 + (sx >> 1)], v = sx & 1 ? b >> 4 : b & 15; if (!v) continue;
      const c = P0[v], X = ox + x, Y = oy + y; if (X < 0 || Y < 0 || X >= ow) continue; const q = (Y * ow + X) * 4; out[q] = c[0]; out[q + 1] = c[1]; out[q + 2] = c[2]; out[q + 3] = 255;
    }
  };
  let mark = null; try { const MP = pal(rom, at.arrowPal).slice(0, 16); mark = new Uint8Array(8 * 8 * 4); tile4(rom.subarray(at.mark, at.mark + 32), 0, mark, 8, 0, 0, MP); } catch (_e) { mark = null; }
  let msgSheet = null; try { msgSheet = decompressAny(rom, at.msgSheet).data; } catch (_e) { msgSheet = null; }
  /** the dark message box: 240 x 48 (screen y 112..159), the game's sixteen 32 x 32 sprites; their sheet: 0..15 one end, 8..23 the other, 24..39 the middle */
  const msgBox = () => {
    if (cache.has('msg')) return cache.get('msg');
    let out = null;
    if (msgSheet && msgSheet.length >= 40 * 32) {
      out = new Uint8Array(240 * 48 * 4); const MP = pal(rom, at.arrowPal).slice(0, 16), XS = [0, 32, 64, 96, 128, 144, 176, 208];
      const spr = (base, x, y, hf, vf) => { for (let k = 0; k < 16; k++) { const tx = k & 3, ty = k >> 2; tile4(msgSheet, base + k, out, 240, x + (hf ? 3 - tx : tx) * 8, y + (vf ? 3 - ty : ty) * 8, MP, hf, vf); } };
      XS.forEach((x, i) => spr(i === 0 ? 0 : i === 7 ? 8 : 24, x, 0, i === 7, i === 7));            // the top row (y 112), drawn first
      XS.forEach((x, i) => spr(i === 0 ? 8 : i === 7 ? 0 : 24, x, 16, i === 7, i > 0));             // the bottom row (y 128) over it
    }
    cache.set('msg', out); return out;
  };
  const MT = (() => { try { const p = pal(rom, at.msgPal).slice(0, 16); return { fg: p[1], shadow: p[2] }; } catch (_e) { return null; } })();
  return {
    kind: 'custom', bg, row, arrow, status, mark, msgBox, msgText: MT, heldLabel, noneLabel, shadow: rgb(u16(rom, at.shadowPal + 2)),
    text: (o = {}) => { const c = customColours(C, o); return { fg: c[2], shadow: c[3] }; },
    gender: (o = {}) => { const c = customColours(C, o); return { fg: c[14], shadow: c[15] }; },
    /** the right panel's words (its BG2, bank 1): the species and "Held Item" colour 4 on 1, the level and the item colour 12 on 7 */
    panel: { name: { fg: C[16 + 4], shadow: C[16 + 1] }, level: { fg: C[16 + 12], shadow: C[16 + 7] } },
  };
}

export function createPartyArt(rom) {
  const s = {};
  let A;
  return { screen(style = 'hgss') {
    const k = PARTY_STYLES[style] ? style : 'hgss';
    if (!(k in s)) { try { s[k] = k === 'custom' ? readCustomScreen(rom, PARTY_STYLES[k]) : readPartyScreen(rom, PARTY_STYLES[k]); } catch (_e) { s[k] = null; } }
    return s[k];
  }, iconAnims() { if (A === undefined) { try { A = readIconAnims(rom); } catch (_e) { A = null; } } return A; } };
}

/** [party-icons] THE PARTY ICONS' ANIMATION (every style), as the running game shows it (OAM and the icons' VRAM, frame by frame): every member's
 *  icon flips between its two frames, faster the more HP it has, by the ROM's five animations (the pointer table at 0xF076E8: full HP, more than
 *  half, more than a fifth, the rest, fainted; each command a u32 { frame: 16 bits, duration: 6 bits }, ended by 0xFFFE). A command shows for its
 *  duration + 1 frames, the last one a frame more (the game's end-of-loop command takes a frame): full HP 7 / 8, more than half 9 / 10, more than a
 *  fifth 15 / 16, the rest 23 / 24, fainted frame 0 for 30 / 31. The cursor's icon (and only it) moves with the command: 3 up on the first, 1 down
 *  on the second (a fainted one too, though its picture stays), from the first command that begins once it is the cursor's; in the HGSS and BW
 *  styles it also stands 4 px right. */
export const ICON_ANIMS = 0xf076e8;
export function readIconAnims(rom, at = ICON_ANIMS) {
  if (!rom || rom.length < at + 20) return null;
  const u32 = (o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0, out = [];
  for (let a = 0; a < 5; a++) {
    const p = u32(at + a * 4) - 0x08000000; if (p < 0 || p + 4 > rom.length) return null;
    const cmds = [];
    for (let o = p; o + 4 <= rom.length && cmds.length < 16; o += 4) { const v = u32(o), img = v & 0xffff; if (img >= 0xfffd) break; cmds.push({ frame: img, dur: (v >>> 16) & 63 }); }
    if (!cmds.length) return null;
    out.push(cmds);
  }
  return out;
}
/** [party-icons] a member's animation: 0 full HP, 1 more than half, 2 more than a fifth, 3 the rest, 4 fainted (the HP bar's own colour rule) */
export const iconAnimOf = (ratio, fainted) => (fainted || !(ratio > 0) ? 4 : ratio >= 1 ? 0 : ratio > 0.5 ? 1 : ratio > 0.2 ? 2 : 3);
/** [party-icons] animation cmds at frame t of the screen -> { frame, k, since } (k: the command's index, which moves the cursor's icon; since: frames
 *  since it began. An icon that becomes the cursor's keeps its place until its next command begins: the game moves it only then) */
export function iconAt(cmds, t) {
  const len = (k) => cmds[k].dur + 1 + (k === cmds.length - 1 ? 1 : 0);
  let L = 0; for (let k = 0; k < cmds.length; k++) L += len(k);
  let r = ((t | 0) % L + L) % L;
  for (let k = 0; k < cmds.length; k++) { if (r < len(k)) return { frame: cmds[k].frame, k, since: r }; r -= len(k); }
  return { frame: cmds[0].frame, k: 0, since: 0 };
}

/** [field-rom] THE PARTY MENU'S FIELD MOVES, as SoulGold lists them: the ROM's table at 0x5B11A8, 12-byte entries { the move's field routine (a
 *  THUMB pointer), its check routine (one), the move id (u16), the party message shown when it cannot be used (u16) }, read until an entry whose
 *  routines are not code. -> [{ move, msg }] in the ROM's order, or null. (0x5B11B0 holds the first move, CUT; the table lists 16.) */
export const FIELD_MOVE_TABLE = 0x5b11a8;
export function readFieldMoves(rom, at = FIELD_MOVE_TABLE) {
  if (!rom || rom.length < at + 12) return null;
  const u32 = (o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0;
  const code = (p) => (p & 1) === 1 && p >= 0x08000000 && p < 0x08000000 + rom.length;
  const out = [];
  for (let o = at; o + 12 <= rom.length && out.length < 64; o += 12) {
    const move = u16(rom, o + 8), msg = u16(rom, o + 10);
    if (!code(u32(o)) || !code(u32(o + 4)) || move < 1 || move > 0x7ff) break;
    out.push({ move, msg });
  }
  return out.length ? out : null;
}

/** [party-motion] THE CUSTOM SCREEN'S MOTION, as the running game computes it (its code and RAM read frame by frame): every row and the cursor
 *  arrow are moved by the game's tweens (code 0x8100E40): a value in 1/256 px goes from `s` to `e` over a number of frames along the cubic
 *  ease-out at 0x8101150, ease(t) = 256 - ((u x u / 256) x u / 256) with u = 256 - t and t = elapsed x 256 / frames (all truncated), the value
 *  s + (e - s) x ease / 256 (truncated toward zero) and the screen place (value + 128) >> 8. A row's tween: 12 frames, 0 to -8 px (out to the left)
 *  or back; the arrow's: 20 frames between rows. When the highlighted row changes, the frame of the press updates no row (the screen's own clock
 *  stops a frame), a row whose way changes starts a new tween from where it stands (its exact 1/256 value), the others carry on a frame later,
 *  and the arrow starts its new tween from the pixel it stands on. The screen's first frame shows the highlighted row's first step out; the arrow
 *  starts on its row. Durations measured; nothing here is read from the ROM. */
export const CUSTOM_ROW_FRAMES = 12, CUSTOM_ARROW_FRAMES = 20, CUSTOM_OUT = -2048;
export const easeCubic = (t) => { const u = 256 - t, a = Math.floor((u * u) / 256), b = Math.floor((a * u) / 256); return 256 - b; };
const trunc8 = (p) => (p < 0 ? -Math.floor(-p / 256) : Math.floor(p / 256));
/** a tween { s, e, at } (at: the tick that shows it before its first step) at tick -> its value */
export function tweenAt(tw, tick, frames) {
  const el = (tick | 0) - tw.at;
  if (el <= 0) return tw.s;
  if (el >= frames) return tw.e;
  return tw.s + trunc8((tw.e - tw.s) * easeCubic(Math.floor((el * 256) / frames)));
}
const px8 = (v) => Math.floor((v + 128) / 256);           // (value + 128) >> 8
const outRow = (P) => (P.hold >= 0 ? P.hold : P.cur);
/** the tweens of a party screen that has had no press since it opened (the highlighted row stepping out from the first frame) */
export function customTweens(P) {
  const t0 = P.t0 | 0, out = outRow(P), cur = Math.max(0, Math.min(CUSTOM_ROWS.length - 1, P.cur | 0)), y = CUSTOM_ROWS[cur].y * 256;
  return { rows: CUSTOM_ROWS.map((_r, i) => ({ s: 0, e: i === out ? CUSTOM_OUT : 0, at: t0 - 1 })), ar: { s: y, e: y, at: t0 } };
}
/** P: the model's party { cur, hold, t0, tw: the tweens (customTweens), lag: the press's own frame { at, rows, ay, obj } }; tick ->
 *  { rows: [px left of its place], ay, obj? } (obj: where the sprites stand, on the press's own frame only) */
export function customMotion(P, tick) {
  const T = tick | 0;
  if (P.lag && P.lag.at === T) return { rows: P.lag.rows, ay: P.lag.ay, obj: P.lag.obj };
  const tw = P.tw || customTweens(P);
  return { rows: tw.rows.map((r) => -px8(tweenAt(r, T, CUSTOM_ROW_FRAMES))), ay: px8(tweenAt(tw.ar, T, CUSTOM_ARROW_FRAMES)) };
}
/** the press that moves the highlight or the row out (at tick T): -> the party's new tweens and the press frame's picture. On that frame the game
 *  shows the rows where they stood two frames before and the sprites where they stood one frame before (its scroll table is not refreshed) */
export function customPress(P0, P, T) {
  const tw0 = P0.tw || customTweens(P0), out = outRow(P), cur = Math.max(0, Math.min(CUSTOM_ROWS.length - 1, P.cur | 0));
  const rows = tw0.rows.map((r, i) => {
    const e = i === out ? CUSTOM_OUT : 0;
    return e !== r.e ? { s: tweenAt(r, T - 1, CUSTOM_ROW_FRAMES), e, at: T } : { ...r, at: r.at + 1 };
  });
  const ay0 = tweenAt(tw0.ar, T - 1, CUSTOM_ARROW_FRAMES), ey = CUSTOM_ROWS[cur].y * 256;
  const ar = ey !== tw0.ar.e ? { s: px8(ay0) * 256, e: ey, at: T } : tw0.ar;
  const w = customMotion(P0, T - 1), was = w.obj || w, two = customMotion(P0, T - 2);   // (what the screen showed on those frames)
  return { tw: { rows, ar }, lag: { at: T, rows: two.rows, ay: two.ay, obj: { rows: was.rows, ay: was.ay } } };
}
/** [party-fade] the screen's fade in from black when it is built (all three styles; the running game, frame by frame): on the first frame its
 *  sprites exist (k = 0, the frame the icons' clock starts) everything is black; then the palette fades in, two frames a step, blending each colour
 *  toward black by 14/16, 12/16 ... 2/16 (k 1-2, 3-4 ... 13-14), and from k = 15 it is all there. The overworld's fade out before it (16 frames)
 *  and the black frames while the screen loads are not drawn here. -> the blend toward black, 0..16 */
export const openFade = (k) => (!(k >= 0) ? 0 : k === 0 ? 16 : Math.max(0, 16 - 2 * Math.ceil(k / 2)));
/** the game's palette blend toward black on a drawn frame (BlendPalette: c + ((0 - c) * coeff >> 4) on each 5-bit channel); a channel keeps the way it
 *  was widened to 8 bits (c << 3, or c << 3 | c >> 2), so the last step of the fade meets the screen as drawn */
export function fadeToBlack(rgba, coeff) {
  if (!(coeff > 0)) return;
  for (let i = 0; i < rgba.length; i += 4) for (let q = 0; q < 3; q++) { const x = rgba[i + q], c = x >> 3, v = c + ((-c * coeff) >> 4); rgba[i + q] = (v << 3) | (x & 7 ? v >> 2 : 0); }
}
