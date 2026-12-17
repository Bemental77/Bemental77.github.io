// tools/pokemonTactics_blockers_test.mjs -- v1.0.3, the owner's "all pokemon need to die... duh": under the rule feature 'rout' every story
// stage whose manifest objective is DEFEAT (boss) is a ROUT (every foe down), both regions; a battle saved without 'rout' keeps its DEFEAT; the
// boss down alone does not end the battle; Brock played through the Kanto overworld is won only with every foe down.
//   node tools/pokemonTactics_blockers_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, root, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('blockers');
const G = await buildJohtoGame({ withUv: true });
const P = await tmod('progress.js');
const { RULE_FEATURES } = await tmod('sim.js');
const { specOf, label } = await tmod('objective.js');
const SM = JSON.parse(fs.readFileSync(path.join(root, 'pokemonTactics/story.manifest.json'), 'utf8'));

// 1. DEFEAT -> ROUT
c.ok(RULE_FEATURES.includes('rout'), 'the rule feature rout is played by every new battle');
const bossStages = [];
for (const [z, reg] of Object.entries(SM.regions)) for (const st of reg.stages || []) if (st.objective && st.objective.kind === 'boss') bossStages.push([z, st.id]);
c.ok(bossStages.length >= 5, 'the manifest\'s DEFEAT stages: ' + bossStages.map((x) => x.join(':')).join(' '));
for (const [z, sid] of bossStages) {
  const R = G.regions[z]; if (!R) { c.ok(z !== ZONE && z !== 'johto', 'region ' + z + ' not built here (not a story region)'); continue; }
  const i = R.story.stages.findIndex((s) => s.id === sid);
  const sp = R.story.starters[0].species, mem = [P.newMember(R.pack, sp, 30)];
  const gNew = R.stageGame(i, sp, mem, null, false, RULE_FEATURES), gOld = R.stageGame(i, sp, mem, null, false, RULE_FEATURES.filter((f) => f !== 'rout'));
  c.eq(gNew.env.objective, null, z + ' ' + sid + ': a new battle is a ROUT (no boss objective)');
  c.eq(gOld.env.objective && gOld.env.objective.kind, 'boss', z + ' ' + sid + ': a battle saved without rout keeps its DEFEAT');
  c.eq(label(gNew.env.objective).key, 'txRout', z + ' ' + sid + ': STATUS / the banner say DEFEAT ALL FOES');
  // the boss down alone: not over (ROUT); under the old rules it was the win
  const t = gNew.tactics, m = t.begin(5);
  const s = m.sim, boss = gOld.env.objective.unit, bu = s.units.find((u) => u.id === boss);
  const { check } = await tmod('objective.js');
  bu.alive = false; bu.hp = 0;
  c.eq(check(s, 'cmd'), null, z + ' ' + sid + ': the boss down alone does not end a ROUT');
  c.ok(s.units.some((u) => u.side === 1 && u.alive), z + ' ' + sid + ': other foes still stand, so the battle goes on');
}
c.eq(specOf({ kind: 'survive', turns: 3 }, RULE_FEATURES), { kind: 'survive', turns: 3 }, 'other objectives are untouched by rout');

// 2. Brock in the overworld, played to the end: the battle is won only when every foe is down
{
  const K = G.regions[ZONE], iBrock = K.story.stages.findIndex((s) => s.id === 'pewter-brock');
  const rec = (k, at, lv = 45) => P.decodeSave(K.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run: { starter: 4, roster: [P.newMember(K.pack, 4, lv), P.newMember(K.pack, 4, lv)], cleared: k, at, bag: {}, region: ZONE }, battle: null, at: 1 }), K.story.stages.length, G.saveWorld);
  const d = makeDriver(G, 5);
  d.c = G.C.init({ seed: 5, saved: rec(iBrock, 'pewter') }); d.press('a'); d.card();
  const ws = K.world.map(3, 2).events.warps;
  if (d.c.ow.map.group !== 6 || d.c.ow.map.num !== 2) d.door(ws.findIndex((w) => w.destGroup === 6 && w.destNum === 2));
  c.eq(d.c.ow && d.c.ow.map.group + '.' + d.c.ow.map.num, '6.2', 'in the Pewter Gym');
  d.talk(1);
  c.eq(d.c.scene, 'deploy', 'Brock hands off to the deploy screen');
  let foesAtEnd = null;
  const fight = d.fight;
  // the battle's last state, read before the result screens move on
  const origTick = d.tick;
  d.tick = (n = 1, held = null) => { origTick(n, held); if (d.c.inner && d.c.inner.sim && d.c.inner.sim.over) foesAtEnd = d.c.inner.sim.units.filter((u) => u.side === 1 && u.alive).length; };
  const r = fight();
  d.tick = origTick;
  c.eq(r, 'won', 'Brock\'s stage won');
  c.eq(foesAtEnd, 0, 'when it ended every foe was down (Geodude AND Onix)');
  c.eq(d.c.run.cleared, iBrock + 1, 'the stage counts as cleared');
}
c.finish();
