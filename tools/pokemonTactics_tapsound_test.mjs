// tools/pokemonTactics_tapsound_test.mjs -- the owner's sound bug of 1.1.0, verbatim: a friend on a fresh profile, "it makes a noise every time they
// press a button" at the start of a new game.
//
//   node tools/pokemonTactics_tapsound_test.mjs          (Node only)
//
// The cause: boot.js handed every tap on the picture to audio.step as the A button, and menuSound plays SE-SELECT for any A that changed the model.
// But a tap is not always A: the first tap on an empty map cell, on another row of the CLASSIC / CASUAL picker, on a world-map node only moves the
// cursor there (the second tap picks it). So every such tap beeped. Now boot.js says 'tap' and audio.js tapSound decides: a tap that changed nothing
// plays nothing, a tap that only pointed plays the cursor sound inside a menu and nothing on the map, a tap that picked something plays SE-SELECT.
// The keys and the touch pad's buttons keep their sounds (menuSound, owSound): nothing here changes them.
//
// Played from an EMPTY profile (C.init with no save): the title, NEW GAME, the zone, the CLASSIC / CASUAL picker, the chapter card, and a QUICK
// BATTLE's map, every tap through the real audio.step on a stand-in sound system, as boot.js calls it.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J } from './pokemonTactics_lib.mjs';
import { buildJohtoGame } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('pokemonTactics tapsound');
const rom = readRom();
const manifest = JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8'));
const A = await tmod('audio.js');
const MM = await import(new URL('file:///' + path.join(root, 'pokemonarena', 'js', 'music_map.js').replace(/\\/g, '/')).href);
const G = await buildJohtoGame({ withUv: false });
const { C } = G;
const plan = A.buildSongPlan({ rom, G, manifest });

/* ------------------------------------------------------------------------------------------------ 1. the rule, by itself */
c.eq(A.tapSound({ cur: 0 }, { cur: 0 }, true), null, 'a tap that changed nothing: silent');
c.eq(A.tapSound({ scene: 'fmode', cur: 1 }, { scene: 'fmode', cur: 0 }, true), 'se_cursor', 'a tap that only moved a menu\'s highlight: the cursor sound');
c.eq(A.tapSound({ inner: { cursor: 3, tapCell: -1, camFree: false } }, { inner: { cursor: 9, tapCell: 9, camFree: true } }, false), null, 'a tap that only moved the map cursor: silent');
c.eq(A.tapSound({ scene: 'fmode', cur: 1 }, { scene: 'card', cur: 1 }, true), 'se_select', 'a tap that picked something: SE-SELECT');
c.eq(A.tapSound({ inner: { mode: 'free', cursor: 3 } }, { inner: { mode: 'mapmenu', cursor: 3, menu: { cursor: 8 } } }, false), 'se_select', 'a tap that opened a menu: SE-SELECT');
c.eq([A.pointedOnly({ a: [1, 2] }, { a: [1, 3] }), A.pointedOnly({ list: [1, 2] }, { list: [1, 3] })], [false, true], 'pointedOnly: only the pointing keys are ignored');
// the keys are unchanged
c.eq([A.menuSound('a', true, true), A.menuSound('b', true, true), A.menuSound('down', true, true), A.menuSound('down', true, false), A.menuSound('a', false, true)],
  ['se_select', 'se_back', 'se_cursor', null, null], 'the keys and the pad\'s buttons keep the menu sounds (A select, B back, a direction in a menu the cursor)');
// boot.js hands a tap to the sound as 'tap' (the campaign; VERSUS keeps its own)
const boot = fs.readFileSync(tfile('js/boot.js'), 'utf8');
c.ok(/lastAction = ev\.kind === 'click' \? 'tap' : null/.test(boot), 'boot.js: a tap on the picture reaches audio.step as \'tap\', not as A');

/* ------------------------------------------------------------------------------------------------ 2. an empty profile, tap by tap */
const sets = [], idx = [];
const director = { state: () => ({}), set: (k) => sets.push(k), stop() {}, playSfx: () => true, playEffectIndex: (i) => idx.push(i) };
const soundMod = { createSoundSystem: () => ({ director, sfx: () => true, playCry() {}, setRom() {}, state: () => ({}), openPanel() {}, mixer: { soundtrack: () => 'soulgold' } }) };
const au = A.createTacticsAudio({ soundMod, mapMod: MM, input: null, storage: null });
au.setRom({ bytes: rom, pack: G.kit.pack, plan });
const inMenuOf = (m) => {                                             // boot.js run(): what it hands audio.step as inMenu
  if (m.scene === 'battle' || m.scene === 'quick') { const st = C.stage(m); const v = st && st.game.tactics.view(st.model); return ['action', 'moves', 'mapmenu', 'status'].includes(v && v.mode) || !!(st && st.model.scene === 'result'); }
  return !(m.scene === 'world' && !m.wmenu);
};
const heard = [];
const tapAt = (m, x, y, what) => {
  const r = C.pointer(m, { kind: 'click', x, y }), n0 = au.state().log.length;
  au.step(m, r.model, 'tap', inMenuOf(r.model), r.effects);
  const got = au.state().log.slice(n0).filter((e) => e.op === 'sfx').map((e) => e.key);
  heard.push({ what, got }); return { m: r.model, got };
};
const tapRow = (m, i, what) => { const h = (C.view(m).hits || []).find((r) => r.i === i); return h ? tapAt(m, h.x + 2, h.y + 2, what) : { m: null, got: null }; };
const fresh = C.init({ seed: 7 });
c.eq([fresh.scene, C.titleRows(fresh)[0].id], ['title', 'new'], 'an empty profile opens on the title, NEW GAME first');
const rows = C.titleRows(fresh).map((r) => r.id);
let t = tapRow(fresh, rows.indexOf('new'), 'title: NEW GAME');
c.eq([t.m.scene, t.got], ['zone', ['se_select']], 'a tap on NEW GAME picks it: SE-SELECT');
t = tapRow(t.m, 0, 'zone: Johto');
c.eq([t.m.scene, t.got], ['fmode', ['se_select']], 'a tap on the zone picks it: SE-SELECT');
const other = t.m.cur === 0 ? 1 : 0;
t = tapRow(t.m, other, 'fmode: the other row, first tap');
c.eq([t.m.scene, t.m.cur, t.got], ['fmode', other, ['se_cursor']], 'the first tap on the other CLASSIC / CASUAL row only moves the highlight: the cursor sound, not SE-SELECT');
t = tapRow(t.m, other, 'fmode: the same row again');
c.eq([t.m.scene, t.got], ['card', ['se_select']], 'the second tap picks it: SE-SELECT');
// a QUICK BATTLE from the same empty profile: the map
let q = tapRow(fresh, rows.indexOf('quick'), 'title: QUICK BATTLE').m;
for (let i = 0; i < 600; i++) { const st = C.stage(q); if (st.game.tactics.view(st.model).mode === 'free') break; const r = C.tick(q, { b: false, start: false, dir: null }); au.step(q, r.model, null, inMenuOf(r.model), r.effects); q = r.model; }
c.eq(C.stage(q).game.tactics.view(C.stage(q).model).mode, 'free', 'the quick battle\'s map takes taps');
let spot = null, first = null;
for (let y = 8; y < 160 && !spot; y += 16) for (let x = 8; x < 240 && !spot; x += 16) { const a = C.pointer(q, { kind: 'click', x, y }).model, s = C.stage(a).model; if (s.mode === 'free' && s.tapCell >= 0) spot = { x, y }; }
c.ok(!!spot, 'found an empty cell on the map');
if (spot) {
  first = tapAt(q, spot.x, spot.y, 'map: an empty cell, first tap');
  c.eq([C.stage(first.m).model.mode, first.got], ['free', []], 'the first tap on an empty map cell only moves the cursor: SILENT (it played SE-SELECT on every tap)');
  c.eq(A.menuSound('a', true, false), 'se_select', 'the old rule, for the record: that tap went in as A and rang SE-SELECT');
  const second = tapAt(first.m, spot.x, spot.y, 'map: the same cell again');
  c.eq([C.stage(second.m).model.mode, second.got], ['mapmenu', ['se_select']], 'the second tap on it opens the map menu: SE-SELECT');
  const again = tapAt(q, spot.x, spot.y, 'map: first tap (again)');
  const moved = (() => { for (let y = 8; y < 160; y += 16) for (let x = 8; x < 240; x += 16) { if (x === spot.x && y === spot.y) continue; const a = C.pointer(again.m, { kind: 'click', x, y }).model, s = C.stage(a).model; if (s.mode === 'free' && s.tapCell >= 0 && s.tapCell !== C.stage(again.m).model.tapCell) return tapAt(again.m, x, y, 'map: another empty cell'); } return null; })();
  c.ok(!!moved && moved.got.length === 0, 'moving the cursor from cell to cell by tapping: silent every time', moved && J(moved.got));
}
const unitTap = (() => { for (let y = 8; y < 160; y += 8) for (let x = 8; x < 240; x += 8) { const a = C.pointer(q, { kind: 'click', x, y }).model, s = C.stage(a).model; if (s.mode !== 'free') return tapAt(q, x, y, 'map: a unit'); } return null; })();
c.ok(!!unitTap && J(unitTap.got) === J(['se_select']), 'a tap on a unit chooses it: SE-SELECT', unitTap && J(unitTap.got));
console.log('taps: ' + heard.map((h) => h.what + ' -> ' + (h.got.join(',') || 'silent')).join('; '));
c.finish();
