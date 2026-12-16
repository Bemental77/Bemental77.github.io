// tools/pokemonTactics_story_gate_test.mjs -- NOTHING SKIPS PAST STORY: the Kanto chapters open in order on the ROM's own story vars, a world-map
// stage the chapter being played holds back is not offered, a ROM trainer whose stage comes later is refused in the overworld (NOT YET), the world
// map marks the node where the story waits ("!") and offers STORY there, and every chapter a run has passed has its `until` holding.
//   node tools/pokemonTactics_story_gate_test.mjs
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story gate');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const P = await tmod('progress.js');
const { varSet } = await tmod('script_vm.js');
const R = G.regions[ZONE], M = R.storyMode, B = M.B, N = R.story.stages.length;
// 1. the chapter a run of k stages won is in (the ROM's vars decide; the stage order of story.manifest.json)
const want0 = ['pallet', 'forest', 'forest', 'pewter', 'pewter', 'mt-moon', 'mt-moon', 'mt-moon', 'mt-moon', 'mt-moon', 'cerulean', 'cerulean', 'cerulean', 'cerulean'];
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
  c.eq(B.stageGate('forest-east', S), 'old-man', 'Viridian Forest is held back by the old man\'s chapter');
  M.runBeat(S, B.byId('old-man'), { pick: 4 });
  c.eq(B.stageGate('forest-east', S), null, 'after the old man the forest opens');
  const S5 = JSON.parse(JSON.stringify(settled[5]));
  varSet(S5, 0x406c, 1); S5.done = S5.done.filter((x) => x !== 'pewter');
  c.eq(B.active(S5).id, 'pewter', 'Brock beaten, Running Shoes not taken: Pewter is still being played');
  c.eq(B.stageGate('route3-west', S5), 'pewter', 'Route 3 is held back until Pewter ends (the ROM\'s own var)');
}
// 3. a v4 save at cleared 3 continued: the story is settled, CONTINUE opens Pewter's chapter (card, then the overworld); the gym leader first is refused
const run = { starter: 4, roster: [P.newMember(R.pack, 4, 40)], cleared: 3, at: 'viridian-forest', bag: {}, region: ZONE };
const dec = P.decodeSave(R.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run, battle: null, at: 1 }), G.story.stages.length, G.saveWorld);
c.ok(!!dec && dec.migrated && J(dec.run.story) === '{}', 'a schema-4 save decodes (migrated, no story yet)', J(dec && dec.run.story));
const d = makeDriver(G, 7);
d.c = G.C.init({ seed: 7, saved: dec });
d.press('a');
c.eq([d.c.scene, d.S() && d.S().chapterId], ['card', 'pewter'], 'CONTINUE: the story settled from 3 stages won -> Pewter\'s chapter card');
c.ok(d.fx.some((e) => e.type === 'storySettled'), 'the settle is reported (effect storySettled)');
d.card();
c.eq(d.where(), '3.2 21,38', 'Pewter\'s chapter opens at its start (the south road)');
const ws = R.world.map(3, 2).events.warps, gi = ws.findIndex((w) => w.destGroup === 6 && w.destNum === 2);
c.eq(d.door(gi), 'map', 'the gym door is walked through');
d.talk(1);
c.ok(d.c.scene === 'ow' && !d.c.owBattle, 'Brock before Liam: the overworld stays (NOT YET)', d.c.scene);
c.ok(!d.fx.some((e) => e.type === 'storyBattle' && e.stage === 4) && d.fx.some((e) => e.type === 'storyRefused' && e.stage === 4), 'Brock before Liam: refused (NOT YET, words.js storyLater), no battle handed off');
d.scene();
const lt = d.talk(2);
c.eq(d.c.scene, 'deploy', 'Liam (the stage in order) hands off to the deploy screen');
c.eq(d.c.pending && d.c.pending.stage, 3, 'the stage handed off is Liam\'s (stage 4 of the manifest order)');
// 4. the world map: the node where the story waits is marked, its menu offers STORY; a chapter played on the world map offers no STORY
{
  const dd = makeDriver(G, 9);
  const run2 = { starter: 4, roster: [P.newMember(R.pack, 4, 40)], cleared: 5, at: 'pewter', bag: {}, region: ZONE };
  dd.c = G.C.init({ seed: 9, saved: P.decodeSave(R.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run: run2, battle: null, at: 1 }), G.story.stages.length, G.saveWorld) });
  dd.press('a'); dd.card();
  c.eq([dd.c.scene, dd.S().chapterId], ['world', 'mt-moon'], 'cleared 5: Mt. Moon is fought on the world map (no overworld chapter)');
  const v = dd.view();
  c.ok(v.nodes.some((n) => n.id === 'mt-moon' && n.story), 'the world map marks Mt. Moon with the story "!"');
  c.ok(!G.C.menuRows(dd.c, v.nodes.findIndex((n) => n.id === 'pewter')).some((r) => r.id === 'story'), 'Pewter (done) offers no STORY row');
}
c.finish();
