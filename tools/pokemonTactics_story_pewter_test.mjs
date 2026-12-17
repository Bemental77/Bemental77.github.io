// tools/pokemonTactics_story_pewter_test.mjs -- A WON STORY BATTLE RUNS ITS ROM POST-BATTLE SCRIPT, BY EVERY PATH (owner, v1.0.3: "I got the bolderbadge
// and the guyu blocking to cerulean is still bringin me to brock"). Pewter's east exit is held by the ROM's gym-guide coord events (map 3.2 coords 0-3,
// var 0x406C == 0); Brock's continue script (his trainerbattle's cont pointer) sets that var to 1, which opens the Running Shoes scene (coords 4-6,
// var == 1) and then Route 3 (var 2). Brock is beaten here every way a player can: in the gym first try, after a loss and BACK, after a loss and RETRY,
// from the world map's stage row, with a reload in the middle of the battle and on the result screens -- and a save that already lost the script's
// effects (what v1.0.0-1.0.3 wrote on those paths) is repaired on CONTINUE. Then Pewter's east exit is walked: the guide must not fire, the Running
// Shoes scene must, and the chapter must end. Before Brock, the guide still fires. Misty (Cerulean) and Falkner (Violet) are checked the same way.
//   node tools/pokemonTactics_story_pewter_test.mjs
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, buildJohtoGame, makeDriver, playOpening, ZONE, JOHTO } from './pokemonTactics_story_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('story pewter');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const P = await tmod('progress.js');
const { varRaw, flagGet, varSet } = await tmod('script_vm.js');
const R = G.regions[ZONE], M = R.storyMode, B = M.B;
const VAR = 0x406c;                                                   // Pewter's scene var: the coord events' own var (map 3.2 header)
const BROCK = M.stageIdx('pewter-brock'), LIAM = M.stageIdx('pewter-liam');

// the ROM's own condition on Pewter's east exit (read from the map header, never written here)
const coords = R.world.map(3, 2).events.coords;
c.eq(coords.slice(0, 4).map((q) => [q.trigger, q.index]), [[VAR, 0], [VAR, 0], [VAR, 0], [VAR, 0]], 'Pewter coords 0-3 (the gym guide) fire on var 0x406C == 0 (the map header)');
c.eq(coords.slice(4, 7).map((q) => [q.trigger, q.index]), [[VAR, 1], [VAR, 1], [VAR, 1]], 'Pewter coords 4-6 (Running Shoes) fire on var 0x406C == 1');

const strong = () => [P.newMember(R.pack, 4, 40), P.newMember(R.pack, 7, 40)];
const weak = () => [P.newMember(R.pack, 4, 2)];
const reload = (d, seed) => {                                         // the page's save, written and read back, then CONTINUE
  const r = G.C.saveRecord(d.c);
  const s = P.decodeSave(R.pack, P.encodeSave(r.record.run, r.record.battle, 1, r.record.after || null), G.story.stages.length, G.saveWorld);
  const e = makeDriver(G, seed); e.c = G.C.init({ seed, saved: s }); e.press('a'); e.card(); return e;
};
/** a run in Pewter's chapter with Liam beaten (a v4 save at cleared 3, settled; Liam fought in the gym) -> the driver, standing in the gym */
function inGym(seed, roster = strong()) {
  const run = { starter: 4, roster: strong(), cleared: 3, at: 'viridian-forest', bag: {}, region: ZONE };
  const dec = P.decodeSave(R.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run, battle: null, at: 1 }), G.story.stages.length, G.saveWorld);
  const d = makeDriver(G, seed); d.c = G.C.init({ seed, saved: dec }); d.press('a'); d.card();
  const ws = R.world.map(3, 2).events.warps; d.door(ws.findIndex((w) => w.destGroup === 6 && w.destNum === 2));
  d.talk(2); d.fight(); d.scene();
  d.c.run.roster = roster;
  return d;
}
const begin = (d) => { for (let g = 0; g < 20 && d.c.cur !== d.c.run.roster.length; g++) d.press('right'); d.press('a'); };
/** play the battle on screen to its end (no RETRY) -> the scene after it */
function play(d) {
  const st = G.C.stage(d.c), p = makePlayer(st.game);
  for (let i = 0; i < 300000 && d.c.scene === 'battle'; i++) { const k = p.next(d.c.inner); if (k === null) break; if (k === 'tick') d.tick(); else d.press(k); }
  for (let i = 0; i < 400 && d.c.scene === 'battle'; i++) d.tick();
  return d.c.scene;
}
/** the loss screen: its white-out pages, then RETRY (0) or BACK (1) */
function lostPick(d, k) { for (let i = 0; i < 20 && d.c.scene === 'lost' && !d.view().menu; i++) d.press('a'); if (d.c.scene !== 'lost') return; if (d.c.lost.cur !== k) d.press('down'); d.press('a'); }
const rewards = (d) => { for (let i = 0; i < 200 && ['story', 'gain', 'loot', 'recruit', 'bond'].includes(d.c.scene); i++) d.press('a'); };
/** back into Pewter's overworld from wherever the driver is (the world map's STORY row at Pewter, or the gym) */
function toPewter(d) {
  if (d.c.scene === 'world') d.node('pewter', (r) => r.id === 'story'), d.card();
  if (d.c.scene === 'ow' && d.c.ow.map.group + '.' + d.c.ow.map.num !== '3.2') d.travel(3, 2);
  return d.c.scene === 'ow' && d.where().startsWith('3.2');
}
/** walk to Pewter's east exit: -> { guide: the gym guide fired, shoes: the Running Shoes scene played, done: the chapter ended } */
function eastExit(d) {
  const S0 = d.S(), out = { var0: varRaw(S0, VAR), badge: null, guide: false, shoes: false, done: false };
  d.fx.length = 0;
  for (const [x, y] of [[42, 22], [46, 22]]) {
    const r = d.go(x, y);
    if (r === 'script') {
      const k = d.c.ow.trig && 'coord' in d.c.ow.trig ? d.c.ow.trig.coord : -1;
      if (k >= 0 && k <= 3) { out.guide = true; d.scene(); break; }
      if (k >= 4 && k <= 6) { out.shoes = true; d.scene(); }
    }
  }
  const S = d.S(); out.var = varRaw(S, VAR); out.done = (S.done || []).includes('pewter'); out.ch = S.chapterId;
  return out;
}
const ok = (name, r) => { c.ok(!r.guide && r.shoes && r.done, name + ': after Brock the gym guide stays away, the Running Shoes scene plays, Pewter\'s chapter ends', J(r)); };

// 0. BEFORE Brock: the gym guide still stops you at the east exit (var 0)
{ const d = inGym(3); d.travel(3, 2); const r = eastExit(d); c.ok(r.guide && !r.shoes && !r.done, 'before Brock: the gym guide stops you at the east exit', J(r)); }
// (a) Brock beaten in the gym, first try
{ const d = inGym(5); d.talk(1); c.eq(d.fight(), 'won', '(a) Brock won in the gym'); d.scene(); c.eq(varRaw(d.S(), VAR), 1, '(a) his ROM continue script set 0x406C = 1'); toPewter(d); ok('(a) first try', eastExit(d)); }
// (b) lost to Brock, BACK (the gym), talked to him again, won
{ const d = inGym(6, weak()); d.talk(1); begin(d); c.eq(play(d), 'lost', '(b) lost to Brock'); lostPick(d, 1); d.scene();
  c.eq(d.c.scene, 'ow', '(b) BACK: in the overworld'); d.c.run.roster = strong(); d.talk(1); c.eq(d.fight(), 'won', '(b) won the second time'); d.scene(); toPewter(d); ok('(b) lost, BACK, won', eastExit(d)); }
// (c) lost to Brock, RETRY, won
{ const d = inGym(8, weak()); d.talk(1); begin(d); c.eq(play(d), 'lost', '(c) lost to Brock'); d.c.run.roster = strong(); d.c.battle.roster = strong(); lostPick(d, 0);
  c.eq(d.c.scene, 'battle', '(c) RETRY: the battle again'); c.eq(play(d), 'story', '(c) won on RETRY'); rewards(d); d.scene(); toPewter(d); ok('(c) lost, RETRY, won', eastExit(d)); }
/** (merge) the START menu's WORLD row by its id (BAG and HOW TO PLAY moved it from the 4th row) */
function toWorldRow(d) { for (let i = 0; i < 12; i++) { const v = d.view().owMenu; if (!v || v.rows[v.cur !== undefined ? v.cur : v.cursor] && v.rows[v.cur !== undefined ? v.cur : v.cursor].id === 'world') return; d.press('down'); } }
// (d) Brock fought from the world map's stage row (Pewter: the stage is open while the chapter is walked)
{ const d = inGym(9); d.travel(3, 2); d.idle(); d.press('start'); toWorldRow(d); d.press('a');
  c.eq(d.c.scene, 'world', '(d) WORLD from the overworld menu');
  // (merge story) the story track gates Pewter's stages to its chapter (story.beats.kanto-uv.json `gates`: "nothing can skip past story"): no world-map row
  // while it is walked, so Brock is won only in the gym ((a)-(c)); a tree without the gate plays the world-map win
  const gate = B.stageGate('pewter-brock', d.S());
  if (gate) { c.eq(gate, 'pewter', '(d) Brock\'s stage is held back while Pewter\'s chapter is walked'); c.ok(!d.node('pewter', (r) => r.id === 'stage' && r.stage === BROCK), '(d) Pewter offers no stage row for Brock while the chapter is walked'); }
  else {
  c.ok(!!d.node('pewter', (r) => r.id === 'stage' && r.stage === BROCK), '(d) Pewter offers Brock\'s stage row');
  c.eq(d.fight(), 'won', '(d) Brock won from the world map'); c.eq(varRaw(d.S(), VAR), 1, '(d) the world-map win ran his ROM continue script (0x406C = 1)');
  c.ok(toPewter(d), '(d) STORY at Pewter'); ok('(d) world map', eastExit(d)); } }
// (e1) a reload in the middle of the Brock battle, then won (the battle record has no overworld: the win comes back on the world map)
{ const d = inGym(10); d.talk(1); begin(d); for (let i = 0; i < 30; i++) d.tick();
  const e = reload(d, 10); c.eq(e.c.scene, 'battle', '(e1) CONTINUE resumes the Brock battle'); c.eq(play(e), 'story', '(e1) won after the reload'); rewards(e);
  c.eq(varRaw(e.S(), VAR), 1, '(e1) the win after a reload ran his ROM continue script'); c.ok(toPewter(e), '(e1) back in Pewter'); ok('(e1) reload mid-battle', eastExit(e)); }
// (e2) a reload on the result screens of the overworld win (the overworld's waiting script is gone with the page)
{ const d = inGym(11); d.talk(1); begin(d); c.eq(play(d), 'story', '(e2) won'); const e = reload(d, 11); c.ok(['story', 'gain'].includes(e.c.scene), '(e2) CONTINUE resumes on the result screens', e.c.scene);
  rewards(e); e.scene(); c.eq(varRaw(e.S(), VAR), 1, '(e2) the reload did not lose his ROM continue script'); c.ok(toPewter(e), '(e2) back in Pewter'); ok('(e2) reload on the result screens', eastExit(e)); }
// (f) a save that already lost it (written by v1.0.0-1.0.3 on paths d / e): Brock's flags set, cleared past him, 0x406C still 0 -> repaired on CONTINUE
{
  const d = inGym(12); d.talk(1); begin(d); for (let i = 0; i < 30; i++) d.tick();
  const S = d.S();
  const run = JSON.parse(JSON.stringify(d.c.run)); run.cleared = BROCK + 1; run.last = 'pewter-brock';
  const SS = run.story[ZONE]; for (const [k, v] of Object.entries(S.flags)) SS.flags[k] = v;
  const tf = [...M.trainerStage].filter(([, i]) => i === BROCK).map(([t]) => M.ops.trainerFlag(t)); for (const f of tf) SS.flags[f] = 1;      // the stage's trainer flags (stageCleared), the continue script never run
  c.eq(varRaw(SS, VAR), 0, '(f) the broken save: Brock beaten (his flags), 0x406C still 0');
  const s = P.decodeSave(R.pack, P.encodeSave(run, null, 1), G.story.stages.length, G.saveWorld);
  const e = makeDriver(G, 12); e.c = G.C.init({ seed: 12, saved: s }); e.press('a'); e.card();
  c.eq(varRaw(e.S(), VAR), 1, '(f) CONTINUE repaired it: Brock\'s ROM continue script ran once (0x406C = 1)');
  c.ok(toPewter(e), '(f) in Pewter'); ok('(f) repaired save', eastExit(e));
  e.card(); const again = reload(e, 13); c.eq(varRaw(again.S(), VAR), 2, '(f) a second CONTINUE repairs nothing more (the script is not run twice)');
}
// (d2) the owner's case: a save that lost Brock's script, then Brock fought AGAIN from the world map (a replay): the replay runs the script it lacks
{
  const S = M.settle({ cleared: BROCK, starter: 4, seed: 1 }); for (const [t, i] of M.trainerStage) if (i === BROCK) S.flags[M.ops.trainerFlag(t)] = 1;
  const run = { starter: 4, roster: strong(), cleared: BROCK + 1, last: 'pewter-brock', at: 'pewter', bag: {}, region: ZONE, story: { [ZONE]: S } };
  const c0 = { run: JSON.parse(JSON.stringify(run)) }; c0.run.story[ZONE].post = [];
  M.stageCleared(c0, BROCK, false);
  c.eq(varRaw(c0.run.story[ZONE], VAR), 1, '(d2) Brock replayed on the world map over a save that lost his script: the script runs (0x406C = 1)');
  M.stageCleared(c0, BROCK, false); c.eq(c0.run.story[ZONE].post.filter((x) => x === 'pewter-brock').length, 1, '(d2) a second replay: recorded once, not run again');
}
// (g) a story played on: no stage's script is ever run again, nothing goes back (every settled state of both zones, the record S.post dropped)
const GJ = await buildJohtoGame({ withUv: true });
for (const z of [ZONE, JOHTO]) {
  const MZ = GJ.regions[z].storyMode, N = GJ.regions[z].story.stages.length, starter = z === ZONE ? 4 : 155;
  let bad = [];
  for (let k = 0; k <= N; k++) {
    const S = MZ.settle({ cleared: k, starter, seed: 1 }); delete S.post;
    const before = JSON.stringify({ v: S.vars, d: S.done, ch: S.chapterId }), fx = [];
    MZ.repair({ run: { cleared: k, starter, story: { [z]: S }, roster: [] } }, { word: (w) => w }, fx);
    if (fx.length || JSON.stringify({ v: S.vars, d: S.done, ch: S.chapterId }) !== before) bad.push(k + ':' + J(fx));
    if ((S.post || []).length !== k) bad.push(k + ': post ' + J(S.post));
  }
  c.eq(bad, [], z + ': a story played to any point (settle 0..' + N + ') is left as it is by the repair (nothing run again, every stage recorded)');
}
// (g2) a story PLAYED (the opening: Oak's lab, the starter, the rival's battle in the overworld), then saved and continued: nothing is repaired
{
  const d = makeDriver(G, 7); const op = playOpening(d); c.ok(op.ok, '(g2) the opening played (the rival beaten in the lab)', J(op.log.slice(-3)));
  const sv0 = (S) => JSON.stringify(Object.entries(S.vars).filter(([k]) => +k >= 0x4010 && +k < 0x4100));   // the story vars (no map temps, no specials)
  d.card(); d.idle(); const v0 = sv0(d.S());
  const r = G.C.saveRecord(d.c); const e = makeDriver(G, 21);
  e.c = G.C.init({ seed: 21, saved: P.decodeSave(R.pack, P.encodeSave(r.record.run, null, 1), G.story.stages.length, G.saveWorld) }); e.press('a'); e.card();
  c.ok(!e.fx.some((x) => x.type === 'storyRepaired') && sv0(e.S()) === v0, '(g2) CONTINUE after the played opening repairs nothing (the rival\'s script ran in the lab)', J([e.fx.filter((x) => x.type === 'storyRepaired'), v0, sv0(e.S())]));
  c.ok((e.S().post || []).includes('lab-rival'), '(g2) the lab rival\'s script is recorded as run', J(e.S().post));
}
// (h) Misty (Cerulean): her badge (FLAG_BADGE02_GET, 0x821: the chapter's own `until`) comes from her continue script -- won from the world map
{
  const MISTY = M.stageIdx('cerulean-misty');
  const run = { starter: 4, roster: strong(), cleared: MISTY, at: 'cerulean', bag: {}, region: ZONE };
  const dec = P.decodeSave(R.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run, battle: null, at: 1 }), G.story.stages.length, G.saveWorld);
  const d = makeDriver(G, 14); d.c = G.C.init({ seed: 14, saved: dec }); d.press('a'); d.card();
  c.eq(d.S().chapterId, 'cerulean', '(h) the Cerulean chapter is being played');
  c.ok(!flagGet(d.S(), 0x821), '(h) no Cascade Badge yet');
  d.idle(); d.press('start'); toWorldRow(d); d.press('a');
  const gateH = B.stageGate('cerulean-misty', d.S());   // (merge story) Cerulean's stages are gated to its chapter on the story track, as Pewter's ((d))
  if (gateH) { c.eq(gateH, 'cerulean', '(h) Misty\'s stage is held back while Cerulean\'s chapter is walked'); c.ok(!d.node('cerulean', (r) => r.id === 'stage' && r.stage === MISTY), '(h) Cerulean offers no stage row for Misty while the chapter is walked'); }
  else {
  c.ok(!!d.node('cerulean', (r) => r.id === 'stage' && r.stage === MISTY), '(h) Cerulean offers Misty\'s stage row');
  c.eq(d.fight(), 'won', '(h) Misty won from the world map');
  c.ok(flagGet(d.S(), 0x821) && (d.S().done || []).includes('cerulean'), '(h) her continue script ran: the Cascade Badge flag is set and the Cerulean chapter ends', J(d.S().done));
  }
  // and a save that lost it is repaired on CONTINUE
  const S = M.settle({ cleared: MISTY, starter: 4, seed: 1 }); for (const [t, i] of M.trainerStage) if (i === MISTY) S.flags[M.ops.trainerFlag(t)] = 1;
  const r2 = { starter: 4, roster: strong(), cleared: MISTY + 1, last: 'cerulean-misty', at: 'cerulean', bag: {}, region: ZONE, story: { [ZONE]: S } };
  const e = makeDriver(G, 15); e.c = G.C.init({ seed: 15, saved: P.decodeSave(R.pack, P.encodeSave(r2, null, 1), G.story.stages.length, G.saveWorld) }); e.press('a'); e.card();
  c.ok(flagGet(e.S(), 0x821) && (e.S().done || []).includes('cerulean'), '(h) a save that lost Misty\'s script: CONTINUE repairs it (badge flag, chapter done)', J(e.S().done));
}
// (i) Falkner (Violet, SoulGold): a reload on the result screens of his overworld win; his trainer flag (a private flag, 0x10000 + trainer) kept
{
  const RJ = GJ.regions[JOHTO], MJ = RJ.storyMode, FALK = MJ.stageIdx('violet-gym');
  const start = (seed) => {
    const run = { starter: 155, roster: [P.newMember(RJ.pack, 155, 40), P.newMember(RJ.pack, 158, 40)], cleared: FALK, at: 'violet', bag: {}, region: JOHTO };
    const dec = P.decodeSave(RJ.pack, JSON.stringify({ v: P.SAVE_SCHEMA /* (merge story) today's stage order: a schema-4 Johto save counts without the friend's stage 0 */, kind: 'tactics.campaign', run, battle: null, at: 1 }), RJ.story.stages.length, GJ.saveWorld);
    const d = makeDriver(GJ, seed, JOHTO); d.c = GJ.C.init({ seed, saved: dec }); d.press('a'); d.card(); d.scene(); d.travel(3, 5); d.talk(1); return d;
  };
  const sv = (S) => Object.fromEntries(Object.entries(S.vars).filter(([k]) => +k >= 0x4010 && +k < 0x4100));
  const a = start(16); c.eq(a.fight(), 'won', '(i) Falkner won in the gym'); a.scene(); const want = sv(a.S());
  const d = start(17); for (let g = 0; g < 20 && d.c.cur !== d.c.run.roster.length; g++) d.press('right'); d.press('a');
  const st = GJ.C.stage(d.c), pl = makePlayer(st.game);
  for (let i = 0; i < 300000 && d.c.scene === 'battle'; i++) { const k = pl.next(d.c.inner); if (k === null) break; if (k === 'tick') d.tick(); else d.press(k); }
  for (let i = 0; i < 400 && d.c.scene === 'battle'; i++) d.tick();
  c.eq(d.c.scene, 'story', '(i) won (the result screens)');
  const r = GJ.C.saveRecord(d.c), s = P.decodeSave(RJ.pack, P.encodeSave(r.record.run, r.record.battle, 1, r.record.after || null), RJ.story.stages.length, GJ.saveWorld);
  const e = makeDriver(GJ, 17, JOHTO); e.c = GJ.C.init({ seed: 17, saved: s }); e.press('a');
  for (let i = 0; i < 200 && ['story', 'gain', 'loot', 'recruit', 'bond'].includes(e.c.scene); i++) e.press('a');
  e.card(); e.scene();
  c.eq(sv(e.S()), want, '(i) after the reload his post-battle script has run: the story vars are the straight win\'s');
  c.ok(flagGet(e.S(), MJ.ops.trainerFlag(19)), '(i) Falkner\'s trainer flag (0x10013) is kept through the save');
  const again = makeDriver(GJ, 18, JOHTO); { const r3 = GJ.C.saveRecord(e.c); again.c = GJ.C.init({ seed: 18, saved: P.decodeSave(RJ.pack, P.encodeSave(r3.record.run, null, 1), RJ.story.stages.length, GJ.saveWorld) }); again.press('a'); }
  c.ok(flagGet(again.S(), MJ.ops.trainerFlag(19)), '(i) and through a second save / CONTINUE');
}
c.finish();
