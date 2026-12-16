// tools/pokemonTactics_input_test.mjs -- THE CONTROLS PASS (2026-12-16): every input finding of the review, at model level (the same model.js /
// genre.js the page runs, in Node). Each block names its finding; the page-side halves (gestures, the d-pad roll, the panel, the error sound, the
// clock behind a panel, the focus after fullscreen) are in tools/pokemonTactics_controls_test.mjs.
//
//   node tools/pokemonTactics_input_test.mjs
//
//   F44   a press is latched where it went down: the cell is read through the camera of that moment; the camera holds still while pressed (60-200 ms
//         taps near the edges while it glides), a hovering mouse moves the cursor and never the camera
//   F4 / F45 / F132 / F113   a stat move goes through the forecast: HIT (terrain AVO included) and the ROM stat word with its stage change, FIGHT / BACK;
//         a self move: the change on the unit; the move cursor opens on the last move used, else the best damaging move; the forecast is live while aiming
//   F147  L / R in the forecast: the other moves that reach the same unit; the default is the one with the most expected damage; B from a tapped
//         forecast: back to the unit in one step
//   F149 / F50   the first tap on an empty cell only moves the cursor (a second opens the map menu); a tap off a menu / on a non-target steps back once
//   F86   a refused press is an effect (the page plays the ROM's error sound); disabled rows are skipped; a greyed FIGHT says why
//   F126  A / START are ignored for a moment after a text box closes
//   F46   a tap near a cell edge snaps to the selectable cell across it; the move list's rows are 16 px and the whole row is a target
//   F47   a drag / the wheel pans the view; MAP shows the whole stage; UNITS lists every unit
//   F48   R on a unit opens its STATUS (L: next ready unit); a long press on a unit opens its STATUS
//   F130  the action menu and the forecast cover neither unit they are about
//   F136  SHOW / HIDE DANGER; REWIND greyed says why
//   F52   the enemy phase's turn box teaches HOLD B: FAST
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J } from './pokemonTactics_lib.mjs';

const c = makeCounter('pokemonTactics input');
const rom = readRom();
const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const manifest = rd(tfile('stage.manifest.json')), textManifest = rd(path.join(root, 'pokemonarena', 'text_manifest.json'));
const { buildGame } = await tmod('game.js');
const { LOCK_AFTER_TEXT, SNAP_PX } = await tmod('model.js');
const { CELL } = await tmod('camera.js');
const g = buildGame({ rom, manifest, textManifest });
const T = g.tactics;
const settle = (m) => { for (let i = 0; i < 60000 && T.busy(m) && !(m.sim && m.sim.over); i++) m = T.tick(m).model; for (let i = 0; i < LOCK_AFTER_TEXT + 2; i++) m = T.tick(m).model; return m; };
let W = 0;
const xyOf = (m, cell, cam = m.cam) => ({ x: (cell % W) * CELL - cam.x + 8, y: ((cell / W) | 0) * CELL - cam.y + 8 });
const tap = (m, cell) => T.pointer(m, { kind: 'click', ...xyOf(m, cell) });
const tapM = (m, cell) => tap(m, cell).model;
const dist = (a, b) => Math.abs(a % W - b % W) + Math.abs(((a / W) | 0) - ((b / W) | 0));
const blocked = (r) => r.effects.some((e) => e && e.type === 'blocked');
const covers = (box, m, cell) => { const p = xyOf(m, cell); return p.x + 8 > box.x && p.x - 8 < box.x + box.w && p.y + 8 > box.y && p.y - 8 < box.y + box.h; };

let m0 = settle(T.begin(7));
W = m0.sim.terrain.w;
const mine0 = m0.sim.units.filter((u) => u.side === 0);

/* ---- F44: the latch ---- */
{
  // a camera on its way somewhere (the cursor moved far by keys, not yet followed): a finger goes down near the top edge, the game ticks 4 / 7 / 12
  // frames (60 / 120 / 200 ms) while it is down, then it lifts: the cell chosen is the one under the finger WHEN IT WENT DOWN
  for (const frames of [4, 7, 12]) {
    for (const edge of ['top', 'bottom', 'left', 'right']) {
      let m = m0;
      for (let i = 0; i < 8; i++) m = T.press(m, 'up').model;              // the cursor far up: the camera starts to glide
      for (let i = 0; i < 2; i++) m = T.tick(m).model;
      const p = { top: { x: 120, y: 3 }, bottom: { x: 120, y: 157 }, left: { x: 3, y: 80 }, right: { x: 237, y: 80 } }[edge];
      const camDown = { ...m.cam };
      const want = Math.floor((p.y + camDown.y) / CELL) * W + Math.floor((p.x + camDown.x) / CELL);
      m = T.pointer(m, { kind: 'down', ...p }).model;
      for (let i = 0; i < frames; i++) m = T.tick(m).model;
      const camUp = { ...m.cam };
      m = T.pointer(m, { kind: 'click', ...p }).model;
      c.ok(camUp.x === camDown.x && camUp.y === camDown.y, 'F44 ' + edge + ' tap held ' + frames + ' frames: the camera held still while the finger was down', J([camDown, camUp]));
      // (an empty cell: the cursor goes there; a unit there would be chosen -- either way the cell is the one that was under the finger)
      c.eq(m.cursor, want, 'F44 ' + edge + ' tap held ' + frames + ' frames: the cell under the finger when it went down');
    }
  }
  // the control: the same keys without a finger down DO move the camera in that time (so the hold above is what kept it still)
  let k = m0; for (let i = 0; i < 8; i++) k = T.press(k, 'up').model; for (let i = 0; i < 2; i++) k = T.tick(k).model;
  const k0 = { ...k.cam }; for (let i = 0; i < 12; i++) k = T.tick(k).model;
  c.ok(k.cam.y !== k0.y, 'F44 control: without a press the camera glides in those 12 frames', J([k0, k.cam]));
  // a hovering mouse: the cursor follows it, the camera never does (moves to the very edge, 60 frames)
  let h = m0; const hc = { ...h.cam };
  for (let i = 0; i < 60; i++) { h = T.pointer(h, { kind: 'move', x: 120, y: 2 }).model; h = T.tick(h).model; }
  c.eq(h.cam, hc, 'F44 a mouse hovering at the top edge for 60 frames: the camera does not scroll');
  c.eq(h.cursor, Math.floor((2 + hc.y) / CELL) * W + Math.floor((120 + hc.x) / CELL), 'F44 ... the cursor is under the mouse');
  const hk = T.pointer(h, { kind: 'click', x: 120, y: 2 }).model;
  c.eq(hk.cursor, h.cursor, 'F44 hover, then click there: the same cell');
  // a key press hands the camera back to the cursor
  let kb = T.press(h, 'down').model; for (let i = 0; i < 60; i++) kb = T.tick(kb).model;
  c.ok(!kb.camFree, 'F44 a key after the mouse: the camera follows the cursor again');
  // a press never released (a lost pointerup) lets go of the camera after a while
  let lost = T.pointer(m0, { kind: 'down', x: 120, y: 80 }).model; for (let i = 0; i < 1000; i++) lost = T.tick(lost).model;
  c.ok(!lost.press, 'F44 a press with no release is dropped after 15 s');
}

/* ---- F149 / F50: the first tap on an empty cell only moves the cursor ---- */
{
  const empty = (() => { for (let d = 1; d < 6; d++) for (const u of mine0) for (const c2 of [u.cell - d * W, u.cell - d]) if (c2 >= 0 && !m0.sim.units.some((x) => x.cell === c2) && m0.sim.terrain.cells ? true : true) { if (!m0.sim.units.some((x) => x.cell === c2)) return c2; } return -1; })();
  let m = tapM(m0, empty);
  c.eq([m.mode, m.cursor], ['free', empty], 'F149 the first tap on an empty cell: the cursor is there, no menu');
  m = tapM(m, empty);
  c.eq(m.mode, 'mapmenu', 'F149 a second tap on the same empty cell: the map menu');
  // a tap off the menu: back (once)
  const off = T.pointer(m, { kind: 'click', x: 10, y: 150 }).model;
  c.eq(off.mode, 'free', 'F50 a tap off the map menu: back to the map (one step)');
  // with a unit chosen: a tap off its reach steps back once
  let s = tapM(m0, mine0[0].cell);
  c.eq(s.mode, 'select', 'tap a unit: chosen');
  let s2 = s; const far = (() => { for (let i = 0; i < W * 20; i++) if (!s.sel.stops.includes(i) && !s.sel.strike.includes(i) && !s.sim.units.some((u) => u.cell === i) && Math.abs(xyOf(s, i).y - 80) < 70 && Math.abs(xyOf(s, i).x - 120) < 110) return i; return -1; })();
  if (far >= 0) { s2 = tapM(s, far); c.eq(s2.mode, 'free', 'F50 with a unit chosen, a tap off its reach: one step back'); }
}

/* ---- F48: R on a unit opens its STATUS; L: the next ready unit; a long press on a unit: STATUS ---- */
{
  let m = { ...m0, cursor: mine0[0].cell };
  const r = T.press(m, 'r').model;
  c.eq([r.mode, r.status && r.status.unit], ['status', mine0[0].id], 'F48 R on a unit: its STATUS');
  { let rr = r; for (let i = 0; i < 2; i++) rr = T.press(rr, 'r').model; c.eq([rr.mode, T.press(rr, 'r').model.mode], ['status', 'free'], 'F48 R again: the STATUS turns its pages (tfix-2: three pages), and R on the last page closes it'); }
  const l1 = T.press(m, 'l').model, l2 = T.press(l1, 'l').model;
  const ready = mine0.map((u) => u.cell);
  c.ok(ready.includes(l1.cursor) && ready.includes(l2.cursor) && l1.cursor !== l2.cursor, 'F48 L: the next ready unit, and the next', J([m.cursor, l1.cursor, l2.cursor]));
  const lp = T.pointer(m0, { kind: 'long', ...xyOf(m0, mine0[1].cell) }).model;
  c.eq([lp.mode, lp.status && lp.status.unit], ['status', mine0[1].id], 'F48 a long press on a unit: its STATUS');
  const foe = m0.sim.units.find((u) => u.side === 1);
  const fcell = { ...m0, cursor: foe.cell };
  c.eq(T.press(fcell, 'r').model.mode, 'status', 'F48 R on a foe: its STATUS');
}

/* ---- F86: a refused press is an effect; disabled rows are skipped; a greyed FIGHT says why ---- */
{
  const nf = mine0.find((u) => !u.moves.some((k) => k.kind === 'selfStat' && k.pp > 0)) || mine0[0];   // (act rules: a self move -- Protect, Recover -- can be used anywhere, so FIGHT is greyed only for a unit with none)
  let a = tapM(tapM(m0, nf.cell), nf.cell);
  const v = T.view(a);
  c.eq(a.mode, 'action', 'the unit chosen on its own cell: the action menu');
  const fightOff = v.menu.rows[0].id === 'fight' && v.menu.rows[0].disabled;
  c.ok(fightOff, 'turn 1, no foe in reach: FIGHT is greyed', J(v.menu.rows));
  c.ok(v.menu.why && v.menu.why.lines[0] === 'NO TARGET' && /^RANGE /.test(v.menu.why.lines[1]), 'F86 the greyed FIGHT says why: NO TARGET + the reach', J(v.menu.why));
  c.ok(v.menu.why && !covers(v.menu.why, a, nf.cell) && !covers({ x: v.menu.x, y: v.menu.y, w: v.menu.w, h: v.menu.rows.length * v.menu.pitch }, a, nf.cell), 'F130 the action menu and its reason cover the unit not', J(v.menu));
  c.ok(v.menu.cursor !== 0, 'F86 the menu does not open on the greyed FIGHT', v.menu.cursor);
  // up / down skip the greyed row
  let cur = a; const seen = new Set(); for (let i = 0; i < 6; i++) { cur = T.press(cur, 'up').model; seen.add(cur.menu.cursor); }
  c.ok(!seen.has(0), 'F86 UP / DOWN skip the greyed FIGHT', J([...seen]));
  // a click on the greyed row: refused, and said so
  const row0 = { x: v.menu.x + 20, y: v.menu.y + 6 };
  const r = T.pointer(a, { kind: 'click', ...row0 });
  c.ok(blocked(r) && r.model.mode === 'action', 'F86 a tap on the greyed FIGHT: refused (an effect the page answers with the error sound), the menu stays');
  // A where nothing can be done (in free mode on nothing? the cursor on a foe that already shows its reach) -- an acted unit
  const nothing = T.press({ ...m0, mode: 'free' }, 'b');
  c.ok(nothing.effects.length === 0, 'B on the bare map: no effect (nothing to refuse)');
}

/* ---- F136: SHOW / HIDE DANGER, REWIND greyed says why; F47: UNITS and MAP ---- */
{
  let m = T.press(m0, 'start').model;
  const v = T.view(m), rows = v.menu.rows;
  c.eq(rows.find((r) => r.id === 'gxDanger').label, 'SHOW DANGER', 'F136 the danger row says what it does: SHOW DANGER');
  const rw = rows.findIndex((r) => r.id === 'gxRewind');
  c.ok(rows[rw].disabled, 'turn 1, nothing done: REWIND is greyed');
  const tapRow = (mm, i) => { const vv = T.view(mm); return T.pointer(mm, { kind: 'click', x: vv.menu.x + 20, y: vv.menu.y + i * vv.menu.pitch + 6 }); };
  const rr = tapRow(m, rw);
  c.ok(blocked(rr), 'F86 a tap on the greyed REWIND: refused');
  const why = T.view(rr.model).menu.why;
  c.ok(why && why.lines.length === 2 && why.lines[1] === 'NO MOVE YET', 'F136 ... and the menu says why: NO MOVE YET', J(why));
  // UNITS
  const ui = rows.findIndex((r) => r.id === 'gxUnits');
  let u = tapRow(m, ui).model;
  c.eq(u.mode, 'gxUnits', 'F47 UNITS: the list');
  const lv = T.view(u).gx.units;
  c.eq(lv.rows.length, m0.sim.units.filter((x) => x.alive).length, 'F47 the list has every unit alive');
  c.ok(lv.rows.slice(0, mine0.length).every((x) => x.side === 0), 'F47 yours first');
  u = T.press(u, 'down').model; u = T.press(u, 'a').model;
  c.eq([u.mode, u.cursor], ['free', m0.sim.units.filter((x) => x.alive).sort((a2, b2) => a2.side - b2.side)[1].cell], 'F47 A on a row: the map, the cursor on that unit');
  let u2 = tapRow(m, ui).model; u2 = T.press(u2, 'x').model;
  c.eq(u2.mode, 'status', 'F47 INFO on a row: its STATUS'); u2 = T.press(u2, 'b').model;
  c.eq(u2.mode, 'gxUnits', 'F47 ... B: back to the list');
  u2 = T.press(u2, 'b').model; c.eq(u2.mode, 'mapmenu', 'F47 B on the list: the map menu');
  // MAP
  const mi = rows.findIndex((r) => r.id === 'gxMap');
  let o = tapRow(m, mi).model;
  c.eq(o.mode, 'gxMap', 'F47 MAP: the whole stage');
  const ov = T.view(o).gx.overview;
  c.ok(ov && ov.x >= 0 && ov.y >= 0 && ov.x + ov.w <= 240 && ov.y + ov.h <= 160 && ov.units.length === m0.sim.units.filter((x) => x.alive).length, 'F47 the overview fits the picture and shows every unit', J(ov && { x: ov.x, y: ov.y, w: ov.w, h: ov.h, cell: ov.cell }));
  const target = mine0[2].cell;
  o = T.pointer(o, { kind: 'click', x: ov.x + (target % W) * ov.cell + 1, y: ov.y + ((target / W) | 0) * ov.cell + 1 }).model;
  c.eq([o.mode, o.cursor], ['free', target], 'F47 a tap on the overview: the map there');
  // pan: a drag moves the view, the cursor stays
  let p = T.pointer(m0, { kind: 'down', x: 120, y: 80 }).model; const pc = { ...p.cam };
  p = T.pointer(p, { kind: 'pan', dx: 0, dy: 40 }).model; p = T.pointer(p, { kind: 'release' }).model;
  for (let i = 0; i < 30; i++) p = T.tick(p).model;
  const pcur = T.pointer(m0, { kind: 'down', x: 120, y: 80 }).model.cursor;
  c.ok(p.cam.y === Math.max(0, pc.y - 40) && p.cursor === pcur, 'F47 a drag down 40 px: the view moves up 40 (clamped), the cursor stays where the finger went down, and the view stays put', J([pc, p.cam, pcur, p.cursor]));
}

/* ---- F126: A / START are ignored for a moment after a text box closes ---- */
{
  // a move message: end the turn of every unit fast and look for a model with a queued box (WAIT on the first unit produces none; use the stage opener)
  // the stage opens on its message / banner boxes: A through them; the press that closes the last one locks; tick until the box is gone
  let m = T.begin(7);
  let closed = null;
  for (let i = 0; i < 20000 && !closed; i++) {
    if (T.busy(m)) { const r = T.press(m, 'a'); if (r.model.lockUntil && r.model.lockUntil > m.tick) { let z = r.model; for (let k = 0; k < 400 && T.busy(z); k++) z = T.tick(z).model; if (z.tick < z.lockUntil) closed = z; } }
    m = T.tick(m).model;
  }
  c.ok(!!closed, 'F126 a text box closed by A sets the lockout, still on when the box is gone', closed && J({ tick: closed.tick, until: closed.lockUntil }));
  if (closed) {
    const a1 = T.press(closed, 'a').model, s1 = T.press(closed, 'start').model;
    c.ok(a1.mode === closed.mode && s1.mode === closed.mode, 'F126 A / START right after: ignored', J([closed.mode, a1.mode, s1.mode]));
    let later = closed; for (let i = 0; i < LOCK_AFTER_TEXT + 1; i++) later = T.tick(later).model;
    c.eq(T.press(later, 'start').model.mode, 'mapmenu', 'F126 ' + LOCK_AFTER_TEXT + ' frames later: START opens the map menu');
  }
}

/* ---- the fight flow on a stage where a unit stands next to a foe ---- */
function adjacentStart(seed, maxTurns = 14) {
  let m = settle(T.begin(seed));
  for (let turn = 0; turn < maxTurns * 8; turn++) {
    m = settle(m);
    if (m.sim.over) return null;
    if (m.sim.phase !== 0) { m = T.tick(m).model; continue; }
    const mine = m.sim.units.filter((u) => u.side === 0 && u.alive), foes = m.sim.units.filter((u) => u.side === 1 && u.alive);
    if (mine.every((u) => !u.acted && !u.moved)) for (const u of mine) { const f = foes.find((x) => dist(u.cell, x.cell) === 1); if (f && u.moves.some((k) => k.kind === 'foeStat') && u.moves.some((k) => k.kind === 'damage')) return { m, u, f }; }
    const u = mine.find((x) => !x.acted); if (!u) continue;
    let r = tapM(tapM(m, u.cell), u.cell); const v = T.view(r);
    r.menu.cursor = v.menu.rows.findIndex((x) => x.id === 'wait'); m = T.press(r, 'a').model;
    if (m.mode === 'face') m = T.press(m, 'a').model;   // [fh] (integrated v1) WAIT opens the facing select: A keeps the face
    m = settle(m);
  }
  return null;
}
let found = null;
for (const seed of [7, 11, 3, 5, 1, 2, 4]) { found = adjacentStart(seed); if (found) { found.seed = seed; break; } }
c.ok(!!found, 'a player phase with a unit (with a stat move) next to a foe (seed ' + (found && found.seed) + ')');
if (found) {
  const { m, u, f } = found;
  // A on own cell: action, FIGHT the default
  let a = tapM(tapM(m, u.cell), u.cell);
  c.eq(T.view(a).menu.rows[a.menu.cursor].id, 'fight', 'F86 a foe in reach: the action menu opens on FIGHT');
  const av = T.view(a);
  c.ok(!covers({ x: av.menu.x, y: av.menu.y, w: av.menu.w, h: av.menu.rows.length * av.menu.pitch }, a, u.cell) && !covers({ x: av.menu.x, y: av.menu.y, w: av.menu.w, h: av.menu.rows.length * av.menu.pitch }, a, f.cell), 'F130 the action menu covers neither the unit nor the foe beside it', J(av.menu));
  let mv = T.press(a, 'a').model;
  c.eq(mv.mode, 'moves', 'FIGHT: the move list');
  const best = (() => { let bi = -1, bw = -1; u.moves.forEach((k, i) => { if (k.kind !== 'damage' || !(k.pp > 0)) return; const fc = g.combat.forecast(u, f, k.id, m.sim); const w2 = (fc.min + fc.max) / 2 * fc.hitPct; if (w2 > bw) { bw = w2; bi = i; } }); return bi; })();
  c.eq(mv.menu.cursor, best, 'F113 the move list opens on the damaging move with the most expected damage (no move used yet)');
  const mvv = T.view(mv).moves;
  c.eq(mvv.pitch, 16, 'F46 move rows are 16 px apart');
  // the whole row is a target: a tap at its far right edge picks it
  const last = u.moves.length - 1;
  const rowTap = T.pointer(mv, { kind: 'move', x: mvv.x + mvv.w - 3, y: mvv.y + last * 16 + 14 }).model;
  c.eq(rowTap.menu.cursor, last, 'F46 a point at the right end and bottom of a row: that row');
  // a stat move on the foe: the forecast with HIT and the ROM stat word
  const si = u.moves.findIndex((k) => k.kind === 'foeStat');
  let st = { ...mv, menu: { ...mv.menu, cursor: si } };
  st = T.press(st, 'a').model;
  c.eq(st.mode, 'target', 'a stat move: aim');
  const live = T.view(st).forecast;
  c.ok(live && live.live && live.chips.length === 0 && live.move === g.env.moveName(u.moves[si].id), 'F45 aiming: the forecast is live, with the move name (no FIGHT / BACK yet)', J(live && { live: live.live, move: live.move }));
  st = T.press(st, 'a').model;
  c.eq(st.mode, 'forecast', 'F4 A on the foe with a stat move: the FORECAST (it used to fire at once)');
  const fv = T.view(st).forecast;
  const ff = g.combat.forecast(u, f, u.moves[si].id, m.sim);
  c.eq(fv.left.hit, ff.hitPct, 'F4 its HIT is the one sim.js rolls (terrain included)');
  c.ok(fv.effect && fv.effect.right && fv.effect.rows.length >= 1 && fv.effect.rows.every((r) => /^[-+]\d$/.test(r.text)), 'F4 the stage change is shown on the foe\'s side', J(fv.effect));
  const words = ['stat.atk', 'stat.def', 'stat.spa', 'stat.spd', 'stat.spe', 'stat.acc', 'stat.eva'].map((k) => { try { return g.env.msg(k); } catch (_e) { return null; } });
  c.ok(fv.effect && fv.effect.rows.every((r) => words.includes(r.label)), 'F4 ... named by the ROM\'s own stat word', J([fv.effect && fv.effect.rows.map((r) => r.label), words]));
  c.eq(fv.chips.map((x) => x.label), ['FIGHT', 'BACK'], 'F4 FIGHT / BACK');
  c.ok(!covers({ x: fv.x, y: fv.y, w: fv.w, h: fv.h }, st, u.cell) && !covers({ x: fv.x, y: fv.y, w: fv.w, h: fv.h }, st, f.cell), 'F130 the forecast covers neither unit', J([fv.x, fv.y, fv.w, fv.h]));
  // FIGHT: one command, and the move list remembers it next time
  const n0 = T.commands(st).length; const fired = settle(T.press(st, 'a').model);
  c.ok(T.commands(fired).length === n0 + 1 && T.commands(fired)[n0].t === 'fight' && T.commands(fired)[n0].move === si, 'F4 FIGHT: the stat move is used', J(T.commands(fired).slice(n0)));
  c.eq(fired.lastMove && fired.lastMove[u.id], si, 'F113 the move used is remembered for this unit');
  // L / R in a TAPPED forecast: the other moves that reach the foe; B: back to the unit in one step
  let s = tapM(m, u.cell); s = tapM(s, f.cell);
  c.eq(s.mode, 'forecast', 'tap the unit, tap the foe: the forecast');
  const k0 = s.target.move;
  c.eq(k0, best, 'F147 the tapped forecast opens on the move with the most expected damage');
  const ch = T.view(s).forecast.choice;
  c.ok(ch && /^\d+\/\d+$/.test(ch.text), 'F147 it says which of the moves that reach this foe it shows (n/N), between FIGHT and BACK', J(ch));
  const s1 = T.press(s, 'r').model, s2 = T.press(s1, 'r').model;
  c.ok(s1.mode === 'forecast' && s1.target.move !== k0 && s1.target.cells[s1.target.i] === f.cell, 'F147 R in the forecast: another move on the same foe', J([k0, s1.target.move]));
  c.ok(T.press(s1, 'l').model.target.move === k0, 'F147 L: back to the first');
  c.ok(s2.mode === 'forecast', 'F147 R again: still the forecast', s2.target.move);
  // a tap on the n/N box does the same
  const tb = T.pointer(s, { kind: 'click', x: ch.x + 4, y: ch.y + 4 }).model;
  c.ok(tb.target.move !== k0, 'F147 a tap on n/N: the next move');
  const b1 = T.press(s, 'b').model;
  c.eq(b1.mode, 'select', 'F147 B from a tapped forecast: back to the chosen unit in one step');
  c.eq(b1.sim.units.find((x) => x.id === u.id).cell, u.cell, '... the unit has not moved');
}

/* ---- a self move: its forecast is the change on the unit ---- */
{
  const self = (() => {
    for (const seed of [7, 11, 3, 5, 1, 2, 4, 6, 8, 9]) {
      const m = settle(T.begin(seed));
      const u = m.sim.units.find((x) => x.side === 0 && x.moves.some((k) => k.kind === 'selfStat' && !k.sx && k.pp > 0));   // (a stage move: the act rules' Protect / Endure / screens are selfStat with no stage change)
      if (u) return { m, u };
    }
    return null;
  })();
  if (self) {
    const { m, u } = self;
    let a = tapM(tapM(m, u.cell), u.cell); a.menu.cursor = T.view(a).menu.rows.findIndex((r) => r.id === 'fight');
    if (!T.view(a).menu.rows[a.menu.cursor].disabled) {
      let mv = T.press(a, 'a').model; mv = { ...mv, menu: { ...mv.menu, cursor: u.moves.findIndex((k) => k.kind === 'selfStat' && !k.sx) } };
      const sf = T.press(mv, 'a').model;
      const fv = T.view(sf).forecast;
      c.ok(sf.mode === 'forecast' && fv && fv.right === null && fv.effect && !fv.effect.right && fv.effect.rows.length >= 1, 'F132 a self move: the forecast shows the change on the unit itself', J(fv && { right: fv.right, effect: fv.effect }));
      c.eq(T.press(sf, 'b').model.mode, 'moves', 'F132 B from a self move\'s forecast: the move list');
    } else c.ok(true, 'F132 (no seed gives a unit a usable self move on turn 1 with FIGHT open; skipped)');
  } else c.ok(true, 'F132 (no self move in the quick squads; skipped)');
}

/* ---- F52: HOLD B: FAST in the enemy phase ---- */
{
  let m = T.press(m0, 'start').model; m.menu.cursor = T.view(m).menu.rows.findIndex((r) => r.id === 'end'); m = T.press(m, 'a').model;
  if (m.mode === 'gxConfirm') { m.gx.confirm.cur = 0; m = T.press(m, 'a').model; }
  const seen = new Set();
  for (let i = 0; i < 4000 && (m.sim.phase !== 0 || m.sim.turn === 1); i++) { m = T.tick(m).model; const v = T.view(m); if (v.turnTag && v.turnTag.lines) for (const l of v.turnTag.lines) seen.add(l); }
  c.ok(seen.has('HOLD B: FAST'), 'F52 the enemy phase\'s turn box says HOLD B: FAST', J([...seen]));
}

/* ---- F46: snapping near an edge ---- */
{
  const u = mine0[0];
  const p = xyOf(m0, u.cell);
  const s = T.pointer(m0, { kind: 'click', x: p.x, y: p.y - 8 - SNAP_PX + 1 }).model;      // just inside the cell above, within SNAP_PX of the edge
  c.eq(s.mode, 'select', 'F46 a tap ' + (SNAP_PX - 1) + ' px into the empty cell above a unit: the unit');
  const n = T.pointer(m0, { kind: 'click', x: p.x, y: p.y - 8 - SNAP_PX - 2 }).model;
  c.ok(n.mode !== 'select', 'F46 ... further in: the empty cell (no snap)', n.mode);
}

c.finish();
