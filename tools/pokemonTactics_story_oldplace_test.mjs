// tools/pokemonTactics_story_oldplace_test.mjs -- (playtest:oldsave) A SAVE FROM BEFORE THE STORY OPENS IN THE CHAPTER'S OWN PLACE, NOT IN THE BEDROOM. The
// owner: "look for more issues like the nugget rocket, getting stuck on brock and the path to cerulean, places that feel like its soft locked".
// A save made before story mode has no place: CONTINUE settles its story from its stages won. A chapter with no start of its own (Union Cave, Route 34,
// Morty) then fell back to the file's start, the player's bedroom in New Bark, a whole region away from what was next (and a cave or a route has no
// Pokemon Center door to stand below either). Blackthorn's settled place was Clair's platform in her Gym, whose bridges are boulders the player pushes
// in, never pushed in that run: walled in on every side. Now such a save opens at the chapter's town or map, and a place walled in on every side with
// nothing of the chapter left on it is left for the town. For each: CONTINUE lands in the chapter's maps, not in the bedroom, and the chapter is
// played as a player (the suite's autoplay) on to the next one.
//   node tools/pokemonTactics_story_oldplace_test.mjs
import fs from 'node:fs';
import { makeCounter, J, tmod, tfile } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, beatFile, storyWithParts, JOHTO } from './pokemonTactics_story_lib.mjs';
import { createAutoplay } from './pokemonTactics_story_autoplay.mjs';

const c = makeCounter('story old save place');
const P = await tmod('progress.js');
const { mapConnections } = await tmod('town.js');
const G = await buildJohtoGame({ parts: true });
if (!G) { console.log('SKIP: no Johto ROM'); c.finish(); process.exit(0); }
const R = G.regions[JOHTO], pack = R.pack, ST = R.story.stages;
const SM = JSON.parse(fs.readFileSync(tfile('story.manifest.json'), 'utf8'));
const bf = (await storyWithParts(SM, { [JOHTO]: beatFile(JOHTO) })).beatFiles[JOHTO];
const home = bf.start.map;
const saveAt = (k) => P.decodeSave(pack, JSON.stringify({ v: P.SAVE_SCHEMA, kind: 'tactics.campaign', run: { starter: 155, roster: [P.newMember(pack, 155, 40)], cleared: k, at: 'newbark', bag: {}, region: 'johto' }, battle: null, at: 1 }), ST.length, G.saveWorld);

// each: the stage next to win (the save has won every stage before it) and the chapter it is played in
for (const [stage, want] of [['union-north', 'union-cave'], ['r34-mid', 'route34'], ['morty-gym', 'morty'], ['dragons-den', 'blackthorn']]) {
  const k = ST.findIndex((s) => s.id === stage);
  const d = makeDriver(G, 11, JOHTO);
  d.c = G.C.init({ seed: 11, saved: saveAt(k) }); d.press('a');
  c.eq(d.S() && d.S().chapterId, want, stage + ': the save settles in the chapter ' + want);
  const ch0 = d.S().chapterId, a = bf.chapters.find((x) => x.id === ch0), m = d.c.ow && d.c.ow.map;
  const loose = (d.c.ow && d.c.ow.player) || {};
  c.ok(d.c.ow && !(m.group === home.group && m.num === home.num), stage + ': CONTINUE on a save from before the story does not open in the bedroom', d.where && d.where());
  c.ok(!!a && a.area.some((q) => q[0] === m.group && q[1] === m.num), stage + ': it opens in the chapter\'s own maps (chapter ' + ch0 + ')', d.where() + ' ' + J(a && a.area));
  if (stage === 'dragons-den') c.ok(!(m.group === 10 && m.num === 2 && loose.x === 20 && loose.y === 6), stage + ': not on Clair\'s platform with the bridges never built', d.where());
  d.c.run.roster = [155, 150, 149, 130, 248, 6].map((sp) => P.newMember(pack, sp, 100));
  const next = bf.chapters[bf.chapters.indexOf(a) + 1].id;
  const AP = createAutoplay(G, d, JOHTO, bf, { fieldScripts: [0x336f92, 0x3372c9, 0x33708d, 0x33788a], connections: mapConnections });
  const r = AP.play({ stopAt: next, guard: 60 });
  c.ok(r.chapter === next, stage + ': the chapter (' + ch0 + ') is played on to the next one (' + next + ')', r.log.slice(-3).join(' | '));
}
c.finish();
