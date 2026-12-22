// pokemonTactics/js/slots_emer.js -- SOULGOLD'S GOLDENROD SLOT MACHINES (RULES.md "The slot machines"): SoulGold's playslotmachine is the
// Emerald slot machine, played by the ROM's own tables and its own rules, read from its code. Nothing ROM-derived is written here: offsets only.
//
//   SoulGold ('emer'): the seat's script sets VAR 0x8004 to the seat, special 0x13D draws the machine, playslotmachine plays it. Its tables:
//     reels       0xF390F4  3 x 21 symbols (0 the red 7, 1 the blue 7, 2 AZURILL, 3 LOTAD, 4 the cherry, 5 the POWER bolt, 6 REPLAY)
//     payouts     0xF39654  9 u16 by match (the cherry, the cherry in the top or bottom row, REPLAY, LOTAD, AZURILL, POWER, the mixed 7s, red, blue)
//     symToMatch  0xF39388  each symbol's match; biasSyms 0xF38F8C each bias bit's symbol
//     drawOdds    0xF39320  6 machines x 3 bets: the chance (of 256) of a draw for a special bias
//     special     0xF39348  3 u16 bias bits (straight 7s, Reel Time, mixed 7s), their odds 0xF39334 (3 x 6 machines)
//     regular     0xF39370  5 u16 bias bits (POWER, AZURILL, LOTAD, the cherry, REPLAY), their odds 0xF39350 (5 x 6 machines)
//     rtNormal    0xF394A0  6 x 17: the odds of 0-5 Reel Time spins by the POWER bolts held; rtLucky 0xF39508 the same in a lucky game
//     explode     0xF390C4  5 u16 the odds the Reel Time machine explodes at each check; rtSyms 0xF39318 its six numbers
//     speed       0xF390A4  5 x 2 u16: the odds (of 100) of the half and the quarter speed by the coins lost; quarter 0xF390B8 the boost by spin
//     shocks      0xF3967C  5 u16 the shake of a stopped reel by the extra turns it took; initPos 0xF39590 3 x 2 s16 the reels' first stops
//     sheets      0xF39FF8  the sprite sheets (7 x { tiles, 0x200, tag }: 32x32 4bpp symbols); pals 0xF395BC the sprite palettes (the first: the reels)
//     seats       0x5B7B4C  12 bytes (special 0x13D: the seat's seed), ids 0x5B7B64 the 12 machines a seed picks
//     words       0xF392D8 "Quit the game?", 0xF392BC three COINS, 0xF392A4 9,999 COINS, 0xF39280 out of COINS, 0xF3AF60 the REEL TIME page
//   How the ROM plays (its task table 0xF38F00, the spin start 0x23E552, the reels' stop tables 0xF38F94..0xF38FCC):
//     DOWN bets a coin, R bets up to three, A starts once a coin is in, SELECT shows the pays, B asks to quit. At the start of a spin (no Reel Time
//     spins left, no 7 bias held) the machine draws its bias: a special one (straight 7s, Reel Time, mixed 7s) when the draw odds allow, then a
//     regular one (in a lucky game POWER gets +10 and REPLAY -10). A stop button stops its reel after it reaches the next symbol and turns 0-4 more
//     symbols toward the bias symbol; when the bias cannot be lined up the machine turns the reels away from every match (the third reel as far
//     as it must). The lines: the middle row (1 coin), the top and bottom rows (2), the diagonals (3). REPLAY spins again for the same bet, every
//     POWER match lights a bolt (16 at most), a Reel Time bias plays the Reel Time machine: 0-5 free spins by the bolts held, at slower reels and
//     with no turning at all; the blue 7s make the next game lucky.
// Pure ES module: no DOM, no clock, no storage. The random numbers come in (rnd: 0..65535, the GBA's Random()).

import { SLOT_SHOW_ROM, readSlotShow, showNew, fadeBegin, fading, createScene, destroyScene, sceneDone, DIG, lightBet, flashLine,
  linesDoneFlashing, tryStopLines, startLights, tryStopLights, addBolt, resetBolts, setMeter, pressButton, showTick,
  rtShowInit, rtCol, rtClearCol, rtStartBolts, rtSetDelays, rtPikaAnim, rtEndBolts, rtExplode, rtAfterBlast, rtSmokeDone, rtKillSmoke, rtSuccessDone,
  rtEnd } from './slots_emer_show.js';

export const SLOT_EMER_ROM = Object.freeze({
  emer: Object.freeze({ kind: 'emer', reels: 0xf390f4, payouts: 0xf39654, symToMatch: 0xf39388, biasSyms: 0xf38f8c, drawOdds: 0xf39320,
    special: 0xf39348, specialOdds: 0xf39334, regular: 0xf39370, regularOdds: 0xf39350, rtNormal: 0xf394a0, rtLucky: 0xf39508, explode: 0xf390c4,
    rtSyms: 0xf39318, speed: 0xf390a4, quarter: 0xf390b8, shocks: 0xf3967c, initPos: 0xf39590, sheets: 0xf39ff8, pals: 0xf395bc,
    seats: 0x5b7b4c, ids: 0x5b7b64, idCount: 12, quit: 0xf392d8, need3: 0xf392bc, max: 0xf392a4, broke: 0xf39280, rtInfo: 0xf3af60 }),
});
export const REEL = 21, SYMBOLS = 7, MACHINES = 6, MAX_BET = 3, MAX_TURNS = 4, MAX_COINS = 9999, MAX_BOLTS = 16;
export const ROW = 24, RT_ROW = 20, RT_SYMBOLS = 6;
const REEL_H = REEL * ROW, RT_H = RT_SYMBOLS * RT_ROW;
export const SPEED = 8;
// the symbols and matches by their ROM numbers
export const SYM = Object.freeze({ RED: 0, BLUE: 1, AZURILL: 2, LOTAD: 3, CHERRY: 4, POWER: 5, REPLAY: 6 });
export const MATCH = Object.freeze({ CHERRY: 0, TOPBOT_CHERRY: 1, REPLAY: 2, LOTAD: 3, AZURILL: 4, POWER: 5, MIXED_7: 6, RED_7: 7, BLUE_7: 8, NONE: 9 });
const BIAS = Object.freeze({ REPLAY: 1, CHERRY: 2, REELTIME: 0x20, MIXED_7: 0x40, STRAIGHT_7: 0x80 });
const BIAS_7 = BIAS.STRAIGHT_7 | BIAS.MIXED_7;
// the five lines by bet (the middle row, then the top and bottom rows, then the two diagonals): each line's rows on reels 1-3
export const LINES = Object.freeze([
  { rows: [2, 2, 2], bet: 1 }, { rows: [1, 1, 1], bet: 2 }, { rows: [3, 3, 3], bet: 2 }, { rows: [1, 2, 3], bet: 3 }, { rows: [3, 2, 1], bet: 3 }]);

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const s16 = (b, o) => { const v = u16(b, o); return v & 0x8000 ? v - 0x10000 : v; };
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const bytes = (b, o, n) => Array.from(b.subarray(o, o + n));
const words = (b, o, n) => { const a = []; for (let i = 0; i < n; i++) a.push(u16(b, o + 2 * i)); return a; };

/** The tables of one ROM, or null when its bytes are not what was read (a wrong ROM plays no slots). */
export function readSlotsEmer(rom, T) {
  if (!rom || !T || T.kind !== 'emer' || T.sheets + 56 > rom.length) return null;
  const reels = [0, 1, 2].map((r) => bytes(rom, T.reels + r * REEL, REEL));
  if (reels.some((s) => s.some((v) => v >= SYMBOLS))) return null;
  const payouts = words(rom, T.payouts, 9), symToMatch = bytes(rom, T.symToMatch, SYMBOLS), biasSyms = bytes(rom, T.biasSyms, 8);
  if (symToMatch.some((m) => m > 8) || biasSyms.some((s) => s >= SYMBOLS) || payouts[MATCH.RED_7] < payouts[MATCH.MIXED_7]) return null;
  const drawOdds = []; for (let m = 0; m < MACHINES; m++) drawOdds.push(bytes(rom, T.drawOdds + 3 * m, 3));
  const special = words(rom, T.special, 3), regular = words(rom, T.regular, 5);
  if ([...special, ...regular].some((b) => !b || b & (b - 1) || b > 0x80)) return null;
  const specialOdds = [0, 1, 2].map((i) => bytes(rom, T.specialOdds + MACHINES * i, MACHINES));
  const regularOdds = [0, 1, 2, 3, 4].map((i) => bytes(rom, T.regularOdds + MACHINES * i, MACHINES));
  const rtNormal = [0, 1, 2, 3, 4, 5].map((i) => bytes(rom, T.rtNormal + 17 * i, 17));
  const rtLucky = [0, 1, 2, 3, 4, 5].map((i) => bytes(rom, T.rtLucky + 17 * i, 17));
  const explode = words(rom, T.explode, 5), rtSyms = bytes(rom, T.rtSyms, RT_SYMBOLS);
  if (rtSyms.slice().sort().join() !== '0,1,2,3,4,5' || explode.some((v) => v > 256)) return null;
  const speed = [0, 1, 2, 3, 4].map((i) => words(rom, T.speed + 4 * i, 2)), quarter = words(rom, T.quarter, 5), shocks = words(rom, T.shocks, 5);
  const initPos = [0, 1, 2].map((r) => [s16(rom, T.initPos + 4 * r), s16(rom, T.initPos + 4 * r + 2)]);
  const seats = bytes(rom, T.seats, T.idCount), ids = bytes(rom, T.ids, T.idCount);
  if (ids.some((m) => m >= MACHINES)) return null;
  const show = readSlotShow(rom, SLOT_SHOW_ROM.emer);                 // the machine's own show (slots_emer_show.js): the game waits on it
  if (!show) return null;
  show.rtSyms = rtSyms;                                                // the Reel Time numbers' order (its sprites show them)
  return { reels, payouts, symToMatch, biasSyms, drawOdds, special, specialOdds, regular, regularOdds, rtNormal, rtLucky, explode, rtSyms, speed, quarter,
    shocks, initPos, seats, ids, show };
}

/** special 0x13D (the ROM's 0x15CBE8): the machine a seat (VAR 0x8004) plays: ids[(trend + seed[seat]) % 12]. The ROM adds a save value (the
 *  trendiness of a trend the Johto story never shows); it is 0 here (site choice: each seat keeps one machine). */
export function seatMachine(tab, seat) {
  if (!tab) return 0;
  const s = Number.isInteger(seat) && seat >= 0 && seat < tab.seats.length ? seat : 0;
  return tab.ids[tab.seats[s] % tab.ids.length] | 0;
}

/** The seven 32x32 reel symbols in the ROM's reel palette (index 0 clear), or null. */
export function slotIconsEmer(rom, T) {
  if (!rom || !T || T.kind !== 'emer') return null;
  const pal = u32(rom, T.pals) - 0x08000000;
  if (pal < 0 || pal + 32 > rom.length) return null;
  const col = []; for (let i = 0; i < 16; i++) { const c = u16(rom, pal + 2 * i); col.push([(c & 31) << 3, ((c >> 5) & 31) << 3, ((c >> 10) & 31) << 3]); }
  const out = [];
  for (let s = 0; s < SYMBOLS; s++) {
    const e = T.sheets + 8 * s, p = u32(rom, e) - 0x08000000;
    if (u16(rom, e + 4) !== 0x200 || u16(rom, e + 6) !== s || p < 0 || p + 0x200 > rom.length) return null;
    const rgba = new Uint8Array(32 * 32 * 4);
    for (let t = 0; t < 16; t++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const b = rom[p + t * 32 + y * 4 + (x >> 1)], v = x & 1 ? b >> 4 : b & 15;
      if (!v) continue;
      const o = (((t >> 2) * 8 + y) * 32 + (t & 3) * 8 + x) * 4;
      rgba[o] = col[v][0]; rgba[o + 1] = col[v][1]; rgba[o + 2] = col[v][2]; rgba[o + 3] = 255;
    }
    out.push({ width: 32, height: 32, rgba });
  }
  return out;
}

const mod = (v, n) => ((v % n) + n) % n;
/** the reel's stop (the ROM's reelPositions: 21 - pixels / 24) */
export const reelPos = (pix) => REEL - Math.floor(pix / ROW);
/** GetSymbolAtRest: the symbol `offset` below the top of the tape (rows 1-3 on screen) */
export const symbolAtRest = (tab, G, r, offset) => tab.reels[r][mod(reelPos(G.pix[r]) + offset, REEL)];
/** GetSymbol: the same as if the reel had snapped down to its next symbol */
export const symbolAt = (tab, G, r, offset) => symbolAtRest(tab, G, r, offset + (G.pix[r] % ROW ? -1 : 0));

/** GetMatchFromSymbols */
export function matchOf(tab, a, b, c) {
  if (a === b && a === c) return tab.symToMatch[a];
  if (a === SYM.RED && b === SYM.RED && c === SYM.BLUE) return MATCH.MIXED_7;
  if (a === SYM.BLUE && b === SYM.BLUE && c === SYM.RED) return MATCH.MIXED_7;
  if (a === SYM.CHERRY) return MATCH.CHERRY;
  return MATCH.NONE;
}

/** CheckMatch: the stopped reels at the bet -> { matches (1 << match), payout, lines (the LINES that won) } */
export function checkMatches(tab, G, bet) {
  let matches = 0, payout = 0; const lines = [], flash = [];
  LINES.forEach((l, i) => {
    if (bet < l.bet) return;
    let m = matchOf(tab, symbolAtRest(tab, G, 0, l.rows[0]), symbolAtRest(tab, G, 1, l.rows[1]), symbolAtRest(tab, G, 2, l.rows[2]));
    if (m === MATCH.NONE) return;
    flash.push(i);                                             // FlashMatchLine (a diagonal's cherry flashes too)
    if (l.bet === 2 && m === MATCH.CHERRY) m = MATCH.TOPBOT_CHERRY;
    if (l.bet === 3 && m === MATCH.CHERRY) return;             // the diagonals: a cherry was paid by its row
    lines.push(i);
    payout += tab.payouts[m]; matches |= 1 << m;
  });
  return { matches, payout, lines, flash };
}

/** A new game at machine `machine` with `coins` in the case (InitSlotMachine: the lucky game a coin toss, the reels at their first stops). */
export function slotStartEmer(tab, machine, coins, rnd) {
  const m = Number.isInteger(machine) && machine >= 0 && machine < MACHINES ? machine : 0;
  const lucky = (rnd() & 1) === 1;
  const pix = [0, 1, 2].map((r) => mod(REEL_H - mod(tab.initPos[r][lucky ? 1 : 0], REEL) * ROW, REEL_H));
  const c = Math.max(0, Math.min(MAX_COINS, coins | 0));
  const show = showNew(); fadeBegin(show, 16, 0); setMeter(show, 0);   // SLOTTASK_UNFADE: the screen fades in
  return { kind: 'emer', machine: m, coins: c, bet: 0, phase: 'unfade', show, info: null, pay: null, loseT: 0, pix, moving: [false, false, false], stopping: [false, false, false],
    extra: [0, 0, 0], turns: [0, 0, 0], rows: [0, 0, 0], shake: [0, 0, 0], mag: [0, 0, 0], shakeT: [0, 0, 0], reel: 0, bias: 0, didNotFail: false,
    biasSym: 0, lucky, bolts: 0, rtLeft: 0, rtUsed: 0, rtDraw: 0, net: 0, speed: SPEED, matches: 0, payout: 0, win: null, rt: null, cur: 0, t: 0,
    fast: false, done: false };
}

/* ---- the machine's draw (DrawMachineBias) ---- */
function drawBias(tab, G, rnd) {
  if (G.rtLeft || G.bias & BIAS_7) return;
  if (tab.drawOdds[G.machine][G.bet - 1] > (rnd() & 0xff)) {       // ShouldTrySpecialBias
    let i = 0;
    for (; i < 3; i++) if (tab.specialOdds[i][G.machine] > (rnd() & 0xff)) break;
    if (i < 3) { G.bias |= tab.special[i]; if (tab.special[i] !== BIAS.REELTIME) return; }
  }
  let i = 0;
  for (; i < 5; i++) {
    let v = tab.regularOdds[i][G.machine];
    if (i === 0 && G.lucky) v = Math.min(0x100, v + 10);
    else if (i === 4 && G.lucky) v = Math.max(0, v - 10);
    if (v > (rnd() & 0xff)) break;
  }
  if (i < 5) G.bias |= tab.regular[i];
}
const biasSymbol = (tab, bias) => { for (let i = 0; i < 8; i++) { if (bias & 1) return tab.biasSyms[i]; bias >>= 1; } return 0; };

/** ReelTimeSpeed: the reels' speed in a Reel Time spin, by the coins lost and the spins used */
function rtSpeed(tab, G, rnd) {
  const i = G.net >= 300 ? 4 : G.net >= 250 ? 3 : G.net >= 200 ? 2 : G.net >= 150 ? 1 : 0;
  if ((rnd() % 100) < tab.speed[i][0]) return SPEED / 2;
  if ((rnd() % 100) < tab.speed[i][1] + (tab.quarter[G.rtUsed] | 0)) return SPEED / 4;
  return SPEED;
}
/** GetReelTimeDraw: 0-5 spins */
function rtDraw(tab, G, rnd) {
  const P = (n) => (G.lucky ? tab.rtLucky : tab.rtNormal)[n][G.bolts];
  if ((rnd() & 0xff) < P(0)) return 0;
  let s = 5;
  for (; s > 0; s--) if ((rnd() & 0xff) < P(s)) break;
  return s;
}

/* ---- the reels' stops (the ROM's DecideStop functions) ---- */
const sym = (tab, G, r, off) => symbolAt(tab, G, r, off);
function cherriesReel1(tab, G, turns) { return [1, 2, 3].some((k) => sym(tab, G, 0, k - turns) === SYM.CHERRY); }
function either1(tab, G, pos, a, b) { const s = sym(tab, G, 0, pos); if (s === a || s === b) { G.biasSym = s; return true; } return false; }
function biasReel1(tab, G) {
  let b = biasSymbol(tab, G.bias), a = b;
  if (G.bias & BIAS_7) { a = SYM.RED; b = SYM.BLUE; }
  if (G.bet === 1) {
    for (let i = 0; i <= MAX_TURNS; i++) if (either1(tab, G, 2 - i, a, b)) { G.rows[0] = 2; G.extra[0] = i; return true; }
    return false;
  }
  const c7 = !!(G.bias & (BIAS_7 | BIAS.CHERRY));
  if (c7 || !cherriesReel1(tab, G, 0)) for (let i = 1; i <= 3; i++) if (either1(tab, G, i, a, b)) { G.rows[0] = i; G.extra[0] = 0; return true; }
  for (let i = 1; i <= MAX_TURNS; i++) {
    if (!c7 && cherriesReel1(tab, G, i)) continue;
    if (!either1(tab, G, 1 - i, a, b)) continue;
    if (i === 1 && (c7 || !cherriesReel1(tab, G, 3))) { G.rows[0] = 3; G.extra[0] = 3; return true; }
    if (i <= 3 && (c7 || !cherriesReel1(tab, G, i + 1))) { G.rows[0] = 2; G.extra[0] = i + 1; return true; }
    G.rows[0] = 1; G.extra[0] = i; return true;
  }
  return false;
}
function sameRow2(tab, G) {
  const row = G.rows[0];
  for (let i = 0; i <= MAX_TURNS; i++) if (sym(tab, G, 1, row - i) === G.biasSym) { G.rows[1] = row; G.extra[1] = i; return true; }
  return false;
}
function middle2(tab, G) {
  for (let i = 0; i <= MAX_TURNS; i++) if (sym(tab, G, 1, 2 - i) === G.biasSym) { G.rows[1] = 2; G.extra[1] = i; return true; }
  return false;
}
function biasReel2(tab, G) {
  if (G.bet < 3) return sameRow2(tab, G);
  if (sameRow2(tab, G)) {
    if (G.rows[0] !== 2 && G.extra[1] > 1 && G.extra[1] !== 4) middle2(tab, G);
    return true;
  }
  return G.rows[0] !== 2 ? middle2(tab, G) : false;
}
function biasReel3(tab, G) {
  let s = G.biasSym;
  if (G.bias & BIAS.MIXED_7) s = G.biasSym === SYM.RED ? SYM.BLUE : SYM.RED;
  const at = (row) => { for (let i = 0; i <= MAX_TURNS; i++) if (sym(tab, G, 2, row - i) === s) { G.rows[2] = row; G.extra[2] = i; return true; } return false; };
  if (G.bet < 3 || G.rows[0] === G.rows[1]) return at(G.rows[1]);
  return at(G.rows[0] === 1 ? 3 : 1);
}
const other7 = (s) => (s === SYM.RED ? SYM.BLUE : s === SYM.BLUE ? SYM.RED : -1);
const mismatch77 = (a, b) => (a === SYM.RED && b === SYM.BLUE) || (a === SYM.BLUE && b === SYM.RED);
const mismatch777 = (a, b, c) => (a === SYM.RED && b === SYM.BLUE && c === SYM.RED) || (a === SYM.BLUE && b === SYM.RED && c === SYM.BLUE);
const neither = (a, b, c) => !(mismatch777(a, b, c) || (a === SYM.RED && b === SYM.RED && c === SYM.BLUE) || (a === SYM.BLUE && b === SYM.BLUE && c === SYM.RED) || (a === b && a === c));
function noBiasReel1(tab, G) { let i = 0; while (cherriesReel1(tab, G, i)) i++; G.extra[0] = i; }
function noBiasReel2(tab, G) {
  if (!G.rows[0] || !(G.bias & BIAS.STRAIGHT_7)) return;
  if (G.bet === 1) {
    const s = other7(sym(tab, G, 0, 2 - G.extra[0]));
    if (s < 0) return;
    for (let i = 0; i <= MAX_TURNS; i++) if (s === sym(tab, G, 1, 2 - i)) { G.rows[1] = 2; G.extra[1] = i; break; }
    return;
  }
  const s = other7(sym(tab, G, 0, G.rows[0] - G.extra[0]));
  if (G.bet === 2 || G.rows[0] === 2) {
    if (s < 0) return;
    for (let i = 0; i <= MAX_TURNS; i++) if (s === sym(tab, G, 1, G.rows[0] - i)) { G.rows[1] = G.rows[0]; G.extra[1] = i; break; }
    return;
  }
  if (s < 0) return;
  let j = G.rows[0] === 3 ? 3 : 2;
  for (let i = 0; i < 2; i++, j--) if (s === sym(tab, G, 1, j)) { G.rows[1] = j; G.extra[1] = 0; return; }
  for (j = 1; j <= MAX_TURNS; j++) {
    if (s !== sym(tab, G, 1, G.rows[0] - j)) continue;
    if (G.rows[0] === 1) { if (j <= 2) { G.rows[1] = 2; G.extra[1] = j + 1; } else { G.rows[1] = 1; G.extra[1] = j; } }
    else if (j <= 2) { G.rows[1] = 3; G.extra[1] = j; } else { G.rows[1] = 2; G.extra[1] = j - 1; }
    return;
  }
}
function noBiasReel3Rows(tab, G) {
  let extra = 0;
  if (G.rows[1] && G.rows[0] === G.rows[1] && G.bias & BIAS.STRAIGHT_7) {
    const a = sym(tab, G, 0, G.rows[0] - G.extra[0]), b = sym(tab, G, 1, G.rows[1] - G.extra[1]);
    if (mismatch77(a, b)) for (let i = 0; i <= MAX_TURNS; i++) if (a === sym(tab, G, 2, G.rows[1] - i)) { extra = i; break; }
  }
  for (;;) {
    let hit = false;
    for (let i = 1; i <= 3 && !hit; i++) {
      const a = sym(tab, G, 0, i - G.extra[0]), b = sym(tab, G, 1, i - G.extra[1]), c = sym(tab, G, 2, i - extra);
      if (!neither(a, b, c) && !(mismatch777(a, b, c) && G.bias & BIAS.STRAIGHT_7)) hit = true;
    }
    if (!hit) break;
    extra++;
  }
  G.extra[2] = extra;
}
function noBiasReel3(tab, G) {
  if (G.bet === 1) {
    let i = 0;
    const a = sym(tab, G, 0, 2 - G.extra[0]), b = sym(tab, G, 1, 2 - G.extra[1]);
    if (a === b) {
      for (;;) { const c = sym(tab, G, 2, 2 - i); if (!(a === c || (a === SYM.RED && c === SYM.BLUE) || (a === SYM.BLUE && c === SYM.RED))) break; i++; }
    } else if (mismatch77(a, b)) {
      if (G.bias & BIAS.STRAIGHT_7) for (let k = 0; k <= MAX_TURNS; k++) if (a === sym(tab, G, 2, 2 - k)) { G.extra[2] = k; return; }
      i = 0; while (a === sym(tab, G, 2, 2 - i)) i++;
    }
    G.extra[2] = i;
    return;
  }
  noBiasReel3Rows(tab, G);
  if (G.bet === 2) return;
  if (G.rows[1] && G.rows[0] !== G.rows[1] && G.bias & BIAS.STRAIGHT_7) {
    const a = sym(tab, G, 0, G.rows[0] - G.extra[0]), b = sym(tab, G, 1, G.rows[1] - G.extra[1]);
    if (mismatch77(a, b)) {
      const row = G.rows[0] === 1 ? 3 : 1;
      for (let i = 0; i <= MAX_TURNS; i++) if (a === sym(tab, G, 2, row - (G.extra[2] + i))) { G.extra[2] += i; break; }
    }
  }
  for (const [r0, r2] of [[1, 3], [3, 1]]) {
    for (;;) {
      const a = sym(tab, G, 0, r0 - G.extra[0]), b = sym(tab, G, 1, 2 - G.extra[1]), c = sym(tab, G, 2, r2 - G.extra[2]);
      if (neither(a, b, c) || (mismatch777(a, b, c) && G.bias & BIAS.STRAIGHT_7)) break;
      G.extra[2]++;
    }
  }
}
const BIAS_STOP = [biasReel1, biasReel2, biasReel3], NO_BIAS_STOP = [noBiasReel1, noBiasReel2, noBiasReel3];

/** ReelTask_DecideStop: how many symbols reel r turns past the next one (none in a Reel Time spin) */
export function decideStop(tab, G, r) {
  G.rows[r] = 0; G.extra[r] = 0;
  if (!G.rtLeft && (!G.bias || !G.didNotFail || !BIAS_STOP[r](tab, G))) { G.didNotFail = false; NO_BIAS_STOP[r](tab, G); }
  G.turns[r] = G.extra[r];
}

function advance(G, r, v) { G.pix[r] = mod(G.pix[r] + v, REEL_H); }
function toNext(G, r, v) { let o = G.pix[r] % ROW; if (o) { advance(G, r, o < v ? o : v); o = G.pix[r] % ROW; } return o; }

/* ---- the game (the ROM's slot tasks, SLOTTASK_UNFADE .. SLOTTASK_END) ---- */
const SH = (G) => G.show;
function readyNewSpin(tab, G) {                                       // SLOTTASK_READY_NEW_SPIN (then SLOTTASK_ASK_INSERT_BET, the same frame)
  G.payout = 0; G.bet = 0; G.reel = 0; G.bias &= BIAS_7; G.win = null; G.t = 0;
  if (G.coins <= 0) { G.phase = 'broke'; return; }
  if (G.rtLeft) { createScene(SH(G), tab.show, DIG.REEL_TIME); G.phase = 'rtReady'; return; }
  askInsertBet(tab, G);
}
function askInsertBet(tab, G) {                                       // SLOTTASK_ASK_INSERT_BET
  createScene(SH(G), tab.show, DIG.INSERT_BET);
  G.phase = G.coins >= MAX_COINS ? 'max' : 'bet';
}
function startSpin(tab, G, rnd, ev) {                                 // SLOTTASK_START_SPIN
  drawBias(tab, G, rnd);
  destroyScene(SH(G));
  G.moving = [true, true, true]; G.stopping = [false, false, false]; G.reel = 0; G.t = 0; G.win = null;
  if (G.bias & BIAS.REELTIME) { G.rt = rtBegin(tab, G, rnd); G.phase = 'rt'; ev.push({ type: 'slotReelTime' }); }   // BeginReelTime: Init now, its first step later this frame
  else { createScene(SH(G), tab.show, DIG.STOP_REEL); G.phase = 'wait'; }
  G.speed = SPEED;
  if (G.rtLeft) G.speed = rtSpeed(tab, G, rnd);
  ev.push({ type: 'slotSpin', bet: G.bet });
}
function betCoin(tab, G, ev) { lightBet(SH(G), tab.show, G.bet, true); G.coins--; G.bet++; ev.push({ type: 'slotBet', bet: G.bet, sound: 'SE-SHOP' }); }

/* ---- the pays (SELECT: the info box; its fades, the ROM's payout picture and its REEL TIME words; B or SELECT goes back) ---- */
function infoStep(tab, G) {
  const S = SH(G), I = G.info;
  switch (I.st) {
    case 0: fadeBegin(S, 0, 16); I.st++; break;                                                  // InfoBox_FadeIn
    case 1: case 3: case 5: case 7: case 9: case 11: case 13: if (!fading(S)) I.st++; break;   // InfoBox_WaitFade
    case 2: destroyScene(S); S.map = 'info'; S.bg3 = false; S.meterOn = false; I.st++; break;     // InfoBox_DrawWindow
    case 4: S.infoText = true; fadeBegin(S, 16, 0); I.st++; break;                               // InfoBox_AddText
    case 6: break;                                                                                // InfoBox_WaitInput (B or SELECT)
    case 8: S.map = 'menu'; S.bg3 = true; I.st++; break;                                          // InfoBox_LoadSlotMachineTilemap
    case 10: createScene(S, tab.show, DIG.INSERT_BET); I.st++; break;                             // InfoBox_CreateDigitalDisplay
    case 12: setMeter(S, G.bolts); fadeBegin(S, 16, 0); I.st++; break;                           // InfoBox_LoadPikaPowerMeter
    default: G.info = null; G.phase = 'bet'; break;                                               // InfoBox_FreeTask
  }
}

/** A button: 'a' 'b' 'up' 'down' 'left' 'right' 'start' 'select' 'r'. -> events [{ type }] */
export function slotPressEmer(G, tab, action, rnd) {
  const ev = [];
  if (!G || G.done) return ev;
  switch (G.phase) {
    case 'bet':                                                       // SLOTTASK_BET_INPUT
      if (action === 'select') { G.phase = 'info'; G.info = { st: 0 }; infoStep(tab, G); break; }
      if (action === 'r') {
        if (G.coins - (MAX_BET - G.bet) >= 0) {
          for (let i = G.bet; i < MAX_BET; i++) lightBet(SH(G), tab.show, i, true);
          G.coins -= MAX_BET - G.bet; G.bet = MAX_BET; ev.push({ type: 'slotBet', bet: G.bet, sound: 'SE-SHOP' }); G.phase = 'start';
        } else G.phase = 'need3';
        break;
      }
      if (action === 'down' && G.coins !== 0) betCoin(tab, G, ev);
      if (G.bet >= MAX_BET || (G.bet !== 0 && action === 'a')) { G.phase = 'start'; break; }
      if (action === 'b') { G.phase = 'quit'; G.cur = 0; }
      break;
    case 'info':
      if (G.info && G.info.st === 6 && (action === 'b' || action === 'select')) { SH(G).infoText = false; fadeBegin(SH(G), 0, 16); G.info.st = 7; }
      break;
    case 'need3': case 'max':
      if (action === 'a' || action === 'b') G.phase = 'bet';
      break;
    case 'wait':                                                      // SLOTTASK_WAIT_REEL_STOP (after SLOTTASK_RESET_BIAS_FAILURE's 30 frames)
      if (action === 'a' && G.reel < 3 && G.moving[G.reel] && !G.stopping[G.reel] && G.t >= 30) {
        decideStop(tab, G, G.reel); G.stopping[G.reel] = true; G.shakeT[G.reel] = 0;
        pressButton(SH(G), G.reel);
        ev.push({ type: 'slotStop', reel: G.reel, sound: 'SE-CONTEST-PLACE' });
      }
      break;
    case 'pay':
      if (action === 'a') G.fast = true;
      if (action === 'start' && G.pay && G.pay.st === 'give') { G.coins = Math.min(MAX_COINS, G.coins + G.payout); G.payout = 0; ev.push({ type: 'slotCoin', sound: 'SE-PIN', quiet: 'fanfare' }); }
      break;
    case 'quit':                                                      // SLOTTASK_HANDLE_QUIT_INPUT
      if (action === 'up' || action === 'down') G.cur ^= 1;
      else if (action === 'a' && G.cur === 0) {
        for (let i = 0; i < MAX_BET; i++) lightBet(SH(G), tab.show, i, false);
        G.coins = Math.min(MAX_COINS, G.coins + G.bet); G.bet = 0; endGame(G, ev);
      } else if (action === 'a' || action === 'b') G.phase = 'bet';
      break;
    case 'broke':                                                     // SLOTTASK_WAIT_MSG_NO_MORE_COINS
      if (action === 'a' || action === 'b') endGame(G, ev);
      break;
    default: break;
  }
  return ev;
}
function endGame(G, ev) { G.phase = 'end'; fadeBegin(SH(G), 0, 16); ev.push({ type: 'slotEnding' }); }   // SLOTTASK_END: the fade out
/* ---- the Reel Time machine (the ROM's ReelTime tasks): its six numbers turn, slow down and land on the draw, or (a draw of 0) it may explode ---- */
function rtBegin(tab, G, rnd) {                                        // ReelTime_Init
  G.rtLeft = 0;
  rtShowInit(G.show);
  return { ph: 'enter', t: 0, spd: 1280, pix: 0, checks: 0, draw: rtDraw(tab, G, rnd), target: 0, quake: 0, d1: 0, d2: 30, d3: 0, t1: 0, t2: 0, t3: 0 };
}
const rtPos = (R) => RT_SYMBOLS - Math.floor(R.pix / RT_ROW);
/** the Reel Time number on the window's middle (GetReelTimeSymbol(1)) */
export const rtSymbol = (tab, R, offset = 1) => tab.rtSyms[mod(rtPos(R) + offset, RT_SYMBOLS)];
function rtAdvance(R, v) { R.pix = mod(R.pix + v, RT_H); }
function rtToNext(R, v) { let o = R.pix % RT_ROW; if (o) { rtAdvance(R, o < v ? o : v); o = R.pix % RT_ROW; } return o; }
/** one frame of the ROM's Task_ReelTime (its window slides in, Pikachu charges, the numbers turn and land, or the machine blows up) */
function rtTick(tab, G, rnd, ev) {
  const R = G.rt, S = G.show, W = S.rt, X = tab.show.rt; R.t++;
  const turn = () => rtAdvance(R, R.spd >> 8);
  const slide = () => { W.offX -= 8; R.d1 += 8; };
  switch (R.ph) {
    case 'enter': {                                                   // ReelTime_WindowEnter: 8 px a frame, a window column at a time
      slide();
      const r3 = ((R.d1 + 240) & 0xff) >> 3;
      W.hofs = R.d1 & 0x1ff;
      if (r3 !== R.d2 && R.d3 <= 18) { R.d2 = r3; R.d3 = R.d1 >> 3; rtCol(S, r3, R.d3); }
      if (R.d1 >= 200) { R.ph = 'start'; R.d3 = 0; }
      turn();
      break;
    }
    case 'start': turn(); if (++R.t1 >= 60) { R.ph = 'up1'; rtStartBolts(S); } break;   // ReelTime_WaitStartPikachu
    case 'up1': {                                                     // ReelTime_PikachuSpeedUp1: the reel slows, Pikachu charges faster
      turn(); R.spd -= 4;
      const i = Math.max(0, Math.min(3, 4 - (R.spd >> 8)));
      rtSetDelays(S, X.boltDelays[i], X.auraDelays[i]); rtPikaAnim(S, X.pikaIds[i]);
      if (R.spd <= 0x100) { R.ph = 'up2'; R.spd = 0x100; R.t1 = 0; }
      break;
    }
    case 'up2': turn(); if (++R.t1 >= 80) { R.ph = 'reel'; R.t1 = 0; rtSetDelays(S, null, 2); rtPikaAnim(S, 3); } break;
    case 'reel': turn(); R.spd = (R.spd & 0xff) + 0x80; if (++R.t1 >= 80) { R.ph = 'check'; R.t1 = 0; } break;
    case 'check':
      turn(); R.spd = (R.spd & 0xff) + 0x40;
      if (++R.t1 >= 40) {
        R.t1 = 0;
        if (R.draw) { if (G.rtLeft <= R.checks) R.ph = 'land'; }
        else if (R.checks > 3) R.ph = 'land';
        else if ((rnd() & 0xff) < tab.explode[R.checks]) { R.ph = 'explode'; ev.push({ type: 'slotExplode' }); }
        R.checks++;
      }
      break;
    case 'land': {
      let o = R.pix % RT_ROW;
      if (o) { o = rtToNext(R, R.spd >> 8); R.spd = (R.spd & 0xff) + 0x40; }
      else if (rtSymbol(tab, R) !== R.draw) { turn(); o = R.pix % RT_ROW; R.spd = (R.spd & 0xff) + 0x40; }
      if (o === 0 && rtSymbol(tab, R) === R.draw) { R.spd = 0; R.t2 = 0; R.ph = 'react'; }
      break;
    }
    case 'react':                                                     // ReelTime_PikachuReact
      if (++R.t2 >= 60) {
        rtEndBolts(S);
        R.ph = 'clear';
        if (!R.draw) { R.t2 = 0xa0; rtPikaAnim(S, 5); }
        else { R.t2 = 0xc0; rtPikaAnim(S, 4, true); if (G.bolts) { resetBolts(S); G.bolts = 0; } }   // the POWER meter empties, a cell each 20 frames
        ev.push({ type: R.draw ? 'slotReelTimeWin' : 'slotReelTimeLose', spins: R.draw, fan: R.draw ? 'MUS-SLOTS-WIN' : 'MUS-TOO-BAD' });
      }
      break;
    case 'clear': if ((R.t2 === 0 || --R.t2 === 0) && !S.bolt.busy) R.ph = 'close'; break;   // ReelTime_WaitClearPikaPower
    case 'close': case 'closeFail': {                                 // ReelTime_CloseWindow: the window slides out, cleared a column at a time
      slide(); R.d3 += 8;
      const r4 = ((R.d1 - 8) & 0xff) >> 3;
      W.hofs = R.d1 & 0x1ff;
      if (R.d3 >> 3 <= 25) rtClearCol(S, r4);
      else R.ph = R.ph === 'close' ? 'destroy' : 'endFail';
      break;
    }
    case 'destroy':                                                   // ReelTime_DestroySprites
      G.rtUsed = 0; G.rtLeft = R.draw; W.offX = 0; W.hofs = 0; G.speed = SPEED; rtSuccessDone(S);
      if (!G.rtLeft) { rtEnd(S); G.rt = null; break; }
      createScene(S, tab.show, DIG.REEL_TIME); R.target = rtSpeed(tab, G, rnd); R.t3 = 0; R.d3 = 0; R.ph = 'speed';
      break;
    case 'speed':                                                     // ReelTime_SetReelSpeed: the reels slow to the drawn speed
      if (G.speed === R.target) R.ph = 'endSuccess';
      else if (G.pix[0] % ROW === 0 && (++R.t3 & 7) === 0) G.speed >>= 1;
      break;
    case 'endSuccess': if (sceneDone(S)) { rtEnd(S); G.rt = null; } break;
    case 'explode': rtExplode(S); R.ph = 'waitExplode'; R.quake = 4; R.t1 = 0; ev.push({ type: 'slotBlast', sound: 'SE-M-EXPLOSION', fan: 'MUS-TOO-BAD' }); break;   // ReelTime_ExplodeMachine
    case 'waitExplode':                                               // ReelTime_WaitExplode: the screen shakes
      W.offY = R.quake; W.vofs = R.quake;
      if (R.t1 & 1) R.quake = -R.quake;
      if ((++R.t1 & 0x1f) === 0) R.quake >>= 1;
      if (R.quake === 0) { rtAfterBlast(S); R.ph = 'waitSmoke'; R.t1 = 0; }
      break;
    case 'waitSmoke': W.offY = 0; W.vofs = 0; if (rtSmokeDone(S)) { R.ph = 'closeFail'; rtKillSmoke(S); } break;   // ReelTime_WaitSmoke
    case 'endFail': W.offX = 0; W.hofs = 0; rtEnd(S); G.rt = null; break;   // ReelTime_EndFailure
    default: break;
  }
  return null;
}

/** One frame. -> events */
export function slotTickEmer(G, tab, rnd) {
  const ev = [];
  if (!G || G.done) return ev;
  const S = SH(G), T = tab.show;
  G.t++;
  // the slot task (SLOTTASK_*)
  switch (G.phase) {
    case 'unfade': if (!fading(S)) G.phase = 'ready'; break;
    case 'ready': readyNewSpin(tab, G); break;
    case 'rtReady': if (sceneDone(S)) G.phase = 'ask'; break;
    case 'ask': askInsertBet(tab, G); break;
    case 'start': startSpin(tab, G, rnd, ev); break;
    case 'info': if (G.info) infoStep(tab, G); break;
    case 'pay': if (!G.pay) G.phase = 'endPay'; break;               // SLOTTASK_WAIT_PAYOUT: the payout task gone
    case 'endPay':                                                    // SLOTTASK_END_PAYOUT: the lights back at rest
      if (tryStopLights(S)) {
        const m = G.matches; G.phase = 'reset';
        if (m & (1 << MATCH.REPLAY)) { G.reel = 0; G.phase = 'start'; }
        if (m & (1 << MATCH.POWER)) G.phase = 'power';
        if (G.rtLeft && m & (1 << MATCH.REPLAY)) { createScene(S, T, DIG.REEL_TIME); G.phase = 'rtAnim'; }
      }
      break;
    case 'power':                                                     // SLOTTASK_MATCHED_POWER: the bolt in its cell
      if (!S.bolt.busy) {
        G.phase = 'reset';
        if (G.matches & (1 << MATCH.REPLAY)) { G.phase = 'start'; if (G.rtLeft) { createScene(S, T, DIG.REEL_TIME); G.phase = 'rtAnim'; } }
      }
      break;
    case 'rtAnim': if (sceneDone(S)) G.phase = G.matches & (1 << MATCH.REPLAY) ? 'start' : 'reset'; break;   // SLOTTASK_WAIT_RT_ANIM
    case 'reset': for (let i = 0; i < MAX_BET; i++) lightBet(S, T, i, false); G.phase = 'ready'; break;      // SLOTTASK_RESET_BET_TILES
    case 'lose': if (++G.loseT > 64) { G.loseT = 0; G.phase = 'reset'; } break;                                 // SLOTTASK_NO_MATCHES
    case 'end': if (!fading(S)) { G.done = true; ev.push({ type: 'slotEnd' }); } break;
    case 'rt':                                                        // SLOTTASK_START_RT_SPIN: the Reel Time task gone, the stop scene
      if (!G.rt) { createScene(S, T, DIG.STOP_REEL); G.bias &= ~BIAS.REELTIME; G.phase = 'wait'; G.t = 0; }
      break;
    case 'wait':
      if (G.t === 30) G.didNotFail = !!G.bias;                        // SlotTask_ResetBiasFailure (30 frames after the spin starts)
      if (G.t > 30 && G.reel < 3 && !G.stopping[G.reel] && !G.moving[G.reel]) {   // SLOTTASK_WAIT_ALL_REELS_STOP: the next reel, or the judging
        G.reel++;
        if (G.reel >= 3) settle(tab, G, ev);
      }
      break;
    default: break;
  }
  // the reels (Task_Reel)
  for (let r = 0; r < 3; r++) {
    if (!G.moving[r]) continue;
    if (!G.stopping[r]) { advance(G, r, G.speed); continue; }
    if (G.shakeT[r] === 0) {                                          // ReelTask_MoveToStop
      let o = G.pix[r] % ROW;
      if (o) o = toNext(G, r, G.speed);
      else if (G.extra[r]) { G.extra[r]--; advance(G, r, G.speed); o = G.pix[r] % ROW; }
      if (o === 0 && G.extra[r] === 0) { G.mag[r] = tab.shocks[G.turns[r]] | 0; G.shakeT[r] = 1; }
    } else {                                                          // ReelTask_ShakingStop
      G.shake[r] = G.mag[r]; G.mag[r] = -G.mag[r];
      G.shakeT[r]++; if (((G.shakeT[r] - 1) & 3) === 0) G.mag[r] >>= 1;   // shakeT: the ROM's timer + 1
      if (G.mag[r] === 0) { G.moving[r] = false; G.stopping[r] = false; G.shake[r] = 0; G.shakeT[r] = 0; }
    }
  }
  // the payout task (PayoutTask_*), the Reel Time task (Task_ReelTime): after the reels (their task runs first)
  if (G.pay) payStep(G, S, ev);
  if (G.rt) rtTick(tab, G, rnd, ev);
  showTick(S, T, G);
  return ev;
}

/** PayoutTask_Init / _GivePayout / _Free */
function payStep(G, S, ev) {
  const P = G.pay;
  if (P.st === 'init') { if (linesDoneFlashing(S)) P.st = G.payout === 0 ? 'free' : 'give'; else return; if (P.st === 'free') return payStep(G, S, ev); return; }
  if (P.st === 'give') {
    if (!P.timer--) { ev.push({ type: 'slotCoin', sound: 'SE-PIN', quiet: 'fanfare' }); G.payout--; if (G.coins < MAX_COINS) G.coins++; P.timer = G.fast ? 4 : 8; }
    if (G.payout <= 0) { G.payout = 0; P.st = 'free'; }
    return;
  }
  if (P.st === 'free' && tryStopLines(S)) G.pay = null;
}

/** SlotTask_CheckMatches */
function settle(tab, G, ev) {
  const S = SH(G);
  G.bias &= BIAS_7;
  const w = checkMatches(tab, G, G.bet);
  for (const l of w.flash) flashLine(S, l);
  G.matches = w.matches; G.payout += w.payout; G.win = { lines: w.lines, matches: w.matches, coins: w.payout };
  if (G.rtLeft) { G.rtLeft--; G.rtUsed++; }
  G.t = 0;
  if (!G.matches) {
    createScene(S, tab.show, DIG.LOSE);
    G.phase = 'lose'; G.loseT = 0; G.net = Math.min(MAX_COINS, G.net + G.bet);
    ev.push({ type: 'slotLose' });
    return;
  }
  G.phase = 'pay'; G.pay = { st: 'init', timer: 0 }; G.fast = false;
  startLights(S);
  G.net = Math.max(0, G.net - G.payout);
  const m = G.matches, sevens = (1 << MATCH.RED_7) | (1 << MATCH.BLUE_7);
  createScene(S, tab.show, m & sevens ? DIG.BONUS_BIG : m & (1 << MATCH.MIXED_7) ? DIG.BONUS_REG : DIG.WIN);
  if (m & (sevens | (1 << MATCH.MIXED_7))) {
    G.bias &= ~BIAS_7;
    if (m & sevens) { G.rtLeft = 0; G.rtUsed = 0; G.lucky = !!(m & (1 << MATCH.BLUE_7)); }
  }
  if (m & (1 << MATCH.POWER) && G.bolts < MAX_BOLTS) { G.bolts++; addBolt(S); }
  ev.push({ type: 'slotWin', coins: w.payout, matches: m, big: !!(m & sevens), reg: !(m & sevens) && !!(m & (1 << MATCH.MIXED_7)), fan: m & (sevens | (1 << MATCH.MIXED_7)) ? 'MUS-SLOTS-JACKPOT' : 'MUS-SLOTS-WIN' });
}
