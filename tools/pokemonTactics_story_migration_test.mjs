// tools/pokemonTactics_story_migration_test.mjs -- SAVE SCHEMA 5 (the story): saves of schemas 1, 2, 3 and 4 still load (pure migration, never
// refused) and come out as schema 5 with run.story = {}; a Kanto run of k stages won is SETTLED on CONTINUE (the ROM's own beat scripts run headless:
// every beat before the next stage seen, its effects in the ROM vars) to exactly what story_mode.js settle gives; the story state packs (vars by
// hex key, flags as a base64 bitset) and unpacks to the same state; a story that does not read is dropped (settled again), never the save.
//   node tools/pokemonTactics_story_migration_test.mjs
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story migration');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const P = await tmod('progress.js');
const R = G.regions[ZONE], M = R.storyMode, pack = R.pack, N = G.story.stages.length;
c.eq([P.SAVE_SCHEMA, P.SAVE_SCHEMAS_READ], [8, [1, 2, 3, 4, 5, 6, 7, 8]], 'the save schema is 8 (5 = the story, 6 = + the MART fields, 7 = the saves track: stage ids, play time, the result screens; [t5] 8 = the member\'s genes / own moves / PP / status); schemas 1-8 are read');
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
  if (s) c.eq([s.migrated, J(s.run.story), s.run.region], [true, '{}', 'johto'], k + ': migrated (through schema 5) with no story yet');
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
// 3. schema 5 round trip through encodeSave / decodeSave (the model keeps the open shape; the save the packed one)
const krun = { starter: 7, roster: [P.newMember(pack, 7, 20)], cleared: 5, at: 'pewter', bag: {}, region: ZONE, story: { [ZONE]: S0 } };
const text = P.encodeSave(krun, null, 9);
c.eq(JSON.parse(text).v, 8, 'encodeSave writes schema 8 (integrated v1: 6 = the MART fields, 7 = the saves track; [t5] 8 = the member fields)');
c.ok(typeof JSON.parse(text).run.story[ZONE].flags === 'string', 'the saved story is packed');
const d5 = P.decodeSave(pack, text, R.story.stages.length, G.saveWorld);
c.ok(!!d5 && !d5.migrated, 'a schema-6 save loads as it is');
{ const t5 = JSON.parse(text); t5.v = 5; for (const k of ['money', 'box', 'dex', 'repel', 'center']) delete t5.run[k]; const d = P.decodeSave(pack, JSON.stringify(t5), R.story.stages.length, G.saveWorld);   // (integrated) a story save as the shipped build wrote it
  c.ok(!!d && d.migrated && J(d.run.story[ZONE].seen) === J(S0.seen) && Number.isInteger(d.run.money), 'a schema-5 story save (the shipped build\'s) migrates to 6: its story whole, the MART fields added'); }
c.eq(d5 && [d5.run.story[ZONE].vars, d5.run.story[ZONE].flags, d5.run.story[ZONE].seen], [S0.vars, S0.flags, S0.seen], 'its story comes back whole');
// 4. a story that does not read: dropped, never the save
for (const [name, bad] of Object.entries({ 'flags not base64': { ...packed, flags: '!!' }, 'var out of range': { ...packed, vars: { 4055: 70000 } }, 'seen not a list': { ...packed, seen: 3 }, 'not an object': 7 })) {
  const t = JSON.stringify({ v: 5, kind: 'tactics.campaign', run: { ...krun, story: { [ZONE]: bad } }, battle: null, at: 1 });
  const s = P.decodeSave(pack, t, R.story.stages.length, G.saveWorld);
  c.ok(!!s && J(s.run.story) === '{}', name + ': the run loads, its story is dropped (settled again on Continue)');
}
// 5. CONTINUE settles a Kanto run of k stages won exactly as settle does
for (const k of [0, 1, 3, 5, 10, 14]) {
  const f = { v: 4, kind: 'tactics.campaign', run: { starter: 1, roster: [P.newMember(pack, 1, 30)], cleared: k, at: 'pallet', bag: {}, region: ZONE }, battle: null, at: 1 };
  const s = P.decodeSave(pack, JSON.stringify(f), R.story.stages.length, G.saveWorld);
  const d = makeDriver(G, 11); d.c = G.C.init({ seed: 11, saved: s }); d.press('a');
  const S = d.S(), W = M.settle({ cleared: k, starter: 1, seed: 1 });
  // the saved vars (0x4010-0x7FFF: the temps 0x4000-0x400F and the specials 0x8000+ are the map's / the script's own, reset by the map CONTINUE loads)
  const kept = (X) => Object.fromEntries(Object.entries(X.vars).filter(([v]) => +v >= 0x4010 && +v < 0x8000));
  c.eq([kept(S), S.seen, S.chapterId], [kept(W), W.seen, W.chapterId], 'cleared ' + k + ': CONTINUE settles the story as settle(' + k + ') does');
  c.ok(['card', 'world', 'ow'].includes(d.c.scene), 'cleared ' + k + ': CONTINUE lands on the story (card / overworld) or the world map', d.c.scene);
}
c.finish();
