// pokemonTactics/js/roulette.js -- SOULGOLD'S GOLDENROD ROULETTE (RULES.md "Goldenrod's roulette"): special 0xAD is the Emerald roulette (its code
// 0x227000..0x22C0E0), played by the ROM's own tables and its own rules. Nothing ROM-derived is written here: offsets only.
//
//   SoulGold ('emer'): the table's script sets VAR 0x8004 (0 the left table, 1 the right; +0x80 a special rate: never, the news is off) and calls
//   special 0xAD. Its tables:
//     tables   0xF313F4  2 x 32 bytes: +1 the long random distance, +2 the short one, +3 the wheel's speed, +4 its delay, +0x18 the ball's speed,
//                         +0x1A its base travel, +0x1C a float (the stuck ball's angle speed)
//     minBets  0xF3133C  4 bytes: the left and right tables' wagers, then the same at a special rate
//     slots    0xF314B0  12 x 8: each wheel slot's grid square (+2) and its flag (+4)
//     grid     0xF32918  21 x 20: each bet's kind (+1 low nibble: 3 a colour row, 4 a Pokemon column, 12 one square), its flag (+8), the squares it
//                         covers (+12)
//     words    0xF31360 the wager and "Do you want to play?", 0xF3139C not enough COINS, 0xF313BC "You've won {STR_VAR_1} COINS!", 0xF313DC
//              "Keep playing?", 0xF31448 "Jackpot!", 0xF31454 "It's a hit!", 0xF31460 "Nothing doing!", 0xF3151D the board cleared,
//              0xF31534 the COIN CASE full, 0xF31570 "No COINS left..."
//   How the ROM plays: the wheel turns all the time; pick a square, a column or a row with the pad and press A (a space already hit can't be
//   picked) and the wager leaves the case; the ball rolls in from one of four places, slows and drops into the wheel's slot under it; a slot
//   already hit bounces it to the next one, and if that is taken too Shroomish or Taillow carries it on to an empty one. A hit pays the wager
//   times the bet's multiplier (a square 12; a column 4, 6, 12 and a row 3, 4, 6, 12 as its other spaces are hit). Six balls a board, then it
//   is cleared. "Keep playing?" after each ball; NO (or too few coins) ends it, VAR 0x8004 = 1 when the case holds less than the wager.
//   The ball's roll is the ROM's own arithmetic (its 32-bit floats): where it lands follows from the wheel's turn when A is pressed.
//   Its pictures (rouletteArt): the wheel (BG2, 8bpp tiles 0x66F660 and its 32x32 map 0xF32AA8, turned as the ROM's affine BG), the board
//     (BG1, tiles 0x6709B4 and the 16x13 map 0xF32C44, its highlight pieces after the 208th entry), their 14 palettes 0xF32D04; the sprite
//     sheets (0xF31700 the ball, 0xF31730 the wheel's centre, 0xF31750 CREDIT, 0xF31758 its digits, 0xF31760 the multipliers, 0xF31768 the
//     ball counter, 0xF31770 the cursor, 0xF317F8 the board's headers, 0xF31800 its icons, 0xF31910 the wheel's icons), their palettes
//     0xF31698 (12 x { pointer, tag }), the wheel icons' frames 0xF31D54
//   Shroomish and Taillow (they clear a stuck ball): their sprite templates 0xF3159C Shroomish, 0xF315B4 the ball's shadow, 0xF315CC Shroomish's
//     shadow, 0xF315E4 Taillow, 0xF315FC Taillow's shadow (their animations and Taillow's shadow's shrinking through them), their picture
//     (the sheet 0xF31708) and the shadows' (0xF31710), their palettes (the tags 6, 7 and 1 in the table above), Shroomish's shadow's blend
//     0xF31434 (10 x BLDALPHA), each table's angles and delays (the tables +8..+20), the two Pokemon by number (the code's own literals at
//     0x22B1DA: the party check); the ball's template 0xF31718 (its nine animations)
//   The wheel's flashes (RouletteFlash): its 13 colour settings 0xF31630 (each slot's colour, then the rim on a win) and the board icons' 3
//     0xF31498; each board choice's flash flags (the grid entries +16); the sine table 0x13F9F24 (Sin2 / Cos2); the fanfares 0xF3C594
// Pure ES module: no DOM, no clock, no storage. The random numbers come in (rnd: 0..65535, the GBA's Random()).

import { decompressAny, smolTilemapProbe } from '../../pokemonarena/js/gfxcodec.js';
import { readAnim, animNew, animStep, startAnim } from './slots_emer_show.js';

export const ROULETTE_ROM = Object.freeze({
  emer: Object.freeze({ special: 0xad, tables: 0xf313f4, minBets: 0xf3133c, slots: 0xf314b0, grid: 0xf32918,
    words: Object.freeze({ wager: 0xf31360, short: 0xf3139c, won: 0xf313bc, keep: 0xf313dc, jackpot: 0xf31448, hit: 0xf31454, miss: 0xf31460,
      cleared: 0xf3151d, full: 0xf31534, broke: 0xf31570 }),
    art: Object.freeze({ wheelGfx: 0x66f660, wheelMap: 0xf32aa8, gridGfx: 0x6709b4, gridMap: 0xf32c44, bgPal: 0xf32d04, bgPals: 14,
      sheets: Object.freeze({ ball: 0xf31700, center: 0xf31730, credit: 0xf31750, digits: 0xf31758, mult: 0xf31760, counter: 0xf31768, cursor: 0xf31770,
        heads: 0xf317f8, icons: 0xf31800, wheel: 0xf31910 }), pals: 0xf31698, wheelFrames: 0xf31d54,
      backdrop: Object.freeze([0x2898, 0x1a6a]) }),   // the backdrop: the code's 0x1A6A, plus 0x0E2E at the 1-coin table (0x22B18C)
    helpers: Object.freeze({ shroomish: 0xf3159c, ballShadow: 0xf315b4, monShadow: 0xf315cc, taillow: 0xf315e4, taillowShadow: 0xf315fc,
      sheet: 0xf31708, shadowSheet: 0xf31710, alphas: 0xf31434, species: 0x22b1da }),
    ball: 0xf31718, flashColors: 0xf31630, flashIcons: 0xf31498, sine: 0x13f9f24, fanfares: 0xf3c594 }),
});
export const SLOTS = 12, POKES = 4, COLORS = 3, BALLS = 6, DEG = 30, MID = 14, MAX_COINS = 9999;
export const SEL = Object.freeze({ NONE: 0, ROW_ORANGE: 5, ROW_GREEN: 10, ROW_PURPLE: 15, LAST: 19 });
const MULT = Object.freeze([0, 3, 4, 6, 12]);                        // GetMultiplier's own table (a local array in the ROM's code)
const START_ANGLES = Object.freeze([0, 180, 90, 270]);                // Task_InitBallRoll's start angles (a local array)
// the helpers' local arrays (in the ROM's code): where Shroomish's shadows and Taillow start, the screen's shake, Taillow's glide
const SHROOM_AT = Object.freeze([[116, 44], [116, 112]]), TAILLOW_AT = Object.freeze([[256, 84], [-16, 84]]);
const SHAKE = Object.freeze([[-1, 0, 1, 0], [-2, 0, 2, 0], [-3, 0, 3, 0]]), TAILLOW_DX = Object.freeze([-1, 1]);
const TAILLOW_GLIDE = Object.freeze([[2, 0], [2, 0], [2, -1], [2, -1], [2, -1], [2, -1], [2, -2], [2, -2]]);
const NO_DELAY = 0xffff, KEY_A = 1, KEY_B = 2, F_OUTER = 1 << 12, F_ICONS = 7 << 13, FLASH_ICON = 13;
const FANFARE_JACKPOT = 9, FANFARE_WIN = 10;                          // sFanfares' entries (PlayFanfare finds them by song)
const f = Math.fround;
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const s16 = (b, o) => { const v = u16(b, o); return v & 0x8000 ? v - 0x10000 : v; };
const ptr = (b, o) => { const p = u32(b, o) - 0x08000000; return p >= 0 && p < b.length ? p : -1; };
const s5 = (v) => ((v & 31) << 27) >> 27;
/** a sprite template's animation table (n animations) */
function tmplAnims(rom, t, n) { const at = ptr(rom, t + 8); const L = []; for (let k = 0; k < n && at >= 0; k++) { const a = ptr(rom, at + 4 * k); if (a < 0) return null; L.push(readAnim(rom, a)); } return L.length === n ? L : null; }
/** RouletteFlashSettings (8 bytes): its colour (bit 15: brighten its own colours instead), the palette slot, how many colours, the delay, the
 *  fade's steps, the direction */
const readFlash = (rom, o) => ({ color: u16(rom, o), off: u16(rom, o + 2), n: rom[o + 4], delay: rom[o + 5], cycles: s5(rom[o + 7]), dir: rom[o + 7] & 0x80 ? -1 : 0 });

/** The tables of one ROM, or null when its bytes are not what was read. */
export function readRoulette(rom, T) {
  if (!rom || !T || T.grid + 21 * 20 > rom.length) return null;
  const tables = [0, 1].map((i) => {
    const o = T.tables + 32 * i, dv = new DataView(rom.buffer, rom.byteOffset + o + 28, 4);
    return { randHigh: rom[o + 1], randLow: rom[o + 2], wheelSpeed: rom[o + 3], wheelDelay: rom[o + 4], ballSpeed: u16(rom, o + 24),
      baseTravel: u16(rom, o + 26), stuckSpeed: f(dv.getFloat32(0, true)),
      shroomish: { start: u16(rom, o + 8), drop: u16(rom, o + 10), slow: u16(rom, o + 12) }, taillow: { delay: u16(rom, o + 16), right: u16(rom, o + 18), left: u16(rom, o + 20) } };
  });
  if (tables.some((t) => !t.randLow || !t.randHigh || !t.wheelSpeed || t.baseTravel < 90 || !(t.stuckSpeed < 0) || !t.shroomish.slow
    || t.shroomish.start >= 180 || t.taillow.right >= 90 || t.taillow.left >= 90)) return null;
  const minBets = Array.from(rom.subarray(T.minBets, T.minBets + 4));
  const slots = []; for (let i = 0; i < SLOTS; i++) { const o = T.slots + 8 * i; slots.push({ square: rom[o + 2], flag: u32(rom, o + 4) }); }
  if (slots.some((s) => s.square < 6 || s.square > SEL.LAST || s.flag !== (1 << s.square) >>> 0)) return null;
  const grid = []; for (let i = 0; i <= SEL.LAST; i++) { const o = T.grid + 20 * i; grid.push({ sid: rom[o], base: rom[o + 1] & 15, x: rom[o + 3], y: rom[o + 4], tmo: rom[o + 6], flag: u32(rom, o + 8), covers: u32(rom, o + 12), flash: u16(rom, o + 16) }); }
  if (grid[1].base !== POKES || grid[SEL.ROW_ORANGE].base !== COLORS || grid[6].base !== SLOTS) return null;
  if (slots.some((s, k) => grid[s.square].sid !== k)) return null;       // a slot's board icon, ball and wheel icon share its number
  const more = T.helpers ? readMore(rom, T) : null;
  return { tables, minBets, slots, grid, ...(more || {}) };
}
/** the helpers, the flashes, the palettes the flashes brighten, the sine table, the fanfares' lengths (null pieces: that part plays without) */
function readMore(rom, T) {
  const H = T.helpers, out = {};
  try {
    const anims = { ball: tmplAnims(rom, T.ball, 9), shroomish: tmplAnims(rom, H.shroomish, 1), taillow: tmplAnims(rom, H.taillow, 6),
      ballShadow: tmplAnims(rom, H.ballShadow, 1), monShadow: tmplAnims(rom, H.monShadow, 1) };
    const aff = []; const ap = ptr(rom, H.taillowShadow + 16), a0 = ap >= 0 ? ptr(rom, ap) : -1;
    for (let i = 0; i < 16 && a0 >= 0; i++) { const o = a0 + 8 * i, x = s16(rom, o); if (x === 0x7fff) { aff.push({ end: true }); break; } aff.push({ x, y: s16(rom, o + 2), rot: rom[o + 4], dur: rom[o + 5] }); }
    const alphas = []; for (let i = 0; i < 10; i++) alphas.push(u16(rom, H.alphas + 2 * i));
    const sp = H.species;                                               // movs r3,#a; movs r5,#b; adds r3,#c; ...; lsls r5,r5,#1
    const species = rom[sp + 1] === 0x23 && rom[sp + 3] === 0x25 && rom[sp + 5] === 0x33 && u16(rom, sp + 8) === 0x006d ? { shroomish: rom[sp] + rom[sp + 4], taillow: rom[sp + 2] << 1 } : null;
    if (Object.values(anims).every(Boolean) && aff.length > 1 && alphas[9] === 0x10 && species) out.helpers = { anims, aff, alphas, species };
  } catch (_e) { /* no helpers' pictures: the ball still moves */ }
  try {
    const colors = []; for (let i = 0; i < 13; i++) colors.push(readFlash(rom, T.flashColors + 8 * i));
    const icons = []; for (let i = 0; i < 3; i++) icons.push(readFlash(rom, T.flashIcons + 8 * i));
    const bg = []; for (let i = 0; i < 16 * T.art.bgPals; i++) bg.push(u16(rom, T.art.bgPal + 2 * i));
    const obj = {}; for (let i = 0; i < 12; i++) { const o = T.art.pals + 8 * i, p = u32(rom, o) - 0x08000000, tag = u16(rom, o + 4); const c = []; for (let k = 0; k < 16; k++) c.push(u16(rom, p + 2 * k)); obj[i] = c; obj['tag' + tag] = i; }
    if (colors[12].n === 2 && icons.every((s) => s.n === 5)) out.flash = { colors, icons, bg, obj };
  } catch (_e) { /* no flashes */ }
  const sine = []; for (let i = 0; i < 180; i++) sine.push(s16(rom, T.sine + 2 * i));
  if (sine[90] === 4096 && sine[30] === 2048) out.sine = sine;
  const fan = (k) => { const v = u32(rom, T.fanfares + 8 * k + 4); return v > 0 && v < 1000 ? v : 0; };
  out.fanfares = { jackpot: fan(FANFARE_JACKPOT), win: fan(FANFARE_WIN) };
  return out;
}
/** Sin2 / Cos2 (the ROM's own table; Q4.12) */
export function sin2(tab, a) { a = ((a % 360) + 360) % 360; const v = tab.sine ? tab.sine[a % 180] : Math.trunc(Math.sin((a % 180) * Math.PI / 180) * 4096); return (Math.floor(a / 180) & 1) ? -v : v; }
export const cos2 = (tab, a) => sin2(tab, a + 90);

const rgb = (v) => [(v & 31) << 3, ((v >> 5) & 31) << 3, ((v >> 10) & 31) << 3];
/** The roulette's own pictures, or null: { wheel {tiles, map (u8 x 1024)}, grid {tiles, map (u16 x 384)}, bgPal (224 colours), sheets {name:
 *  {data, pal (16 colours)}}, wheelFrames (12 tile starts), backdrop [the left table's, the right table's] } */
export function rouletteArt(rom, T) {
  const A = T && T.art; if (!rom || !A) return null;
  const dec = (a) => { try { const d = decompressAny(rom, a); return d && d.data ? d.data : null; } catch (_e) { return null; } };
  const wheelTiles = dec(A.wheelGfx), gridTiles = dec(A.gridGfx);
  let wm = null, gm = null; try { wm = smolTilemapProbe(rom, A.wheelMap); gm = smolTilemapProbe(rom, A.gridMap); } catch (_e) { return null; }
  if (!wheelTiles || !gridTiles || !wm || !gm || wm.entries.length < 512 || gm.entries.length < 208 + 21 * 3) return null;
  const wheelMap = new Uint8Array(1024); for (let i = 0; i < 512; i++) { wheelMap[2 * i] = wm.entries[i] & 255; wheelMap[2 * i + 1] = wm.entries[i] >> 8; }
  const bgPal = []; for (let i = 0; i < 16 * A.bgPals; i++) bgPal.push(rgb(u16(rom, A.bgPal + 2 * i)));
  const palByTag = {}; for (let i = 0; i < 12; i++) { const o = A.pals + 8 * i, p = u32(rom, o) - 0x08000000; palByTag[u16(rom, o + 4)] = p; }
  const pal16 = (tag) => { const p = palByTag[tag]; const c = []; for (let i = 0; i < 16; i++) c.push(rgb(u16(rom, p + 2 * i))); return c; };
  const TAG_PAL = { ball: 2, center: 2, credit: 5, digits: 5, mult: 5, counter: 3, cursor: 5, heads: 8, icons: 8 };
  const sheets = {};
  for (const [k, a] of Object.entries(A.sheets)) {
    const p = u32(rom, a) - 0x08000000, size = u16(rom, a + 4), data = dec(p);
    if (!data || data.length < Math.min(size, 0x200)) return null;
    sheets[k] = { data, pal: k === 'wheel' ? null : pal16(TAG_PAL[k]) };
  }
  const wheelPals = [9, 10, 11, 12].map(pal16);                      // the wheel icons: WYNAUT, AZURILL, SKITTY, MAKUHITA's palettes
  const wheelFrames = []; for (let i = 0; i < SLOTS; i++) wheelFrames.push(u16(rom, A.wheelFrames + 4 * i));
  if (T.helpers) {                                                     // Shroomish's and Taillow's picture, the shadows', their palettes
    const sh = (a) => { const p = u32(rom, a) - 0x08000000; return dec(p); };
    const tilt = sh(T.helpers.sheet), shadow = sh(T.helpers.shadowSheet);
    if (tilt && shadow) { sheets.tilt = { data: tilt, pals: { shroomish: pal16(6), taillow: pal16(7) } }; sheets.shadow = { data: shadow, pal: pal16(1) }; }
  }
  let sine = null;
  if (T.sine) { sine = []; for (let i = 0; i < 180; i++) { const v = u16(rom, T.sine + 2 * i); sine.push(v & 0x8000 ? v - 0x10000 : v); } if (sine[90] !== 4096) sine = null; }
  return { wheel: { tiles: wheelTiles, map: wheelMap }, grid: { tiles: gridTiles, map: Array.from(gm.entries) }, bgPal, sheets, wheelPals, wheelFrames,
    backdrop: A.backdrop.map(rgb), sine };
}

/** where the board and the wheel are: the board's x (0 on screen; BG1's scroll and its sprites' offset) and the wheel's sprite offset
 *  (gSpriteCoordOffsetX: -60 beside the board, -2 in the middle while the ball rolls), the screen's shake (gSpriteCoordOffsetY) */
export function rouletteLayout(G) { return { gridX: G.gridX | 0, offX: G.offX | 0, offY: G.offY | 0, multX: G.multX | 0 }; }

/** A new game at table `table` (VAR 0x8004: bit 0 the table, 0x80 the special rate) with `coins`; `hour` the clock's hour (the roll's start),
 *  `party` { shroomish, taillow } the party's helpers (they shorten the roll and steer a stuck ball). It opens where the ROM's PlayRoulette
 *  does: over the field, the COINS box at the top left and the wager asked (or the case short of it). */
export function rouletteStart(tab, v8004, coins, hour = 12, party = {}) {
  const id = v8004 & 1, special = v8004 & 0x80 ? 1 : 0, T = tab.tables[id];
  const minBet = tab.minBets[id + special * 2];
  const c = Math.max(0, Math.min(MAX_COINS, coins | 0));
  const G = { table: id, minBet, coins: c, hour: hour | 0, flags: (party.shroomish ? 1 : 0) | (party.taillow ? 2 : 0),
    wheelAngle: 0, wheelSpeed: T.wheelSpeed, wheelDelay: T.wheelDelay, wheelTimer: 0, spin: false,
    task: 'entry', phase: 'ask', field: true, coinsBox: true, msg: null, yesno: false, cur: 0, yn: null, joy: [], w: null,
    t: 0, d1: 0, d7: 0, sel: SEL.NONE, bet: SEL.NONE, mult: 0, multId: 0, multX: 0, multFollow: true, head: -1, hl: SEL.NONE, rect: { st: 'wait', buf: 0, shown: 0 },
    hitFlags: 0, pokeHits: [0, 0, 0, 0], colorHits: [0, 0, 0], hitSquares: [0, 0, 0, 0, 0, 0], landed: [], ballNum: BALLS, totalBalls: 0,
    gridX: 0, offX: -60, offY: 0, iconShow: new Array(SLOTS).fill(true), gridBalls: new Array(BALLS).fill(false), wheelIcons: new Array(SLOTS).fill(true), cursor: 0,
    wb: [], ball: null, cur_: 0, ballState: 'none', ballRolling: false, ballStuck: false, ballUnstuck: false, hitSlot: 0, stuckHitSlot: 0, useTaillow: false,
    varA0: f(36), H: [], shadowTimer: 0, shadowAlpha: 0, bldalpha: 0x0a06, fan: -1,
    fl: flashNew(), fpal: {}, ff: null, hf: null, bld: { cnt: 0, y: 0 }, load: 0,
    won: false, winSquare: 0, payout: 0, consecutive: 0, best: 0, result: 0, done: false, v8004: null };
  for (let k = 0; k < BALLS; k++) G.wb.push({ inv: true, x2: 0, y2: 0, wa: 0, landed: false, anim: animNew() });
  if (c < minBet) { G.task = 'short'; G.phase = 'short'; G.msg = 'short'; }
  return G;
}

/* ---- the board (GetMultiplier, GetMultiplierAnimId, RecordHit, IsHitInBetSelection) ---- */
const rowIdx = (sel) => Math.floor(sel / 5) - 1, colIdx = (sel) => sel - 1;
export function multiplier(tab, G, sel) {
  const g = tab.grid[sel > SEL.LAST ? 0 : sel];
  if (g.base === COLORS) { const r = rowIdx(sel); return G.colorHits[r] >= POKES ? 0 : MULT[G.colorHits[r] + 1]; }
  if (g.base === POKES) { const c = colIdx(sel); return G.pokeHits[c] >= COLORS ? 0 : MULT[G.pokeHits[c] + 2]; }
  if (g.base === SLOTS) return G.hitFlags & g.flag ? 0 : MULT[MULT.length - 1];
  return 0;
}
/** the multiplier sprite's picture for a choice (0 none, 1 x3, 2 x4, 3 x6, 4 x12) */
export function multiplierAnim(tab, G, sel) {
  if (sel > SEL.LAST) sel = 0;
  const g = tab.grid[sel];
  if (g.base === COLORS) { const r = rowIdx(sel); return G.colorHits[r] > 3 ? 0 : G.colorHits[r] + 1; }
  if (g.base === POKES) { const c = colIdx(sel); return G.pokeHits[c] > 2 ? 0 : G.pokeHits[c] + 2; }
  if (g.base === SLOTS) return G.hitFlags & g.flag ? 0 : 4;
  return 0;
}
function recordHit(tab, G, slot) {
  if (slot >= SLOTS) return 0;
  const s = tab.slots[slot], sq = s.square;
  G.hitSquares[G.ballNum - 1] = sq; G.winSquare = sq; G.hitFlags = (G.hitFlags | s.flag) >>> 0;
  for (let i = 0; i < POKES; i++) { if (s.flag & tab.grid[1 + i].covers) G.pokeHits[i]++; if (G.pokeHits[i] >= COLORS) G.hitFlags = (G.hitFlags | tab.grid[1 + i].covers) >>> 0; }
  for (let j = 0; j < COLORS; j++) { const row = SEL.ROW_ORANGE + 5 * j; if (s.flag & tab.grid[row].covers) G.colorHits[j]++; if (G.colorHits[j] >= POKES) G.hitFlags = (G.hitFlags | tab.grid[row].covers) >>> 0; }
  return sq;
}
export function isHit(square, bet) {
  if (square < 1 || square > SEL.LAST) return false;
  if (bet >= 1 && bet <= POKES) return square === bet + 5 || square === bet + 10 || square === bet + 15;
  if (bet === SEL.ROW_ORANGE || bet === SEL.ROW_GREEN || bet === SEL.ROW_PURPLE) return square >= bet + 1 && square <= bet + 4;
  return square === bet;
}
/** CanMoveSelectionInDir: the pad over the grid (0 up, 1 down, 2 left, 3 right), wrapping in its row or column */
export function moveSel(sel, dir) {
  let lo, hi;
  if (dir < 2) { lo = sel % 5; hi = lo + SEL.ROW_PURPLE; if (lo === 0) lo = 5; }
  else { lo = Math.floor(sel / 5) * 5; hi = lo + 4; if (lo === 0) lo = 1; }
  let s = sel + [-5, 5, -1, 1][dir];
  if (s < lo) s = hi;
  if (s > hi) s = lo;
  return s;
}
/** Task_SelectFirstEmptySquare: the first square not yet hit (orange, or green once orange is full) */
function firstEmpty(tab, G) {
  let i;
  if (G.hitFlags & tab.grid[SEL.ROW_ORANGE].flag) { for (i = SEL.ROW_GREEN + 1; i < SEL.ROW_GREEN + 4; i++) if (!(G.hitFlags & tab.grid[i].flag)) break; }
  else { for (i = SEL.ROW_ORANGE + 1; i <= SEL.ROW_ORANGE + 4; i++) if (!(G.hitFlags & tab.grid[i].flag)) break; }
  return i;
}
/** ShowHideGridIcons(FALSE, keep): a hit slot's board icon hidden, but `keep`'s; ShowHideGridBalls(FALSE, hide): each hit square's ball, but `hide` */
function gridIcons(tab, G, all, keep) { for (let i = 0; i < SLOTS; i++) G.iconShow[i] = all ? false : !(G.hitFlags & tab.slots[i].flag) || tab.slots[i].square === keep; }
function gridBalls(G, all, hide) { for (let i = 0; i < BALLS; i++) G.gridBalls[i] = all ? false : !!G.hitSquares[i] && i !== hide; }
function resetHits(G) { G.hitFlags = 0; G.hitSquares = [0, 0, 0, 0, 0, 0]; G.pokeHits = [0, 0, 0, 0]; G.colorHits = [0, 0, 0]; gridBalls(G, true, -1); }
function hideWheelBalls(G) { for (const b of G.wb) { b.inv = true; b.landed = false; b.x2 = 0; b.y2 = 0; b.wa = 0; startAnim(b.anim, 0); } G.landed = []; }
function resetBallData(G) { G.ballRolling = false; G.ballStuck = false; G.ballUnstuck = false; G.useTaillow = false; G.d1 = 0; }

/* ---- the wheel's flashes (palette_util.c's RouletteFlash; FlashSelectionOnWheel; DrawGridBackground's resets). The faded colours (15-bit, by
 *  palette offset: the BG's 0..223, the sprites' 256 + 16 x palette + index) stay as the last step left them, as the ROM's buffer does ---- */
function flashNew() { return { enabled: 0, flags: 0, p: Array.from({ length: 16 }, () => ({ avail: false })) }; }
function unfaded(tab, G, off) {
  const F = tab.flash; if (!F) return 0;
  if (off >= 256) { const p = F.obj[(off - 256) >> 4]; return p ? p[(off - 256) & 15] : 0; }
  return F.bg[off] | 0;
}
const faded = (tab, G, off) => (off in G.fpal ? G.fpal[off] : unfaded(tab, G, off));
function flashAdd(G, id, s) { const P = G.fl.p[id]; if (id >= 16 || P.avail) return; G.fl.p[id] = { avail: true, s: { ...s }, state: 0, cyc: 0, delay: 0, delta: s.dir < 0 ? -1 : 1 }; }
function flashEnable(G, flags) { const F = G.fl; F.enabled = (F.enabled + 1) & 255; for (let i = 0; i < 16; i++) if ((flags >> i) & 1 && F.p[i].avail) { F.flags |= 1 << i; F.p[i].state = 1; } }
function flashStop(tab, G, flags) {
  const F = G.fl;
  for (let i = 0; i < 16; i++) {
    const P = F.p[i];
    if (!((F.flags >> i) & 1) || !P.avail || !((flags >> i) & 1)) continue;
    for (let k = 0; k < P.s.n; k++) delete G.fpal[P.s.off + k];
    P.state = 0; P.cyc = 0; P.delay = 0; P.delta = P.s.dir < 0 ? -1 : 1;
  }
  if (flags === 0xffff) { F.enabled = 0; F.flags = 0; } else F.flags &= ~flags;
}
function flashRun(tab, G) {
  const F = G.fl; if (!F.enabled) return;
  for (let i = 0; i < 16; i++) {
    if (!((F.flags >> i) & 1)) continue;
    const P = F.p[i];
    P.delay = (P.delay - 1) & 255;
    if (P.delay !== 255) continue;
    if (P.s.color & 0x8000) {                                          // RouletteFlash_FadePalette: brighten its own colours, then back
      for (let k = 0; k < P.s.n; k++) {
        const o = P.s.off + k, v = faded(tab, G, o), u = unfaded(tab, G, o);
        const c = [v & 31, (v >> 5) & 31, (v >> 10) & 31], b = [u & 31, (u >> 5) & 31, (u >> 10) & 31];
        for (let j = 0; j < 3; j++) {
          const n = c[j] + P.delta;
          if (P.state === 1) { if (n >= 0 && n < 32) c[j] = n; }
          else if (P.state === 2) { if (P.delta < 0 ? n >= b[j] : n <= b[j]) c[j] = n; }
        }
        G.fpal[o] = c[0] | (c[1] << 5) | (c[2] << 10);
      }
      if (P.cyc++ === P.s.cycles) { P.cyc = 0; P.delta = -P.delta; P.state = P.state === 1 ? 2 : 1; }
    } else {                                                           // RouletteFlash_FlashPalette: its colour, then the palette's own
      for (let k = 0; k < P.s.n; k++) { if (P.state === 1) G.fpal[P.s.off + k] = P.s.color; else if (P.state === 2) delete G.fpal[P.s.off + k]; }
      if (P.state === 1) P.state = 2; else if (P.state === 2) P.state = 1;
    }
    P.delay = P.s.delay;
  }
}
/** DrawGridBackground: the board's highlight on the choice; the flashes reset and the wheel's 13 colour flashes added */
function drawGridBackground(tab, G, sel) {
  G.hl = sel; G.fl = flashNew();
  if (tab.flash) for (let i = 0; i < 13; i++) flashAdd(G, i, tab.flash.colors[i]);
}
/** FlashSelectionOnWheel: a row's colours on the wheel; a square's or a column's Pokemon icons (and the colour of a column's last square) */
function flashSelection(tab, G, sel) {
  const Fl = tab.flash; if (!Fl) return;
  if (sel === SEL.ROW_ORANGE || sel === SEL.ROW_GREEN || sel === SEL.ROW_PURPLE) {
    let flags = 0;
    for (let i = sel + 1; i < sel + 5; i++) if (!(G.hitFlags & tab.grid[i].flag)) flags |= tab.grid[i].flash;
    flashEnable(G, flags & ~(1 << FLASH_ICON));
    return;
  }
  const icon = Fl.icons.map((s) => ({ ...s }));
  let n = sel >= 1 && sel <= POKES ? COLORS : 1, flags = 0;
  const pal = (Fl.obj['tag' + (9 + (sel % 5) - 1)] | 0) * 16;          // the column's Pokemon's palette (WYNAUT's tag 9 ... MAKUHITA's 12)
  if (n === 1) {
    if (G.hitFlags & tab.grid[sel].flag) return;
    const r = rowIdx(sel); icon[r].off += pal; flashAdd(G, FLASH_ICON, icon[r]);
  } else {
    for (let i = 0; i < COLORS; i++) {
      const sq = i * 5 + sel + 5;
      if (G.hitFlags & tab.grid[sq].flag) continue;
      const r = rowIdx(sq); icon[r].off += pal; flashAdd(G, i + FLASH_ICON, icon[r]);
      if (n === 3) flags = tab.grid[sq].flash;
      n--;
    }
    if (n !== 2) flags = 0;
  }
  flashEnable(G, flags | tab.grid[sel].flash);
}

/* ---- the screen's fades: the field's to black (BeginNormalPaletteFade: 2 levels a frame pair, the BG palettes then the sprites', 4 more
 *  frames to finish) and the roulette's own (BeginHardwarePaletteFade: BLDY a level a frame, the blend registers set at VBlank) ---- */
function ffStep(F) {
  if (!F || !F.active) return;
  if (F.fin) { if (F.cnt === 4) { F.active = false; F.fin = false; F.cnt = 0; } else F.cnt++; return; }
  F.y2[F.tog ? 'obj' : 'bg'] = F.y;
  F.tog ^= 1;
  if (!F.tog) { if (F.y === F.target) F.fin = true; else F.y = Math.min(F.target, F.y + 2); }
}
function hfBegin(G, y, target, reset) { G.hf = { y, target, dec: y >= target, active: true, fin: false, reset, cnt: 0xff, pend: false }; }
/** UpdatePaletteFade for the hardware fade: 1 while it runs (or waits for the VBlank), 0 when it is over */
function hfUpdate(G) {
  const F = G.hf; if (!F || !F.active) return 0;
  if (F.pend) return 2;
  if (!F.dec) { F.y++; if (F.y > F.target) { F.fin = true; F.y--; } }
  else { const y = F.y--; if (y - 1 < F.target) { F.fin = true; F.y++; } }
  if (F.fin && F.reset) { F.cnt = 0; F.y = 0; F.reset = false; }
  F.pend = !!F.cnt;
  return 1;
}
function hfVblank(G) {
  const F = G.hf; if (!F) return;
  F.pend = false;
  if (!F.active) return;
  G.bld = { cnt: F.cnt, y: F.y };
  if (F.fin) { F.fin = false; F.cnt = 0; F.y = 0; F.active = false; }
}

/* ---- the wheel and the ball (Task_SpinWheel, Task_InitBallRoll, the ball's sprite callbacks: 32-bit floats as the ROM's) ---- */
function spinWheel(G) {
  if (G.wheelTimer++ === G.wheelDelay) { G.wheelTimer = 0; if ((G.wheelAngle -= G.wheelSpeed) < 0) G.wheelAngle = 360 - G.wheelSpeed; }
}
/** GetRandomForBallTravelDistance */
function travelMod(T, G, n, rand) {
  const lo = T.randLow, hi = T.randHigh, morning = G.hour > 3 && G.hour < 10;
  if (G.flags === 1 || G.flags === 2) {
    if (morning) return n < BALLS * 2 || rand & 1 ? lo >> 1 : 1;
    return !(rand & 3) ? lo >> 1 : lo;
  }
  if (G.flags === 3) {
    if (G.hour > 3 && G.hour < 11) return n < BALLS || rand & 1 ? lo >> 1 : 1;
    return rand & 1 && n > BALLS ? lo >> 2 : lo >> 1;
  }
  if (morning) return !(rand & 3) ? 1 : lo >> 1;
  if (!(rand & 3)) return n > BALLS * 2 ? lo >> 1 : lo;
  if (rand & 0x8000) return n > BALLS * 2 ? lo : hi;
  return hi * 2;
}
function initBall(tab, G, rnd) {
  const T = tab.tables[G.table], rand = rnd() & 0xffff, randmod = rand % 100;
  G.cur_ = G.ballNum; G.ballState = 'rolling'; G.hitSlot = 0; G.stuckHitSlot = 0;
  const m = travelMod(T, G, G.totalBalls, rand) & 0xff;
  let d = (rand % m) - (m >> 1); d = (d << 24) >> 24;                     // s8
  let id = G.hour < 13 ? 0 : 1;
  id = randmod < 80 ? id * 2 : (1 - id) * 2;
  const travel = Math.trunc(f(f((T.baseTravel + d) & 0xffff) / f(5))) & 0xffff;
  const fast = ((travel * 3) << 16) >> 16;
  const B = { st: 'none', angle: f(START_ANGLES[(rand & 1) + id]), speed: f(T.ballSpeed), accel: 0, dist: f(68), fall: 0, fallAccel: f(0),
    fast, med: travel, slow: travel, sAngle: 0, sDist: 68, d2: 0, d7: 0, left: false, still: false };
  B.accel = f(f(f(B.speed * f(0.5)) - B.speed) / f(fast));
  B.fall = f(-f(f(8) / f(fast)));
  G.ball = B; G.varA0 = f(36);
}
/** UpdateBallPos: the ball's angle and distance, and where that puts its sprite */
function ballPos(tab, G, B) {
  B.speed = f(B.speed + B.accel); B.angle = f(B.angle + B.speed);
  if (B.angle >= 360) B.angle = f(B.angle - f(360)); else if (B.angle < 0) B.angle = f(B.angle + f(360));
  B.sAngle = Math.trunc(B.angle);
  B.fall = f(B.fall + B.fallAccel); B.dist = f(B.dist + B.fall); B.sDist = (Math.trunc(B.dist) << 16) >> 16;
  const s = sin2(tab, B.sAngle), c = cos2(tab, B.sAngle), w = G.wb[G.cur_];
  w.x2 = (s * B.sDist) >> 12; w.y2 = (-c * B.sDist) >> 12;
}
/** UpdateBallRelativeWheelAngle: the ball's angle on the wheel */
export function relAngle(G, a) { if (G.wheelAngle > a) { let r = 360 - G.wheelAngle + a; if (r >= 360) r -= 360; return r; } return a - G.wheelAngle; }
const slotUnder = (G, B) => Math.trunc(f(relAngle(G, B.sAngle)) / f(DEG));
function toMidpoint(G, B) { const a = relAngle(G, B.sAngle) % DEG; return a === MID ? 0 : a >= MID ? DEG - 1 + MID - a : MID - a; }
/** LandBall: the ball's stop animation, the slot under it, 30 px out, turning with the wheel from now on */
function landBall(tab, G, B, ev) {
  const w = G.wb[G.cur_];
  G.ballState = 'landed'; G.ballRolling = false;
  startAnim(w.anim, w.anim.idx + 3);
  G.hitSlot = slotUnder(G, B);
  B.sDist = 30;
  const ra = relAngle(G, B.sAngle);
  w.wa = Math.trunc(ra / DEG) * DEG + 15; w.landed = true; B.st = 'landed';
  G.landed.push(w.wa);
  ev.push({ type: 'rouletteLand', slot: G.hitSlot, sound: 'SE-BRIDGE-WALK' });
}
/** SpriteCB_BallLandInSlot: a ball at rest turns with the wheel (the screen's shake added on top of its own offset, as the ROM's is) */
function landedPos(tab, G, w) {
  let a = G.wheelAngle + w.wa; if (a >= 360) a -= 360;
  w.x2 = (sin2(tab, a) * 30) >> 12; w.y2 = ((-cos2(tab, a) * 30) >> 12) + G.offY;
}
/** the rolling ball's sprite callback for one frame */
function ballCb(tab, G, rnd, ev) {
  const B = G.ball, T = tab.tables[G.table], w = G.wb[G.cur_];
  switch (B.st) {
    case 'start': B.d2 = 0; ballPos(tab, G, B); w.inv = false; B.st = 'fast'; return;
    case 'fast':
      ballPos(tab, G, B); if (B.dist > 60) return;
      ev.push({ type: 'rouletteDrop', sound: 'SE-ROULETTE-BALL2' });
      B.fall = f(-f(f(20) / f(B.med))); B.accel = f(f(f(1) - B.speed) / f(B.med)); startAnim(w.anim, 1); B.st = 'med'; return;
    case 'med':
      ballPos(tab, G, B); if (B.dist > 40) return;
      B.fall = f(-f(f(4) / f(B.slow))); B.accel = f(-f(B.speed / f(B.slow))); startAnim(w.anim, 2); B.st = 'slow'; return;
    case 'slow':
      ballPos(tab, G, B); if (B.speed > 0.5) return;
      G.hitSlot = slotUnder(G, B);
      if (toMidpoint(G, B) === 0) { B.accel = f(0); B.speed = f(B.speed - f(f(T.wheelSpeed) / f(T.wheelDelay + 1))); B.st = 'land'; }
      else if (B.accel !== 0 && B.speed < 0) { B.accel = f(0); B.speed = f(0); B.fall = f(B.fall / 1.2); }
      return;
    case 'land': {                                                     // SpriteCB_RollBall_TryLand
      ballPos(tab, G, B); B.d2 = 0; G.hitSlot = slotUnder(G, B);
      if (!(tab.slots[G.hitSlot].flag & G.hitFlags)) { landBall(tab, G, B, ev); return; }
      ev.push({ type: 'rouletteBounce', sound: 'SE-BALL-BOUNCE-1' });
      const right = rnd() & 1;                                         // the space is taken: it bounces toward a neighbour
      let to;
      if (right) { B.speed = f(0); to = G.stuckHitSlot = (G.hitSlot + 1) % SLOTS; }
      else { B.speed = f(T.stuckSpeed * f(2)); to = (G.hitSlot + SLOTS - 1) % SLOTS; G.stuckHitSlot = G.hitSlot; }
      if (tab.slots[to].flag & G.hitFlags) { B.still = true; B.d2 = T.randLow; }
      else {
        B.still = false;
        if (G.table) B.d2 = T.randHigh;
        else { B.d2 = T.randLow; B.speed = f(right ? 0.5 : -1.5); }
      }
      B.fall = f(0.085); B.st = 'adjacent';
      return;
    }
    case 'adjacent':                                                   // SpriteCB_RollBall_TryLandAdjacent
      ballPos(tab, G, B);
      if (B.d2-- === 16) B.fall = f(B.fall * f(-1));
      if (B.d2 !== 0) return;
      if (!B.still) { landBall(tab, G, B, ev); return; }                // it falls into the free neighbour
      w.anim.paused = true; ev.push({ type: 'rouletteBounce', sound: 'SE-BALL-BOUNCE-1' }); stuck(tab, G, rnd, ev); return;
    case 'unstick':                                                    // SpriteCB_UnstickBall: the helper comes
      ballPos(tab, G, B);
      if (!G.useTaillow) { makeShroomish(tab, G, B); B.st = 'shroomish'; } else { makeTaillow(tab, G, B); B.st = 'taillow'; }
      return;
    case 'shroomish': {                                                // SpriteCB_UnstickBall_Shroomish: at 0 (or 180) it is knocked up
      ballPos(tab, G, B);
      const S = T.shroomish;
      if (!((B.sAngle === 0 && !B.left) || (B.sAngle === 180 && B.left))) return;
      const off = f(B.d7), dist = f(f(off * f(T.randHigh)) + f(T.randLow - 1)), sp = f(off / f(S.slow)), speed = B.left ? f(-sp) : sp;
      G.varA0 = B.dist; B.fall = speed;
      B.fallAccel = f(-f(f(f(speed * f(2)) / dist) + f(f(2) / f(dist * dist))));
      B.speed = f(0);
      w.anim.paused = false; startAnim(w.anim, 0); B.st = 'flyUp'; B.d2 = 0;
      return;
    }
    case 'flyUp':                                                      // SpriteCB_UnstickBall_ShroomishBallFall
      ballPos(tab, G, B); B.d2++;
      w.inv = B.sDist < -132 || B.sDist > 80;
      if (B.d2 >= DEG && (B.left ? B.dist >= f(G.varA0 - f(2)) : B.dist <= f(G.varA0 - f(2)))) { landBall(tab, G, B, ev); B.fallAccel = f(0); B.fall = f(0); B.speed = f(-1); }
      return;
    case 'taillow':                                                    // SpriteCB_UnstickBall_Taillow: at 90 (or 270) Taillow has it
      ballPos(tab, G, B);
      if ((B.sAngle === 90 && !B.left) || (B.sAngle === 270 && B.left)) { B.st = 'carried'; B.d2 = 0; }
      return;
    case 'carried': {                                                  // SpriteCB_UnstickBall_TaillowPickUp
      const t = G.H.find((h) => h.kind === 'taillow'), ta = t ? t.anim : { idx: 0, delay: 1 };
      if (B.d2++ < 45) { w.y2--; if (B.d2 === 45 && ta.idx === 1) w.y2++; }
      else if (B.d2 < B.d7) { if (ta.delay === 0) { if (ta.idx === 1) w.y2++; else w.y2--; } }
      else { w.anim.paused = false; startAnim(w.anim, 1); B.d2 = 0; B.st = 'drop'; ev.push({ type: 'rouletteThrow', sound: 'SE-BALL-THROW' }); }
      return;
    }
    case 'drop':                                                       // SpriteCB_UnstickBall_TaillowDrop
      w.y2 = Math.trunc(f(f(B.d2 * f(0.05)) * B.d2)) - 45; B.d2++;
      if (B.d2 >= DEG && w.y2 >= 0) { landBall(tab, G, B, ev); G.ballUnstuck = true; }
      return;
    default: return;
  }
}
/** SetBallStuck: Shroomish or Taillow (by where the ball sits) moves it 2-6 slots on to an empty one, toward the bet when the party has it */
function stuck(tab, G, rnd, ev) {
  const B = G.ball, T = tab.tables[G.table], rand = rnd() & 0xffff;
  G.ballState = 'stuck'; G.ballStuck = true; G.ballUnstuck = false; G.hitSlot = 0xff;
  B.angle = f(B.sAngle); B.fall = f(0); B.speed = T.stuckSpeed;
  let angle = (G.table * DEG + 33) + (1 - (G.useTaillow ? 1 : 0)) * 15;
  for (let i = 0; i < 4; i++) {
    if (angle < B.sAngle && B.sAngle <= angle + 90) { B.left = i >= 2; G.useTaillow = !!(i % 2); break; }
    if (i === 3) { B.left = true; G.useTaillow = true; break; }
    angle += 90;
  }
  const sp = tab.helpers ? tab.helpers.species : null;
  if (sp) ev.push({ type: 'rouletteCry', cry: G.useTaillow ? sp.taillow : sp.shroomish, pan: G.useTaillow ? (B.left ? -63 : 63) : -63 });
  const max = G.useTaillow && G.table === 1 ? 5 + 6 : 5 + 2;
  const cand = []; let betI = 0, slot = (G.stuckHitSlot + 2) % SLOTS;
  for (let i = 2; i < max; i++) {
    if (!(G.hitFlags & tab.slots[slot].flag)) {
      cand.push(i);
      if (betI === 0 && tab.slots[slot].flag & tab.grid[G.bet].covers) betI = i;
    }
    slot = (slot + 1) % SLOTS;
  }
  if (((G.useTaillow ? 1 : 0) + 1) & G.flags) B.d7 = betI && rand % 256 < 192 ? betI : cand[rand % cand.length];
  else B.d7 = cand[rand % cand.length];
  B.st = 'unstick';
}

/* ---- Shroomish and Taillow (CreateShroomishSprite / CreateTaillowSprite and their sprites' callbacks) ---- */
function spr(kind, x, y, o) { return { kind, x, y, x2: 0, y2: 0, inv: false, d1: 0, d2: 0, d3: 0, d7: 0, cb: 'dummy', anim: animNew(), aff: null, off: false, blend: false, ...o }; }
function makeShroomish(tab, G, B) {
  const T = tab.tables[G.table], t = B.d7 - 2, d3 = (B.d7 * T.randHigh + T.randLow + 0xffff) & 0xffff, at = SHROOM_AT[B.left ? 1 : 0];
  const base = { inv: true, d2: t, d3: (d3 << 16) >> 16 };
  const mon = spr('shroomish', 36, -12, base), bs = spr('bshadow', at[0], at[1], { ...base, off: true }), ms = spr('mshadow', 36, 140, { ...base, cb: 'shroomish', blend: true });
  for (const s of [mon, bs, ms]) { s.anim.paused = true; }
  G.H = [mon, bs, ms];
}
function makeTaillow(tab, G, B) {
  const T = tab.tables[G.table], t = B.d7 - 2, at = TAILLOW_AT[B.left ? 1 : 0];
  const mon = spr('taillow', at[0], at[1], { cb: 'taillow', d2: t }), sh = spr('tshadow', at[0], at[1], { cb: 'taillow', d2: t });
  startAnim(mon.anim, B.left ? 1 : 0);
  sh.anim.paused = true; sh.aff = { begin: true, paused: true, idx: 0, delay: 0, x: 256, y: 256, ended: false };
  B.d7 = ((t * T.randHigh + (T.taillow.delay + 45)) << 16) >> 16;
  mon.d3 = sh.d3 = B.d7 - 45;
  G.H = [mon, sh];
}
const H = (G, kind) => G.H.find((s) => s.kind === kind);
/** one helper sprite's callback */
function helperCb(tab, G, s, ev) {
  const T = tab.tables[G.table], B = G.ball, HL = tab.helpers;
  switch (s.cb) {
    case 'shroomish': {                                                // SpriteCB_Shroomish (Shroomish's shadow): it falls in at the angles
      const S = T.shroomish, want = (a) => (B.left ? a + 180 : a);
      if (s.d7 === 0) {
        if (B.sAngle !== want(S.start)) return;
        s.inv = false; s.d7++; ev.push({ type: 'rouletteFall', sound: 'SE-FALL' });
        G.shadowTimer = 1; G.shadowAlpha = HL.alphas[0];
      } else {
        G.shadowAlpha = HL.alphas[(G.shadowTimer - 1) >> 1];
        if (G.shadowTimer < 19) G.shadowTimer++;
        if (B.sAngle !== want(S.drop)) return;
        const mon = H(G, 'shroomish'); if (mon) { mon.cb = 'fall'; mon.inv = false; }
        s.cb = 'dummy'; s.d7 = 0;
      }
      return;
    }
    case 'fall': {                                                     // SpriteCB_ShroomishFall: it drops onto the wheel
      s.d1++;
      s.y2 = Math.trunc(f(f(s.d1 * f(0.039)) * s.d1));
      G.shadowAlpha = HL.alphas[(G.shadowTimer - 1) >> 1];
      if (G.shadowTimer < HL.alphas.length * 2 - 1) G.shadowTimer++;
      if (s.d1 > 60) {
        s.d1 = 0; s.cb = 'exit';
        const ms = H(G, 'mshadow'), bs = H(G, 'bshadow');
        if (ms) { ms.cb = 'exit'; ms.d1 = -2; }
        if (bs) { bs.inv = false; bs.cb = 'shake'; }
        ev.push({ type: 'rouletteStrength', sound: 'SE-M-STRENGTH' });
      }
      return;
    }
    case 'exit':                                                       // SpriteCB_ShroomishExit: after the shaking, it walks off left
      if (s.d1++ >= s.d3) {
        s.x -= 2;
        if (s.x < -16) { if (!G.ballUnstuck) G.ballUnstuck = true; s.dead = true; G.shadowTimer = 0; G.shadowAlpha = HL.alphas[0]; }
      }
      return;
    case 'shake':                                                      // SpriteCB_ShroomishShakeScreen: the screen shakes, the ball's shadow flickers
      if (s.d1++ < s.d3) {
        if (s.d1 & 1) { G.offY = SHAKE[s.d2 >> 1][s.d7]; s.d7 = (s.d7 + 1) % 4; }
        s.inv = !s.inv;
      } else { G.offY = 0; const mon = H(G, 'shroomish'); if (mon) mon.anim.paused = false; s.dead = true; }
      return;
    case 'taillow': {                                                  // SpriteCB_Taillow: it glides in at the angle
      const t = T.taillow;
      if (!B.left ? B.sAngle !== t.right + 90 : B.sAngle !== t.left + 270) return;
      const mon = H(G, 'taillow'), sh = H(G, 'tshadow'), n = B.left ? 46 : 52;
      if (sh) { sh.d1 = n; sh.cb = 'tshadowIn'; }
      if (mon) { mon.d1 = n; mon.cb = 'taillowIn'; }
      ev.push({ type: 'rouletteFall', sound: 'SE-FALL' });
      return;
    }
    case 'tshadowIn':                                                  // SpriteCB_TaillowShadow_FlyIn
      if (s.d1-- >= 0) { s.x += TAILLOW_DX[B.left ? 1 : 0] * 2; s.inv = !s.inv; } else s.cb = 'tshadowFlash';
      return;
    case 'tshadowFlash': s.inv = !s.inv; return;
    case 'taillowIn': {                                                // SpriteCB_Taillow_FlyIn
      const dx = TAILLOW_DX[B.left ? 1 : 0];
      if (s.d1-- > 7) { s.x += dx * 2; return; }
      if (s.d1 >= 0) { const m = TAILLOW_GLIDE[7 - s.d1]; s.x += dx * m[0]; s.y += m[1]; return; }
      ev.push({ type: 'rouletteFlap', sound: 'SE-TAILLOW-WING-FLAP', keep: true });
      if (HL) ev.push({ type: 'rouletteCry', cry: HL.species.taillow, pan: B.left ? -63 : 63 });
      startAnim(s.anim, (B.left ? 1 : 0) + 2); s.d1 = 45; s.cb = 'pickUp';
      return;
    }
    case 'pickUp':                                                     // SpriteCB_Taillow_PickUpBall
      if (s.d1 >= 0) { s.d1--; s.y--; if (s.d1 === 0 && s.anim.idx === 1) s.y2++; return; }
      if (s.d3 >= 0) { s.d3--; if (s.anim.delay === 0) { if (s.anim.idx === 1) s.y2++; else s.y2--; } return; }
      ev.push({ type: 'rouletteFall', sound: 'SE-FALL' });
      startAnim(s.anim, (B.left ? 1 : 0) + 4); s.cb = 'away';
      { const sh = H(G, 'tshadow'); if (sh && sh.aff) sh.aff.paused = false; }
      return;
    case 'away':                                                       // SpriteCB_Taillow_FlyAway
      if (s.y > -16) { s.y--; return; }
      s.dead = true; { const sh = H(G, 'tshadow'); if (sh) sh.dead = true; }
      ev.push({ type: 'rouletteFlapEnd', stop: 'SE-TAILLOW-WING-FLAP' });
      return;
    default: return;
  }
}
/** Taillow's shadow's shrinking (BeginAffineAnim / ContinueAffineAnim, paused until it flies off) */
function affStep(A, L) {
  const frame = (c) => { if (c.dur) { A.x += c.x; A.y += c.y; A.delay = c.dur - 1; } else { A.x = c.x; A.y = c.y; A.delay = 0; } };
  if (A.begin) { A.begin = false; A.idx = 0; A.ended = false; frame(L[0]); return; }
  if (A.delay) { if (!A.paused) { A.delay--; const c = L[A.idx]; A.x += c.x; A.y += c.y; } return; }
  if (A.paused) return;
  A.idx++;
  const c = L[A.idx];
  if (!c || c.end) { A.idx--; A.ended = true; return; }
  frame(c);
}
const helperAnims = (tab, s) => { const A = tab.helpers.anims; return s.kind === 'shroomish' ? A.shroomish : s.kind === 'taillow' ? A.taillow : s.kind === 'bshadow' ? A.ballShadow : A.monShadow; };

/* ---- the game: the ROM's roulette tasks, one each frame, in their order (the game's task, the wheel's, a fanfare's), then the sprites, the
 *  flashes and the VBlank. A button counts on the frame after it is pressed, as JOY_NEW does. ---- */
/** A button. Nothing happens until the next frame reads it. */
export function roulettePress(G, tab, action) { if (G && !G.done) G.joy.push(action); return []; }
const keyOf = (a) => (a === 'a' ? KEY_A : a === 'b' ? KEY_B : 0);
function wait(G, next, delay, key) { G.w = { next, delay, key: delay === NO_DELAY && key === 0 ? 0xffff : key }; G.task = 'wait'; }
/** Menu_ProcessInputNoWrap: -> 0 / 1 chosen, 'b', or null */
function menuInput(G, joy, ev) {
  if (joy.includes('a')) { ev.push({ type: 'rouletteChoose', sound: 'SE-SELECT' }); return G.cur; }
  if (joy.includes('b')) return 'b';
  if (joy.includes('up')) { if (G.cur !== 0) { G.cur = 0; ev.push({ type: 'rouletteMove', sound: 'SE-SELECT' }); } return null; }
  if (joy.includes('down')) { if (G.cur !== 1) { G.cur = 1; ev.push({ type: 'rouletteMove', sound: 'SE-SELECT' }); } return null; }
  return null;
}
function task(tab, G, joy, rnd, ev) {
  const T = tab.tables[G.table];
  switch (G.task) {
    /* the field: PlayRoulette's question */
    case 'entry': G.msg = 'wager'; G.task = 'minYesNo'; return;             // Task_PrintRouletteEntryMsg
    case 'minYesNo': G.yesno = true; G.cur = 0; G.yn = 'min'; G.task = 'yesno'; return;   // Task_ShowMinBetYesNo
    case 'short':                                                       // Task_NotEnoughForMinBet
      if (joy.includes('a') || joy.includes('b')) { G.v8004 = 1; G.coinsBox = false; G.msg = null; end(G, ev); }
      return;
    case 'fadeToGame': if (!(G.ff && G.ff.active)) { G.task = 'load'; G.load = 0; } return;   // Task_FadeToRouletteGame
    case 'load':                                                        // CB2_LoadRoulette's nine steps: the screen black
      if (++G.load < 9) return;
      G.field = false; G.ff = null; G.phase = 'board'; G.spin = true;
      hfBegin(G, 16, 0, true); G.ballNum = BALLS; G.task = 'startPlaying';
      return;
    /* the roulette's own screen */
    case 'startPlaying':                                               // Task_StartPlaying: after the fade in, a key starts it
      if (hfUpdate(G) !== 0) return;
      G.bld = { cnt: 0, y: 0 };
      G.ballNum = 0; resetBallData(G); resetHits(G); hideWheelBalls(G); drawGridBackground(tab, G, SEL.NONE);
      wait(G, 'continuePlaying', NO_DELAY, KEY_A | KEY_B);
      return;
    case 'continuePlaying': G.msg = null; G.task = 'selectFirst'; return;
    case 'selectFirst':                                                 // Task_SelectFirstEmptySquare
      G.sel = firstEmpty(tab, G); resetBallData(G);
      drawGridBackground(tab, G, G.sel); G.multId = multiplierAnim(tab, G, G.sel); flashSelection(tab, G, G.sel);
      G.d1 = 0; G.task = 'startGrid'; G.phase = 'grid';
      return;
    case 'startGrid': G.rect.st = 'draw'; G.rect.buf = G.sel; G.wheelDelay = 2; G.wheelTimer = 0; G.task = 'grid'; return;
    case 'grid': {                                                      // Task_HandleBetGridInput
      let ok = true, moved = false;
      ['up', 'down', 'left', 'right'].forEach((d, i) => { if (!ok || !joy.includes(d)) return; moved = true; const was = G.sel; G.sel = moveSel(G.sel, i); if (G.sel === was) ok = false; });
      if (ok && moved) {
        drawGridBackground(tab, G, G.sel); G.multId = multiplierAnim(tab, G, G.sel); G.rect.buf = G.sel; G.d1 = 0;
        ev.push({ type: 'rouletteMove', sel: G.sel, sound: 'SE-SELECT' });
        flashStop(tab, G, 0xffff); for (let i = 0; i < 3; i++) G.fl.p[FLASH_ICON + i].avail = false;
        flashSelection(tab, G, G.sel);
        G.head = G.sel >= 1 && G.sel <= POKES && !(G.hitFlags & tab.grid[G.sel].flag) ? G.sel - 1 : -1;
      }
      if (G.d1 === 0) { G.rect.buf = G.sel; G.d1++; } else if (G.d1 === 30) { G.rect.buf = SEL.NONE; G.d1++; } else if (G.d1 === 59) G.d1 = 0; else G.d1++;
      if (joy.includes('a')) {
        if (G.hitFlags & tab.grid[G.sel].flag) ev.push({ type: 'rouletteBoo', sound: 'SE-BOO' });
        else { ev.push({ type: 'rouletteBet', sel: G.sel, sound: 'SE-SHOP' }); G.task = 'place'; }
      }
      return;
    }
    case 'place':                                                       // Task_PlaceBet
      G.bet = G.sel; G.mult = multiplier(tab, G, G.bet); G.multId = multiplierAnim(tab, G, G.bet);
      G.coins = Math.max(0, G.coins - G.minBet);
      ev.push({ type: 'roulettePlaced', sel: G.bet, mult: G.mult });
      G.task = 'startSpin';
      return;
    case 'startSpin':                                                   // Task_StartSpin
      G.rect.st = 'erase'; G.wheelDelay = G.minBet === 1 ? 1 : 0; G.wheelTimer = 0; G.d1 = 32; G.task = 'slideOff'; G.phase = 'out';
      return;
    case 'slideOff':                                                    // Task_SlideGridOffscreen
      if (G.d1-- > 0) { if (G.d1 > 2) G.offX += 2; if ((G.gridX += 4) === 104) G.multFollow = false; }
      else { gridIcons(tab, G, true); gridBalls(G, true, -1); G.task = 'initBall'; G.d1 = 0; }
      return;
    case 'initBall': initBall(tab, G, rnd); G.task = 'rollBall'; return;
    case 'rollBall':                                                    // Task_RollBall
      G.ballRolling = true; G.ball.st = 'start'; G.ballNum++; G.totalBalls++; G.phase = 'roll';
      ev.push({ type: 'rouletteRoll', sound: 'SE-ROULETTE-BALL' });
      G.task = 'record';
      return;
    case 'record':                                                      // Task_RecordBallHit
      if (G.ballState === 'rolling') return;
      if (G.ballStuck) { if (G.ballUnstuck) { G.ballUnstuck = false; G.ballStuck = false; } return; }
      if (G.d1 === 0) {
        const sq = recordHit(tab, G, G.hitSlot);
        G.won = isHit(sq, G.bet); G.phase = 'landed';
        if (G.won) flashEnable(G, F_OUTER);
        ev.push({ type: 'rouletteHitRecorded', slot: G.hitSlot, square: sq, won: G.won });
      }
      if (G.d1 <= 60) { if (joy.includes('a')) G.d1 = 60; G.d1++; }
      else { drawGridBackground(tab, G, G.bet); gridIcons(tab, G, false, G.winSquare); gridBalls(G, false, G.ballNum - 1); G.d1 = 32; G.task = 'slideOn'; G.phase = 'show'; }
      return;
    case 'slideOn':                                                     // Task_SlideGridOnscreen
      if (G.d1-- > 0) { if (G.d1 > 2) G.offX -= 2; if ((G.gridX -= 4) === 104) G.multFollow = true; }
      else { G.cursor = G.winSquare; G.d1 = G.won ? 121 : 61; G.task = 'flashBall'; }
      return;
    case 'flashBall':                                                   // Task_FlashBallOnWinningSquare
      if (G.d1-- > 1) {
        if (G.d1 % 16 === 8) { gridIcons(tab, G, false, -1); gridBalls(G, false, -1); }
        else if (G.d1 % 16 === 0) { gridIcons(tab, G, false, G.winSquare); gridBalls(G, false, G.ballNum - 1); }
      } else wait(G, 'printResult', 30, 0);
      return;
    case 'printResult':                                                 // Task_PrintSpinResult
      if (G.won) {
        G.result = G.mult === MULT[MULT.length - 1] ? 2 : 1; G.msg = G.result === 2 ? 'jackpot' : 'hit';
        const len = tab.fanfares ? tab.fanfares[G.result === 2 ? 'jackpot' : 'win'] : 0;
        G.fan = len > 0 ? len : -1;
        ev.push({ type: 'rouletteHit', jackpot: G.result === 2, fan: G.result === 2 ? 'MUS-SLOTS-JACKPOT' : 'MUS-SLOTS-WIN' });
      } else { G.result = 0; G.msg = 'miss'; ev.push({ type: 'rouletteMiss', sound: 'SE-FAILURE' }); }
      G.phase = 'result'; G.d1 = 0; G.task = 'tryWins';
      return;
    case 'tryWins':                                                     // Task_TryIncrementWins (a hit waits out its fanfare)
      if (G.won) { if (G.fan >= 0) return; G.consecutive++; G.best = Math.max(G.best, G.consecutive); wait(G, 'printPayout', NO_DELAY, KEY_A | KEY_B); }
      else { G.consecutive = 0; wait(G, 'endTurn', NO_DELAY, KEY_A | KEY_B); }
      return;
    case 'printPayout': G.msg = 'won'; G.payout = G.minBet * G.mult; G.d7 = 0; G.task = 'givePayout'; G.phase = 'pay'; return;
    case 'givePayout':                                                  // Task_GivePayout: a coin each 4 frames
      if (G.d7 === 0) {
        G.coins++; ev.push({ type: 'rouletteCoin', sound: 'SE-PIN' });
        if (G.coins >= MAX_COINS) G.payout = 0; else { G.payout--; G.d7++; }
      } else if (G.d7 === 3) { ev.push({ type: 'rouletteCoinEnd', stop: 'SE-PIN' }); G.d7 = 0; }
      else G.d7++;
      if (G.payout === 0) { G.phase = 'paid'; wait(G, 'endTurn', NO_DELAY, KEY_A | KEY_B); }
      return;
    case 'endTurn':                                                     // Task_EndTurn
      flashStop(tab, G, 0xffff); for (let i = 0; i < 3; i++) G.fl.p[FLASH_ICON + i].avail = false;
      G.wheelIcons[tab.grid[G.winSquare].sid] = false; G.task = 'endTurnMsg';
      return;
    case 'endTurnMsg':                                                  // Task_TryPrintEndTurnMsg
      G.sel = SEL.NONE; G.bet = SEL.NONE; drawGridBackground(tab, G, SEL.NONE); G.cursor = 0; G.head = -1;
      if (G.coins >= G.minBet) {
        if (G.ballNum === BALLS) { G.msg = 'cleared'; G.phase = 'cleared'; wait(G, 'clearBoard', NO_DELAY, KEY_A | KEY_B); }
        else if (G.coins === MAX_COINS) { G.msg = 'full'; G.phase = 'full'; wait(G, 'askKeep', NO_DELAY, KEY_A | KEY_B); }
        else G.task = 'askKeep';
      } else { G.msg = 'broke'; G.phase = 'broke'; wait(G, 'stopPlaying', 60, KEY_A | KEY_B); }
      return;
    case 'clearBoard':                                                  // Task_ClearBoard
      G.ballNum = 0; resetBallData(G); resetHits(G); hideWheelBalls(G); drawGridBackground(tab, G, SEL.NONE);
      G.wheelIcons.fill(true);
      if (G.coins === MAX_COINS) { G.msg = 'full'; G.phase = 'full'; wait(G, 'askKeep', NO_DELAY, KEY_A | KEY_B); } else G.task = 'askKeep';
      return;
    case 'askKeep': G.yesno = true; G.cur = 0; G.msg = 'keep'; G.phase = 'keep'; G.yn = 'keep'; G.task = 'yesno'; return;
    case 'yesno': {                                                     // Task_CallYesOrNoCallback
      const r = menuInput(G, joy, ev); if (r === null) return;
      G.yesno = false; ev.push({ type: 'rouletteChoose', sound: 'SE-SELECT' });
      if (r === 0) {
        if (G.yn === 'min') { G.msg = null; G.coinsBox = false; G.ff = { y: 0, target: 16, y2: { bg: 0, obj: 0 }, tog: 0, fin: false, cnt: 0, active: true }; ffStep(G.ff); G.ff.skip = true; G.task = 'fadeToGame'; G.phase = 'fadeout'; ev.push({ type: 'rouletteStart' }); }
        else { G.msg = null; G.task = 'selectFirst'; G.ball = null; }
      } else if (G.yn === 'min') { G.msg = null; G.coinsBox = false; end(G, ev); }   // Task_DeclineMinBet: VAR 0x8004 as the script left it
      else stopPlaying(G, tab, ev);
      return;
    }
    case 'stopPlaying': stopPlaying(G, tab, ev); return;
    case 'exit': if (hfUpdate(G) === 0) end(G, ev); return;             // Task_ExitRoulette
    case 'wait': {                                                      // Task_WaitForNextTask
      const W = G.w; let go = W.delay === 0;
      if (!go && W.key !== 0) go = joy.some((a) => keyOf(a) & W.key);
      if (go) { G.task = W.next; if (W.key > 0) ev.push({ type: 'rouletteNext', sound: 'SE-SELECT' }); }
      if (W.delay !== NO_DELAY) W.delay--;
      return;
    }
    default: void T; return;
  }
}
/** Task_StopPlaying / ExitRoulette: the wheel stops, the flashes end, VAR 0x8004 = 1 when the case is short of the wager, the screen fades out */
function stopPlaying(G, tab, ev) {
  G.spin = false; flashStop(tab, G, 0xffff); G.fl = flashNew();
  G.v8004 = G.coins < G.minBet ? 1 : 0;
  hfBegin(G, 0, 16, false); G.task = 'exit'; G.phase = 'exit';
  void ev;
}
function end(G, ev) { G.done = true; ev.push({ type: 'rouletteEnd' }); }

/** One frame. -> events (sounds by their ROM names: `sound`, `fan` a fanfare, `stop` a sound cut short, `cry` a Pokemon's cry, `pan`) */
export function rouletteTick(G, tab, rnd) {
  const ev = [];
  if (!G || G.done) return ev;
  const joy = G.joy; G.joy = [];
  G.t++;
  task(tab, G, joy, rnd, ev);                                           // the game's task (priority 0)
  if (G.done) return ev;
  if (G.spin) spinWheel(G);                                             // Task_SpinWheel (priority 1)
  if (G.fan >= 0) { if (G.fan) G.fan--; else G.fan = -1; }              // Task_Fanfare (priority 80)
  if (G.ff && G.ff.active) { if (G.ff.skip) G.ff.skip = false; else ffStep(G.ff); }   // the field's UpdatePaletteFade
  // the sprites, in their order: the six wheel balls (the rolling one's callback), the helpers; each animated after its callback
  const A = tab.helpers ? tab.helpers.anims : null;
  for (let k = 0; k < BALLS; k++) {
    const w = G.wb[k];
    if (k === G.cur_ && G.ball && !w.landed) ballCb(tab, G, rnd, ev);
    else if (w.landed) landedPos(tab, G, w);
    if (A) animStep(w.anim, A.ball);
  }
  for (const s of G.H) {
    if (s.dead) continue;
    helperCb(tab, G, s, ev);
    if (s.dead) continue;
    if (A) animStep(s.anim, helperAnims(tab, s));
    if (s.aff && A) affStep(s.aff, tab.helpers.aff);
  }
  G.H = G.H.filter((s) => !s.dead);
  if (G.multFollow) G.multX = G.gridX;                                  // SpriteCB_GridSquare: the multiplier follows the board
  flashRun(tab, G);
  // VBlank: the helpers' shadow's blend, the selection box on BG0, the fade's registers
  if (G.shadowTimer) G.bldalpha = G.shadowAlpha;
  const R = G.rect;
  if (R.st === 'draw') { R.shown = R.buf; R.st = 'update'; } else if (R.st === 'update') R.shown = R.buf; else if (R.st === 'erase') { R.shown = 0; R.st = 'wait'; }
  hfVblank(G);
  return ev;
}
