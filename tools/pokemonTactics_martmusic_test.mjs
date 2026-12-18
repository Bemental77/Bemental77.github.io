// tools/pokemonTactics_martmusic_test.mjs -- two owner sound bugs of pokemonTactics (pokemonTactics/js/audio.js), verbatim: "no music inside the mart" and
// "bell rings for every button press in story mode".
//
//   node tools/pokemonTactics_martmusic_test.mjs          (Node only; the page side of the sound is tools/pokemonTactics_audio_test.mjs)
//
// 1 THE MART'S MUSIC. songFor had no case for the shop scene (campaign.js scene 'mart'), so it answered null and the page stopped the music. Now it plays
//   what the ROM plays inside that town's mart: the u16 at +16 of the mart map's own ROM header (mart.js MART_ROM room), read here from each ROM, on
//   every sub-screen (the clerk's lines, BUY / SELL / QUIT, the list, the quantity, YES / NO) with ONE ask (no restart), then the town's song again.
//   Each room is checked to BE the mart: the map whose object event runs the clerk's `pokemart` script (Ultra Violet's Pewter and Cerulean rooms read
//   5.9 / 5.21, maps that ROM does not have, so their shop also drew black).
// 2 THE STORY'S OVERWORLD IS NOT A MENU. Every step in story mode rang SE-SELECT (song 5, the Arena's se_cursor / se_select / se_back are all that
//   one ROM sound): boot.js hands the overworld to audio.step as a menu, and menuSound plays se_cursor on any direction that changed the model -- and
//   a step always changes it. Johto's opening is played in Node through the real audio.step on a stand-in sound system, every press and tick: walking,
//   turning, A at nothing and B are silent; the ROM's field sounds remain (a message's next page, a YES / NO, the START menu), and a ROM script's own
//   playse plays by its song index.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, JOHTO, UV_PATH } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('pokemonTactics martmusic');
const rom = readRom();
const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const manifest = rd(tfile('stage.manifest.json'));
const A = await tmod('audio.js');
const M = await tmod('mart.js');
const P = await tmod('progress.js');
const { mapMusicOf } = await tmod('town.js');
const MM = await import(new URL('file:///' + path.join(root, 'pokemonarena', 'js', 'music_map.js').replace(/\\/g, '/')).href);
const hasUv = fs.existsSync(UV_PATH);
const G = await buildJohtoGame({ withUv: true });
const { C } = G;
const plan = A.buildSongPlan({ rom, G, manifest });

/* ------------------------------------------------------------------------------------------------ 1. the mart's music */
const worldOf = (z) => (M.MART_ROM[z].rom === 'uv' ? G.regions[z].world : G.kit.world);
const musicOf = (z, g, n) => worldOf(z).map(g, n).music;
const sgMartKey = 'song:' + musicOf('johto', ...M.MART_ROM.johto.nodes[Object.keys(M.MART_ROM.johto.nodes)[0]].room);
const table = [];
for (const z of Object.keys(M.MART_ROM)) {
  if (!G.regions[z]) { c.ok(z !== 'kanto-uv' || !hasUv, 'zone ' + z + ' loads (its ROM is here)'); continue; }
  const Z = M.MART_ROM[z], W = worldOf(z), zp = plan.zones[z];
  for (const nid of Object.keys(Z.nodes)) {
    const d = Z.nodes[nid], at = d.clerks[0].at;
    let m = null; try { m = W.map(d.room[0], d.room[1]); } catch (_e) { m = null; }
    const clerk = m && m.events ? m.events.objects.find((o) => { const s = (o.script >>> 0) - 0x08000000; return s <= at && at - s < 64; }) : null;
    c.ok(!!clerk, z + ' ' + nid + ': the mart room ' + d.room.join('.') + ' is the map whose clerk runs the ROM pokemart at 0x' + at.toString(16), m ? 'no clerk object' : 'no such map in the ROM');
    if (!m) continue;
    const n = m.music, want = Z.rom === 'uv' ? 'uvsong:' + n + '|' + sgMartKey : 'song:' + n;
    c.ok(n > 0, z + ' ' + nid + ': the mart map has a ROM song (' + n + ')');
    c.eq(zp.marts && zp.marts[nid], want, z + ' ' + nid + ': the plan plays the mart map\'s ROM song');
    table.push(z + ' ' + nid + ' room ' + d.room.join('.') + ' -> ROM song ' + n);
  }
}
console.log('the ROM song inside each mart: ' + table.join('; '));
c.ok(MM.songFor('soulgold', 'town') && Number.isInteger(+sgMartKey.slice(5)), 'Ultra Violet\'s marts fall back (SoulGold soundtrack) to SoulGold\'s own mart song ' + sgMartKey);

// the campaign in Node: a Johto run at Cherrygrove opens its MART from the world map and goes through every sub-screen
// (merge: the story track) CONTINUE on a story zone opens its overworld (the chapter card first); the START menu's WORLD MAP row (story_mode.js) brings the
// run to the world map at its node, as a player reaches it
function toWorldMap(m) {
  for (let i = 0; i < 2000 && m.scene !== 'world'; i++) {
    if (m.scene === 'card') { m = C.tick(m).model; m = C.press(m, 'a').model; continue; }
    if (m.scene === 'ow' && m.owMenu) { const k = C.view(m).owMenu.rows.map((r) => r.id).indexOf('world'); m = C.press(m, m.owMenu.cur !== k ? 'down' : 'a').model; continue; }
    if (m.owNote) { m = C.press(m, 'a').model; continue; }
    if (m.scene === 'ow' && m.ow && i % 30 === 29) { m = C.press(m, 'start').model; continue; }
    m = C.tick(m).model;
  }
  return m;
}
function atNode(run) { return toWorldMap(C.press(C.init({ seed: 3, saved: { run, battle: null, at: 1 } }), 'a').model); }
function openRow(m, id) {
  if (!m.wmenu) m = C.press(m, 'a').model;
  const rows = C.menuRows(m, G.regions[m.run.region || 'johto'].region.nodes.findIndex((n) => n.id === m.run.at));
  const k = rows.findIndex((r) => r.id === id);
  if (k < 0) return null;
  while (m.wmenu.cursor !== k) m = C.press(m, m.wmenu.cursor < k ? 'down' : 'up').model;
  return C.press(m, 'a').model;
}
const runAt = (region, at, center) => { const pk = G.regions[region].pack; return { starter: 155, roster: [P.newMember(pk, 155, 9)], cleared: 1, at, bag: { 17: 2 }, region, money: 3000, box: [], dex: { seen: [155], caught: [155] }, repel: 0, center }; };
function shopJourney(region, at, center) {
  let m = atNode(runAt(region, at, center));
  const townKey = A.songFor(m, plan);
  m = openRow(m, 'mart');
  if (!m || m.scene !== 'mart') return null;
  const seen = [], modes = new Set();
  const look = () => { const s = A.songFor(m, plan); seen.push(s ? s.key : null); modes.add(m.shop.st.mode + (m.shop.st.side ? ':' + m.shop.st.side : '')); };
  const go = (k) => { m = C.press(m, k).model; if (m.scene === 'mart') look(); };
  look();
  for (let i = 0; i < 6 && m.shop.st.mode === 'msg'; i++) go('a');           // the clerk's welcome
  go('a');                                                                    // BUY -> the list
  go('a'); go('up'); go('down');                                              // the first item -> the quantity window
  go('a'); go('down'); go('up');                                              // -> YES / NO
  go('a');                                                                    // YES: bought, the thanks line
  for (let i = 0; i < 6 && m.shop.st.mode === 'msg'; i++) go('a');
  go('b'); for (let i = 0; i < 6 && m.shop.st.mode === 'msg'; i++) go('a');  // back: "anything else?" -> the menu
  go('down'); go('a');                                                        // SELL -> the bag's list
  go('b'); for (let i = 0; i < 6 && m.shop.st.mode === 'msg'; i++) go('a');
  go('b');                                                                    // QUIT: the clerk's goodbye
  for (let i = 0; i < 6 && m.scene === 'mart'; i++) go('a');
  return { seen, modes: [...modes], townKey: townKey && townKey.key, after: m.scene, afterKey: (A.songFor(m, plan) || {}).key };
}
const want0 = (plan.zones.johto.marts || {}).cherrygrove;
const j = shopJourney('johto', 'cherrygrove', 'cherrygrove');
c.ok(!!j, 'Cherrygrove: the world map\'s MART row opens the shop');
if (j) {
  c.ok(j.seen.every((k) => k === want0), 'Cherrygrove\'s shop plays its mart map\'s ROM song (' + want0 + ') on every sub-screen (it was null: no music)', J(j.seen));
  for (const md of ['msg:buy', 'menu:buy', 'list:buy', 'qty:buy', 'confirm:buy', 'list:sell']) c.ok(j.modes.includes(md), 'the journey went through the shop\'s ' + md, J(j.modes));
  c.eq([j.after, j.afterKey], ['world', j.townKey], 'QUIT: back on the world map with the town\'s own song');
}
// the page's side (audio.js createTacticsAudio on a stand-in sound system): the shop asks for its song ONCE, however many sub-screens
function standIn({ soundtrack = 'soulgold' } = {}) {
  const sets = [], sfx = [], idx = [];
  const director = { state: () => ({}), set: (k, t) => sets.push(k + (t ? '>' + t : '')), stop: () => sets.push(null), playSfx: (k) => { sfx.push(k); return true; }, playEffectIndex: (i) => idx.push(i) };
  const soundMod = { createSoundSystem: () => ({ director, sfx: (k) => { sfx.push(k); return true; }, playCry() {}, setRom() {}, state: () => ({}), openPanel() {}, mixer: { soundtrack: () => soundtrack } }) };
  const au = A.createTacticsAudio({ soundMod, mapMod: MM, input: null, storage: null });
  au.setRom({ bytes: rom, pack: G.kit.pack, plan });
  return { au, sets, sfx, idx };
}
{
  const S = standIn();
  let m = openRow(atNode(runAt('johto', 'violet', 'violet')), 'mart');
  const shopWants = [];
  for (const k of ['a', 'a', 'a', 'a', 'up', 'a', 'a', 'a', 'a', 'b', 'a', 'down', 'a', 'b', 'a', 'b', 'a', 'a', 'a']) {
    S.au.update(m);
    if (m.scene !== 'mart') break;
    shopWants.push(m.shop.st.mode);
    m = C.press(m, k).model;
  }
  for (let i = 0; i < 20 && m.scene === 'mart'; i++) { S.au.update(m); shopWants.push(m.shop.st.mode); m = C.press(m, m.shop.st.mode === 'msg' ? 'a' : 'b').model; }   // out: QUIT
  const martSets = S.sets.filter((k) => k === (plan.zones.johto.marts || {}).violet);
  c.eq([martSets.length, S.sets.length], [1, 1], 'Violet\'s shop: its song is asked for once across ' + shopWants.length + ' presses (' + [...new Set(shopWants)].join(' / ') + '): no restart', J(S.sets));
  S.au.update(m);
  c.eq([m.scene, S.sets[S.sets.length - 1]], ['world', plan.nodes[plan.nodeIndex('violet')]], 'leaving it: the town\'s song');
}
// Ultra Violet's Kanto marts, and the shop with no ROM mart song to read (the town's song, never null)
if (G.regions['kanto-uv']) {
  const u = shopJourney('kanto-uv', 'viridian', G.saveWorld.regions['kanto-uv'].start);
  c.ok(!!u && u.seen.every((k) => k === (plan.zones["kanto-uv"].marts || {}).viridian), 'Viridian (Ultra Violet): its mart map\'s ROM song on every sub-screen', u && J(u.seen));
  c.ok(['viridian', 'pewter', 'cerulean'].every((n) => /^uvsong:\d+\|song:\d+$/.test((plan.zones["kanto-uv"].marts || {})[n] || '')), 'Pewter and Cerulean have their mart song too (their rooms were maps the ROM does not have)', J(plan.zones['kanto-uv'].marts));
}
c.eq(A.songFor({ scene: 'mart', shop: { node: 'nowhere' }, run: { region: 'johto', at: 'newbark' } }, plan), { key: plan.nodes[plan.nodeIndex('newbark')], then: null }, 'a shop with no mart song read: the town\'s song (never silence)');
// the story's overworld: walking inside that mart map plays the same song (town.js: the map header's music; songFor 'ow')
{
  const room = M.MART_ROM.johto.nodes.cherrygrove.room;
  const owMusic = mapMusicOf(rom, G.regions.johto.storyMode.ops, room[0], room[1]);
  c.eq(A.songFor({ scene: 'ow', zone: 'johto', ow: { music: owMusic }, run: { region: 'johto' } }, plan).key, (plan.zones.johto.marts || {}).cherrygrove, 'the story\'s overworld inside the Cherrygrove Mart plays the same ROM song as its shop (' + owMusic + ')');
}

/* ------------------------------------------------------------------------------------------------ 2. the story's overworld presses */
c.eq([A.owSound(null, null, 'a'), A.owSound({ scene: 'world' }, { scene: 'world' }, 'a')], [null, null], 'owSound: only the overworld');
{
  const S = standIn();
  const d = makeDriver(G, 7, JOHTO);
  const rows = [];                       // one per press: { action, kind, got: [sound keys] }
  const kindOf = (b, a, action) => {
    if (b.scene !== 'ow' || !b.ow) return 'other';
    if (b.owNote) return 'note';
    if (b.owMenu) return 'menu';
    if (action === 'start' && a.owMenu) return 'start';
    const ob = b.ow, oa = a.ow;
    if (ob.choice) return 'choice';
    if (ob.msg && oa && oa.msg && (oa.msg.sc | 0) > (ob.msg.sc | 0)) return 'page';
    if (ob.msg) return 'msg-other';
    if (/^(up|down|left|right)$/.test(action)) return a.ow && (a.ow.player.x !== ob.player.x || a.ow.player.y !== ob.player.y || a.ow.player.walk) ? 'walk' : a.ow && a.ow.player.dir !== ob.player.dir ? 'turn' : 'blocked';
    if (JSON.stringify(b) === JSON.stringify(a)) return 'nothing';
    return action === 'a' ? 'talk' : 'other-' + action;
  };
  const press0 = d.press, tick0 = d.tick;
  d.press = (k) => {
    const b = d.c, n0 = S.au.state().log.length;
    const fx = press0(k);
    S.au.step(b, d.c, k, true, fx);                                           // boot.js: the overworld is "in a menu" (inMenu true) -- the bug's input
    const got = S.au.state().log.slice(n0).filter((e) => (e.op === 'sfx' && !/^rom:/.test(e.key)) || e.op === 'sg').map((e) => e.key || e.name);
    rows.push({ action: k, kind: kindOf(b, d.c, k), got });
    return fx;
  };
  d.tick = (n = 1, held = null) => { for (let i = 0; i < n; i++) { const b = d.c, f0 = d.fx.length; tick0(1, held); S.au.step(b, d.c, null, true, d.fx.slice(f0)); } };
  d.newGame(); d.tick(30);
  // the bedroom: walk about, turn, A at nothing, B
  for (const k of ['down', 'down', 'left', 'left', 'right', 'up', 'left', 'a', 'b', 'b']) { d.press(k); for (let i = 0; i < 20 && d.c.ow && d.c.ow.player.walk; i++) d.tick(); }
  // the START menu: open, down, close
  d.press('start'); d.press('down'); d.press('b');
  // downstairs to Mom (her lines, the clock's YES / NO), out to New Bark, the lab and the starter (the Johto story test's route)
  d.go(9, 3); d.scene(); d.go(9, 2); d.idle();
  d.go(10, 3); d.scene();
  d.door(0); d.scene(); d.idle();
  d.walk(10, 9); d.step('up'); d.walk(6, 7);
  const o = d.c.ow.objs.find((q) => q.id === 5); d.go(o.x, o.y + 2); d.go(o.x, o.y + 1); d.face('up'); d.press('a');
  d.scene((ch) => (ch.kind === 'starter' ? 2 : ch.cur));
  c.eq(d.c.run && d.c.run.starter, 158, 'Node: Johto\'s opening played to the starter (Totodile) through the real audio.step');
  const by = (kinds) => rows.filter((r) => kinds.includes(r.kind));
  const loud = (rs) => rs.filter((r) => r.got.length);
  const walks = by(['walk', 'turn', 'blocked']), idle = by(['nothing']);
  c.ok(walks.length >= 20, 'the journey walked (' + walks.length + ' direction presses)');
  c.eq(loud(walks), [], 'walking, turning and a blocked direction play NOTHING (each step rang SE-SELECT: se_cursor)');
  c.eq(loud(idle), [], 'A / B with nothing to act on play nothing (' + idle.length + ' presses)');
  c.eq(loud(by(['talk'])), [], 'talking to someone plays nothing of its own (' + by(['talk']).length + ')');
  c.eq(loud(by(['msg-other', 'note'])), [], 'finishing a message\'s printing and closing its last page are silent (' + by(['msg-other', 'note']).length + ')');
  const pages = by(['page']);
  c.ok(pages.length >= 1 && pages.every((r) => J(r.got) === J(['se_select'])), 'a message\'s next page plays SE-SELECT (the ROM\'s text printer) (' + pages.length + ')', J(pages.slice(0, 3)));
  const ch = by(['choice']);
  c.ok(ch.length >= 1 && ch.every((r) => (/^(up|down|left|right)$/.test(r.action) ? r.got.length === 0 : r.got.every((k) => k === 'se_select'))), 'a YES / NO or multichoice: moving its cursor is silent, the answer plays SE-SELECT (' + ch.length + ')', J(ch.slice(0, 3)));
  c.eq(by(['start', 'menu']).map((r) => r.got), [['SE-WIN-OPEN'], [], ['se_select']], 'the START menu: SE-WIN-OPEN as it opens, silent to move (1.1.6: no D-pad sound), SE-SELECT to close');
  c.eq(rows.filter((r) => !['walk', 'turn', 'blocked', 'nothing', 'talk', 'msg-other', 'note', 'page', 'choice', 'start', 'menu', 'other'].includes(r.kind)), [], 'every press was classified', J(rows.slice(0, 5)));
  const scr = S.au.state().log.filter((e) => e.op === 'sfx' && /^rom:/.test(e.key));
  console.log('presses by kind: ' + J(Object.fromEntries([...new Set(rows.map((r) => r.kind))].map((k) => [k, rows.filter((r) => r.kind === k).length]))) + '; ROM script playse: ' + J(scr.map((e) => e.key)));
  // the old rule, for the record: the same walking presses through menuSound (what the page played before) -- the bell
  c.ok(walks.filter((r) => r.kind === 'walk').every(() => A.menuSound('down', true, true) === null), 'the menu rule plays nothing for a direction now (1.1.6); the old menu rule rang se_cursor (SE-SELECT, ROM song ' + MM.songFor('soulgold', 'se_cursor').index + ') on every step');
}
// a ROM script's playse: its song index, on its own ROM's soundtrack only
{
  const S = standIn();
  const b = { scene: 'ow' }, a = { scene: 'ow' };
  S.au.step(b, a, null, true, [{ type: 'owAudio', kind: 'se', id: 21, region: 'johto' }]);
  c.eq(S.idx, [21], 'a SoulGold script\'s playse 21 plays song 21 of the SoulGold soundtrack');
  if (G.regions['kanto-uv']) { S.au.step(b, a, null, true, [{ type: 'owAudio', kind: 'se', id: 21, region: 'kanto-uv' }]); c.eq(S.idx, [21], 'an Ultra Violet script\'s playse does not play SoulGold\'s song of the same number'); }
  const U = standIn({ soundtrack: 'ultraviolet' });
  if (G.regions['kanto-uv']) { U.au.step(b, a, null, true, [{ type: 'owAudio', kind: 'se', id: 9, region: 'kanto-uv' }]); c.eq(U.idx, [9], 'with the Ultra Violet soundtrack, its own script\'s playse plays'); }
}
c.finish();
