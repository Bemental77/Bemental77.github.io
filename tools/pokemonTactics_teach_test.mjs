// tools/pokemonTactics_teach_test.mjs -- TEACHING THE CATCH (RULES.md "Teaching the catch"): the ROM's own catching demonstration (FireRed's old man
// in Viridian City: his script's tutorial-battle special) plays when the story reaches it, with its Pokemon read from the ROM's code, the ROM's battle
// lines, the ball, its sounds and the caught song; START skips it with the story state unchanged; the world map and the overworld show where wild
// Pokemon live (the ROM wild table's Pokemon, a mark on each node that has them); the BAG says how a Poke Ball is used; THROW greyed says why.
// Johto: the SoulGold hack has no tutorial battle (its Route 29 catching lesson is talk), checked from the ROM.
//   node tools/pokemonTactics_teach_test.mjs            (PNGs for a person to look at: TACTICS_OUT/teach)
// NOTHING ROM-DERIVED IS WRITTEN HERE: expected values are ids, offsets, or read from the ROM at run time.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir, fnv } from './pokemonTactics_lib.mjs';
import { buildStoryGame, buildJohtoGame, makeDriver, playOpening, walkScript, ZONE, JOHTO, UV_PATH } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('teach');
const SHOTS = outDir('teach');
const png = (frame, name) => { writePNG(path.join(SHOTS, name + '.png'), 480, 320, scaleRGBA(240, 160, frame.rgba, 2).rgba); };
const CD = await tmod('catch_demo.js');
const { OPS_FRLG } = await tmod('script_ops_frlg.js');
const { OPS_EMER } = await tmod('script_ops_emer.js');
const { CATCH_T } = await tmod('model.js');
const { textScreens } = await tmod('scene_screen.js');
const { checkOps } = await tmod('story_contract.js');
const { encounterChance } = await tmod('world.js');
const { word } = await tmod('words.js');

c.eq({ fly: CD.DEMO_T.fly, drop: CD.DEMO_T.drop, wobble: CD.DEMO_T.wobble, settle: CD.DEMO_T.settle }, { fly: CATCH_T.fly, drop: CATCH_T.drop, wobble: CATCH_T.wobble, settle: CATCH_T.settle }, 'the demonstration\'s throw uses the battle\'s own ball frames (model.js CATCH_T)');
c.eq(checkOps(OPS_FRLG), [], 'the FireRed ops table still conforms (story_contract.js checkOps) with catchDemo');

const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const uv = new Uint8Array(fs.readFileSync(UV_PATH));
const R = G.regions[ZONE], M = R.storyMode, B = M.B;

/* ---- 1. the ROM: the special, its routine, its Pokemon, its lines ---- */
{
  const om = B.byId('old-man'), ev = R.world.map(om.map.group, om.map.num).events;
  const scr = ev.coords[om.trigger.coord].script - 0x08000000, w = walkScript(uv, OPS_FRLG, scr);
  c.ok(w.specials.has(OPS_FRLG.catchDemo.special), 'the old man\'s ROM script calls the tutorial special (0x' + OPS_FRLG.catchDemo.special.toString(16) + ')', J([...w.specials]));
  c.eq(OPS_FRLG.specials[OPS_FRLG.catchDemo.special], 'catchDemo', 'the special means the catching demonstration');
  const mon = CD.demoMon(uv, OPS_FRLG);
  c.ok(!!mon, 'demoMon reads the tutorial routine from the ROM code', J(mon));
  c.ok(mon && mon.table === OPS_FRLG.stdScripts - 4 * 0x1bc, 'the specials table the `special` handler loads ends where the std scripts begin (the handler\'s bound literal)', mon && mon.table.toString(16));
  c.ok(mon && R.pack.species[mon.species] && (R.pack.species[mon.species].label || R.pack.species[mon.species].name), 'its Pokemon is a species of the Ultra Violet table', J(mon));
  c.ok(mon && mon.level >= 1 && mon.level <= 100, 'its level is a level', J(mon));
  // the routine's own code: CreateMaleMon's arguments are the two movs the reader took (re-read here independently, by byte pattern)
  const u16 = (o) => uv[o] | (uv[o + 1] << 8);
  const ops16 = Array.from({ length: 8 }, (_, i) => u16(mon.fn + 2 * i));
  c.ok(ops16.includes(0x2100 | mon.species) && ops16.includes(0x2200 | mon.level), 'the routine moves the species into r1 and the level into r2', ops16.map((x) => x.toString(16)).join(' '));
  const name = R.pack.species[mon.species].label || R.pack.species[mon.species].name;
  const T = OPS_FRLG.catchDemo.text, buf = { [OPS_FRLG.catchDemo.bufMon]: name, [OPS_FRLG.catchDemo.bufItem]: 'X' };
  for (const k of ['appeared', 'what', 'used', 'gotcha']) {
    const sc = textScreens(uv, OPS_FRLG, T[k], { buf });
    c.ok(sc.length >= 1 && sc[0].lines[0].length > 0, 'the ROM line ' + k + ' decodes (' + sc.map((s) => s.lines.join('/')).join(' | ').length + ' characters)');
    c.ok(uv[T[k] - 1] === 0xff, 'the ROM line ' + k + ' starts a string (the byte before it ends the one before)');
  }
  c.ok(textScreens(uv, OPS_FRLG, T.appeared, { buf })[0].lines.join(' ').includes(name), 'the wild line names the ROM species (buffer code ' + OPS_FRLG.catchDemo.bufMon + ')');
  c.ok(textScreens(uv, OPS_FRLG, T.gotcha, { buf })[0].lines.join(' ').includes(name), 'the caught line names it too');
  c.ok(textScreens(uv, OPS_FRLG, T.used, { buf })[0].lines.join(' ').includes('X'), 'the used line names the item (buffer code 0x16)');
  c.eq(textScreens(uv, OPS_FRLG, T.appeared, { buf }).length, 1, 'a battle line\'s trailing prompt is not an empty box of its own');
  const song = CD.caughtSong(uv, OPS_FRLG, T.gotcha);
  c.ok(song > 0, 'the caught line plays a ROM song ({PLAY_BGM}, read from the line)', song);
}

/* ---- 2. played: the old man's scene through the campaign, as a player walks onto it ---- */
function toOldMan(seed = 7) {
  const d = makeDriver(G, seed);
  const r = playOpening(d, { ball: 7 });
  const S = d.S();
  for (const id of ['oaks-parcel', 'pokedex']) M.runBeat(S, B.byId(id), { pick: d.c.run.starter });
  S.at = { map: { group: 3, num: 1 }, x: 20, y: 10, dir: 'up' };
  d.c.ow = M.town.enter(S, S.at, { area: B.chapters.find((ch) => ch.id === 'old-man').area }); d.c.ow.events = []; d.c.scene = 'ow';
  d.tick(5); d.idle();
  for (let k = 0; k < 6 && !d.running(); k++) { if (d.c.scene === 'card') d.card(); d.idle(); if (d.where().endsWith(' 20,8') || d.running()) break; d.press('up'); d.tick(18); }
  return { d, ok: r.ok };
}
function toOldManIdle(seed = 7) {
  const d = makeDriver(G, seed);
  playOpening(d, { ball: 7 });
  const S = d.S();
  for (const id of ['oaks-parcel', 'pokedex']) M.runBeat(S, B.byId(id), { pick: d.c.run.starter });
  S.at = { map: { group: 3, num: 1 }, x: 20, y: 10, dir: 'up' };
  d.c.ow = M.town.enter(S, S.at, { area: B.chapters.find((ch) => ch.id === 'old-man').area }); d.c.ow.events = []; d.c.scene = 'ow';
  d.tick(5); d.idle(); if (d.c.scene === 'card') d.card(); d.idle();
  return { d };
}
const snap = (S) => JSON.parse(J({ vars: S.vars, flags: S.flags, items: S.items || {} }));
/** what a scene changed: every var / flag / item whose value differs, with its new value (0x8000.. scratch vars left out: the engine's temporaries) */
const delta = (a, b) => { const out = {}; for (const k of ['vars', 'flags', 'items']) for (const key of new Set([...Object.keys(a[k]), ...Object.keys(b[k])])) { if (k === 'vars' && +key >= 0x8000) continue; if (J(a[k][key]) !== J(b[k][key])) out[k + ':' + key] = b[k][key]; } return J(out); };
let headless, played;
{
  const S = M.freshStory(1);
  for (const id of ['oak-stops-you', 'lab-intro', 'starter', 'lab-rival', 'oaks-parcel', 'pokedex']) M.runBeat(S, B.byId(id), { pick: 4 });
  const s0 = snap(S), r = M.runBeat(S, B.byId('old-man'), { pick: 4 });
  c.eq(r.stop, null, 'headless (settle / migration): the old man\'s scene runs to its end through the demonstration');
  headless = delta(s0, snap(S));
  c.ok(headless.includes('"vars:' + 0x4051 + '":2'), 'headless: the scene sets the old man\'s ROM var (the chapter\'s end)', headless);
}
{
  const { d, ok } = toOldMan();
  const s0 = snap(d.S());
  c.ok(ok && d.running(), 'the old man\'s scene starts when the player walks onto it', d.where());
  const steps = [], sfx = [], seenStep = new Set(), shot = new Set();
  let songAt = null, sawDemo = false, msgs = [], after = null, music0 = d.c.ow.music;
  const res = d.scene(null, 30000, () => {
    const o = d.c.ow, v = d.view().ow;
    if (!v.demo && sawDemo && after === null) after = o.music;
    if (v.demo) {
      sawDemo = true;
      if (!seenStep.has(v.demo.step)) { seenStep.add(v.demo.step); steps.push(v.demo.step); }
      if (!shot.has(v.demo.step) && (v.demo.step === 'throw' || o.demo.t >= 1)) { shot.add(v.demo.step); png(d.render(), 'demo-' + v.demo.step); }   // a line once printed; the throw as it leaves the hand
      if (v.demo.step === 'throw' && o.demo.t === 30) png(d.render(), 'demo-throw-wobble');
      if (o.demo.sfx && !sfx.some((q) => q.at === o.demo.sfxAt)) sfx.push({ at: o.demo.sfxAt, key: o.demo.sfx });
      if (v.demo.step === 'gotcha' && songAt === null) songAt = o.music;
      if (v.msg && msgs[msgs.length - 1] !== v.msg.addr) msgs.push(v.msg.addr);
    }
  });
  c.ok(sawDemo, 'the demonstration plays (it used to be skipped: the special did nothing)');
  c.eq(steps, ['appear', 'what', 'used', 'throw', 'gotcha'], 'its steps in the ROM\'s order: the wild Pokemon, the old man\'s choice, the ball, the throw, the catch');
  const T = OPS_FRLG.catchDemo.text;
  c.eq(msgs, [T.appeared, T.what, T.used, T.gotcha], 'the four ROM battle lines are shown in order');
  c.eq(sfx.map((q) => q.key), ['se_ball_throw', 'se_ball_bounce', 'se_ball_wobble', 'se_ball_wobble', 'se_ball_wobble', 'se_ball_click'], 'the ball\'s sounds: throw, bounce, three wobbles, the click (the tutorial\'s catch is certain)');
  c.eq(songAt, CD.caughtSong(uv, OPS_FRLG, T.gotcha), 'the caught line starts the ROM song it names');
  const mon = CD.demoMon(uv, OPS_FRLG);
  c.ok(d.fx.some((e) => e.type === 'owAudio' && e.kind === 'cry' && e.id === mon.species), 'the wild Pokemon\'s cry plays when it appears');
  c.ok(res === 'card' || res === 'idle', 'the scene ends (the next chapter\'s card)', res);
  played = delta(s0, snap(d.S()));
  c.ok(played.includes('"vars:' + 0x4051 + '":2'), 'played: the scene ends with the ROM var the headless run sets', played);
  c.eq(after, music0, 'after the demonstration the map\'s music is back');
}
{
  // START during the demonstration: done at once, the same story state
  const { d } = toOldMan(11);
  const s0 = snap(d.S());
  for (let i = 0; i < 4000 && !(d.c.ow && d.c.ow.demo); i++) { const v = d.view().ow; if (v && v.msg && (v.msg.more || v.msg.waiting)) d.press('a'); else d.tick(); }
  c.ok(!!(d.c.ow && d.c.ow.demo), 'the demonstration is reached (seed 11)');
  d.press('start'); d.tick();
  c.ok(!d.c.ow || !d.c.ow.demo, 'START ends the demonstration at once');
  d.scene();
  c.eq(delta(s0, snap(d.S())), played, 'START during the demonstration: the scene changes exactly what the played scene changes');
}
{
  // B held fast-forwards it (the scene's own rule)
  const { d } = toOldMan(13);
  let n = 0, saw = false;
  for (; n < 6000 && d.running(); n++) { const v = d.view().ow; if (v.demo) saw = true; if (v.msg && (v.msg.more || v.msg.waiting)) d.press('a'); else d.tick(1, { b: true, start: false, dir: null }); }
  c.ok(saw && !d.running(), 'holding B plays the scene with the demonstration through (fast)', n);
}

/* ---- 3. where wild Pokemon live: the world map, the node menu, the overworld ---- */
const P = await tmod('progress.js');
function worldAt(at, cleared) {
  const d = makeDriver(G, 9);
  const run = { starter: 4, roster: [P.newMember(R.pack, 4, 20)], cleared, at, bag: { 1: 3 }, region: ZONE };
  d.c = G.C.init({ seed: 9, saved: P.decodeSave(R.pack, J({ v: 4, kind: 'tactics.campaign', run, battle: null, at: 1 }), G.story.stages.length, G.saveWorld) });
  d.press('a'); d.card();
  for (let i = 0; i < 20 && d.c.scene !== 'world'; i++) { if (d.c.scene === 'ow') { d.press('start'); d.tick(); const v = d.view(); if (v.owMenu) { const k = v.owMenu.rows.findIndex((r) => r.id === 'world'); for (let j = 0; j < k; j++) d.press('down'); d.press('a'); } } else { d.press('a'); d.tick(); } }
  d.c.wmenu = null;
  return d;
}
{
  const d = worldAt('route1', 5), NODES = R.region.nodes, v = d.view();
  c.eq(d.c.scene, 'world', 'the world map');
  c.eq(v.nodes.filter((n) => n.wild).map((n) => n.id), NODES.filter((n) => n.wild && n.field).map((n) => n.id), 'every node with a ROM wild table (and a wild field) is marked wild');
  png(d.render(), 'world-map-marks');
  // v1.1.5 (the owner: "World map has terrible overlap of which wild pokemon are there, it should show that after choosing wild pokemon on that
  // stage"): the map cursor opens no WILD POKeMON box; the node's menu shows it once its WILD POKeMON row is chosen
  c.ok(NODES.every((_, i) => { d.c.wsel = i; return !d.view().wildHere; }), 'the map cursor opens no WILD POKeMON box on any node');
  const ring = 6, menuOf = (v) => v.menu ? { x: v.menu.x - ring, y: v.menu.y - ring, w: v.menu.w + 2 * ring, h: v.menu.rows.length * v.menu.pitch + 2 * ring } : null;
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const id of ['route1', 'viridian-forest', 'route24']) {
    const i = NODES.findIndex((n) => n.id === id), n = NODES[i], want = [...new Set(n.wild.slots.map((q) => q.species))];
    d.c.wsel = i; d.c.wmenu = null;
    if (!G.C.view(d.c).nodes[i].open) { c.ok(true, id + ' (not open yet)'); continue; }
    d.c.run.at = id; d.c.wmenu = { cursor: 0, top: 0 };
    const rows = G.C.menuRows(d.c, i), k = rows.findIndex((r) => r.id === 'wild');
    for (let j = 0; j < k; j++) d.press('down');
    const v = d.view(), w = v.wildPrev;
    c.eq(d.c.wmenu && rows[d.c.wmenu.cursor] && rows[d.c.wmenu.cursor].id, 'wild', id + ': the menu\'s cursor is on WILD POKeMON');
    c.ok(v.menu && v.menu.cursor >= 0 && v.menu.cursor < v.menu.rows.length, id + ': and that row is on screen');
    c.eq(w && w.mons, want, id + ': choosing WILD POKeMON shows the ROM table\'s Pokemon, each once, in slot order');
    const lo = Math.min(...n.wild.slots.map((q) => q.min)), hi = Math.max(...n.wild.slots.map((q) => q.max));
    c.eq(w && w.levels, lo === hi ? '{LV}' + lo : '{LV}' + lo + '-' + hi, id + ': and their ROM levels');
    const per = w ? Math.floor(w.w / 24) : 0;
    c.ok(w && per * w.rows >= Math.min(want.length, per * 3) && w.y - ring >= 0 && w.y + w.h + ring <= 160 && w.x - ring >= 0 && w.x + w.w + ring <= 240, id + ': the box holds its Pokemon inside 240x160, its ROM frame too', J(w && [w.x, w.y, w.w, w.h, w.rows]));
    c.ok(w && !overlap({ x: w.x - ring, y: w.y - ring, w: w.w + 2 * ring, h: w.h + 2 * ring }, menuOf(v)), id + ': the box\'s frame is not over the menu\'s', J(w && [w.x, menuOf(v)]));
    c.ok(!v.wildHere, id + ': and no second WILD box');
    png(d.render(), 'world-menu-wild-' + id);
  }
  const k = NODES.findIndex((n) => n.id === 'pallet'); d.c.wsel = k; d.c.wmenu = null;
  c.ok(!d.view().wildHere, 'a town (no wild table): no WILD box');
  // the node menu: WILD POKeMON shows who, the chance, how
  d.c.wsel = NODES.findIndex((n) => n.id === 'route1'); d.c.run.at = 'route1'; d.c.wmenu = { cursor: 0, top: 0 };
  { const rows = G.C.menuRows(d.c, d.c.wsel), k1 = rows.findIndex((r) => r.id === 'wild'); for (let j = 0; j < k1; j++) d.press('down'); }
  const wp = d.view().wildPrev, r1 = NODES[d.c.wsel];
  c.ok(!!wp, 'the cursor on WILD POKeMON opens its box');
  c.eq(wp && wp.mons, [...new Set(r1.wild.slots.map((q) => q.species))], 'it shows the route\'s ROM Pokemon');
  c.eq(wp && [wp.label, wp.hint], [word('wildChance', { n: encounterChance(r1.wild.rate) }), word('wildHint')], 'with the arrival chance and how to catch (site words)');
  png(d.render(), 'world-menu-wild');
}
{
  // the overworld: Route 1 entered on foot shows who lives there for a moment, then not; never over a scene
  const d = makeDriver(G, 7);
  playOpening(d, { ball: 7 }); d.card(); d.idle();
  d.travel(3, 0); const r = d.exit('up');
  const v = d.view(), n = R.region.nodes.find((q) => q.id === 'route1');
  c.eq([r, d.where().split(' ')[0]], ['map', n.wild.group + '.' + n.wild.num], 'walked north out of Pallet onto Route 1');
  c.eq(v.owWildBox && v.owWildBox.mons, [...new Set(n.wild.slots.map((q) => q.species))], 'the overworld shows Route 1\'s ROM wild Pokemon on arrival');
  c.eq(v.owWildBox && v.owWildBox.hint, word('owWildHint'), '...and where they are caught: the world map, with ENCOUNTERS OFF (the story driver\'s default)');
  d.c.enc = 'rom'; c.eq(d.view().owWildBox && d.view().owWildBox.hint, word('owWildHintGrass'), '...and with ENCOUNTERS on: in the tall grass (the overworld encounters)'); d.c.enc = 'off';
  c.ok(!d.view().owWild, 'the box is not the [ow-wild] encounter intro (v.owWild)');
  png(d.render(), 'ow-route1-wild');
  const T0 = (await tmod('campaign.js')).OW_WILD_T;
  d.tick(T0 + 2);
  c.ok(!d.view().owWildBox, 'it goes after OW_WILD_T frames (' + T0 + ')');
  d.travel(3, 0); // back into Pallet: a town has no wild table
  c.ok(!d.view().owWildBox, 'a map with no wild table shows none');
}

/* ---- 4. the BAG says how a Poke Ball is used; the Mart says how many you have ---- */
{
  const d = worldAt('viridian', 5);
  d.press('a'); const rows = G.C.menuRows(d.c, d.c.wsel); d.c.wmenu.cursor = rows.findIndex((r) => r.id === 'bag'); d.press('a');
  c.eq(d.c.scene, 'bag', 'the BAG from the world map');
  for (let i = 0; i < 8 && !(d.view().list.rows || []).some((q) => q.id === 1); i++) d.press('right');   // [bag] the Poke Balls pocket
  const v = d.view(), ball = v.list.rows.find((q) => q.id === 1);
  c.ok(ball && !ball.grey && ball.count === word('times', { n: 3 }), 'a Poke Ball is listed with its count, not greyed', J(ball));
  d.c.bagUi.cur = v.list.rows.findIndex((q) => q.id === 1);
  c.eq(d.view().side.tag, word('cThrow'), 'its tag says THROW (was NO EFFECT)');
  d.press('a'); c.eq(d.c.bagUi.acts && d.c.bagUi.acts[0], 'use', 'A on it: the item menu, Use first');
  d.press('a');
  c.eq(d.view().msg, [word('ballHint')], 'Use on it says where it is used');
  png(d.render(), 'bag-ball');
}
{
  const d = worldAt('viridian', 5); d.c.run.money = 5000;
  d.press('a'); const rows = G.C.menuRows(d.c, d.c.wsel), mi = rows.findIndex((r) => r.id === 'mart');
  if (mi >= 0) {
    d.c.wmenu.cursor = mi; d.press('a'); for (let i = 0; i < 30; i++) d.tick();
    d.press('a'); d.tick(10); d.press('a'); d.tick(10);
    const m = d.view().mart;
    c.ok(m && m.item && m.item.id === 1 && /3/.test(m.item.inBag), 'the Mart\'s buy list shows the Poke Balls in the bag (the ROM\'s In Bag line)', J(m && m.item));
    png(d.render(), 'mart-in-bag');
  } else c.ok(false, 'Viridian has a MART row');
}

/* ---- 5. THROW greyed says why (the battle) ---- */
{
  const L = await import(new URL('./pokemonTactics_genre_lib.mjs', import.meta.url).href);
  const GG = L.G, C2 = GG.C;
  for (const [bag, want] of [[{}, 'cNoBall'], [{ 1: 5 }, 'cTooFar']]) {
    const run = { starter: 155, roster: [{ ...P.newMember(L.pack, 155, 9) }], cleared: 1, at: 'route29', bag, region: 'johto' };
    let cm = C2.init({ seed: 3, saved: { run, battle: null, at: 0 }, speed: '4x' });
    cm = GG.press(cm, 'a').model; cm = GG.press(cm, 'a').model;
    const rows = C2.menuRows(cm, GG.region.nodes.findIndex((n) => n.id === 'route29')); cm.wmenu.cursor = rows.findIndex((r) => r.id === 'wild');
    cm = GG.press(cm, 'a').model; cm = GG.press(cm, 'start').model;
    for (let i = 0; i < 20000 && cm.scene === 'battle' && C2.stage(cm).game.tactics.busy(cm.inner); i++) cm = GG.tick(cm).model;
    const T2 = C2.stage(cm).game.tactics, s = cm.inner.sim, u = s.units.find((x) => x.side === 0 && x.alive);
    const near = s.units.some((x) => x.alive && x.side === 1 && x.wild && (Math.abs((x.cell % s.terrain.w) - (u.cell % s.terrain.w)) + Math.abs(((x.cell / s.terrain.w) | 0) - ((u.cell / s.terrain.w) | 0))) <= 2);
    cm = { ...cm, inner: { ...cm.inner, cursor: u.cell } }; cm = GG.press(cm, 'a').model; cm = GG.press(cm, 'a').model;
    for (let i = 0; i < 200 && T2.busy(cm.inner); i++) cm = GG.tick(cm).model;
    const mv = T2.view(cm.inner).menu, ti = mv ? mv.rows.findIndex((r) => r.id === 'throw') : -1;
    if (ti < 0 || near) { c.ok(near, 'THROW row present (' + want + ')', J(mv && mv.rows.map((r) => r.id))); continue; }
    c.ok(mv.rows[ti].disabled, 'THROW is greyed (' + want + ')');
    cm.inner.menu.cursor = ti; cm = GG.press(cm, 'a').model;
    const why = T2.view(cm.inner).menu && T2.view(cm.inner).menu.why;
    c.eq(why && why.lines, [word('cThrow'), word(want)], 'A on the greyed THROW says why: ' + word(want));
    if (want === 'cTooFar') png(GG.render(cm), 'throw-why');
  }
}

/* ---- 6. Johto: the SoulGold hack keeps no tutorial battle (its Route 29 lesson is talk) ---- */
{
  const J2 = await buildJohtoGame();
  const RJ = J2.regions[JOHTO], BJ = RJ.storyMode.B, sg = (await import(new URL('./pokemonTactics_lib.mjs', import.meta.url).href)).readRom();
  c.ok(!OPS_EMER.catchDemo && !Object.values(OPS_EMER.specials).includes('catchDemo'), 'the Emerald-engine ops table has no catching demonstration');
  const bt = BJ.byId('catch-tutorial'), o = RJ.world.map(bt.map.group, bt.map.num).events.objects.find((q) => q.localId === bt.trigger.object);
  const w = walkScript(sg, OPS_EMER, o.script - 0x08000000);
  c.ok(w.texts.length >= 3 && w.specials.size === 0 && !w.unknown.length, 'the Route 29 catching lesson (beat catch-tutorial) is the ROM\'s talk: ' + w.texts.length + ' lines, no special, no battle');
  const area = BJ.chapters.find((ch) => ch.id === bt.chapter || (ch.beats || []).some((b) => b.id === bt.id));
  c.ok(area && area.walk && area.area.some((m) => m[0] === bt.map.group && m[1] === bt.map.num), 'its map is walked in the chapter that holds it (' + (area && area.id) + ')');
}

/* ---- 7. (TACTICS_BROWSER=1) the phone: the page at 390x844 continues a save made just before the old man, walks onto him and plays the
 *      demonstration; screenshots of the page (the touch layout around the picture) for a person to look at ---- */
if (process.env.TACTICS_BROWSER === '1') {
  const { startServer, stopServer, reapLeaks, BASE, CDP0, sleep } = await import('./pokemonTactics_lib.mjs');
  const { encodeSave } = P;
  const { withBrowser } = await import('./headless_cdp.mjs');
  const { d } = (() => { const r = toOldManIdle(); return r; })();
  const rec = G.C.saveRecord(d.c);
  c.ok(rec && rec.key === 'campaign', 'Node: the run before the old man has a campaign save');
  const text = encodeSave(rec.record.run, rec.record.battle, 1, rec.record.after || null);
  let srv = null;
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
      await page.setViewport(390, 844, { mobile: true, dpr: 2 });
      const H = 'window.__tacticsHub', ev = (q) => page.eval(q);
      const boot = async () => { await page.navigate(BASE + '/pokemonTactics/?seed=7'); const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 }); c.eq(st, 'ready', 'browser: the page boots', await ev(`${H}.error`)); await sleep(300); };
      await boot(); await ev(`localStorage.clear(); localStorage.setItem('tactics.anim', 'map'); localStorage.setItem('tactics.campaign.v1', ${J(text)})`); await boot();
      await ev(`${H}.pause(true)`);
      await page.waitFor(`!${H}.uv || ${H}.uv.state !== 'loading'`, { timeoutMs: 180000 });
      for (let i = 0; i < 40; i++) { const sc = await ev(`${H}.campaign().scene`); if (sc === 'ow' && await ev(`(() => { const o = ${H}.campaign().ow; return !!o && o.fade.level === o.fade.target; })()`)) break; await ev(`${H}.press('a')`); await ev(`${H}.tick(20)`); }
      const where = await ev(`(() => { const o = ${H}.campaign().ow; return o ? o.map.group + '.' + o.map.num + ' ' + o.player.x + ',' + o.player.y : ${H}.campaign().scene; })()`);
      c.ok(/^3\.1 /.test(where), 'browser: CONTINUE opens Viridian City (the old man\'s chapter)', where);
      await page.screenshot(path.join(SHOTS, 'phone-0-viridian.png'));
      const steps = [], shots = new Set();
      for (let i = 0; i < 4000; i++) {
        const st = await ev(`(() => { const c = ${H}.campaign(), o = c.ow; if (!o) return { scene: c.scene }; const v = ${H}.cview().ow || {}; return { scene: c.scene, demo: o.demo ? ['appear', 'what', 'used', 'throw', 'gotcha'][o.demo.step] : null, t: o.demo ? o.demo.t : 0, run: !o.vm.done || !!o.vm.wait, more: !!(v.msg && (v.msg.more || v.msg.waiting)), at: o.player.x + ',' + o.player.y }; })()`);
        if (st.scene !== 'ow') break;
        if (st.demo && !steps.includes(st.demo)) steps.push(st.demo);
        if (st.demo && !shots.has(st.demo) && (st.demo === 'throw' || st.t >= 1)) { shots.add(st.demo); await page.screenshot(path.join(SHOTS, 'phone-' + steps.length + '-' + st.demo + '.png')); }
        if (st.demo === 'throw' && st.t >= 40 && !steps.includes('wobble')) { steps.push('wobble'); await page.screenshot(path.join(SHOTS, 'phone-wobble.png')); }
        if (!st.run && steps.length) break;
        if (!st.run) { await ev(`${H}.press('up')`); await ev(`${H}.tick(18)`); continue; }
        if (st.more) await ev(`${H}.press('a')`);
        await ev(`${H}.tick(2)`);
      }
      c.eq(steps.filter((x) => x !== 'wobble'), ['appear', 'what', 'used', 'throw', 'gotcha'], 'browser (390x844): the old man\'s demonstration plays on the page, step by step');
      const words = await ev(`${H}.said()`);
      c.ok(Array.isArray(words), 'browser: the page reports what it drew');
    });
  } catch (e) {
    c.ok(false, 'the browser journey ran to the end', String((e && e.stack) || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}
console.log('screenshots: ' + SHOTS);
c.finish();
