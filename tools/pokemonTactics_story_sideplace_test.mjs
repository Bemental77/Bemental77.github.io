// tools/pokemonTactics_story_sideplace_test.mjs -- (playtest:sides) A SIDE STORY LEFT HALFWAY: THE MAIN STORY'S PLACE IS KEPT, AND SO IS ITS OWN. The owner: "look for more issues
// like the nugget rocket, getting stuck on brock and the path to cerulean, places that feel like its soft locked".
// Side stories (MEW on Route 25, 4-POINTS ISLE from Vermilion, BURIED ALIVE in the POKEMON TOWER) open long before the main story gets near them and
// are walked from the world map's SIDE STORY row. The START menu's WORLD MAP inside one saved the side story's map as the main story's place, so the
// next STORY row or CONTINUE put the main chapter back at its start (all the walking since lost) or, for a chapter with no start of its own, on the
// side story's map, outside the chapter. Now the main story's place is kept. Each side story is played out of order (at the first stage count it
// opens at): the main chapter walked one step, WORLD MAP, the side story entered and walked, WORLD MAP again, a save and CONTINUE: the main chapter
// is back on the exact tile it was left on. 4-POINTS ISLE is then played to its end that early, and the main story's STORY row comes back to it.
//   node tools/pokemonTactics_story_sideplace_test.mjs
import { makeCounter, J, tmod } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story side place');
const P = await tmod('progress.js');
const { OW_MENU } = await tmod('story_mode.js');
const G = await buildStoryGame();
const R = G.regions[ZONE], M = R.storyMode, B = M.B, ST = R.story.stages;
const reload = (d, seed) => { const r = G.C.saveRecord(d.c); const s = P.decodeSave(R.pack, P.encodeSave(r.record.run, r.record.battle, 1, r.record.after || null), ST.length, G.saveWorld); const e = makeDriver(G, seed, ZONE); e.c = G.C.init({ seed, saved: s }); e.press('a'); if (e.c.scene === 'card') e.card(); return e; };
const inArea = (ch, m) => !!(ch && ch.area && ch.area.some((q) => q[0] === m.group && q[1] === m.num));
const place = (d) => d.c.ow ? d.c.ow.map.group + '.' + d.c.ow.map.num + ' ' + d.c.ow.player.x + ',' + d.c.ow.player.y : d.c.scene;
const step = (d) => { const o = d.c.ow; for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) if (d.path(o.player.x + dx, o.player.y + dy)) { d.walk(o.player.x + dx, o.player.y + dy); return true; } return false; };
// the START menu's WORLD MAP row (BAG is in OW_MENU, so nothing is spliced in before it)
const worldMap = (d) => { d.press('start'); if (!d.c.owMenu) return 'nomenu'; d.c.owMenu.cur = OW_MENU.indexOf('world'); d.press('a'); return d.c.scene; };

// the first stage count each side story opens at (out of order: as early as the game lets it)
const firstK = {};
for (let k = 0; k <= ST.length; k++) { const S = M.settle({ cleared: k, starter: 4, seed: 1 }); for (const ch of B.sides(S)) if (!(ch.id in firstK)) firstK[ch.id] = k; }
for (const id of ['mew', 'four-points', 'buried-alive']) c.ok(id in firstK, 'side story ' + id + ' opens at some stage count', J(firstK));

function start(id) {
  const k = firstK[id], ch = B.chapterOf(id), S = M.settle({ cleared: k, starter: 4, seed: 1 });
  const run = { starter: 4, roster: [3, 6, 9, 65, 130, 149].map((sp) => P.newMember(R.pack, sp, 60)), cleared: k, at: ch.node, bag: {}, region: ZONE, story: { [ZONE]: S } };
  const d = makeDriver(G, 7, ZONE); d.c = G.C.init({ seed: 7, saved: { run, battle: null, at: 0 } }); d.press('a'); if (d.c.scene === 'card') d.card();
  return { d, k, ch };
}
for (const id of ['mew', 'four-points', 'buried-alive']) {
  const { d, k, ch } = start(id);
  const main = B.chapterOf(d.S().chapterId);
  c.ok(d.c.scene === 'ow' && !!main && !main.optional, id + ' (stage count ' + k + '): CONTINUE walks the main chapter ' + (main && main.id), d.c.scene);
  c.ok(step(d), id + ': a step in the main chapter');
  const kept = place(d);
  c.eq(worldMap(d), 'world', id + ': WORLD MAP from the main chapter');
  const r = d.node(ch.node, (x) => x.id === 'story' && x.chapter === id); if (d.c.scene === 'card') d.card();
  c.ok(!!r && d.c.scene === 'ow' && d.S().side === id && inArea(ch, d.c.ow.map), id + ': the SIDE STORY row walks it', place(d));
  c.ok(step(d), id + ': a step in the side story');
  c.eq(worldMap(d), 'world', id + ': WORLD MAP from inside the side story');
  const S = d.S();
  c.eq(S.at && S.at.map.group + '.' + S.at.map.num + ' ' + S.at.x + ',' + S.at.y, kept, id + ': the main story\'s place is still the tile it was left on');
  const e = reload(d, 9);
  c.eq([e.S().chapterId, place(e)], [main.id, kept], id + ': a save and CONTINUE: the main chapter, on that tile');
  c.ok(e.c.ow && !inArea(ch, e.c.ow.map), id + ': not on the side story\'s map', place(e));
}
// 4-POINTS ISLE played to its end that early; the main story comes back where it was
{
  const { d, ch } = start('four-points');
  step(d); const kept = place(d); worldMap(d);
  d.node(ch.node, (x) => x.id === 'story' && x.chapter === 'four-points'); if (d.c.scene === 'card') d.card();
  d.talk(4, () => 0); for (let i = 0; i < 600 && d.c.ow && d.running(); i++) d.scene(() => 0);
  c.eq(place(d).split(' ')[0], '43.0', '4-POINTS early: the Vermilion man\'s ferry lands on the isle');
  c.ok(d.travel(43, 12), '4-POINTS early: the friend\'s house is walked to');
  d.talk(1, () => 0); for (let i = 0; i < 600 && d.c.ow && d.running(); i++) d.scene(() => 0);
  for (let i = 0; i < 20 && d.c.scene !== 'world'; i++) { if (d.c.scene === 'ow') d.tick(); else d.press('a'); }
  c.ok(d.c.scene === 'world' && d.S().done.includes('four-points'), '4-POINTS early: played to its end, then the world map', d.c.scene);
  const main = B.chapterOf(d.S().chapterId);
  d.node(main.node, (x) => x.id === 'story'); if (d.c.scene === 'card') d.card();
  c.eq(place(d), kept, '4-POINTS early: the main story\'s STORY row comes back on the tile it was left on (' + main.id + ')');
}
// THE SEVII TRIP left halfway: BILL's ferry to ONE ISLAND, then WORLD MAP (and a save, CONTINUE) before CELIO's TRI-PASS. Walked again from its
// start (CINNABAR) BILL is gone and the VERMILION ferry wants the TRI-PASS: the trip could never be finished. It is walked on from ONE ISLAND
{
  const { d, ch } = start('sevii');
  if (d.c.scene === 'ow') { step(d); worldMap(d); }
  d.node(ch.node, (x) => x.id === 'story' && x.chapter === 'sevii'); if (d.c.scene === 'card') d.card();
  c.eq(place(d), '3.8 14,12', 'SEVII: the SIDE STORY row walks it from CINNABAR (its start), BILL there');
  d.scene(() => 0); for (let i = 0; i < 600 && d.c.ow && d.running(); i++) d.scene(() => 0);
  const isle = place(d);
  c.eq(isle.split(' ')[0], '32.0', 'SEVII: BILL\'s ferry lands on ONE ISLAND');
  c.eq(worldMap(d), 'world', 'SEVII: WORLD MAP on ONE ISLAND, the trip not finished');
  const e = reload(d, 11);
  if (e.c.scene === 'ow') { step(e); worldMap(e); }
  c.ok(e.c.scene === 'world' && B.sides(e.S()).some((x) => x.id === 'sevii'), 'SEVII: after a save and CONTINUE the trip is still offered', e.c.scene);
  e.node(ch.node, (x) => x.id === 'story' && x.chapter === 'sevii'); if (e.c.scene === 'card') e.card();
  c.eq(place(e), isle, 'SEVII: walked again, it goes on from ONE ISLAND, where it was left (not CINNABAR, with BILL gone)');
  c.eq(e.S().side, 'sevii', 'SEVII: the side story is the one walked');
}
c.finish();
