// tools/pokemonTactics_battle_music_test.mjs -- THE BATTLE SONG STARTS WITH THE BATTLE (ob-music). Owner, on a phone, Kanto: "no battle music right when
// first rival battle starts". The ROM starts the battle song WITH the battle transition (pokefirered / pokeemerald BattleSetup_Start* ->
// PlayMapChosenOrBattleBGM -> GetBattleBGM); Tactics' battle starts with PREPARATIONS (deploy, its MAP, its ITEMS), and that screen used to play the
// battle MAP's header music (Oak's lab after the rival's encounter music), the battle song only after BEGIN. Checked here:
//   1. Kanto (Ultra Violet) story, played as a player through the game's own entry points: the rival stops you in Oak's lab -> the very first frame
//      that is not the overworld asks for the battle song, it is the same key the battle then asks for (no restart, no gap), and it is never the
//      lab's map music; on both soundtracks it resolves to a real song (Ultra Violet: FRLG has no rival theme, its trainer theme -- the ROM's rule).
//   2. Every story stage of every zone (Johto and Kanto), every starter, and a wild battle: deploy / prepmap / PREPARATIONS' ITEMS ask for the battle
//      song, equal to the song the battle's first frame asks for.
//   3. A world-map stage start (Johto, Cherrygrove from the map menu): the deploy frame and the first battle frame ask for the same song.
//   4. Kept: fanfares are still kept to their end by the page (audio.js want(), untouched); the victory music still starts with the result (not here).
// Node only.   node tools/pokemonTactics_battle_music_test.mjs
import fs from 'node:fs';
import { makeCounter, readRom, tmod, tfile, mod, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, buildJohtoGame, makeDriver, playOpening } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('pokemonTactics battle music');
const A = await tmod('audio.js');
const MM = await mod('music_map.js');
const rom = readRom();
const manifest = JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8'));
/** what the page's wrapped music map plays for key on soundtrack st: a song index, or null (silent) -- the same rules as audio.js wrapMap.resolveSong */
function plays(st, key) {
  const u = /^uvsong:(\d+)\|(.*)$/.exec(key); if (u) return st === 'ultraviolet' ? +u[1] : plays(st, u[2]);
  const g = /^sg(se|song|fan):(\d+)(?:\|(.*))?$/.exec(key); if (g) return st === 'soulgold' ? +g[2] : plays(st, g[3] || 'town');
  const m = /^song:(\d+)$/.exec(key); if (m) return st === 'soulgold' ? +m[1] : plays(st, 'town');
  const r = MM.resolveSong(st, key); return r ? r.index : null;
}

/* ------------------------------------------------------------------------------------------------ 1. Kanto: Oak's lab, the rival stops you */
const GK = await buildStoryGame();
if (!GK) console.log('SKIP part 1: no Ultra Violet ROM');
else {
  const plan = A.buildSongPlan({ rom, G: GK, manifest });
  const d = makeDriver(GK, 7);
  const seq = [];
  const p0 = GK.press, t0 = GK.tick;
  const rec = (m) => { const s = A.songFor(m, plan); seq.push({ scene: m.scene, intro: !!(m.inner && m.inner.intro), key: s ? s.key : null, then: s ? s.then : null, map: m.ow ? m.ow.map.group + '.' + m.ow.map.num : null }); };
  GK.press = (m, a) => { const r = p0(m, a); rec(r.model); return r; };
  GK.tick = (m, h) => { const r = t0(m, h); rec(r.model); return r; };
  const r = playOpening(d, { ball: 5 });
  GK.press = p0; GK.tick = t0;
  c.ok(r.ok, 'Kanto: the opening is played to the rival beaten', J(r.log));
  const k = seq.findIndex((x) => x.scene === 'deploy');
  c.ok(k > 0 && seq[k - 1].scene === 'ow', 'the rival\'s battle is handed straight from the overworld to PREPARATIONS', J(seq.slice(Math.max(0, k - 2), k + 2)));
  const labMusic = seq[k - 1] && seq[k - 1].map ? (() => { const [g, n] = seq[k - 1].map.split('.').map(Number); return GK.regions['kanto-uv'].world.map(g, n).music; })() : 0;
  const z = plan.zones['kanto-uv'], st = d.c.run ? d.c.run.starter : 1, want = A.battleKey(z.stageClasses(0, st));
  c.eq(want, 'battle_rival', 'the lab rival is the rival rule (UV class -> SoulGold rival)');
  c.eq(seq[k].key, want, 'the FIRST frame of the battle start (PREPARATIONS) already asks for the battle song -- it used to ask for the lab\'s map music');
  c.ok(!/^uvsong:/.test(seq[k].key) && plays('ultraviolet', seq[k].key) !== labMusic, 'PREPARATIONS is not the lab\'s map music (Ultra Violet song ' + labMusic + ')', J(seq[k]));
  const firstBattle = seq.find((x, i) => i > k && x.scene === 'battle');
  c.ok(!!firstBattle && firstBattle.intro, 'BEGIN: the battle opens on its intro');
  c.eq(firstBattle && firstBattle.key, seq[k].key, 'the battle\'s first frame asks for the SAME song: BEGIN continues it (no restart, no gap)');
  const preps = seq.slice(k, seq.indexOf(firstBattle));
  c.ok(preps.length > 0 && preps.every((x) => x.key === want), 'every PREPARATIONS frame asks for the battle song', J([...new Set(preps.map((x) => x.key))]));
  const introKeys = [...new Set(seq.filter((x) => x.scene === 'battle' && x.intro).map((x) => x.key))];
  c.eq(introKeys, [want], 'the stage\'s opening lines go on with the battle song (no switch back to an encounter song)');
  for (const sd of ['soulgold', 'ultraviolet']) c.ok(Number.isInteger(plays(sd, want)), sd + ' soundtrack: the battle start plays a real song (' + plays(sd, want) + '), never silence');
  c.eq(plays('ultraviolet', want), plays('ultraviolet', 'battle_normal'), 'Ultra Violet soundtrack: the rival plays FRLG\'s trainer theme (FRLG has no rival theme: GetBattleBGM\'s default branch)');
  // the victory music only after the outcome is shown (kept): no victory key before the battle's end steps
  const vIdx = seq.findIndex((x) => /^victory/.test(x.key || ''));
  c.ok(vIdx > seq.indexOf(firstBattle), 'the victory music still comes only at the end');
}

/* ------------------------------------------------------------------------------------------------ 2. every story stage, every zone, every starter */
const GJ = await buildJohtoGame({ withUv: !!GK });
{
  const plan = A.buildSongPlan({ rom, G: GJ, manifest });
  let n = 0;
  const bad = [];
  for (const zid of Object.keys(GJ.regions)) {
    const R = GJ.regions[zid];
    if (!R.story || !R.story.stages) continue;
    const zp = plan.zones[zid] || plan;
    for (let i = 0; i < R.story.stages.length; i++) for (const s of R.story.starters.map((x) => x.species)) {
      const run = { starter: s, region: zid, at: R.region.nodes[0].id, roster: [], cleared: i };
      const pending = { kind: 'story', stage: i, node: 0 };
      const want = A.battleKey(zp.stageClasses(i, s));
      const dep = A.songFor({ scene: 'deploy', run, pending }, plan);
      const pm = A.songFor({ scene: 'prepmap', run, pending }, plan);
      const bag = A.songFor({ scene: 'bag', run, pending, bagUi: { from: 'deploy' } }, plan);
      const foes = zp.stageClasses(i, s).length ? [1, 2].map((id) => ({ id, side: 1, alive: true })) : [];
      const bat = A.songFor({ scene: 'battle', run, battle: { kind: 'story', stage: i }, inner: { intro: true, sim: { units: foes }, shownPhase: 0, queue: [] } }, plan);
      n++;
      if (!(dep && dep.key === want && pm && pm.key === want && bag && bag.key === want && bat && bat.key === want)) bad.push([zid, i, s, dep && dep.key, pm && pm.key, bag && bag.key, bat && bat.key, want]);
    }
  }
  c.ok(n > 20, 'stages checked: ' + n);
  c.eq(bad.slice(0, 6), [], 'every story stage (Johto and Kanto, every starter): deploy, its MAP and its ITEMS ask for the battle song, the same the battle\'s first frame asks for');
  const run = { starter: 155, region: 'johto', at: 'route30', roster: [], cleared: 1 };
  c.eq(A.songFor({ scene: 'deploy', run, pending: { kind: 'wild', node: 'route30' } }, plan), { key: 'battle_easy', then: null }, 'a wild battle\'s PREPARATIONS: the wild battle song');
  c.eq(A.songFor({ scene: 'bag', run, bagUi: { from: 'world' } }, plan).key, A.songFor({ scene: 'world', run }, plan).key, 'the BAG from the world map keeps the world map\'s song');
}

/* ------------------------------------------------------------------------------------------------ 3. a world-map stage start (Johto, Cherrygrove) */
{
  const { buildCampaignGame } = await tmod('campaign_game.js');
  const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const GW = buildCampaignGame({ rom, manifest, storyManifest: rd(tfile('story.manifest.json')), textManifest: rd(tfile('..', 'pokemonarena', 'text_manifest.json')) });   // the world map without the walked story (pokemonTactics_audio_test.mjs's game)
  const { C } = GW;
  const plan = A.buildSongPlan({ rom, G: GW, manifest });
  const NODES = GW.region.nodes, idx = (id) => NODES.findIndex((x) => x.id === id);
  let m = C.init({ seed: 3 });
  m = C.press(m, 'a').model; if (m.scene === 'zone') m = C.press(m, 'a').model; if (m.scene === 'fmode') m = C.press(m, 'a').model;
  m = C.press(C.press(m, 'a').model, 'a').model;
  const nd = NODES[idx('newbark')];   // (merge v1.1.0) the first stage is New Bark's friend battle now (schema 8: stage 0); Cherrygrove is stage 1
  m = C.pointer(m, { kind: 'click', x: nd.cx, y: nd.cy }).model; for (let i = 0; i < 400 && m.scene === 'world' && m.walk; i++) m = C.tick(m).model;
  const songs = [];
  const take = (x) => { const s = A.songFor(x, plan); songs.push(x.scene + ' ' + (s ? s.key : '-')); return x; };
  take(m);
  for (let i = 0; i < 6 && m.scene !== 'deploy'; i++) m = take(C.press(m, 'a').model);
  c.eq(m.scene, 'deploy', 'the first stage (New Bark: the friend) is started from the world map', songs.join(' | '));
  const dk = A.songFor(m, plan).key;
  while (m.cur !== m.run.roster.length) m = C.press(m, 'right').model;
  m = take(C.press(m, 'a').model);
  c.eq([m.scene, A.songFor(m, plan).key], ['battle', dk], 'BEGIN: the battle goes on with the song PREPARATIONS started (' + dk + ')');
  c.ok(/^battle_/.test(dk), 'the world-map stage start plays a battle song from PREPARATIONS on', songs.join(' | '));
}
c.finish();
