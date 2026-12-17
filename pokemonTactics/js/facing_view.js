// pokemonTactics/js/facing_view.js -- [fh] HOW FACING AND HEIGHT ARE SHOWN AND CHOSEN (rules feature 'fh'; the rules are facing.js / sim.js).
// model.js calls in through hooks fenced `// [fh:model]`. Pure: reads and writes the model (plain JSON), no DOM, no clock, no randomness.
//
//   const F = createFacingView(env, api)    api: { ME, W, CELL, GEOM, VIEW_H, apply, afterAct, actionRows, screenOf }
//   F.on(m)                    is facing on in this battle (the sim state's features)
//   F.dir(s, u)                the direction a unit's ROM overworld sprite looks: its face (facing on), else 'down' as before
//   F.wait(m, u, cmd?)         WAIT chosen: with facing on, FFT's facing select opens (mode 'face') and true is returned; else false. cmd: the
//                              turn-ending command the face is for when it is not WAIT ([cx] RESCUE / DROP: { t, unit, to }); its chip says so
//   F.press(m, action)         in mode 'face': arrows turn, A = WAIT (or the cmd) with that face, B = back to the action menu
//   F.pointer(m, ev)           in mode 'face': a tap on the map turns the unit toward the tapped cell (on the unit itself: WAIT), the WAIT / BACK chips
//   F.via(ptr)                 the input that is driving the model (true: a tap / click; false: keys): the facing select's hint names it
//   F.turned(s, u, cell)       the unit as it will stand when it attacks `cell` (it turns to its target first): the counter's forecast
//   F.forecast(m, fc, f, cf)   the forecast's FACE / HEIGHT marks (fc.left/right .fhMark 'BACK+20' / 'SIDE+10', .hiMark 'HI+10%')
//   F.view(m, v)               v.fh (the facing select: the front cell under the ROM cursor, the exposed back cell, the window lines, the chips), the
//                              turning unit's sprite, and the terrain window's height (v.gx.terrain.hgt)

import { DIRS } from './terrain.js';
import { fhOn, faceToward, real } from './facing.js';
import { word } from './words.js';

const FACE_WORD = Object.freeze(['fhFaceDown', 'fhFaceUp', 'fhFaceLeft', 'fhFaceRight']);
const KEY_DIR = Object.freeze({ down: 0, up: 1, left: 2, right: 3 });
const BACK = Object.freeze([1, 0, 3, 2]);

export function createFacingView(env, api) {
  const { W, CELL, GEOM, VIEW_H } = api;
  const on = (m) => !!(m && m.sim && fhOn(m.sim));
  const dir = (s, u) => (fhOn(s) && u && Number.isInteger(u.face) && u.face >= 0 && u.face < 4 ? DIRS[u.face] : 'down');
  const unitOf = (m) => m.sim.units.find((x) => x.id === m.fh.unit);
  const step = (cell, d) => {
    const x = (cell % W) + [0, 0, -1, 1][d], y = ((cell / W) | 0) + [1, -1, 0, 0][d];
    return x >= 0 && x < W && y >= 0 && y < env.stage.h ? y * W + x : -1;
  };
  function chips(m) {
    const u = unitOf(m), s = api.screenOf(m, u.cell);
    const y = s.y >= 72 ? 4 : VIEW_H - 4 - GEOM.chipH;               // the edge away from the unit
    return [{ id: 'wait', x: 120 - 8 - GEOM.chipW, y, w: GEOM.chipW, h: GEOM.chipH }, { id: 'back', x: 120 + 8, y, w: GEOM.chipW, h: GEOM.chipH }];
  }
  let ptr = false;
  const via = (p) => { ptr = !!p; };
  const cmdRow = (c) => (c && c.t === 'rescue' ? 'cxRescue' : c && c.t === 'drop' ? 'cxDrop' : 'wait');   // [cx] the action-menu row the cmd came from
  function wait(m, u, cmd = null) {
    if (!on(m)) return false;
    m.mode = 'face'; m.menu = { cursor: 0 };
    m.fh = { unit: u.id, dir: Number.isInteger(u.face) && u.face >= 0 && u.face <= 3 ? u.face : 0, ...(cmd ? { cmd: { ...cmd } } : {}), ...(ptr ? { ptr: true } : {}) };
    return true;
  }
  function confirm(m) { const id = m.fh.unit, d = m.fh.dir, c = m.fh.cmd; m.fh = null; api.apply(m, c ? { ...c, face: d } : { t: 'wait', unit: id, face: d }); api.afterAct(m); }
  function back(m) { const row = cmdRow(m.fh && m.fh.cmd); m.fh = null; m.mode = 'action'; m.menu = { cursor: Math.max(0, api.actionRows(m).findIndex((r) => r.id === row)) }; }
  function press(m, action) {
    if (m.mode !== 'face' || !m.fh) return false;
    if (action in KEY_DIR) { m.fh.dir = KEY_DIR[action]; m.menu.cursor = 0; return true; }
    if (action === 'a') { if (m.menu.cursor === 1) back(m); else confirm(m); return true; }
    if (action === 'b') { back(m); return true; }
    return true;
  }
  function pointer(m, ev, cellAt) {
    if (m.mode !== 'face' || !m.fh) return false;
    const click = ev.kind === 'click';
    const cs = chips(m), hit = cs.findIndex((c) => ev.x >= c.x && ev.x < c.x + c.w && ev.y >= c.y && ev.y < c.y + c.h);
    if (hit >= 0) { m.menu.cursor = hit; if (click) { if (hit === 0) confirm(m); else back(m); } return true; }
    if (!click) return true;
    const c = cellAt(m, ev.x, ev.y), u = unitOf(m);
    if (c < 0) return true;
    if (c === u.cell) { confirm(m); return true; }
    const d = faceToward(W, u.cell, c);
    if (d >= 0) { m.fh.dir = d; m.menu.cursor = 0; }
    return true;
  }
  const turned = (s, u, cell) => (fhOn(s) && u && cell >= 0 && cell !== u.cell ? { ...u, face: faceToward(s.terrain.w, u.cell, cell) } : u);
  const relWord = (r) => (r === 'back' ? 'fhBack' : r === 'side' ? 'fhSide' : null);
  function marks(side, f) {
    if (!side || !f || !f.fh) return;
    const k = relWord(f.fh.rel);
    if (k) side.fhMark = word(k, { n: f.fh.hit });
    if (f.fh.high) side.hiMark = word('fhHigh', { n: f.fh.dmg });
  }
  /** the forecast's marks: f = the attack's combat.forecast, cf = the counter's (each carries .fh when facing or height changed it) */
  function forecast(m, fc, f, cf) { if (on(m) && fc) { marks(fc.left, f); marks(fc.right, cf); } }
  function view(m, v) {
    if (!on(m)) return;
    const s = m.sim;
    if (m.mode === 'face' && m.fh && v.mode === 'face') {
      const u = unitOf(m), d = m.fh.dir, front = step(u.cell, d), bk = step(u.cell, BACK[d]);
      const vu = v.units.find((x) => x.id === u.id); if (vu) vu.dir = DIRS[d];
      delete v.turnTag;                                                  // (the select's window and chips take the picture's edge)
      if (front >= 0) v.cursor = { cell: front, x: (front % W) * CELL, y: ((front / W) | 0) * CELL, pulse: ((m.tick >> 4) & 1) };
      const sc = api.screenOf(m, u.cell);
      v.fh = { back: bk, on: ((m.tick >> 3) & 1) === 0, lines: [word(FACE_WORD[d]), word(m.fh.ptr ? 'fhFaceHintPtr' : 'fhFaceHint')],
        win: { x: 64, y: sc.y >= 72 ? 26 : 160 - 26 - 30, w: 112, h: 26 },
        chips: chips(m).map((c, i) => ({ ...c, label: word(i === 0 ? cmdRow(m.fh.cmd) : 'back'), on: m.menu.cursor === i })) };
    }
    if (v.gx && v.gx.terrain) {
      const e = s.terrain.e[m.cursor];
      v.gx.terrain.hgt = real(e) ? word('fhHeight', { n: e }) : word('fhAny');
    }
  }
  return { on, dir, via, wait, press, pointer, turned, forecast, view };
}
