// tools/pokemonTactics_safari_test.mjs -- THE SAFARI ZONE (RULES.md "The Safari Zone"). Checks, against Ultra Violet's own code and scripts:
//   the module: the ROM's gSpecials entries, the menu's and the balls box's ROM words, the species' catch and flee rates, the battle's factors,
//   the flee odds (watching, angry, eating), ROCK and BAIT, the wild Pokemon's turn, 30 balls running out, RUN; the live game: the entrance's
//   own script takes $500 and starts the game (30 SAFARI BALLS, 600 steps), a step counts down, a wild Pokemon met is the safari battle (no
//   board battle) with the ROM's lines, a ball that catches it puts it in the party (the CAUGHT screen), the balls left kept, the last ball
//   missing is the ROM's "Game over!" and the PA warps the player back to the entrance ("Did you catch your fair share?"), the steps running
//   out is the PA's "Time's up!" and the same way out; the game under way is saved. Screens in out/safari.
//   node tools/pokemonTactics_safari_test.mjs
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics safari zone');
const SHOTS = outDir('safari');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };
const SF = await tmod('safari.js');
const P = await tmod('progress.js');
const { decodeText } = await import('../pokemonarena/js/charset.js');
const { OPS_FRLG } = await tmod('script_ops_frlg.js');

const G = await buildStoryGame();
if (!G) { console.log('  (no Ultra Violet ROM: the safari checks skipped)'); c.finish(); process.exit(0); }
const R = G.regions[ZONE], M = R.storyMode, rom = R.kit.rom, T = SF.SAFARI_ROM.frlg;

/* ---- the module ---- */
c.ok(SF.safariOk(rom, T), 'gSpecials 0xCD / 0xCE are EnterSafariMode / ExitSafariMode');
c.eq(OPS_FRLG.specials[0xcd] + ' ' + OPS_FRLG.specials[0xce] + ' ' + OPS_FRLG.specials[0x130], 'safariEnter safariExit boxRoom', 'the script specials by meaning');
c.eq(SF.menuWords(rom, T.text.menu, decodeText, OPS_FRLG.textCodes.extLen), [['BALL', 'BAIT'], ['ROCK', 'RUN']], 'the menu: the ROM\'s four words');
c.eq([SF.menuWords(rom, T.text.balls, decodeText, OPS_FRLG.textCodes.extLen), SF.menuWords(rom, T.text.left, decodeText, OPS_FRLG.textCodes.extLen)], [[['SAFARI BALLS']], [['Left:']]], 'the balls box: the ROM\'s words');
const rates = (sp) => { const r = SF.safariRates(rom, T, sp); return [r.catchRate, r.fleeRate]; };
c.eq([rates(113), rates(127), rates(111), rates(147)], [[30, 125], [45, 125], [120, 75], [45, 100]], 'catch and flee rates: CHANSEY, PINSIR, RHYHORN, MAGIKARP (gBaseStats)');
const ch = SF.safariStart({ species: 113, level: 25, balls: 30, catchRate: 30, fleeRate: 125 });
c.eq([ch.catchF, ch.escF], [2, 9], 'CHANSEY: catch factor 30*100/1275 = 2, escape factor 125*100/1275 = 9');
c.eq(SF.safariStart({ species: 1, level: 5, balls: 30, catchRate: 45, fleeRate: 0 }).escF, 2, 'the escape factor is at least 2');
c.eq(SF.fleePct(ch), 45, 'watching: flees 5 x 9 = 45% of turns');
c.eq(SF.fleePct({ ...ch, angry: 3 }), 90, 'angry: 5 x min(18, 20) = 90%');
c.eq(SF.fleePct({ ...ch, eating: 3 }), 10, 'eating: 5 x max(9 / 4, 1) = 10%');
const seq = (...v) => { let i = 0; return () => v[Math.min(i++, v.length - 1)]; };
{
  const g = SF.safariStart({ species: 113, level: 25, balls: 30, catchRate: 30, fleeRate: 125 });
  SF.safariTurn(g, 'rock', seq(99, 2));                              // no flight (99 >= 45), angry += 2 % 5 + 2 = 4
  c.eq([g.catchF, g.angry, g.eating, g.queue.map((l) => l.t).join(' ')], [4, 3, 0, 'rock angry'], 'ROCK: the catch factor doubles, angry 4, then its turn takes one ("angry")');
  SF.safariTurn(g, 'bait', seq(99, 4));
  c.eq([g.catchF, g.angry, g.eating, g.queue.map((l) => l.t).join(' ')], [3, 0, 5, 'bait eating'], 'BAIT: halved (at least 3), angry gone, eating 6 less one');
  const h = SF.safariStart({ species: 113, level: 25, balls: 30, catchRate: 30, fleeRate: 125 });
  h.angry = 1; h.catchF = 8;
  SF.safariTurn(h, 'bait', seq(99, 0));
  c.eq(h.queue.map((l) => l.t).join(' '), 'bait eating', 'BAIT on an angry Pokemon: angry gone, it eats');
  const k = SF.safariStart({ species: 113, level: 25, balls: 30, catchRate: 30, fleeRate: 125 });
  k.angry = 1; k.catchF = 8; k.eating = 0;
  SF.safariTurn(k, 'rock', seq(99, 0));
  for (let i = 0; i < 6 && k.angry; i++) SF.safariTurn(k, 'ball', seq(99, 65535, 65535, 65535, 65535));
  c.eq([k.angry, k.catchF], [0, 2], 'the last angry turn puts the catch factor back to the species\' own');
  const f = SF.safariStart({ species: 113, level: 25, balls: 30, catchRate: 30, fleeRate: 125 });
  SF.safariTurn(f, 'bait', seq(0, 0));
  c.eq([f.result, f.queue.map((l) => l.t).join(' ')], ['fled', 'bait fled'], 'a flight drawn: the throw, then "Wild ... fled!"');
  const r = SF.safariStart({ species: 113, level: 25, balls: 30, catchRate: 30, fleeRate: 125 });
  SF.safariTurn(r, 'run', seq(0));
  c.eq([r.result, r.queue.map((l) => l.t).join(' ')], ['ran', 'away'], 'RUN: "Got away safely!"');
  const b = SF.safariStart({ species: 113, level: 25, balls: 2, catchRate: 30, fleeRate: 125 });
  b.escF = 0;
  SF.safariTurn(b, 'ball', seq(99, 65535));
  c.eq([b.balls, b.result, b.queue.map((l) => l.t).join(' ')], [1, null, 'used throw broke watch'], 'a ball that misses: one less, "broke free", the Pokemon watches');
  SF.safariTurn(b, 'ball', seq(99, 65535));
  c.eq([b.balls, b.result, b.queue.map((l) => l.t).join(' ')], [0, 'noBalls', 'used throw broke over'], 'the last ball missing: "You\'re out of SAFARI BALLS! Game over!"');
  const y = SF.safariStart({ species: 113, level: 25, balls: 5, catchRate: 30, fleeRate: 125 });
  y.catchF = 255;
  SF.safariTurn(y, 'ball', seq(99));
  c.eq([y.result, y.queue.map((l) => l.t).join(' ')], ['caught', 'used throw gotcha'], 'a sure throw: "Gotcha!"');
  let n = 0, s = 7; const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s >>> 16; };
  for (let i = 0; i < 4000; i++) { const g2 = SF.safariStart({ species: 113, level: 25, balls: 30, catchRate: 30, fleeRate: 125 }); g2.escF = 0; SF.safariTurn(g2, 'ball', rnd); if (g2.caught) n++; }
  c.ok(n > 40 && n < 400, 'CHANSEY at its own factor: a SAFARI BALL catches it now and then (the Gen III shakes)', n);
}
c.eq(SF.noBallsWarp(rom, T), { group: 11, num: 0, warpId: 255, x: 4, y: 1 }, 'the out-of-balls script\'s setwarp: the entrance, 4,1');

/* ---- the live game ---- */
const d = makeDriver(G, 21, ZONE, { enc: 'off' });
d.newGame(); d.tick(30);
if (!d.c.run) d.c.run = { starter: 1, roster: [], cleared: 0, at: '', bag: {}, region: ZONE };
d.c.run.roster = [P.newMember(R.pack, 1, 10)]; d.c.run.money = 3000;
const S = () => M.state(d.c);
function enter(g, nn, x, y, dir = 'up') {
  d.c.ow = M.town.enter(S(), { map: { group: g, num: nn }, x, y, dir }, { area: null, fadeIn: false }); d.c.owMenu = null;
  for (let i = 0; i < 60 && d.c.ow.fade && d.c.ow.fade.level; i++) d.tick();
}
/** A through the script's lines (YES to its questions) until `done`; the lines read */
function through(done, max = 400, min = 0) {
  const lines = [];
  for (let k = 0; k < max && (k < min || !done()); k++) {
    const v = d.view();
    if (v.ow && v.ow.msg && v.ow.msg.screen) { const ln = v.ow.msg.screen.lines.join(' ').trim(); if (ln && lines[lines.length - 1] !== ln) lines.push(ln); }
    d.press('a'); d.tick(8);
  }
  return lines;
}
/** up from 4,5 into the counter's coord trigger (row 3) */
function walkIn() { enter(11, 0, 4, 5, 'up'); for (let k = 0; k < 4 && !(d.c.ow.vm && !d.c.ow.vm.done); k++) { d.press('up'); d.tick(20); } }
walkIn();
const inLines = through(() => d.c.ow.map.group === 1 && !d.c.ow.pending && !(d.c.ow.vm && !d.c.ow.vm.done));
c.ok(inLines.some((l) => l.includes('SAFARI ZONE')) && inLines.some((l) => l.includes('500')), 'the entrance: the ROM\'s own welcome and its $500', J(inLines));
c.eq(d.c.run.money, 2500, '... $500 paid');
c.eq([d.c.ow.map.group, d.c.ow.map.num], [1, 63], '... and the warp into the SAFARI ZONE');
c.eq(S().safari, { balls: 30, steps: 600 }, 'EnterSafariMode: 30 SAFARI BALLS, 600 steps');
c.eq(S().vars[0x406e], 2, 'the entrance\'s var: 2 (in the game)');
d.tick(60);
const st0 = S().safari.steps;
d.press(d.c.ow.player.y > 20 ? 'up' : 'down'); d.tick(30);
c.eq(S().safari.steps, st0 - 1, 'a step: one less');
c.eq(P.unpackStory(JSON.parse(JSON.stringify(P.packStory(S())))).safari, S().safari, 'the game under way is saved');

/** a wild Pokemon met here (the intro done, A pressed) */
function meet(species, level) {
  d.c.owWild = { phase: 'appear', t: 200, species, level, area: 'land', slot: 0, owf: null, seed: 1, fx: 'bars', tod: 0, line: '' };
  d.c.owWildTab = { table: [], odds: [] };
  d.press('a'); d.tick(1);
}
meet(127, 25);
let v = d.view();
c.ok(!!v.owSafari && !d.c.owBattle && d.c.scene === 'ow', 'a wild Pokemon met: the safari battle, not the board');
c.ok(v.owSafari.lines[0].startsWith('What will') && v.owSafari.lines[1] === 'throw?', 'the ROM\'s "What will ... throw?"', J(v.owSafari.lines));
c.eq([v.owSafari.words.menu, v.owSafari.words.balls, v.owSafari.words.left, v.owSafari.balls], [[['BALL', 'BAIT'], ['ROCK', 'RUN']], 'SAFARI BALLS', 'Left:', 30], 'the menu and the balls box');
png(d.render(), 'menu');
d.c.owSafari.escF = 0;                                               // it never flees (the checks below read the lines, not the odds)
d.press('right'); d.tick(1); d.press('a'); d.tick(1);
v = d.view();
c.ok(v.owSafari.lines.join(' ').includes('threw some BAIT') && v.owSafari.lines.join(' ').includes('PINSIR'), 'BAIT: "... threw some BAIT at the PINSIR!"', J(v.owSafari.lines));
png(d.render(), 'bait');
d.press('a'); d.tick(1);
c.ok(d.view().owSafari.lines.join(' ').includes('PINSIR is eating'), '... then "PINSIR is eating!"', J(d.view().owSafari.lines));
d.press('a'); d.tick(1);
c.eq(d.view().owSafari.phase, 'menu', 'back to the menu');
d.c.owSafari.catchF = 255;                                           // a sure throw
d.press('left'); d.tick(1); d.press('a'); d.tick(1);
c.ok(d.view().owSafari.lines.join(' ').includes('used') && d.view().owSafari.lines.join(' ').includes('SAFARI BALL'), 'BALL: "... used SAFARI BALL!"', J(d.view().owSafari.lines));
d.press('a'); d.tick(30);
png(d.render(), 'throw');
d.tick(120);
c.ok(d.view().owSafari.lines.join(' ').includes('Gotcha'), '"Gotcha! PINSIR was caught!"', J(d.view().owSafari.lines));
d.press('a'); d.tick(1);
c.ok(d.view().owSafari && d.view().owSafari.lines.join(' ').includes('POK'), 'a new species: "... data was added to the POKeDEX."', J(d.view().owSafari && d.view().owSafari.lines));
d.press('a'); d.tick(1);
c.eq(d.c.scene, 'caught', 'the CAUGHT screen (the nickname)');
c.ok(d.c.run.roster.some((m) => m.species === 127), 'PINSIR in the party');
c.eq(S().safari.balls, 29, 'one SAFARI BALL used');
d.press('b'); d.tick(2);
c.eq(d.c.scene, 'ow', 'back to the field');
// the last ball missing
S().safari.balls = 1;
meet(147, 10);
d.c.owSafari.escF = 0; d.c.owSafari.catchF = 0;
d.press('a'); d.tick(1);
const outLines = [];
for (let i = 0; i < 40 && d.c.owSafari; i++) { const l = d.view().owSafari.lines.join(' '); if (outLines[outLines.length - 1] !== l) outLines.push(l); d.tick(30); d.press('a'); d.tick(1); }
c.ok(outLines.some((l) => l.includes('Game over')), 'the last ball missing: "You\'re out of SAFARI BALLS! Game over!"', J(outLines));
c.ok(!S().safari, 'ExitSafariMode: the game is over');
c.eq(S().vars[0x406e], 3, 'the entrance\'s var: 3');
const back = through(() => d.c.ow.map.group === 11 && !(d.c.ow.vm && !d.c.ow.vm.done) && !d.c.ow.pending, 400, 30);
c.eq([d.c.ow.map.group, d.c.ow.map.num, d.c.ow.player.x], [11, 0, 4], 'the field warps the player back to the entrance');
c.ok(back.some((l) => l.includes('fair share')), '... "Did you catch your fair share? Come again!"', J(back));
// the steps running out
d.c.run.money = 3000;
walkIn();
through(() => d.c.ow.map.group === 1 && !d.c.ow.pending && !(d.c.ow.vm && !d.c.ow.vm.done));
d.tick(60);
S().safari.steps = 1;
d.press(d.c.ow.player.y > 20 ? 'up' : 'down'); d.tick(30);
const up = through(() => d.c.ow.map.group === 11 && !(d.c.ow.vm && !d.c.ow.vm.done) && !d.c.ow.pending, 400, 30);
c.ok(up.some((l) => l.includes('Time\'s up')), 'the last step: the PA\'s "Ding-dong! Time\'s up!"', J(up));
c.ok(!S().safari && d.c.ow.map.group === 11, '... the game over, back at the entrance');
// leaving early: down through the zone's own door
d.c.run.money = 3000;
walkIn();
through(() => d.c.ow.map.group === 1 && !d.c.ow.pending && !(d.c.ow.vm && !d.c.ow.vm.done));
d.tick(60);
const early = []; for (let k = 0; k < 80; k++) { const vv = d.view(); if (vv.ow && vv.ow.msg && vv.ow.msg.screen) { const ln = vv.ow.msg.screen.lines.join(' ').trim(); if (ln && early[early.length - 1] !== ln) early.push(ln); } d.press(k < 3 ? 'down' : 'a'); d.tick(15); }
c.ok(early.some((l) => l.includes('leave the SAFARI ZONE early')), 'walking out: "Are you going to leave the SAFARI ZONE early?"', J(early));
c.ok(!S().safari && (S().vars[0x406e] | 0) === 0, '... YES: the game over');
// a full party and a full PC: the counter's refusal
d.c.run.money = 3000;
d.c.run.roster = Array.from({ length: 6 }, () => P.newMember(R.pack, 1, 10));
d.c.run.box = Array.from({ length: 420 }, () => P.newMember(R.pack, 1, 5));
walkIn();
const full = through(() => !(d.c.ow.vm && !d.c.ow.vm.done) && !d.c.ow.pending, 200, 4);
c.ok(full.some((l) => l.includes('PC BOX is full')) && !S().safari && d.c.run.money === 3000, 'a full party and PC: "Excuse me! Your PC BOX is full.", no game, no money taken', J(full));
c.finish();
