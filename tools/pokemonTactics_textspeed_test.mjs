// tools/pokemonTactics_textspeed_test.mjs -- [options] TEXT SPEED (RULES.md "The party menu", OPTIONS): the title's OPTIONS has the games' TEXT
// SLOW / MID / FAST; the overworld's message box prints its letters one every other frame (SLOW), one a frame (MID: as before, the default) or
// three a frame (FAST); B held in a script still prints a box at once. The setting is kept by the page (effect textSpeed), not in the save.
//   node tools/pokemonTactics_textspeed_test.mjs
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('text speed');
const { word } = await tmod('words.js');
const { OPS_FRLG: FRLG_OPS } = await tmod('script_ops_frlg.js');
const G = await buildStoryGame();
const C = G.C;
const clone = (x) => JSON.parse(JSON.stringify(x));

/* ---- 1. OPTIONS ---- */
{
  let m = C.init({ seed: 1 });
  const k = C.view(m).title.menu.rows.findIndex((r) => r.id === 'options'); m.cur = k; m = C.press(m, 'a').model;
  c.eq(m.scene, 'options', 'the title\'s OPTIONS');
  const rows = C.view(m).title.menu.rows, ti = rows.findIndex((r) => r.id === 'tspd');
  c.ok(ti >= 0 && rows[ti].label === word('txtMid'), 'OPTIONS has TEXT SPEED, on MID', J(rows.map((r) => r.label)));
  const g = C.view(m).title.menu;
  c.ok(g.y + rows.length * g.pitch + 6 <= 160 && g.pitch >= 11, 'its rows and the window\'s ring fit the picture', J({ y: g.y, pitch: g.pitch, n: rows.length }));
  m.opt = ti;
  let r = C.press(m, 'right'); c.ok(r.model.tspd === 'fast' && r.effects.some((e) => e.type === 'textSpeed' && e.value === 'fast'), 'RIGHT: FAST (saved by the page)', J(r.effects));
  c.eq(C.view(r.model).title.menu.rows[ti].label, word('txtFast'), 'the row says so');
  r = C.press(r.model, 'a'); c.eq(r.model.tspd, 'slow', 'A: the next one (SLOW, wrapping)');
  r = C.press(r.model, 'left'); c.eq(r.model.tspd, 'fast', 'LEFT: back');
  c.eq(C.init({ seed: 1, tspd: 'slow' }).tspd, 'slow', 'the page hands the kept setting back');
  c.eq(C.init({ seed: 1, tspd: 'warp' }).tspd, 'mid', 'anything else: MID');
}

/* ---- 2. the overworld's letters ---- */
{
  const d = makeDriver(G);
  d.newGame();
  d.idle();
  // a ROM text box in the overworld: FireRed's catching demonstration's "what" line (script_ops_frlg.js catchDemo.text), as the town prints any
  const c0 = clone(d.c); c0.ow.msg = { addr: FRLG_OPS.catchDemo.text.what, bufs: [], color: 0, sign: 0, sc: 0, ch: 0 }; d.c = c0;
  c.ok(d.c.ow && d.c.ow.msg && d.c.ow.msg.ch === 0, 'a message box starts printing', d.where());
  const start = clone(d.c);
  const frames = (spd) => {
    d.c = { ...clone(start), tspd: spd };
    let n = 0, last = -1, still = 0;
    for (; n < 2000 && still < 3; n++) { d.tick(); const ch = d.c.ow && d.c.ow.msg ? d.c.ow.msg.ch : -1; if (ch === last) still++; else { still = 0; last = ch; } }
    return { n: n - 3, ch: last };
  };
  const mid = frames('mid'), slow = frames('slow'), fast = frames('fast');
  c.ok(mid.ch > 6 && slow.ch === mid.ch && fast.ch === mid.ch, 'each speed prints the whole box', J({ mid, slow, fast }));
  c.ok(Math.abs(mid.n - mid.ch) <= 2, 'MID: a letter a frame (as before)', J(mid));
  c.ok(Math.abs(slow.n - 2 * mid.ch) <= 3, 'SLOW: a letter every other frame', J(slow));
  c.ok(Math.abs(fast.n - Math.ceil(mid.ch / 3)) <= 2, 'FAST: three letters a frame', J(fast));
  // (B held inside a script still prints a box at once at every speed: town.js checks ow.ff before the speed)
}

c.finish();
