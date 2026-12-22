// tools/pokemonTactics_story_unstuck_test.mjs -- (1.1.2) A SAVED PLACE THE PLAYER CANNOT WALK FROM IS NEVER ENTERED. The owner, on 1.1.0: "Hitting
// story button in cerulean city before beating the rival spawns you in the water... it has be soft locked now, I cannot fight the rival anymore".
// The story keeps where the player last stood (S.at) and STORY at a world-map town / CONTINUE enters there. A place on water the story cannot SURF
// on yet, in a wall, off the map or shut in is now replaced by the chapter's own start (else the town's spot, else the file's start), and the save
// is mended there -- so a run already stuck that way walks again on its next STORY or CONTINUE. A place the player can walk from is kept.
//   node tools/pokemonTactics_story_unstuck_test.mjs
import { makeCounter, J, tmod } from './pokemonTactics_lib.mjs';
import { makeWalker } from './pokemonTactics_story_walk.mjs';
import { buildStoryGame, buildJohtoGame, makeDriver, ZONE, JOHTO } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story unstuck');
const P = await tmod('progress.js');
const K = await buildStoryGame();
if (!K) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const R = K.regions[ZONE], W = R.world, M = R.storyMode, B = M.B, ops = M.ops;
const water = ops.waterBehaviors || [];
const wetAt = (W0, a) => { const m = W0.map(a.map.group, a.map.num); return water.includes(m.behavior[a.y * m.width + a.x]); };
const here = (d) => ({ map: { ...d.c.ow.map }, x: d.c.ow.player.x, y: d.c.ow.player.y });
const same = (a, b) => a.map.group === b.map.group && a.map.num === b.map.num && a.x === b.x && a.y === b.y;
/** a water tile of map g.n next to dry land (the river the owner landed in) */
function waterNear(W0, g, n) {
  const m = W0.map(g, n);
  for (let y = 1; y < m.height - 1; y++) for (let x = 1; x < m.width - 1; x++) if (water.includes(m.behavior[y * m.width + x]) && [[0, 1], [1, 0], [-1, 0], [0, -1]].some(([dx, dy]) => { const i = (y + dy) * m.width + x + dx; return !m.collision[i] && !water.includes(m.behavior[i]); })) return { map: { group: g, num: n }, x, y, dir: 'down' };
  return null;
}
/** the world map's node menu at `node`, then its STORY row */
function storyAt(d, node, at = null) {
  if (d.c.scene === 'ow') { d.press('start'); { const w = d.view().owMenu.rows.findIndex((r) => r.id === 'world'); for (let i = 0; i < w; i++) d.press('down'); } d.press('a'); }   // START -> WORLD MAP (story_mode OW_MENU: chronicle, party, bag, save, world)
  c.eq(d.c.scene, 'world', 'on the world map');
  if (at) d.S().at = { ...at };                                // the saved place (WORLD MAP keeps the tile it was picked on: set after it)
  if (d.c.wmenu) d.press('b');
  d.c.run.at = node; d.c.wsel = d.view().nodes.findIndex((n) => n.id === node);   // the player stands on the town's node (as after walking there)
  d.press('a');
  const rows = d.view().menu.rows || d.view().menu, si = rows.findIndex((r) => r.id === 'story');
  c.ok(si >= 0, node + ': the node menu has STORY', J(rows.map((r) => r.id)));
  while (d.c.wmenu && d.c.wmenu.cursor !== si) d.press(d.c.wmenu.cursor < si ? 'down' : 'up');
  d.press('a'); d.card(); d.idle();
}

// 1. the report: Cerulean's chapter, the rival not yet beaten, the saved place on Cerulean's water -> STORY at Cerulean
const cer = B.chapters.find((ch) => ch.id === 'cerulean');
{
  const KW = makeWalker(K), d = KW.cont(10); d.idle();
  c.eq(d.S().chapterId, 'cerulean', 'Cerulean\'s chapter (10 stages won: the rival is next)');
  const wet = { map: { group: 3, num: 3 }, x: 1, y: 18, dir: 'left' };   // the owner's save (1.1.0): the river by Route 4 -- the chapter's start before v2
  c.ok(wetAt(W, wet), 'the owner\'s saved place is on Cerulean\'s water', J(wet));
  storyAt(d, 'cerulean', wet);
  c.eq(d.c.scene, 'ow', 'STORY at Cerulean enters the overworld');
  c.ok(!wetAt(W, here(d)), 'not on the water', d.where());
  c.ok(same(here(d), cer.start), 'on Cerulean\'s own start', d.where() + ' start ' + J(cer.start));
  c.ok(same(d.S().at, cer.start), 'the save is mended (its place is the start now)', J(d.S().at));
  c.ok(d.fx.some((e) => e.type === 'storyUnstuck' && e.chapter === 'cerulean'), 'the move is reported (storyUnstuck)');
  const x0 = d.c.ow.player.x; d.step('right');
  c.ok(d.c.ow.player.x === x0 + 1, 'the player walks', d.where());
  // and the rival is met: walk to his trigger (the coord event north of the city), his battle is handed off
  const t = W.map(3, 3).events.coords[0];
  c.eq(d.walk(t.x, t.y + 1), 'there', 'the player walks up to the rival\'s trigger', d.where());
  d.go(t.x, t.y); c.eq(d.scene(), 'deploy', 'the rival\'s battle is handed off (no soft lock)');
}

// 2. CONTINUE of a save already stuck on the water: mended on load
{
  const KW = makeWalker(K), d0 = KW.cont(10); d0.idle();
  d0.S().at = { map: { group: 3, num: 3 }, x: 1, y: 18, dir: 'left' };
  const run = structuredClone(d0.c.run);
  const d = makeDriver(K, 7);
  d.c = K.C.init({ seed: 7, saved: { run, battle: null, at: 1 } });
  d.press('a'); d.card(); d.idle();
  c.eq(d.c.scene, 'ow', 'CONTINUE enters the overworld');
  c.ok(d.c.ow && !wetAt(W, here(d)), 'CONTINUE: not on the water', d.where());
  c.ok(d.c.ow && same(here(d), cer.start), 'CONTINUE: on Cerulean\'s start', d.where());
}

// 3. a place the player can walk from is KEPT (the fix moves only a stuck one): a dry tile of Cerulean, and the town after a walk out of a door
{
  const KW = makeWalker(K), d = KW.cont(10); d.idle();
  const dry = { map: { group: 3, num: 3 }, x: 10, y: 21, dir: 'down' };
  storyAt(d, 'cerulean', dry);
  c.ok(same(here(d), dry), 'a dry place is kept', d.where());
  c.ok(!d.fx.some((e) => e.type === 'storyUnstuck'), 'no storyUnstuck for a dry place');
  // a door: the place a warp out of a house leaves (its tile is a wall the warp stands on)
  const door = W.map(3, 3).events.warps.find((w) => W.map(3, 3).collision[w.y * W.map(3, 3).width + w.x]);
  storyAt(d, 'cerulean', { map: { group: 3, num: 3 }, x: door.x, y: door.y, dir: 'down' });
  c.ok(here(d).x === door.x && here(d).y === door.y, 'a door the player came out of is kept', d.where());
}

// 4. every walked chapter, both zones: its saved place on a water tile of its own area -> entered on dry land it can walk from
async function everyChapter(G, zone) {
  const Rz = G.regions[zone], Mz = Rz.storyMode, Wz = Rz.world, Bz = Mz.B;
  let n = 0;
  for (const ch of Bz.chapters.filter((x) => x.walk && !x.optional && Array.isArray(x.area))) {
    const wet = ch.area.map(([g, nn]) => { try { return waterNear(Wz, g, nn); } catch (_e) { return null; } }).find(Boolean);
    if (!wet) continue;
    const d = makeDriver(G, 7, zone);
    const stages = Rz.story.stages, first = (ch.stages || []).map((sid) => stages.findIndex((s) => s.id === sid)).filter((i) => i >= 0);
    if (!first.length) continue;
    const k = Math.min(...first);
    const sp = Rz.story.starters[0].species, save = { v: 4, kind: 'tactics.campaign', run: { starter: sp, roster: [P.newMember(Rz.pack, sp, 50)], cleared: k, at: Rz.region.nodes[Rz.region.start].id, bag: {}, region: zone }, battle: null, at: 1 };
    d.c = G.C.init({ seed: 7, saved: P.decodeSave(Rz.pack, JSON.stringify(save), Rz.story.stages.length, G.saveWorld) });
    d.press('a'); d.card(); d.idle();
    if (!d.c.ow || d.S().chapterId !== ch.id) continue;      // a chapter CONTINUE does not open at (its stages settle elsewhere): not this check's
    d.press('start'); { const w = d.view().owMenu.rows.findIndex((r) => r.id === 'world'); for (let i = 0; i < w; i++) d.press('down'); } d.press('a');
    d.S().at = { ...wet };
    const node = ch.node; d.c.run.at = node; d.c.wsel = d.view().nodes.findIndex((x) => x.id === node);
    if (d.c.wsel < 0) continue;
    if (d.c.wmenu) d.press('b');
    d.press('a');
    const rows = d.view().menu.rows || d.view().menu, si = rows.findIndex((r) => r.id === 'story');
    if (si < 0) continue;
    while (d.c.wmenu && d.c.wmenu.cursor !== si) d.press(d.c.wmenu.cursor < si ? 'down' : 'up');
    d.press('a'); d.card(); d.idle();
    n++;
    c.ok(d.c.scene === 'ow' && !!d.c.ow && !wetAt(Wz, here(d)), zone + ' ' + ch.id + ': saved on water ' + J(wet) + ' -> entered dry', d.where());
  }
  c.ok(n >= 1, zone + ': chapters checked', n);
}
await everyChapter(K, ZONE);
await everyChapter(await buildJohtoGame(), JOHTO);
c.finish();
