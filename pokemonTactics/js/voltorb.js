// pokemonTactics/js/voltorb.js -- (vflip) VOLTORB FLIP: SoulGold's Goldenrod Game Corner table (RULES.md "Voltorb Flip"). Read from the ROM (the hack's
// port of the HGSS game, special 0x08 -> 0x0815BCAD, the board code at 0x0821C... / 0x08226xxx):
//
//   the script (0x2DE42C)  COIN CASE (item 0x2D0) checked; 50 coins taken; VAR 0x410E = 0; special 0x08; VAR_RESULT 0: "Too bad. Try again soon!" and
//                          0x410E = 0; 1: "You've made {N} Coins. Keep going?" YES: special 0x08 again, NO: addcoins 0x410E, 0x410E = 0, 0x410C = 0
//   the level              VAR 0x410C (0 and 1 both play level 1, 8 and up level 8: 0x226EAA); a board cleared adds one to the VAR (0x22682A);
//                          a Voltorb flipped or B sets it to 0
//   the board (0x226E94)   config = (Random() >> 16) % 5; the table at 0x08F2C96C holds 8 levels x 5 configs x 4 bytes (2s, 3s, Voltorbs, 0); the
//                          Voltorbs are placed first, then the 2s, then the 3s, each on a cell (Random() >> 16) % 25 drawn again while it is taken;
//                          the rest are 1s. A cell's low nibble: 0 = 1, 1 = 2, 2 = 3, 3 = Voltorb; 0x10 = turned over; 0x20 / 0x40 / 0x80 and
//                          byte 1 bit 0 = the four memo marks
//   the hints (0x226070)   each row and column: the sum of its cards that are not Voltorbs, and its Voltorb count
//   a flip (0x2268BA)      a 1: the round's coins become 1 when they are 0; a 2 / 3: 2 / 3 when 0, else doubled / tripled; the screen shows the
//                          session's coins (0x410E as the board began) + the round's, 9,999 at most; a Voltorb: VAR_RESULT 0, level 0, the round
//                          and the session lost
//   cleared (0x2265EA)     no 2 or 3 left face down: VAR_RESULT 1, level + 1, 0x410E = what the screen shows
//   the buttons (0x2265EA) the D-pad moves the cursor, A uses the mode (0: turn the card over; 1..4: toggle a memo mark), L / R step the mode down /
//                          up (0..4), B ends the game as a Voltorb does
//
// Pure ES module: no DOM, no clock, no storage. rand() is the caller's Random() (a 32-bit number).

export const VFLIP_ROM = Object.freeze({
  emer: Object.freeze({
    special: 0x08, gSpecials: 0x2cfab4, code: 0x15bcac,
    boards: 0xf2c96c, levels: 8, configs: 5,
    vars: Object.freeze({ level: 0x410c, won: 0x410e }),
    cap: 9999,
    cost: 50,
  }),
});
export const VOLTORB = 3;                // a cell's code for a Voltorb (0, 1, 2: the cards 1, 2, 3)
export const MODES = 5;                  // 0: turn over; 1..4: the memo marks
const u32 = (rom, o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0;

/** gSpecials[8] is the game's routine and the table's first level is HGSS's (a ROM that differs plays none of this) */
export function vflipOk(rom, T) {
  if (!rom || !T || rom.length < T.boards + 4 * T.levels * T.configs) return false;
  if (u32(rom, T.gSpecials + 4 * T.special) !== ((0x08000000 | T.code | 1) >>> 0)) return false;
  return boardTable(rom, T)[0].every((b) => b.twos + b.threes + b.voltorbs <= 25);
}
/** the 8 x 5 board configs: { twos, threes, voltorbs } */
export function boardTable(rom, T) {
  return Array.from({ length: T.levels }, (_l, lv) => Array.from({ length: T.configs }, (_c, k) => {
    const o = T.boards + 4 * (lv * T.configs + k);
    return { twos: rom[o], threes: rom[o + 1], voltorbs: rom[o + 2] };
  }));
}
/** the level a board is dealt at (VAR 0x410C: 0 plays as 1, 8 at most) -> 1..8 */
export function levelOf(v) { return Math.max(1, Math.min(8, v | 0)); }
/** deal a board: -> { level, config, cells[25] (codes) } */
export function deal(table, level, rand) {
  const lv = levelOf(level), config = (rand() >>> 16) % 5, b = table[lv - 1][config];
  const cells = new Array(25).fill(0);
  const place = (n, code) => { for (let k = 0; k < n; k++) { let i; do i = (rand() >>> 16) % 25; while (cells[i]); cells[i] = code; } };
  place(b.voltorbs, VOLTORB); place(b.twos, 1); place(b.threes, 2);
  return { level: lv, config, cells };
}
/** each row's and column's hint: { sum (the cards that are not Voltorbs), volt (the Voltorbs) } */
export function hints(cells) {
  const one = (ix) => ({ sum: ix.reduce((s, i) => s + (cells[i] === VOLTORB ? 0 : cells[i] + 1), 0), volt: ix.filter((i) => cells[i] === VOLTORB).length });
  const R = [0, 1, 2, 3, 4];
  return { rows: R.map((r) => one(R.map((c) => r * 5 + c))), cols: R.map((c) => one(R.map((r) => r * 5 + c))) };
}
/** a game: the board, the session's coins it started with (VAR 0x410E) */
export function vflipStart(board, total, levelVar = 0) {
  return { level: board.level, levelVar: levelVar & 0xffff, cells: board.cells.slice(), open: new Array(25).fill(0), memo: Array.from({ length: 25 }, () => [0, 0, 0, 0]),
    x: 0, y: 0, mode: 0, total: total | 0, round: 0, shown: 0, t: 0, phase: 'play', result: null, hit: -1 };
}
const CAP = VFLIP_ROM.emer.cap;
/** turn the card at i over (the ROM's scoring) */
function flip(G, i) {
  G.open[i] = 1;
  const v = G.cells[i];
  if (v === VOLTORB) { G.round = 0; G.shown = G.total; G.hit = i; G.phase = 'boom'; G.t = 0; return 'voltorb'; }
  const m = v + 1;
  G.round = G.round === 0 ? m : m === 1 ? G.round : G.round * m;
  G.shown = Math.min(CAP, G.total + G.round);
  if (!G.cells.some((c, k) => (c === 1 || c === 2) && !G.open[k])) { G.phase = 'clear'; G.t = 0; }
  return 'card';
}
/** a press -> the events (flip, memo, mode, move, quit) */
export function vflipPress(G, action) {
  if (G.phase !== 'play') {
    if ((G.phase === 'boom' || G.phase === 'clear') && G.t >= 30 && (action === 'a' || action === 'b')) end(G);
    return [];
  }
  const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[action];
  if (d) { G.x = (G.x + d[0] + 5) % 5; G.y = (G.y + d[1] + 5) % 5; return [{ type: 'vflipMove' }]; }
  if (action === 'select') { G.mode = (G.mode + 1) % MODES; return [{ type: 'vflipMode', mode: G.mode }]; }   // site choice: SELECT steps round the modes (a pad without L / R)
  if (action === 'l' || action === 'r') { const m = G.mode + (action === 'r' ? 1 : -1); if (m < 0 || m >= MODES) return []; G.mode = m; return [{ type: 'vflipMode', mode: m }]; }
  if (action === 'b') { G.phase = 'quit'; end(G); return [{ type: 'vflipQuit' }]; }
  if (action !== 'a') return [];
  const i = G.y * 5 + G.x;
  if (G.open[i]) return [];
  if (G.mode > 0) { G.memo[i][G.mode - 1] ^= 1; return [{ type: 'vflipMemo', cell: i, mark: G.mode - 1 }]; }
  return [{ type: 'vflipFlip', cell: i, what: flip(G, i) }];
}
export function vflipTick(G) { G.t++; if ((G.phase === 'boom' || G.phase === 'clear') && G.t >= 90) end(G); }   // site choice: the board shows a moment, then the script goes on
/** the game over: VAR_RESULT (1: cleared), the level, the session's coins -> G.result */
function end(G) {
  const won = G.phase === 'clear';
  G.result = { result: won ? 1 : 0, level: won ? (G.levelVar + 1) & 0xffff : 0, won: won ? G.shown : 0 };
  G.phase = 'done';
}
