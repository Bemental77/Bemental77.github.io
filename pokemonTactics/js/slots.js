// pokemonTactics/js/slots.js -- THE GAME CORNER'S SLOT MACHINES, READ FROM THE ROM (RULES.md "The slot machines"): the playslotmachine command's
// game, played by the ROM's own tables. Nothing ROM-derived is written here: offsets only.
//
//   Ultra Violet ('frlg', FireRed): PlaySlotMachine 0x13F804 (machine ids above 5 play machine 0), its tables:
//     reels    0x464926  3 x 21 symbols (0 the 7, 1 the ROCKET mark, 2 PIKACHU, 3 PSYDUCK, 4 the cherries, 5 MAGNEMITE, 6 SHELLDER)
//     payouts  0x464966  7 u16 coin payouts by outcome (none, a cherry, two cherries, MAGNEMITE / SHELLDER, PIKACHU / PSYDUCK, ROCKET, 7)
//     odds     0x4648D2  6 machines x 7 u16: the outcome is the first of six cumulative thresholds above Random() / 4 (the seventh: the "lucky"
//                        counter the ROM keeps and never reads back; not kept here)
//     lines    0x4648BD  5 x { cell, cell, cell, the bet that lights it } (a cell: reel x 3 + row)
//     icons    0x464A14  LZ77, 7 x 32x32 4bpp sprites; their palettes 0x464974 (5 x 16 colours), the symbol's palette 0x465608 (7 u16)
//     ids      0x3F5B1A  the 22 bytes special 0x11E draws a machine from (Random() % 22: the seat does not choose it)
//     words    0x41B779  the controls bar ({LEFTRIGHT}COMBOS {DOWN}WAGER {A}STOP {B}EXIT), 0x41B76B "Quit playing?", 0x41B747 out of coins
//   How the ROM plays (its task at 0x13F899): DOWN bets a coin (at most 3, the coin leaves the case at once), A starts the reels once a coin is bet
//   (and they start by themselves at 3 coins, or when the case is empty), A then stops the reels left to right. The outcome is drawn at the start
//   (0x1409B4); a ROCKET or 7 outcome stays drawn until a spin wins. Each stop lets the reel slide on 0-4 symbols toward the drawn outcome
//   (stopReel below). The win (0x140A80): on each lit line, a cherry in the
//   first reel pays outcome 1 and two cherries outcome 2, three of one symbol the symbol's outcome; every winning line pays.
// Pure ES module: no DOM, no clock, no storage. The random numbers come in (rnd: the GBA's Random(), 0..65535).

import { decompressAny } from '../../pokemonarena/js/gfxcodec.js';
import { SLOT_EMER_ROM, slotIconsEmer } from './slots_emer.js';   // (slots-emer) SoulGold's reel symbols

export const SLOT_ROM = Object.freeze({
  frlg: Object.freeze({ reels: 0x464926, payouts: 0x464966, odds: 0x4648d2, lines: 0x4648bd, icons: 0x464a14, pals: 0x464974, iconPal: 0x465608,
    help: 0x41b779, quit: 0x41b76b, broke: 0x41b747, ids: 0x3f5b1a, idCount: 22 }),
});
export const REEL = 21, SYMBOLS = 7, MACHINES = 6, MAX_BET = 3, SLIDE = 4, CHERRY = 4, MAX_COINS = 9999;
const ICON = 32, ICON_BYTES = ICON * ICON / 2;
// the outcome three of a symbol pays (the ROM's switch at 0x14096C; the cherries pay by the cherry rule)
const THREE = Object.freeze([6, 5, 4, 4, 0, 3, 3]);
export const SPEED = 8;          // px a frame while a reel spins (a symbol is 32 px)
export const PAY_STEP = 2;       // frames a coin of a win takes to count in

const u16 = (b, o) => b[o] | (b[o + 1] << 8);

/** The tables of one ROM, or null when its bytes are not what was read (a wrong ROM plays no slots). */
export function readSlots(rom, T) {
  if (!rom || !T || T.iconPal + 14 > rom.length) return null;
  const reels = [0, 1, 2].map((r) => Array.from(rom.subarray(T.reels + r * REEL, T.reels + (r + 1) * REEL)));
  if (reels.some((s) => s.some((v) => v >= SYMBOLS))) return null;
  const payouts = []; for (let i = 0; i < 7; i++) payouts.push(u16(rom, T.payouts + 2 * i));
  if (payouts[0] !== 0 || payouts.some((v, i) => i && v <= payouts[i - 1])) return null;
  const odds = [];
  for (let m = 0; m < MACHINES; m++) { const row = []; for (let i = 0; i < 6; i++) row.push(u16(rom, T.odds + 14 * m + 2 * i)); odds.push(row); }
  if (odds.some((row) => row.some((v, i) => v > 0x4000 || (i && v < row[i - 1])))) return null;
  const lines = [];
  for (let i = 0; i < 5; i++) { const o = T.lines + 4 * i; lines.push({ cells: [rom[o], rom[o + 1], rom[o + 2]], bet: rom[o + 3] }); }
  if (lines.some((l) => l.cells.some((c) => c > 8) || l.bet < 1 || l.bet > MAX_BET)) return null;
  const pal = []; for (let i = 0; i < SYMBOLS; i++) pal.push(u16(rom, T.iconPal + 2 * i));
  if (pal.some((p) => p > 4)) return null;
  return { reels, payouts, odds, lines, pal };
}

/** The seven 32x32 reel symbols in their own palettes (index 0 clear), or null. */
export function slotIcons(rom, T, tab) {
  if (!rom || !T || !tab) return null;
  let d; try { d = decompressAny(rom, T.icons); } catch (_e) { return null; }
  if (!d || !d.data || d.data.length !== SYMBOLS * ICON_BYTES) return null;
  const out = [];
  for (let s = 0; s < SYMBOLS; s++) {
    const pa = T.pals + 32 * tab.pal[s], col = [];
    for (let i = 0; i < 16; i++) { const c = u16(rom, pa + 2 * i); col.push([(c & 31) << 3, ((c >> 5) & 31) << 3, ((c >> 10) & 31) << 3]); }
    const rgba = new Uint8Array(ICON * ICON * 4);
    for (let t = 0; t < 16; t++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const b = d.data[s * ICON_BYTES + t * 32 + y * 4 + (x >> 1)], v = x & 1 ? b >> 4 : b & 15;
      if (!v) continue;
      const p = (((t >> 2) * 8 + y) * ICON + (t & 3) * 8 + x) * 4;
      rgba[p] = col[v][0]; rgba[p + 1] = col[v][1]; rgba[p + 2] = col[v][2]; rgba[p + 3] = 255;
    }
    out.push({ width: ICON, height: ICON, rgba });
  }
  return out;
}

const wrap = (p) => ((p % REEL) + REEL) % REEL;
/** the symbol in reel r's row k (0 top .. 2 bottom) when the reel stands at pos (the ROM shows symbols pos+1 .. pos+3) */
export const symbolAt = (tab, r, pos, k) => tab.reels[r][wrap(pos + 1 + k)];

/** The win of three stopped reels at a bet: { best: the highest outcome (0 none), total: the coins, lines: the indexes of the winning lines } */
export function payout(tab, pos, bet) {
  let best = 0, total = 0; const won = [];
  tab.lines.forEach((l, i) => {
    if (bet < l.bet) return;
    const s = l.cells.map((c) => symbolAt(tab, Math.floor(c / 3), pos[Math.floor(c / 3)], c % 3));
    let o = 0;
    if (s[0] === CHERRY) o = s[1] === CHERRY ? 2 : 1;
    else if (s[0] === s[1] && s[1] === s[2]) o = THREE[s[0]];
    if (!o) return;
    won.push(i); total += tab.payouts[o]; if (o > best) best = o;
  });
  return { best, total, lines: won };
}

/** Whether the outcome `target` can still come with the reels stopped so far (pos[r] a number) and the rest free. */
export function canCome(tab, pos, bet, target) {
  const free = [0, 1, 2].filter((r) => !Number.isInteger(pos[r]));
  const p = pos.slice();
  const go = (i) => {
    if (i === free.length) return payout(tab, p, bet).best === target;
    for (let v = 0; v < REEL; v++) { p[free[i]] = v; if (go(i + 1)) return true; }
    return false;
  };
  return go(0);
}

/** The outcome a spin is drawn for: the first threshold of the machine's row above Random() / 4 (6 when none). */
export function drawOutcome(tab, machine, rnd) {
  const row = tab.odds[machine] || tab.odds[0], v = (rnd() & 0xffff) >> 2;
  let i = 0; while (i < 6 && v >= row[i]) i++;
  return i;
}

/** A new game at machine `machine` with `coins` in the case. */
export function slotStart(machine, coins) {
  const m = Number.isInteger(machine) && machine >= 0 && machine < MACHINES ? machine : 0;
  return { machine: m, coins: Math.max(0, Math.min(MAX_COINS, coins | 0)), bet: 0, phase: coins > 0 ? 'bet' : 'broke', pos: [0, 0, 0], off: [0, 0, 0],
    spin: [false, false, false], stopAt: [null, null, null], reel: 0, target: 0, win: null, owed: 0, t: 0, cur: 0, done: false };
}

function startSpin(G, tab, rnd) {
  if (G.target <= 4) G.target = drawOutcome(tab, G.machine, rnd);
  G.phase = 'spin'; G.reel = 0; G.spin = [true, true, true]; G.stopAt = [null, null, null]; G.win = null; G.t = 0;
}
// the symbols each outcome's first reel looks for (the ROM's 0x1408F4): a cherry, MAGNEMITE or SHELLDER, PIKACHU or PSYDUCK, ROCKET, 7
const LOOKS = Object.freeze([null, [4], [4], [5, 6], [2, 3], [1], [0]]);
/** where reel r stops when A is pressed now: the nearest stop it reaches, slid on 0-4 symbols. The first reel (0x1401F0): a random one of the
 *  slides that show none of the cherries (outcome 0) or one of the outcome's symbols (else), a random slide when none does. The second and third
 *  (0x1403BC, 0x1404B8): the shortest slide from which the outcome can still come (the third: comes), or none at all (4 for a ROCKET or 7) */
function stopReel(G, tab, rnd) {
  const r = G.reel, base = G.off[r] ? wrap(G.pos[r] - 1) : G.pos[r], fixed = [0, 1, 2].map((i) => (i < r ? G.pos[i] : null));
  const ok = [];
  for (let s = 0; s <= SLIDE; s++) {
    const at = wrap(base - s);
    if (r === 0) {
      const seen = [0, 1, 2].map((k) => symbolAt(tab, 0, at, k));
      if (G.target === 0 ? !seen.includes(CHERRY) : seen.some((v) => LOOKS[G.target].includes(v))) ok.push(s);
    } else { const p = fixed.slice(); p[r] = at; if (canCome(tab, p, G.bet, G.target)) ok.push(s); }
  }
  let s;
  if (r === 0) s = ok.length ? ok[rnd() % ok.length] : rnd() % (SLIDE + 1);
  else s = ok.length ? ok[0] : (G.target >= 5 ? SLIDE : 0);
  G.stopAt[r] = wrap(base - s); G.reel++;
}

/** A button: 'a' 'b' 'up' 'down' 'left' 'right' 'start'. -> events [{ type }] */
export function slotPress(G, tab, action, rnd) {
  const ev = [];
  if (!G || G.done) return ev;
  switch (G.phase) {
    case 'bet':
      if (action === 'down' && G.bet < MAX_BET && G.coins > 0) {
        G.bet++; G.coins--; ev.push({ type: 'slotBet', bet: G.bet });
        if (G.bet === MAX_BET || G.coins === 0) { startSpin(G, tab, rnd); ev.push({ type: 'slotSpin' }); }
      } else if (action === 'a' && G.bet > 0) { startSpin(G, tab, rnd); ev.push({ type: 'slotSpin' }); }
      else if (action === 'b') { G.phase = 'quit'; G.cur = 0; }
      else if (action === 'left' || action === 'right') G.phase = 'combos';
      break;
    case 'spin':
      if (action === 'a' && G.reel < 3 && (G.reel === 0 || !G.spin[G.reel - 1])) { stopReel(G, tab, rnd); ev.push({ type: 'slotStop', reel: G.reel - 1 }); }
      break;
    case 'combos':
      if (action === 'a' || action === 'b' || action === 'left' || action === 'right') G.phase = 'bet';
      break;
    case 'quit':
      if (action === 'up' || action === 'down') G.cur ^= 1;
      else if (action === 'a' && G.cur === 0) { G.coins = Math.min(MAX_COINS, G.coins + G.bet); G.bet = 0; G.done = true; ev.push({ type: 'slotEnd' }); }
      else if (action === 'a' || action === 'b') G.phase = 'bet';
      break;
    case 'broke':
      if (action === 'a' || action === 'b') { G.done = true; ev.push({ type: 'slotEnd' }); }
      break;
    default: break;
  }
  return ev;
}

/** One frame. -> events */
export function slotTick(G, tab) {
  const ev = [];
  if (!G || G.done) return ev;
  G.t++;
  if (G.phase === 'spin') {
    for (let r = 0; r < 3; r++) {
      if (!G.spin[r]) continue;
      if (G.stopAt[r] !== null && G.off[r] === 0 && G.pos[r] === G.stopAt[r]) { G.spin[r] = false; continue; }
      G.off[r] += SPEED;
      if (G.off[r] >= ICON) { G.off[r] -= ICON; G.pos[r] = wrap(G.pos[r] - 1); }
    }
    if (G.reel === 3 && !G.spin.some(Boolean)) {
      const w = payout(tab, G.pos, G.bet);
      G.win = w; G.bet = 0; G.t = 0;
      if (w.best) { G.target = 0; G.owed = w.total; G.phase = 'pay'; ev.push({ type: 'slotWin', best: w.best, coins: w.total }); }
      else { G.phase = 'lose'; ev.push({ type: 'slotLose' }); }
    }
  } else if (G.phase === 'pay') {
    if (G.owed > 0 && G.t % PAY_STEP === 0) { G.owed--; if (G.coins < MAX_COINS) G.coins++; }
    if (G.owed <= 0 && G.t >= 32) { G.phase = G.coins > 0 ? 'bet' : 'broke'; G.win = null; }
  } else if (G.phase === 'lose') {
    if (G.t >= 24) { G.phase = G.coins > 0 ? 'bet' : 'broke'; G.win = null; }
  }
  return ev;
}

/** The reel symbols of a zone's ROM, read once: Ultra Violet's (Fire Red's machine) and SoulGold's (the Emerald machine: slots_emer.js). */
export function createSlotArt({ uv = () => null, sg = () => null } = {}) {
  let memo = null, memoSg;
  return {
    icons(kind) {
      if (kind === 'sg') { if (memoSg !== undefined) return memoSg; const rom = sg(); if (!rom) return null; memoSg = slotIconsEmer(rom, SLOT_EMER_ROM.emer); return memoSg; }
      if (kind !== 'uv') return null;
      if (memo) return memo;
      const rom = uv(); if (!rom) return null;
      const T = SLOT_ROM.frlg, tab = readSlots(rom, T);
      memo = tab ? slotIcons(rom, T, tab) : null;
      return memo;
    },
  };
}
