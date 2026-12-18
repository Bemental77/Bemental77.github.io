// tools/pokemonTactics_controls_test.mjs -- the /pokemonTactics/ touch pad measured against the documented rules it was built from
// (pokemonTactics/README.md "Touch controls: research and decisions"; the rule ids S1 / S2 / G1 / G2 / P1-P4 are the comment block in index.html).
//
//   TACTICS_PORT=9300 TACTICS_CDP=10500 node tools/pokemonTactics_controls_test.mjs
//
// ONE headless phone browser (muted, throwaway profile, touch emulation, dpr 3). The page boots, QUICK BATTLE starts, and then at every size
// (portrait 320x568, 360x780, 375x667, 390x844, 412x917, 430x932; landscape 568x320, 667x375, 844x390, 932x430; tablet 768x1024, 1024x768 -- which
// screenfit.js lays out as portrait, since it is not under 560 px tall), each in the normal layout and in fullscreen (body[data-full="1"]):
//   P3  every pad button's rect is fully inside the viewport and does not overlap the picture; the ROM line too, and it overlaps no button
//   S1  d-pad arms, A, B >= 52 x 52 CSS px            S2  L, R, INFO, MENU >= 48 x 48 CSS px
//       (held sideways, 1.1.13: arms >= 44, A / B >= 48 -- js/landfit.js gives the picture the screen's height first)
//   G1  >= 12 px between any two targets of different functions (the picture, the header buttons -- the audio bar's speaker included -- and the floating exit
//       button and speaker count as targets)
//   G2  >= 32 px between MENU and A / B
//   P1  L and R: same size, same top, the same inset from their own edge, above the d-pad / A / B
//   P2  one top row in both orientations: L, MENU, INFO, R left to right at one height, MENU on the d-pad's (left) half, INFO on A / B's
//   P4  landscape: the d-pad, A and B centres lie 13.8-27.5 mm from their lower corner (Li et al. 2021's recommended secondary zone), at 0.1875 mm/px
//       (INFERRED), and every bottom-row button keeps >= 12 px from the bottom edge (Delta: 15 pt)
//   taps (real touch events on the button centres): L puts the cursor on a ready unit and cycles; R opens the status of the unit under the cursor (F48),
//   B closes it; INFO opens the unit's status, B closes it;
//   MENU opens the map menu ON BACK (A there goes back, the turn is not ended), MENU + B closes it; A on a unit selects it, B goes back; the d-pad moves the cursor.
// Screenshots: TACTICS_ERGO_OUT (default TACTICS_OUT/controls), one per size and layout.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, startServer, stopServer, reapLeaks, outDir, BASE, CDP0, J, sleep } from './pokemonTactics_lib.mjs';
import { withBrowser } from './headless_cdp.mjs';

const c = makeCounter('pokemonTactics controls');
const H = 'window.__tacticsHub';
const shots = process.env.TACTICS_ERGO_OUT || outDir('controls');
fs.mkdirSync(shots, { recursive: true });
const MM = 0.1875;                       // mm per CSS px: INFERRED from Google's "48x48dp ... about 9mm"
const SIZES = [[320, 568], [360, 780], [375, 667], [390, 844], [412, 917], [430, 932], [568, 320], [667, 375], [844, 390], [932, 430], [768, 1024], [1024, 768]];
const S1 = 52, S1_SIDEWAYS = 44, S2 = 48, G1 = 12, G2 = 32, LI_MIN = 13.8 / MM, LI_MAX = 27.5 / MM, BOTTOM = 12;
const GROUP = { bUp: 'dpad', bDown: 'dpad', bLeft: 'dpad', bRight: 'dpad', bA: 'a', bB: 'b', bL: 'l', bR: 'r', bX: 'info', bStart: 'menu' };

const MEASURE = `(() => {
  const vis = (e) => { if (!e) return false; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; };
  const out = { vw: document.documentElement.clientWidth, vh: innerHeight, layout: document.body.dataset.layout, full: document.body.dataset.full, pad: document.body.dataset.pad, btn: {}, other: {} };
  for (const e of document.querySelectorAll('.pbtn')) if (vis(e)) out.btn[e.id] = box(e);
  const cv = document.getElementById('hub'); if (vis(cv)) out.other.canvas = box(cv);
  const rs = document.getElementById('romStatus'); if (vis(rs) && rs.textContent.trim()) out.rom = box(rs);
  for (const e of document.querySelectorAll('#top a, #top button, #fullExit, #debugFull, #audioBar.ab-float button')) if (vis(e) && e.offsetParent !== null || ((e.id === 'fullExit' || e.id === 'debugFull') && vis(e)) || (e.closest('.ab-float') && vis(e))) out.other[e.id || e.className] = box(e);
  return out;
})()`;

const gapOf = (a, b) => { const dx = Math.max(0, a.left - b.right, b.left - a.right), dy = Math.max(0, a.top - b.bottom, b.top - a.bottom); return Math.hypot(dx, dy); };
const cx = (r) => (r.left + r.right) / 2, cy = (r) => (r.top + r.bottom) / 2;
const f1 = (x) => Math.round(x * 10) / 10;

function judge(tag, g) {
  const B = g.btn, ids = Object.keys(GROUP);
  c.eq(g.pad, 'on', tag + ': the touch pad is on');
  c.eq(ids.filter((id) => !B[id]), [], tag + ': all ten pad buttons are visible');
  const cv = g.other.canvas;
  const rows = [];
  for (const id of ids) {
    const r = B[id]; if (!r) continue;
    c.ok(r.left >= 0 && r.top >= 0 && r.right <= g.vw + 0.5 && r.bottom <= g.vh + 0.5, tag + ' P3: ' + id + ' is fully on screen', J(r) + ' vw ' + g.vw + ' vh ' + g.vh);
    c.ok(!cv || gapOf(r, cv) > 0, tag + ' P3: ' + id + ' does not overlap the picture', J({ r, cv }));
    // (js/landfit.js, the sideways fill) held sideways the arms give way to the picture, never under 44 px (A / B: the arm + 4)
    const s1 = g.layout === 'landscape' ? (GROUP[id] === 'dpad' ? S1_SIDEWAYS : S1_SIDEWAYS + 4) : S1;
    const min = GROUP[id] === 'dpad' || GROUP[id] === 'a' || GROUP[id] === 'b' ? s1 : S2;
    c.ok(r.w >= min - 0.01 && r.h >= min - 0.01, tag + ' ' + (min === s1 ? 'S1' : 'S2') + ': ' + id + ' >= ' + min + ' px', f1(r.w) + 'x' + f1(r.h));
    rows.push(id + ' ' + f1(r.w) + 'x' + f1(r.h) + '@' + f1(r.left) + ',' + f1(r.top));
  }
  // G1 / G2 over every pair of targets of different functions (pad buttons + the picture + header / exit buttons)
  const targets = [...ids.filter((id) => B[id]).map((id) => ({ id, g: GROUP[id], r: B[id] })), ...Object.entries(g.other).map(([id, r]) => ({ id, g: 'other:' + id, r }))];
  let minG1 = Infinity, minG1pair = '', minMenu = Infinity, minMenuPair = '';
  for (let i = 0; i < targets.length; i++) for (let j = i + 1; j < targets.length; j++) {
    const a = targets[i], b = targets[j];
    if (a.g === b.g) continue;
    if (a.g.startsWith('other:') && b.g.startsWith('other:')) continue;          // the page's own chrome vs itself is not this pad's business
    const d = gapOf(a.r, b.r);
    if (d < minG1) { minG1 = d; minG1pair = a.id + '/' + b.id; }
    c.ok(d >= G1 - 0.01, tag + ' G1: ' + a.id + ' / ' + b.id + ' >= ' + G1 + ' px apart', f1(d));
    if ((a.id === 'bStart' || b.id === 'bStart') && ['bA', 'bB'].includes(a.id === 'bStart' ? b.id : a.id)) {
      if (d < minMenu) { minMenu = d; minMenuPair = a.id + '/' + b.id; }
      c.ok(d >= G2 - 0.01, tag + ' G2: MENU / ' + (a.id === 'bStart' ? b.id : a.id) + ' >= ' + G2 + ' px apart', f1(d));
    }
  }
  // P3: the ROM line
  if (g.rom) {
    const r = g.rom;
    c.ok(r.left >= -0.5 && r.top >= 0 && r.right <= g.vw + 0.5 && r.bottom <= g.vh + 0.5, tag + ' P3: the ROM line is fully on screen', J(r) + ' vw ' + g.vw + ' vh ' + g.vh);
    c.ok(!cv || gapOf(r, cv) > 0, tag + ' P3: the ROM line does not overlap the picture', J({ r, cv }));
    const hit = ids.filter((id) => B[id] && gapOf(r, B[id]) === 0);
    c.eq(hit, [], tag + ' P3: the ROM line overlaps no button');
  }
  // P1
  const L = B.bL, R = B.bR;
  if (L && R) {
    c.ok(Math.abs(L.top - R.top) <= 1, tag + ' P1: L and R have the same top', L.top + ' / ' + R.top);
    c.ok(Math.abs(L.w - R.w) <= 1 && Math.abs(L.h - R.h) <= 1, tag + ' P1: L and R are the same size', J([L.w, L.h, R.w, R.h]));
    c.ok(Math.abs(L.left - (g.vw - R.right)) <= 1, tag + ' P1: L and R have the same inset from their own edge', L.left + ' / ' + (g.vw - R.right));
    c.ok(L.bottom <= Math.min(B.bUp.top, B.bLeft.top) && R.bottom <= Math.min(B.bA.top, B.bB.top), tag + ' P1: L / R are above the d-pad and A / B');
  }
  // P2
  const X = B.bX, M = B.bStart;
  if (g.layout === 'portrait') {
    c.ok(Math.abs(cy(X) - cy(L)) <= 1 && Math.abs(cy(M) - cy(L)) <= 1, tag + ' P2: MENU and INFO are at L / R\'s height', J([cy(L), cy(M), cy(X)]));
    c.ok(L.right < M.left && M.right < X.left && X.right < R.left, tag + ' P2: the top row reads L, MENU, INFO, R');
    c.ok(cx(M) < g.vw / 2 && cx(X) > g.vw / 2, tag + ' P2: MENU on the d-pad (left) half, INFO on A / B\'s');
  } else {
    c.ok(cx(M) < cv.left && cx(M) > B.bL.left, tag + ' P2: MENU is in the d-pad column (left of the picture), away from A');
    c.ok(cx(X) > cv.right, tag + ' P2: INFO is in the A / B column');
  }
  // P4
  const zone = {};
  if (g.layout === 'landscape') {
    const dp = { x: (B.bLeft.left + B.bRight.right) / 2, y: (B.bUp.top + B.bDown.bottom) / 2 };
    const dl = Math.hypot(dp.x, g.vh - dp.y), da = Math.hypot(g.vw - cx(B.bA), g.vh - cy(B.bA)), db = Math.hypot(g.vw - cx(B.bB), g.vh - cy(B.bB));
    for (const [n, d] of [['dpad', dl], ['A', da], ['B', db]]) {
      zone[n] = f1(d) + 'px=' + f1(d * MM) + 'mm';
      c.ok(d >= LI_MIN && d <= LI_MAX, tag + ' P4: the ' + n + ' centre is 13.8-27.5 mm from its lower corner', zone[n]);
    }
    for (const id of ['bDown', 'bLeft', 'bRight', 'bA', 'bB']) c.ok(g.vh - B[id].bottom >= BOTTOM - 0.01, tag + ' P4: ' + id + ' keeps >= ' + BOTTOM + ' px from the bottom edge', f1(g.vh - B[id].bottom));
  }
  if (g.rom) rows.push('rom ' + f1(g.rom.w) + 'x' + f1(g.rom.h) + '@' + f1(g.rom.left) + ',' + f1(g.rom.top));
  return { rows, minG1: f1(minG1) + ' (' + minG1pair + ')', minMenu: f1(minMenu) + ' (' + minMenuPair + ')', canvas: cv ? f1(cv.w) + 'x' + f1(cv.h) + '@' + f1(cv.left) + ',' + f1(cv.top) : null, zone };
}

async function waitIdle(page) {
  for (let i = 0; i < 60; i++) { if (!(await page.eval(`!!(${H}.busy && ${H}.busy())`))) return true; await page.eval(`${H}.tick(4)`); await sleep(20); }
  return false;
}
async function tapBtn(page, id) {
  const r = await page.eval(`(() => { const b = document.getElementById(${J(id)}).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  const t0 = Date.now(); await page.tap(r.x, r.y); const held = Date.now() - t0; await sleep(90); await waitIdle(page);
  // held: ms from sending touchStart to touchEnd's ack -- a tap held past the input layer's 400 ms repeat delay (pokemonarena/js/input.js) is a hold
  // and may step twice: a loaded machine, not the pad (v2 suite: 667x375 read one cell off once and passed alone)
  return { held, ...(await page.eval(`(() => { const m = ${H}.model(); return { mode: m.mode, cursor: m.cursor, ready: m.sim.units.filter((u) => u.side === 0 && u.alive && !u.acted).map((u) => u.cell) }; })()`)) };
}

async function taps(page, tag) {
  const s0 = await page.eval(`(() => { const m = ${H}.model(); return { mode: m.mode, cursor: m.cursor }; })()`);
  c.eq(s0.mode, 'free', tag + ' taps: the map is in free mode');
  const r1 = await tapBtn(page, 'bL');
  c.ok(r1.mode === 'free' && r1.ready.includes(r1.cursor), tag + ' tap L: the cursor is on a ready unit', J(r1));
  const r2 = await tapBtn(page, 'bL');
  c.ok(r2.ready.includes(r2.cursor) && r2.cursor !== r1.cursor, tag + ' tap L again: the next ready unit', J([r1.cursor, r2.cursor]));
  const l1 = await tapBtn(page, 'bR');
  c.eq(l1.mode, 'status', tag + ' tap R on a unit: its status (F48)');
  const l2 = await tapBtn(page, 'bB');
  c.eq([l2.mode, l2.cursor], ['free', r2.cursor], tag + ' tap B: the status closes, the cursor where it was');
  const i1 = await tapBtn(page, 'bX');
  c.eq(i1.mode, 'status', tag + ' tap INFO: the unit status opens');
  const i2 = await tapBtn(page, 'bB');
  c.eq(i2.mode, 'free', tag + ' tap B: the status closes');
  const m1 = await tapBtn(page, 'bStart');
  c.eq(m1.mode, 'mapmenu', tag + ' tap MENU: the map menu (END TURN) opens');
  c.eq(await page.eval(`${H}.view().menu.rows[${H}.model().menu.cursor].id`), 'back', tag + ' tap MENU: its cursor is on BACK, not END TURN');   // (genre: the menu has STATUS / REWIND / SPEED rows between them)
  const m1a = await tapBtn(page, 'bA');
  c.eq(m1a.mode, 'free', tag + ' tap MENU then A: back to the map, the turn is NOT ended');
  await tapBtn(page, 'bStart');
  const m2 = await tapBtn(page, 'bB');
  c.eq(m2.mode, 'free', tag + ' tap B: the map menu closes, the turn is NOT ended');
  const a1 = await tapBtn(page, 'bA');
  c.eq(a1.mode, 'select', tag + ' tap A on a unit: it is selected (its reach shows)');
  const a2 = await tapBtn(page, 'bB');
  c.eq(a2.mode, 'free', tag + ' tap B: the selection is cancelled');
  // the d-pad pair, taken again (at most 3 tries) only when a tap was held past the repeat delay: such a pair measures the machine, not the pad
  let d0 = a2.cursor, d1 = null, d2 = null, tries = 0;
  for (; tries < 3; tries++) {
    if (tries) d0 = (await page.eval(`${H}.model().cursor`));
    let back = 'bLeft';
    d1 = await tapBtn(page, 'bRight');
    if (d1.cursor === d0) { d1 = await tapBtn(page, 'bLeft'); back = 'bRight'; }
    d2 = await tapBtn(page, back);
    if (d1.held < 350 && d2.held < 350) break;
    console.log(tag + ' d-pad pair retaken: a tap was held ' + Math.max(d1.held, d2.held) + ' ms (repeat delay 400)');
  }
  c.ok(tries < 3, tag + ' the d-pad pair was tapped quickly (under 350 ms a tap) in 3 tries', J([d1.held, d2.held]));
  c.ok(d1.cursor !== d0, tag + ' tap the d-pad: the cursor moves', J([d0, d1.cursor]));
  c.eq(d2.cursor, d0, tag + ' tap the opposite arm: the cursor comes back');
  const turn = await page.eval(`(() => { const m = ${H}.model(); return { phase: m.sim.phase, turn: m.sim.turn, acted: m.sim.units.filter((u) => u.side === 0 && u.acted).length }; })()`);
  c.eq(turn, { phase: 0, turn: 1, acted: 0 }, tag + ' after every tap: still turn 1, player phase, nobody acted');
}

/* ---- the controls pass (2026-12-16): the page-side halves of the input findings (the model halves: tools/pokemonTactics_input_test.mjs) ---- */
const touch = (page, type, pts) => page.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
const centreOf = (page, id) => page.eval(`(() => { const b = document.getElementById(${J(id)}).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
const state = (page) => page.eval(`(() => { const m = ${H}.model(); return { mode: m.mode, cursor: m.cursor, cam: m.cam, press: m.press || null, phase: m.sim.phase, turn: m.sim.turn, tick: m.tick, camFree: !!m.camFree }; })()`);
async function toFree(page) { for (let i = 0; i < 8; i++) { const s = await state(page); if (s.mode === 'free') return; await page.eval(`${H}.press('b')`); await sleep(30); } }
async function pageChecks(page) {
  await page.setViewport(390, 844, { mobile: true, dpr: 3 });
  await page.eval(`${H}.fullscreen.leave()`); await sleep(300); await toFree(page);
  const cv = await page.eval(`(() => { const r = document.getElementById('hub').getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height }; })()`);
  const toClient = (x, y) => ({ x: cv.left + (x / 240) * cv.w, y: cv.top + (y / 160) * cv.h });
  const W = await page.eval(`${H}.model().sim.terrain.w`);
  /* F44: a real touch near the edges while the camera glides, held 60 / 120 / 200 ms: the camera holds still, the cell is the one under the finger at touch-down */
  for (const [ms, edge] of [[60, 'top'], [120, 'bottom'], [200, 'left'], [120, 'right']]) {
    await toFree(page);
    for (let i = 0; i < 8; i++) await page.eval(`${H}.press(${J(i % 2 ? 'up' : 'up')})`);   // the cursor far off: the camera starts to glide (the page's own clock runs)
    await sleep(40);
    const p = { top: [120, 4], bottom: [120, 156], left: [4, 80], right: [236, 80] }[edge], q = toClient(p[0], p[1]);
    await touch(page, 'touchStart', [{ x: q.x, y: q.y }]);
    const down = await state(page);
    await sleep(ms);
    const held = await state(page);
    await touch(page, 'touchEnd', []);
    await sleep(60);
    const up = await state(page);
    const cam = down.press ? down.press.cam : down.cam;
    const want = Math.floor((p[1] + cam.y) / 16) * W + Math.floor((p[0] + cam.x) / 16);
    c.ok(!!down.press && held.cam.x === cam.x && held.cam.y === cam.y, 'F44 page: a touch held ' + ms + ' ms at the ' + edge + ' edge: the camera holds still under it', J({ cam, held: held.cam }));
    c.ok(up.cursor === want || up.mode === 'select', 'F44 page: ... the cursor lands on the cell under the finger at touch-down (or the unit snapped to)', J({ want, got: up.cursor, mode: up.mode }));
    await toFree(page);
  }
  /* F47: a drag pans the view (the cursor does not chase it) */
  {
    await toFree(page);
    const s0 = await state(page), up = s0.cam.y > 0, a = toClient(120, up ? 40 : 100), b = toClient(120, up ? 100 : 40);   // (drag the picture DOWN to look up, unless the view is already at the top)
    await touch(page, 'touchStart', [{ x: a.x, y: a.y }]); await sleep(30);
    for (let i = 1; i <= 6; i++) { await touch(page, 'touchMove', [{ x: a.x, y: a.y + (b.y - a.y) * i / 6 }]); await sleep(16); }
    await touch(page, 'touchEnd', []); await sleep(200);
    const s1 = await state(page);
    c.ok(up ? s1.cam.y < s0.cam.y : s1.cam.y > s0.cam.y, 'F47 page: dragging the picture scrolls the view the other way', J([s0.cam, s1.cam]));
    c.eq(s1.mode, 'free', 'F47 page: a drag is not a tap (no unit chosen, no menu)');
  }
  /* F145: MENU held a whole second on turn 1: the turn does not end */
  {
    await toFree(page);
    const q = await centreOf(page, 'bStart');
    await touch(page, 'touchStart', [{ x: q.x, y: q.y }]); await sleep(1100); await touch(page, 'touchEnd', []); await sleep(100);
    const s = await state(page);
    c.ok(s.phase === 0 && s.turn === 1 && s.mode === 'mapmenu', 'F145 page: MENU held 1 s on turn 1: the map menu, the turn NOT ended (phase 0)', J(s));
    await page.eval(`${H}.press('b')`);
  }
  /* F148: the d-pad rolls: a thumb down on LEFT and slid onto UP (no lift) changes the held direction */
  {
    await toFree(page);
    const L = await centreOf(page, 'bLeft'), U = await centreOf(page, 'bUp');
    await touch(page, 'touchStart', [{ x: L.x, y: L.y }]); await sleep(30);
    const h1 = await page.eval(`${H}.dpad.held()`);
    await touch(page, 'touchMove', [{ x: (L.x + U.x) / 2, y: (L.y + U.y) / 2 - 2 }]); await sleep(10);
    await touch(page, 'touchMove', [{ x: U.x, y: U.y }]); await sleep(30);
    const h2 = await page.eval(`${H}.dpad.held()`), cls = await page.eval(`[document.getElementById('bUp').classList.contains('down'), document.getElementById('bLeft').classList.contains('down')]`);
    await touch(page, 'touchEnd', []); await sleep(30);
    const h3 = await page.eval(`${H}.dpad.held()`);
    c.eq([h1, h2, h3], [['left'], ['up'], []], 'F148 page: LEFT, slid onto UP without lifting: UP is held; lifted: nothing');
    c.eq(cls, [true, false], 'F148 page: ... the pressed look follows the thumb');
    await toFree(page);
  }
  /* F86: a refused choice plays the ROM's error sound (or, silent, still counts the refusal) */
  {
    await toFree(page);
    const m = await page.eval(`(() => { const m = ${H}.model(); const u = m.sim.units.find((x) => x.side === 0 && !x.acted); return u.cell; })()`);
    await page.eval(`(() => { const m = ${H}.model(); m.cursor = ${m}; })()`);
    await page.eval(`${H}.press('a')`); await page.eval(`${H}.press('a')`);
    const v = await page.eval(`${H}.view().menu`);
    const r0 = await page.eval(`${H}.refused | 0`);
    if (v && v.rows[0].disabled) {
      await page.eval(`${H}.pointer({ kind: 'click', x: ${v.x + 20}, y: ${v.y + 6} })`);
      const r1 = await page.eval(`${H}.refused | 0`), sfx = await page.eval(`(() => { const s = ${H}.sound && ${H}.sound.state ? ${H}.sound.state() : null; return s && s.menuSfx ? s.menuSfx.slice(-3) : null; })()`);
      c.eq(r1, r0 + 1, 'F86 page: a tap on the greyed FIGHT is refused');
      c.ok(sfx === null || sfx.includes('se_error'), 'F86 page: ... with the ROM error sound (se_error)', J(sfx));
    } else c.ok(true, 'F86 page: (FIGHT is open here; the refusal is covered at model level)');
    await toFree(page);
  }
  /* F150 + F169: the Controls panel names what each control does HERE, and the game is paused behind it */
  {
    await toFree(page);
    await page.eval(`${H}.openControls()`); await sleep(300);
    const txt = await page.eval(`document.getElementById('controlsDialog') ? document.getElementById('controlsDialog').innerText : ''`);
    c.ok(/Next ready unit/.test(txt) && /map menu/i.test(txt) && !/Previous tab|Toggle info|Filter/.test(txt), 'F150 page: the Controls rows say what they do in this game', txt.slice(0, 400));
    const t0 = (await state(page)).tick; await sleep(500); const t1 = (await state(page)).tick;
    c.eq(t1, t0, 'F169 page: the game is paused behind the Controls panel (no frame ran in 500 ms)');
    await page.eval(`document.querySelector('#controlsClose').click()`); await sleep(400);
    const t2 = (await state(page)).tick;
    c.ok(t2 > t1 && t2 - t1 < 60, 'F169 page: it runs again when the panel closes, from where it stopped (no catch-up burst)', J([t1, t2]));
  }
  /* F151: the fullscreen button gives the keyboard back to the game */
  {
    const q = await centreOf(page, 'fullBtn');
    if (q.x > 0) {
      await page.click(q.x, q.y); await sleep(400);
      c.eq(await page.eval(`document.activeElement && document.activeElement.id`), 'hub', 'F151 page: after the fullscreen button, the picture has the focus (Enter / Space play, not re-press the button)');
      await page.eval(`${H}.fullscreen.leave()`); await sleep(300);
    }
  }
  /* F44: a hovering mouse never scrolls the camera; a click where it hovers picks that cell */
  {
    await toFree(page);
    const before = await state(page), q = toClient(120, 3);
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: q.x, y: q.y });
    await sleep(600);
    const after = await state(page);
    c.ok(after.cam.x === before.cam.x && after.cam.y === before.cam.y, 'F44 page: a mouse hovering at the top edge for 600 ms does not scroll the camera', J([before.cam, after.cam]));
    await page.click(q.x, q.y); await sleep(80);
    const cl = await state(page);
    c.ok(cl.cursor === after.cursor || cl.mode === 'select', 'F44 page: hover, then click: the hovered cell', J([after.cursor, cl.cursor, cl.mode]));
    await toFree(page);
    // F47: the wheel scrolls the view (the cursor stays)
    const w0 = await state(page), wq = toClient(120, 80), dir = w0.cam.y > 0 ? -1 : 1;
    for (let i = 0; i < 3; i++) { await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: wq.x, y: wq.y, deltaX: 0, deltaY: dir * 120 }); await sleep(40); }
    await sleep(150);
    const w1 = await state(page);
    c.ok(dir < 0 ? w1.cam.y < w0.cam.y : w1.cam.y > w0.cam.y, 'F47 page: the mouse wheel scrolls the view', J([w0.cam, w1.cam]));
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });   // (the mouse off the picture again, so the touch checks below start clean)
  }
  /* F48: the hint names the right things */
  {
    const hint = await page.eval(`(() => { const k = document.getElementById('keys'); return { text: k ? k.textContent : '', src: k ? k.dataset.hintSource : '' }; })()`);
    c.ok(!/an empty cell: END TURN/.test(hint.text), 'F48 page: no hint says an empty cell ends the turn', J(hint));
    c.ok(/stats/i.test(hint.text) && /map menu/i.test(hint.text), 'F48 page: the hint names the stats and the map menu (' + hint.src + ')', J(hint));
  }
}

const report = [];
async function run(page) {
  await page.setViewport(390, 844, { mobile: true, dpr: 3 });
  await page.navigate(BASE + '/pokemonTactics/?seed=7');
  const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 90000 });
  c.eq(st, 'ready', 'the page boots to ready', await page.eval(`${H}.error`));
  await sleep(500);
  // QUICK BATTLE from the title (the title's own rows; the pad is what is under test, not the title)
  const rows = (await page.eval(`${H}.cview()`)).title.menu.rows.map((r) => r.id);
  for (let i = 0; i < rows.indexOf('quick'); i++) await page.eval(`${H}.press('down')`);
  await page.eval(`${H}.press('a')`);
  await page.waitFor(`${H}.model() && ${H}.model().scene === 'map' && ${H}.model().sim`, { timeoutMs: 20000 });
  for (let i = 0; i < 200; i++) { const v = await page.eval(`(() => { const m = ${H}.model(); return m.mode === 'free' && !${H}.busy(); })()`); if (v) break; await page.eval(`${H}.press('a'); ${H}.tick(8)`); await sleep(30); }
  for (const full of [false, true]) {
    for (const [w, h] of SIZES) {
      const tag = w + 'x' + h + (full ? ' full' : '');
      await page.setViewport(w, h, { mobile: true, dpr: 3 });
      await page.eval(`${H}.fullscreen.${full ? 'enter' : 'leave'}()`);
      await sleep(350);
      const g = await page.eval(MEASURE);
      c.eq([g.layout, g.full], [w > h && h < 560 ? 'landscape' : 'portrait', full ? '1' : '0'], tag + ': layout / fullscreen as asked');
      const m = judge(tag, g);
      await taps(page, tag);
      await page.screenshot(path.join(shots, w + 'x' + h + (full ? '_full' : '_normal') + '.png'));
      report.push({ tag, ...m });
    }
  }
  await pageChecks(page);
  const errs = page.errors.concat(page.console.filter((x) => x.type === 'error').map((x) => x.text));
  c.eq(errs, [], 'no page errors');
}

reapLeaks();
const server = await startServer();
try {
  await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, run);
} catch (e) {
  c.ok(false, 'the run completed', e && e.stack ? e.stack : e);
} finally {
  stopServer(server);
}
for (const r of report) {
  console.log('\n' + r.tag + '  canvas ' + r.canvas + '  min G1 gap ' + r.minG1 + '  min MENU-A/B gap ' + r.minMenu + (Object.keys(r.zone).length ? '  Li zone ' + J(r.zone) : ''));
  console.log('  ' + r.rows.join('  '));
}
console.log('screenshots: ' + shots);
c.finish();
