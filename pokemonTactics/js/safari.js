// pokemonTactics/js/safari.js -- THE SAFARI ZONE (RULES.md "The Safari Zone"): Ultra Violet's SAFARI GAME as the ROM plays it. The entrance's own
// script takes the $500 and calls EnterSafariMode (30 SAFARI BALLS, 600 steps); every step in the zone counts down; a wild Pokemon met there is the
// ROM's safari battle -- BALL, BAIT, ROCK, RUN -- not a battle on the board; the PA calls the player out when the steps or the balls run out.
// CORE module: pure, no DOM, no clock, no storage, no randomness of its own (the draws are handed in). NOTHING ROM-DERIVED IS WRITTEN HERE but
// addresses, layouts and the rules read from the ROM's code (each below with where it was read).
//
//   SAFARI_ROM.frlg                      the addresses (Ultra Violet, a FireRed US 1.0 hack)
//   safariRates(rom, T, species)         -> { catchRate, fleeRate } the species' gBaseStats bytes (+8 catch rate, +0x18 safari flee rate)
//   safariStart({ species, level, balls, catchRate, fleeRate })   -> the battle's state G (phase 'menu')
//   fleePct(G)                           -> the percentage the wild Pokemon flees with this turn (the AI's if_random_safari_flee)
//   safariTurn(G, action, rnd)           action 'ball' | 'bait' | 'rock' | 'run': one turn -> G.queue (the lines to show) and G.result when it ends
//   safariPress(G, action, rnd)          the buttons: the menu (a 2x2 grid), A / B through the lines
//   safariTick(G)                        the frames a ball's wobble takes
//
// THE RULES, read from the ROM's code (Thumb, file offsets):
//   - the battle's start (0x0125A2): catch factor = catchRate * 100 / 1275, escape factor = fleeRate * 100 / 1275 (at least 2); the bait and rock
//     counters 0.
//   - ROCK (0x016BC0): the "angry" counter += Random() % 5 + 2 (at most 6), the "eating" counter = 0, catch factor x2 (at most 20).
//   - BAIT (0x016B20): "eating" += Random() % 5 + 2 (at most 6), "angry" = 0, catch factor / 2 (at least 3).
//   - BALL (0x016AC0): one SAFARI BALL is used; the throw's catch rate is catch factor * 1275 / 100 (Cmd_handleballthrow), the SAFARI BALL x1.5,
//     the Pokemon at full HP with no status: the Gen III shake checks (catch.js).
//   - the wild Pokemon's turn (0x0169E8, HandleAction_WatchesCarefully): angry > 0: one less, and at 0 the catch factor is the species' again
//     ("watching carefully"), else "angry"; else eating > 0: one less, "eating" while it is still above 0; else "watching carefully".
//   - its flight (0x0C91B4, the AI's if_random_safari_flee, decided when the turn's actions are chosen): rate = angry ? min(2 * escape, 20) :
//     eating ? max(escape / 4, 1) : escape; it flees when Random() % 100 < 5 * rate.
//   - the turn's order: the player's throw, then the wild Pokemon (pokefirered SetActionsAndBattlersTurnOrder takes the safari's battlers in order:
//     INFERRED from the decomp). The last ball missing ends the battle ("You're out of SAFARI BALLS! Game over!"; INFERRED, the outcome
//     B_OUTCOME_NO_SAFARI_BALLS the field reads at 0x0A0F68).

import { catchOdds, shakeY, BALL, ballMul } from './catch.js';

export const SAFARI_ROM = Object.freeze({
  frlg: Object.freeze({
    // gSpecials 0x15FD60: entry 0xCD = 0x0A0EC4 (EnterSafariMode: the game stat, the safari flag, 30 balls at 0x2039994, 600 steps at 0x2039996),
    // 0xCE = 0x0A0EEC (ExitSafariMode). 0x130: the entrance asks it when the party is full (VAR_RESULT 1 = a PC box has room)
    enter: 0xcd, exit: 0xce, boxRoom: 0x130, balls: 30, steps: 600,
    stats: 0x254784, statSize: 28, rateAt: 8, fleeAt: 0x18,                 // gBaseStats (the battle start's literal pool, 0x012754)
    ballItem: 5,                                                            // ITEM_SAFARI_BALL (FireRed's item order: MASTER 1 .. SAFARI 5)
    // the field's scripts: the steps run out (SafariZoneTakeStep 0x0A0F0C -> 0x1BFBC5), the balls run out in a battle (CB2_EndSafariBattle
    // 0x0A0F4C: B_OUTCOME_NO_SAFARI_BALLS -> 0x1BFB87; the last ball caught its Pokemon -> 0x1BFBD7 "You are out of SAFARI BALLS!")
    timeUp: 0x1bfbc5, noBalls: 0x1bfb87, lastBall: 0x1bfbd7,
    noBallsWarp: 0x1bfb8f,   // that script's setwarp (11.0, warp 0xFF, 4,1): the field's own code then warps there (CB2_EndSafariBattle)
    // the battle's lines (gBattleStringsTable's strings) and their buffer codes: 0x23 the player, 6 the wild Pokemon, 0 (BUFF1) the wild
    // Pokemon in "Wild ... fled!", 0x16 the item
    text: Object.freeze({ what: 0x3fe6e6, used: 0x3fd650, rock: 0x3fd1df, bait: 0x3fd1fa, watch: 0x3fd218, angry: 0x3fd232, eating: 0x3fd23f,
      fled: 0x3fccd2, away: 0x3fcc8a, over: 0x3fd24d, gotcha: 0x3fd7a2, dex: 0x3fd82b,
      broke: Object.freeze([0x3fd718, 0x3fd738, 0x3fd757, 0x3fd76d]),
      menu: 0x3fe747, balls: 0x3fe80c, left: 0x3fe81c, startBox: 0x4162a9 }),
    buf: Object.freeze({ player: 0x23, mon: 6, one: 0, item: 0x16 }),
  }),
});

export const ACTIONS = Object.freeze(['ball', 'bait', 'rock', 'run']);   // the menu's order: BALL BAIT / ROCK RUN
export const MAX_COUNTER = 6, MAX_CATCH = 20, MIN_CATCH = 3;
/** frames a wobble of the ball takes (site choice: the ROM's ball animation is not drawn; its pause is) */
export const WOBBLE = 24;

const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/** does the ROM look like the one the addresses were read from (the specials table's two entries) */
export function safariOk(rom, T) {
  if (!rom || !T) return false;
  try { return u32(rom, 0x15fd60 + 4 * T.enter) === 0x080a0ec5 && u32(rom, 0x15fd60 + 4 * T.exit) === 0x080a0eed; } catch (_e) { return false; }
}
export function safariRates(rom, T, species) {
  const o = T.stats + T.statSize * (species | 0);
  if (!(species > 0) || o + T.statSize > rom.length) return { catchRate: 0, fleeRate: 0 };
  return { catchRate: rom[o + T.rateAt], fleeRate: rom[o + T.fleeAt] };
}
/** the out-of-balls script's setwarp: { group, num, warpId, x, y } (the command's bytes: op, group, num, warp, x u16, y u16) */
export function noBallsWarp(rom, T) {
  const a = T.noBallsWarp;
  if (!(a > 0 && a + 8 < rom.length)) return null;
  return { group: rom[a + 1], num: rom[a + 2], warpId: rom[a + 3], x: rom[a + 4] | (rom[a + 5] << 8), y: rom[a + 6] | (rom[a + 7] << 8) };
}
const factor = (n) => Math.floor(((n | 0) * 100) / 1275);

export function safariStart({ species, level, balls, catchRate, fleeRate }) {
  return { species, level, balls: balls | 0, catchRate: catchRate | 0, catchF: factor(catchRate), escF: Math.max(2, factor(fleeRate)), angry: 0, eating: 0,
    phase: 'menu', cur: 0, queue: [], result: null, shakes: -1, wob: 0, turn: 0, caught: false };
}
export function fleePct(G) {
  let r;
  if (G.angry) r = Math.min((G.escF * 2) & 0xff, 20);
  else if (G.eating) r = Math.max(G.escF >> 2, 1);
  else r = G.escF;
  return (r * 5) & 0xff;
}
/** the throw's odds (catch.js): the safari catch rate, the SAFARI BALL, full HP, no status */
export function throwOdds(G) {
  const rate = Math.floor((G.catchF * 1275) / 100);
  return catchOdds({ rate, maxHp: 1, hp: 1, mul: ballMul(BALL.SAFARI) });
}
/**
 * One turn. rnd() -> an unsigned 16-bit draw (the ROM's Random()). Lines are { t: text key, wob?: shakes } (story_mode.js turns the keys into the
 * ROM's lines). G.result: 'caught' | 'fled' | 'ran' | 'noBalls'.
 */
export function safariTurn(G, action, rnd) {
  const Q = [];
  G.turn++;
  const flees = (rnd() % 100) < fleePct(G);          // the AI decides when the actions are chosen, before the throw
  if (action === 'run') { Q.push({ t: 'away' }); G.result = 'ran'; G.queue = Q; return G; }
  if (action === 'ball') {
    if (G.balls <= 0) { G.queue = []; return G; }
    G.balls--;
    Q.push({ t: 'used' });
    const odds = throwOdds(G);
    let shakes = 0;
    if (odds > 254) shakes = 4;
    else { const Y = shakeY(odds); while (shakes < 4 && rnd() < Y) shakes++; }
    G.shakes = shakes;
    if (shakes === 4) { Q.push({ t: 'throw', wob: 3 }, { t: 'gotcha' }); G.result = 'caught'; G.caught = true; G.queue = Q; return G; }
    Q.push({ t: 'throw', wob: Math.min(shakes, 3) }, { t: 'broke', k: shakes });
    if (G.balls <= 0) { Q.push({ t: 'over' }); G.result = 'noBalls'; G.queue = Q; return G; }
  } else if (action === 'bait') {
    Q.push({ t: 'bait' });
    G.eating = Math.min(MAX_COUNTER, G.eating + (rnd() % 5) + 2); G.angry = 0;
    G.catchF = Math.max(MIN_CATCH, G.catchF >> 1);
  } else if (action === 'rock') {
    Q.push({ t: 'rock' });
    G.angry = Math.min(MAX_COUNTER, G.angry + (rnd() % 5) + 2); G.eating = 0;
    G.catchF = Math.min(MAX_CATCH, (G.catchF << 1) & 0xff);
  } else { G.queue = []; return G; }
  // the wild Pokemon's turn
  if (flees) { Q.push({ t: 'fled' }); G.result = 'fled'; G.queue = Q; return G; }
  let t = 'watch';
  if (G.angry) { G.angry--; if (G.angry === 0) G.catchF = factor(G.catchRate); else t = 'angry'; }
  else if (G.eating) { G.eating--; if (G.eating) t = 'eating'; }
  Q.push({ t });
  G.queue = Q;
  return G;
}
/** the buttons: the menu, then A (or B) through the turn's lines; returns G (G.phase 'done' once the result's last line is read) */
export function safariPress(G, action, rnd) {
  if (G.phase === 'menu') {
    const c = G.cur, col = c & 1, row = c >> 1;
    if (action === 'left' || action === 'right') { G.cur = row * 2 + (1 - col); return G; }
    if (action === 'up' || action === 'down') { G.cur = (1 - row) * 2 + col; return G; }
    if (action === 'a') {
      const act = ACTIONS[G.cur];
      safariTurn(G, act, rnd);
      if (G.queue.length) { G.phase = 'msg'; G.wob = 0; }
    }
    return G;
  }
  if (G.phase === 'msg') {
    const l = G.queue[0];
    if (!l || l.t === 'throw') return G;                // the ball's wobbles run on the clock
    if (action !== 'a' && action !== 'b') return G;
    next(G);
  }
  return G;
}
function next(G) {
  G.queue.shift();
  G.wob = 0;
  if (G.queue.length) return;
  G.phase = G.result ? 'done' : 'menu';
}
export function safariTick(G) {
  if (G.phase !== 'msg') return G;
  const l = G.queue[0];
  if (l && l.t === 'throw') { G.wob++; if (G.wob >= WOBBLE * (l.wob + 1)) next(G); }
  return G;
}
/** the menu's four words and the balls box's two lines, from the ROM's strings (their control codes dropped; FC 13 = the next column) */
export function menuWords(rom, addr, decodeText, extLen) {
  const out = [['']], line = () => out[out.length - 1];
  let i = addr;
  for (let n = 0; n < 200 && rom[i] !== 0xff; n++) {
    const b = rom[i];
    if (b === 0xfe) { out.push(['']); i++; continue; }
    if (b === 0xfc) { const k = rom[i + 1]; if (k === 0x13) line().push(''); i += 1 + ((extLen && extLen[k]) || 1); continue; }   // extLen: the code and its arguments
    if (b === 0xfd) { i += 2; continue; }
    const s = decodeText(Uint8Array.from([b, 0xff]));
    line()[line().length - 1] += s; i++;
  }
  return out.map((l) => l.map((w) => w.trim()).filter(Boolean));
}
