// tools/pokemonTactics_story_listmenu_test.mjs -- (1.1.6) THE ROM'S SCROLLING LIST CAN BE ANSWERED AND LEFT. Found in the playtest of the owner's
// Cerulean save: the man in CERULEAN's badge house (map 7.0) asks "which BADGE?" with FireRed's ListMenu special (0x158) and, after each answer,
// shows the list again (0x159). The story knew neither: VAR_RESULT stayed 0, so he explained the BOULDERBADGE forever and the player could never
// walk again. Now the list is a choice of the ROM's own rows (BOULDERBADGE .. EARTHBADGE, EXIT; 6 shown at a time), the answer its row, B the ROM's
// cancel (127), and it comes back with the cursor where it was. EXIT or B ends the talk.
//   node tools/pokemonTactics_story_listmenu_test.mjs
import { makeCounter, J } from './pokemonTactics_lib.mjs';
import { makeWalker } from './pokemonTactics_story_walk.mjs';
import { buildStoryGame, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story list menu');
const K = await buildStoryGame();
if (!K) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const ops = K.regions[ZONE].storyMode.ops;
c.eq(ops.specials[0x158], 'listMenu', 'special 0x158 is the list');
c.eq(ops.specials[0x159], 'listMenuAgain', 'special 0x159 shows it again');

/** the badge man: Cerulean's chapter, the player in his house facing him, A */
function talk() {
  const d = makeWalker(K).cont(10); d.idle();
  if (d.c.scene === 'ow') { d.press('start'); { const w = d.view().owMenu.rows.findIndex((r) => r.id === 'world'); for (let i = 0; i < w; i++) d.press('down'); } d.press('a'); }   // START -> WORLD MAP
  d.S().at = { map: { group: 7, num: 0 }, x: 6, y: 6, dir: 'up' };
  if (d.c.wmenu) d.press('b');
  d.c.run.at = 'cerulean'; d.c.wsel = d.view().nodes.findIndex((n) => n.id === 'cerulean');
  d.press('a');
  const rows = d.view().menu.rows || d.view().menu, si = rows.findIndex((r) => r.id === 'story');
  while (d.c.wmenu && d.c.wmenu.cursor !== si) d.press(d.c.wmenu.cursor < si ? 'down' : 'up');
  d.press('a'); d.card(); d.idle();
  c.eq(J(d.c.ow.map), J({ group: 7, num: 0 }), 'in the badge house');
  d.press('a');
  return d;
}
/** press A through the lines until the list shows (or the talk ends); the list's view */
function toList(d) {
  for (let i = 0; i < 400; i++) {
    const v = d.view().ow;
    if (v.choice && v.choice.labels) return v.choice;
    if (!d.running()) return null;
    if (v.msg && (v.msg.more || v.msg.waiting)) d.press('a'); else d.tick(4);
  }
  return null;
}
function toEnd(d) { for (let i = 0; i < 400 && d.running(); i++) { const v = d.view().ow; if (v.choice) return false; if (v.msg && (v.msg.more || v.msg.waiting)) d.press('a'); else d.tick(4); } return !d.running(); }

{
  const d = talk();
  const L = toList(d);
  c.ok(!!L, 'the man shows a list');
  c.eq(J(L && L.labels), J(['BOULDERBADGE', 'CASCADEBADGE', 'THUNDERBADGE', 'RAINBOWBADGE', 'SOULBADGE', 'MARSHBADGE', 'VOLCANOBADGE', 'EARTHBADGE', 'EXIT']), 'the ROM\'s rows');
  d.press('down'); d.press('down'); d.press('a');              // THUNDERBADGE
  const L2 = toList(d);
  c.ok(!!L2, 'after the THUNDERBADGE the list comes back');
  c.eq(L2 && L2.cur, 2, 'with the cursor where it was');
  d.press('b');
  c.ok(toEnd(d), 'B ends the talk');
  c.eq(d.c.scene, 'ow', 'the player walks again');
}
{
  const d = talk();
  toList(d);
  d.press('up'); d.press('a');                                  // up from the top: EXIT
  c.ok(toEnd(d), 'EXIT ends the talk');
}
c.finish();
