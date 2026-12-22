// tools/pokemonTactics_roulette_test.mjs -- SOULGOLD'S GOLDENROD ROULETTE (RULES.md "Goldenrod's roulette"). Checks, against SoulGold's own tables
// and its Goldenrod Game Corner scripts:
//   the ROM's tables (the two tables' wheels and balls, the wagers, the wheel's twelve slots, the board's twenty bets) and words; the board's
//   rules (what a column, a row and a square cover, the multipliers growing as spaces are hit, the pad wrapping on the board, the first empty
//   square); the ball's roll (it lands, each slot once a board; a taken slot sends it on); the live table: special 0xAD, the wager question,
//   a bet leaves the case, a hit pays the wager times its multiplier, six balls a board, "Keep playing?" NO ends it and the script, and VAR
//   0x8004 comes back 1 when the case is left short; the ROM's tasks frame by frame (a button read the frame after it is pressed, the field's
//   question and fade, the screen's fade in and out, the slides, the waits); Shroomish and Taillow clearing a stuck ball (their paths, sounds
//   and cries, the screen's shake); the wheel's flashes; the blinking selection box; the ball's frames. Screens in out/roulette.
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

/* ---- the ROM's other tables: the helpers, the flashes, the sine table, the fanfares ---- */
c.eq(tab.tables.map((t) => [t.shroomish.start, t.shroomish.drop, t.shroomish.slow, t.taillow.delay, t.taillow.right, t.taillow.left]), [[45, 30, 1, 75, 27, 24], [75, 60, 2, 0, 54, 48]], 'each table\'s Shroomish angles and Taillow delays and angles (the ROM\'s tables)');
c.eq(tab.helpers && tab.helpers.species, { shroomish: 285, taillow: 276 }, 'the two helpers by number, read from the code\'s own party check');
c.eq(tab.helpers && [tab.helpers.anims.taillow.length, tab.helpers.anims.shroomish[0].length, tab.helpers.alphas[0], tab.helpers.aff.length], [6, 7, 0x907, 5], '... their animations, Shroomish\'s shadow\'s blend, Taillow\'s shadow\'s shrinking');
c.eq(tab.flash && [tab.flash.colors.length, tab.flash.colors[0].off, tab.flash.colors[12].color, tab.flash.icons[0].off], [13, 5, 30678, 257], 'the wheel\'s 13 colour flashes and the board icons\' (the ROM\'s settings)');
c.eq([RL.sin2(tab, 1), RL.sin2(tab, 30), RL.cos2(tab, 0), RL.sin2(tab, 200)], [71, 2048, 4096, -1401], 'Sin2 / Cos2 from the ROM\'s own table');
c.eq(tab.fanfares, { jackpot: 250, win: 150 }, 'the slots\' fanfares\' lengths (the hit waits them out)');

/* ---- the game, frame by frame ---- */
let seed = 21; const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed >>> 16; };
/** ticks until `stop(g, ev)` (or `max` frames); A pressed at each wait for a key and each question when `auto` */
function run(g, stop, max = 20000, auto = true, onEv = null) {
  for (let i = 0; i < max; i++) {
    if (auto && ((g.task === 'wait' && g.w.key) || g.task === 'yesno')) RL.roulettePress(g, tab, 'a');
    const ev = RL.rouletteTick(g, tab, rnd); if (onEv) onEv(ev, g);
    if (stop(g, ev)) return i + 1;
  }
  return -1;
}
function opened(table, coins = 500, party = {}) {
  const g = RL.rouletteStart(tab, table, coins, 15, party);
  run(g, (x) => x.task === 'yesno', 10, false); RL.roulettePress(g, tab, 'a');
  run(g, (x) => x.task === 'wait', 200, false); RL.roulettePress(g, tab, 'a');
  run(g, (x) => x.task === 'grid', 10, false);
  return g;
}
{
  const g = RL.rouletteStart(tab, 0, 30);
  c.ok(g.field && g.coinsBox && g.phase === 'ask', 'PlayRoulette: the wager asked over the field, its COINS box shown');
  run(g, (x) => x.task === 'yesno', 10, false);
  c.ok(g.msg === 'wager' && g.yesno && g.cur === 0, '... the ROM\'s line and YES / NO (YES first)');
  RL.roulettePress(g, tab, 'a'); const ev = RL.rouletteTick(g, tab, rnd);
  c.ok(ev.some((e) => e.sound === 'SE-SELECT') && !g.coinsBox && !g.msg && g.task === 'fadeToGame' && g.ff.active, 'YES: SE_SELECT, the box and the line gone, the field fading to black');
  const toLoad = run(g, (x) => x.task === 'load', 60, false);
  const toBoard = run(g, (x) => !x.field, 20, false);
  c.eq([toLoad > 10, toBoard, g.bld.y], [true, 9, 16], '... then the nine frames of loading, the roulette screen black (BLDY 16)');
  const ys = []; run(g, (x) => { ys.push(x.bld.y); return x.task === 'wait'; }, 40, false);
  c.eq(ys.slice(0, 17), [15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0], '... it fades in a level a frame (BeginHardwarePaletteFade)');
  c.eq(run(g, (x) => x.task !== 'wait', 30, false), -1, '... and waits for A or B before the board');
  RL.roulettePress(g, tab, 'a'); const e2 = RL.rouletteTick(g, tab, rnd);
  c.ok(e2.some((e) => e.sound === 'SE-SELECT') && g.task === 'continuePlaying', '... A: SE_SELECT, the game starts');
  run(g, (x) => x.task === 'grid', 10, false);
  c.eq([g.sel, g.rect.shown, g.multId], [6, 6, 4], 'the first empty square chosen, its box drawn, its x12 shown');
  const shown = []; run(g, (x) => { shown.push(x.rect.shown); return false; }, 61, false);
  c.eq([shown.slice(0, 30).every((v) => v === 6), shown.slice(30, 60).every((v) => v === 0), shown[60]], [true, true, 6], 'the selection box blinks: 30 frames shown, 30 hidden', J(shown));
  c.ok(g.fl.enabled && (g.fl.flags & (1 << 13)) && (g.fl.flags & 1), 'the wheel flashes the chosen square: its Pokemon\'s icons and its slot\'s colour');
  c.ok(Object.keys(g.fpal).some((k) => +k >= 256), '... the icons\' palette brightening (the flashes\' own steps)', J(Object.keys(g.fpal)));
  RL.roulettePress(g, tab, 'right'); const e3 = RL.rouletteTick(g, tab, rnd);
  c.ok(g.sel === 7 && e3.some((e) => e.sound === 'SE-SELECT') && g.d1 === 1, 'RIGHT: the next square, SE_SELECT, the blink starts over');
  const before = g.coins; RL.roulettePress(g, tab, 'a'); const e4 = RL.rouletteTick(g, tab, rnd);
  c.ok(e4.some((e) => e.sound === 'SE-SHOP') && g.coins === before && g.task === 'place', 'A: SE_SHOP, the bet placed the next frame');
  RL.rouletteTick(g, tab, rnd);
  c.eq([g.coins, g.bet], [before - 1, 7], '... the wager leaves the case (Task_PlaceBet)');
  let rollAt = -1, n = 0; run(g, (x, ev) => { n++; if (ev.some((e) => e.type === 'rouletteRoll')) rollAt = n; return rollAt > 0; }, 60, false);
  c.eq([rollAt, g.gridX, g.offX], [36, 128, -2], 'the board slides off (32 frames), the ball rolls 37 frames after the A (PlaceBet, StartSpin, the slide, InitBallRoll, RollBall)');
}
for (const table of [0, 1]) {
  const g = opened(table);
  c.eq(g.phase, 'grid', `table ${table}: YES to the wager, the board`);
  const landed = []; let betCoins = 0, frames = 0;
  while (landed.length < 6 && frames < 40000) {
    frames++;
    if (g.task === 'grid') { const b0 = g.coins; RL.roulettePress(g, tab, 'a'); RL.rouletteTick(g, tab, rnd); RL.rouletteTick(g, tab, rnd); betCoins += b0 - g.coins; continue; }
    if ((g.task === 'wait' && g.w.key) || g.task === 'yesno') RL.roulettePress(g, tab, 'a');
    for (const e of RL.rouletteTick(g, tab, rnd)) if (e.type === 'rouletteHitRecorded') landed.push(e.slot);
  }
  c.eq(new Set(landed).size, 6, `table ${table}: six balls land in six different slots (a taken slot sends the ball on)`, J(landed));
  c.eq(betCoins, 6 * tab.minBets[table], `... each ball takes the table's wager (${tab.minBets[table]})`);
  run(g, (x) => x.phase === 'cleared', 3000);
  c.ok(g.wb.every((w) => w.landed) && g.wheelIcons.filter((v) => !v).length === 6, '... the balls rest in their slots, the hit slots\' wheel icons hidden at each turn\'s end');
  c.eq(g.msg, 'cleared', '... then the board is cleared');
  run(g, (x) => x.task === 'yesno', 400, true);
  c.ok(g.hitFlags === 0 && g.ballNum === 0 && g.msg === 'keep' && g.wheelIcons.every(Boolean) && g.wb.every((w) => w.inv), '... empty again, the icons back, "Keep playing?"');
}
{
  // a hit pays the wager times the multiplier, after its fanfare
  let paid = null;
  for (let k = 0; k < 200 && !paid; k++) {
    const g = opened(1);
    g.sel = SEL.ROW_ORANGE; RL.roulettePress(g, tab, 'a');
    const before = g.coins - 3; let fanAt = -1, n = 0, keyAt = -1;
    run(g, (x, ev) => { n++; if (ev.some((e) => e.fan)) fanAt = n; if (fanAt > 0 && keyAt < 0 && x.task === 'wait') keyAt = n; return x.task === 'yesno'; }, 6000);
    if (g.won) paid = { before, after: g.coins, mult: g.mult, wait: keyAt - fanAt };
  }
  c.ok(paid && paid.after - paid.before === 3 * paid.mult && paid.mult === 3, 'a hit on the orange row at the 3-coin table: 3 x 3 coins', J(paid));
  c.eq(paid && paid.wait, 151, '... the payout waits out MUS_SLOTS_WIN (150 frames, IsFanfareTaskInactive)');
}
{
  // a stuck ball: Taillow or Shroomish carries it on
  const seen = {};
  for (let k = 0; k < 400 && !(seen.taillow && seen.shroomish); k++) {
    seed = 1000 + k;
    const g = opened(k & 1);
    for (let b = 0; b < 6 && !(seen.taillow && seen.shroomish); b++) {
      if (g.task !== 'grid') break;
      RL.roulettePress(g, tab, 'a');
      const evs = []; let shake = 0, lifted = 0, kind = null;
      run(g, (x, ev) => { for (const e of ev) evs.push(e); if (x.offY) shake++; if (x.H.length && !kind) kind = x.useTaillow ? 'taillow' : 'shroomish'; if (x.H.some((h) => h.kind === 'taillow') && x.wb[x.cur_].y2 < -20) lifted++; return x.task === 'yesno' || x.phase === 'cleared'; }, 8000);
      if (kind && !seen[kind]) seen[kind] = { evs: evs.map((e) => e.sound || e.stop || (e.cry ? 'cry' + e.cry : e.type)), shake, lifted };
      if (g.phase === 'cleared') break;
      run(g, (x) => x.task === 'grid', 20);
    }
  }
  const T1 = seen.taillow, S1 = seen.shroomish;
  const order = (L, want) => { let i = 0; for (const x of L) if (x === want[i]) i++; return i === want.length; };
  const brief = (o) => o && J(o.evs.filter((x) => !/Coin|SE-PIN|Next|Choose|SELECT|SHOP|Placed|Roll|Drop/.test(x)).slice(0, 16));
  c.ok(T1 && order(T1.evs, ['SE-BALL-BOUNCE-1', 'cry276', 'SE-FALL', 'SE-TAILLOW-WING-FLAP', 'cry276', 'SE-BALL-THROW', 'SE-FALL', 'SE-BRIDGE-WALK', 'rouletteHitRecorded', 'SE-TAILLOW-WING-FLAP']), 'Taillow: its cry, it glides in, flaps and cries, lifts the ball, throws it into a free slot, flies off (the flapping stops)', brief(T1));
  c.ok(T1 && T1.lifted > 20, '... the ball carried up with it', T1 && T1.lifted);
  c.ok(S1 && order(S1.evs, ['SE-BALL-BOUNCE-1', 'cry285', 'SE-FALL', 'SE-M-STRENGTH', 'SE-BRIDGE-WALK', 'rouletteHitRecorded']), 'Shroomish: its cry, its shadow falls, it lands (SE_M_STRENGTH), the ball knocked into a free slot', brief(S1));
  c.ok(S1 && S1.shake > 4, '... the screen shakes as it lands', S1 && S1.shake);
}
{
  // NO to "Keep playing?": the wheel stops, the screen fades out; VAR 0x8004
  const g = opened(1, 6); RL.roulettePress(g, tab, 'a');
  run(g, (x) => x.task === 'yesno', 6000, true);
  RL.roulettePress(g, tab, 'down'); RL.rouletteTick(g, tab, rnd); RL.roulettePress(g, tab, 'a'); const ev = RL.rouletteTick(g, tab, rnd);
  const ang = g.wheelAngle, n = run(g, (x) => x.done, 40, false);
  c.ok(ev.some((e) => e.sound === 'SE-SELECT') && g.v8004 === 0 && n === 18 && g.wheelAngle === ang && g.bld.y === 16, 'NO: the wheel stops, the screen fades out (18 frames), VAR 0x8004 = 0', J([n, g.v8004, g.coins]));
  let b = null;
  for (let k = 0; k < 40; k++) { seed = 500 + k; b = opened(1, 4); RL.roulettePress(b, tab, 'a'); run(b, (x) => x.task === 'printResult', 6000, false); RL.rouletteTick(b, tab, rnd); if (!b.won) break; }
  run(b, (x) => x.msg === 'broke', 600, true);
  const m = run(b, (x) => x.task === 'stopPlaying', 80, false);
  run(b, (x) => x.done, 40, false);
  c.ok(m === 61 && b.done && b.v8004 === 1, '"No COINS left...": the screen waits 60 frames (or A or B), then VAR 0x8004 = 1 with 1 coin left at the 3-coin table', J([m, b.coins, b.v8004]));
  const d = RL.rouletteStart(tab, 1, 30); run(d, (x) => x.task === 'yesno', 10, false); RL.roulettePress(d, tab, 'b'); RL.rouletteTick(d, tab, rnd);
  c.ok(d.done && d.v8004 === null, 'B to the wager: it ends at once, VAR 0x8004 left as the script set it (Task_DeclineMinBet)');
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
    d.tick(3);
    const V = d.view().owRoulette;
    c.eq([V.table, V.minBet, V.phase, V.field], [0, 1, 'ask', true], 'the left table, its 1-coin wager asked over the field');
    c.ok(/minimum wager/.test(V.words.wager) && V.words.wager.includes('1'), 'the ROM\'s "The minimum wager at this table is 1."', J(V.words.wager));
    c.ok(!!(d.view().ow && d.view().ow.boxes && d.view().ow.boxes.coins), '... the COINS box at the top left');
    png(d.render(), 'ask');
    d.press('a'); d.tick(1); d.tick(6); png(d.render(), 'fade');
    for (let i = 0; i < 80 && d.c.owRoulette.task !== 'wait'; i++) d.tick(1);
    d.press('a'); d.tick(4);
    c.eq(d.view().owRoulette.phase, 'grid', 'YES, then A: the board');
    png(d.render(), 'board');
    { const fr = d.render(), px = (x, y) => Array.from(fr.rgba.slice((y * 240 + x) * 4, (y * 240 + x) * 4 + 3)), A = RL.rouletteArt(rom, T);
      c.ok(J(px(4, 80)) !== J(A.backdrop[0]) && J(px(230, 150)) !== J(A.backdrop[0]), 'the board drawn: the ROM\'s wheel at the left, its board at the right', J([px(4, 80), px(230, 150)])); }
    d.press('right'); d.tick(1);
    d.press('a'); d.tick(3);
    c.eq(S().coins, 29, 'A: the bet, a coin gone from the COIN CASE');
    let shot = false;
    for (let i = 0; i < 3000 && !['result'].includes(d.c.owRoulette.phase); i++) { d.tick(1); if (!shot && d.c.owRoulette.ball && d.c.owRoulette.ball.st === 'slow') { png(d.render(), 'roll'); shot = true; } }
    c.eq(d.c.owRoulette.phase, 'result', 'the ball lands, the result');
    png(d.render(), 'result');
    for (let i = 0; i < 400 && !(d.c.owRoulette.task === 'yesno' && d.c.owRoulette.msg === 'keep'); i++) { d.press('a'); d.tick(3); }
    c.eq(d.c.owRoulette.phase, 'keep', '"Keep playing?"');
    png(d.render(), 'keep');
    d.press('down'); d.tick(1); d.press('a'); d.tick(25);
    c.ok(!d.c.owRoulette && d.c.ow.roulette === 'fade', 'NO: the screen fades out, the field fades back in');
    for (let i = 0; i < 40 && d.c.ow.vm && !d.c.ow.vm.done; i++) d.tick(5);
    c.ok(!d.c.ow.vm || d.c.ow.vm.done, '... and the script after it');
    c.eq(S().vars[0x8004] | 0, 0, 'VAR 0x8004: 0 (the case holds a wager)');
  }
}
{
  const d = atTable(42, 2, 25, 16, 'down');
  c.ok(sit(d), 'A at the right table: the roulette opens');
  if (d.c.owRoulette) {
    d.tick(2);
    c.eq([d.view().owRoulette.phase, d.view().owRoulette.msg], ['short', 'short'], 'two coins at the 3-coin table: "You don\'t have enough COINS."');
    d.press('a'); d.tick(10);
    c.ok(!d.c.owRoulette && (M.state(d.c).vars[0x8004] | 0) === 1, '... A ends it, VAR 0x8004 = 1');
  }
}
c.finish();
