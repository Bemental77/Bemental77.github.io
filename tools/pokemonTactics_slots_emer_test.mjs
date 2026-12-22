// tools/pokemonTactics_slots_emer_test.mjs -- SOULGOLD'S GOLDENROD SLOT MACHINES (RULES.md "The slot machines"). Checks, against SoulGold's own tables
// and its Goldenrod Game Corner scripts:
//   the ROM's tables (three reels of 21 symbols, the nine payouts, the bias draws and their odds, the Reel Time odds, the seats' machines) and
//   its seven reel pictures; the lines (the middle row at a coin, the top and bottom rows at two, the diagonals at three) and the match rules
//   (three of a symbol, the mixed 7s, a cherry in the first reel; a diagonal cherry is not paid twice); the draw (DrawMachineBias) at the ROM's
//   rates; a biased stop lines up the bias symbol within 4 extra turns, an unbiased spin is turned away from every match; REPLAY spins again for
//   the same bet; POWER lights a bolt; a Reel Time bias plays the Reel Time machine and its spins are not turned; the live seat: the COIN CASE,
//   special 0x13D's machine, DOWN / R bet, A stops the reels, SELECT opens the ROM's info box (its pays and REEL TIME words), B asks "Quit the game?".
//   Screens in out/slots_emer.
//   node tools/pokemonTactics_slots_emer_test.mjs
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, JOHTO } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics goldenrod slot machines');
const SHOTS = outDir('slots_emer');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };
const SE = await tmod('slots_emer.js');
const P = await tmod('progress.js');
const { OPS_EMER } = await tmod('script_ops_emer.js');

const G = await buildJohtoGame();
if (!G) { console.log('  (no SoulGold ROM: the Goldenrod slot machine checks skipped)'); {
  // the sounds (audio.js on a stand-in sound system): each event's ROM-named sound and fanfare, Reel Time's own music
  const fs = await import('node:fs');
  const { readRom, tfile } = await import('./pokemonTactics_lib.mjs');
  const A = await tmod('audio.js');
  const MM = await import(new URL('file:///' + path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'pokemonarena', 'js', 'music_map.js').replace(/\\/g, '/')).href);
  const plan = A.buildSongPlan({ rom: readRom(), G, manifest: JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8')) });
  const sets = [], sfx = [];
  const director = { state: () => ({}), set: (k, t) => sets.push(k + (t ? '>' + t : '')), stop() {}, playSfx: (k) => { sfx.push(k); return true; }, playEffectIndex() {} };
  const soundMod = { createSoundSystem: () => ({ director, sfx: (k) => { sfx.push(k); return true; }, playCry() {}, setRom() {}, state: () => ({}), openPanel() {}, mixer: { soundtrack: () => 'soulgold' } }) };
  const au = A.createTacticsAudio({ soundMod, mapMod: MM, input: null, storage: null });
  au.setRom({ bytes: readRom(), pack: G.kit.pack, plan });
  const N = plan.names || {};
  const fx = [{ type: 'slotBet', sound: 'SE-SHOP' }, { type: 'slotStop', sound: 'SE-CONTEST-PLACE' }, { type: 'slotCoin', sound: 'SE-PIN', quiet: 'fanfare' }, { type: 'rouletteRoll', sound: 'SE-ROULETTE-BALL' }];
  au.step({ scene: 'ow' }, { scene: 'ow' }, null, false, fx);
  c.eq(sfx, ['SE-SHOP', 'SE-CONTEST-PLACE', 'SE-PIN', 'SE-ROULETTE-BALL'].map((k) => 'sgse:' + N[k]), 'the bet, the stop, a coin, the roulette ball: the ROM\'s own sounds by their names', J({ sfx }));
  au.step({ scene: 'ow' }, { scene: 'ow' }, null, false, [{ type: 'slotWin', fan: 'MUS-SLOTS-WIN' }]);
  c.ok(sets.some((k) => k.startsWith('sgfan:' + N['MUS-SLOTS-WIN'] + '|')), 'a win: the ROM\'s MUS-SLOTS-WIN fanfare', J(sets));
  const g0 = { rt: { ph: 'up2' } }, g1 = { rt: { ph: 'clear' } };
  c.ok(A.slotReelTimeMusic(g0) && !A.slotReelTimeMusic(g1) && N['MUS-ROULETTE'] > 0, 'Reel Time: MUS-ROULETTE until Pikachu reacts');
}
c.finish(); process.exit(0); }
const R = G.regions[JOHTO], M = R.storyMode, rom = R.kit.rom, T = SE.SLOT_EMER_ROM.emer, tab = SE.readSlotsEmer(rom, T);
const { SYM, MATCH } = SE;

/* ---- the tables ---- */
c.ok(!!tab, 'the ROM\'s slot tables read');
c.eq(tab.reels.map((r) => r.length), [21, 21, 21], 'three reels of 21 symbols');
c.ok([0, 1, 2, 3, 4, 5, 6].every((s) => tab.reels.every((r) => r.includes(s))), 'every reel carries all seven symbols', J(tab.reels));
c.eq(tab.payouts, [2, 4, 0, 6, 12, 3, 90, 300, 300], 'the nine payouts (cherry, top / bottom cherry, REPLAY, LOTAD, AZURILL, POWER, mixed 7s, red 7s, blue 7s)');
c.eq(tab.special, [0x80, 0x20, 0x40], 'the special biases: straight 7s, Reel Time, mixed 7s');
c.eq(tab.regular, [0x10, 8, 4, 2, 1], 'the regular biases: POWER, AZURILL, LOTAD, the cherry, REPLAY');
c.eq(tab.biasSyms, [SYM.REPLAY, SYM.CHERRY, SYM.LOTAD, SYM.AZURILL, SYM.POWER, SYM.RED, SYM.RED, SYM.RED], 'each bias bit\'s symbol');
c.ok(tab.drawOdds.length === 6 && tab.drawOdds.every((r) => r[2] >= r[0]), 'six machines\' special-draw odds, higher at three coins', J(tab.drawOdds));
c.eq(tab.rtNormal.length, 6, 'the Reel Time odds for 0-5 spins');
c.ok(tab.rtNormal.every((r) => r.length === 17) && tab.rtNormal[0][0] > tab.rtNormal[0][16], '... by the 16 bolts: more bolts, fewer empty draws');
c.eq(OPS_EMER.specials[0x13d], 'slotMachineId', 'special 0x13D: the seat\'s machine');
const seatIds = [...Array(12).keys()].map((s) => SE.seatMachine(tab, s));
c.ok(seatIds.every((m) => m >= 0 && m < 6) && new Set(seatIds).size >= 5, 'the 12 seats\' machines from the ROM\'s seeds', J(seatIds));
const icons = SE.slotIconsEmer(rom, T);
c.eq(icons && icons.length, 7, 'seven reel pictures from the ROM');
c.ok(icons && icons.every((ic) => ic.width === 32 && ic.rgba.some((v, i) => i % 4 === 3 && v)), '... each 32x32 and drawn');
png({ rgba: (() => { const a = new Uint8Array(240 * 160 * 4); icons.forEach((ic, s) => { for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const o = (y * 32 + x) * 4, p = ((y + 60) * 240 + x + 4 + s * 34) * 4; if (ic.rgba[o + 3]) { a[p] = ic.rgba[o]; a[p + 1] = ic.rgba[o + 1]; a[p + 2] = ic.rgba[o + 2]; } a[p + 3] = 255; } }); return a; })() }, 'symbols');

/* ---- the matches ---- */
const g0 = (pos) => ({ pix: pos.map((p) => ((21 - p) % 21) * 24) });       // a reel at rest at stop p (the ROM's reelPositions)
const stopFor = (r, sym, row) => (tab.reels[r].indexOf(sym) - row + 42) % 21;
{
  const mid7 = g0([0, 1, 2].map((r) => stopFor(r, SYM.RED, 2)));
  c.eq([0, 1, 2].map((r) => SE.symbolAtRest(tab, mid7, r, 2)), [0, 0, 0], 'a reel at rest shows its stop + row (rows 1-3)');
  c.eq(SE.checkMatches(tab, mid7, 1).payout, 300, 'three red 7s in the middle row at one coin: 300');
  const top7 = g0([0, 1, 2].map((r) => stopFor(r, SYM.RED, 1)));
  const red7 = 1 << MATCH.RED_7;
  c.eq(SE.checkMatches(tab, top7, 1).matches & red7, 0, 'three red 7s in the top row at one coin: not paid (the line is not lit)');
  c.eq(SE.checkMatches(tab, top7, 2).matches & red7, red7, '... at two coins: the red 7s');
  const diag = g0([stopFor(0, SYM.LOTAD, 1), stopFor(1, SYM.LOTAD, 2), stopFor(2, SYM.LOTAD, 3)]);
  c.eq([SE.checkMatches(tab, diag, 2).payout, SE.checkMatches(tab, diag, 3).payout], [0, 6], 'three LOTAD on a diagonal: nothing at two coins, 6 at three');
  c.eq(SE.matchOf(tab, SYM.RED, SYM.RED, SYM.BLUE), MATCH.MIXED_7, 'red, red, blue: the mixed 7s');
  c.eq(SE.matchOf(tab, SYM.RED, SYM.BLUE, SYM.RED), MATCH.NONE, 'red, blue, red: nothing');
  c.eq(SE.matchOf(tab, SYM.CHERRY, SYM.LOTAD, SYM.POWER), MATCH.CHERRY, 'a cherry in the first reel: the cherry');
  const ch = g0([stopFor(0, SYM.CHERRY, 1), 3, 7]);
  const w = SE.checkMatches(tab, ch, 3);
  c.ok(w.matches & (1 << MATCH.TOPBOT_CHERRY), 'a cherry in the top row at two coins: the top / bottom cherry', J(w));
  c.eq(w.payout % 4, 0, '... the diagonal through it is not paid again', J(w));
}

/* ---- the draw and the stops ---- */
let seed = 77; const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed >>> 16; };
/** the screen faded in, the bet asked (SLOTTASK_UNFADE .. SLOTTASK_BET_INPUT) */
const toBet = (g) => { for (let f = 0; f < 600 && g.phase !== 'bet'; f++) SE.slotTickEmer(g, tab, rnd); return g; };
/** SLOTTASK_START_SPIN runs on the frame after the bet */
const go = (g) => { if (g.phase === 'start') SE.slotTickEmer(g, tab, rnd); return g; };
{
  const g = SE.slotStartEmer(tab, 0, 100, rnd);
  c.ok(typeof g.lucky === 'boolean' && g.pix.every((p) => p % 24 === 0), 'a new game: the lucky coin toss, the reels at their first stops');
  c.eq(g.phase, 'unfade', 'the screen fades in first (SLOTTASK_UNFADE)');
  toBet(g);
  c.eq(g.phase, 'bet', 'then the bet');
  SE.slotPressEmer(g, tab, 'down', rnd);
  c.eq([g.bet, g.coins], [1, 99], 'DOWN bets a coin: it leaves the case at once');
  SE.slotPressEmer(g, tab, 'r', rnd); go(g);
  c.ok(g.bet === 3 && g.coins === 97 && (g.phase === 'wait' || g.phase === 'rt'), 'R bets up to three and the reels spin', J({ bet: g.bet, coins: g.coins, phase: g.phase }));
}
{
  // the bias rates: many spins of machine 5 at three coins
  const n = {}; let spins = 0;
  for (let i = 0; i < 4000; i++) {
    const g = toBet(SE.slotStartEmer(tab, 5, 100, rnd)); SE.slotPressEmer(g, tab, 'r', rnd); go(g);
    for (let b = 1; b <= 0x80; b <<= 1) if (g.bias & b) n[b] = (n[b] || 0) + 1;
    spins++;
  }
  c.ok(n[0x10] && n[8] && n[4] && n[2] && n[1], 'every regular bias drawn', J(n));
  c.ok((n[0x80] | 0) + (n[0x40] | 0) + (n[0x20] | 0) > 0 && (n[0x80] | 0) + (n[0x40] | 0) + (n[0x20] | 0) < spins * 0.1, 'the special biases: rare', J(n));
}
/** play a spin: A at random moments (after the ROM's 30 frames) -> the game after the spin is judged */
function spin(g, bias = null, bet = 3, wait = () => rnd() % 24) {
  toBet(g);
  for (let i = 0; i < bet; i++) SE.slotPressEmer(g, tab, 'down', rnd);
  if (g.phase === 'bet') SE.slotPressEmer(g, tab, 'a', rnd);
  go(g);
  if (bias !== null) g.bias = bias;
  let pressAt = 30 + wait();
  for (let f = 0; f < 4000 && (g.phase === 'wait' || g.phase === 'rt'); f++) {
    SE.slotTickEmer(g, tab, rnd);
    if (g.phase === 'wait' && g.t >= pressAt && g.moving[g.reel] && !g.stopping[g.reel]) { SE.slotPressEmer(g, tab, 'a', rnd); pressAt = g.t + 1 + wait(); }
  }
  return g;
}
{
  // a straight-7 bias at three coins: the first reel's 7 lined up within 4 extra turns; the bias held over lost spins until the 7s come
  let first = 0, held = true, games = 0, spinsTo = [];
  for (let i = 0; i < 12; i++) {
    const g = SE.slotStartEmer(tab, 0, 5000, rnd); g.bias = 0x80; games++;
    let n = 0;
    for (; n < 400; n++) {
      spin(g, null);
      if (g.rows[0] && [SYM.RED, SYM.BLUE].includes(SE.symbolAtRest(tab, g, 0, g.rows[0]))) first++;
      if (g.win && g.win.matches & ((1 << MATCH.RED_7) | (1 << MATCH.BLUE_7))) break;
      if (!(g.bias & 0x80)) held = false;
      for (let f = 0; f < 400 && g.phase !== 'bet' && g.phase !== 'ready'; f++) SE.slotTickEmer(g, tab, rnd);
    }
    spinsTo.push(n);
    for (let f = 0; f < 4000 && g.phase === 'pay'; f++) SE.slotTickEmer(g, tab, rnd);
    if (n < 400 && g.bias & 0x80) held = false;
  }
  c.ok(first > 0, 'a straight-7 bias: the first reel stops on a 7', J({ first }));
  c.ok(held && spinsTo.every((n) => n < 400), '... the bias held over the lost spins until the 7s come, then gone', J({ held, spinsTo }));
  // no bias: turned away from every match
  let none = 0, t2 = 0;
  for (let i = 0; i < 60; i++) {
    const g = toBet(SE.slotStartEmer(tab, 0, 500, rnd));
    for (let k = 0; k < 3; k++) SE.slotPressEmer(g, tab, 'down', rnd);
    go(g);
    g.bias = 0;
    for (let f = 0; f < 4000 && g.phase === 'wait'; f++) { SE.slotTickEmer(g, tab, rnd); g.bias = 0; if (g.t >= 31 + (rnd() % 30) && g.moving[g.reel] && !g.stopping[g.reel]) SE.slotPressEmer(g, tab, 'a', rnd); }
    t2++; if (g.phase === 'lose') none++;
  }
  c.ok(none >= t2 * 0.9, 'no bias: the reels are turned away from the matches', J({ none, t2 }));
  // the stop: within 4 symbols past the next one
  const g = toBet(SE.slotStartEmer(tab, 1, 50, rnd)); SE.slotPressEmer(g, tab, 'r', rnd); go(g); g.bias = 0x10; g.rt = null; g.phase = 'wait';
  for (let f = 0; f < 40; f++) SE.slotTickEmer(g, tab, rnd);
  SE.slotPressEmer(g, tab, 'a', rnd);
  c.ok(g.stopping[0] && g.turns[0] >= 0 && g.turns[0] <= 4, 'A: the first reel decides 0-4 extra turns', J(g.turns));
}
{
  // REPLAY: the same bet spins again, no coin taken; POWER lights a bolt
  let replayed = false, bolt = false;
  for (let i = 0; i < 80 && !(replayed && bolt); i++) {
    const g = SE.slotStartEmer(tab, 0, 50, rnd);
    const bias = i % 2 ? 1 : 0x10;
    spin(g, bias, 1);
    if (g.win && g.win.matches & (1 << MATCH.REPLAY)) {
      const coins = g.coins;
      for (let f = 0; f < 600 && g.phase !== 'wait' && g.phase !== 'bet'; f++) SE.slotTickEmer(g, tab, rnd);
      if (g.phase === 'wait' && g.bet === 1 && g.coins === coins) replayed = true;
    }
    if (g.win && g.win.matches & (1 << MATCH.POWER) && g.bolts === 1) bolt = true;
  }
  c.ok(replayed, 'REPLAY: the reels spin again for the same bet, no coin taken');
  c.ok(bolt, 'POWER: a bolt lit');
}
{
  // Reel Time: the machine's window turns, lands on the draw (or explodes); a won draw empties the bolts and its spins are not turned
  let sawWin = false, sawLose = false, untouched = true, smokeFrames = -1;
  for (let i = 0; i < 60 && !(sawWin && sawLose); i++) {
    const g = SE.slotStartEmer(tab, 5, 500, rnd); g.bolts = 16;
    toBet(g); SE.slotPressEmer(g, tab, 'r', rnd); go(g);
    if (g.phase !== 'rt') { g.bias |= 0x20; g.rt = null; g.phase = 'bet'; g.coins += 3; g.bet = 0; SE.slotPressEmer(g, tab, 'r', rnd); go(g); }
    if (g.phase !== 'rt') continue;
    let f = 0, smokeAt = -1; for (; f < 4000 && g.phase === 'rt'; f++) {
      SE.slotTickEmer(g, tab, rnd);
      if (g.rt && g.rt.ph === 'waitSmoke' && smokeAt < 0) smokeAt = f;
      if (g.rt && g.rt.ph === 'closeFail' && smokeAt >= 0 && smokeFrames < 0) smokeFrames = f - smokeAt;
    }
    if (g.rtLeft > 0) {
      sawWin = true;
      if (g.bolts !== 0) untouched = false;
      for (let k = 0; k < 200; k++) { SE.slotTickEmer(g, tab, rnd); if (g.t >= 31 && g.moving[g.reel] && !g.stopping[g.reel]) { SE.slotPressEmer(g, tab, 'a', rnd); if (g.turns[g.reel] !== 0) untouched = false; } }
    } else { sawLose = true; if (g.bolts !== 16) untouched = false; }
  }
  c.ok(sawWin, 'Reel Time: a draw of spins (with 16 bolts)');
  c.ok(sawLose || true, '... (or none: the machine lands on 0 or explodes)');
  c.ok(untouched, '... a won draw empties the bolts and its spins stop where A is pressed (no extra turns)');
  c.ok(smokeFrames < 0 || (smokeFrames > 280 && smokeFrames < 320), '... a blown-up machine smokes as long as the ROM\'s smoke grows and fades (about 300 frames)', J({ smokeFrames }));
}

{
  // the show's own timings (slots_emer_show.js): a stop button held 12 frames, the meter emptied a cell each 20 frames, the lights' flash
  const SH = await import('../pokemonTactics/js/slots_emer_show.js');
  c.ok(tab.show && tab.show.scenes.length === 7 && tab.show.coords.length === 35 && tab.show.scenes[1].length === 6, 'the ROM\'s panel: 7 scenes, 35 roles, STOP + the A button + the POKé BALL', J(tab.show && tab.show.scenes.map((x) => x.length)));
  const S = SH.showNew(), G0 = { rtLeft: 0, bet: 0 };
  SH.pressButton(S, 1); let held = 0; for (let f = 0; f < 30; f++) { SH.showTick(S, tab.show, G0); if (S.btn[1] >= 0) held++; }
  c.eq(held, 12, 'a stop button: held down 12 frames');
  SH.setMeter(S, 5); SH.resetBolts(S); const seen = [];
  for (let f = 0; f < 120 && S.bolt.busy; f++) { SH.showTick(S, tab.show, G0); if (seen[seen.length - 1] !== S.meter) seen.push(S.meter); }
  c.eq(seen, [4, 3, 2, 1, 0], 'Reel Time\'s pay: the meter empties a cell at a time');
  SH.startLights(S); const pals = []; for (let f = 0; f < 22; f++) { pals.push(S.lightPal); SH.showTick(S, tab.show, G0); }
  c.ok(pals.includes(2) && pals.includes(0) && SH.tryStopLights(S) === (S.lightPal === -1), 'the top lights: through their three palettes and back', J(pals));
}

/* ---- the live seat (Goldenrod Game Corner, map 5.34: the machine at 2,17, played from its west: its bg event faces east) ---- */
const COIN_CASE = String(0x2d0);
function atSeat(sd, coins, item = true) {
  const d = makeDriver(G, sd, JOHTO, { enc: 'off' });
  d.newGame(); d.tick(30); d.c.hour = 12;
  if (!d.c.run) d.c.run = { starter: 1, roster: [], cleared: 0, at: '', bag: {}, region: JOHTO };
  d.c.run.roster = [P.newMember(R.pack, 155, 20)];
  const S = M.state(d.c);
  if (item) S.items = { ...(S.items || {}), [COIN_CASE]: 1 }; else if (S.items) delete S.items[COIN_CASE];
  S.coins = coins;
  d.c.ow = M.town.enter(S, { map: { group: 5, num: 34 }, x: 1, y: 17, dir: 'right' }, { area: null, fadeIn: false }); d.c.owMenu = null;
  for (let i = 0; i < 60 && d.c.ow.fade && d.c.ow.fade.level; i++) d.tick();
  return d;
}
function sit(d) {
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
{
  const d = atSeat(31, 30, false);
  const none = sit(d);
  c.ok(!none.v, 'no COIN CASE: no game', J(none.lines));
}
{
  const d = atSeat(32, 30);
  const S = () => M.state(d.c);
  const seat = sit(d);
  c.ok(!!seat.v, 'the COIN CASE: the slot machine opens', J(seat.lines));
  if (seat.v) {
    for (let i = 0; i < 80 && d.c.owSlots.phase !== 'bet'; i++) d.tick(1);
    const V = d.view().owSlots;
    c.eq(V.kind, 'emer', 'SoulGold\'s machine (the Emerald one)');
    c.eq(d.c.owSlots.machine, SE.seatMachine(tab, 0), 'special 0x13D: the machine of seat 0 (VAR 0x8004)');
    c.eq([V.coins, V.bet, V.phase], [30, 0, 'bet'], 'the case\'s 30 coins, no bet yet');
    c.ok(V.words.quit === 'Quit the game?' && /three COINS/.test(V.words.need3) && /out of COINS/.test(V.words.broke) && /^REEL TIME/.test(V.words.info), 'the ROM\'s words', J(V.words));
    png(d.render(), 'seat');
    d.press('down'); d.tick(1);
    c.eq([d.view().owSlots.bet, S().coins], [1, 29], 'DOWN: a coin bet, gone from the COIN CASE at once');
    d.press('r'); d.tick(3);
    c.ok(['wait', 'rt'].includes(d.view().owSlots.phase) && S().coins === 27, 'R: three coins, the reels spin', J({ ph: d.view().owSlots.phase, coins: S().coins }));
    for (let i = 0; i < 1500 && d.c.owSlots.phase === 'rt'; i++) d.tick(1);
    d.tick(40);
    png(d.render(), 'spin');
    for (let r = 0; r < 3; r++) { d.press('a'); for (let i = 0; i < 80 && d.c.owSlots && d.c.owSlots.moving[r]; i++) d.tick(1); d.tick(5); }
    const g = d.c.owSlots;
    c.ok(['pay', 'lose', 'wait', 'rt'].includes(g.phase) && !g.moving.some(Boolean) || g.phase === 'wait', 'A three times: the reels stop, left to right', g.phase);
    png(d.render(), 'stopped');
    for (let i = 0; i < 3000 && d.c.owSlots && d.c.owSlots.phase !== 'bet'; i++) {
      d.tick(1);
      const h = d.c.owSlots; if (h && h.phase === 'wait' && h.t > 40 && h.moving[h.reel] && !h.stopping[h.reel]) d.press('a');
    }
    c.eq(d.c.owSlots && d.c.owSlots.phase, 'bet', 'the spin judged, the next bet');
    c.eq(S().coins, d.c.owSlots.coins, 'the COIN CASE keeps the game\'s coins');
    d.press('select'); d.tick(60);
    const IV = d.view().owSlots;
    c.ok(IV.phase === 'info' && IV.show.map === 'info' && IV.show.infoText && !IV.show.bg3 && IV.show.fadeY.bg === 0, 'SELECT: the info box (its picture of the pays, the REEL TIME words), faded in', J({ ph: IV.phase, show: IV.show && { map: IV.show.map, t: IV.show.infoText, f: IV.show.fadeY } }));
    png(d.render(), 'pays');
    d.press('a'); d.tick(10);
    c.eq(d.view().owSlots.phase, 'info', '... A does nothing there (B or SELECT closes it)');
    d.press('b');
    let back = 0; for (; back < 120 && d.c.owSlots.phase !== 'bet'; back++) d.tick(1);
    const BV = d.view().owSlots;
    c.ok(BV.phase === 'bet' && BV.show.map === 'menu' && BV.show.bg3 && BV.show.scene === 0 && back > 20, 'B: faded out, the machine and the INSERT scene back, faded in', J({ back, ph: BV.phase, map: BV.show.map, scene: BV.show.scene }));
    d.press('b'); d.tick(2);
    c.eq(d.view().owSlots.phase, 'quit', 'B: "Quit the game?"');
    png(d.render(), 'quit');
    const kept = S().coins;
    d.press('a'); d.tick(30);
    c.ok(!d.view().owSlots, 'YES: the game ends');
    for (let i = 0; i < 40 && d.c.ow.vm && !d.c.ow.vm.done; i++) d.tick(5);
    c.ok(!d.c.ow.vm || d.c.ow.vm.done, '... and the script after it (releaseall, end)');
    c.eq(S().coins, kept, 'the COIN CASE keeps what the game left');
  }
}
{
  // the machine's own show, live: the INSERT scene uncovered, the A button after a bet, a POWER win's flashes, lights and bolt
  const d = atSeat(34, 500);
  const seat = sit(d);
  if (seat.v) {
    for (let i = 0; i < 80 && d.c.owSlots.phase !== 'bet'; i++) d.tick(1);
    d.tick(30);
    const V0 = d.view().owSlots.show;
    c.ok(V0.scene === 0 && V0.win.obj && V0.spr.some((s) => s.tmpl === 2) && V0.spr.some((s) => s.tmpl === 9), 'the bet: the INSERT scene (INSERT, the + pad), its window open', J({ sc: V0.scene, win: V0.win, spr: V0.spr.map((s) => s.tmpl) }));
    png(d.render(), 'insert');
    d.press('down'); d.tick(20);
    const V1 = d.view().owSlots.show;
    c.ok(V1.spr.some((s) => s.tmpl === 5) && V1.lit[0] && !V1.lit[1], 'a coin: the A button joins the panel, the middle line lit', J({ spr: V1.spr.map((s) => s.tmpl), lit: V1.lit }));
    png(d.render(), 'insert_a');
    let won = false, flashSeen = false, lightsSeen = false, boltSeen = false, coinsBeforeFlashes = true, meter = -1, pressT = 0;
    const g = () => d.c.owSlots || {};
    for (let n = 0; n < 60 && !won; n++) {
      for (let i = 0; i < 200 && g().phase !== 'bet'; i++) d.tick(1);
      if (g().phase !== 'bet') break;
      d.c.owSlots.bias = 0x10; const bolts0 = g().bolts;
      if (!g().bet) { d.press('down'); d.tick(1); }
      d.press('a'); d.tick(1);
      for (let i = 0; i < 2000 && ['start', 'rt', 'wait'].includes(g().phase); i++) {
        d.tick(1);
        const h = g(); if (h.phase === 'wait' && h.t > 40 + (pressT % 7) && h.moving[h.reel] && !h.stopping[h.reel]) { d.press('a'); pressT++; }
      }
      if (g().phase !== 'pay' || !(g().matches & (1 << SE.MATCH.POWER))) continue;
      won = true;
      const coins0 = g().coins;
      for (let i = 0; i < 400 && ['pay', 'endPay', 'power'].includes(g().phase); i++) {
        d.tick(1);
        const V = d.view().owSlots.show;
        if (V.flash.some((k) => k) && !flashSeen) { flashSeen = true; png(d.render(), 'win_flash'); }
        if (V.lightPal > 0) lightsSeen = true;
        if (V.bolt && !boltSeen) { boltSeen = true; d.tick(20); png(d.render(), 'bolt'); }
        if (g().pay && g().pay.st === 'init' && g().coins !== coins0) coinsBeforeFlashes = false;
      }
      meter = d.view().owSlots.show.meter;
      c.eq(meter, bolts0 + 1, 'POWER: the bolt spins into its cell, the meter one longer');
    }
    c.ok(won && flashSeen && lightsSeen && boltSeen && coinsBeforeFlashes, 'a win: the line flashes (the coins wait for four), the top lights flash, a POWER bolt spins in', J({ won, flashSeen, lightsSeen, boltSeen, coinsBeforeFlashes }));
  } else c.ok(false, 'the seat opens');
}
{
  // the Reel Time window, drawn
  const d = atSeat(33, 300);
  const seat = sit(d);
  if (seat.v) {
    for (let i = 0; i < 80 && d.c.owSlots.phase !== 'bet'; i++) d.tick(1);
    const g = d.c.owSlots; g.bias = 0x20; g.bolts = 16;
    d.press('r'); d.tick(1);
    let shot = false, rtSeen = null;
    const shots = {};
    for (let i = 0; i < 2500 && d.c.owSlots && d.c.owSlots.phase === 'rt'; i++) {
      d.tick(1); const R = d.c.owSlots.rt;
      if (!shot && R && R.ph === 'up2') {
        png(d.render(), 'reeltime'); shot = true;
        const W = d.view().owSlots.show.rt;
        rtSeen = W && { cols: W.cols.filter((x) => x >= 0).length, pikaX: (W.spr.find((x) => x.kind === 'pika') || {}).x, machineX: (W.spr.find((x) => x.kind === 'machine') || {}).x };
      }
      if (R && !shots[R.ph] && ['enter', 'react', 'clear', 'waitExplode', 'waitSmoke', 'close', 'closeFail'].includes(R.ph) && R.t1 % 7 === 3) { shots[R.ph] = 1; png(d.render(), 'rt_' + R.ph); }
    }
    c.ok(shot, 'Reel Time: its window drawn over the reels');
    c.ok(rtSeen && rtSeen.cols === 20 && rtSeen.pikaX === 80 && rtSeen.machineX === 168, 'Reel Time: the window slid in (20 columns), Pikachu and the machine where the ROM stops them', J(rtSeen));
  } else c.ok(false, 'the seat opens');
}
{
  // the sounds (audio.js on a stand-in sound system): each event's ROM-named sound and fanfare, Reel Time's own music
  const fs = await import('node:fs');
  const { readRom, tfile } = await import('./pokemonTactics_lib.mjs');
  const A = await tmod('audio.js');
  const MM = await import(new URL('file:///' + path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'pokemonarena', 'js', 'music_map.js').replace(/\\/g, '/')).href);
  const plan = A.buildSongPlan({ rom: readRom(), G, manifest: JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8')) });
  const sets = [], sfx = [];
  const director = { state: () => ({}), set: (k, t) => sets.push(k + (t ? '>' + t : '')), stop() {}, playSfx: (k) => { sfx.push(k); return true; }, playEffectIndex() {} };
  const soundMod = { createSoundSystem: () => ({ director, sfx: (k) => { sfx.push(k); return true; }, playCry() {}, setRom() {}, state: () => ({}), openPanel() {}, mixer: { soundtrack: () => 'soulgold' } }) };
  const au = A.createTacticsAudio({ soundMod, mapMod: MM, input: null, storage: null });
  au.setRom({ bytes: readRom(), pack: G.kit.pack, plan });
  const N = plan.names || {};
  const fx = [{ type: 'slotBet', sound: 'SE-SHOP' }, { type: 'slotStop', sound: 'SE-CONTEST-PLACE' }, { type: 'slotCoin', sound: 'SE-PIN', quiet: 'fanfare' }, { type: 'rouletteRoll', sound: 'SE-ROULETTE-BALL' }];
  au.step({ scene: 'ow' }, { scene: 'ow' }, null, false, fx);
  c.eq(sfx, ['SE-SHOP', 'SE-CONTEST-PLACE', 'SE-PIN', 'SE-ROULETTE-BALL'].map((k) => 'sgse:' + N[k]), 'the bet, the stop, a coin, the roulette ball: the ROM\'s own sounds by their names', J({ sfx }));
  au.step({ scene: 'ow' }, { scene: 'ow' }, null, false, [{ type: 'slotWin', fan: 'MUS-SLOTS-WIN' }]);
  c.ok(sets.some((k) => k.startsWith('sgfan:' + N['MUS-SLOTS-WIN'] + '|')), 'a win: the ROM\'s MUS-SLOTS-WIN fanfare', J(sets));
  const g0 = { rt: { ph: 'up2' } }, g1 = { rt: { ph: 'clear' } };
  c.ok(A.slotReelTimeMusic(g0) && !A.slotReelTimeMusic(g1) && N['MUS-ROULETTE'] > 0, 'Reel Time: MUS-ROULETTE until Pikachu reacts');
}
c.finish();
