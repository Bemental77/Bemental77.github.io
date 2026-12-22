// pokemonTactics/js/party_rom.js -- [party-rom] SoulGold's own PARTY screen, read from the ROM: the party menu's background (the hack's redesigned
// screen, its default "Custom" party menu) with its six slot panels in two columns -- the left column one panel higher than the right, slots in
// reading order (1 left, 2 right, 3 left ...) -- and its CANCEL button at the bottom right.
//   SoulGold v1.1.1: the party menu code's literal pool (0x17F080..0x17F0B0) names the bg tilemap 0x73C564 (smol, 32 x 32), its tiles 0x73C850 and
//   its palette 0x73C650 (eleven 16-colour banks): bank 1 the panels and the frame, bank 0 the same in grey (a fainted member), bank 2 the
//   selected CANCEL (the same three addresses the Arena's battle_ui.js PARTY_ART cuts its panels from). The ROM marks the slot under the cursor by
//   loading other colours into the slot's bank; no selected-slot art was found, so the slot under the cursor is drawn as the Arena's 'sel' panel
//   (panel index 2 shown as the frame's light index 4) with the ROM selection ring. The six panels' places were measured by flood-filling panel
//   index 2 in the tilemap: x 8 / 120, y 2 / 42 / 82 (left), 10 / 50 / 90 (right), 112 x 40 each. CANCEL: x 187, y 136, 52 x 16.
// Pure ES module: no DOM, no clock, no storage.

import { smolDecode, smolTilemapDecode, renderTilemap } from '../../pokemonarena/js/gfxcodec.js';

export const PARTY_ROM = Object.freeze({ tilemap: 0x73c564, tiles: 0x73c850, palette: 0x73c650, bank: 1, grey: 0, cancelSel: 2 });
export const PARTY_SLOTS = Object.freeze([[8, 2], [120, 10], [8, 42], [120, 50], [8, 82], [120, 90]].map(([x, y]) => Object.freeze({ x, y, w: 112, h: 40 })));
export const PARTY_CANCEL = Object.freeze({ x: 187, y: 136, w: 52, h: 16 });
const W = 240, H = 160;

function pal(rom, at) {
  const out = [];
  for (let i = 0; i < 256; i++) { const c = rom[at + i * 2] | (rom[at + i * 2 + 1] << 8); out.push([(c & 31) << 3, ((c >> 5) & 31) << 3, ((c >> 10) & 31) << 3]); }
  return out;
}

/** -> { draw(states, cancelOn) -> rgba 240 x 160 } or null; states[i]: 'normal' | 'sel' | 'grey' | 'empty' for the six slots */
export function readPartyScreen(rom, at = PARTY_ROM) {
  if (!rom || rom.length < at.palette + 512) return null;
  const t = smolDecode(rom, at.tiles), m = smolTilemapDecode(rom, at.tilemap);
  if (!t || !m || m.entries.length !== 1024) return null;
  const bm = renderTilemap(t.data, m.entries, 32, 32), P = bm.pixels, C = pal(rom, at.palette);
  const slotOf = (x, y) => PARTY_SLOTS.findIndex((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);
  const owner = new Int8Array(W * H).fill(-1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const ix = P[y * 256 + x] & 15; if (ix === 2 || ix === 5 || ix === 3 || ix === 7) owner[y * W + x] = slotOf(x, y); }
  const cache = new Map();
  return {
    draw(states = [], cancelOn = false) {
      const key = states.join(',') + '|' + (cancelOn ? 1 : 0);
      let out = cache.get(key); if (out) return out;
      out = new Uint8Array(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const v = P[y * 256 + x]; let bank = v >> 4, ix = v & 15;
        const s = owner[y * W + x], st = s >= 0 ? states[s] || 'normal' : 'normal';
        if (s >= 0 && bank === at.bank) { if (st === 'grey') bank = at.grey; else if (st === 'sel' && ix === 2) ix = 4; }
        if (cancelOn && bank === at.bank && ix >= 13 && x >= PARTY_CANCEL.x - 3 && y >= PARTY_CANCEL.y) bank = at.cancelSel;
        const c = C[bank * 16 + ix], o = (y * W + x) * 4; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
      }
      if (cache.size > 64) cache.delete(cache.keys().next().value);
      cache.set(key, out); return out;
    },
    /** the ROM party palette's HP bar colours (banks 3 / 4 / 5: green, yellow, red) and the bar's empty colour */
    hp: { green: C[3 * 16 + 7], yellow: C[4 * 16 + 9], red: C[5 * 16 + 10], empty: C[3 * 16 + 2], edge: C[3 * 16 + 1] },
  };
}

export function createPartyArt(rom) {
  let s;
  return { screen() { if (s === undefined) { try { s = readPartyScreen(rom); } catch (_e) { s = null; } } return s; } };
}
