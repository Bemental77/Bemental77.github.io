// tools/pokemonTactics_story_migration_test.mjs -- SAVE SCHEMA 6 (the story, Kanto's Route 22 rival before the forest, Johto's friend as stage 0):
// saves of schemas 1-5 still load (pure migration, never refused); 1-4 come out with run.story = {}; a schema-5 run's count of stages won is
// renumbered into the schema-6 order (progress.js REORDER_6); a Kanto run of k stages won is SETTLED on CONTINUE (the ROM's own beat scripts run
// headless: every beat before the next stage seen, its effects in the ROM vars) to exactly what story_mode.js settle gives; the story state packs
// (vars by hex key, flags as a base64 bitset) and unpacks to the same state; a story that does not read is dropped (settled again), never the save.
//   node tools/pokemonTactics_story_migration_test.mjs
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story migration');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const P = await tmod('progress.js');
const R = G.regions[ZONE], M = R.storyMode, pack = R.pack, N = G.story.stages.length;
c.eq([P.SAVE_SCHEMA, P.SAVE_SCHEMAS_READ], [6, [1, 2, 3, 4, 5, 6]], 'the save schema is 6; schemas 1-6 are read');
// 1. every older schema loads (Johto: the first zone, as each schema was written)
const jrun = { starter: G.story.starters[0].species, roster: [P.newMember(G.kit.pack, G.story.starters[0].species, 5)], cleared: 0 };
const fixtures = {
  v1: { v: 1, kind: 'tactics.campaign', run: { ...jrun }, battle: null, at: 1 },
  v2: { v: 2, kind: 'tactics.campaign', run: { ...jrun, at: G.saveWorld.start }, battle: null, at: 1 },
  v3: { v: 3, kind: 'tactics.campaign', run: { ...jrun, at: G.saveWorld.start, bag: {} }, battle: null, at: 1 },
  v4: { v: 4, kind: 'tactics.campaign', run: { ...jrun, at: G.saveWorld.start, bag: {}, region: 'johto' }, battle: null, at: 1 },
};
for (const [k, f] of Object.entries(fixtures)) {
  const s = P.decodeSave(G.kit.pack, JSON.stringify(f), N, G.saveWorld);
  c.ok(!!s, k + ': the save loads');
  if (s) c.eq([s.migrated, J(s.run.story), s.run.region, s.run.cleared], [true, '{}', 'johto', 1], k + ': migrated to schema 6 with no story yet; its 0 stages won (old order) is 1 now (the friend\'s battle, stage 0, was passed in every older save)');
}
// 2. packing: the model's story state <-> the saved shape
const S0 = M.settle({ cleared: 5, starter: 7, seed: 3 });
const packed = P.packStory(S0);
c.ok(typeof packed.flags === 'string' && /^[A-Za-z0-9+/=]*$/.test(packed.flags), 'flags are a base64 bitset');
c.ok(Object.keys(packed.vars).every((k) => /^[0-9a-f]+$/.test(k)), 'vars are keyed by hex var id');
c.ok(!('snaps' in packed), 'the snapshots of the Chronicle replays are not saved');
const back = P.unpackStory(JSON.parse(JSON.stringify(packed)));
c.eq([back.vars, back.flags, back.seen, back.done, back.chapterId, back.at], [S0.vars, S0.flags, S0.seen, S0.done, S0.chapterId, S0.at], 'unpack(pack(S)) is S (vars, flags, beats, chapters, place)');
{ const p2 = P.packStory(back); c.eq([p2.vars, p2.flags, p2.seen, p2.log], [packed.vars, packed.flags, packed.seen, packed.log], 'pack is stable'); }
// 3. schema 6 round trip through encodeSave / decodeSave (the model keeps the open shape; the save the packed one)
const krun = { starter: 7, roster: [P.newMember(pack, 7, 20)], cleared: 5, at: 'pewter', bag: {}, region: ZONE, story: { [ZONE]: S0 } };
const text = P.encodeSave(krun, null, 9);
c.eq(JSON.parse(text).v, 6, 'encodeSave writes schema 6');
c.ok(typeof JSON.parse(text).run.story[ZONE].flags === 'string', 'the saved story is packed');
const d5 = P.decodeSave(pack, text, R.story.stages.length, G.saveWorld);
c.ok(!!d5 && !d5.migrated, 'a schema-6 save loads as it is');
c.eq(d5 && [d5.run.story[ZONE].vars, d5.run.story[ZONE].flags, d5.run.story[ZONE].seen], [S0.vars, S0.flags, S0.seen], 'its story comes back whole');
// 4. a story that does not read: dropped, never the save
for (const [name, bad] of Object.entries({ 'flags not base64': { ...packed, flags: '!!' }, 'var out of range': { ...packed, vars: { 4055: 70000 } }, 'seen not a list': { ...packed, seen: 3 }, 'not an object': 7 })) {
  const t = JSON.stringify({ v: 6, kind: 'tactics.campaign', run: { ...krun, story: { [ZONE]: bad } }, battle: null, at: 1 });
  const s = P.decodeSave(pack, t, R.story.stages.length, G.saveWorld);
  c.ok(!!s && J(s.run.story) === '{}', name + ': the run loads, its story is dropped (settled again on Continue)');
}
// 5. CONTINUE settles a Kanto run of k stages won exactly as settle does (a schema-4 count is in the old order: renumbered by REORDER_6 first)
const K6 = (k) => (k < P.REORDER_6['kanto-uv'].cleared.length ? P.REORDER_6['kanto-uv'].cleared[k] : k);
for (const k0 of [0, 1, 3, 5, 10, 14]) {
  const k = K6(k0);
  const f = { v: 4, kind: 'tactics.campaign', run: { starter: 1, roster: [P.newMember(pack, 1, 30)], cleared: k0, at: 'pallet', bag: {}, region: ZONE }, battle: null, at: 1 };
  const s = P.decodeSave(pack, JSON.stringify(f), R.story.stages.length, G.saveWorld);
  c.eq(s && s.run.cleared, k, 'old cleared ' + k0 + ' is ' + k + ' in the schema-6 order');
  const d = makeDriver(G, 11); d.c = G.C.init({ seed: 11, saved: s }); d.press('a');
  const S = d.S(), W = M.settle({ cleared: k, starter: 1, seed: 1 });
  // the saved vars (0x4010-0x7FFF: the temps 0x4000-0x400F and the specials 0x8000+ are the map's / the script's own, reset by the map CONTINUE loads)
  const kept = (X) => Object.fromEntries(Object.entries(X.vars).filter(([v]) => +v >= 0x4010 && +v < 0x8000));
  c.eq([kept(S), S.seen, S.chapterId], [kept(W), W.seen, W.chapterId], 'cleared ' + k + ': CONTINUE settles the story as settle(' + k + ') does');
  c.ok(['card', 'world', 'ow'].includes(d.c.scene), 'cleared ' + k + ': CONTINUE lands on the story (card / overworld) or the world map', d.c.scene);
}
// 6. schema 5 -> 6 (REORDER_6): the Route 22 rival moved from after Brock (old stage 5) to stage 1
{
  const S5 = M.settle({ cleared: 5, starter: 7, seed: 3 });   // a story state, used as the saved story of a schema-5 run
  const bt = (stage, node) => ({ kind: 'story', stage, node, deploy: [0], roster: [P.newMember(pack, 7, 20)], seed: 3, commands: [], bag: {} });
  const v5 = (run, battle = null) => P.decodeSave(pack, JSON.stringify({ v: 5, kind: 'tactics.campaign', run: { starter: 7, roster: [P.newMember(pack, 7, 20)], at: 'pewter', bag: {}, ...run }, battle, at: 1 }), R.story.stages.length, G.saveWorld);
  const a = v5({ cleared: 5, region: ZONE, story: { [ZONE]: P.packStory(S5) } });
  c.eq(a && [a.migrated, a.run.cleared, J(a.run.story)], [true, 6, '{}'], 'Kanto schema 5, Brock won (old 5): 6 won now (the Route 22 rival, passed on the old road, counts as won: no stage won is lost), its story settled again');
  const b = v5({ cleared: 4, region: ZONE }, bt(4, 'pewter'));
  c.eq(b && [b.run.cleared, b.battle && b.battle.stage], [5, 5], 'Kanto schema 5: a battle saved in old stage 4 (Brock, 4 won) is in stage 5 now; 4 won -> 5');
  const e = v5({ cleared: 7, region: ZONE }, bt(8, 'mt-moon'));
  c.eq(e && [e.run.cleared, e.battle], [7, null], 'Kanto schema 5: a battle saved in Mt. Moon 1F (its field changed in schema 6) is not resumed; the run is kept');
  const jBefore = v5({ cleared: 0, region: 'johto', at: 'newbark', story: { johto: P.packStory({ ...S5, seen: ['clock', 'mom', 'starter'] }) } });
  c.eq(jBefore && [jBefore.run.cleared, Object.keys(jBefore.run.story)], [0, ['johto']], 'Johto schema 5 before the friend\'s battle: 0 won and the story kept (the friend\'s battle, stage 0 now, is still ahead)');
  const jAfter = v5({ cleared: 2, region: 'johto', at: 'route30', story: { johto: P.packStory({ ...S5, seen: ['clock', 'mom', 'starter', 'friend'] }) } }, bt(2, 'route31'));
  c.eq(jAfter && [jAfter.run.cleared, J(jAfter.run.story), jAfter.battle && jAfter.battle.stage], [3, '{}', 3], 'Johto schema 5 after the friend: 2 won -> 3, the battle in old stage 2 is in stage 3, the story settled again');
}
c.finish();
