// tools/pokemonTactics_slots_test.mjs -- THE GAME CORNER'S SLOT MACHINES (RULES.md "The slot machines"). Checks, against Ultra Violet's own tables
// and its Celadon Game Corner scripts:
//   the ROM's tables (three reels of 21 symbols, the payouts, six machines' odds, the five lines and the bets that light them, the 22 machine
//   draws) and its seven reel pictures; the win rule (a cherry in the first reel, three of a symbol, every lit line pays); the odds as drawn;
//   a stop slides at most 4 symbols; the live seat: no COIN CASE is the ROM's refusal, "Want to play?" then the game, DOWN bets (the coin
//   leaves the case at once), three coins start the reels, A stops them left to right, the win comes back into the case, RIGHT shows the
//   payouts, B asks "Quit playing?" and YES ends the game and the script; an empty case is the ROM's "Game over!"; a headless run plays none.
//   Screens in out/slots.
//   node tools/pokemonTactics_slots_test.mjs
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics slot machines');
const SHOTS = outDir('slots');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };
const SL = await tmod('slots.js');
const P = await tmod('progress.js');

const G = await buildStoryGame();
if (!G) { console.log('  (no Ultra Violet ROM: the slot machine checks skipped)'); c.finish(); process.exit(0); }
const R = G.regions[ZONE], M = R.storyMode, rom = R.kit.rom;
const T = SL.SLOT_ROM.frlg, tab = SL.readSlots(rom, T);

/* ---- the tables ---- */
c.ok(!!tab, 'the ROM\'s slot tables read');
c.eq(tab.reels.map((r) => r.length), [21, 21, 21], 'three reels of 21 symbols');
c.ok(tab.reels.every((r) => r.includes(0)) && [0, 1, 2, 3, 4, 5, 6].every((s) => tab.reels.some((r) => r.includes(s))), 'every reel carries the 7, and the reels all seven symbols', J(tab.reels));
c.eq(tab.payouts.length, 7, 'seven payouts (none .. the 7)');
c.ok(tab.payouts[6] > tab.payouts[5] && tab.payouts[5] > tab.payouts[4] && tab.payouts[1] > 0, '... rising to the 7', J(tab.payouts));
c.eq(tab.odds.length, 6, 'six machines\' odds');
c.eq(tab.lines.map((l) => l.bet).sort(), [1, 2, 2, 3, 3], 'five lines: one at a coin, three at two, five at three', J(tab.lines));
c.ok(tab.lines.some((l) => J(l.cells) === J([1, 4, 7]) && l.bet === 1), '... the middle row lit by one coin');
const ids = Array.from(rom.subarray(T.ids, T.ids + T.idCount));
c.ok(ids.length === 22 && ids.every((v) => v >= 0 && v < 6), 'special 0x11E draws from 22 machine numbers, each 0..5', J(ids));
const icons = SL.slotIcons(rom, T, tab);
c.eq(icons && icons.length, 7, 'seven reel pictures from the ROM');
c.ok(icons && icons.every((ic) => ic.width === 32 && ic.height === 32 && ic.rgba.some((v, i) => i % 4 === 3 && v)), '... each 32x32 and drawn');

/* ---- the win rule ---- */
const posOf = (r, sym, row) => { const i = tab.reels[r].indexOf(sym); return (i - 1 - row + 42) % 21; };   // the stop that shows sym in that row
const seven = [0, 1, 2].map((r) => posOf(r, 0, 1));
c.eq(SL.payout(tab, seven, 1), { best: 6, total: tab.payouts[6], lines: [tab.lines.findIndex((l) => l.bet === 1)] }, 'three 7s on the middle line at one coin: the 7\'s payout');
const top7 = [0, 1, 2].map((r) => posOf(r, 0, 0));
c.eq(SL.payout(tab, top7, 1).best, 0, 'three 7s on the top line at one coin: nothing (the line is not lit)');
c.eq(SL.payout(tab, top7, 2).best, 6, '... at two coins: the 7');
const ch = [posOf(0, 4, 1), posOf(1, 0, 1), posOf(2, 1, 1)];
c.eq(SL.payout(tab, ch, 1).total, tab.payouts[1], 'a cherry in the first reel\'s lit row pays one cherry\'s coins');
c.ok(SL.symbolAt(tab, 0, 0, 0) === tab.reels[0][1], 'a reel at its stop shows the symbols after it (the ROM\'s pos + 1)');

/* ---- the odds ---- */
let seed = 99; const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed >>> 16; };
const n = [0, 0, 0, 0, 0, 0, 0]; for (let i = 0; i < 16384; i++) n[SL.drawOutcome(tab, 0, rnd)]++;
const want = tab.odds[0].map((v, i) => v - (i ? tab.odds[0][i - 1] : 0));
c.ok(want.every((w, i) => Math.abs(n[i] - w) < 220), 'machine 0\'s outcomes come at the ROM\'s rates', J({ n, want }));

/* ---- a game, by the module ---- */
{
  const g = SL.slotStart(0, 10);
  SL.slotPress(g, tab, 'down', rnd);
  c.eq([g.bet, g.coins, g.phase], [1, 9, 'bet'], 'DOWN bets a coin: it leaves the case at once');
  SL.slotPress(g, tab, 'down', rnd); SL.slotPress(g, tab, 'down', rnd);
  c.eq([g.bet, g.coins, g.phase], [3, 7, 'spin'], 'the third coin starts the reels');
  const before = g.pos.slice(); SL.slotTick(g, tab);
  const offs = g.off.slice();
  SL.slotPress(g, tab, 'a', rnd);
  const stop0 = g.stopAt[0], base = offs[0] ? (before[0] + 20) % 21 : before[0];
  c.ok(stop0 !== null && [0, 1, 2, 3, 4].map((s) => (base - s + 21) % 21).includes(stop0), 'A stops the first reel within 4 symbols of where it was', J({ base, stop0 }));
  for (let i = 0; i < 400 && g.phase === 'spin'; i++) { SL.slotTick(g, tab); if (g.reel < 3 && !g.spin[g.reel - 1]) SL.slotPress(g, tab, 'a', rnd); }
  c.ok(g.phase === 'pay' || g.phase === 'lose', 'the three reels stop and the spin is judged', g.phase);
  const won = g.win ? g.win.best : 0, paid = SL.payout(tab, g.pos, 3).total;
  for (let i = 0; i < 2000 && (g.phase === 'pay' || g.phase === 'lose'); i++) SL.slotTick(g, tab);
  c.eq(g.coins, 7 + paid, 'the win comes back into the case', J({ won, paid }));
}

/* ---- the live seat (Celadon Game Corner, map 10.14: the machine at 5,6, played from its west: the ROM's bg event faces east) ---- */
const d = makeDriver(G, 21, ZONE, { enc: 'off' });
d.newGame(); d.tick(30);
if (!d.c.run) d.c.run = { starter: 1, roster: [], cleared: 0, at: '', bag: {}, region: ZONE };
d.c.run.roster = [P.newMember(R.pack, 1, 10)];
const S = () => M.state(d.c);
function enter(g, nn, x, y, dir = 'up') {
  d.c.ow = M.town.enter(S(), { map: { group: g, num: nn }, x, y, dir }, { area: null, fadeIn: false }); d.c.owMenu = null;
  for (let i = 0; i < 60 && d.c.ow.fade && d.c.ow.fade.level; i++) d.tick();
}
/** A at the machine: every line, the yes / no answered YES, until the game opens or the script ends */
function sit() {
  const lines = [];
  d.press('a');
  for (let k = 0; k < 200; k++) {
    d.tick(10);
    const v = d.view();
    if (v.owSlots) return { lines, v };
    if (v.ow && v.ow.msg && v.ow.msg.screen) { const ln = v.ow.msg.screen.lines.join(' ').trim(); if (ln && lines[lines.length - 1] !== ln) lines.push(ln); }
    if (v.ow && v.ow.choice) { d.press('a'); continue; }
    if (!d.c.ow.vm || (d.c.ow.vm.done && !d.c.ow.vm.wait && !d.c.ow.msg)) break;
    d.press('a');
  }
  return { lines, v: null };
}
enter(10, 14, 4, 6, 'right');
const none = sit();
c.ok(none.lines.some((l) => l.includes('COIN CASE')) && !none.v, 'no COIN CASE: the ROM\'s refusal, no game', J(none.lines));
S().flags[0x243] = 1; S().coins = 30;
enter(10, 14, 4, 6, 'right');
const seat = sit();
c.ok(seat.lines.some((l) => l.includes('slot machine')), 'the seat\'s ROM line ("A slot machine! Want to play?")', J(seat.lines));
c.ok(!!seat.v, 'YES: the slot machine opens');
if (seat.v) {
  const V = seat.v.owSlots;
  c.eq([V.coins, V.bet, V.phase], [30, 0, 'bet'], 'the case\'s 30 coins, no bet yet');
  c.eq(V.help.map((p) => p.text), ['COMBOS', 'WAGER', 'STOP', 'EXIT'], 'the controls bar: the ROM\'s words', J(V.help));
  c.eq(V.help.map((p) => p.key), [0x0b, 0x07, 0x00, 0x01], '... after the ROM\'s button pictures (LEFT/RIGHT, DOWN, A, B)');
  c.ok(V.words.coins === 'COINS' && V.words.quit.length > 0 && V.words.broke.includes('COINS'), 'the ROM\'s words: COINS, the quit question, the empty case', J(V.words));
  png(d.render(), 'seat');
  d.press('down'); d.tick(1);
  c.eq([d.view().owSlots.bet, S().coins], [1, 29], 'DOWN: a coin bet, gone from the COIN CASE at once');
  d.press('down'); d.press('down'); d.tick(3);
  c.eq(d.view().owSlots.phase, 'spin', 'the third coin: the reels spin');
  png(d.render(), 'spin');
  for (let r = 0; r < 3; r++) { d.tick(9); d.press('a'); for (let i = 0; i < 40 && d.c.owSlots && d.c.owSlots.spin[r]; i++) d.tick(1); }
  const W = d.c.owSlots.win, pos = d.c.owSlots.pos.slice();
  c.ok(['pay', 'lose'].includes(d.c.owSlots.phase), 'A three times: the reels stop, left to right', d.c.owSlots.phase);
  png(d.render(), 'stopped');
  d.tick(1200);
  c.eq(S().coins, 27 + SL.payout(tab, pos, 3).total, 'the case after the spin: 27 and the win', J({ W, pos }));
  d.press('right'); d.tick(2);
  c.eq(d.view().owSlots.phase, 'combos', 'RIGHT: the payouts');
  png(d.render(), 'combos');
  d.press('b'); d.tick(2); d.press('b'); d.tick(2);
  c.eq(d.view().owSlots.phase, 'quit', 'B: "Quit playing?"');
  png(d.render(), 'quit');
  const kept = S().coins;
  d.press('a'); d.tick(30);
  c.ok(!d.view().owSlots, 'YES: the game ends');
  for (let i = 0; i < 40 && d.c.ow.vm && !d.c.ow.vm.done; i++) d.tick(5);
  c.ok(!d.c.ow.vm || d.c.ow.vm.done, '... and the script after it (releaseall, end)');
  c.eq(S().coins, kept, 'the COIN CASE keeps what the game left');
  // an empty case: the ROM's "Game over!"
  S().coins = 1;
  enter(10, 14, 4, 6, 'right');
  const last = sit();
  if (last.v) {
    d.press('down'); d.tick(3);
    for (let r = 0; r < 3; r++) { d.tick(9); d.press('a'); for (let i = 0; i < 40 && d.c.owSlots && d.c.owSlots.spin[r]; i++) d.tick(1); }
    d.tick(1200);
    const v = d.view().owSlots;
    if (S().coins | 0) c.ok(v && v.phase === 'bet', 'one coin that won: the game goes on', J(v && v.phase));
    else { c.eq(v && v.phase, 'broke', 'the last coin lost: the ROM\'s "You\'ve run out of COINS. Game over!"'); png(d.render(), 'broke'); d.press('a'); d.tick(30); c.ok(!d.view().owSlots, '... A ends the game'); }
  } else c.ok(false, 'the seat opens with one coin');
}

/* ---- a headless run (settling the story) plays no slots ---- */
{
  const S2 = JSON.parse(JSON.stringify(S())); S2.coins = 30;
  const ow = M.town.enter(S2, { map: { group: 10, num: 14 }, x: 4, y: 6, dir: 'right' }, { area: null, fadeIn: false });
  const r = M.town.runHeadless(ow, S2, 0x16c9bc, {}, (w) => (w.choice === 'yesno' ? 1 : w.def | 0));
  c.ok(r.stop !== 'loop' && !ow.slots, 'a headless run: the script runs past playslotmachine', J(r));
  c.eq(S2.coins, 30, '... no coin spent');
}
c.finish();
