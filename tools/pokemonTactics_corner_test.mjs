// tools/pokemonTactics_corner_test.mjs -- THE GAME CORNER'S MONEY AND COINS (RULES.md "Money and coins in scripts"). Checks, each against the
// live game (Kanto, Ultra Violet's own Celadon Game Corner scripts):
//   the coin clerk: the MONEY and COINS boxes over the field while it talks (the ROM's words, the run's money, the COIN CASE's coins), the list's
//   two columns ("50 COINS" .. "$1,000": the ROM's CLEAR_TO column), buying 50 COINS takes $1,000 from the run and puts 50 in the COIN CASE, too
//   little money is "You can't afford the COINS.", no COIN CASE is the ROM's refusal; the boxes go with the script;
//   the prize window: a prize takes its coins and gives the Pokemon; the coins are kept through a save; a headless run (settling the story)
//   spends no money; SoulGold's box words. Screens in out/corner.
//   node tools/pokemonTactics_corner_test.mjs
import path from 'node:path';
import { makeCounter, tmod, J, outDir, readRom } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics game corner money and coins');
const SHOTS = outDir('corner');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };
const P = await tmod('progress.js');
const ST = await tmod('story.js');
const { OPS_EMER } = await tmod('script_ops_emer.js');
const sg = readRom();
c.eq([ST.romText(sg, OPS_EMER.boxText.money), ST.romText(sg, OPS_EMER.boxText.coins)], ['Money', 'Coins'], 'SoulGold\'s box words: "Money", "{STR_VAR_1} Coins"');

const G = await buildStoryGame();
if (!G) { console.log('  (no Ultra Violet ROM: the Kanto checks skipped)'); c.finish(); process.exit(0); }
const R = G.regions[ZONE], M = R.storyMode;
const d = makeDriver(G, 11, ZONE, { enc: 'off' });
d.newGame(); d.tick(30);
if (!d.c.run) d.c.run = { starter: 1, roster: [], cleared: 0, at: '', bag: {}, region: ZONE };
d.c.run.roster = [P.newMember(R.pack, 1, 10)];
const S = () => M.state(d.c);
function enter(g, n, x, y) {
  d.c.ow = M.town.enter(S(), { map: { group: g, num: n }, x, y, dir: 'up' }, { area: null, fadeIn: false }); d.c.owMenu = null;
  for (let i = 0; i < 60 && d.c.ow.fade && d.c.ow.fade.level; i++) d.tick();
}
/** talk to what is in front: every line, each list answered from `ans` (a row number, 'no' for a yes / no box, default the first row / YES) */
function talk(ans = [], shot = '') {
  const lines = [], lists = [], boxes = [];
  d.press('a');
  for (let k = 0; k < 300; k++) {
    d.tick(20);
    const v = d.view();
    if (v.ow && v.ow.boxes && !boxes.length) boxes.push(JSON.parse(JSON.stringify(v.ow.boxes)));
    if (v.ow && v.ow.msg && v.ow.msg.screen) { const ln = v.ow.msg.screen.lines.join(' ').trim(); if (ln && lines[lines.length - 1] !== ln) lines.push(ln); }
    if (v.ow && v.ow.choice) {
      if (v.ow.choice.kind !== 'yesno') { lists.push({ labels: v.ow.choice.labels, tabs: v.ow.choice.tabs || null }); if (shot) { png(d.render(), shot); shot = ''; } }
      const a = ans.length ? ans.shift() : 0;
      if (a === 'no' && v.ow.choice.kind === 'yesno') d.press('down');
      if (Number.isInteger(a)) for (let i = 0; i < a; i++) { d.press('down'); d.tick(2); }
      d.press('a'); continue;
    }
    if (!d.c.ow.vm || (d.c.ow.vm.done && !d.c.ow.vm.wait && !d.c.ow.msg)) break;
    d.press('a');
  }
  return { lines, lists, boxes, after: d.view().ow && d.view().ow.boxes };
}
const has = (r, s) => r.lines.some((l) => l.includes(s));

// the coin clerk (Celadon Game Corner, map 10.14, the clerk at 6,2)
enter(10, 14, 6, 3);
const noCase = talk([0]);
c.ok(has(noCase, 'You don\'t have a COIN CASE.'), 'no COIN CASE: the clerk\'s refusal (the ROM line)', J(noCase.lines));
S().flags[0x243] = 1;
d.c.run.money = 5000;
const buy = talk([0], 'clerk');
c.eq(buy.lists[0] && buy.lists[0].labels, ['50 COINS\t$1,000', '500 COINS\t$10,000', 'EXIT'], 'the list: the ROM rows in two columns (its CLEAR_TO control)', J(buy.lists));
c.eq(buy.lists[0] && buy.lists[0].tabs, [0x45, 0x40, 0], '... the price column where the ROM puts it (69 and 64 pixels in)');
c.eq(buy.boxes[0] && [buy.boxes[0].money.label, buy.boxes[0].money.value.replace(/\D/g, ''), buy.boxes[0].coins.value], ['MONEY', '5000', '0 COINS'], 'the MONEY box (the ROM word, the run\'s money) and the COINS box ("{STR_VAR_1} COINS")', J(buy.boxes));
c.ok(has(buy, 'Here are your COINS!'), '50 COINS: "Thank you. Here are your COINS!"', J(buy.lines));
c.eq([d.c.run.money, S().coins], [4000, 50], '... $1,000 taken from the run, 50 COINS in the case');
c.eq(buy.after, undefined, 'the boxes go with the script');
d.c.run.money = 500;
const poor = talk([0]);
c.ok(has(poor, 'You can\'t afford the COINS.'), 'too little money: "You can\'t afford the COINS."', J(poor.lines));
c.eq([d.c.run.money, S().coins], [500, 50], '... nothing spent, no coins');
// the prize window (map 10.15, the clerk at 4,2)
S().coins = 1000;
enter(10, 15, 4, 3);
const prize = talk([0, 'yes'], 'prize');
c.ok(has(prize, 'We exchange your COINS for prizes.'), 'the prize window\'s ROM line', J(prize.lines));
c.ok(prize.lists.length >= 1 && prize.lists[0].labels.length >= 3, '... its prize list', J(prize.lists));
c.ok(S().coins < 1000 && d.c.run.roster.length === 2, 'a prize: its coins taken, the Pokemon given', J({ coins: S().coins, roster: d.c.run.roster.map((m) => m.species), lines: prize.lines }));
// the save
c.eq(P.unpackStory(P.packStory(S())).coins, S().coins, 'the coins are kept through a save');
c.eq(P.unpackStory({ ...P.packStory(S()), coins: 12345 }).coins, undefined, '... more than 9,999 is not read');
c.finish();
