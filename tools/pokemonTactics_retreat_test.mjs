// tools/pokemonTactics_retreat_test.mjs -- RETREAT, TIME UP and the end-turn prompt (genre.js, campaign.js): the campaign map menu (END TURN / STATUS /
// REWIND / SPEED / RETREAT / BACK, opening on BACK); RETREAT asks first and leaves the stage with the roster as it came in; a stage past its turn limit
// shows TIME UP and retreats; the playtest's Sprout Tower 2F seeds 2 and 3 at L9 finish by turn 30 or reach TIME UP, never hang; END TURN with a ready unit
// asks "{n} READY. END TURN?" (NO first), with none it does not, and START held 30 frames skips the question. Frames for a person to LOOK at.
//   node tools/pokemonTactics_retreat_test.mjs [--update]
import { makeCounter, J } from './pokemonTactics_lib.mjs';
import { G, quick, settle, campaignStage, playCampaignStage, frameHash, goldens, png } from './pokemonTactics_genre_lib.mjs';

const c = makeCounter('pokemonTactics retreat');
const gold = goldens(process.argv.includes('--update'));
const settleC = (cc) => { const T = G.C.stage(cc).game.tactics; for (let i = 0; i < 6000 && T.busy(cc.inner); i++) cc = G.tick(cc).model; return cc; };

/* 1. the campaign map menu + RETREAT */
{
  let cc = settleC(campaignStage('route30', { seed: 2 }));
  const before = J(cc.run.roster);
  cc = G.press(cc, 'start').model;
  const v = G.C.view(cc).inner;
  c.eq(J(v.menu.rows.map((r) => r.id)), J(['end', 'gxUnits', 'gxStatus', 'gxMap', 'gxDanger', 'gxRewind', 'gxOptions', 'gxRetreat', 'back']), 'the campaign map menu: END TURN / UNITS / STATUS / MAP / DANGER / REWIND / OPTIONS (SPEED, ANIM, CLICK) / RETREAT / BACK');
  c.eq(v.menu.rows[v.menu.cursor].id, 'back', 'it opens on BACK');
  cc = G.press(cc, 'up').model;
  let r = G.press(cc, 'a'); cc = r.model;
  c.eq(cc.inner.mode, 'gxConfirm', 'RETREAT asks first');
  const vc = G.C.view(cc).inner;
  c.eq(J(vc.gx.confirm.lines), J(['RETREAT?']), '... "RETREAT?"');
  c.eq(vc.gx.confirm.menu.cursor, 1, '... with the cursor on NO');
  const fr = G.render(cc); gold.check(c, 'retreat-ask', frameHash(fr)); console.log('png', png(fr, 'retreat_ask'));
  let no = G.press(cc, 'a').model;
  c.ok(no.scene === 'battle' && no.inner.mode === 'mapmenu', 'NO: back to the map menu, still in the battle');
  cc = G.press(cc, 'up').model;
  r = G.press(cc, 'a'); cc = r.model;
  c.ok(r.effects.some((e) => e.type === 'retreated' && e.why === 'menu'), 'YES: the stage is left (effect retreated)');
  c.ok(cc.scene === 'world' && !cc.battle && !cc.inner, '... back on the world map, no battle');
  c.eq(J(cc.run.roster), before, '... the roster is as it came in: no EXP lost, HP as it was (as after a loss)');
  c.eq(cc.run.cleared, G.story.stages.findIndex((s) => s.id === 'route30'), '... the stage is not cleared');
  const rec = G.C.saveRecord(cc);
  c.ok(rec && rec.record.battle === null, '... the battle is cleared from the save');
}
/* 1b. the 9-row campaign menu opening on the right does not run into the turn box (Violet Gym: the cursor starts on the left) */
{
  let cc = settleC(campaignStage('violet-gym', { seed: 2 }));
  for (let i = 0; i < 4; i++) cc = G.press(cc, 'left').model;   // [meet:stage] the battle now opens in the middle of the gym: four steps left puts the cursor on the left again
  cc = G.press(cc, 'start').model;
  const v = G.C.view(cc).inner;
  c.ok(v.menu.rows.length === 9 && v.menu.x >= 120 && !v.turnTag && v.menu.y >= 0 && v.menu.y + 9 * v.menu.pitch <= 160, 'Violet Gym: the 9-row menu (inside the picture) on the right; the turn box steps aside', J({ n: v.menu.rows.length, x: v.menu.x, tag: !!v.turnTag }));
  const f = G.render(cc); gold.check(c, 'campaign-mapmenu', frameHash(f)); console.log('png', png(f, 'campaign_mapmenu_gym'));
}
/* 2. the playtest's Sprout Tower 2F seeds 2 and 3 at L9: they finish by turn 30 or reach TIME UP; neither hangs */
for (const seed of [2, 3]) {
  let lastTurn = 0, timeUpSeen = false;
  const r = playCampaignStage(campaignStage('sprout2', { seed, level: 9 }), { maxSteps: 600000, onStep: (cc) => { if (cc.inner && cc.inner.sim) { lastTurn = cc.inner.sim.turn; const v = cc.inner.cur; if (v && v.k === 'gxTimeUp') timeUpSeen = true; } } });
  const out = r.effects.filter((e) => ['won', 'lost', 'retreated'].includes(e.type));
  c.ok(r.c.scene !== 'battle', 'sprout2 seed ' + seed + ' L9: the stage ends (' + J(out) + ', turn ' + lastTurn + ', ' + r.steps + ' steps)');
  c.ok(out.length === 1 && (out[0].type !== 'retreated' || (out[0].why === 'timeUp' && timeUpSeen && lastTurn === 31)) && lastTurn <= 31, 'sprout2 seed ' + seed + ': by turn 30, or TIME UP at the start of turn 31');
}
/* 3. TIME UP on a short limit: a frame, then the retreat */
{
  let cc = settleC(campaignStage('route30', { seed: 4 }));
  const T = G.C.stage(cc).game.tactics;
  // END TURN every turn (MENU, END TURN, YES) until the limit passes: TIME UP at the start of turn 31
  let shot = false;
  for (let i = 0; i < 200000 && cc.scene === 'battle'; i++) {
    const m = cc.inner;
    if (m.cur && m.cur.k === 'gxTimeUp' && m.cur.t === 10 && !shot) { const f = G.render(cc); gold.check(c, 'timeup', frameHash(f)); console.log('png', png(f, 'timeup')); shot = true; }
    if (!T.busy(m) && m.sim.phase === 0 && m.mode === 'free') { cc = G.press(cc, 'start').model; }
    if (cc.inner && cc.inner.mode === 'mapmenu' && !T.busy(cc.inner)) { const rows = G.C.view(cc).inner.menu.rows; cc.inner.menu.cursor = rows.findIndex((x) => x.id === 'end'); cc = G.press(cc, 'a').model; if (cc.inner.mode === 'gxConfirm') { cc = G.press(cc, 'up').model; cc = G.press(cc, 'a').model; } }
    cc = G.tick(cc).model;
  }
  c.ok(shot, 'TIME UP is shown at the start of turn 31');
  c.ok(cc.scene === 'world', 'TIME UP ends the stage as a retreat (back on the world map)');
}
/* 4. END TURN with ready units asks; with none it does not; START held 30 frames ON THE PROMPT answers it; held anywhere else it never ends the turn (F145) */
{
  const T = quick.tactics;
  let m = settle(T, T.begin(6));
  m = T.press(m, 'start').model;
  m.menu.cursor = T.view(m).menu.rows.findIndex((x) => x.id === 'end');
  m = T.press(m, 'a').model;
  c.eq(m.mode, 'gxConfirm', 'END TURN with 4 ready units asks first');
  const v = T.view(m);
  c.eq(J(v.gx.confirm.lines), J(['4 READY. END TURN?']), '... "4 READY. END TURN?" (quick4: the quick battle is 4 a side)');
  c.eq(v.gx.confirm.menu.cursor, 1, '... NO first');
  const fr = quick.screen.render(v); gold.check(c, 'end-ready', frameHash(fr)); console.log('png', png(fr, 'end_ready'));
  const no = T.press(m, 'a').model;
  c.ok(no.mode === 'mapmenu' && no.sim.phase === 0, 'NO: the turn goes on');
  // every unit waits, except one: the prompt says 1
  let m1 = settle(T, T.begin(6));
  const mine = m1.sim.units.filter((u) => u.side === 0);
  for (const u of mine.slice(0, -1)) { m1.cursor = u.cell; m1 = T.press(m1, 'a').model; m1 = T.press(m1, 'a').model; const rows = T.view(m1).menu.rows; m1.menu.cursor = rows.findIndex((x) => x.id === 'wait'); m1 = T.press(m1, 'a').model; if (m1.mode === 'face') m1 = T.press(m1, 'a').model; /* [fh] */ m1 = settle(T, m1); }
  m1.cursor = 0; m1 = T.press(m1, 'start').model; m1.menu.cursor = T.view(m1).menu.rows.findIndex((x) => x.id === 'end'); m1 = T.press(m1, 'a').model;
  c.eq(J(T.view(m1).gx.confirm && T.view(m1).gx.confirm.lines), J(['1 READY. END TURN?']), 'one ready unit: "1 READY. END TURN?"');
  // no ready unit: a unit that acts last passes the phase itself; check the pick directly on a model whose units all acted (sim 'wait' by hand)
  let m0 = settle(T, T.begin(6));
  for (const u of m0.sim.units.filter((x) => x.side === 0).slice(0, -1)) { m0.cursor = u.cell; m0 = T.press(m0, 'a').model; m0 = T.press(m0, 'a').model; m0.menu.cursor = T.view(m0).menu.rows.findIndex((x) => x.id === 'wait'); m0 = T.press(m0, 'a').model; if (m0.mode === 'face') m0 = T.press(m0, 'a').model; /* [fh] */ m0 = settle(T, m0); }
  const last = m0.sim.units.filter((x) => x.side === 0 && !x.acted)[0];
  m0.sim = { ...m0.sim, units: m0.sim.units.map((x) => (x.id === last.id ? { ...x, acted: true } : x)) };       // (a state with 0 ready units)
  m0.cursor = 0; m0 = T.press(m0, 'start').model; m0.menu.cursor = T.view(m0).menu.rows.findIndex((x) => x.id === 'end');
  const r0 = T.press(m0, 'a').model;
  c.ok(r0.mode !== 'gxConfirm' && r0.sim.phase === 1, '0 ready units: END TURN does not ask');
  // START HELD DOWN (the input layer: A, B and START never repeat, so a hold is one press + the key down each frame, model tick's `held`).
  // F145: the press that OPENS the map menu, held -- a thumb resting on MENU -- must never end the turn (it used to after 30 frames, with every unit
  // unmoved and no question asked). One second and more of holding: still the map menu, still turn 1, phase 0.
  let mh = settle(T, T.begin(6));
  mh = T.press(mh, 'start').model;
  for (let f = 0; f < 120; f++) mh = T.tick(mh, { start: true }).model;
  c.ok(mh.sim.phase === 0 && mh.sim.turn === 1 && !mh.log.some((x) => x.t === 'end') && mh.mode === 'mapmenu', 'MENU held 2 s on turn 1: the turn does NOT end (phase stays 0, the map menu stays)', J({ phase: mh.sim.phase, mode: mh.mode }));
  // the same hold, then released, then A on END TURN: the question is asked as usual
  mh = T.tick(mh, null).model; mh.menu.cursor = T.view(mh).menu.rows.findIndex((x) => x.id === 'end'); mh = T.press(mh, 'a').model;
  c.eq(mh.mode, 'gxConfirm', '... and END TURN afterwards still asks');
  // the controller-reset chord (Start + Select held) never answers the prompt either
  let mc = settle(T, T.begin(6));
  mc = T.press(mc, 'start').model; mc.menu.cursor = T.view(mc).menu.rows.findIndex((x) => x.id === 'end'); mc = T.press(mc, 'a').model; mc = T.press(mc, 'start').model;
  for (let f = 0; f < 60; f++) mc = T.tick(mc, { start: true, select: true }).model;
  c.ok(mc.sim.phase === 0 && mc.mode === 'gxConfirm', 'START + SELECT held on the prompt: nothing ends (the reset chord)', J({ phase: mc.sim.phase, mode: mc.mode }));
  // held 29 frames only: nothing
  let m29 = settle(T, T.begin(6));
  m29 = T.press(m29, 'start').model;
  for (let f = 0; f < 29; f++) m29 = T.tick(m29, { start: true }).model;
  m29 = T.tick(m29, null).model;
  c.ok(m29.sim.phase === 0 && m29.mode === 'mapmenu', 'START held 29 frames: still the map menu, the turn goes on', m29.mode);
  // QUICK START TAPS (the reviewer's 5 taps 150 ms apart: press, 9 frames down, released) never end the turn: the question is asked
  let mq = settle(T, T.begin(6));
  for (let k = 0; k < 5; k++) { mq = T.press(mq, 'start').model; for (let f = 0; f < 9; f++) mq = T.tick(mq, { start: f < 3 }).model; }
  c.ok(mq.sim.phase === 0 && !mq.log.some((x) => x.t === 'end'), 'five quick START taps: no turn ends', J({ mode: mq.mode, phase: mq.sim.phase }));
  if (mq.mode !== 'mapmenu') mq = T.press(mq, 'start').model;
  mq.menu.cursor = T.view(mq).menu.rows.findIndex((x) => x.id === 'end'); mq = T.press(mq, 'a').model;
  c.eq(mq.mode, 'gxConfirm', 'after the taps, END TURN still asks');
  // START pressed ON the prompt and held: answers it (the shortcut stays, behind the question)
  let mp = settle(T, T.begin(6));
  mp = T.press(mp, 'start').model; mp.menu.cursor = T.view(mp).menu.rows.findIndex((x) => x.id === 'end'); mp = T.press(mp, 'a').model;
  c.eq(mp.mode, 'gxConfirm', 'END TURN: the prompt');
  mp = T.press(mp, 'start').model;
  for (let f = 0; f < 31; f++) mp = T.tick(mp, { start: true }).model;
  c.ok(mp.sim.phase === 1 || mp.log.some((x) => x.t === 'end'), 'START pressed and held down ON the END TURN prompt: the turn ends', mp.mode);
  // a START held from the map menu INTO the prompt (pressed before the prompt was up) does not answer it
  let mx = settle(T, T.begin(6));
  mx = T.press(mx, 'start').model; mx.menu.cursor = T.view(mx).menu.rows.findIndex((x) => x.id === 'end'); mx = T.press(mx, 'a').model;
  for (let f = 0; f < 60; f++) mx = T.tick(mx, { start: true }).model;
  c.ok(mx.sim.phase === 0 && mx.mode === 'gxConfirm', 'START held since before the prompt: the prompt stays (only a press made on it counts)', J({ phase: mx.sim.phase, mode: mx.mode }));
  // separate START taps with other buttons between them: the question is still asked
  let mt = settle(T, T.begin(6));
  for (let k = 0; k < 6; k++) { mt = T.press(mt, 'start').model; for (let f = 0; f < 8; f++) mt = T.tick(mt).model; mt = T.press(mt, 'b').model; }
  mt = T.press(mt, 'start').model; mt.menu.cursor = T.view(mt).menu.rows.findIndex((x) => x.id === 'end'); mt = T.press(mt, 'a').model;
  c.eq(mt.mode, 'gxConfirm', 'six START taps over 50 frames with B between them: END TURN still asks');
}
gold.write();
c.finish();
