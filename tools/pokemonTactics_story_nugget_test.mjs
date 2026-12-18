// tools/pokemonTactics_story_nugget_test.mjs -- (1.1.7) A STEP TRIGGER WHOSE BATTLE IS REFUSED PLAYS ITS SCENE ONCE. The owner, on 1.1.3, at Nugget
// Bridge (Route 24) before the Cerulean Gym: "I am able to get a nugget over and over and the rocket member keeps saying join rocket over and over and
// the game says 'not yet'", then: "it shouldnt give me a nugget everytime thats for sure, and shouldnt say the same shit over and over".
// The Rocket's step trigger plays all of his lines and then his battle, which is the NEXT chapter's: the battle is refused (NOT YET) and the player
// steps back -- and every step onto the trigger played the whole scene again. Now the first refusal holds that trigger: a step onto it again only
// steps the player back with the note, which says why ("FINISH THIS CHAPTER FIRST"). The hold ends when the stage opens (and on each STORY /
// CONTINUE entry, so a save in that state plays the scene at most once more).
//   node tools/pokemonTactics_story_nugget_test.mjs
import { makeCounter, J } from './pokemonTactics_lib.mjs';
import { makeWalker } from './pokemonTactics_story_walk.mjs';
import { buildStoryGame, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story nugget bridge');
const K = await buildStoryGame();
if (!K) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const KW = makeWalker(K);
const R = K.regions[ZONE];
const STAGE = R.story.stages.findIndex((s) => s.id === 'route24-south');
c.ok(STAGE > 12, 'the Rocket\'s stage (route24-south) comes after the Cerulean Gym', J(STAGE));

/** from (10,16) on Route 24, one step up onto the Rocket's trigger (10,15): what came of it */
function stepOn(d) {
  c.eq(d.walk(10, 16), 'there', 'the player stands below the Rocket\'s trigger', d.where());
  const n0 = d.fx.length;
  d.press('up');
  let note = null, boxes = 0, last = null;
  for (let i = 0; i < 20000 && d.c.scene === 'ow'; i++) {
    if (d.c.owNote) { note = note || d.view().owNote; d.press('a'); continue; }
    const v = d.view().ow;
    const box = v && v.msg && v.msg.screen ? v.msg.addr + '|' + (v.msg.screen.lines || []).join('/') : null;   // a text box: its ROM text + the lines on screen
    if (box && box !== last) { boxes++; last = box; }
    if (v && v.msg && (v.msg.more || v.msg.waiting)) { d.press('a'); continue; }
    if (v && v.choice) { d.press('a'); continue; }
    if (!d.running() && !d.c.ow.pending && !d.c.ow.player.walk && d.c.ow.fade.level === d.c.ow.fade.target && i > 30) break;
    d.tick();
  }
  const fx = d.fx.slice(n0);
  return { note, boxes, fx, refused: fx.filter((e) => e.type === 'storyRefused'), at: d.c.ow && { x: d.c.ow.player.x, y: d.c.ow.player.y }, scene: d.c.scene };
}

// 1. the owner's place: the Cerulean Gym next (12 stages won), on Route 24 below the Rocket
const d = KW.cont(12); d.idle();
c.eq(d.S().chapterId, 'cerulean', 'Cerulean\'s chapter, the gym next');
c.ok(d.travel(3, 43), 'to Route 24', d.where());
const bag0 = JSON.stringify(d.c.run.bag), items0 = JSON.stringify(d.S().items || {});
const t0 = stepOn(d);
c.ok(t0.boxes > 0, 'the first step plays the Rocket\'s scene', J(t0.boxes));
c.eq(t0.refused.length, 1, 'his battle is refused once');
c.eq(t0.refused[0] && t0.refused[0].stage, STAGE, 'the refused battle is his stage');
c.eq(t0.note, ['NOT YET', 'FINISH THIS CHAPTER FIRST'], 'the note says why: the battle is a later chapter\'s', J(t0.note));
c.eq(t0.at, { x: 10, y: 16 }, 'the player is stepped back off the trigger');
for (let k = 1; k <= 3; k++) {
  const t = stepOn(d);
  c.eq(t.boxes, 0, 'step ' + (k + 1) + ': no scene again (no lines, no prize)', J(t.boxes));
  c.ok(t.refused.length === 1 && t.refused[0].held, 'step ' + (k + 1) + ': held, not replayed', J(t.refused));
  c.eq(t.note, ['NOT YET', 'FINISH THIS CHAPTER FIRST'], 'step ' + (k + 1) + ': the same note');
  c.eq(t.at, { x: 10, y: 16 }, 'step ' + (k + 1) + ': stepped back');
}
c.eq(JSON.stringify(d.c.run.bag), bag0, 'the bag is as it was after the first scene: nothing more given', J(d.c.run.bag));
c.eq(JSON.stringify(d.S().items || {}), items0, 'the story items too');
// the player walks away (south to Cerulean) and on to the gym
d.exit('down'); c.ok(d.where().startsWith('3.3 '), 'the player leaves Route 24 to Cerulean', d.where());

// 2. a new STORY / CONTINUE entry: the scene plays once more, then holds again
{
  const d2 = KW.cont(12); d2.idle(); d2.travel(3, 43);
  const a = stepOn(d2), b = stepOn(d2);
  c.ok(a.boxes > 0 && a.refused.length === 1 && !a.refused[0].held, 'a fresh entry: the scene plays once', J([a.boxes, a.refused]));
  c.ok(b.boxes === 0 && b.refused.length === 1 && b.refused[0].held, '...then holds', J([b.boxes, b.refused]));
}

// 3. the hold ends when the stage opens: the Rocket's battle is handed off
{
  const d3 = KW.cont(12); d3.idle(); d3.travel(3, 43);
  stepOn(d3);
  d3.c.run.cleared = STAGE;                                     // (the chapter's stages won: his stage is next)
  const t = stepOn(d3);
  c.ok(t.refused.length === 0, 'his stage open: nothing is refused or held', J(t.refused));
  c.eq(t.scene, 'deploy', 'his battle is handed off');
}

// 4. a step trigger with an open battle is never held (the rival north of Cerulean, the chapter's first stage)
{
  const d4 = KW.cont(10); d4.idle();
  c.eq(d4.c.ow.map.group + '.' + d4.c.ow.map.num, '3.3', 'Cerulean, the rival next');
  const t = R.world.map(3, 3).events.coords[0];
  c.eq(d4.walk(t.x, t.y + 1), 'there', 'below the rival\'s trigger');
  d4.go(t.x, t.y);
  c.eq(d4.scene(), 'deploy', 'the rival\'s battle is handed off');
  c.ok(!d4.fx.some((e) => e.type === 'storyRefused'), 'nothing refused');
}
c.finish();
