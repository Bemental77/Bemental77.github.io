// tools/pokemonTactics_contest_test.mjs -- THE BUG-CATCHING CONTEST (RULES.md "The Bug-Catching Contest"). Checks, against SoulGold's own code and
//   scripts: the module (gSpecials' contest routines, the third prizes' table, the judging, the park's display object); the hack's command 0xE9
//   decodes; the live game: National Park's gate attendant's own script keeps the party but its first Pokemon, gives 30 SAFARI BALLS and warps into
//   the park; the clock counts field frames only (not with the START menu open); the contest under way is saved; a wild Pokemon met in the park is a
//   one-on-one wild battle; with no SAFARI BALL left after a battle and nothing caught, the PA's "Time's up!" ends it with nothing judged; at the
//   time, the pick refuses the Pokemon that came in, a caught one is judged by the ROM's rules (first place: a stone; third: the table's item), kept
//   in the PC, the party given back and the balls taken away.
//   node tools/pokemonTactics_contest_test.mjs
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, JOHTO } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('pokemonTactics bug-catching contest');
const CT = await tmod('contest.js');
const P = await tmod('progress.js');
const { OPS_EMER } = await tmod('script_ops_emer.js');
const WO = await tmod('wild_ow.js');

const G = await buildJohtoGame();
if (!G) { console.log('  (no SoulGold ROM: the contest checks skipped)'); c.finish(); process.exit(0); }
const R = G.regions[JOHTO], M = R.storyMode, W = R.world, rom = R.kit.rom, T = CT.CONTEST_ROM.emer;
const BALL = String(T.ballItem);

/* ---- the module ---- */
c.ok(CT.contestOk(rom, T), 'gSpecials 0x256..0x25C are the contest\'s routines');
c.ok(!CT.contestOk(rom.slice(0, 0x100000), T), 'a ROM without them: no contest');
c.eq(['partySave', 'partyLoad', 'contestStart', 'contestStop', 'contestKeep', 'contestJudge', 'contestBalls', 'contestPickOk', 'contestShow', 'choosePartyMon'].map((m) => Object.values(OPS_EMER.specials).includes(m)), Array(10).fill(true), 'the script specials by meaning');
c.eq(OPS_EMER.args(rom, 0x39bbdb).name, 'contesthold', 'the hack\'s command 0xE9 in the gate attendant\'s script (0x39BBDB) decodes');
c.eq(CT.prizeTable(rom, T), [520, 514, 521, 523, 516, 517, 518, 515], 'third place\'s eight items (0x47F2C4)');
const hi = (n) => (n << 16) >>> 0;
c.eq(CT.judge({ level: 5, shiny: true }, 0, 0).place, 1, 'a shiny Pokemon wins');
c.eq(CT.judge({ level: 40 }, hi(0), hi(3), CT.prizeTable(rom, T)), { place: 3, prize: 523 }, 'level 40 or less: third, the item drawn from the table');
c.eq([CT.judge({ level: 44 }, hi(49), 0).place, CT.judge({ level: 44 }, hi(50), 0).place], [2, 3], 'level 41..46: second when the draw is 0..49, else third');
c.eq([CT.judge({ level: 47 }, hi(74), 0).place, CT.judge({ level: 47 }, hi(75), 0).place], [1, 2], 'level 47: first when the draw is 0..74, else second');
c.eq(CT.judge({ level: 48 }, hi(99), 0).place, 1, 'level 48 and up: first');
c.eq([10, 11, 12, 13, 14, 15, 123, 127, 540, 543, 16].map(CT.showId), [0x15, 0x17, 0x1b, 0x16, 0x18, 0x1c, 0x1d, 0x1e, 0x19, 0x1a, 0x15], 'the park\'s display object for each species');

/* ---- the live game ---- */
const S = (d) => M.state(d.c);
function atGate(seed, enc = 'off', roster = [[155, 20], [16, 9]]) {
  const d = makeDriver(G, seed, JOHTO, { enc });
  d.newGame(); d.tick(30); d.c.hour = 12;
  if (!d.c.run) d.c.run = { starter: 1, roster: [], cleared: 0, at: '', bag: {}, region: JOHTO };
  d.c.run.roster = roster.map(([sp, lv]) => P.newMember(R.pack, sp, lv));
  d.c.ow = M.town.enter(S(d), { map: { group: 22, num: 7 }, x: 14, y: 3, dir: 'up' }, { area: null, fadeIn: false }); d.c.owMenu = null;
  for (let i = 0; i < 60 && d.c.ow.fade && d.c.ow.fade.level; i++) d.tick();
  return d;
}
/** A through the boxes; on the pick, `pick` (a species) chosen */
function through(d, done, pick = null, max = 600) {
  const lines = [];
  for (let k = 0; k < max && !done(); k++) {
    d.tick(10);
    if (d.c.scene !== 'ow') return lines;
    const v = d.view();
    if (v.ow && v.ow.msg && v.ow.msg.screen) { const ln = v.ow.msg.screen.lines.join(' ').trim(); if (ln && lines[lines.length - 1] !== ln) lines.push(ln); }
    if (v.ow && v.ow.choice) {
      const labels = v.ow.choice.labels || [];
      if (lines[lines.length - 1] !== 'CHOICE ' + J(labels)) lines.push('CHOICE ' + J(labels));
      if (pick !== null && labels.length === d.c.run.roster.length) {
        const want = d.c.run.roster.findIndex((m) => m.species === pick);
        if (want >= 0 && want !== v.ow.choice.cur) { d.press(want > v.ow.choice.cur ? 'down' : 'up'); continue; }
      }
    }
    d.press('a');
  }
  return lines;
}
const free = (d) => !(d.c.ow.vm && !d.c.ow.vm.done) && d.c.ow.fade.level === 0 && !d.c.ow.pending;
const enter = (d) => { d.press('a'); return through(d, () => d.c.ow.map.group === 24 && free(d) && S(d).vars[0x4071] === 2); };

{
  const d = atGate(11);
  const L = enter(d);
  c.ok(L.includes('Hello Trainer! The Bug-Catching Contest is held once per day.') && L.some((l) => /left with the Contest Helper/.test(l)), 'the gate attendant\'s own lines', J(L.slice(0, 3)));
  c.eq([d.c.ow.map.group, d.c.ow.map.num], [24, 15], 'into the park (24.15)');
  c.eq([d.c.run.roster.map((m) => m.species), d.c.run.roster[0].ct, (d.c.run.hold || []).map((m) => m.species)], [[155], 1, [155, 16]], 'the party: its first Pokemon only (marked as the one that came in); the gate keeps the rest');
  c.eq([d.c.run.bag[BALL], S(d).items[BALL]], [30, 30], '30 SAFARI BALLS');
  c.ok(S(d).contest && S(d).contest.on === 1, 'the contest is on', J(S(d).contest));
  // the clock: field frames only
  const t0 = S(d).contest.t; d.tick(50);
  c.eq(S(d).contest.t - t0, 50, 'the clock counts a field frame');
  d.press('start'); c.ok(!!d.c.owMenu, 'START: the menu');
  const t1 = S(d).contest.t; d.tick(50);
  c.eq(S(d).contest.t, t1, 'not with the START menu open');
  d.press('b');
  // the save
  const back = P.unpackStory(JSON.parse(JSON.stringify(P.packStory(S(d)))));
  c.eq(back && back.contest, { t: S(d).contest.t, on: 1 }, 'the contest under way is saved');
  c.eq(P.unpackStory({ ...P.packStory(S(d)), contest: { t: T.frames + 1, on: 1 } }).contest, undefined, 'a clock past the time is not read back');
  const N = R.story.stages.length;
  const run = { starter: 155, roster: d.c.run.roster, hold: d.c.run.hold, cleared: 0, at: 'newbark', bag: { ...d.c.run.bag }, region: JOHTO, story: { [JOHTO]: S(d) } };
  const dec = P.decodeSave(R.pack, P.encodeSave(run, null, 1), N, G.saveWorld);
  c.ok(!!dec && J(dec.run.hold.map((m) => m.species)) === '[155,16]' && J(dec.run.story[JOHTO].contest) === J(S(d).contest), 'the save keeps the party the gate holds and the clock', J(dec && dec.run.hold));
  c.eq(P.decodeSave(R.pack, P.encodeSave({ ...run, hold: [] }, null, 1), N, G.saveWorld), null, 'an empty kept party is not read back');

  // the time: a Scyther caught (level 48)
  d.c.run.roster.push(P.newMember(R.pack, 123, 48));
  S(d).contest.t = T.frames - 3; d.tick(5);
  const L2 = through(d, () => d.c.ow.map.group === 22 && free(d), 123);
  c.ok(L2[0] === 'Ding-dong! Time\'s up!', 'at the time: the PA\'s "Time\'s up!"', J(L2[0]));
  c.ok(L2.some((l) => /Placing third is/.test(l)) && L2.some((l) => /whopping Scyther/.test(l)), 'judged: the ROM\'s placings, the Scyther named', J(L2.filter((l) => /whopping|Placing/.test(l))));
  c.eq([d.c.ow.map.group, d.c.ow.map.num, d.c.ow.player.x, d.c.ow.player.y], [22, 7, 18, 2], 'back at the gate');
  c.eq([d.c.run.roster.map((m) => m.species + ':' + m.level), d.c.run.roster.some((m) => m.ct), d.c.run.hold], [['155:20', '16:9'], false, undefined], 'the party given back as it was');
  c.eq((d.c.run.box || []).map((m) => m.species + ':' + m.level), ['123:48'], 'the Scyther kept in the PC');
  c.eq([d.c.run.bag[BALL] | 0, (S(d).items || {})[BALL] | 0], [0, 0], 'the SAFARI BALLS taken away');
  const won = Object.keys(d.c.run.bag).map(Number).filter((k) => k !== T.ballItem);
  c.eq(won.length, 1, 'first place: one of the seven stones', J(d.c.run.bag));
  c.eq([S(d).contest, S(d).vars[0x4071] | 0], [undefined, 0], 'the contest over');
}

{
  // the pick refuses the Pokemon that came in; third place's prize
  const d = atGate(12);
  enter(d);
  d.c.run.roster.push(P.newMember(R.pack, 10, 12));
  S(d).contest.t = T.frames - 1; d.tick(3);
  const L = through(d, () => d.c.ow.map.group === 22 && free(d), 155, 60);
  c.ok(L.filter((l) => /^CHOICE \["Cyndaquil","Caterpie"\]/.test(l)).length >= 2 && d.c.ow.map.group === 24, 'the Pokemon that came in: refused, asked again', J(L.slice(-4)));
  const L2 = through(d, () => d.c.ow.map.group === 22 && free(d), 10);
  c.ok(L2.some((l) => /Caterpie/.test(l)), 'the Caterpie judged', J(L2.filter((l) => /Caterpie/.test(l))));
  const won = Object.keys(d.c.run.bag).map(Number).filter((k) => k !== T.ballItem && d.c.run.bag[k]);
  c.ok(won.length === 1 && CT.prizeTable(rom, T).includes(won[0]), 'third place (level 12): an item from the table', J(d.c.run.bag));
  c.eq((d.c.run.box || []).map((m) => m.species), [10], 'the Caterpie in the PC');
}

{
  // a wild Pokemon met in the park: one on one; with no SAFARI BALL after the battle and nothing caught, the contest ends with nothing judged
  const d = atGate(13, 'rom');
  enter(d);
  const o = d.c.ow, m = W.map(24, 15);
  const grass = [];
  for (let y = 1; y < m.height - 1; y++) for (let x = 1; x < m.width - 1; x++) if (WO.tileKind('emer', m, x, y) === 'land' && WO.tileKind('emer', m, x + 1, y) === 'land' && !m.collision[y * m.width + x] && !m.collision[y * m.width + x + 1] && d.path(x, y)) grass.push([x, y]);
  grass.sort((a, b) => d.path(a[0], a[1]).length - d.path(b[0], b[1]).length);
  c.ok(grass.length > 0, 'the park has grass');
  if (grass.length) {
    d.walk(grass[0][0], grass[0][1]);
    for (let i = 0; i < 400 && d.c.scene === 'ow' && !d.c.owWild; i++) { d.press(i % 2 ? 'left' : 'right'); for (let k = 0; k < 40 && d.c.ow.player.walk; k++) d.tick(); }
    const w = d.c.owWild;
    c.ok(!!w && [10, 11, 12, 13, 14, 15, 123, 127, 540, 543].includes(w.species), 'a bug Pokemon from the park\'s table', J(w && w.species));
    if (w) {
      d.c.run.bag[BALL] = 0; delete S(d).items[BALL];
      for (let i = 0; i < 200 && !(d.c.owWild && d.c.owWild.phase === 'appear' && d.c.owWild.t > 40); i++) d.tick();
      d.press('a');
      c.eq([d.c.scene, d.c.pending && d.c.pending.foes.length], ['deploy', 1], 'the wild battle: one on one');
      d.press('b'); for (let i = 0; i < 10 && d.c.scene !== 'ow'; i++) d.press('b');
      const L = through(d, () => d.c.ow.map.group === 22 && free(d));
      c.ok(L[0] === 'Ding-dong! Time\'s up!' && L.some((l) => /didn't catch/.test(l)), 'no SAFARI BALL left: "Time\'s up!", nothing caught', J(L.slice(0, 4)));
      c.eq([d.c.run.roster.map((x) => x.species), d.c.run.hold, S(d).contest], [[155, 16], undefined, undefined], 'the party given back, the contest over');
      c.eq(d.c.run.box || [], [], 'nothing kept');
    }
  }
  void o;
}

c.finish();
