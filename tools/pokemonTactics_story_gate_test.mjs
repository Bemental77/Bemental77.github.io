// tools/pokemonTactics_story_gate_test.mjs -- NOTHING SKIPS PAST STORY: the Kanto chapters open in order on the ROM's own story vars, a world-map
// stage the chapter being played holds back is not offered (every walked chapter holds back its own stages: they are fought where the ROM puts them),
// a ROM trainer whose stage comes later is refused in the overworld (NOT YET), the world map marks the node where the story waits ("!") and offers
// STORY there, and every chapter a run has passed has its `until` holding.
//   node tools/pokemonTactics_story_gate_test.mjs
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story gate');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const P = await tmod('progress.js');
const { varSet } = await tmod('script_vm.js');
const R = G.regions[ZONE], M = R.storyMode, B = M.B, N = R.story.stages.length;
// 1. the chapter a run of k stages won is in (the ROM's vars decide; the stage order of story.manifest.json: lab, Route 22, forest x2, Liam, Brock,
//    Route 3 x2, Mt. Moon x2, the Cerulean rival, Nugget Bridge, the gym, Misty)
const want0 = ['pallet', 'old-man', 'forest', 'forest', 'pewter', 'pewter', 'mt-moon', 'mt-moon', 'mt-moon', 'mt-moon', 'cerulean', 'cerulean', 'cerulean', 'cerulean'];
// [story:parts] past the base file's 14 stages the story parts' chapters (story_parts.js): a run of k stages won waits in the first main chapter that
// still holds a stage of index >= k (the chapters' own `stages`, in the campaign order); null when none is left
const sIdx = (sid) => R.story.stages.findIndex((st) => st.id === sid);
const partWant = (k) => { const ch = B.chapters.find((x) => !x.optional && (x.stages || []).some((sid) => sIdx(sid) >= k)); return ch ? ch.id : null; };
const want = [...want0, ...Array.from({ length: N + 1 - want0.length }, (_, j) => partWant(want0.length + j))];
c.eq(N + 1, want.length, 'the table covers every stage count');
c.eq(want0.length, 14, 'the base file holds the first 14 stages');
const settled = [];
for (let k = 0; k <= N; k++) {
  const S = M.settle({ cleared: k, starter: 4, seed: 1 });
  settled.push(S);
  // [story:k3] a part chapter behind a ROM gate (`when`: a badge another part's chapters give) that the settled run has not reached: the story waits
  const wc = k >= want0.length && want[k] ? B.chapterOf(want[k]) : null;
  if (wc && wc.when && !B.cond(wc.when, S)) { c.eq(S.chapterId, null, 'cleared ' + k + ': chapter ' + wc.id + ' waits on its ROM gate ' + J(wc.when)); continue; }
  c.eq(S.chapterId, want[k], 'cleared ' + k + ': the story waits in chapter ' + want[k]);
  for (const ch of B.chapters) {
    if (ch.optional) continue;                                       // [story:parts] a side chapter is the player's to walk: never settled
    const ci = B.chapters.indexOf(ch), ai = want[k] ? B.chapters.findIndex((x) => x.id === want[k]) : B.chapters.length;
    if (ci < ai) c.ok(B.done(ch, S), 'cleared ' + k + ': chapter ' + ch.id + ' (before the one waiting) is done on the ROM\'s own condition', J(ch.until));
    if (ci >= ai) c.ok(!B.done(ch, S), 'cleared ' + k + ': chapter ' + ch.id + ' is not done yet');
  }
}
// 2. the gates: the world-map stage a chapter holds back
{
  const S = M.freshStory(1);
  for (const id of ['oak-stops-you', 'lab-intro', 'starter', 'lab-rival', 'oaks-parcel', 'pokedex']) M.runBeat(S, B.byId(id), { pick: 4 });
  c.eq(B.active(S).id, 'old-man', 'after the Pokedex the story waits on the old man of Viridian');
  c.eq(B.stageGate('route22-rival', S), 'old-man', 'the Route 22 rival is held back from the world map: he is met on Route 22 (the ROM\'s coord event)');
  c.eq(B.stageGate('forest-east', S), 'forest', 'Viridian Forest is held back by its own chapter');
  c.eq(S.vars[0x4054], 1, 'the Pokedex scene opens Route 22\'s rival scene (the ROM\'s var 0x4054 = 1)');
  M.runBeat(S, B.byId('old-man'), { pick: 4 });
  c.eq(B.active(S).id, 'old-man', 'the old man alone does not end the chapter: the Route 22 rival is still waiting');
  M.runBeat(S, B.byId('route22-rival'), { pick: 4 });
  c.ok((S.vars[0x4054] | 0) >= 2, 'the Route 22 scene moves the ROM\'s var on (0x4054 >= 2)', S.vars[0x4054]);
  c.eq(B.active(S).id, 'forest', 'after the old man and the Route 22 rival the forest chapter is played');
  for (const sid of ['forest-east', 'forest-north', 'pewter-liam', 'pewter-brock', 'route3-west', 'route3-east', 'mtmoon-1f', 'mtmoon-b2f', 'cerulean-rival', 'nugget-bridge', 'cerulean-gym', 'cerulean-misty']) c.ok(!!B.stageGate(sid, S), 'stage ' + sid + ' is held back while its chapter waits', B.stageGate(sid, S));
  const S6 = JSON.parse(JSON.stringify(settled[6]));
  varSet(S6, 0x406c, 1); S6.done = S6.done.filter((x) => x !== 'pewter');
  c.eq(B.active(S6).id, 'pewter', 'Brock beaten, Running Shoes not taken: Pewter is still being played');
  c.eq(B.stageGate('route3-west', S6), 'pewter', 'Route 3 is held back until Pewter ends (the ROM\'s own var)');
  c.eq(B.stageGate('pewter-liam', S6), 'pewter', 'Liam is held back from the world map while Pewter is played (fought in the gym)');
  const S10 = settled[10];
  c.ok(B.done(B.chapterOf('mt-moon'), S10), 'cleared 10: Mt. Moon is done on the ROM\'s own flag (0x232: a fossil taken)');
  c.ok(['cerulean-rival', 'nugget-bridge', 'cerulean-gym', 'cerulean-misty'].every((sid) => B.stageGate(sid, S10) === 'cerulean'), 'cleared 10: every Cerulean stage is held back while Cerulean is played');
}
// 3. a v4 save at cleared 3 continued (migrated to schema 8: lab, Route 22 counted, both forest stages -> 4): the story is settled, CONTINUE opens
//    Pewter's chapter (card, then the overworld); the gym leader first is refused
const run = { starter: 4, roster: [P.newMember(R.pack, 4, 40)], cleared: 3, at: 'viridian-forest', bag: {}, region: ZONE };
const dec = P.decodeSave(R.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run, battle: null, at: 1 }), G.story.stages.length, G.saveWorld);
c.ok(!!dec && dec.migrated && J(dec.run.story) === '{}', 'a schema-4 save decodes (migrated, no story yet)', J(dec && dec.run.story));
c.eq(dec && dec.run.cleared, 4, 'the old order\'s 3 stages won (lab, both forest stages) are 4 in the new order (the Route 22 rival, behind them, counted)');
const d = makeDriver(G, 7);
d.c = G.C.init({ seed: 7, saved: dec });
d.press('a');
c.eq([d.c.scene, d.S() && d.S().chapterId], ['card', 'pewter'], 'CONTINUE: the story settled from 4 stages won -> Pewter\'s chapter card');
c.ok(d.fx.some((e) => e.type === 'storySettled'), 'the settle is reported (effect storySettled)');
d.card();
c.eq(d.where(), '3.2 21,38', 'Pewter\'s chapter opens at its start (the south road)');
const ws = R.world.map(3, 2).events.warps, gi = ws.findIndex((w) => w.destGroup === 6 && w.destNum === 2);
c.eq(d.door(gi), 'map', 'the gym door is walked through');
// (ow-sight) the ROM: Liam's line of sight crosses the aisle to Brock, so walking up to Brock he spots the player first (his stage is the one in order)
const atDoor = JSON.parse(JSON.stringify(d.c));
d.talk(1);
c.eq([d.c.scene, d.c.pending && d.c.pending.stage, d.fx.some((e) => e.type === 'storyBattle' && e.stage === 4)], ['deploy', 4, true], '(ow-sight) on the way to Brock, Liam spots the player and hands off his stage (stage 4 in the schema-8 order: the Route 22 rival is stage 1)');
d.c = atDoor; d.c.ow.calm.push(2);                                   // Liam held calm (as after a deploy BACK) so Brock is reached first
d.talk(1);
c.ok(d.c.scene === 'ow' && !d.c.owBattle, 'Brock before Liam: the overworld stays (NOT YET)', d.c.scene);
c.ok(!d.fx.some((e) => e.type === 'storyBattle' && e.stage === 5) && d.fx.some((e) => e.type === 'storyRefused' && e.stage === 5), 'Brock before Liam: refused (NOT YET, words.js storyLater), no battle handed off');
d.scene();
const lt = d.talk(2);
c.eq(d.c.scene, 'deploy', 'Liam (the stage in order) hands off to the deploy screen');
c.eq(d.c.pending && d.c.pending.stage, 4, 'the stage handed off is Liam\'s (stage 5 of the manifest order)');
// 4. the world map: the node where the story waits is marked, its menu offers STORY; the stages a walked chapter holds back are not offered there
{
  const dd = makeDriver(G, 9);
  const run2 = { starter: 4, roster: [P.newMember(R.pack, 4, 40)], cleared: 5, at: 'pewter', bag: {}, region: ZONE };
  dd.c = G.C.init({ seed: 9, saved: P.decodeSave(R.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run: run2, battle: null, at: 1 }), G.story.stages.length, G.saveWorld) });
  dd.press('a');
  c.eq([dd.c.scene, dd.S().chapterId], ['card', 'mt-moon'], 'cleared 5 (old order) -> 6: Mt. Moon\'s chapter card (Route 3 and Mt. Moon are walked)');
  dd.card();
  c.eq(dd.where(), '3.21 1,10', 'Mt. Moon\'s chapter opens at its start (Route 3, west end)');
  dd.idle(); dd.press('start'); const rows = dd.view().owMenu.rows.map((r) => r.id);
  for (let i = 0; i < rows.indexOf('world'); i++) dd.press('down');
  dd.press('a');
  c.eq(dd.c.scene, 'world', 'START -> WORLD MAP leaves the overworld');
  const v = dd.view(), ri = v.nodes.findIndex((n) => n.id === 'route3');
  c.ok(v.nodes[ri].story, 'the world map marks Route 3 with the story "!"');
  const rr = G.C.menuRows(dd.c, ri);
  c.ok(rr.some((r) => r.id === 'story') && !rr.some((r) => r.id === 'stage'), 'Route 3 offers STORY and no stage row (its trainers are met on the road)', J(rr.map((r) => r.id)));
  c.ok(!G.C.menuRows(dd.c, v.nodes.findIndex((n) => n.id === 'pewter')).some((r) => r.id === 'story'), 'Pewter (done) offers no STORY row');
  c.ok(!G.C.menuRows(dd.c, v.nodes.findIndex((n) => n.id === 'mt-moon')).some((r) => r.id === 'stage'), 'Mt. Moon offers no stage row while its chapter is played');
}
c.finish();
