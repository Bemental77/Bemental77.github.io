// tools/pokemonTactics_initiative_test.mjs -- THE INITIATIVE STRIP (initiative.js, genre.js view, genre_screen.js): over 20 foe phases the first unit
// of nextActors is exactly the unit foe_ai.js acts with next; the view's strip is nextActors (shown only in the foe phase); bySpeed (the STATUS
// list) is sorted fastest first after Speed stages; a frame to LOOK at.
//   node tools/pokemonTactics_initiative_test.mjs [--update]
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { G, quick, settle, campaignStage, frameHash, goldens, png } from './pokemonTactics_genre_lib.mjs';

const c = makeCounter('pokemonTactics initiative');
const gold = goldens(process.argv.includes('--update'));
const { step } = await tmod('sim.js');
const { createFoeAi } = await tmod('foe_ai.js');
const { nextActors, bySpeed, speedOf } = await tmod('initiative.js');
const combat = quick.combat;

/* 1. nextActors[0] is the unit the AI acts with, every foe command of 20 foe phases (Route 30, Route 31, Violet Gym) */
for (const id of ['route30', 'route31', 'violet-gym']) {
  let st = campaignStage(id, { seed: 5, level: 12 }).inner.sim;
  const tags = G.C.stage(campaignStage(id, { seed: 5 })).game.env.aiTags;
  let phases = 0, checked = 0, bad = 0;
  for (let i = 0; i < 20000 && !st.over && phases < 20; i++) {
    if (st.phase === 0) { st = step(st, { t: 'end' }, combat).state; continue; }
    const cmd = createFoeAi({ seed: 5, tags }).nextCommands(st, combat)[0] || { t: 'end' };
    if (cmd.unit) { checked++; if (nextActors(st, 1)[0] !== cmd.unit) bad++; }
    const before = st.phase;
    st = step(st, cmd, combat).state;
    if (before === 1 && st.phase === 0) phases++;
  }
  c.ok(checked > 20 && bad === 0, id + ': over ' + phases + ' foe phases nextActors[0] is the unit the AI acts with (' + checked + ' commands, ' + bad + ' differ)');
}
/* 2. the strip in the view: the foe phase only, = nextActors */
{
  let cc = campaignStage('route30', { seed: 3 });
  const T = G.C.stage(cc).game.tactics;
  for (let i = 0; i < 6000 && T.busy(cc.inner); i++) cc = G.tick(cc).model;
  c.ok(!G.C.view(cc).inner.gx.strip, 'the player phase: no strip');
  cc = G.press(cc, 'start').model; cc.inner.menu.cursor = G.C.view(cc).inner.menu.rows.findIndex((r) => r.id === 'end'); cc = G.press(cc, 'a').model;
  if (cc.inner.mode === 'gxConfirm') { cc = G.press(cc, 'up').model; cc = G.press(cc, 'a').model; }
  let shot = false, agree = 0, seen = 0;
  for (let i = 0; i < 4000 && cc.inner && cc.inner.sim.phase === 1; i++) {
    const v = G.C.view(cc).inner;
    if (v.gx.strip) { seen++; if (J(v.gx.strip.map((x) => x.id)) === J(nextActors(cc.inner.sim, 1))) agree++; }
    // (present) the strip with nothing over it: before the phase banner it is under the banner, and the one frame it once showed with all 3 foes and no
    // banner was the step-boundary flash (model.js view): the first clear frame is after the first foe has gone (2 left)
    if (!shot && v.gx.strip && v.gx.strip.length >= 2 && !cc.inner.duel && !v.banner && !v.gx.banner) { const f = G.render(cc); gold.check(c, 'initiative-strip', frameHash(f)); console.log('png', png(f, 'initiative_strip')); shot = true; }
    cc = G.tick(cc).model;
  }
  c.ok(seen > 0 && agree === seen, 'the foe phase: the strip shows nextActors every frame (' + agree + '/' + seen + ')');
  c.ok(shot, 'a frame of the strip (2+ foes, no banner over it) was taken');
}
/* 3. bySpeed: sorted, stages applied */
{
  const st = JSON.parse(JSON.stringify(campaignStage('violet-gym', { seed: 1 }).inner.sim));
  const r = bySpeed(st);
  c.ok(r.every((x, i) => i === 0 || r[i - 1].spe >= x.spe), 'bySpeed: fastest first');
  c.eq(r.length, st.units.filter((u) => u.alive).length, 'bySpeed: every living unit');
  const u = st.units[0], base = speedOf(u);
  u.stages = { ...(u.stages || {}), spe: 2 }; c.eq(speedOf(u), Math.floor(u.stats.spe * 2), 'Speed +2: x2 (the Gen III stage table)');
  u.stages.spe = -1; c.eq(speedOf(u), Math.floor(u.stats.spe * 2 / 3), 'Speed -1: x2/3');
  void base;
}
gold.write();
c.finish();
