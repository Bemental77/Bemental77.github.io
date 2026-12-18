// tools/pokemonTactics_berry_test.mjs -- BERRY TREES (RULES.md "Berry trees"). Checks, each against the live game:
//   berry.js: the ROM's berry numbers (Cheri: 4 to 15 berries, 12 hours), the new game's 42 trees, a stage's minutes with and without mulch, the
//   yield with no water and with each stage watered, the growth from planted to berries, berries left on the tree dropping and sprouting again until
//   the 10th time, the watering marks by stage;
//   the overworld (Johto, Route 30's tree, SoulGold's own berry-tree script): the tree starts with berries (drawn), A finds and picks them (the
//   bag gains them, the soil is bare and nothing is drawn), then the bag's berries are listed by their ROM names and one is planted; the
//   SQUIRTBOTTLE waters it; the device's clock grows it through every stage (each stage's ROM line, picture and anim); the watered tree gives more
//   berries than an unwatered one; mulch goes down before planting; no special of the script is left unknown; the trees are saved. Screens in
//   out/berry.
//   node tools/pokemonTactics_berry_test.mjs
import path from 'node:path';
import { makeCounter, tmod, J, outDir, readRom } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, JOHTO } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics berry trees');
const SHOTS = outDir('berry');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };

const BE = await tmod('berry.js');
const P = await tmod('progress.js');
const G = await buildJohtoGame({ withUv: false, parts: true });
const R = G.regions[JOHTO], M = R.storyMode, rom = readRom();
const T = BE.BERRY_ROM.emer;
const rnd0 = (s = 7) => () => { s = (Math.imul(s >>> 0 || 1, 1103515245) + 12345) >>> 0; return s >>> 16; };

/* ---- berry.js ---- */
{
  const ch = BE.berryInfo(rom, T, 1);
  c.eq(ch, { b: 1, item: 514, max: 15, min: 4, growth: 12 }, 'Cheri (berry 1, item 514): 4 to 15 berries, 12 hours (gBerries)');
  c.eq(BE.berryInfo(rom, T, 69), null, 'no berry 69 (the table holds 68)');
  c.eq([BE.berryOfItem(T, 514), BE.berryOfItem(T, 581), BE.berryOfItem(T, 513), BE.itemOfBerry(T, 2)], [1, 68, 0, 515], 'items 514..581 are berries 1..68');
  const nt = BE.newTrees(rom, T);
  c.eq(nt.length, 42, 'the new game sets 42 trees (setberrytree)');
  c.eq([nt[0], nt[nt.length - 1]], [[90, 1, 5], [4, 62, 5]], '... the first tree 90 with Cheri berries, the last tree 4 with berry 62, all ready to pick');
  c.ok(nt.every((t) => t[2] === 5), '... every one at the berries stage');
  c.eq([BE.stageMinutes(rom, T, 1), BE.stageMinutes(rom, T, 1, 1), BE.stageMinutes(rom, T, 1, 2), BE.stageMinutes(rom, T, 99)], [180, 135, 270, 180],
    'a stage lasts growth x 15 minutes (Cheri 180), GROWTH MULCH x 3/4, DAMP MULCH x 3/2, 180 for a berry past the table');
  const t0 = { b: 1, st: 4, m: 0, y: 0, w: 0, rg: 0, stop: 0, left: 0 };
  c.eq(BE.calcYield(rom, T, t0, rnd0()), 4, 'no water: the fewest berries (4)');
  c.eq(BE.calcYield(rom, T, { ...t0, m: 5 }, rnd0()), 6, '... RICH MULCH adds 2');
  const ys = new Set(); for (let s = 1; s < 60; s++) ys.add(BE.calcYield(rom, T, { ...t0, w: 15 }, rnd0(s)));
  c.ok(Math.min(...ys) >= 12 && Math.max(...ys) === 15, 'every stage watered: 12 to 15 berries', J([...ys]));
  const ys1 = new Set(); for (let s = 1; s < 60; s++) ys1.add(BE.calcYield(rom, T, { ...t0, w: 1 }, rnd0(s)));
  c.ok(Math.min(...ys1) >= 4 && Math.max(...ys1) <= 7, 'one stage watered: 4 to 7', J([...ys1]));
  // the growth
  const s = { trees: {}, at: 0 }, tr = BE.treeOf(s, 5), rnd = rnd0();
  BE.plant(rom, T, tr, 1, rnd);
  c.eq([tr.b, tr.st, tr.left, tr.stop], [1, 1, 180, 0], 'planted: stage 1, 180 minutes to the next');
  const stages = [];
  for (let k = 0; k < 4; k++) { BE.advance(rom, T, s, s.at + 180, rnd); stages.push(tr.st); }
  c.eq(stages, [2, 3, 4, 5], 'each 180 minutes a stage: sprouted, taller, flowering, berries');
  c.eq([tr.y, tr.left], [4, 720], '... the berries (4: not watered) stay 4 stages (720 minutes)');
  BE.advance(rom, T, s, s.at + 720, rnd);
  c.eq([tr.st, tr.y, tr.rg], [2, 0, 1], 'berries not picked drop: it sprouts again (once)');
  BE.advance(rom, T, s, s.at + 9 * (3 * 180 + 720), rnd);
  c.eq([tr.b, tr.st], [0, 0], '... the 10th time it is gone');
  const w = { b: 1, st: 1, w: 0 }, marks = [];
  for (const st of [1, 2, 3, 4, 5]) { w.st = st; w.w = 0; BE.water(w); marks.push(w.w); }
  c.eq(marks, [1, 2, 4, 8, 0], 'watering marks the stage (planted, sprouted, taller, flowering); berries take none');
  const st2 = { trees: {}, at: 0 }, t2 = BE.treeOf(st2, 1);
  BE.mulch(T, t2, 182); BE.plant(rom, T, t2, 1, rnd);
  BE.advance(rom, T, st2, 4 * 180, rnd);
  c.eq([t2.m, t2.st, t2.left], [3, 5, 1080], 'STABLE MULCH (item 182) put down first stays: its berries last 6 stages');
}

/* ---- the overworld ---- */
const d = makeDriver(G, 11, JOHTO, { enc: 'off' });
d.newGame(); d.tick(30); d.c.hour = 12; d.c.mins = 1000000;
if (!d.c.run) d.c.run = { starter: 1, roster: [], cleared: 0, at: '', bag: {}, region: JOHTO };
if (!d.c.run.roster.length) d.c.run.roster.push(P.newMember(R.pack, 1, 10));
const S = () => M.state(d.c);
const TREE = { g: 0, n: 2, x: 18, y: 49 };
const enter = () => {
  d.c.ow = M.town.enter(S(), { map: { group: TREE.g, num: TREE.n }, x: TREE.x, y: TREE.y + 1, dir: 'up' }, { area: null, fadeIn: false }); d.c.owMenu = null;
  for (let i = 0; i < 60 && d.c.ow.fade && d.c.ow.fade.level; i++) d.tick();
};
const treeObj = () => d.c.ow.objs.find((o) => o.x === TREE.x && o.y === TREE.y);
const tree = () => S().berry.trees[treeObj().range];
const actor = () => { const v = d.view(); return v.ow ? v.ow.actors.find((a) => a.id === treeObj().id) : undefined; };
/** talk to the tree: every line it says, each choice answered from `ans` ('yes' | 'no' | 'first') */
function talk(ans = [], shot = '') {
  const lines = [], lists = [];
  d.press('a');
  for (let k = 0; k < 200; k++) {
    d.tick(20);
    const v = d.view();
    if (shot && k === 0) png(d.render(), shot);
    if (v.ow && v.ow.msg && v.ow.msg.screen) { const ln = v.ow.msg.screen.lines.join(' ').trim(); if (ln && lines[lines.length - 1] !== ln) lines.push(ln); }
    if (v.ow && v.ow.choice) {
      if (v.ow.choice.kind === 'dyn') lists.push(v.ow.choice.labels);
      const a = ans.shift() || 'yes';
      if (a === 'no' && v.ow.choice.kind === 'yesno') d.press('down');
      if (a === 'b') { d.press('b'); continue; }
      d.press('a'); continue;
    }
    if (!d.c.ow.vm || (d.c.ow.vm.done && !d.c.ow.vm.wait && !d.c.ow.msg)) break;
    d.press('a');
  }
  return { lines, lists };
}

enter();
png(d.render(), 'route30-tree');
c.eq(tree() && [tree().b, tree().st], [1, 5], 'Route 30\'s tree starts with Cheri berries (the new game\'s list)');
c.eq(actor() && actor().berry, { b: 1, st: 5 }, '... and is drawn as one');
const pick = talk(['yes'], 'pick');
c.ok(pick.lines.includes('You found 4 Cheri Berries!'), 'A: "You found 4 Cheri Berries!" (the ROM line, its plural name)', J(pick.lines));
c.ok(pick.lines.some((l) => l.includes('picked the 4 Cheri Berries.')), '... picked', J(pick.lines));
c.ok(pick.lines.some((l) => l.includes('soft and loamy state')), '... the soil is bare again', J(pick.lines));
c.eq(S().items['514'], 4, 'the bag gains the 4 Cheri Berries');
c.eq([tree().b, tree().st], [0, 0], 'the tree is bare soil');
c.eq(actor(), undefined, '... and nothing is drawn there');
const plantT = talk(['yes', 'first'], 'plant');
c.ok(plantT.lines.includes('It\'s soft, loamy soil. Want to plant a Berry?'), 'A at the soil: the ROM asks to plant a berry', J(plantT.lines));
c.eq(plantT.lists[0], ['Cheri Berry'], '... the bag\'s berries by their ROM names');
c.ok(plantT.lines.some((l) => l.includes('planted one Cheri Berry in')), '... one is planted', J(plantT.lines));
c.eq([tree().b, tree().st, S().items['514']], [1, 1, 3], '... the tree is planted and the bag has one fewer');
c.eq(actor() && actor().berry, { b: 1, st: 1 }, '... drawn as a planted berry');
png(d.render(), 'stage1');
const noWater = talk([]);
c.ok(noWater.lines.includes('One Cheri Berry was planted here.') && !noWater.lines.some((l) => l.includes('SQUIRTBOTTLE')), 'without the SQUIRTBOTTLE: the stage\'s line only', J(noWater.lines));
S().items['722'] = 1;
const wat = talk(['yes']);
c.ok(wat.lines.some((l) => l.includes('Want to water the Cheri Berry with the')), 'with the SQUIRTBOTTLE: the ROM offers to water it', J(wat.lines));
c.ok(wat.lines.some((l) => l.includes('watered the Cheri Berry.')) && wat.lines.includes('The plant seems to be delighted.'), '... watered, delighted', J(wat.lines));
c.eq(tree().w, 1, '... the planted stage is marked watered');
const want = { 2: 'Cheri Berry has sprouted.', 3: 'This Cheri Berry plant is growing taller.', 4: 'These Cheri Berry flowers are blooming' };
for (const st of [2, 3, 4]) {
  d.c.mins += 180; enter();
  c.eq(tree().st, st, '180 minutes on: stage ' + st);
  c.eq(actor() && actor().berry, { b: 1, st }, '... drawn at stage ' + st);
  png(d.render(), 'stage' + st);
  const t = talk(['yes']);
  c.ok(t.lines.some((l) => l.includes(want[st])), '... its ROM line', J(t.lines));
  if (st === 4) {
    c.ok(t.lines.some((l) => l.includes('blooming prettily.')), '... three stages watered: "prettily"', J(t.lines));
    const t2 = talk(['no']);
    c.ok(t2.lines.some((l) => l.includes('blooming very beautifully.')), '... all four watered: "very beautifully"', J(t2.lines));
  }
}
c.eq(tree().w, 15, 'every stage watered');
d.c.mins += 180; enter();
c.eq(tree().st, 5, 'then the berries');
c.ok(tree().y >= 12 && tree().y <= 15, '... 12 to 15 of them (watered every stage)', J(tree()));
png(d.render(), 'stage5');
const y = tree().y, before = S().items['514'] | 0;
const p2 = talk(['yes']);
c.ok(p2.lines.includes('You found ' + y + ' Cheri Berries!'), 'A: the ROM line with the count', J(p2.lines));
c.eq(S().items['514'], before + y, '... all picked');
// mulch first
S().items['184'] = 1;
const mu = talk(['yes', 'first', 'first']);
c.ok(mu.lines.includes('It\'s soft, loamy soil.'), 'with mulch in the bag: the soil offers FERTILIZE / PLANT BERRY / CANCEL', J(mu.lines));
c.eq(mu.lists, [['Rich Mulch'], ['Cheri Berry']], '... the mulch (its ROM name), then the berry to plant', J(mu.lists));
c.ok(mu.lines.some((l) => l.includes('scattered the Rich Mulch')), '... the mulch goes down', J(mu.lines));
c.eq([tree().m, tree().st, S().items['184'] | 0], [5, 1, 0], '... the tree keeps the RICH MULCH');
// no special left unknown, the trees saved
c.ok(![0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x3b, 0x3c, 0x235, 0x236, 0x237, 0x23c].some((x) => (d.c.ow.unknown || []).includes(x)), 'every special of the berry script is known', J(d.c.ow.unknown));
c.eq(JSON.parse(JSON.stringify(S().berry)).trees[treeObj().range], tree(), 'the trees are plain save data (S.berry)');
c.eq(P.unpackStory(P.packStory(S())).berry, JSON.parse(JSON.stringify(S().berry)), '... kept through the save (packStory / unpackStory)');
c.eq(P.unpackStory({ ...P.packStory(S()), berry: { trees: { 5: { b: -1 } }, at: 0 } }).berry, undefined, '... a bad record is dropped on load (the trees start again)');
// the other trees: every berry-tree object on the map is its own tree
const route30 = d.c.ow.objs.filter((o) => T.gfx.includes(o.gfx)).map((o) => o.range);
c.eq(new Set(route30).size, route30.length, 'each tree on the map has its own id');
c.finish();
