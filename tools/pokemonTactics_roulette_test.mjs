// tools/pokemonTactics_roulette_test.mjs -- SOULGOLD'S GOLDENROD ROULETTE (RULES.md "Goldenrod's roulette"). Checks, against SoulGold's own tables
// and its Goldenrod Game Corner scripts:
//   the ROM's tables (the two tables' wheels and balls, the wagers, the wheel's twelve slots, the board's twenty bets) and words; the board's
//   rules (what a column, a row and a square cover, the multipliers growing as spaces are hit, the pad wrapping on the board, the first empty
//   square); the ball's roll (it lands, each slot once a board; a taken slot sends it on); the live table: special 0xAD, the wager question,
//   a bet leaves the case, a hit pays the wager times its multiplier, six balls a board, "Keep playing?" NO ends it and the script, and VAR
//   0x8004 comes back 1 when the case is left short. Screens in out/roulette.
//   node tools/pokemonTactics_roulette_test.mjs
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, JOHTO } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics goldenrod roulette');
const SHOTS = outDir('roulette');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };
const RL = await tmod('roulette.js');
const P = await tmod('progress.js');
const { OPS_EMER } = await tmod('script_ops_emer.js');

const G = await buildJohtoGame();
if (!G) { console.log('  (no SoulGold ROM: the roulette checks skipped)'); c.finish(); process.exit(0); }
const R = G.regions[JOHTO], M = R.storyMode, rom = R.kit.rom, T = RL.ROULETTE_ROM.emer, tab = RL.readRoulette(rom, T);
const { SEL } = RL;

/* ---- the tables ---- */
c.ok(!!tab, 'the ROM\'s roulette tables read');
c.eq(tab.minBets, [1, 3, 1, 6], 'the wagers: 1 coin at the left table, 3 at the right (1 and 6 at a special rate)');
c.eq(tab.tables.map((t) => [t.baseTravel, t.ballSpeed, t.wheelSpeed, t.wheelDelay]), [[360, 10, 1, 1], [270, 10, 1, 0]], 'the two wheels and balls');
c.eq(tab.tables.map((t) => t.stuckSpeed), [-0.5, -1], '... the stuck ball\'s angle speed (the ROM\'s float)');
c.eq(tab.slots.map((s) => s.square).sort((a, b) => a - b), [6, 7, 8, 9, 11, 12, 13, 14, 16, 17, 18, 19], 'the wheel\'s twelve slots: each square of the board once');
c.eq(OPS_EMER.specials[0xad], 'roulette', 'special 0xAD: the roulette');
const word = (a) => { let e = a; while (rom[e] !== 0xff) e++; return e - a; };
c.ok(Object.values(T.words).every((a) => word(a) > 4 && word(a) < 90), 'the ROM\'s lines read', J(T.words));

/* ---- the pictures ---- */
{
  const A = RL.rouletteArt(rom, T);
  c.ok(!!A, 'the roulette\'s own pictures read from the ROM');
  c.eq([A.wheel.tiles.length, A.wheel.map.length, A.grid.tiles.length, A.bgPal.length], [16384, 1024, 8192, 224], '... the wheel (8bpp, 32x32 map), the board\'s tiles, the 14 background palettes');
  c.eq([A.sheets.heads.data.length, A.sheets.icons.data.length >= 0x200, A.sheets.wheel.data.length], [0x1600, true, 0xc00], '... the board\'s 11 headers, its 4 icons, the wheel\'s 12 icons');
  c.eq(A.wheelFrames, [0, 32, 64, 72, 8, 40, 48, 80, 16, 24, 56, 88], '... each wheel slot\'s icon frame (the ROM\'s animation table)');
  c.eq(A.backdrop, [[192, 32, 80], [80, 152, 48]], '... the backdrop: red at the 1-coin table, green at the 3-coin table (the code\'s colours)');
  const drawn = (n) => { let k = 0; for (let i = 0; i < n.length; i++) if (n[i]) k++; return k; };
  c.ok(drawn(A.sheets.heads.data) > 1000 && drawn(A.sheets.wheel.data) > 500, '... drawn, not blank');
}

/* ---- the board ---- */
c.ok(RL.isHit(6, 1) && RL.isHit(11, 1) && RL.isHit(16, 1) && !RL.isHit(7, 1), 'a column: its Pokemon in every colour');
c.ok(RL.isHit(6, SEL.ROW_ORANGE) && RL.isHit(9, SEL.ROW_ORANGE) && !RL.isHit(11, SEL.ROW_ORANGE), 'a row: its colour\'s four Pokemon');
c.ok(RL.isHit(12, 12) && !RL.isHit(13, 12), 'a square: itself');
{
  const g = RL.rouletteStart(tab, 0, 100);
  c.eq([RL.multiplier(tab, g, 1), RL.multiplier(tab, g, SEL.ROW_GREEN), RL.multiplier(tab, g, 12)], [4, 3, 12], 'the multipliers on a clear board: a column 4, a row 3, a square 12');
  g.pokeHits[0] = 1; g.colorHits[1] = 2;
  c.eq([RL.multiplier(tab, g, 1), RL.multiplier(tab, g, SEL.ROW_GREEN)], [6, 6], '... a column with one hit 6, a row with two hits 6');
  c.eq([RL.moveSel(6, 2), RL.moveSel(5, 2)], [5, 9], 'LEFT from the first square: its row\'s colour; LEFT again: round to the last square');
  c.eq(RL.moveSel(16, 1), 1, 'DOWN from the bottom row: round to the column header');
}

/* ---- the ball ---- */
let seed = 21; const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed >>> 16; };
for (const table of [0, 1]) {
  const g = RL.rouletteStart(tab, table, 500, 15);
  RL.roulettePress(g, tab, 'a', rnd);
  c.eq(g.phase, 'grid', `table ${table}: YES to the wager, the board`);
  const landed = []; let frames = 0, betCoins = 0;
  while (landed.length < 6 && frames < 20000) {
    frames++;
    for (const e of RL.rouletteTick(g, tab, rnd)) if (e.type === 'rouletteLand') landed.push(e.slot);
    if (g.phase === 'grid') { const before = g.coins; RL.roulettePress(g, tab, 'a', rnd); betCoins += before - g.coins; }
    if (['landed', 'result', 'paid', 'full'].includes(g.phase)) RL.roulettePress(g, tab, 'a', rnd);
    if (g.phase === 'keep') RL.roulettePress(g, tab, 'a', rnd);
  }
  c.eq(new Set(landed).size, 6, `table ${table}: six balls land in six different slots (a taken slot sends the ball on)`, J(landed));
  c.eq(betCoins, 6 * tab.minBets[table], `... each ball takes the table's wager (${tab.minBets[table]})`);
  for (let i = 0; i < 400 && g.phase !== 'cleared'; i++) { RL.rouletteTick(g, tab, rnd); if (['result', 'paid', 'landed'].includes(g.phase)) RL.roulettePress(g, tab, 'a', rnd); }
  c.eq(g.phase, 'cleared', '... then the board is cleared');
  RL.roulettePress(g, tab, 'a', rnd);
  c.ok(g.hitFlags === 0 && g.ballNum === 0 && g.phase === 'keep', '... empty again, "Keep playing?"');
}
{
  // a hit pays the wager times the multiplier
  let paid = null;
  for (let k = 0; k < 200 && !paid; k++) {
    const g = RL.rouletteStart(tab, 1, 500, 15); RL.roulettePress(g, tab, 'a', rnd);
    g.sel = SEL.ROW_ORANGE; RL.roulettePress(g, tab, 'a', rnd);
    const before = g.coins;
    for (let i = 0; i < 3000 && g.phase !== 'keep'; i++) { RL.rouletteTick(g, tab, rnd); if (['result', 'paid', 'landed'].includes(g.phase)) RL.roulettePress(g, tab, 'a', rnd); }
    if (g.won) paid = { before, after: g.coins, mult: g.mult };
  }
  c.ok(paid && paid.after - paid.before === 3 * paid.mult && paid.mult === 3, 'a hit on the orange row at the 3-coin table: 3 x 3 coins', J(paid));
}

/* ---- the live table (Goldenrod Game Corner, map 5.34: the left table at 21..22,17..19) ---- */
const COIN_CASE = String(0x2d0);
function atTable(sd, coins, x = 21, y = 16, dir = 'down') {
  const d = makeDriver(G, sd, JOHTO, { enc: 'off' });
  d.newGame(); d.tick(30); d.c.hour = 15;
  if (!d.c.run) d.c.run = { starter: 1, roster: [], cleared: 0, at: '', bag: {}, region: JOHTO };
  d.c.run.roster = [P.newMember(R.pack, 155, 20)];
  const S = M.state(d.c);
  S.items = { ...(S.items || {}), [COIN_CASE]: 1 }; S.coins = coins;
  d.c.ow = M.town.enter(S, { map: { group: 5, num: 34 }, x, y, dir }, { area: null, fadeIn: false }); d.c.owMenu = null;
  for (let i = 0; i < 60 && d.c.ow.fade && d.c.ow.fade.level; i++) d.tick();
  return d;
}
function sit(d) {
  d.press('a');
  for (let k = 0; k < 100; k++) { d.tick(5); if (d.c.owRoulette) return true; if (!d.c.ow.vm || d.c.ow.vm.done) break; d.press('a'); }
  return !!d.c.owRoulette;
}
{
  const d = atTable(41, 30);
  const S = () => M.state(d.c);
  c.ok(sit(d), 'A at the left table: the roulette opens');
  if (d.c.owRoulette) {
    const V = d.view().owRoulette;
    c.eq([V.table, V.minBet, V.phase], [0, 1, 'ask'], 'the left table, its 1-coin wager asked');
    c.ok(/minimum wager/.test(V.words.wager) && V.words.wager.includes('1'), 'the ROM\'s "The minimum wager at this table is 1."', J(V.words.wager));
    png(d.render(), 'ask');
    d.press('a'); d.tick(2);
    c.eq(d.view().owRoulette.phase, 'grid', 'YES: the board');
    png(d.render(), 'board');
    { const fr = d.render(), px = (x, y) => Array.from(fr.rgba.slice((y * 240 + x) * 4, (y * 240 + x) * 4 + 3)), A = RL.rouletteArt(rom, T);
      c.ok(J(px(4, 80)) !== J(A.backdrop[0]) && J(px(230, 150)) !== J(A.backdrop[0]), 'the board drawn: the ROM\'s wheel at the left, its board at the right', J([px(4, 80), px(230, 150)])); }
    d.press('right'); d.tick(1);
    d.press('a'); d.tick(2);
    c.eq(S().coins, 29, 'A: the bet, a coin gone from the COIN CASE');
    let shot = false;
    for (let i = 0; i < 3000 && !['result'].includes(d.c.owRoulette.phase); i++) { d.tick(1); if (!shot && d.c.owRoulette.ball && d.c.owRoulette.ball.st === 'slow') { png(d.render(), 'roll'); shot = true; } }
    c.eq(d.c.owRoulette.phase, 'result', 'the ball lands, the result');
    png(d.render(), 'result');
    for (let i = 0; i < 200 && d.c.owRoulette.phase !== 'keep'; i++) { d.press('a'); d.tick(10); }
    c.eq(d.c.owRoulette.phase, 'keep', '"Keep playing?"');
    png(d.render(), 'keep');
    d.press('down'); d.press('a'); d.tick(10);
    c.ok(!d.c.owRoulette, 'NO: the game ends');
    for (let i = 0; i < 40 && d.c.ow.vm && !d.c.ow.vm.done; i++) d.tick(5);
    c.ok(!d.c.ow.vm || d.c.ow.vm.done, '... and the script after it');
    c.eq(S().vars[0x8004] | 0, 0, 'VAR 0x8004: 0 (the case holds a wager)');
  }
}
{
  const d = atTable(42, 2, 25, 16, 'down');
  c.ok(sit(d), 'A at the right table: the roulette opens');
  if (d.c.owRoulette) {
    c.eq(d.view().owRoulette.phase, 'short', 'two coins at the 3-coin table: "You don\'t have enough COINS."');
    d.press('a'); d.tick(10);
    c.ok(!d.c.owRoulette && (M.state(d.c).vars[0x8004] | 0) === 1, '... A ends it, VAR 0x8004 = 1');
  }
}
c.finish();
