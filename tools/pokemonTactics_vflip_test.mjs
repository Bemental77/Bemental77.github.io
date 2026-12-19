// tools/pokemonTactics_vflip_test.mjs -- VOLTORB FLIP (RULES.md "Voltorb Flip"). Checks, against SoulGold's own code and scripts: the module (gSpecials'
//   entry, the 8 x 5 board table, the deal, the hints, the scoring, the level, the memo marks and the modes); the live game: the Goldenrod Game Corner
//   table's own script takes 50 coins and starts a board; every 2 and 3 turned over clears it ("You've made N Coins. Keep going?"): NO pays the
//   coins into the COIN CASE and sets the level back, YES deals the next board one level up; a Voltorb ends it ("Too bad. Try again soon!") with
//   nothing paid. A screen in out/vflip.
//   node tools/pokemonTactics_vflip_test.mjs
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, JOHTO } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics voltorb flip');
const SHOTS = outDir('vflip');
const VF = await tmod('voltorb.js');
const P = await tmod('progress.js');
const { OPS_EMER } = await tmod('script_ops_emer.js');

const G = await buildJohtoGame();
if (!G) { console.log('  (no SoulGold ROM: the Voltorb Flip checks skipped)'); c.finish(); process.exit(0); }
const R = G.regions[JOHTO], M = R.storyMode, rom = R.kit.rom, T = VF.VFLIP_ROM.emer;

/* ---- the module ---- */
c.ok(VF.vflipOk(rom, T), 'gSpecials 0x08 is the game\'s routine; the board table reads');
c.eq(OPS_EMER.specials[0x08], 'voltorbFlip', 'special 0x08 by meaning');
const tab = VF.boardTable(rom, T);
const trip = (b) => [b.twos, b.threes, b.voltorbs];
c.eq(tab[0].map(trip), [[3, 1, 6], [0, 3, 6], [5, 0, 6], [2, 2, 6], [4, 1, 6]], 'level 1\'s five boards (2s, 3s, Voltorbs: 0x08F2C96C)');
c.ok(tab.length === 8 && tab.every((l) => l.length === 5 && l.every((b) => b.twos + b.threes + b.voltorbs <= 25 && b.voltorbs >= 6)), 'eight levels of five boards', J(tab[7].map(trip)));
c.eq([VF.levelOf(0), VF.levelOf(1), VF.levelOf(2), VF.levelOf(8), VF.levelOf(12)], [1, 1, 2, 8, 8], 'VAR 0x410C: 0 and 1 play level 1, 8 and up level 8');
const seq = (...v) => { let i = 0; return () => v[Math.min(i++, v.length - 1)] << 16; };
{
  let x = 7; const rnd = () => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return x; };
  const b = VF.deal(tab, 3, rnd), cnt = (k) => b.cells.filter((v) => v === k).length, conf = tab[2][b.config];
  c.eq([cnt(3), cnt(1), cnt(2), cnt(0)], [conf.voltorbs, conf.twos, conf.threes, 25 - conf.voltorbs - conf.twos - conf.threes], 'a deal places the config\'s Voltorbs, 2s and 3s; the rest are 1s');
  const b2 = VF.deal(tab, 1, seq(2, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12));
  c.eq([b2.config, b2.cells.slice(0, 13).join('')], [2, '3333331111100'], 'the config, then the Voltorbs first, then the 2s, a taken cell drawn again (ROM order)');
}
const cells = [3, 0, 1, 2, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3];
const hn = VF.hints(cells);
c.eq([hn.rows[0], hn.cols[0], hn.rows[4]], [{ sum: 7, volt: 1 }, { sum: 5, volt: 1 }, { sum: 4, volt: 1 }], 'the hints: a row\'s and a column\'s points without the Voltorbs, and its Voltorbs');
{
  const g = VF.vflipStart({ level: 1, cells }, 100, 1);
  VF.vflipPress(g, 'right'); VF.vflipPress(g, 'a');
  c.eq([g.round, g.shown], [1, 101], 'a 1 first: the round is 1, the screen the session\'s 100 + 1');
  VF.vflipPress(g, 'right'); VF.vflipPress(g, 'a');
  c.eq([g.round, g.shown], [2, 102], 'a 2: doubled');
  VF.vflipPress(g, 'right'); VF.vflipPress(g, 'a');
  c.eq([g.round, g.shown, g.phase], [6, 106, 'play'], 'a 3: tripled');
  VF.vflipPress(g, 'down'); VF.vflipPress(g, 'left'); VF.vflipPress(g, 'left'); VF.vflipPress(g, 'left'); VF.vflipPress(g, 'down');
  VF.vflipPress(g, 'r'); VF.vflipPress(g, 'a');
  c.eq([g.mode, g.memo[10][0], g.open[10]], [1, 1, 0], 'R: the first memo mode; A marks the card without turning it');
  VF.vflipPress(g, 'a'); c.eq(g.memo[10][0], 0, 'A again: the mark off');
  VF.vflipPress(g, 'l'); VF.vflipPress(g, 'l'); c.eq(g.mode, 0, 'L: back to turning over (not below it)');
  VF.vflipPress(g, 'a');
  c.eq([g.round, g.phase], [12, 'clear'], 'the last 2: cleared');
  for (let i = 0; i < 30; i++) VF.vflipTick(g);
  VF.vflipPress(g, 'a');
  c.eq(g.result, { result: 1, level: 2, won: 112 }, 'cleared: VAR_RESULT 1, the level one up, the session\'s coins what the screen shows');
}
{
  const g = VF.vflipStart({ level: 1, cells }, 100, 4);
  VF.vflipPress(g, 'a');
  c.eq([g.phase, g.shown], ['boom', 100], 'a Voltorb: the round lost');
  for (let i = 0; i < 90; i++) VF.vflipTick(g);
  c.eq(g.result, { result: 0, level: 0, won: 0 }, 'then VAR_RESULT 0, the level 0, nothing won');
  const g2 = VF.vflipStart({ level: 1, cells }, 100, 4);
  VF.vflipPress(g2, 'b');
  c.eq(g2.result, { result: 0, level: 0, won: 0 }, 'B: as a Voltorb');
  const g3 = VF.vflipStart({ level: 1, cells: cells.map((v, i) => (i < 9 ? 2 : i === 24 ? 3 : 0)) }, 9990, 0);
  for (let k = 0; k < 9; k++) { g3.x = k % 5; g3.y = Math.floor(k / 5); VF.vflipPress(g3, 'a'); }
  c.eq(g3.shown, 9999, 'the screen\'s coins: 9,999 at most');
  const g4 = VF.vflipStart({ level: 1, cells }, 0, 0);
  for (let k = 0; k < 6; k++) VF.vflipPress(g4, 'select');
  c.eq(g4.mode, 1, 'SELECT steps round the five modes');
}

/* ---- the live game ---- */
const COIN_CASE = String(0x2d0), LVAR = T.vars.level, WVAR = T.vars.won;
function atTable(seed, coins, level = 0) {
  const d = makeDriver(G, seed, JOHTO, { enc: 'off' });
  d.newGame(); d.tick(30); d.c.hour = 12;
  if (!d.c.run) d.c.run = { starter: 1, roster: [], cleared: 0, at: '', bag: {}, region: JOHTO };
  d.c.run.roster = [P.newMember(R.pack, 155, 20)];
  const S = M.state(d.c);
  S.items = { ...(S.items || {}), [COIN_CASE]: 1 }; S.coins = coins;
  if (level) S.vars[LVAR] = level; else delete S.vars[LVAR];
  d.c.ow = M.town.enter(S, { map: { group: 5, num: 34 }, x: 21, y: 9, dir: 'up' }, { area: null, fadeIn: false }); d.c.owMenu = null;
  for (let i = 0; i < 60 && d.c.ow.fade && d.c.ow.fade.level; i++) d.tick();
  return d;
}
const St = (d) => M.state(d.c);
/** A through the boxes (answer: the choice's index) until `done` */
function through(d, done, answer = 0, max = 300) {
  const lines = [];
  for (let k = 0; k < max && !done(); k++) {
    d.tick(8);
    if (d.c.owVflip || done()) return lines;
    const v = d.view();
    if (v.ow && v.ow.msg && v.ow.msg.screen) { const ln = v.ow.msg.screen.lines.join(' ').trim(); if (ln && lines[lines.length - 1] !== ln) lines.push(ln); }
    if (v.ow && v.ow.choice && v.ow.choice.cur !== answer) { d.press(answer > v.ow.choice.cur ? 'down' : 'up'); continue; }
    d.press('a');
  }
  return lines;
}
const idle = (d) => !(d.c.ow.vm && !d.c.ow.vm.done) && d.c.ow.fade.level === 0 && !d.c.ow.pending && !d.c.owVflip;
const turn = (d, pick) => { for (let i = 0; i < 25; i++) { const g = d.c.owVflip; if (!g || g.phase !== 'play') break; if (pick(g.cells[i]) && !g.open[i]) { g.x = i % 5; g.y = Math.floor(i / 5); g.mode = 0; d.press('a'); } } };   // (the model is copied on each press)
const finish = (d) => { for (let i = 0; i < 120 && d.c.owVflip; i++) d.tick(); };
{
  const d = atTable(11, 500);
  d.press('a');
  const L = through(d, () => !!d.c.owVflip);
  c.ok(L.some((l) => /It's Voltorb Flip! It costs 50 Coins to play\./.test(l)), 'the table\'s own line', J(L));
  c.ok(!!d.c.owVflip && St(d).coins === 450, '50 coins taken, the board dealt', J({ coins: St(d).coins }));
  c.eq(d.view().owVflip.level, 1, 'level 1 (VAR 0x410C 0)');
  c.ok(d.view().owVflip.cells.every((v) => v === -1), 'the cards face down');
  const fr = d.render(); const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, 'board.png'), s.width, s.height, s.rgba);
  turn(d, (v) => v === 1 || v === 2);
  const won = d.c.owVflip.shown;
  c.eq(d.c.owVflip.phase, 'clear', 'every 2 and 3 turned over: cleared');
  finish(d);
  const L2 = through(d, () => !!d.c.ow.choice && /Keep going/.test(((d.view().ow.msg || {}).screen || { lines: [] }).lines.join(' ')));
  c.ok(L2.some((l) => l.includes(`You've made ${won} Coins.`)), 'the ROM\'s "You\'ve made N Coins."', J(L2));
  c.eq([St(d).vars[WVAR] | 0, St(d).vars[LVAR] | 0], [won, 1], 'the session\'s coins and the level one up in the VARs');
  through(d, () => idle(d), 1);
  c.eq([St(d).coins, St(d).vars[WVAR] | 0, St(d).vars[LVAR] | 0], [450 + won, 0, 0], 'NO: the coins paid into the COIN CASE, the level set back');
}
{
  const d = atTable(12, 500, 1);
  d.press('a'); through(d, () => !!d.c.owVflip);
  turn(d, (v) => v === 1 || v === 2); finish(d);
  const L = through(d, () => !!d.c.owVflip, 0);
  c.ok(!!d.c.owVflip && d.c.owVflip.level === 2 && St(d).coins === 450, 'YES: the next board, one level up, no new coins taken', J({ level: d.c.owVflip && d.c.owVflip.level, L }));
  const kept = d.c.owVflip.total;
  c.ok(kept > 0, 'the session\'s coins carried to it', kept);
  turn(d, (v) => v === 3); finish(d);
  const L2 = through(d, () => idle(d));
  c.ok(L2.includes('Too bad. Try again soon!'), 'a Voltorb: "Too bad. Try again soon!"', J(L2));
  c.eq([St(d).coins, St(d).vars[WVAR] | 0, St(d).vars[LVAR] | 0], [450, 0, 0], 'nothing paid, the level set back');
}
{
  const d = atTable(13, 30);
  d.press('a');
  through(d, () => idle(d));
  c.eq([St(d).coins, !!d.c.owVflip], [30, false], 'under 50 coins: no board');
}

c.finish();
