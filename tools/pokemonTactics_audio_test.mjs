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
c.eq(cls(0), [50], 'the Cherrygrove stage is the rival: ROM trainer class 50');
c.eq(A.battleKey(cls(0)), 'battle_rival', 'the rival stage plays the ROM rival theme (GetBattleBGM class 50)');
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
const songs = [], cries = [];
const rec = (m, prev) => { const s = A.songFor(m, plan); const k = m.scene + ' ' + (s ? s.key + (s.then ? '>' + s.then : '') : '-'); if (songs[songs.length - 1] !== k) songs.push(k); if (prev) for (const x of A.criesBetween(prev, m)) cries.push(x); return m; };
function fight(m) {
  const p = makePlayer(C.stage(m).game);
  for (let i = 0; i < 300000 && m.scene === 'battle'; i++) { const k = p.next(m.inner); if (k === null) break; const n = k === 'tick' ? C.tick(m).model : C.press(m, k).model; rec(n, m); m = n; }
  return m;
}
function journey(seed, starterIdx) {
  songs.length = 0; cries.length = 0;
  let m = rec(C.init({ seed }));
  m = rec(C.press(m, 'a').model); if (m.scene === 'zone') m = rec(C.press(m, 'a').model);     // (zones) JOHTO
  while (m.cur !== starterIdx) m = C.press(m, 'right').model;
  const pre = m; m = rec(C.press(C.press(m, 'a').model, 'a').model, pre);
  m = rec(walkTo(m, 'cherrygrove'));
  m = rec(C.press(m, 'a').model);
  m = fight(rec(begin(m)));
  if (m.scene === 'lost') return null;
  while (m.scene === 'story') m = rec(C.press(m, 'a').model);
  { const p = m; m = rec(C.press(m, 'a').model, p); }
  if (m.scene === 'recruit') { const p = m; m = rec(C.press(m, 'a').model, p); }
  m = rec(walkTo(m, 'route30'));
  m = rec(menuTo(m, 'wild'));
  m = fight(rec(begin(m)));
  if (m.scene !== 'gain' && m.scene !== 'story') return null;
  return { songs: songs.slice(), cries: cries.slice(), end: m };
}
let JR = null, why = '';
for (let seed = 1; seed <= 30 && !JR; seed++) for (let k = 0; k < 3 && !JR; k++) { const r = journey(seed, k); if (r) { JR = r; why = 'seed ' + seed + ' starter #' + k; } }
c.ok(!!JR, 'a Node journey wins Cherrygrove and a Route 30 wild battle (' + why + ')');
if (JR) {
  console.log('songs: ' + JR.songs.join(' | '));
  const has = (s) => JR.songs.includes(s);
  c.ok(has('title title>title'), 'the title plays MUS-TITLE (' + songIndex('title') + '), asked again when it ends');
  c.ok(has('world ' + plan.nodes[idx('newbark')]), 'the world map at New Bark plays New Bark\'s ROM map music (' + songIndex(plan.nodes[idx('newbark')]) + ')');
  c.ok(JR.songs.some((s) => s === 'world ' + plan.nodes[idx('cherrygrove')]) || JR.songs.some((s) => s === 'deploy ' + plan.stageMap[0]), 'arriving at Cherrygrove: its ROM map music (' + songIndex(plan.nodes[idx('cherrygrove')]) + ')', JR.songs.join(' | '));
  c.ok(has('battle battle_rival'), 'the rival battle plays the ROM rival theme (' + songIndex('battle_rival') + ')');
  c.ok(has('battle victory') || has('story victory'), 'beating the rival plays the ROM trainer victory (' + songIndex('victory') + ')');
  c.ok(has('deploy ' + plan.fieldSong[idx('route30')]) && !has('deploy ' + plan.nodes[idx('newbark')]), 'the Route 30 wild battle\'s preparations play Route 30\'s map music, not another node\'s', JR.songs.join(' | '));
  c.ok(has('battle battle_easy'), 'the wild battle plays the ROM wild theme (' + songIndex('battle_easy') + ')');
  c.ok(JR.songs.some((s) => s === 'world ' + plan.nodes[idx('route30')]) || JR.songs.some((s) => s.startsWith('deploy ' + plan.fieldSong[idx('route30')])), 'Route 30 plays its ROM map music (' + songIndex(plan.nodes[idx('route30')]) + ')');
  c.ok(JR.songs.some((s) => /^gain (levelup>|evolved>|victory)/.test(s)) || JR.songs.some((s) => s.startsWith('story victory')), 'the EXP screen plays a ROM fanfare then the victory music', JR.songs.join(' | '));
  c.ok(JR.cries.some((x) => x.mode === 'normal'), 'choosing the starter (or a recruit) plays its cry', J(JR.cries.slice(0, 4)));
  c.ok(JR.cries.some((x) => x.mode === 'faint'), 'a unit that faints plays its faint cry', J(JR.cries.length));
}
// center, lost, quick
{
  let m = C.init({ seed: 2 }); m = C.press(m, 'a').model; if (m.scene === 'zone') m = C.press(m, 'a').model; m = C.press(C.press(m, 'a').model, 'a').model; m = walkTo(m, 'cherrygrove'); m = C.press(m, 'b').model; m = menuTo(m, 'center');
  c.eq(A.songFor(m, plan), { key: 'heal', then: 'pokecenter' }, 'the Pokemon Center: the ROM heal fanfare, then MUS-POKE-CENTER');
  const q = C.press(C.press(C.press(C.init({ seed: 4 }), 'down').model, 'a').model, 'a').model;
  c.eq([q.scene, A.songFor(q, plan)], ['quick', { key: 'battle_hard', then: null }], 'the quick battle (Falkner) plays the ROM leader theme');
  c.eq(A.songFor({ ...q, scene: 'lost' }, plan), { key: 'defeat', then: null }, 'a lost stage plays the defeat fanfare');
}

/* ---------------------------------------------------------------- 3. menus, the SOUND rows, the settings key */
c.eq([A.menuSound('down', true, true), A.menuSound('down', true, false), A.menuSound('a', true, false), A.menuSound('b', true, true), A.menuSound('a', false, true)], ['se_cursor', null, 'se_select', 'se_back', null], 'menu sounds: cursor only in a menu, select on A, back on B, nothing when nothing changed');
c.eq(WORDS.sound, 'SOUND', 'the SOUND row is a ledger word');
{ const t = C.view(C.init({ seed: 1 })); const rows = t.title.menu.rows.map((r) => r.id); c.eq(rows[rows.length - 1], 'sound', 'the title has a SOUND row (last, after CONTROLS)'); }
{ let m = C.init({ seed: 1 }); m = C.press(m, 'a').model; if (m.scene === 'zone') m = C.press(m, 'a').model; m = C.press(C.press(m, 'a').model, 'a').model; m = C.press(m, 'a').model; c.ok(C.menuRows(m, m.wsel).some((r) => r.id === 'sound'), 'the world map menu has a SOUND row');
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
      // NEW GAME -> starter -> world
      const goRow = async (id) => { for (let i = 0; i < 8; i++) { const v = await p.eval(`${H}.cview().title.menu`); if (v.rows[v.cursor].id === id) break; await p.eval(`${H}.press('down')`); } };
      await goRow('new'); for (let i = 0; i < 6 && (await p.eval(`${H}.campaign().scene`)) !== 'world'; i++) { await p.eval(`${H}.press('a')`); await sleep(120); } await sleep(300);
      c.eq(await p.eval(`${H}.campaign().scene`), 'world', 'NEW GAME -> starter -> the world map');
      await p.waitFor(`(${H}.sound.director.state().cur || {}).index === ${songIndex(plan.nodes[idx('newbark')])}`, { timeoutMs: 20000 }).catch(() => null);
      c.eq(await dir(), songIndex(plan.nodes[idx('newbark')]), 'the world map plays New Bark\'s ROM map music in the page');
      c.ok((await p.eval(`${H}.audio().cries`)) >= 1, 'choosing the starter played its cry in the page');
      c.ok((await p.eval(`${H}.audio().sfx`)) >= 1, 'menu presses played ROM menu sounds');
      // the SOUND row opens the panel; change the music volume; reload; it persists under tactics.audio
      await p.eval(`${H}.press('a')`); for (let i = 0; i < 20; i++) { const ok = await p.eval(`(() => { const c = ${H}.campaign(); return c.wmenu && ${H}.cview().menu.rows[c.wmenu.cursor].id === 'sound'; })()`); if (ok) break; await p.eval(`${H}.press('down')`); }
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
      c.eq(p.errors, [], 'no uncaught errors in the page');
    });
  } finally { stopServer(srv); await reapLeaks(); }
}
c.finish();
