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
// Pure ES module: no DOM, no clock, no storage. The random numbers come in (rnd: 0..65535, the GBA's Random()).

import { decompressAny, smolTilemapProbe } from '../../pokemonarena/js/gfxcodec.js';

export const ROULETTE_ROM = Object.freeze({
  emer: Object.freeze({ special: 0xad, tables: 0xf313f4, minBets: 0xf3133c, slots: 0xf314b0, grid: 0xf32918,
    words: Object.freeze({ wager: 0xf31360, short: 0xf3139c, won: 0xf313bc, keep: 0xf313dc, jackpot: 0xf31448, hit: 0xf31454, miss: 0xf31460,
      cleared: 0xf3151d, full: 0xf31534, broke: 0xf31570 }),
    art: Object.freeze({ wheelGfx: 0x66f660, wheelMap: 0xf32aa8, gridGfx: 0x6709b4, gridMap: 0xf32c44, bgPal: 0xf32d04, bgPals: 14,
      sheets: Object.freeze({ ball: 0xf31700, center: 0xf31730, credit: 0xf31750, digits: 0xf31758, mult: 0xf31760, counter: 0xf31768, cursor: 0xf31770,
        heads: 0xf317f8, icons: 0xf31800, wheel: 0xf31910 }), pals: 0xf31698, wheelFrames: 0xf31d54,
      backdrop: Object.freeze([0x2898, 0x1a6a]) }) }),   // the backdrop: the code's 0x1A6A, plus 0x0E2E at the 1-coin table (0x22B18C)
});
export const SLOTS = 12, POKES = 4, COLORS = 3, BALLS = 6, DEG = 30, MID = 14, MAX_COINS = 9999;
export const SEL = Object.freeze({ NONE: 0, ROW_ORANGE: 5, ROW_GREEN: 10, ROW_PURPLE: 15, LAST: 19 });
const MULT = Object.freeze([0, 3, 4, 6, 12]);                        // GetMultiplier's own table (a local array in the ROM's code)
const START_ANGLES = Object.freeze([0, 180, 90, 270]);                // Task_InitBallRoll's start angles (a local array)
const f = Math.fround;
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/** The tables of one ROM, or null when its bytes are not what was read. */
export function readRoulette(rom, T) {
  if (!rom || !T || T.grid + 21 * 20 > rom.length) return null;
  const tables = [0, 1].map((i) => {
    const o = T.tables + 32 * i, dv = new DataView(rom.buffer, rom.byteOffset + o + 28, 4);
    return { randHigh: rom[o + 1], randLow: rom[o + 2], wheelSpeed: rom[o + 3], wheelDelay: rom[o + 4], ballSpeed: u16(rom, o + 24),
      baseTravel: u16(rom, o + 26), stuckSpeed: f(dv.getFloat32(0, true)) };
  });
  if (tables.some((t) => !t.randLow || !t.randHigh || !t.wheelSpeed || t.baseTravel < 90 || !(t.stuckSpeed < 0))) return null;
  const minBets = Array.from(rom.subarray(T.minBets, T.minBets + 4));
  const slots = []; for (let i = 0; i < SLOTS; i++) { const o = T.slots + 8 * i; slots.push({ square: rom[o + 2], flag: u32(rom, o + 4) }); }
  if (slots.some((s) => s.square < 6 || s.square > SEL.LAST || s.flag !== (1 << s.square) >>> 0)) return null;
  const grid = []; for (let i = 0; i <= SEL.LAST; i++) { const o = T.grid + 20 * i; grid.push({ base: rom[o + 1] & 15, x: rom[o + 3], y: rom[o + 4], tmo: rom[o + 6], flag: u32(rom, o + 8), covers: u32(rom, o + 12) }); }
  if (grid[1].base !== POKES || grid[SEL.ROW_ORANGE].base !== COLORS || grid[6].base !== SLOTS) return null;
  return { tables, minBets, slots, grid };
}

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
  return { wheel: { tiles: wheelTiles, map: wheelMap }, grid: { tiles: gridTiles, map: Array.from(gm.entries) }, bgPal, sheets, wheelPals, wheelFrames,
    backdrop: A.backdrop.map(rgb) };
}

/** the ROM's slides (Task_SlideGridOffscreen / Task_SlideGridOnscreen): the board's x (0 on screen) and the wheel's sprite offset (-60 beside
 *  the board, -2 in the middle while the ball rolls) */
export function rouletteLayout(G) {
  const t = G.t | 0;
  if (G.phase === 'out') return { gridX: 4 * Math.min(t, 32), offX: -60 + 2 * Math.min(t, 29) };
  if (G.phase === 'roll' || G.phase === 'landed') return { gridX: 128, offX: -2 };
  if (G.phase === 'show') return { gridX: 128 - 4 * Math.min(t, 32), offX: -2 - 2 * Math.min(t, 29) };
  return { gridX: 0, offX: -60 };
}

/** A new game at table `table` (VAR 0x8004: bit 0 the table, 0x80 the special rate) with `coins`; `hour` the clock's hour (the roll's start),
 *  `party` { shroomish, taillow } the party's helpers (they shorten the roll and steer a stuck ball). */
export function rouletteStart(tab, v8004, coins, hour = 12, party = {}) {
  const id = v8004 & 1, special = v8004 & 0x80 ? 1 : 0, T = tab.tables[id];
  const minBet = tab.minBets[id + special * 2];
  const c = Math.max(0, Math.min(MAX_COINS, coins | 0));
  const G = { table: id, minBet, coins: c, hour: hour | 0, flags: (party.shroomish ? 1 : 0) | (party.taillow ? 2 : 0),
    wheelAngle: 0, wheelSpeed: T.wheelSpeed, wheelDelay: T.wheelDelay, wheelTimer: 0,
    phase: c >= minBet ? 'ask' : 'short', cur: 0, t: 0, sel: SEL.NONE, bet: SEL.NONE, mult: 0, hitFlags: 0, pokeHits: [0, 0, 0, 0], colorHits: [0, 0, 0],
    hitSquares: [], landed: [], ballNum: 0, totalBalls: 0, ball: null, won: false, winSquare: 0, payout: 0, useTaillow: false, consecutive: 0, best: 0,
    result: 0, done: false, v8004: 0 };
  return G;
}

/* ---- the board (GetMultiplier, RecordHit, IsHitInBetSelection) ---- */
const rowIdx = (sel) => Math.floor(sel / 5) - 1, colIdx = (sel) => sel - 1;
export function multiplier(tab, G, sel) {
  const g = tab.grid[sel > SEL.LAST ? 0 : sel];
  if (g.base === COLORS) { const r = rowIdx(sel); return G.colorHits[r] >= POKES ? 0 : MULT[G.colorHits[r] + 1]; }
  if (g.base === POKES) { const c = colIdx(sel); return G.pokeHits[c] >= COLORS ? 0 : MULT[G.pokeHits[c] + 2]; }
  if (g.base === SLOTS) return G.hitFlags & g.flag ? 0 : MULT[MULT.length - 1];
  return 0;
}
function recordHit(tab, G, slot) {
  const s = tab.slots[slot], sq = s.square;
  G.hitSquares.push(sq); G.winSquare = sq; G.hitFlags = (G.hitFlags | s.flag) >>> 0;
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
function clearBoard(G) { G.ballNum = 0; G.hitFlags = 0; G.hitSquares = []; G.landed = []; G.pokeHits = [0, 0, 0, 0]; G.colorHits = [0, 0, 0]; }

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
  const m = travelMod(T, G, G.totalBalls, rand) & 0xff;
  let d = (rand % m) - (m >> 1); d = (d << 24) >> 24;                     // s8
  let id = G.hour < 13 ? 0 : 1;
  id = randmod < 80 ? id * 2 : (1 - id) * 2;
  const travel = Math.trunc(f(f((T.baseTravel + d) & 0xffff) / f(5))) & 0xffff;
  const fast = ((travel * 3) << 16) >> 16;
  const B = { st: 'start', angle: f(START_ANGLES[(rand & 1) + id]), speed: f(T.ballSpeed), accel: 0, dist: f(68), fall: 0, fallAccel: f(0),
    fast, med: travel, slow: travel, sAngle: 0, sDist: 68, slot: 0, stuckSlot: 0, n: 0, still: false, to: -1, wait: 0, landed: false };
  B.accel = f(f(f(B.speed * f(0.5)) - B.speed) / f(fast));
  B.fall = f(-f(f(8) / f(fast)));
  G.ball = B; G.useTaillow = false;
}
function ballPos(B) {
  B.speed = f(B.speed + B.accel); B.angle = f(B.angle + B.speed);
  if (B.angle >= 360) B.angle = f(B.angle - f(360)); else if (B.angle < 0) B.angle = f(B.angle + f(360));
  B.sAngle = Math.trunc(B.angle);
  B.fall = f(B.fall + B.fallAccel); B.dist = f(B.dist + B.fall); B.sDist = Math.trunc(B.dist);
}
/** UpdateBallRelativeWheelAngle: the ball's angle on the wheel */
export function relAngle(G, a) { if (G.wheelAngle > a) { let r = 360 - G.wheelAngle + a; if (r >= 360) r -= 360; return r; } return a - G.wheelAngle; }
const slotUnder = (G, B) => Math.trunc(f(relAngle(G, B.sAngle)) / f(DEG));
function toMidpoint(G, B) { const a = relAngle(G, B.sAngle) % DEG; return a === MID ? 0 : a >= MID ? DEG - 1 + MID - a : MID - a; }
/** one frame of the rolling ball -> the slot it lands in, or -1 */
function rollBall(tab, G, rnd, ev = []) {
  const B = G.ball, T = tab.tables[G.table];
  switch (B.st) {
    case 'start': ballPos(B); B.st = 'fast'; return -1;
    case 'fast':
      ballPos(B); if (B.dist > 60) return -1;
      B.fall = f(-f(f(20) / f(B.med))); B.accel = f(f(f(1) - B.speed) / f(B.med)); B.st = 'med'; ev.push({ type: 'rouletteDrop', sound: 'SE-ROULETTE-BALL2' }); return -1;
    case 'med':
      ballPos(B); if (B.dist > 40) return -1;
      B.fall = f(-f(f(4) / f(B.slow))); B.accel = f(-f(B.speed / f(B.slow))); B.st = 'slow'; return -1;
    case 'slow':
      ballPos(B); if (B.speed > 0.5) return -1;
      B.slot = slotUnder(G, B);
      if (toMidpoint(G, B) === 0) { B.accel = f(0); B.speed = f(B.speed - f(f(T.wheelSpeed) / f(T.wheelDelay + 1))); B.st = 'land'; }
      else if (B.accel !== 0 && B.speed < 0) { B.accel = f(0); B.speed = f(0); B.fall = f(B.fall / 1.2); }
      return -1;
    case 'land': {
      ballPos(B); B.slot = slotUnder(G, B);
      if (!(tab.slots[B.slot].flag & G.hitFlags)) return B.slot;
      ev.push({ type: 'rouletteBounce', sound: 'SE-BALL-BOUNCE-1' });
      const right = rnd() & 1;                                         // the space is taken: it bounces toward a neighbour
      let to;
      if (right) { B.speed = f(0); to = B.stuckSlot = (B.slot + 1) % SLOTS; }
      else { B.speed = f(T.stuckSpeed * f(2)); to = (B.slot + SLOTS - 1) % SLOTS; B.stuckSlot = B.slot; }
      if (tab.slots[to].flag & G.hitFlags) { B.still = true; B.n = T.randLow; }
      else {
        B.still = false;
        if (G.table) B.n = T.randHigh;
        else { B.n = T.randLow; B.speed = f(right ? 0.5 : -1.5); }
      }
      B.to = to; B.fall = f(0.085); B.st = 'adjacent';
      return -1;
    }
    case 'adjacent':
      ballPos(B);
      if (B.n-- === 16) B.fall = f(B.fall * f(-1));
      if (B.n !== 0) return -1;
      if (!B.still) return B.to;                                       // it falls into the free neighbour
      ev.push({ type: 'rouletteBounce', sound: 'SE-BALL-BOUNCE-1' }); stuck(tab, G, rnd); return -1;
    case 'rescue':                                                     // Shroomish or Taillow carries the stuck ball (site: a fixed wait)
      if (--B.wait <= 0) return B.to;
      return -1;
    default: return -1;
  }
}
/** SetBallStuck: Shroomish or Taillow (by where the ball sits) moves it 2-6 slots on to an empty one, toward the bet when the party has it */
function stuck(tab, G, rnd) {
  const B = G.ball, rand = rnd() & 0xffff;
  let angle = (G.table * DEG + 33) + (1 - (G.useTaillow ? 1 : 0)) * 15, left = false, taillow = false;
  for (let i = 0; i < 4; i++) {
    if (angle < B.sAngle && B.sAngle <= angle + 90) { left = i >= 2; taillow = !!(i % 2); break; }
    if (i === 3) { left = true; taillow = true; break; }
    angle += 90;
  }
  G.useTaillow = taillow;
  const max = taillow && G.table === 1 ? 5 + 6 : 5 + 2;
  const cand = []; let betI = 0, slot = (B.stuckSlot + 2) % SLOTS;
  for (let i = 2; i < max; i++) {
    if (!(G.hitFlags & tab.slots[slot].flag)) {
      cand.push(i);
      if (betI === 0 && tab.slots[slot].flag & tab.grid[G.bet].covers) betI = i;
    }
    slot = (slot + 1) % SLOTS;
  }
  let pick = cand.length ? cand[rand % cand.length] : 2;
  if (((taillow ? 1 : 0) + 1) & G.flags && betI && rand % 256 < 192) pick = betI;
  B.to = (B.stuckSlot + pick) % SLOTS; B.st = 'rescue'; B.wait = 90 + pick * 30; B.helper = taillow ? 'taillow' : 'shroomish'; B.left = left;
}

/* ---- the game (the ROM's roulette tasks) ---- */
const wantKey = (a) => a === 'a' || a === 'b';
/** A button. -> events [{ type }] */
export function roulettePress(G, tab, action, rnd) {
  const ev = [];
  if (!G || G.done) return ev;
  switch (G.phase) {
    case 'ask':                                                        // "The minimum wager at this table is N. Do you want to play?"
      if (action === 'up' || action === 'down') G.cur ^= 1;
      else if (action === 'a' && G.cur === 0) { G.sel = firstEmpty(tab, G); G.phase = 'grid'; G.wheelDelay = 2; G.wheelTimer = 0; ev.push({ type: 'rouletteStart' }); }
      else if (action === 'a' || action === 'b') end(G, ev, false);
      break;
    case 'short': if (wantKey(action)) { G.v8004 = 1; G.done = true; ev.push({ type: 'rouletteEnd' }); } break;
    case 'grid': {
      const dir = ['up', 'down', 'left', 'right'].indexOf(action);
      if (dir >= 0) { const was = G.sel; G.sel = moveSel(G.sel, dir); if (G.sel !== was) ev.push({ type: 'rouletteMove', sel: G.sel, sound: 'SE-SELECT' }); break; }
      if (action !== 'a') break;
      if (G.hitFlags & tab.grid[G.sel].flag) { ev.push({ type: 'rouletteBoo', sound: 'SE-BOO' }); break; }
      G.bet = G.sel; G.mult = multiplier(tab, G, G.bet); G.coins = Math.max(0, G.coins - G.minBet);
      G.wheelDelay = G.minBet === 1 ? 1 : 0; G.wheelTimer = 0; G.phase = 'out'; G.t = 0;
      ev.push({ type: 'rouletteBet', sel: G.bet, mult: G.mult, sound: 'SE-SHOP' });
      break;
    }
    case 'landed': if (action === 'a' && G.t <= 60) G.t = 60; break;
    case 'result': case 'paid': case 'cleared': case 'full':
      if (wantKey(action)) { ev.push({ type: 'rouletteNext', sound: 'SE-SELECT' }); next(tab, G, ev); }   // StartTaskAfterDelayOrInput's key
      break;
    case 'keep':                                                       // "Keep playing?" (YES first)
      if (action === 'up' || action === 'down') G.cur ^= 1;
      else if (action === 'a' && G.cur === 0) { G.sel = firstEmpty(tab, G); G.bet = SEL.NONE; G.phase = 'grid'; G.wheelDelay = 2; G.wheelTimer = 0; G.ball = null; }
      else if (action === 'a' || action === 'b') end(G, ev, true);
      break;
    case 'broke': if (wantKey(action)) end(G, ev, true); break;
    default: break;
  }
  return ev;
}
function end(G, ev, played) {
  G.v8004 = played && G.coins < G.minBet ? 1 : 0;
  G.done = true; ev.push({ type: 'rouletteEnd' });
}
/** the steps after a message (Task_TryIncrementWins, Task_GivePayout, Task_EndTurn, Task_TryPrintEndTurnMsg, Task_ClearBoard) */
function next(tab, G, ev) {
  if (G.phase === 'result' && G.won) { G.payout = G.minBet * G.mult; G.phase = 'pay'; G.t = 0; return; }
  if (G.phase === 'paid' || G.phase === 'result') return endTurn(G, ev);
  if (G.phase === 'cleared') { clearBoard(G); if (G.coins === MAX_COINS) { G.phase = 'full'; G.after = 'keep'; return; } G.phase = 'keep'; G.cur = 0; return; }
  if (G.phase === 'full') { G.phase = 'keep'; G.cur = 0; }
}
function endTurn(G, ev) {
  G.bet = SEL.NONE; G.ball = null;
  if (G.coins >= G.minBet) {
    if (G.ballNum === BALLS) G.phase = 'cleared';
    else if (G.coins === MAX_COINS) G.phase = 'full';
    else { G.phase = 'keep'; G.cur = 0; }
  } else { G.phase = 'broke'; G.t = 0; }
}

/** One frame. -> events */
export function rouletteTick(G, tab, rnd) {
  const ev = [];
  if (!G || G.done) return ev;
  spinWheel(G);
  G.t++;
  switch (G.phase) {
    case 'out': if (G.t > 33) { initBall(tab, G, rnd); G.ballNum++; G.totalBalls++; G.phase = 'roll'; G.t = 0; ev.push({ type: 'rouletteRoll', sound: 'SE-ROULETTE-BALL' }); } break;
    case 'roll': {
      const s = rollBall(tab, G, rnd, ev);
      if (s >= 0) {
        const B = G.ball; B.landed = true; B.slot = s; B.wheel = (relAngle(G, B.sAngle) - (relAngle(G, B.sAngle) % DEG)) + 15;
        G.landed.push(B.wheel);                                        // the ball stays in its slot, turning with the wheel
        const sq = recordHit(tab, G, s);
        G.won = isHit(sq, G.bet); G.phase = 'landed'; G.t = 0;
        if (G.won) { G.consecutive++; G.best = Math.max(G.best, G.consecutive); } else G.consecutive = 0;
        ev.push({ type: 'rouletteLand', slot: s, square: sq, won: G.won, sound: 'SE-BRIDGE-WALK' });
      }
      break;
    }
    case 'landed': if (G.t > 60) { G.phase = 'show'; G.t = 0; } break;
    case 'show': if (G.t > 32 + (G.won ? 121 : 61) + 30) { G.phase = 'result'; G.result = G.won ? (G.mult === MULT[MULT.length - 1] ? 2 : 1) : 0; ev.push({ type: G.won ? 'rouletteHit' : 'rouletteMiss', jackpot: G.result === 2, ...(G.won ? { fan: G.result === 2 ? 'MUS-SLOTS-JACKPOT' : 'MUS-SLOTS-WIN' } : { sound: 'SE-FAILURE' }) }); } break;
    case 'pay':                                                        // a coin every 4 frames (Task_GivePayout)
      if (G.t % 4 === 1) {
        ev.push({ type: 'rouletteCoin', sound: 'SE-PIN' });
        G.coins++;
        if (G.coins >= MAX_COINS) { G.coins = MAX_COINS; G.payout = 0; } else G.payout--;
      }
      if (G.payout <= 0) { G.payout = 0; G.phase = 'paid'; }
      break;
    case 'broke': if (G.t > 60) end(G, ev, true); break;
    default: break;
  }
  return ev;
}
