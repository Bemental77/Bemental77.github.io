// tools/pokemonTactics_tempo_test.mjs -- BATTLE SPEED (tempo.js, genre.js): the timing table at each setting; a stage ends in the byte-identical sim state
// at 1x / 2x / 4x / SKIP; the enemy phase of the scripted Route 30 run takes at most 25 % of its 1x frames under SKIP; B in the enemy phase runs it at 4x;
// SPEED on the map menu and on the campaign title cycles and is reported (effect speed) so the page keeps it.
//   node tools/pokemonTactics_tempo_test.mjs
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { G, quick, campaignStage, playCampaignStage } from './pokemonTactics_genre_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics tempo');
const { scaledTiming, SPEEDS, nextSpeed, DEFAULT_SPEED } = await tmod('tempo.js');
const { TIMING } = await tmod('model.js');
const { canonicalJSON } = await tmod('sim.js');

/* 1. the table */
c.eq(DEFAULT_SPEED, '2x', 'the default speed is 2x');
c.eq(J(scaledTiming(TIMING, '1x')), J({ ...TIMING, skip: false }), '1x is the TIMING table itself');
for (const sp of SPEEDS) {
  const t = scaledTiming(TIMING, sp);
  c.ok(Object.keys(TIMING).every((k) => t[k] >= 1), sp + ': every value is at least 1 frame');
  if (sp !== 'skip') c.ok(t.msgHold >= 20, sp + ': msgHold stays at least 20 frames', t.msgHold);
}
c.eq(scaledTiming(TIMING, '2x').walkPerCell, TIMING.walkPerCell / 2, '2x halves a walk step');
c.eq(scaledTiming(TIMING, '4x').banner, TIMING.banner / 4, '4x quarters the banner');
c.eq(SPEEDS.map((s) => nextSpeed(s, 1)), ['2x', '4x', 'skip', '1x'], 'SPEED cycles 1x -> 2x -> 4x -> SKIP -> 1x');

/* 2. the sim does not see the speed: the same stage, the same presses -> the byte-identical end state at every speed */
function playAt(sp, seed) {
  const T = quick.tactics, p = makePlayer(quick);
  let m = T.setSpeed(T.begin(seed), sp), frames = 0, foeFrames = 0;
  for (let i = 0; i < 400000; i++) {
    const k = p.next(m);
    if (k === null) break;
    if (k === 'tick') { if (m.sim.phase === 1 && !m.sim.over) foeFrames++; m = T.tick(m).model; frames++; } else m = T.press(m, k).model;
  }
  return { m, frames, foeFrames };
}
for (const seed of [1, 4]) {
  const runs = SPEEDS.map((sp) => playAt(sp, seed));
  const ends = runs.map((r) => canonicalJSON(r.m.sim));
  c.ok(ends.every((e) => e === ends[0]) && runs[0].m.sim.over, 'seed ' + seed + ': the sim ends byte-identical at ' + SPEEDS.join(' / ') + ' (frames ' + runs.map((r) => r.frames).join(' / ') + ')');
  c.ok(runs[1].frames < runs[0].frames && runs[2].frames < runs[1].frames, 'seed ' + seed + ': each faster setting takes fewer frames');
}

/* 3. Route 30, the scripted campaign run: the enemy phase under SKIP <= 25 % of 1x */
function route30(speed) {
  let foe = 0;
  // [meet:stage] level 6: the battle now opens a short walk apart, and at level 9 it was won in 148 enemy-phase frames, too few for SKIP's fixed floors
  // (a faint's, the banners') to be measured against; at level 6 the enemy phases run 1108 frames at 1x
  const r = playCampaignStage(campaignStage('route30', { seed: 5, speed, level: 6 }), { onStep: (cc, k) => { if ((k === 'tick' || k === null) && cc.inner && cc.inner.sim && cc.inner.sim.phase === 1 && !cc.inner.sim.over) foe++; } });
  return { foe, end: r.c, effects: r.effects };
}
{
  const one = route30('1x'), skip = route30('skip');
  c.ok(one.foe > 0, 'Route 30 at 1x: the enemy phases take ' + one.foe + ' frames');
  c.ok(skip.foe <= one.foe * 0.25, 'Route 30 under SKIP: the enemy phases take ' + skip.foe + ' frames <= 25 % of 1x (' + one.foe + ')', (skip.foe / one.foe).toFixed(3));
  c.eq(J(skip.effects.filter((e) => e.type === 'won' || e.type === 'lost' || e.type === 'retreated').map((e) => e.type)), J(one.effects.filter((e) => e.type === 'won' || e.type === 'lost' || e.type === 'retreated').map((e) => e.type)), 'Route 30: the same outcome at 1x and SKIP');
}

/* 4. B in the enemy phase forces 4x; SPEED on the map menu and the campaign title */
{
  const T = quick.tactics;
  let m = T.setSpeed(T.begin(2), '1x');
  for (let i = 0; i < 4000 && T.busy(m); i++) m = T.tick(m).model;
  m = T.press(m, 'start').model;
  const rows = T.view(m).menu.rows.map((r) => r.id);
  c.eq(J(rows), J(['end', 'gxUnits', 'gxStatus', 'gxMap', 'gxDanger', 'gxRewind', 'gxOptions', 'gxRetreat', 'back']), 'the quick battle map menu: END TURN / UNITS / STATUS / MAP / DANGER / REWIND / OPTIONS / RETREAT (F95) / BACK');
  m.menu.cursor = rows.indexOf('gxOptions');
  m = T.press(m, 'a').model;                                   // OPTIONS: SPEED / ANIM / CLICK / BACK on their own page
  const orows = T.view(m).menu.rows.map((r) => r.id);
  c.eq(J(orows), J(['gxSpeed', 'gxAnim', 'gxTick', 'back']), 'the map menu OPTIONS page: SPEED / ANIM / CLICK / BACK');
  m.menu.cursor = orows.indexOf('gxSpeed');
  let r = T.press(m, 'right'); m = r.model;
  c.ok(m.gx.speed === '2x' && r.effects.some((e) => e.type === 'speed' && e.value === '2x'), 'RIGHT on SPEED: 1x -> 2x (effect speed)');
  r = T.press(m, 'a'); m = r.model;
  c.eq(m.gx.speed, '4x', 'A on SPEED: 2x -> 4x');
  m = T.setSpeed(m, '1x');
  m = T.press(m, 'b').model;                                   // B: back from OPTIONS to the map menu, on OPTIONS
  c.eq(T.view(m).menu.rows[m.menu.cursor].id, 'gxOptions', 'B on the OPTIONS page: back on the map menu, the cursor on OPTIONS');
  m.menu.cursor = rows.indexOf('end');
  m = T.press(m, 'a').model;                                   // END TURN: 3 ready -> the prompt
  m = T.press(m, 'up').model; m = T.press(m, 'a').model;       // YES
  for (let i = 0; i < 400 && m.sim.phase === 0; i++) m = T.tick(m).model;
  c.eq(m.sim.phase, 1, 'the enemy phase begins');
  const slow = T.view(m);
  m = T.press(m, 'b').model;
  c.ok(m.gx.fastUntil > m.tick, 'B tapped in the enemy phase: 4x for a moment');
  // B HELD DOWN (no repeats: one press, then the key down each frame) keeps 4x for as long as it is down, far past one tap's FAST_HOLD
  {
    let mh = m, all = true;
    for (let f = 0; f < 120 && mh.sim.phase === 1; f++) { mh = T.tick(mh, { b: true }).model; if (!(mh.gx.fastUntil > mh.tick) || T.view(mh) === null) all = false; }
    c.ok(all, 'B held down 120 frames in the enemy phase: 4x every frame (not just 30)');
    let mr = m; for (let f = 0; f < 40 && mr.sim.phase === 1; f++) mr = T.tick(mr, null).model;
    c.ok(mr.sim.phase !== 1 || !(mr.gx.fastUntil > mr.tick), 'B released: back to the setting once the tap\'s moment is over');
  }
  c.ok(!!slow, 'view ok');
  let c1 = G.C.init({ seed: 1, speed: '1x' });
  c1.cur = G.C.titleRows(c1).findIndex((x) => x.id === 'options'); c1 = G.press(c1, 'a').model;      // (saves track) SPEED is in the title's OPTIONS
  const ti = G.C.optionRows(c1).findIndex((x) => x.id === 'gxSpeed');
  c.ok(c1.scene === 'options' && ti >= 0, 'the campaign title\'s OPTIONS has a SPEED row');
  c1.opt = ti;
  r = G.press(c1, 'a'); c1 = r.model;
  c.ok(c1.speed === '2x' && r.effects.some((e) => e.type === 'speed' && e.value === '2x'), 'OPTIONS SPEED: A cycles it and reports it (the page keeps tactics.speed)');
  c.eq(G.C.optionRows(c1)[ti].label, 'SPEED 2x', 'the row reads SPEED 2x');
}
c.finish();
