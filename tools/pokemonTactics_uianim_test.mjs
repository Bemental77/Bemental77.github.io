// tools/pokemonTactics_uianim_test.mjs -- OPTIONS > UI ANIMATIONS (SoulGold's option; RULES.md "UI animations"): OFF (the default) keeps today's
// screens; ON, as measured frame by frame on the running game: the overworld's START menu slides in from the right and out again, and a
// conversation's box rises from below the screen and sinks when it ends (its words with it; none while it rises).
//   node tools/pokemonTactics_uianim_test.mjs
// NOTHING ROM-DERIVED IS WRITTEN HERE: the guide's line is read from the ROM at run time.
import { makeCounter, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, playOpening } from './pokemonTactics_story_lib.mjs';
import { word } from '../pokemonTactics/js/words.js';

const c = makeCounter('ui animations');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no ROM'); c.finish(); process.exit(0); }
const C = G.C;

/* ---- 1. the OPTIONS row ---- */
{
  let m = C.init({ seed: 1 });
  for (let g = 0; g < 10 && m.scene !== 'options'; g++) { const rows = C.titleRows(m); const i = rows.findIndex((r) => r.id === 'options'); if (i >= 0) { m = { ...m, cur: i }; m = C.press(m, 'a').model; } else break; }
  const rows = C.view(m).title.menu.rows, ids = rows.map((r) => r.id), i = ids.indexOf('uianim');
  c.ok(i === ids.indexOf('bintro') + 1 && rows[i].label === word('uiAnimOff'), 'UI ANIMATIONS follows BATTLE INTRO, OFF by default (today\'s screens)', J(ids));
  const o = C.press({ ...m, opt: i }, 'a');
  c.ok(o.model.uianim === 'on' && o.effects.some((e) => e.type === 'uiAnim' && e.value === 'on'), 'A: ON (saved by the page)', J(o.effects));
  c.eq(C.view(o.model).title.menu.rows[i].label, word('uiAnimOn'), 'the row says ON');
  c.eq([C.init({ seed: 1, uianim: 'on' }).uianim, C.init({ seed: 1, uianim: 'x' }).uianim, C.init({ seed: 1 }).uianim], ['on', 'off', 'off'], 'the page hands it back; anything else: OFF');
  const t = G.kit.lines.opt('optUiAnim'), gd = C.view(C.press({ ...m, opt: i }, 'select').model).title.guide;
  c.ok(typeof t === 'string' && /^On animates dialogue boxes/.test(t) && gd && gd.rom && gd.lines.join('\n') === t, 'its guide: the ROM\'s own line', J(gd));
}

/* ---- 2. the overworld ---- */
const d = makeDriver(G, 7);
const op = playOpening(d, { ball: 6 });
d.card(); d.idle();
c.ok(op.ok && d.c.scene === 'ow', 'the opening is played: the lab overworld is idle', J(op.log));
const snap = structuredClone(d.c);
const frame = () => G.render(d.c).rgba;
const same = (a, b) => a.length === b.length && a.every((v, k) => v === b[k]);

// OFF: the menu is at its place at once, and nothing is stamped
d.c = structuredClone(snap); d.c.uianim = 'off'; d.press('start');
const offMenu = frame();
c.ok(d.c.owMenu && !d.c.uia && !d.view().uiSlide, 'OFF: START opens the menu in its place, no slide');
d.press('b'); c.ok(!d.c.owMenu && !d.view().uiSlide, 'OFF: B closes it at once');

// ON: the START menu's slide, frame by frame
d.c = structuredClone(snap); d.c.uianim = 'on'; d.press('start');
const dx = []; for (let k = 0; k < 10; k++) { const s = d.view().uiSlide; dx.push(s ? s.menuDx : 0); d.tick(); }
c.eq(dx, [42, 30, 21, 21, 9, 5, 3, 1, 0, 0], 'ON: the START menu slides in from the right (the running game\'s x, a frame each)');
c.ok(same(frame(), offMenu), 'ON: settled, the menu is exactly where OFF puts it');
d.c = structuredClone(snap); d.c.uianim = 'on'; d.press('start'); const f0 = frame();
c.ok(!same(f0, offMenu), 'ON: on its first frame the menu is drawn 42 px right of its place');
for (let k = 0; k < 10; k++) d.tick();
d.press('b');
const ox = []; for (let k = 0; k < 6; k++) { const s = d.view().uiSlide; ox.push(s && s.menuOut ? s.menuOut.dx : -1); d.tick(); }
c.eq(ox, [3, 9, 9, 21, -1, -1], 'ON: B slides it out to the right, then it is gone');

// ON: a conversation's box
let talked = null;
for (const o of snap.ow.objs.filter((q) => q.vis && !q.hidden)) {
  for (const [dir, [ddx, ddy]] of [['up', [0, 1]], ['down', [0, -1]], ['left', [1, 0]], ['right', [-1, 0]]]) {
    d.c = structuredClone(snap); d.c.uianim = 'on';
    if (!d.path(o.x + ddx, o.y + ddy) || d.go(o.x + ddx, o.y + ddy) !== 'there') continue;
    d.face(dir); d.press('a');
    for (let i = 0; i < 40 && d.running() && !(d.view().ow.msg); i++) d.tick();
    if (d.running() && d.view().ow.msg) { talked = o.id; break; }
  }
  if (talked !== null) break;
}
c.ok(talked !== null, 'a person in the lab talks (a ROM textbox opens)', talked);
if (talked !== null) {
  const s0 = d.view().uiSlide;
  c.ok(s0 && s0.msgDy > 0 && s0.msgDy <= 28, 'ON: the box opens rising from below the screen', J(s0));
  for (let k = 0; k < 10; k++) d.tick();
  c.ok(!d.view().uiSlide, 'ON: eight frames later it is in its place');
  let shut = false, seen = [];
  for (let k = 0; k < 400 && !shut; k++) { d.press((k & 1) ? 'b' : 'a'); const s = d.view().uiSlide; if (!d.view().ow.msg && s && s.msgOut) { shut = true; for (let j = 0; j < 4; j++) { const q = d.view().uiSlide; seen.push(q && q.msgOut ? q.msgOut.dy : -1); d.tick(); } } else d.tick(); }
  c.ok(shut && J(seen) === J([2, 14, 28, -1]), 'ON: when it ends the box sinks with its last words, then it is gone', J(seen));
}
c.finish();
