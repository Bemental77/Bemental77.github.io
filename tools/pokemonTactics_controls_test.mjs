// tools/pokemonTactics_controls_test.mjs -- the /pokemonTactics/ touch pad measured against the documented rules it was built from
// (pokemonTactics/README.md "Touch controls: research and decisions"; the rule ids S1 / S2 / G1 / G2 / P1-P4 are the comment block in index.html).
//
//   TACTICS_PORT=9300 TACTICS_CDP=10500 node tools/pokemonTactics_controls_test.mjs
//
// ONE headless phone browser (muted, throwaway profile, touch emulation, dpr 3). The page boots, QUICK BATTLE starts, and then at every size
// (portrait 360x780, 390x844, 412x917, 430x932; landscape 844x390, 932x430), each in the normal layout and in fullscreen (body[data-full="1"]):
//   P3  every pad button's rect is fully inside the viewport and does not overlap the picture
//   S1  d-pad arms, A, B >= 52 x 52 CSS px            S2  L, R, INFO, MENU >= 48 x 48 CSS px
//   G1  >= 12 px between any two targets of different functions (the picture, the header buttons and the floating exit button count as targets)
//   G2  >= 32 px between MENU and every other target
//   P1  L and R: same size, same top, the same inset from their own edge, above the d-pad / A / B
//   P2  portrait: INFO centred between L and R, MENU centred above it; landscape: MENU in the d-pad's column, INFO in A / B's
//   P4  landscape: the d-pad, A and B centres lie 13.8-41.3 mm from their lower corner (Li et al. 2021's comfortable + secondary zones), at 0.1875 mm/px (INFERRED)
//   taps (real touch events on the button centres): R and L put the cursor on a ready unit and cycle; INFO opens the unit's status, B closes it;
//   MENU opens the map menu (END TURN), B closes it; A on a unit selects it, B goes back; the d-pad moves the cursor.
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
const SIZES = [[360, 780], [390, 844], [412, 917], [430, 932], [844, 390], [932, 430]];
const S1 = 52, S2 = 48, G1 = 12, G2 = 32, LI_MIN = 13.8 / MM, LI_MAX = 41.3 / MM;
const GROUP = { bUp: 'dpad', bDown: 'dpad', bLeft: 'dpad', bRight: 'dpad', bA: 'a', bB: 'b', bL: 'l', bR: 'r', bX: 'info', bStart: 'menu' };

const MEASURE = `(() => {
  const vis = (e) => { if (!e) return false; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; };
  const out = { vw: document.documentElement.clientWidth, vh: innerHeight, layout: document.body.dataset.layout, full: document.body.dataset.full, pad: document.body.dataset.pad, btn: {}, other: {} };
  for (const e of document.querySelectorAll('.pbtn')) if (vis(e)) out.btn[e.id] = box(e);
  const cv = document.getElementById('hub'); if (vis(cv)) out.other.canvas = box(cv);
  for (const e of document.querySelectorAll('#top a, #top button, #fullExit')) if (vis(e) && e.offsetParent !== null || (e.id === 'fullExit' && vis(e))) out.other[e.id || e.className] = box(e);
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
    const min = GROUP[id] === 'dpad' || GROUP[id] === 'a' || GROUP[id] === 'b' ? S1 : S2;
    c.ok(r.w >= min - 0.01 && r.h >= min - 0.01, tag + ' ' + (min === S1 ? 'S1' : 'S2') + ': ' + id + ' >= ' + min + ' px', f1(r.w) + 'x' + f1(r.h));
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
    if (a.id === 'bStart' || b.id === 'bStart') {
      if (d < minMenu) { minMenu = d; minMenuPair = a.id + '/' + b.id; }
      c.ok(d >= G2 - 0.01, tag + ' G2: MENU / ' + (a.id === 'bStart' ? b.id : a.id) + ' >= ' + G2 + ' px apart', f1(d));
    }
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
    c.ok(Math.abs(cx(X) - g.vw / 2) <= 1 && Math.abs(cx(M) - g.vw / 2) <= 1, tag + ' P2: INFO and MENU are centred', f1(cx(X)) + ' / ' + f1(cx(M)) + ' vs ' + g.vw / 2);
    c.ok(Math.abs(cy(X) - cy(L)) <= 1 && X.left > L.right && X.right < R.left, tag + ' P2: INFO sits between L and R at their height');
    c.ok(M.bottom < X.top, tag + ' P2: MENU is above INFO (the top of the controls)');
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
      c.ok(d >= LI_MIN && d <= LI_MAX, tag + ' P4: the ' + n + ' centre is 13.8-41.3 mm from its lower corner', zone[n]);
    }
  }
  return { rows, minG1: f1(minG1) + ' (' + minG1pair + ')', minMenu: f1(minMenu) + ' (' + minMenuPair + ')', canvas: cv ? f1(cv.w) + 'x' + f1(cv.h) + '@' + f1(cv.left) + ',' + f1(cv.top) : null, zone };
}

async function waitIdle(page) {
  for (let i = 0; i < 60; i++) { if (!(await page.eval(`!!(${H}.busy && ${H}.busy())`))) return true; await page.eval(`${H}.tick(4)`); await sleep(20); }
  return false;
}
async function tapBtn(page, id) {
  const r = await page.eval(`(() => { const b = document.getElementById(${J(id)}).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  await page.tap(r.x, r.y); await sleep(90); await waitIdle(page);
  return page.eval(`(() => { const m = ${H}.model(); return { mode: m.mode, cursor: m.cursor, ready: m.sim.units.filter((u) => u.side === 0 && u.alive && !u.acted).map((u) => u.cell) }; })()`);
}

async function taps(page, tag) {
  const s0 = await page.eval(`(() => { const m = ${H}.model(); return { mode: m.mode, cursor: m.cursor }; })()`);
  c.eq(s0.mode, 'free', tag + ' taps: the map is in free mode');
  const r1 = await tapBtn(page, 'bR');
  c.ok(r1.mode === 'free' && r1.ready.includes(r1.cursor), tag + ' tap R: the cursor is on a ready unit', J(r1));
  const r2 = await tapBtn(page, 'bR');
  c.ok(r2.ready.includes(r2.cursor) && r2.cursor !== r1.cursor, tag + ' tap R again: the next ready unit', J([r1.cursor, r2.cursor]));
  const l1 = await tapBtn(page, 'bL');
  c.eq(l1.cursor, r1.cursor, tag + ' tap L: back to the previous ready unit');
  const i1 = await tapBtn(page, 'bX');
  c.eq(i1.mode, 'status', tag + ' tap INFO: the unit status opens');
  const i2 = await tapBtn(page, 'bB');
  c.eq(i2.mode, 'free', tag + ' tap B: the status closes');
  const m1 = await tapBtn(page, 'bStart');
  c.eq(m1.mode, 'mapmenu', tag + ' tap MENU: the map menu (END TURN) opens');
  const m2 = await tapBtn(page, 'bB');
  c.eq(m2.mode, 'free', tag + ' tap B: the map menu closes, the turn is NOT ended');
  const a1 = await tapBtn(page, 'bA');
  c.eq(a1.mode, 'select', tag + ' tap A on a unit: it is selected (its reach shows)');
  const a2 = await tapBtn(page, 'bB');
  c.eq(a2.mode, 'free', tag + ' tap B: the selection is cancelled');
  const d0 = a2.cursor;
  let d1 = await tapBtn(page, 'bRight'), back = 'bLeft';
  if (d1.cursor === d0) { d1 = await tapBtn(page, 'bLeft'); back = 'bRight'; }
  c.ok(d1.cursor !== d0, tag + ' tap the d-pad: the cursor moves', J([d0, d1.cursor]));
  const d2 = await tapBtn(page, back);
  c.eq(d2.cursor, d0, tag + ' tap the opposite arm: the cursor comes back');
  const turn = await page.eval(`(() => { const m = ${H}.model(); return { phase: m.sim.phase, turn: m.sim.turn, acted: m.sim.units.filter((u) => u.side === 0 && u.acted).length }; })()`);
  c.eq(turn, { phase: 0, turn: 1, acted: 0 }, tag + ' after every tap: still turn 1, player phase, nobody acted');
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
      c.eq([g.layout, g.full], [w > h ? 'landscape' : 'portrait', full ? '1' : '0'], tag + ': layout / fullscreen as asked');
      const m = judge(tag, g);
      await taps(page, tag);
      await page.screenshot(path.join(shots, w + 'x' + h + (full ? '_full' : '_normal') + '.png'));
      report.push({ tag, ...m });
    }
  }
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
  console.log('\n' + r.tag + '  canvas ' + r.canvas + '  min G1 gap ' + r.minG1 + '  min MENU gap ' + r.minMenu + (Object.keys(r.zone).length ? '  Li zone ' + J(r.zone) : ''));
  console.log('  ' + r.rows.join('  '));
}
console.log('screenshots: ' + shots);
c.finish();
