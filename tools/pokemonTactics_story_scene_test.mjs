// tools/pokemonTactics_story_scene_test.mjs -- THE STORY'S SCENE GOLDENS: the picture of every kind of story scene, drawn by the game's own renderer
// (campaign_screen.js -> scene.js) at a fixed moment of a fixed play, FNV-1a hashed and compared with pokemonTactics/story.scene.golden.json (hashes
// only, never pixels): the chapter card, the overworld (a room, a town with its connected route drawn beside it), a ROM message box, the ROM
// emote, the yes / no box, the ROM Pokemon picture, the START menu, the Chronicle (EVENTS and LOG), the refusal note, the world map's story "!".
// Each picture is also written as a PNG (TACTICS_SHOTS, else the scratch folder) to be LOOKED at. Every picture must be more than one colour.
//   node tools/pokemonTactics_story_scene_test.mjs           TACTICS_UPDATE=1 rewrites the golden
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, tfile, fnv, outDir, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story scenes');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const P = await tmod('progress.js');
const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
const shots = process.env.TACTICS_SHOTS || outDir('story');
const got = {};
function grab(d, name) {
  const r = d.render(), colours = new Set();
  for (let i = 0; i < r.rgba.length; i += 4 * 37) colours.add((r.rgba[i] << 16) | (r.rgba[i + 1] << 8) | r.rgba[i + 2]);
  c.ok(colours.size > 3, name + ': the picture is drawn (' + colours.size + ' colours sampled)');
  got[name] = fnv(r.rgba);
  writePNG(path.join(shots, 'story_' + name + '.png'), 480, 320, scaleRGBA(240, 160, r.rgba, 2).rgba);
}
const d = makeDriver(G, 7);
d.press('a'); for (let i = 0; i < 4 && d.view().zones && d.view().zones[d.c.cur].id !== ZONE; i++) d.press('down'); d.press('a'); if (d.c.scene === 'fmode') d.press('a');   /* the CLASSIC / CASUAL picker comes before the story (merge with prod) */
c.eq(d.c.scene, 'card', 'NEW GAME in Kanto opens on chapter 1\'s card');
d.tick(40); grab(d, 'card'); d.card();
d.tick(30); grab(d, 'bedroom');
d.press('start'); d.tick(); c.ok(!!d.view().owMenu, 'START in the overworld opens the menu'); grab(d, 'menu');
d.press('b');
d.go(10, 2); d.idle();
d.go(4, 8); d.step('down'); d.tick(10); grab(d, 'pallet');
d.go(12, 2); d.press('up');
let emote = false, msg = false;
d.scene(null, 30000, () => {
  const v = d.view().ow;
  if (!emote && v.actors.some((a) => a.emote)) { emote = true; grab(d, 'emote'); }
  if (!msg && v.msg && v.msg.waiting) { msg = true; grab(d, 'message'); }
});
c.ok(emote && msg, 'Oak\'s scene showed the ROM emote and a ROM message box');
d.idle();
const ball = d.c.ow.objs.find((q) => q.id === 7);
d.go(ball.x, ball.y + 1); d.face('up'); d.press('a');
let pic = false, yn = false, k = 0;
d.scene((ch) => (ch.kind === 'yesno' ? (k++ === 0 ? 0 : 1) : ch.cur), 30000, () => {
  const v = d.view().ow;
  if (!pic && v.monpic && v.msg && v.msg.shown > 24) { pic = true; grab(d, 'monpic'); }
  if (!yn && v.choice) { yn = true; grab(d, 'yesno'); }
});
c.ok(pic && yn, 'the ball: the ROM Pokemon picture and the yes / no box');
d.idle();
d.press('select'); c.eq(d.c.scene, 'chron', 'SELECT opens the Chronicle'); d.tick(); grab(d, 'chronicle_events');
c.ok(d.view().chron.rows.length >= 3 && d.view().chron.rows.every((r) => r.text.length > 0), 'EVENTS lists the beats seen, each named by its ROM line', J(d.view().chron.rows));
d.press('right'); d.tick(); grab(d, 'chronicle_log');
c.ok(d.view().chron.total > 10, 'LOG lists the ROM lines shown', d.view().chron.total);
d.press('left'); d.press('a');
c.ok(!!d.c.replay && d.c.scene === 'ow', 'EVENTS -> A plays the beat again');
const keep = JSON.stringify(d.c.run.story);
for (let i = 0; i < 4000 && d.c.replay; i++) { const v = d.view().ow; if (v && (v.choice || (v.msg && (v.msg.more || v.msg.waiting)))) d.press('a'); else d.tick(); }
c.ok(!d.c.replay && d.c.scene === 'chron', 'the replay ends back in the Chronicle', d.c.scene);
c.eq(JSON.stringify(d.c.run.story), keep, 'a replay changes nothing of the story state');
d.press('b');
d.go(6, 8); d.scene();
c.eq(d.c.scene, 'deploy', 'leaving the lab: the rival -> the deploy screen'); grab(d, 'deploy_rival');
// the refusal and the world map's "!" (a schema-4 run continued at 3 / 5 stages won)
const rec = (k, at) => P.decodeSave(G.regions[ZONE].pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run: { starter: 4, roster: [P.newMember(G.regions[ZONE].pack, 4, 30)], cleared: k, at, bag: {}, region: ZONE }, battle: null, at: 1 }), G.story.stages.length, G.saveWorld);
const e = makeDriver(G, 3); e.c = G.C.init({ seed: 3, saved: rec(3, 'viridian-forest') }); e.press('a'); e.card();
const ws = G.regions[ZONE].world.map(3, 2).events.warps; e.door(ws.findIndex((w) => w.destGroup === 6 && w.destNum === 2));
const br = e.c.ow.objs.find((q) => q.id === 1); e.go(br.x, br.y + 1); e.face('up'); e.press('a');
for (let i = 0; i < 4000 && !e.c.owNote; i++) { const v = e.view().ow; if (v && v.msg && (v.msg.more || v.msg.waiting)) e.press('a'); else e.tick(); }
c.ok(!!e.c.owNote, 'Brock before Liam: the refusal note'); grab(e, 'refused');
// (schema 6: 5 old stages won = 6, Mt. Moon's chapter, walked from Route 3: the world map is START -> WORLD MAP, Route 3 marked "!")
const w = makeDriver(G, 5); w.c = G.C.init({ seed: 5, saved: rec(5, 'pewter') }); w.press('a'); w.card(); w.idle(); w.press('start');
{ const rows = w.view().owMenu.rows.map((r) => r.id); for (let i = 0; i < rows.indexOf('world'); i++) w.press('down'); w.press('a'); }
c.eq(w.c.scene, 'world', 'START -> WORLD MAP: the world map'); if (w.c.wmenu) w.press('b'); c.ok(!w.c.wmenu && w.c.scene === 'world', 'the node menu closed: the world map itself'); w.tick(20); grab(w, 'world_story_mark');
const GOLD = tfile('story.scene.golden.json');
if (process.env.TACTICS_UPDATE === '1' || !fs.existsSync(GOLD)) { fs.writeFileSync(GOLD, JSON.stringify({ schema: 1, note: 'FNV-1a of each story scene picture (240x160 RGBA); hashes only', frames: got }, null, 1) + '\n'); console.log('wrote ' + GOLD); }
const gold = JSON.parse(fs.readFileSync(GOLD, 'utf8'));
for (const k of Object.keys(got)) c.eq(got[k], gold.frames[k], 'scene ' + k + ' matches its golden hash');
console.log('screenshots: ' + shots);
c.finish();
