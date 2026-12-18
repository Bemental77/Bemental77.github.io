// pokemonTactics/js/pcbox_rom.js -- THE PC'S ROM PIECES (RULES.md "The PC"): each zone's storage-system wallpapers, menu words and messages,
// read from its own ROM.
//
//   SoulGold (Emerald engine; its gWallpaperTable holds 40, the HGSS set: HEART .. CROAGUNK, FOREST .. SIMPLE, GALACTIC 1 .. POKeATHLON):
//     walls 0xF0DAB4 (12 bytes each: smol tiles, smol tilemap 20 x 18, 2 palettes); menu words 0xF0A6C4 (pointers: CANCEL, STORE, WITHDRAW,
//     MOVE, SHIFT, PLACE, SUMMARY, RELEASE, MARK, JUMP, WALLPAPER, NAME, ..., the wallpaper names from index 28); messages 0xF20278 (8 bytes
//     each); the box's default name "Box" 0xF0A2E0 (+ the box's number, as the storage system's reset writes it).
//   Ultra Violet (FireRed): walls 0x3D2A10 (16, LZ77: FOREST .. SIMPLE); menu words 0x3D353C (the names from index 22); messages 0x3CEA88;
//     "BOX" 0x4186CD.
//   A new box's wallpaper: FireRed's reset gives box n wallpaper n % 4 (FOREST, CITY, DESERT, SAVANNA); SoulGold the same four of its table.
//
//   createPcRom({ sg, uv }) -> { walls(kind), wall(kind, k) -> {width 160, height 144, rgba} | null, text(kind) -> { menu, wallNames, msg, box } }

import { decompressAny, smolTilemapProbe } from '../../pokemonarena/js/gfxcodec.js';
import { decodeTemplate } from '../../pokemonarena/js/battle_text.js';

export const PC_ROM = Object.freeze({
  sg: Object.freeze({ walls: 0xf0dab4, n: 40, menu: 0xf0a6c4, wallName0: 28, defWall0: 21, box: 0xf0a2e0,
    msg: Object.freeze({ exit: 0xf20278, what: 0xf20280, theme: 0xf20288, pickWall: 0xf20290, jump: 0xf202a0, full: 0xf202b8, releaseAsk: 0xf202c0, released: 0xf20308, byebye: 0xf20310, last: 0xf20320, partyFull: 0xf20328, holding: 0xf20330 }) }),
  uv: Object.freeze({ walls: 0x3d2a10, n: 16, menu: 0x3d353c, wallName0: 22, defWall0: 0, box: 0x4186cd,
    msg: Object.freeze({ exit: 0x3cea88, what: 0x3cea90, theme: 0x3cea98, pickWall: 0x3ceaa0, jump: 0x3ceab0, full: 0x3ceac8, releaseAsk: 0x3cead0, released: 0x3cead8, byebye: 0x3ceae0, last: 0x3ceaf0, partyFull: 0x3ceaf8, holding: 0x3ceb00 }) }),
});
/** the storage system's menu words, by their place in the ROM's table */
export const MENU = Object.freeze({ cancel: 0, store: 1, withdraw: 2, move: 3, shift: 4, place: 5, summary: 6, release: 7, mark: 8, jump: 9, wallpaper: 10, name: 11 });

const u32 = (rom, o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0;
const ptr = (rom, o) => u32(rom, o) - 0x08000000;

/** a ROM line: its name placeholder (0xF7 and its byte: the storage system's buffer) becomes {NAME}; a control code ends it there */
export function romLine(rom, off) {
  const bytes = [];
  for (let i = off; i < off + 120 && rom[i] !== 0xff; i++) {
    if (rom[i] === 0xf7) { bytes.push(-1); i++; continue; }
    if (rom[i] === 0xfc) break;
    bytes.push(rom[i]);
  }
  const parts = []; let cur = [];
  for (const b of bytes) { if (b < 0) { parts.push(cur); cur = []; } else cur.push(b); }
  parts.push(cur);
  const dec = (bs) => decodeTemplate(Uint8Array.from([...bs, 0xff]), 0);
  return parts.map(dec).join('{NAME}').replace(/\{NAME\}\s+/g, '{NAME} ').replace(/\s+$/, '');
}
const word = (rom, off) => decodeTemplate(rom, off).trim();

function readWall(rom, cfg, k) {
  const o = cfg.walls + k * 12, tp = ptr(rom, o), mp = ptr(rom, o + 4), pp = ptr(rom, o + 8);
  const t = decompressAny(rom, tp); if (!t) return null;
  let ent;
  const m = decompressAny(rom, mp);
  if (m) ent = new Uint16Array(m.data.buffer.slice(m.data.byteOffset, m.data.byteOffset + (m.data.length & ~1)));
  else { const s = smolTilemapProbe(rom, mp); if (!s) return null; ent = s.entries; }
  let minB = 15; for (const e of ent) if (e) minB = Math.min(minB, e >> 12);
  const pal = [];
  for (let i = 0; i < 64; i++) { const c = rom[pp + 2 * i] | (rom[pp + 2 * i + 1] << 8); pal.push([(c & 31) << 3 | (c & 31) >> 2, ((c >> 5) & 31) << 3 | ((c >> 5) & 31) >> 2, ((c >> 10) & 31) << 3 | ((c >> 10) & 31) >> 2]); }
  const W = 160, H = 144, rgba = new Uint8Array(W * H * 4), tiles = t.data;
  for (let my = 0; my < 18; my++) for (let mx = 0; mx < 20; mx++) {
    const e = ent[my * 20 + mx]; if (!e) continue;
    const tile = e & 0x3ff, hf = (e >> 10) & 1, vf = (e >> 11) & 1, bank = (e >> 12) - minB, base = tile * 32;
    if (base + 32 > tiles.length || bank < 0 || bank > 3) continue;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const sx = hf ? 7 - x : x, sy = vf ? 7 - y : y, b = tiles[base + sy * 4 + (sx >> 1)], idx = sx & 1 ? b >> 4 : b & 15;
      if (!idx) continue;
      const c = pal[bank * 16 + idx], d = ((my * 8 + y) * W + mx * 8 + x) * 4;
      rgba[d] = c[0]; rgba[d + 1] = c[1]; rgba[d + 2] = c[2]; rgba[d + 3] = 255;
    }
  }
  return { width: W, height: H, rgba };
}

export function createPcRom({ sg, uv }) {
  const romOf = (kind) => { const r = kind === 'uv' ? (typeof uv === 'function' ? uv() : uv) : (typeof sg === 'function' ? sg() : sg); return r || null; };
  const walls = new Map(), texts = new Map();
  return {
    count: (kind) => (PC_ROM[kind] ? PC_ROM[kind].n : 0),
    defaultWall: (kind, b) => (PC_ROM[kind] ? PC_ROM[kind].defWall0 + (b % 4) : 0),
    wall(kind, k) {
      const key = kind + ':' + k;
      if (!walls.has(key)) { const rom = romOf(kind), cfg = PC_ROM[kind]; let w = null; try { w = rom && cfg && k >= 0 && k < cfg.n ? readWall(rom, cfg, k) : null; } catch (_e) { w = null; } walls.set(key, w); }
      return walls.get(key);
    },
    text(kind) {
      if (texts.has(kind)) return texts.get(kind);
      const rom = romOf(kind), cfg = PC_ROM[kind];
      let t = null;
      if (rom && cfg) {
        const menu = Object.fromEntries(Object.entries(MENU).map(([k, i]) => [k, word(rom, ptr(rom, cfg.menu + i * 4))]));
        const wallNames = Array.from({ length: cfg.n }, (_, k) => word(rom, ptr(rom, cfg.menu + (cfg.wallName0 + k) * 4)));
        const msg = Object.fromEntries(Object.entries(cfg.msg).map(([k, o]) => [k, romLine(rom, ptr(rom, o))]));
        t = { menu, wallNames, msg, box: word(rom, cfg.box) };
      }
      texts.set(kind, t);
      return t;
    },
  };
}
