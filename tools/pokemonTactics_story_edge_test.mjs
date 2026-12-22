// tools/pokemonTactics_story_edge_test.mjs -- (playtest:edge) A STEP OFF THE CHAPTER'S MAPS SAYS WHY. The owner, after the Nugget Bridge and Cerulean
// fixes: "look for more issues like the nugget rocket, getting stuck on brock and the path to cerulean, places that feel like its soft locked".
// A chapter walks its own maps; a route's end, a door or a YES that sails off them was refused with no word -- the player pushed into nothing and
// stood (Cerulean's road south before Misty, Route 4 into Cerulean before Mt. Moon is done, Johto's roads, Oak's "catch your first" YES).
// Now a note says why, once for that spot: NOT YET + FINISH THIS CHAPTER FIRST where a story chapter still to come walks there, else THE STORY IS
// NOT THIS WAY + THE WORLD MAP IS IN THE MENU. Pushing on says nothing more; a step away and back says it again.
//   node tools/pokemonTactics_story_edge_test.mjs
import { makeCounter, J, tmod } from './pokemonTactics_lib.mjs';
import { makeWalker } from './pokemonTactics_story_walk.mjs';
import { buildStoryGame, buildJohtoGame, makeDriver, ZONE, JOHTO } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story edge note');
const P = await tmod('progress.js');
const { word } = await tmod('words.js');
const { mapConnections } = await tmod('town.js');
const K = await buildStoryGame();
if (!K) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const LATER = [word('storyLater'), word('storyLaterChapter')], OFF = [word('storyEdge'), word('storyEdgeWorld')];
const note = (d) => (d.c.owNote ? d.c.owNote.lines || [d.c.owNote.text] : null);
const edges = (d) => d.fx.filter((e) => e.type === 'storyEdge');

/** STORY at `node` with the saved place `at` (START -> WORLD MAP first when walking) */
function storyAt(d, node, at) {
  if (d.c.scene === 'ow') { d.press('start'); const w = d.view().owMenu.rows.findIndex((r) => r.id === 'world'); for (let i = 0; i < w; i++) d.press('down'); d.press('a'); }   // (gear) WORLD MAP by its id: the Pokégear row comes before it once the game gives it
  d.S().at = { ...at };
  if (d.c.wmenu) d.press('b');
  d.c.run.at = node; d.c.wsel = d.view().nodes.findIndex((n) => n.id === node);
  d.press('a');
  const rows = d.view().menu.rows || d.view().menu, si = rows.findIndex((r) => r.id === 'story');
  while (d.c.wmenu && d.c.wmenu.cursor !== si) d.press(d.c.wmenu.cursor < si ? 'down' : 'up');
  d.press('a'); d.card(); d.idle();
}
/** press `dir` against the edge, a few frames (a held key) */
const push = (d, dir) => { d.press(dir); d.tick(20, dir); };

// 1. Cerulean's chapter (Misty not yet beaten): the road south (Route 5 is Vermilion's chapter) -> NOT YET + FINISH THIS CHAPTER FIRST, once
{
  const d = makeWalker(K).cont(10); d.idle();
  c.eq(d.S().chapterId, 'cerulean', 'Cerulean\'s chapter');
  storyAt(d, 'cerulean', { map: { group: 3, num: 3 }, x: 26, y: 39, dir: 'down' });
  c.eq(d.where(), '3.3 26,39', 'at the bottom of Cerulean');
  d.fx.length = 0; push(d, 'down');
  c.eq(d.where(), '3.3 26,39', 'the road south is still shut (Route 5 is the next chapter\'s)');
  c.eq(J(note(d)), J(LATER), 'a note says why: NOT YET, FINISH THIS CHAPTER FIRST', J(note(d)));
  c.eq(J(edges(d).map((e) => [e.to, e.later])), J([[{ group: 3, num: 23 }, true]]), 'reported once (storyEdge: Route 5, a chapter to come)');
  d.press('a'); c.eq(d.c.owNote, null, 'A closes the note');
  d.fx.length = 0; push(d, 'down'); push(d, 'down');
  c.eq(d.c.owNote, null, 'pushing on says nothing more');
  c.eq(edges(d).length, 0, 'no second report for the same spot');
  d.step('left'); c.eq(d.where(), '3.3 25,39', 'a step away: the player walks');
  push(d, 'down');
  c.eq(J(note(d)), J(LATER), 'pushing at the edge again (another spot) says it again');
  d.press('a'); d.step('up');
  c.eq(d.where(), '3.3 25,38', 'and the player walks back into the city');
}

// 2. a door no chapter of the story walks: THE STORY IS NOT THIS WAY + THE WORLD MAP IS IN THE MENU
{
  const R = K.regions[ZONE], B = R.storyMode.B, W = R.world;
  const inAny = (m) => B.chapters.some((ch) => !ch.optional && Array.isArray(ch.area) && ch.area.some((a) => a[0] === m.group && a[1] === m.num));
  const cer = B.chapters.find((ch) => ch.id === 'cerulean');
  // a door of Cerulean's area whose map no story chapter walks, with the tile below it free (a house door: step up into it)
  let door = null;
  for (const [g, n] of cer.area) {
    const m = W.map(g, n);
    for (const w of m.events.warps) {
      if (w.destGroup === 127 || inAny({ group: w.destGroup, num: w.destNum })) continue;
      const below = (w.y + 1) * m.width + w.x;
      if (w.y + 1 < m.height && !m.collision[below] && !m.events.warps.some((v) => v.x === w.x && v.y === w.y + 1)) { door = { g, n, w }; break; }
    }
    if (door) break;
  }
  c.ok(!!door, 'Cerulean\'s area has a door to a map no story chapter walks', door && J([door.g, door.n, door.w.x, door.w.y, door.w.destGroup, door.w.destNum]));
  if (door) {
    const d = makeWalker(K).cont(10); d.idle();
    storyAt(d, 'cerulean', { map: { group: door.g, num: door.n }, x: door.w.x, y: door.w.y + 1, dir: 'up' });
    c.eq(d.where(), door.g + '.' + door.n + ' ' + door.w.x + ',' + (door.w.y + 1), 'below the door');
    d.fx.length = 0;
    for (let i = 0; i < 3 && !d.c.owNote && d.c.ow.map.group === door.g && d.c.ow.map.num === door.n; i++) { push(d, 'up'); d.tick(30); }
    c.ok(d.c.ow.map.group === door.g && d.c.ow.map.num === door.n, 'the door stays shut (its map is no chapter\'s)', d.where());
    c.eq(J(note(d)), J(OFF), 'a note says why: THE STORY IS NOT THIS WAY, THE WORLD MAP IS IN THE MENU', J(note(d)));
    c.ok(edges(d).length === 1 && edges(d)[0].later === false, 'reported (not a chapter to come)', J(edges(d)));
  }
}

// 3. Oak's "Would you rather catch your first POKeMON?" YES (its branch warps to a map no story chapter walks): refused with the note, the choice stays
{
  const d = makeDriver(K, 7);
  d.newGame();
  d.go(10, 2); d.idle(); d.go(8, 5); d.face('up'); d.press('a'); d.scene(); d.go(4, 8); d.step('down'); d.go(12, 1);
  d.scene();
  c.eq(d.where().split(' ')[0], '4.3', 'in Oak\'s lab');
  d.face('up'); d.press('a');
  for (let i = 0; i < 3000 && !(d.c.ow.choice && d.c.ow.vm.wait && d.c.ow.vm.wait.kind === 'choice'); i++) { d.tick(); if (d.c.ow.msg && !d.c.ow.choice) d.press('a'); }
  d.fx.length = 0; d.press('a');
  c.eq(J(note(d)), J([word('storyEdge')]), 'YES: THE STORY IS NOT THIS WAY (no run yet: no WORLD MAP row to name)', J(note(d)));
  c.ok(edges(d).length === 1 && !edges(d)[0].later, 'reported (its map is no story chapter\'s)', J(edges(d)));
  d.press('a');
  c.ok(!d.c.owNote && !!d.c.ow.choice && d.c.ow.choice.cur === 1, 'A closes the note; the question is still open, the cursor on NO', J(d.c.ow.choice && d.c.ow.choice.cur));
  const r = d.scene();
  c.ok(r === 'idle' && d.where().startsWith('4.3 '), 'NO: the scene ends in the lab', J([r, d.where()]));
}

// 4. Johto: a chapter's road off its maps (the first chapter a CONTINUE opens with a connection from its maps to a map off them)
{
  const G = await buildJohtoGame();
  const Rz = G.regions[JOHTO], Bz = Rz.storyMode.B, Wz = Rz.world, rom = Rz.kit.rom, ops = Rz.storyMode.ops, stages = Rz.story.stages;
  const inA = (ch, g, n) => ch.area.some((a) => a[0] === g && a[1] === n);
  // each CONTINUE (k stages won) opens a chapter; STORY at its town enters its start map; that map's roads to maps off the chapter are pushed on (the
  // driver walks to the nearest edge cell it reaches and steps on), then those of its other maps (reached through doors): the first reached is the check
  const sp = Rz.story.starters[0].species, tried = new Set();
  let found = null;
  for (let kk = 0; kk < stages.length && !found && tried.size < 8; kk++) {
    const save = { v: 4, kind: 'tactics.campaign', run: { starter: sp, roster: [P.newMember(Rz.pack, sp, 50)], cleared: kk, at: Rz.region.nodes[Rz.region.start].id, bag: {}, region: JOHTO }, battle: null, at: 1 };
    const d = makeDriver(G, 7, JOHTO);
    d.c = G.C.init({ seed: 7, saved: P.decodeSave(Rz.pack, JSON.stringify(save), Rz.story.stages.length, G.saveWorld) });
    d.press('a'); d.card(); d.idle();
    const ch = d.c.ow && Bz.chapters.find((x) => x.id === d.S().chapterId);
    if (!ch || tried.has(ch.id) || !ch.walk || !Array.isArray(ch.area) || !ch.node || !ch.start) continue;
    tried.add(ch.id);
    storyAt(d, ch.node, ch.start);
    if (!d.c.ow) continue;
    const home = structuredClone(d.c);
    for (const [g, n] of [[d.c.ow.map.group, d.c.ow.map.num], ...ch.area]) {
    if (found) break;
    const offs = mapConnections(rom, ops, g, n).filter((k) => !inA(ch, k.group, k.num));
    if (!offs.length) continue;
    d.c = structuredClone(home);
    if (!d.travel(g, n, 3)) continue;                // a map of the chapter reached through its doors
    const mk = g + '.' + n, at = structuredClone(d.c);
    for (const k of offs) {
      d.c = structuredClone(at);
      d.fx.length = 0;
      const r = d.exit(k.dir);   // (it tries each edge cell it reaches: one note per cell)
      if (!edges(d).length) continue;
      found = { ch, to: { group: k.group, num: k.num }, dir: k.dir };
      c.eq(d.where().split(' ')[0], mk, 'Johto ' + ch.id + ': the road ' + k.dir + ' off the chapter stays shut', J([r, d.where()]));
      const later = Bz.chapters.some((x) => x.id !== ch.id && !x.optional && Array.isArray(x.area) && inA(x, k.group, k.num));
      const ev = edges(d);
      c.ok(ev.length >= 1 && ev.every((e) => J(e.to) === J(found.to) && e.later === later), 'Johto: the note is shown (storyEdge: ' + J(found.to) + ', ' + (later ? 'a chapter to come' : 'no story chapter') + ')', J(ev));
      break;
    }
    }
  }
  c.ok(!!found, 'a Johto chapter\'s road off its maps is pushed on', J([...tried]));
}
c.finish();
