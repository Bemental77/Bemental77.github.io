// tools/pokemonTactics_story_skip_test.mjs -- SKIP EQUIVALENCE: START in a scene runs the ROM script on with every wait done at once -- so the opening
// played with START at every scene ends in EXACTLY the story state of the opening played line by line: the same ROM vars and flags, the same beats
// seen, the same run (starter, stages won), the player on the same tile; and a scene skipped stops at the ROM's choices (the player still answers).
// Also: a beat played headless (the settle the migration uses) agrees with the scene played in the open.
//   node tools/pokemonTactics_story_skip_test.mjs
import { makeCounter, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, playOpening, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story skip');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const M = G.regions[ZONE].storyMode;
const strip = (S) => ({ vars: S.vars, flags: S.flags, seen: S.seen, done: S.done, items: S.items, chapterId: S.chapterId });
function play(skip) {
  const d = makeDriver(G, 7); d.skipMode = skip;
  const choices = [];
  const r = playOpening(d, { ball: 7 });
  return { d, r, choices };
}
const A = play(false), B = play(true);
c.ok(A.r.ok && B.r.ok, 'both openings reach the end of chapter 1 (the rival beaten)', J([A.r.log, B.r.log]));
c.ok(B.d.frames < A.d.frames, 'START made the opening shorter (' + B.d.frames + ' frames vs ' + A.d.frames + ')');
c.eq(strip(B.d.S()), strip(A.d.S()), 'skipped and played: the same ROM vars, flags, beats seen, items and chapter');
c.eq([B.d.c.run.starter, B.d.c.run.cleared], [A.d.c.run.starter, A.d.c.run.cleared], 'the same run (starter, stages won)');
c.eq(B.d.where(), A.d.where(), 'the player stands on the same tile');
// the choice is never skipped: a skipped run still answered YES to the ball and NO to the nickname (else no starter / a nickname prompt)
c.eq(B.d.c.run.starter, 4, 'the skipped run took the ball the player chose (the yes / no was answered, not skipped)');
// headless (settle) vs played: chapter 1's beats run headless land on the same ROM vars as the played opening (the lab battle won)
const S = M.settle({ cleared: 1, starter: 4, seed: 1 });
for (const v of [0x4055, 0x4050, 0x4031]) c.eq(S.vars[v] >= (A.d.S().vars[v] | 0), true, 'settle(1) var 0x' + v.toString(16) + ' is at least where the played opening left it');
for (const id of ['oak-stops-you', 'lab-intro', 'starter', 'lab-rival']) c.ok(S.seen.includes(id), 'settle(1) saw ' + id);
c.finish();
