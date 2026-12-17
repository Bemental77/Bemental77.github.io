// tools/pokemonTactics_brock_test.mjs -- THE BROCK BATTLE GLITCHES (owner, v1.0.1: "it was like overlapping sprites during the battle, the selection
// arrow was all wonky and music skipped", on a PC that was busy). Played and measured (headless Chrome, the real page, Brock in the Pewter Gym): no
// fault and no stall at full speed; on a slowed CPU, frames came 50-200 ms late and the loop then ran up to 8 ticks in one frame, so the units, the
// cursor and its arrow leapt; and on the SoulGold soundtrack the battle song (889) and its enemy-phase arrangement (508) STARTED OVER at every phase
// change (5 times in one fight). Checked here:
//   1. audio.js phaseGroup: Brock's battle song and its enemy-phase arrangement are one group; the trainer's encounter music and other songs are none.
//   2. Brock played through the Kanto overworld (Node, the game's own entry points): every song the battle asks for is in that group, and the music
//      director (the Arena's music_director.js, real, on a stand-in engine) asks the engine to KEEP the song it leaves at every phase change after the
//      first, and to play the next battle with nothing kept.
//   3. music.js (real, on the recording AudioContext double and the SoulGold ROM): play(i, { keep: true }) keeps the song it leaves paused where it was
//      and picks it up there (no new voice: no new gain node); a song asked for while it is still fading out comes straight back; play() without keep,
//      stop() and dispose() drop what was kept; at most 2 are kept.
//   4. The page loop: a late frame catches up at most CATCH_UP (4) ticks, and the debug report counts a frame that ran that many as clamped.
// Node only.   node tools/pokemonTactics_brock_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, mod, J, root } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';
import { createFakeAudio } from '../pokemonarena/js/music_test_double.js';

const c = makeCounter('pokemonTactics brock');
const A = await tmod('audio.js');
const P = await tmod('progress.js');
const MM = await mod('music_map.js');
const rom = readRom();
const manifest = JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8'));
const G = await buildJohtoGame({ withUv: true });
const plan = A.buildSongPlan({ rom, G, manifest });
const twin = plan.names['MUS-RG-VS-GYM-LEADER'];

/* ---------------------------------------------------------------------------------------------- 1. phaseGroup */
c.ok(Number.isInteger(twin) && twin > 0, 'the ROM names the gym leader battle\'s FRLG arrangement (' + twin + ')');
c.eq(A.phaseGroup('battle_hard', plan), 'phase:battle_hard', 'the gym leader battle song is in its phase group');
c.eq(A.phaseGroup('sgsong:' + twin + '|battle_hard', plan), 'phase:battle_hard', 'its enemy-phase arrangement is in the same group');
c.eq(A.phaseGroup('sgsong:' + (twin + 1) + '|battle_hard', plan), null, 'another ROM song over the battle song (a trainer\'s encounter music) is not');
c.eq([A.phaseGroup('town', plan), A.phaseGroup('victory_gym', plan), A.phaseGroup(null, plan)], [null, null, null], 'other songs are in no group');
c.eq(A.phaseGroup('sgsong:' + plan.names['MUS-RG-VS-TRAINER'] + '|battle_normal', plan), 'phase:battle_normal', 'a trainer battle\'s pair too');

/* ---------------------------------------------------------------------------------------------- 2. Brock, played */
{
  const K = G.regions[ZONE], iBrock = K.story.stages.findIndex((s) => s.id === 'pewter-brock'), lv = 12;
  const raw = { v: P.SAVE_SCHEMA, kind: 'tactics.campaign', run: { starter: 4, roster: [P.newMember(K.pack, 4, lv), P.newMember(K.pack, 1, lv), P.newMember(K.pack, 7, lv), P.newMember(K.pack, 16, lv)], cleared: iBrock, at: 'pewter', bag: {}, region: ZONE }, battle: null, at: 1 };
  const d = makeDriver(G, 7);
  d.c = G.C.init({ seed: 7, saved: P.decodeSave(K.pack, JSON.stringify(raw), K.story.stages.length, G.saveWorld) }); d.press('a'); d.card();
  const ws = K.world.map(3, 2).events.warps;
  if (d.c.ow.map.group !== 6 || d.c.ow.map.num !== 2) d.door(ws.findIndex((w) => w.destGroup === 6 && w.destNum === 2));
  d.talk(1);
  c.eq(d.c.scene, 'deploy', 'Brock hands off to the deploy screen');
  const keys = [];
  const p0 = G.press, t0 = G.tick;
  const rec = (m) => { if (m.scene !== 'battle') return; const s = A.songFor(m, plan); const k = s ? s.key : null; if (keys[keys.length - 1] !== k) keys.push(k); };
  G.press = (m, a) => { const r = p0(m, a); rec(r.model); return r; };
  G.tick = (m, h) => { const r = t0(m, h); rec(r.model); return r; };
  let r; try { r = d.fight(); } finally { G.press = p0; G.tick = t0; }
  c.eq(r, 'won', 'Brock\'s stage won');
  // (the battle's last frames, once it is won, already ask for the victory music)
  const end = keys.findIndex((k) => A.phaseGroup(k, plan) === null);
  c.ok(end < 0 || keys.slice(end).every((k) => /^victory|^levelup/.test(k)), 'after the battle songs comes only the victory music', J(keys));
  if (end >= 0) keys.length = end;
  c.ok(keys.length >= 3, 'the battle changes song with the phases (' + keys.length + ' changes)', J(keys));
  c.eq([...new Set(keys.map((k) => A.phaseGroup(k, plan)))], ['phase:battle_hard'], 'every song of Brock\'s battle is in one phase group', J(keys));
  // the director, real, on a stand-in engine: what it asks the engine for, song by song
  const { createDirector } = await import(new URL('file:///' + path.join(root, 'pokemonarena', 'js', 'music_director.js').replace(/\\/g, '/')).href);
  const played = [];
  const mixer = { canPlay: () => true, ctx: () => ({}), destination: () => ({}), on: () => () => {}, soundtrack: () => 'soulgold', duck() {} };
  const wrap = (st, k) => { const g = /^sgsong:(\d+)\|/.exec(k); if (g) return { key: k, song: { index: +g[1], loops: true } }; const x = MM.resolveSong(st, k); return x ? { key: x.key, song: x } : null; };
  const director = createDirector({ mixer, songFor: MM.songFor, resolve: wrap, soundtrack: () => 'soulgold',
    loadMusic: async () => ({ createMusic: async () => ({ play: (i, o) => played.push([i, !!(o && o.keep)]), stop() {}, pause() {}, resume() {}, dispose() {} }) }), romFor: async () => new Uint8Array(1) });
  const settle = () => new Promise((res) => setTimeout(res, 10));
  director.set('town'); await settle();
  for (const k of keys) { director.set(k, undefined, A.phaseGroup(k, plan) ? { group: A.phaseGroup(k, plan) } : undefined); await settle(); }
  director.set('victory_gym'); await settle();
  c.eq(played[1], [wrap('soulgold', keys[0]).song.index, false], 'the battle song starts with nothing kept (the town song is let go)', J(played));
  c.ok(played.slice(2, 1 + keys.length).every(([, k]) => k), 'every phase change after the first asks the engine to keep the song it leaves', J(played));
  c.eq(played[played.length - 1][1], false, 'the victory music lets the battle songs go', J(played));
  c.ok(director.state().log.some((e) => e.op === 'play' && e.keep), 'the director\'s log says which plays kept');
  // a new battle after an earlier one: the first song of the new battle keeps nothing
  played.length = 0; director.set(keys[0], undefined, { group: 'phase:battle_hard' }); await settle();
  c.eq(played, [[wrap('soulgold', keys[0]).song.index, false], ], 'a battle that follows other music keeps nothing from before');
  c.eq(director.state().want, { key: keys[0], then: undefined, group: 'phase:battle_hard' }, 'the director remembers the group it was asked for');
  director.set('town'); await settle();
  c.eq(director.state().want, { key: 'town', then: undefined }, 'a song without a group is asked for as before');
}

/* ---------------------------------------------------------------------------------------------- 3. music.js keep */
{
  const { createMusic } = await mod('music.js');
  const fake = createFakeAudio();
  const errs = [];
  const music = await createMusic({ ctx: fake.ctx, destination: fake.destination, rom, soundtrack: 'soulgold', timers: fake.timers, onError: (e) => errs.push(e) });
  const BATTLE = 889, PHASE = twin, OTHER = 413;
  const gains = () => fake.counts().createGain || 0;
  music.play(BATTLE); fake.advance(3);
  const pos0 = music.state().positionMs;
  music.play(PHASE, { keep: true }); fake.advance(2);
  c.eq([music.state().index, music.state().kept], [PHASE, [BATTLE]], 'after the crossfade the song left is KEPT (paused), the next one plays');
  const g0 = gains();
  music.play(BATTLE, { keep: true }); fake.advance(0.5);
  c.eq([music.state().index, music.state().kept, gains() - g0], [BATTLE, [], 0], 'asked again with keep: the kept song comes back -- the same voice, no new one');
  c.ok(music.state().playing && music.state().positionMs > pos0, 'it plays on from where it was', J([pos0, music.state().positionMs]));
  fake.advance(1.5);
  c.eq(music.state().kept, [PHASE], 'and the enemy-phase song is kept in its turn');
  // back before the crossfade is over: the fading song turns round
  music.play(PHASE, { keep: true }); fake.advance(0.2);
  const g1 = gains();
  music.play(BATTLE, { keep: true }); fake.advance(0.1);
  c.eq([music.state().index, gains() - g1], [BATTLE, 0], 'a song asked for while it is still fading out comes straight back');
  fake.advance(2);
  c.eq(music.state().kept, [PHASE], 'the other one is kept after its fade');
  // without keep: everything kept goes
  music.play(OTHER); fake.advance(2);
  c.eq([music.state().index, music.state().kept], [OTHER, []], 'play() without keep drops the kept songs (a new battle starts its songs over)');
  // at most two kept
  music.play(BATTLE); fake.advance(1); music.play(PHASE, { keep: true }); fake.advance(1); music.play(OTHER, { keep: true }); fake.advance(1); music.play(354, { keep: true }); fake.advance(1);
  c.eq(music.state().kept.length, 2, 'at most 2 songs are kept', J(music.state().kept));
  music.stop({ fadeOutMs: 0 }); fake.advance(1);
  c.eq(music.state().kept, [], 'stop() drops the kept songs');
  music.play(BATTLE); fake.advance(1); music.play(PHASE, { keep: true }); fake.advance(1);
  c.eq(music.state().kept, [BATTLE], '(kept again)');
  music.dispose();
  c.eq(errs.map(String), [], 'no engine error');
}

/* ---------------------------------------------------------------------------------------------- 4. the page loop */
{
  const D = await tmod('debug_report.js');
  c.eq(D.CATCH_UP, 4, 'a late frame catches up at most 4 ticks (about 67 ms of game time)');
  const boot = fs.readFileSync(tfile('js', 'boot.js'), 'utf8');
  c.ok(/while \(acc >= STEP_MS && n < CATCH_UP\)/.test(boot) && /if \(n >= CATCH_UP\) acc = 0;/.test(boot), 'the page loop runs at most CATCH_UP ticks a frame and drops the rest of the time');
  c.ok(/flushBatchSave\(\);/.test(boot), 'the ticks of one frame write the save once, after the frame\'s ticks');
  const log = D.createDebugLog({ now: () => 0 });
  log.frame(16.7, 16.7, 1, 1); log.frame(33.4, 80, 4, 2); log.frame(50, 16.7, 3, 1);
  c.eq(log.snapshot().frames.clampedFrames, 1, 'the debug report counts a frame that ran CATCH_UP ticks as clamped');
}
c.finish();
