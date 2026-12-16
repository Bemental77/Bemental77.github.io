// tools/pokemonTactics_v1fix_test.mjs -- the v1 playtest fixes (2026-12-16), each a check that failed before its fix:
//   boot.js imports every words.js name it calls (the bad-save / export / import / no-storage paths threw "word is not defined");
//   B1 Oak's "Would you rather catch your first POKeMON?" YES warps off the pallet chapter's maps: refused like a step off them, the choice stays open;
//   B2 a FireRed-engine script's item gift reaches the bag as the kit item with the same ROM name (five POKe BALLS are not five Master Balls);
//   M8 bufferstdstring reads the ROM's std string table (the pocket name was blank);
//   M2 a town's node menu opens on its STORY / CENTER row, not on BACK at the bottom;
//   M4 STORY picked at a town starts the chapter in that town, not where its last scene ended.
//   node tools/pokemonTactics_v1fix_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, root, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, playOpening, UV_PATH } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('pokemonTactics v1 fixes');

// boot.js: every bare word( / HINTS / fallbacks it calls is imported
{
  const src = fs.readFileSync(path.join(root, 'pokemonTactics', 'js', 'boot.js'), 'utf8');
  const imp = (src.match(/import\s*\{([^}]*)\}\s*from\s*'\.\/words\.js'/) || [, ''])[1].split(',').map((x) => x.trim());
  c.ok(!/[^.\w]word\(/.test(src) || imp.includes('word'), 'boot.js imports word from words.js (it calls word())', J(imp));
}

const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const uv = new Uint8Array(fs.readFileSync(UV_PATH));
const { frlgToKit } = await tmod('campaign_game.js');
const { stdAddr } = await tmod('story_mode.js');
const { OPS_FRLG } = await tmod('script_ops_frlg.js');
const { romText } = await tmod('story.js');

// B2: FireRed ids -> the kit's ids, by ROM name
{
  const K = G.kit.items, map = frlgToKit(uv, K), nm = (id) => (K.info(id) ? K.info(id).name : null);
  c.eq(nm(map(4)), 'Poké Ball', 'B2: Ultra Violet item 4 (POKe BALL, Oak\'s gift) is the kit\'s Poke Ball', J([map(4), nm(4)]));
  c.ok(nm(4) !== nm(map(4)), 'B2: ... and the raw id would have been another item (the bug: ' + nm(4) + ')');
  c.eq(nm(map(1)), 'Master Ball', 'B2: item 1 (MASTER BALL) is the kit\'s Master Ball');
  c.eq(nm(map(13)), 'Potion', 'B2: item 13 (POTION) is the kit\'s Potion');
  c.eq(nm(map(366)), 'Teachy TV', 'B2: TEACHY TV (366) is the kit\'s Teachy TV (raw 366 was ' + nm(366) + ')');
  c.eq(map(349), 0, 'B2: OAK\'S PARCEL (349) is no kit item');
}
// M8: the std string table
{
  const t = (v) => romText(uv, stdAddr(uv, OPS_FRLG, v));
  c.eq([t(24), t(25), t(26)], ['ITEMS POCKET', 'KEY ITEMS POCKET', 'POKé BALLS POCKET'], 'M8: bufferstdstring 24..26 read the ROM\'s pocket names');
  c.eq(stdAddr(uv, OPS_FRLG, 999), 0, 'M8: an index past the table reads nothing');
}

// B1 + M2 + M4 on the opening, played through the game's own entry points
{
  const d = makeDriver(G, 7);
  d.newGame();
  d.go(10, 2); d.idle(); d.go(8, 5); d.face('up'); d.press('a'); d.scene(); d.go(4, 8); d.step('down'); d.go(12, 1);
  d.scene();
  c.eq(d.where().split(' ')[0], '4.3', 'B1: in Oak\'s lab');
  d.face('up'); d.press('a');
  for (let i = 0; i < 3000 && !(d.c.ow.choice && d.c.ow.vm.wait && d.c.ow.vm.wait.kind === 'choice'); i++) { d.tick(); if (d.c.ow.msg && !d.c.ow.choice) d.press('a'); }
  c.eq(d.c.ow.choice && d.c.ow.choice.cur, 0, 'B1: Oak asks (YES under the cursor, the ROM\'s default)');
  d.press('a');
  c.ok(!!d.c.ow.choice && d.c.ow.choice.cur === 1 && d.where().startsWith('4.3 '), 'B1: A on YES (its branch warps to maps off the chapter) is refused: the choice stays, the cursor on NO, still in the lab', J([d.c.ow.choice, d.where()]));
  const r = d.scene();
  c.ok(r === 'idle' && d.where().startsWith('4.3 '), 'B1: NO: the scene ends in the lab', J([r, d.where()]));
  // the rest of the opening (the ball, the rival), then the world map
  const d2 = makeDriver(G, 7);
  const op = playOpening(d2, { ball: 6 });
  c.ok(op.ok, 'the opening plays to the end of chapter 1', J(op.log));
  d2.card();
  c.eq(d2.S().chapterId, 'parcel', 'chapter 2 (the parcel) is next');
  const at0 = d2.S().at && d2.S().at.map;
  c.ok(at0 && at0.group === 4 && at0.num === 3, 'M4: the chapter\'s last scene ended in Oak\'s lab', J(d2.S().at));
  // to the world map at VIRIDIAN (the parcel chapter's town)
  d2.c.ow = null; d2.c.scene = 'world'; d2.c.wmenu = null; d2.c.walk = null; d2.c.run.at = 'viridian'; d2.c.wsel = G.regions['kanto-uv'].region.nodes.findIndex((n) => n.id === 'viridian');
  d2.press('a');
  const v = d2.view();
  const row = v.menu ? v.menu.rows[v.menu.cursor] : (d2.c.wmenu && G.C.view(d2.c).menu.rows[d2.c.wmenu.cursor]);
  c.eq(row && row.id, 'story', 'M2: Viridian\'s node menu opens on STORY (not on BACK at the bottom)', J(v.menu && v.menu.rows.map((x) => x.id)));
  for (let i = 0; i < 16 && d2.c.wmenu && (G.C.view(d2.c).menu.rows[d2.c.wmenu.cursor] || {}).id !== 'story'; i++) d2.press('up');   // (M4 is checked on its own: to the STORY row)
  d2.press('a');
  c.eq(d2.c.scene === 'card' || d2.c.scene === 'ow', true, 'M4: STORY opens the chapter', d2.c.scene);
  d2.card();
  c.eq(d2.where().split(' ')[0], '3.1', 'M4: STORY at Viridian starts the chapter in Viridian City (not back in Oak\'s lab)', d2.where());
}
c.finish();
