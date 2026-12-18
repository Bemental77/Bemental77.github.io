// tools/pokemonTactics_audio_test.mjs -- the SOUND of pokemonTactics (pokemonTactics/js/audio.js): which ROM song plays in every scene, cries, menu
// sounds, the tactics.* settings; then (TACTICS_BROWSER=1, or always unless TACTICS_NO_BROWSER=1) the page in a muted headless Chrome: the Arena's sound
// system starts on the first tap, the director's song follows title -> world map -> battle, the SOUND row opens the panel, the volume survives a reload.
//
//   node tools/pokemonTactics_audio_test.mjs            (TACTICS_PORT / TACTICS_CDP pick the ports; TACTICS_NO_BROWSER=1 runs the Node part only)
//
// The ROM's song numbers below are not written here: every expectation is computed from the ROM (map headers, the trainer table) and music_map.js.

import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J, startServer, stopServer, reapLeaks, BASE, CDP0, sleep } from './pokemonTactics_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics audio');
const rom = readRom();
const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const manifest = rd(tfile('stage.manifest.json')), storyManifest = rd(tfile('story.manifest.json')), textManifest = rd(path.join(root, 'pokemonarena', 'text_manifest.json'));
const { buildCampaignGame } = await tmod('campaign_game.js');
const A = await tmod('audio.js');
const MM = await import(new URL('file:///' + path.join(root, 'pokemonarena', 'js', 'music_map.js').replace(/\\/g, '/')).href);
const { WORDS } = await tmod('words.js');
const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest });
const { C, story, region } = G, NODES = region.nodes;
const plan = A.buildSongPlan({ rom, G, manifest });
const idx = (id) => NODES.findIndex((n) => n.id === id);
const songIndex = (k) => { const m = /^song:(\d+)$/.exec(k); if (m) return +m[1]; const r = MM.resolveSong('soulgold', k); return r ? r.index : null; };
const SONGS = MM.ROM_PROFILES.soulgold.songCount;

/* ---------------------------------------------------------------- 1. the plan, read from the ROM */
c.eq(NODES.map((n) => plan.nodes[idx(n.id)] === 'song:' + A.mapMusic(rom, n.maps[0][0], n.maps[0][1])), NODES.map(() => true), 'every world node plays the u16 at +16 of its first map\'s ROM header');
c.ok(NODES.every((n, i) => { const s = songIndex(plan.nodes[i]); return Number.isInteger(s) && s > 0 && s < SONGS; }), 'every node song is an index inside the ROM song table (' + SONGS + ')', J(plan.nodes));
c.ok(new Set(plan.nodes).size >= 5, 'the towns and routes do not all share one song', J(plan.nodes));
c.eq(plan.nodes[idx('route30')], plan.nodes[idx('route31')], 'Route 30 and Route 31 share their ROM map music (both headers say so)');
c.ok(plan.stageMap.every((k, i) => k === 'song:' + A.mapMusic(rom, story.stages[i].entry.map.group, story.stages[i].entry.map.num)), 'every stage\'s deploy music is its battle map\'s ROM header music');
const S0 = typeof story.starters[0] === 'object' ? story.starters[0].species : story.starters[0];
const cls = (i) => plan.stageClasses(i, S0);
const cg = story.stages.findIndex((s) => s.id === 'cherrygrove');   // (stage 1: the friend's battle at New Bark is stage 0 since save schema 8)
c.eq(cls(cg), [50], 'the Cherrygrove stage is the rival: ROM trainer class 50');
c.eq(A.battleKey(cls(cg)), 'battle_rival', 'the rival stage plays the ROM rival theme (GetBattleBGM class 50)');
const gym = story.stages.findIndex((s) => s.id === 'violet-gym');
c.ok(cls(gym).includes(32), 'the Violet Gym has a class-32 Leader (Falkner) in the ROM trainer table', J(cls(gym)));
c.eq([A.battleKey(cls(gym)), A.victoryKey(cls(gym))], ['battle_hard', 'victory_gym'], 'the gym plays the ROM leader theme, then the gym-leader victory');
c.eq([A.battleKey([]), A.victoryKey([])], ['battle_easy', 'victory'], 'a wild battle plays the ROM wild theme (no trainer), then the victory music');
c.eq([A.battleKey([5]), A.battleKey([38, 32]), A.battleKey([68]), A.battleKey([31])], ['battle_normal', 'battle_final', 'battle_villain', 'battle_hard'], 'GetBattleBGM class rules: other / champion / rocket / elite four');
c.eq(plan.quickClasses, [32], 'the quick battle (Violet Gym, Falkner) is a Leader battle');
for (const k of ['title', 'pokecenter', 'heal', 'levelup', 'evolved', 'victory', 'victory_gym', 'defeat', 'battle_easy', 'battle_normal', 'battle_hard', 'battle_rival']) c.ok(Number.isInteger(songIndex(k)), 'music_map has a SoulGold song for ' + k, String(songIndex(k)));

/* ---------------------------------------------------------------- 2. a whole journey: the song in each scene */
function walkTo(m, id) { const n = NODES[idx(id)]; m = C.pointer(m, { kind: 'click', x: n.cx, y: n.cy }).model; for (let i = 0; i < 400 && m.scene === 'world' && m.walk; i++) m = C.tick(m).model; return m; }
function menuTo(m, id) { if (!m.wmenu) m = C.press(m, 'a').model; const rows = C.menuRows(m, m.wsel); for (let i = 0; i < 12 && rows[m.wmenu.cursor].id !== id; i++) m = C.press(m, 'down').model; return C.press(m, 'a').model; }
function begin(m) { while (m.cur !== m.run.roster.length) m = C.press(m, 'right').model; return C.press(m, 'a').model; }
const songs = [], cries = [], frames = [];
const rec = (m, prev) => { const s = A.songFor(m, plan); const k = m.scene + ' ' + (s ? s.key + (s.then ? '>' + s.then : '') : '-'); if (songs[songs.length - 1] !== k) songs.push(k); if (prev) for (const x of A.criesBetween(prev, m)) cries.push(x); return m; };
/** One frame of a battle, for the ORDER checks: the song, the stage's own scene and current animation step, the cries and hit sound this step asked for. */
const frame = (prev, m) => { const s = A.songFor(m, plan), cur = m.inner && m.inner.cur, q0 = m.inner && m.inner.queue && m.inner.queue[0]; frames.push({ scene: m.scene, inner: m.inner ? m.inner.scene : null, cur: cur ? cur.k : null, endNext: !cur && !!q0 && (q0.k === 'clear' || q0.k === 'over'), song: s ? s.key : null, cries: A.criesBetween(prev, m), hit: A.hitSoundBetween(prev.inner, m.inner), cues: A.cuesBetween(prev.inner, m.inner) }); };
function fight(m, scene = 'battle') {
  const p = makePlayer(C.stage(m).game);
  for (let i = 0; i < 300000 && m.scene === scene && !(m.inner && m.inner.scene === 'result'); i++) { const k = p.next(m.inner); if (k === null) break; const n = k === 'tick' ? C.tick(m).model : C.press(m, k).model; rec(n, m); frame(m, n); m = n; }
  return m;
}
function journey(seed, starterIdx) {
  songs.length = 0; cries.length = 0; frames.length = 0;
  let m = rec(C.init({ seed }));
  m = rec(C.press(m, 'a').model); if (m.scene === 'zone') m = rec(C.press(m, 'a').model); if (m.scene === 'fmode') m = rec(C.press(m, 'a').model);   /* [trackA:fainting] CASUAL */     // (zones) JOHTO
  while (m.cur !== starterIdx) m = C.press(m, 'right').model;
  const pre = m; m = rec(C.press(C.press(m, 'a').model, 'a').model, pre);
  m = { ...m, run: { ...m.run, cleared: 1 } };   // the friend's stage 0 (New Bark) counted as won: this journey is the rival's battle and a wild one, as before
  m = rec(walkTo(m, 'cherrygrove'));
  m = rec(C.press(m, 'a').model);
  m = fight(rec(begin(m)));
  if (m.scene === 'lost') return null;
  while (m.scene === 'story') m = rec(C.press(m, 'a').model);
  for (let i = 0; i < 40 && m.scene === 'gain'; i++) { const p = m; m = rec(C.press(m, 'a').model, p); }     // (tfix-4) the EXP bars fill, the level-up pages, NEXT
  if (m.scene === 'recruit') { const p = m; m = rec(C.press(m, 'a').model, p); }
  m = rec(walkTo(m, 'route30'));
  m = rec(menuTo(m, 'wild'));
  m = fight(rec(begin(m)));
  if (m.scene !== 'gain' && m.scene !== 'story') return null;
  return { songs: songs.slice(), cries: cries.slice(), frames: frames.slice(), end: m };
}
let JR = null, why = '';
for (let seed = 1; seed <= 30 && !JR; seed++) for (let k = 0; k < 3 && !JR; k++) { const r = journey(seed, k); if (r) { JR = r; why = 'seed ' + seed + ' starter #' + k; } }
c.ok(!!JR, 'a Node journey wins Cherrygrove and a Route 30 wild battle (' + why + ')');
if (JR) {
  console.log('songs: ' + JR.songs.join(' | '));
  const has = (s) => JR.songs.includes(s);
  c.ok(has('title title>title'), 'the title plays MUS-TITLE (' + songIndex('title') + '), asked again when it ends');
  c.ok(has('world ' + plan.nodes[idx('newbark')]), 'the world map at New Bark plays New Bark\'s ROM map music (' + songIndex(plan.nodes[idx('newbark')]) + ')');
  c.ok(JR.songs.some((s) => s === 'world ' + plan.nodes[idx('cherrygrove')]), 'arriving at Cherrygrove: its ROM map music (' + songIndex(plan.nodes[idx('cherrygrove')]) + ')', JR.songs.join(' | '));
  c.ok(has('battle battle_rival'), 'the rival battle plays the ROM rival theme (' + songIndex('battle_rival') + ')');
  c.ok(has('battle victory') || has('story victory'), 'beating the rival plays the ROM trainer victory (' + songIndex('victory') + ')');
  c.ok(has('deploy battle_easy') && !has('deploy ' + plan.fieldSong[idx('route30')]), 'the Route 30 wild battle\'s preparations already play the wild battle song (ob-music: the ROM starts it with the battle transition), not the map music', JR.songs.join(' | '));
  c.ok(has('battle battle_easy'), 'the wild battle plays the ROM wild theme (' + songIndex('battle_easy') + ')');
  c.ok(JR.songs.some((s) => s === 'world ' + plan.nodes[idx('route30')]), 'Route 30 plays its ROM map music (' + songIndex(plan.nodes[idx('route30')]) + ')');
  c.ok(JR.songs.some((s) => /^gain (levelup>|victory)/.test(s)) || JR.songs.some((s) => s.startsWith('story victory')), 'the EXP screen plays a ROM fanfare then the victory music', JR.songs.join(' | '));
  c.ok(JR.cries.some((x) => x.mode === 'normal'), 'choosing the starter (or a recruit) plays its cry', J(JR.cries.slice(0, 4)));
  c.ok(JR.cries.some((x) => x.mode === 'faint'), 'a unit that faints plays its faint cry', J(JR.cries.length));
  // THE ORDER (owner: "it places a battle win before the fight outcome is shown"): the win / loss music never plays while the battle is still being
  // shown -- it waits for the stage's end (the last attack, its HP drain, the faint and the "fainted!" line all come first). (tfix-4, F83) It starts
  // with the VICTORY banner held over the map (model.js 'clear'), before the result
  const early = JR.frames.filter((f) => (f.scene === 'battle' || f.scene === 'quick') && f.inner !== 'result' && f.cur !== 'clear' && f.cur !== 'over' && !(f.cur === null && f.endNext) && /^(victory|defeat)/.test(f.song || ''));
  c.eq(early.length, 0, 'no frame plays the victory / defeat music while the battle is still on screen', J(early.slice(0, 3)));
  const firstWin = JR.frames.find((f) => /^(victory|defeat)/.test(f.song || ''));
  c.ok(!!firstWin && (firstWin.cur === 'clear' || firstWin.endNext), 'the victory music starts with the VICTORY banner (the clear step), before the result screen', J(firstWin));
  const faintCries = JR.frames.filter((f) => f.cries.some((x) => x.mode === 'faint'));
  // (rules version 3: Cherrygrove is SURVIVE 3 TURNS, so the rival may still stand at the win; the wild battle always ends in a faint)
  c.ok(faintCries.length >= 1 && faintCries.every((f) => f.cur === 'faint'), 'every faint cry sounds on the first frame of the faint ANIMATION (' + faintCries.length + ' faints), not when the command is entered', J(faintCries.slice(0, 3)));
  const hits = JR.frames.filter((f) => f.hit);
  c.ok(hits.length >= 3 && hits.every((f) => f.cur === 'drain'), 'a landed hit plays the battle script\'s effectiveness SE at the start of its HP drain (' + hits.length + ' hits)', J(hits.slice(0, 3)));
  c.ok(hits.every((f) => ['se_hit_normal', 'se_hit_super', 'se_hit_weak'].includes(f.hit)), 'the hit sounds are the Arena\'s ROM SE keys', J([...new Set(hits.map((f) => f.hit))]));
}
// the QUICK battle: the gym-victory music waits for the result banner too (it used to start on the final A press, ~7.6 s early)
{
  let q = C.press(C.press(C.press(C.init({ seed: 4 }), 'down').model, 'a').model, 'a').model;
  frames.length = 0;
  for (let i = 0; i < 4000 && q.scene === 'quick' && !(q.inner && q.inner.sim); i++) q = C.press(q, 'a').model;
  if (q.scene === 'quick') q = fight(q, 'quick');
  const res = q.inner && q.inner.scene === 'result' ? q.inner.result : null;
  c.ok(!!res, 'the quick battle (seed 4) is played to its result', q.scene + ' ' + (q.inner && q.inner.scene));
  const early = frames.filter((f) => f.inner !== 'result' && f.cur !== 'clear' && f.cur !== 'over' && !f.endNext && /^(victory|defeat)/.test(f.song || ''));
  c.eq(early.length, 0, 'quick battle: no victory / defeat music before the VICTORY banner is on screen', J(early.slice(0, 3)));
  if (res) c.eq(A.songFor(q, plan), res.winner === 0 ? { key: 'victory_gym', then: null } : { key: 'defeat', then: 'result_lose' }, 'quick battle: the result screen plays the ' + (res.winner === 0 ? 'gym-leader victory' : 'defeat fanfare then the result music'));
}
// center, lost, quick
{
  let m = C.init({ seed: 2 }); m = C.press(m, 'a').model; if (m.scene === 'zone') m = C.press(m, 'a').model; if (m.scene === 'fmode') m = C.press(m, 'a').model;   /* [trackA:fainting] CASUAL */ m = C.press(C.press(m, 'a').model, 'a').model; m = walkTo(m, 'cherrygrove'); m = C.press(m, 'b').model; m = menuTo(m, 'center');
  c.eq(A.songFor(m, plan), { key: 'heal', then: 'pokecenter' }, 'the Pokemon Center: the ROM heal fanfare, then MUS-POKE-CENTER');
  const q = C.press(C.press(C.press(C.init({ seed: 4 }), 'down').model, 'a').model, 'a').model;
  c.eq([q.scene, A.songFor(q, plan)], ['quick', { key: 'battle_hard', then: null }], 'the quick battle (Falkner) plays the ROM leader theme');
  c.eq(A.songFor({ ...q, scene: 'lost' }, plan), { key: 'defeat', then: 'result_lose' }, 'a lost stage plays the defeat fanfare, then the result music (the Arena\'s RESULT_PLAN.lose) -- it used to go silent');
  // BAG, TRAINER (from the world map) and the stage's items keep the music going (they used to stop it, and it restarted from the top on return)
  const w = { ...m, scene: 'world', wmenu: null };
  c.eq(A.songFor({ ...w, scene: 'bag' }, plan), A.songFor(w, plan), 'the BAG keeps the world map\'s song');
  c.eq(A.songFor({ ...w, scene: 'profile', prof: { from: 'world' } }, plan), A.songFor(w, plan), 'the TRAINER screen from the world map keeps its song');
  c.eq(A.songFor({ ...w, scene: 'profile', prof: { from: 'title' }, run: null }, plan), { key: 'title', then: 'title' }, 'the TRAINER screen from the title keeps the title song');
  c.eq(A.songFor({ ...w, scene: 'loot', battle: { kind: 'wild', stage: -1 } }, plan), { key: 'item', then: 'victory' }, 'the stage\'s items screen plays the ROM item fanfare, then the victory music (F88)');
  for (const sc of ['title', 'fmode', 'starter', 'world', 'party', 'member', 'bag', 'profile', 'center', 'deploy', 'story', 'gain', 'loot', 'recruit', 'lost']) c.ok(!!A.songFor({ ...w, scene: sc, prof: { from: 'world' }, gain: { rows: [] }, pending: null, battle: { kind: 'wild', stage: -1 } }, plan), 'scene ' + sc + ' has a song');
}
// CONTINUE after a reload: the saved roster appears, but nobody JOINED -- no cry (there used to be one)
{
  const won = JR && JR.end;
  if (won) {
    const t = C.init({ seed: 9, saved: { run: JSON.parse(JSON.stringify(won.run)), battle: null, at: 0 } });
    const after = C.press(t, 'a').model;
    c.eq([after.scene, A.criesBetween(t, after)], ['world', []], 'CONTINUE plays no cry');
    let s0 = C.press(C.init({ seed: 9 }), 'a').model; if (s0.scene === 'zone') s0 = C.press(s0, 'a').model; if (s0.scene === 'fmode') s0 = C.press(s0, 'a').model;   /* [trackA:fainting] CASUAL */  /* NEW GAME -> CHOOSE A STARTING ZONE -> JOHTO */ const s1 = C.press(C.press(s0, 'a').model, 'a').model;
    c.eq(A.criesBetween(C.press(s0, 'a').model, s1).map((x) => x.mode), ['normal'], 'choosing the starter still plays its cry (' + s0.scene + ')');
  }
}
// the director behind the music (the Arena's music_director.js, real) on a stand-in engine: what the player HEARS when a song ends
{
  const { createDirector } = await import(new URL('file:///' + path.join(root, 'pokemonarena', 'js', 'music_director.js').replace(/\\/g, '/')).href);
  let ended = null; const played = [], sfx = [], crs = [];
  const mixer = { canPlay: () => true, ctx: () => ({}), destination: () => ({}), on: () => () => {}, soundtrack: () => 'soulgold', duck() {} };
  const director = createDirector({ mixer, songFor: MM.songFor, resolve: (st, k) => { const r = MM.resolveSong(st, k); return r ? { key: r.key, song: r } : null; }, soundtrack: () => 'soulgold',
    loadMusic: async () => ({ createMusic: async (o) => { ended = o.onEnded; return { play: (i) => played.push(i), stop() {}, pause() {}, resume() {}, dispose() {} }; } }), romFor: async () => new Uint8Array(1) });
  const soundMod = { createSoundSystem: () => ({ director, sfx: (k) => { sfx.push(k); return true; }, playCry: (sp, md) => crs.push([sp, md]), setRom() {}, state: () => ({}), openPanel() {} }) };
  const au = A.createTacticsAudio({ soundMod, mapMod: MM, input: null, storage: null });
  au.setRom({ bytes: rom, pack: G.kit.pack, plan });
  const settle = () => new Promise((r) => setTimeout(r, 20));
  const I = (k) => songIndex(k);
  const title = C.init({ seed: 1 });
  au.update(title); await settle();
  ended(I('title')); await settle(); au.update(title); await settle();
  ended(I('title')); await settle(); au.update(title); await settle();
  c.eq([played.filter((x) => x === I('title')).length, (director.state().cur || {}).index], [3, I('title')], 'the title song is asked again EVERY time it ends (it went silent after its second play)', J(played));
  played.length = 0;
  const lost = { ...title, scene: 'lost' };
  au.update(lost); await settle(); ended(I('defeat')); await settle(); au.update(lost); await settle();
  c.eq(played, [I('defeat'), I('result_lose')], 'a lost stage: the defeat fanfare, then the result music (it went silent)', J(played));
  played.length = 0;
  const b = { ...title, scene: 'story', run: { starter: S0 }, battle: { kind: 'wild', stage: -1 } };
  au.update(b); await settle();
  au.update({ ...b, scene: 'gain', gain: { rows: [{ up: true }] } }); await settle();
  au.update({ ...b, scene: 'loot' }); await settle();                                   // A on the EXP screen while the level-up fanfare plays
  c.eq((director.state().cur || {}).index, I('levelup'), 'the next screen does NOT cut the level-up fanfare (it used to restart the victory music after 10 ticks)', J(played));
  ended(I('levelup')); await settle(); au.update({ ...b, scene: 'loot' }); await settle();
  c.eq(played, [I('victory'), I('levelup'), I('item')], 'the spoils\' item fanfare waits for the level-up fanfare to end, then plays', J(played));
  ended(I('item')); await settle(); au.update({ ...b, scene: 'loot' }); await settle();
  c.eq(played, [I('victory'), I('levelup'), I('item'), I('victory')], 'the victory music follows the fanfares when they end', J(played));
  played.length = 0; au.update({ ...b, scene: 'world', run: { starter: S0, at: 'newbark', roster: [] } }); await settle();
  c.eq(director.state().want && director.state().want.key, plan.nodes[idx('newbark')], 'leaving for the map still changes the song at once');
  // a stage with NO recruit: the EXP screen goes straight to the world map (Cherrygrove, the first stage, every new game) -- the level-up fanfare used to be
  // cut ~1 s in there (the verifier's page log: play 947, then play 812 with no 'ended 947' between)
  const wNode = { ...b, scene: 'world', run: { starter: S0, at: 'newbark', roster: [] } };
  played.length = 0; au.update(b); await settle(); au.update({ ...b, scene: 'gain', gain: { rows: [{ up: true }] } }); await settle();
  au.update(wNode); await settle();
  c.eq([(director.state().cur || {}).index, played.includes(I(plan.nodes[idx('newbark')]))], [I('levelup'), false], 'EXP screen -> world map does NOT cut the level-up fanfare', J(played));
  for (let k = 0; k < 3; k++) { au.update(wNode); await settle(); }
  c.eq(played.filter((x) => x === I('levelup')).length, 1, 'the fanfare is not restarted while the world map waits for it', J(played));
  ended(I('levelup')); await settle(); au.update(wNode); await settle();
  // (the stand-in director here answers music_map keys only, not 'song:N' -- the page's wrapped map does -- so the hand-over is read off what it WANTS)
  c.eq([director.state().want, played], [{ key: plan.nodes[idx('newbark')] }, [I('victory'), I('levelup')]], 'the world map\'s song is asked for when the fanfare ENDS (and the victory music is skipped)', J(played));
  // the evolved fanfare the same way ([tr3-f:F89] it plays on the PROMOTION screen when the evolution completes -- the EXP screen never evolves)
  played.length = 0; au.update(b); await settle(); au.update({ ...b, scene: 'promote', promo: { q: [{ ri: 0, opts: [] }], from: 'gain', phase: 'done', cur: 0, t: 0, pick: null } }); await settle(); au.update(wNode); await settle();
  c.eq((director.state().cur || {}).index, I('evolved'), 'PROMOTION screen -> world map does NOT cut the evolved fanfare', J(played));
  ended(I('evolved')); await settle(); au.update(wNode); await settle();
  c.eq([director.state().want, played], [{ key: plan.nodes[idx('newbark')] }, [I('victory'), I('evolved')]], 'and the map song follows it', J(played));
  // the Pokemon Center: leaving before the heal fanfare is over lets it finish, then the map song
  played.length = 0; const cen = { ...wNode, scene: 'center' };
  au.update(cen); await settle(); au.update(wNode); await settle();
  c.eq((director.state().cur || {}).index, I('heal'), 'leaving the Pokemon Center does NOT cut the heal fanfare', J(played));
  ended(I('heal')); await settle(); au.update(wNode); await settle();
  c.eq([director.state().want, played], [{ key: plan.nodes[idx('newbark')] }, [I('heal')]], 'the heal fanfare, then the map song (the Center music is skipped)', J(played));
  // a deferred song that follows itself (the title, asked again each time it ends) keeps doing so after the fanfare
  played.length = 0; au.update(cen); await settle(); au.update(title); await settle(); ended(I('heal')); await settle(); au.update(title); await settle();
  ended(I('title')); await settle(); au.update(title); await settle();
  c.eq(played, [I('heal'), I('title'), I('title')], 'a song behind a fanfare keeps its own follow-up', J(played));
  // the title (not a fanfare the ROM waits on) IS cut by the next screen
  played.length = 0; au.update(wNode); await settle();
  c.eq((director.state().want || {}).key, plan.nodes[idx('newbark')], 'leaving the title changes the song at once (only the ROM\'s waited-on fanfares are kept)');
  // VERSUS: the lobby keeps the title song, a match plays the trainer battle song, the result plays the song for THIS player
  c.eq(A.versusSongFor({ scene: 'squad', role: 'host' }, {}), { key: 'title', then: 'title' }, 'VERSUS lobby: the title song carries on');
  c.eq(A.versusSongFor({ scene: 'battle', role: 'host' }, { inner: {} }), { key: 'battle_normal', then: null }, 'VERSUS match: the trainer battle song');
  c.eq([A.versusSongFor({ scene: 'battle', role: 'host' }, { inner: { result: { winner: 0 } } }), A.versusSongFor({ scene: 'battle', role: 'guest' }, { inner: { result: { winner: 0 } } })],
    [{ key: 'victory', then: null }, { key: 'defeat', then: 'result_lose' }], 'VERSUS result: victory for the winner, defeat for the loser');
  c.eq(A.versusSongFor({ scene: 'battle', role: 'guest', ended: { winner: 1, loser: 0 } }, { inner: {} }), { key: 'victory', then: null }, 'VERSUS forfeit: the side left standing hears the victory');
}

/* ---------------------------------------------------------------- 3. menus, the SOUND rows, the settings key */
c.eq([A.menuSound('down', true, true), A.menuSound('down', true, false), A.menuSound('a', true, false), A.menuSound('b', true, true), A.menuSound('a', false, true)], [null, null, 'se_select', 'se_back', null], 'menu sounds: a D-pad move is silent (1.1.6), select on A, back on B, nothing when nothing changed');
c.eq(WORDS.sound, 'SOUND', 'the SOUND row is a ledger word');
{ const t = C.view(C.init({ seed: 1 })); const rows = t.title.menu.rows.map((r) => r.id); c.eq(rows[rows.length - 1], 'options', 'the title ends with OPTIONS (F98: the title keeps 7 rows at most)');
  let o = C.init({ seed: 1 }); while (C.titleRows(o)[o.cur].id !== 'options') o = C.press(o, 'down').model; o = C.press(o, 'a').model;
  c.eq(o.scene, 'options', 'OPTIONS opens its own menu');
  c.ok(C.optionRows(o).some((r) => r.id === 'sound'), 'OPTIONS has the SOUND row (the title\'s SOUND moved there)');
  while (C.optionRows(o)[o.opt].id !== 'sound') o = C.press(o, 'down').model;
  c.ok(C.press(o, 'a').effects.some((e) => e.type === 'sound'), 'OPTIONS > SOUND opens the sound panel'); }
{ let m = C.init({ seed: 1 }); m = C.press(m, 'a').model; if (m.scene === 'zone') m = C.press(m, 'a').model; if (m.scene === 'fmode') m = C.press(m, 'a').model;   /* [trackA:fainting] CASUAL */ m = C.press(C.press(m, 'a').model, 'a').model; m = C.press(m, 'a').model; c.ok(C.menuRows(m, m.wsel).some((r) => r.id === 'sound'), 'the world map menu has a SOUND row');
  const r = C.menuRows(m, m.wsel); while (r[m.wmenu.cursor].id !== 'sound') m = C.press(m, 'down').model; const out = C.press(m, 'a'); c.ok(out.effects.some((e) => e.type === 'sound'), 'SOUND asks the page to open the sound panel'); }
{ const mem = new Map(); const ls = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const st = A.tacticsStorage(ls); st.setItem('arena.audio', '{"v":1}'); c.eq([...mem.keys()], ['tactics.audio'], 'the sound settings are stored under tactics.audio (the Arena keeps arena.audio)'); c.eq(st.getItem('arena.audio'), '{"v":1}', 'and read back from there'); }

/* ---------------------------------------------------------------- 4. the page (muted headless Chrome) */
if (process.env.TACTICS_NO_BROWSER !== '1') {
  const { withBrowser } = await import('./headless_cdp.mjs');
  const H = 'window.__tacticsHub';
  const srv = await startServer();
  try {
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (p) => {
      await p.setViewport(390, 844, { mobile: true, dpr: 2 });
      await p.navigate(BASE + '/pokemonTactics/?seed=7');
      await p.waitFor(`${H} && ${H}.state === 'ready'`, { timeoutMs: 90000 });
      await p.waitFor(`${H}.audio && ${H}.audio()`, { timeoutMs: 30000 }).catch(() => null);
      c.ok(await p.eval(`!!(${H}.audio && ${H}.audio())`), 'the page mounted the Arena sound system', await p.eval(`${H}.soundError || ''`));
      const r = await p.eval(`(() => { const b = document.getElementById('hub').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + 4 }; })()`);
      await p.tap(r.x, r.y); await sleep(400);
      const ctxState = async () => p.eval(`${H}.sound.mixer.getAudioState().ctx`);
      const cs = await ctxState();
      c.ok(/running/.test(String(cs)), 'after the first tap the audio context is running', String(cs).slice(0, 200));
      const want = async () => p.eval(`${H}.audio().want`);
      const dir = async () => p.eval(`(() => { const d = ${H}.sound.director.state(); return d.cur ? d.cur.index : null; })()`);
      await p.waitFor(`${H}.sound.director.state().cur`, { timeoutMs: 30000 }).catch(() => null);
      c.eq(await want(), 'title>title', 'the title asks for MUS-TITLE');
      c.eq(await dir(), songIndex('title'), 'the engine plays ROM song ' + songIndex('title') + ' on the title');
      // NEW GAME -> Johto's story: the chapter card, then the bedroom, with the bedroom map's ROM music (the starter, and its cry, come in Elm's lab:
      // tools/pokemonTactics_story_johto_test.mjs plays to it in the page)
      const goRow = async (id) => { for (let i = 0; i < 8; i++) { const v = await p.eval(`${H}.cview().title.menu`); if (v.rows[v.cursor].id === id) break; await p.eval(`${H}.press('down')`); } };
      await goRow('new'); for (let i = 0; i < 30 && (await p.eval(`${H}.campaign().scene`)) !== 'ow'; i++) { await p.eval(`${H}.press('a')`); await sleep(250); } await sleep(300);   // NEW GAME, JOHTO, CLASSIC / CASUAL, the chapter card (its text types out first)
      c.eq(await p.eval(`${H}.campaign().scene`), 'ow', 'NEW GAME -> Johto\'s story: the overworld (the bedroom)');
      const owKey = await p.eval(`${H}.audio().want`);
      const owSong = songIndex(String(owKey).split('>')[0]);
      await p.waitFor(`(${H}.sound.director.state().cur || {}).index === ${owSong}`, { timeoutMs: 20000 }).catch(() => null);
      c.ok(owSong !== null && owSong !== songIndex('title') && (await dir()) === owSong, 'the bedroom plays its ROM map music in the page', owKey);
      c.ok((await p.eval(`${H}.audio().sfx`)) >= 1, 'menu presses played ROM menu sounds');
      // the world map: a Johto run of one stage won (schema 4, before the story) CONTINUEs there, settled
      const run1 = { v: 4, kind: 'tactics.campaign', run: { starter: 155, roster: [(await tmod('progress.js')).newMember(G.regions.johto.pack, 155, 9)], cleared: 1, at: 'newbark', bag: {}, region: 'johto' }, battle: null, at: 1 };
      await p.eval(`localStorage.setItem('tactics.campaign.v1', ${J(JSON.stringify(run1))})`);
      await p.navigate(BASE + '/pokemonTactics/?seed=7');
      await p.waitFor(`${H} && ${H}.state === 'ready' && ${H}.audio && ${H}.audio()`, { timeoutMs: 90000 });
      await p.tap(r.x, r.y); await sleep(300);
      // (merge: story schema 8) the v4 save's one stage is two today (the friend's battle is stage 0): Route 30's chapter is walked, so CONTINUE opens
      // the overworld (its card first); the world map is START -> WORLD MAP
      await goRow('continue');
      for (let i = 0; i < 40 && (await p.eval(`${H}.campaign().scene`)) !== 'world'; i++) {
        const sc = await p.eval(`${H}.campaign().scene`);
        if (sc === 'ow' && !(await p.eval(`!!${H}.campaign().owMenu`))) { const f = await p.eval(`(() => { const o = ${H}.campaign().ow; return o.fade.level === o.fade.target && !o.msg; })()`); if (f) await p.eval(`${H}.press('start')`); }
        else if (sc === 'ow') { const ok = await p.eval(`(() => { const v = ${H}.cview().owMenu; return v.rows[v.cursor].id === 'world'; })()`); await p.eval(H + ".press('" + (ok ? 'a' : 'down') + "')"); }
        else await p.eval(`${H}.press('a')`);
        await sleep(120);
      }
      await sleep(300);
      c.eq(await p.eval(`${H}.campaign().scene`), 'world', 'CONTINUE (Johto, one stage won in the v4 order) -> START -> WORLD MAP -> the world map');
      const nodeSong = songIndex(plan.nodes[await p.eval(`${H}.campaign().wsel`)]);
      await p.waitFor(`(${H}.sound.director.state().cur || {}).index === ${nodeSong}`, { timeoutMs: 20000 }).catch(() => null);
      c.eq(await dir(), nodeSong, 'the world map plays the node\'s ROM map music in the page');
      // the SOUND row opens the panel; change the music volume; reload; it persists under tactics.audio
      if (!(await p.eval(`!!${H}.campaign().wmenu`))) await p.eval(`${H}.press('a')`);   // (merge) START -> WORLD MAP opens the node menu itself
      for (let i = 0; i < 20; i++) { const ok = await p.eval(`(() => { const c = ${H}.campaign(), v = ${H}.cview().menu; const r = c.wmenu && v && v.rows[c.wmenu.cursor - (v.top | 0)]; return !!r && r.id === 'sound'; })()`); if (ok) break; await p.eval(`${H}.press('down')`); }
      await p.eval(`${H}.press('a')`); await sleep(400);
      c.ok(await p.eval(`${H}.sound.state().panelOpen === true`), 'the world map\'s SOUND row opens the Arena\'s sound panel');
      await p.eval(`${H}.sound.mixer.setVolume('music', 0.3)`);
      await sleep(200);
      const stored = await p.eval(`localStorage.getItem('tactics.audio')`);
      c.ok(stored && /"music":0\.3/.test(stored), 'the music volume is stored under tactics.audio', String(stored));
      await p.eval(`${H}.sound.closePanel()`);
      await p.navigate(BASE + '/pokemonTactics/?seed=7');
      await p.waitFor(`${H} && ${H}.state === 'ready' && ${H}.audio && ${H}.audio()`, { timeoutMs: 90000 });
      const after = await p.eval(`JSON.stringify(${H}.sound.mixer.getAudioState().settings)`);
      c.ok(/"music":0\.3/.test(after), 'after a reload the music volume is still 0.3', after.slice(0, 200));
      c.eq(await p.eval(`localStorage.getItem('arena.audio')`), null, 'the Arena\'s own arena.audio is untouched');
      // THE ORDER IN THE PAGE (the owner's phone): a quick battle played by the scripted player with the clock paused, one tick at a time. Each sound
      // the page asks for is logged by audio.js with the animation step on screen at that moment.
      await p.navigate(BASE + '/pokemonTactics/?seed=4');
      await p.waitFor(`${H} && ${H}.state === 'ready' && ${H}.audio && ${H}.audio()`, { timeoutMs: 90000 });
      await p.tap(r.x, r.y); await sleep(300);
      await p.eval(`${H}.pause(true)`);
      await goRow('quick');
      for (let i = 0; i < 12 && !(await p.eval(`${H}.campaign().scene === 'quick' && !!${H}.model().sim`)); i++) await p.eval(`${H}.press('a')`);
      c.ok(await p.eval(`${H}.campaign().scene === 'quick' && !!${H}.model().sim`), 'browser: the quick battle is on the map');
      const OBS = `(() => { const h = ${H}, a = h.audio(), m = h.model(); return { n: a.log.length, cur: m.cur ? m.cur.k : null, scene: m.scene }; })()`;
      const grab = async (from, why) => p.eval(`(() => { const h = ${H}, m = h.model(); return h.audio().log.slice(${from}).map((e) => ({ ...e, cur: m.cur ? m.cur.k : null, scene: m.scene, why: ${J(why)} })); })()`);
      const got = [], busyPress = [];
      const player = makePlayer(G.quick);
      let probedBusy = 0;
      for (let i = 0; i < 20000; i++) {
        const m = await p.eval(`${H}.model()`);
        if (m.scene === 'result') break;
        const k = player.next(m);
        if (k === null) break;
        if (k === 'tick') {
          // tick one at a time in the page until the game wants input again, logging every new sound with the step on screen at that tick
          const part = await p.eval(`(() => { const h = ${H}, out = []; for (let t = 0; t < 900; t++) { const n0 = h.audio().log.length; h.tick(1); const m = h.model(), L = h.audio().log;
            for (let j = n0; j < L.length; j++) out.push({ ...L[j], cur: m.cur ? m.cur.k : (m.queue && m.queue[0] ? 'next:' + m.queue[0].k : null), scene: m.scene, why: 'tick' }); if (m.scene === 'result' || !h.busy()) break; } return out; })()`);
          got.push(...part); continue;
        }
        const o = await p.eval(OBS);
        await p.eval(`${H}.press(${J(k)})`);
        got.push(...(await grab(o.n, 'press')));
        // twice in the match: A pressed while the attack plays out (a message on screen) -- no menu sound
        if (probedBusy < 2 && (await p.eval(`${H}.busy()`))) {
          for (let t = 0; t < 40 && !(await p.eval(`(${H}.model().cur || {}).k === 'msg'`)) && (await p.eval(`${H}.busy()`)); t++) { const o1 = await p.eval(OBS); await p.eval(`${H}.tick(1)`); got.push(...(await grab(o1.n, 'tick'))); }
          if (await p.eval(`(${H}.model().cur || {}).k === 'msg'`)) { probedBusy++; const o2 = await p.eval(OBS); await p.eval(`${H}.press('a')`); busyPress.push(...(await grab(o2.n, 'busy-press'))); }
        }
      }
      const endM = await p.eval(`${H}.model()`);
      c.eq(endM.scene, 'result', 'browser: the quick battle reached its result screen');
      const cries = got.filter((e) => e.op === 'cry' && e.mode === 'faint'), hitsB = got.filter((e) => e.op === 'sfx' && /^se_hit_/.test(e.key));
      c.ok(cries.length >= 1 && cries.every((e) => e.cur === 'faint'), 'browser: every faint cry sounded on the faint animation (' + cries.length + ')', J(cries.slice(0, 4)));
      c.ok(hitsB.length >= 2 && hitsB.every((e) => e.cur === 'drain'), 'browser: every hit SE sounded at the start of an HP drain (' + hitsB.length + ')', J(hitsB.slice(0, 4)));
      const res = got.filter((e) => e.op === 'want' && /^(victory|defeat)/.test(e.key || ''));
      c.ok(res.length === 1 && (res[0].cur === 'clear' || res[0].cur === 'next:clear'), 'browser: the victory / defeat music is asked for once, on the VICTORY banner (not on the final press)', J(res));
      c.eq(busyPress.filter((e) => e.op === 'sfx' && e.key === 'se_select'), [], 'browser: A pressed while the attack plays out (' + probedBusy + ' times) plays no menu select sound', J(busyPress));
      c.ok(probedBusy >= 1, 'browser: the busy-press probe ran', probedBusy);
      if (endM.result && endM.result.winner === 0) {
        await p.waitFor(`(${H}.sound.director.state().cur || {}).index === ${songIndex('victory_gym')}`, { timeoutMs: 20000 }).catch(() => null);
        c.eq(await dir(), songIndex('victory_gym'), 'browser: the engine plays the gym-leader victory (' + songIndex('victory_gym') + ') on the result screen');
      }
      console.log('browser sound log (quick battle): ' + got.filter((e) => e.op !== 'sfx' || /hit|faint/.test(e.key)).map((e) => e.op + ':' + (e.key || e.mode || '') + '@' + (e.cur || e.scene)).join(' '));
      c.eq(p.errors, [], 'no uncaught errors in the page');
    });
  } finally { stopServer(srv); await reapLeaks(); }
}
c.finish();
