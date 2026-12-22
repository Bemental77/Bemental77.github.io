// pokemonTactics/js/party_rom.js -- [party-rom] SoulGold's own PARTY screens, read from the ROM. The hack's OPTIONS > Party menu has three styles;
// two are built here (the third, CUSTOM, a list beside the highlighted Pokemon's picture, is not):
//   HGSS  the cyan screen: background tilemap 0x73C564 (smol, 32 x 32), tiles 0x73C850, palette 0x73C650 (eleven 16-colour banks), named by the
//         party menu code's literal pool at 0x17F080; each slot a 14 x 5-tile window drawn from the tile array 0x73B624 (0x73B66C: the one with no
//         HP bar, for an empty slot)
//   BW    the dark screen: tilemap 0x79F1AC, tiles 0x79F4A8, palette 0x79F2A8 (the copy of the party menu code whose pool is at 0x1CB420); slot
//         array 0x79E394 (0x79E3DC with no HP bar)
// WHAT WAS READ FROM THE RUNNING GAME (the site's own mGBA core on the ROM and a save it wrote: palette RAM and BG0 of the party screen in each
// style and state). Each slot is a window of its own 16-colour bank; the game builds that bank from the ROM palette's banks, the same rule in
// both styles: bank 3 as it is; the slot under the cursor takes colours 1, 7, 8 from bank 6 and 4, 5, 6 from bank 7; a fainted member 1 and 4..8
// from bank 5 (under the cursor: 1, 7, 8 from bank 6 and 4, 5, 6 from bank 9); the member picked up to SWITCH 1 and 4..8 from bank 10, and the
// slot it would go to (the cursor) from bank 6. The HP bar is colours 9 (its lower two rows) and 10 (its top row) of bank 3 (green), 4 (yellow),
// or 5 (red); its empty part colours 2 and 13; its length 48 x HP / max HP, rounded down, at least 1. Its place, x 56..103, y 22..24 of the window; the letters colour 3 on shadow colour 2. The windows
// stand at tile x 1 / 15, y 0 / 5 / 10 (left) and 1 / 6 / 11 (right), slots in reading order (1 left, 2 right, 3 left ..).
// BW draws its windows' layer (BG0: the windows and their words) blended over the background: the running game's BLDCNT 0x3F41, BLDALPHA 0x0810,
// colour = layer x 16/16 + background x 8/16 (5-bit, capped at 31); HGSS blends nothing. The Poke Balls are sprites from the tables beside each
// style's ball palette pointer (0x73BA70, 0x79E7E0): sheet 0x73C42C (closed, open) in palette 0x73C368; BW's sheet 0x79F19C is blank.
// Pure ES module: no DOM, no clock, no storage.

import { decompressAny, smolDecode, smolTilemapDecode, renderTilemap } from '../../pokemonarena/js/gfxcodec.js';

export const PARTY_STYLES = Object.freeze({
  hgss: Object.freeze({ tilemap: 0x73c564, tiles: 0x73c850, palette: 0x73c650, slot: 0x73b624, empty: 0x73b66c, ball: 0x73c42c, ballPal: 0x73c368 }),
  bw: Object.freeze({ tilemap: 0x79f1ac, tiles: 0x79f4a8, palette: 0x79f2a8, slot: 0x79e394, empty: 0x79e3dc, ball: 0x79f19c, ballPal: 0x79f0d8, blend: Object.freeze([16, 8]) }),
});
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

export function createPartyArt(rom) {
  const s = {};
  return { screen(style = 'hgss') { const k = PARTY_STYLES[style] ? style : 'hgss'; if (!(k in s)) { try { s[k] = readPartyScreen(rom, PARTY_STYLES[k]); } catch (_e) { s[k] = null; } } return s[k]; } };
}
