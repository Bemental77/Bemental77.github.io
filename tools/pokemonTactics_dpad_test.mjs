// tools/pokemonTactics_dpad_test.mjs -- the owner, 1.1.6, verbatim: "the noise on every dpad move". A D-pad move (the arrow keys, the touch pad's
// arrows, a gamepad's D-pad: all reach the game as up / down / left / right) makes NO sound on any screen. A, B, opening / closing a menu, a
// message's next page and picking something keep theirs.
//
//   node tools/pokemonTactics_dpad_test.mjs          (Node only)
//
// From an EMPTY profile (C.init with no save and no settings, as boot.js builds it on a fresh browser), every screen a new player meets is walked
// with the D-pad through the real audio.step, with the inMenu boot.js hands it: the title, OPTIONS, NEW GAME's zone and CLASSIC / CASUAL pickers,
// the chapter card, the story's overworld (walking, the START menu, Mom's YES / NO), the world map and a node's menu, and a QUICK BATTLE's map
// (the free cursor, a chosen unit's move range, the action menu, the map menu and its OPTIONS). Before 1.1.6: a direction in any menu played the
// cursor sound (menuSound), the START menu and a YES / NO played it (owSound), and the battle map's cursor ticked every cell because CLICK
// defaulted to ON. CLICK is now OFF unless the player turns it on in the map menu's OPTIONS (then the map cursor ticks, as that row says).
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, JOHTO } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('pokemonTactics dpad');
const rom = readRom();
const manifest = JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8'));
const A = await tmod('audio.js');
const P = await tmod('progress.js');
const MM = await import(new URL('file:///' + path.join(root, 'pokemonarena', 'js', 'music_map.js').replace(/\\/g, '/')).href);
const G = await buildJohtoGame({ withUv: false });
const { C } = G;
const plan = A.buildSongPlan({ rom, G, manifest });
const DIRS = ['up', 'down', 'left', 'right'];
const isDir = (k) => DIRS.includes(k);

const director = { state: () => ({}), set() {}, stop() {}, playSfx: () => true, playEffectIndex() {} };
const soundMod = { createSoundSystem: () => ({ director, sfx: () => true, playCry() {}, setRom() {}, state: () => ({}), openPanel() {}, mixer: { soundtrack: () => 'soulgold' } }) };
const au = A.createTacticsAudio({ soundMod, mapMod: MM, input: null, storage: null });
au.setRom({ bytes: rom, pack: G.kit.pack, plan });
const inMenuOf = (m) => {                                             // boot.js run(): what it hands audio.step as inMenu
  if (m.scene === 'battle' || m.scene === 'quick') { const st = C.stage(m); const v = st && st.game.tactics.view(st.model); return ['action', 'moves', 'mapmenu', 'status'].includes(v && v.mode) || !!(st && st.model.scene === 'result'); }
  return !(m.scene === 'world' && !m.wmenu);
};
const heard = (n0) => au.state().log.slice(n0).filter((e) => (e.op === 'sfx' && !/^rom:/.test(e.key)) || e.op === 'sg').map((e) => e.key || e.name);
const rows = [];                                                      // { where, k, moved, got }
const where = (m) => { if (m.scene === 'quick' || m.scene === 'battle') { const st = C.stage(m); return m.scene + ':' + st.game.tactics.view(st.model).mode; } return m.scene + (m.wmenu ? ':menu' : '') + (m.owMenu ? ':start-menu' : '') + (m.ow && m.ow.choice ? ':yes-no' : '') + (m.ow && m.ow.msg ? ':msg' : ''); };
function pr(m, k) {
  const r = C.press(m, k), n0 = au.state().log.length;
  au.step(m, r.model, k, inMenuOf(r.model), r.effects);
  rows.push({ where: where(m), k, moved: JSON.stringify(m) !== JSON.stringify(r.model), got: heard(n0) });
  return r.model;
}
const tk = (m) => { const r = C.tick(m), n0 = au.state().log.length; au.step(m, r.model, null, inMenuOf(r.model), r.effects); return r.model; };

/* ------------------------------------------------------------------ the rule */
c.eq(DIRS.map((k) => A.menuSound(k, true, true)), [null, null, null, null], 'menuSound: a direction in a menu that moved the cursor is silent');
c.eq([A.menuSound('a', true, true), A.menuSound('b', true, true), A.menuSound('start', true, true)], ['se_select', 'se_back', 'se_select'], 'menuSound: A, B and START keep theirs');
c.eq(['up', 'down'].map((k) => A.owSound({ scene: 'ow', owMenu: { cur: 0 }, ow: {} }, { scene: 'ow', owMenu: { cur: 1 }, ow: {} }, k)), [null, null], 'owSound: moving the START menu\'s cursor is silent');
const yn = (cur) => ({ scene: 'ow', ow: { choice: { kind: 'yesno', list: ['YES', 'NO'], cur } } });
c.eq(['up', 'down'].map((k) => A.owSound(yn(0), yn(1), k)), [null, null], 'owSound: moving YES / NO\'s cursor is silent');
c.eq(A.owSound(yn(0), { scene: 'ow', ow: {} }, 'a'), { se: 'se_select' }, 'owSound: answering YES / NO keeps SE-SELECT');
const free = (cur, tick) => ({ mode: 'free', cursor: cur, ...(tick === undefined ? {} : { gx: { tick } }), shown: {} });
c.eq([A.cuesBetween(free(1), free(2), 0, 'right').length, A.cuesBetween(free(1, false), free(2, false), 0, 'right').length], [0, 0], 'the battle map\'s cursor: no tick unless CLICK is ON');
c.ok(A.cuesBetween(free(1, true), free(2, true), 0, 'right').some((q) => q.se === 'se_cursor'), 'CLICK turned ON in OPTIONS: the map cursor ticks (the player asked for it)');

/* ------------------------------------------------------------------ CLICK on a fresh profile */
const boot = fs.readFileSync(tfile('js/boot.js'), 'utf8');
c.ok(/tick: get\(TICK_KEY\) === '1'/.test(boot), 'boot.js: CLICK is ON only when the player stored it ON (a fresh profile stores nothing: OFF)');
const fresh = C.init({ seed: 7 });
c.eq(fresh.ctick, false, 'C.init with no settings: CLICK OFF');
c.eq(C.init({ seed: 7, tick: true }).ctick, true, 'C.init with CLICK stored ON: ON');

/* ------------------------------------------------------------------ the title, OPTIONS, NEW GAME's pickers, the card */
let m = fresh;
const titleIds = C.titleRows(m).map((r) => r.id);
for (const k of ['down', 'down', 'down', 'up', 'up', 'up', 'left', 'right']) m = pr(m, k);
while (C.titleRows(m)[m.cur].id !== 'options') m = pr(m, 'down');
m = pr(m, 'a');
c.eq(m.scene, 'options', 'OPTIONS opened');
for (const k of ['down', 'down', 'down', 'up', 'up', 'up']) m = pr(m, k);
m = pr(m, 'b');
while (C.titleRows(m)[m.cur].id !== 'new') m = pr(m, 'up');
m = pr(m, 'a');
c.eq(m.scene, 'zone', 'NEW GAME: the zone picker');
for (const k of ['down', 'up', 'down', 'up']) m = pr(m, k);
while (m.scene === 'zone') m = pr(m, 'a');
if (m.scene === 'fmode') { for (const k of ['down', 'up', 'down', 'up']) m = pr(m, k); m = pr(m, 'a'); }
c.eq(m.scene, 'card', 'the chapter card');
for (const k of DIRS) m = pr(m, k);

/* ------------------------------------------------------------------ the story's overworld (the Johto opening, as martmusic_test plays it) */
{
  const d = makeDriver(G, 7, JOHTO);
  const press0 = d.press, tick0 = d.tick;
  d.press = (k) => { const b = d.c, n0 = au.state().log.length; const fx = press0(k); au.step(b, d.c, k, inMenuOf(d.c), fx); rows.push({ where: where(b), k, moved: JSON.stringify(b) !== JSON.stringify(d.c), got: heard(n0) }); return fx; };
  d.tick = (n = 1, held = null) => { for (let i = 0; i < n; i++) { const b = d.c, f0 = d.fx.length; tick0(1, held); au.step(b, d.c, null, inMenuOf(d.c), d.fx.slice(f0)); } };
  d.newGame(); d.tick(30);
  for (const k of ['down', 'down', 'left', 'left', 'right', 'up', 'left']) { d.press(k); for (let i = 0; i < 20 && d.c.ow && d.c.ow.player.walk; i++) d.tick(); }
  d.press('start'); for (const k of ['down', 'down', 'up', 'down']) d.press(k); d.press('b');
  const answer = (ch) => { for (const k of ['down', 'up', 'down', 'up']) d.press(k); return ch.kind === 'starter' ? 2 : ch.cur; };   // the D-pad on every YES / NO first
  d.go(9, 3); d.scene(answer); d.go(9, 2); d.idle();
  d.go(10, 3); d.scene(answer); d.door(0); d.scene(answer); d.idle();
  d.walk(10, 9); d.step('up'); d.walk(6, 7);
  const o = d.c.ow.objs.find((x) => x.id === 5); d.go(o.x, o.y + 2); d.go(o.x, o.y + 1); d.face('up'); d.press('a');
  d.scene(answer);
  c.eq(d.c.run && d.c.run.starter, 158, 'the opening played to the starter (Totodile)');
  c.ok(rows.some((r) => r.where.includes(':yes-no') && isDir(r.k) && r.moved), 'the opening reached a YES / NO and moved its cursor with the D-pad');
  c.ok(rows.some((r) => r.where.includes(':start-menu') && isDir(r.k) && r.moved), 'the START menu\'s cursor moved with the D-pad');
  c.ok(rows.some((r) => r.where === 'ow' && isDir(r.k) && r.moved), 'the player walked with the D-pad');
  const startOpen = rows.find((r) => r.k === 'start' && r.where === 'ow');
  c.eq(startOpen && startOpen.got, ['SE-WIN-OPEN'], 'opening the START menu keeps its sound');
}

/* ------------------------------------------------------------------ the world map and a node's menu */
{
  const toWorld = (x) => { for (let i = 0; i < 2000 && x.scene !== 'world'; i++) { if (x.scene === 'card') { x = C.tick(x).model; x = C.press(x, 'a').model; continue; } if (x.scene === 'ow' && x.owMenu) { const kk = C.view(x).owMenu.rows.map((r) => r.id).indexOf('world'); x = C.press(x, x.owMenu.cur !== kk ? 'down' : 'a').model; continue; } if (x.owNote) { x = C.press(x, 'a').model; continue; } if (x.scene === 'ow' && x.ow && i % 30 === 29) { x = C.press(x, 'start').model; continue; } x = C.tick(x).model; } return x; };
  const pk = G.regions.johto.pack, run = { starter: 155, roster: [P.newMember(pk, 155, 9)], cleared: 3, at: 'violet', bag: { 17: 2 }, region: 'johto', money: 3000, box: [], dex: { seen: [155], caught: [155] }, repel: 0, center: 'violet' };
  let w = toWorld(C.press(C.init({ seed: 3, saved: { run, battle: null, at: 1 } }), 'a').model);
  c.eq(w.scene, 'world', 'the world map');
  for (const k of ['left', 'right', 'up', 'down', 'right', 'left']) { w = pr(w, k); for (let i = 0; i < 200 && w.walk; i++) w = tk(w); }
  for (let i = 0; i < 4 && !w.wmenu; i++) { w = pr(w, 'a'); for (let j = 0; j < 300 && w.walk; j++) w = tk(w); }
  c.ok(!!w.wmenu, 'a node\'s menu opened (A)');
  for (const k of ['down', 'down', 'up', 'down', 'up', 'up']) w = pr(w, k);
  w = pr(w, 'b');
  c.ok(rows.some((r) => r.where === 'world:menu' && isDir(r.k) && r.moved), 'the node menu\'s cursor moved with the D-pad');
}

/* ------------------------------------------------------------------ a QUICK BATTLE's map, from the fresh profile */
{
  let q = fresh;
  while (C.titleRows(q)[q.cur].id !== 'quick') q = C.press(q, 'down').model;
  q = pr(q, 'a');
  const mode = (x) => { const st = C.stage(x); return st.game.tactics.view(st.model).mode; };
  for (let i = 0; i < 900 && mode(q) !== 'free'; i++) { if (mode(q) === 'busy') q = tk(q); else q = pr(q, 'a'); }
  c.eq(mode(q), 'free', 'the quick battle\'s map takes the D-pad');
  c.eq(C.stage(q).model.gx && C.stage(q).model.gx.tick, false, 'the battle map on a fresh profile: CLICK OFF');
  // a unit of yours: the cursor starts on it; A chooses it, the D-pad walks its range, A again opens the action menu
  q = pr(q, 'a');
  c.eq(mode(q), 'select', 'A chose a unit');
  for (const k of ['right', 'left', 'down', 'up']) q = pr(q, k);
  q = pr(q, 'a'); for (let i = 0; i < 200 && mode(q) === 'busy'; i++) q = tk(q);
  if (mode(q) === 'action') { for (const k of ['down', 'down', 'up', 'down']) q = pr(q, k); q = pr(q, 'b'); for (let i = 0; i < 200 && mode(q) === 'busy'; i++) q = tk(q); }
  c.ok(rows.some((r) => r.where === 'quick:action' && isDir(r.k) && r.moved), 'the action menu\'s cursor moved with the D-pad');
  while (mode(q) !== 'free') { q = pr(q, 'b'); for (let i = 0; i < 200 && mode(q) === 'busy'; i++) q = tk(q); }
  for (const k of ['right', 'right', 'down', 'down', 'left', 'left', 'up', 'up']) q = pr(q, k);
  // the map menu (A on an empty cell), its OPTIONS page
  const st0 = C.stage(q), occ = new Set(st0.model.sim.units.filter((u) => u.hp > 0).map((u) => u.at !== undefined ? u.at : u.cell));
  for (let i = 0; i < 40 && mode(q) === 'free'; i++) { q = pr(q, i % 2 ? 'up' : 'right'); const t2 = C.press(q, 'a').model; if (mode(t2) === 'mapmenu') { q = pr(q, 'a'); break; } }
  c.eq(mode(q), 'mapmenu', 'A on an empty cell: the map menu');
  for (const k of ['down', 'down', 'up', 'down', 'up', 'up']) q = pr(q, k);
  const T = C.stage(q).game.tactics, mrows = () => T.view(C.stage(q).model).menu.rows.map((r) => r.id);
  while (mrows()[C.stage(q).model.menu.cursor] !== 'gxOptions') q = pr(q, 'down');
  q = pr(q, 'a');
  const oro = mrows();
  c.eq(T.view(C.stage(q).model).menu.rows.find((r) => r.id === 'gxTick').label, 'CLICK OFF', 'the map menu\'s OPTIONS reads CLICK OFF on a fresh profile');
  for (const k of ['down', 'down', 'up', 'up']) q = pr(q, k);
  c.ok(oro.includes('gxTick'), 'the OPTIONS page has the CLICK row');
}

/* ------------------------------------------------------------------ the verdict */
const dirRows = rows.filter((r) => isDir(r.k));
const moved = dirRows.filter((r) => r.moved);
const loud = dirRows.filter((r) => r.got.length);
const byWhere = {}; for (const r of moved) byWhere[r.where] = (byWhere[r.where] || 0) + 1;
console.log('D-pad presses that moved something, by screen: ' + J(byWhere));
c.ok(moved.length >= 40, 'the walk pressed the D-pad ' + dirRows.length + ' times, ' + moved.length + ' of them moving something');
c.eq(loud.map((r) => r.where + ' ' + r.k + ' -> ' + r.got.join(',')), [], 'NO D-pad press made a sound, on any screen');
const others = rows.filter((r) => ['a', 'b', 'start'].includes(r.k) && r.moved);
c.ok(others.some((r) => r.got.includes('se_select')) && others.some((r) => r.got.includes('se_back')), 'A and B still play their sounds (' + others.filter((r) => r.got.length).length + ' of ' + others.length + ')');
c.finish();
