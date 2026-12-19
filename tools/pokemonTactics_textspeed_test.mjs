// tools/pokemonTactics_textspeed_test.mjs -- [options] TEXT SPEED and BUTTON MODE (RULES.md "The party menu", OPTIONS; L=A: L does what A does,
// everywhere; OPTIONS scrolls, six rows at a time): the title's OPTIONS has the games' TEXT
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
  c.ok(g.y + g.shown * g.pitch + 6 <= 160 && g.pitch >= 14, 'its rows (the title\'s pitch) and the window\'s ring fit the picture', J({ y: g.y, pitch: g.pitch, shown: g.shown, n: rows.length }));
  { let s2 = m; for (let i = 0; i < rows.length - 1; i++) s2 = C.press(s2, 'down').model; const mv = C.view(s2).title.menu;
    c.ok(mv.cursor === rows.length - 1 && mv.top > 0 && mv.cursor >= mv.top && mv.cursor < mv.top + mv.shown, 'the window scrolls with the cursor to the last row', J({ cur: mv.cursor, top: mv.top, shown: mv.shown }));
    const hit = C.view(s2).hits.find((h) => h.i === rows.length - 1); c.ok(hit && hit.y + hit.h <= 160, 'and its rows are tapped where they are drawn', J(hit)); }
  m.opt = ti;
  let r = C.press(m, 'right'); c.ok(r.model.tspd === 'fast' && r.effects.some((e) => e.type === 'textSpeed' && e.value === 'fast'), 'RIGHT: FAST (saved by the page)', J(r.effects));
  c.eq(C.view(r.model).title.menu.rows[ti].label, word('txtFast'), 'the row says so');
  r = C.press(r.model, 'a'); c.eq(r.model.tspd, 'slow', 'A: the next one (SLOW, wrapping)');
  r = C.press(r.model, 'left'); c.eq(r.model.tspd, 'fast', 'LEFT: back');
  c.eq(C.init({ seed: 1, tspd: 'slow' }).tspd, 'slow', 'the page hands the kept setting back');
  c.eq(C.init({ seed: 1, tspd: 'warp' }).tspd, 'mid', 'anything else: MID');
}

/* ---- 1b. BUTTON MODE (the games' NORMAL / L=A) ---- */
{
  let m = C.init({ seed: 1 });
  const k = C.view(m).title.menu.rows.findIndex((r) => r.id === 'options'); m.cur = k; m = C.press(m, 'a').model;
  const rows = C.view(m).title.menu.rows, bi = rows.findIndex((r) => r.id === 'btn');
  c.ok(bi >= 0 && rows[bi].label === word('btnNormal'), 'OPTIONS has BUTTON MODE, on NORMAL', J(rows.map((r) => r.label)));
  m.opt = bi;
  const r = C.press(m, 'a'); c.ok(r.model.btn === 'la' && r.effects.some((e) => e.type === 'buttonMode' && e.value === 'la'), 'A: L=A (saved by the page)', J(r.effects));
  c.eq(C.view(r.model).title.menu.rows[bi].label, word('btnLA'), 'the row says so');
  c.eq(C.press(r.model, 'right').model.btn, 'normal', 'RIGHT: back to NORMAL');
  const t0 = C.init({ seed: 1, btn: 'la' }), t1 = C.init({ seed: 1 });
  c.ok(C.press(t0, 'l').model.scene === C.press(t0, 'a').model.scene && C.press(t0, 'a').model.scene !== 'title', 'L=A: L on the title does what A does', J(C.press(t0, 'l').model.scene));
  c.eq(C.press(t1, 'l').model.scene, 'title', 'NORMAL: L is L');
  c.eq(C.init({ seed: 1, btn: 'zz' }).btn, 'normal', 'anything else: NORMAL');
}

/* ---- 1c. FRAME: SoulGold's twenty window frames (frames_rom.js) ---- */
{
  const { readFrames, FRAME_ROM } = await tmod('frames_rom.js');
  const F = readFrames(G.kit.rom);
  c.ok(F && F.length === 20 && F.every((x) => x.tiles.length === 9), 'the ROM\'s 20 window frames read (9 tiles each)', J(F && F.length));
  let m = C.init({ seed: 1 });
  const k = C.view(m).title.menu.rows.findIndex((r) => r.id === 'options'); m.cur = k; m = C.press(m, 'a').model;
  const rows = C.view(m).title.menu.rows, fi = rows.findIndex((r) => r.id === 'frame');
  c.ok(fi >= 0 && rows[fi].label === word('frameClassic'), 'OPTIONS has FRAME, on CLASSIC (the site\'s own ring)', J(rows.map((r) => r.label)));
  m.opt = fi;
  let r = C.press(m, 'right'); c.ok(r.model.frame === 1 && r.effects.some((e) => e.type === 'frame' && e.value === 1), 'RIGHT: TYPE 1 (saved by the page)', J(r.effects));
  c.eq(C.view(r.model).title.menu.rows[fi].label, word('frameType', { n: 1 }), 'the row says so');
  c.eq(C.press(m, 'left').model.frame, FRAME_ROM.count, 'LEFT from CLASSIC: TYPE 20 (wrapping)');
  // the menu window's top-left corner is the frame's tile 0, pixel for pixel
  const t5 = { ...m, frame: 5 }, fr = G.render(t5).rgba, g = C.view(t5).title.menu, T = F[4].tiles[0];
  let same = true; for (let y = 0; y < 6 && same; y++) for (let x = 0; x < 6 && same; x++) { const o = ((g.y - 8 + y) * 240 + g.x - 8 + x) * 4, q = (y * 8 + x) * 4; if (T[q + 3] && (fr[o] !== T[q] || fr[o + 1] !== T[q + 1] || fr[o + 2] !== T[q + 2])) same = false; }
  c.ok(same, 'TYPE 5: the window\'s corner is the ROM frame\'s own tile');
  c.ok(G.render(m).rgba.some((v, i) => v !== fr[i]), 'and the picture differs from CLASSIC');
  c.eq(C.init({ seed: 1, frame: 7 }).frame, 7, 'the page hands the kept frame back');
  c.eq(C.init({ seed: 1, frame: 99 }).frame, 0, 'anything else: CLASSIC');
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
