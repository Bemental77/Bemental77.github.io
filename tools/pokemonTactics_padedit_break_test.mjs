// tools/pokemonTactics_padedit_break_test.mjs -- AN INDEPENDENT ATTEMPT TO BREAK the touch-controls layout editor (pokemonTactics/js/padlayout.js).
// Written by the verifier, not the builder: every check is a case that tries to break a rule the builder's report claims.
//
//   TACTICS_PORT=8941 TACTICS_CDP=10141 node tools/pokemonTactics_padedit_break_test.mjs
//
// Phones (headless Chrome, muted, touch emulation): 360x640, 390x844, 412x915, 430x932, a 768x1024 tablet; each upright AND sideways. In each:
//   drag A past every screen edge / into a notch (safe-area insets emulated) / onto another control / onto the picture; shrink everything to the
//   smallest and grow it to the largest; no control can be hidden (R1); rapid taps while editing (none reaches the
//   game); DONE, then: every control inside the safe area, none overlapping, none under 44 px, every hit area = the drawn box (elementFromPoint AND a
//   real tap at the centre and 2 px inside each edge), the d-pad slide (left -> up without lifting), multi-touch (d-pad held + A).
// Then: rotation mid-edit and mid-drag; reload / rotate restore; corrupt / old / future localStorage records; a layout made on a big screen loaded on
//   a small one and the browser bar shrinking the viewport (no overlap may survive: R3); fullscreen in and out; the header buttons and the Controls
//   panel still reachable; the picture's size against screenfit.js's SNAP rule; a tablet held sideways keeps its own layout; a d-pad held while the
//   editor opens is not stuck afterwards.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, startServer, stopServer, reapLeaks, tmod, outDir, BASE, CDP0, J, sleep } from './pokemonTactics_lib.mjs';
import { withBrowser } from './headless_cdp.mjs';

const c = makeCounter('pokemonTactics padedit BREAK');
const H = 'window.__tacticsHub', P = H + '.padLayout';
const shots = outDir('padedit-break');
const PL = await tmod('padlayout.js');
const { fitScale } = await import('../pokemonarena/js/screenfit.js');
const BTN = { dpad: ['bUp', 'bDown', 'bLeft', 'bRight'], a: ['bA'], b: ['bB'], l: ['bL'], r: ['bR'], menu: ['bStart'], info: ['bX'] };

/* ------------------------------------------------------------------------------------------------ Node: the pure rules */
{
  // R3 on load: a layout stored with every control at the largest size, piled on one spot, on a small safe area. What a STORED layout is drawn as
  // (fitLayout: the page's apply() draws its rects) must not have two controls that overlap. [fix of padedit 6ea76f7f: this check called
  // resolveLayout, which is the editor's raw resolver -- it reports such controls as stuck so the editor can refuse the change; the loader is
  // fitLayout, which draws the layout smaller, or the standard layout, until nothing is stuck.]
  const defs = { items: { dpad: { cx: 104, cy: 500, w: 176, h: 176, arm: 56, font: 20, radius: 12 }, a: { cx: 300, cy: 480, w: 64, h: 64, font: 22, radius: 32 }, b: { cx: 230, cy: 510, w: 64, h: 64, font: 22, radius: 32 }, l: { cx: 54, cy: 380, w: 76, h: 52, font: 15, radius: 12 }, r: { cx: 306, cy: 380, w: 76, h: 52, font: 15, radius: 12 }, menu: { cx: 140, cy: 380, w: 60, h: 48, font: 15, radius: 12 }, info: { cx: 220, cy: 380, w: 60, h: 48, font: 15, radius: 12 } }, pic: null };
  const area = { left: 4, top: 60, w: 352, h: 576 };
  const big = { g: 1.6, o: 1, items: Object.fromEntries(PL.ITEMS.map((id) => [id, { x: 0.5, y: 0.5, s: 2, hide: false }])), pic: null };
  c.ok(PL.resolveLayout(big, defs, area).stuck.length > 0, 'Node: the raw resolver reports the pile as stuck (so the editor refuses such a change)');
  const F = PL.fitLayout(big, defs, area), R = F.rects || PL.resolveLayout(null, defs, area);
  const shown = PL.ITEMS.slice(), over = [];
  for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) if (PL.near(R.items[shown[i]], R.items[shown[j]], 0)) over.push(shown[i] + '/' + shown[j]);
  c.eq(over, [], 'Node R3: a stored layout too big for the screen (all sizes 160 %, every control 200 %, 360x640) is never DRAWN with two controls overlapping (fit = ' + F.fit + ', stuck = ' + J(R.stuck) + ')');
  c.ok(PL.ITEMS.every((id) => R.items[id].w >= 44 - 1e-9 && R.items[id].h >= 44 - 1e-9), 'Node R4: ... and every control it draws is still >= 44 px', J(PL.ITEMS.map((id) => [id, R.items[id].w, R.items[id].h])));
}

/* ------------------------------------------------------------------------------------------------ helpers */
const touch = (page, type, pts) => page.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
const rectOf = (page, sel) => page.eval(`(() => { const e = document.querySelector(${J(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height, x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
const st = (page) => page.eval(`${P}.state()`);
const model = (page) => page.eval(`(() => { const m = ${H}.model(); return { mode: m.mode, cursor: m.cursor, tick: m.tick, scene: m.scene }; })()`);
async function drag(page, from, to, steps = 12, holdMs = 30) {
  await touch(page, 'touchStart', [{ x: from.x, y: from.y, id: 1 }]); await sleep(holdMs);
  for (let i = 1; i <= steps; i++) { await touch(page, 'touchMove', [{ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps, id: 1 }]); await sleep(10); }
  await touch(page, 'touchEnd', []); await sleep(80);
}
async function tap(page, p, ms = 40) { await touch(page, 'touchStart', [{ x: p.x, y: p.y, id: 1 }]); await sleep(ms); await touch(page, 'touchEnd', []); await sleep(100); }
const ghost = (page, id) => rectOf(page, `#padEdit .pe-item[data-item="${id}"]`);
async function slider(page, which, v) { await page.eval(`(() => { const s = document.querySelector('#padEdit [data-pe="${which}"]'); s.value = ${J(String(v))}; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(50); }
// a panel button: tapped where it is drawn; one the panel has scrolled out of view is first scrolled into view (as a player would scroll the panel)
const barBtn = async (page, k) => { await page.eval(`(() => { const e = document.querySelector('#padEdit [data-pe="${k}"]'), r = e.getBoundingClientRect(); if (r.bottom > innerHeight || r.top < 0) e.scrollIntoView({ block: 'nearest' }); })()`); await sleep(30); const r = await rectOf(page, `#padEdit [data-pe="${k}"]`); if (r && r.w > 0) await tap(page, r); else await page.eval(`document.querySelector('#padEdit [data-pe="${k}"]').click()`); await sleep(60); };
// is a panel button wholly on screen and the top element at its centre (reachable by a plain tap, no scrolling)?
const barReach = (page, k) => page.eval(`(() => { const e = document.querySelector('#padEdit [data-pe="${k}"]'), r = e.getBoundingClientRect(); const on = r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= document.documentElement.clientWidth; const t = on ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null; return { on, top: !!t && (t === e || e.contains(t)), rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], vh: innerHeight }; })()`);
const acts = (page) => page.eval(`window.__acts.splice(0)`);
async function boot(page, url = '/pokemonTactics/?seed=7') {
  await page.navigate(BASE + url);
  const s = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 90000 });
  await sleep(400);
  // [fix of the verify run: a direction's own hold-repeat (input.js: 400 ms, then every 90 ms) is not recorded -- on a loaded machine a 30 ms tap's
  // touchEnd can arrive after 400 ms, and the repeats of the RIGHT direction then failed the hit-area check, which is about which button is hit]
  await page.eval(`window.__acts = []; ${H}.input.on('action', (e) => { if (!e.repeat) window.__acts.push((e.pressed ? '+' : '-') + e.action); })`);
  return s;
}
async function toFree(page) { for (let i = 0; i < 8; i++) { const s = await model(page); if (s.mode === 'free') return; await page.eval(`${H}.press('b')`); await sleep(30); } }
async function quickBattle(page) {
  const rows = (await page.eval(`${H}.cview()`)).title.menu.rows.map((r) => r.id);
  for (let i = 0; i < rows.indexOf('quick'); i++) await page.eval(`${H}.press('down')`);
  await page.eval(`${H}.press('a')`);
  await page.waitFor(`${H}.model() && ${H}.model().scene === 'map' && ${H}.model().sim`, { timeoutMs: 20000 });
  for (let i = 0; i < 200; i++) { const v = await page.eval(`(() => { const m = ${H}.model(); return m.mode === 'free' && !${H}.busy(); })()`); if (v) break; await page.eval(`${H}.press('a'); ${H}.tick(8)`); await sleep(30); }
}
const setView = async (page, w, h, dpr, insets = null) => {
  await page.send('Emulation.setSafeAreaInsetsOverride', { insets: insets || { top: 0, left: 0, right: 0, bottom: 0 } });
  await page.setViewport(w, h, { mobile: true, dpr }); await sleep(500);
};
// THE JUDGE, measured independently of padlayout.js: the safe area from env() + the header, every shown button's box, the hit test at 5 points
const MEASURE = `(() => {
  const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.appendChild(d);
  const cs0 = getComputedStyle(d), ins = { t: parseFloat(cs0.paddingTop) || 0, r: parseFloat(cs0.paddingRight) || 0, b: parseFloat(cs0.paddingBottom) || 0, l: parseFloat(cs0.paddingLeft) || 0 }; d.remove();
  const vw = document.documentElement.clientWidth, vh = innerHeight, top = document.getElementById('top');
  const tr = top.getBoundingClientRect(), headShown = getComputedStyle(top).display !== 'none' && tr.height > 0 && getComputedStyle(top).position !== 'fixed';
  const area = { left: ins.l + 4, top: Math.max(ins.t + 4, headShown ? tr.bottom + 4 : 0), right: vw - ins.r - 4, bottom: vh - ins.b - 4 };
  const out = { vw, vh, ins, area, head: headShown ? tr.bottom : 0, layout: document.body.dataset.layout, custom: document.body.dataset.padlayout === 'custom', btn: {}, hit: {}, keep: [] };
  for (const e of document.querySelectorAll('.pbtn')) {
    const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = e.getBoundingClientRect(); if (!r.width) continue;
    out.btn[e.id] = { left: r.left, top: r.top, w: r.width, h: r.height, op: Number(cs.opacity) };
    const pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 2, r.top + r.height / 2], [r.right - 2, r.top + r.height / 2], [r.left + r.width / 2, r.top + 2], [r.left + r.width / 2, r.bottom - 2]];
    out.hit[e.id] = pts.map(([x, y]) => { const t = document.elementFromPoint(x, y); return t ? (t.closest('.pbtn') ? t.closest('.pbtn').id : (t.id || t.tagName)) : null; });
  }
  for (const s of ['#fullExit', '.audiobar.ab-float', '#debugFull']) { const e = document.querySelector(s); if (e && getComputedStyle(e).display !== 'none') { const r = e.getBoundingClientRect(); if (r.width) out.keep.push({ s, left: r.left, top: r.top, w: r.width, h: r.height }); } }
  const cv = document.getElementById('hub').getBoundingClientRect(); out.pic = { left: cv.left, top: cv.top, w: cv.width, h: cv.height };
  return out;
})()`;
const near = (a, b, gap = 0) => a.left < b.left + b.w + gap && b.left < a.left + a.w + gap && a.top < b.top + b.h + gap && b.top < a.top + a.h + gap;
const groupBox = (g, k) => { const rs = BTN[k].map((id) => g.btn[id]).filter(Boolean); if (!rs.length) return null; const L = Math.min(...rs.map((r) => r.left)), T = Math.min(...rs.map((r) => r.top)); return { left: L, top: T, w: Math.max(...rs.map((r) => r.left + r.w)) - L, h: Math.max(...rs.map((r) => r.top + r.h)) - T }; };
function judge(tag, g) {
  const ids = Object.keys(g.btn), A = g.area;
  const outside = ids.filter((id) => { const r = g.btn[id]; return r.left < A.left - 0.6 || r.top < A.top - 0.6 || r.left + r.w > A.right + 0.6 || r.top + r.h > A.bottom + 0.6; });
  c.eq(outside, [], tag + ': R2 every shown control lies inside the safe area (insets ' + J(g.ins) + ', area ' + J(A) + ')' + (outside.length ? ' ' + J(outside.map((id) => [id, g.btn[id]])) : ''));
  const groups = Object.keys(BTN).filter((k) => groupBox(g, k)), over = [];
  for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) if (near(groupBox(g, groups[i]), groupBox(g, groups[j]), 3.5)) over.push(groups[i] + '/' + groups[j]);
  for (const k of groups) for (const kp of g.keep) if (near(groupBox(g, k), kp, 3.5)) over.push(k + '/' + kp.s);
  c.eq(over, [], tag + ': R3 no two shown controls (nor a control and the fullscreen exit / speaker) within 4 px' + (over.length ? ' ' + J(Object.fromEntries(groups.map((k) => [k, groupBox(g, k)]))) : ''));
  const small = ids.filter((id) => g.btn[id].w < 43.5 || g.btn[id].h < 43.5);
  c.eq(small, [], tag + ': R4 no control (no d-pad arm) under 44 x 44 px' + (small.length ? ' ' + J(small.map((id) => [id, g.btn[id].w, g.btn[id].h])) : ''));
  const badHit = ids.filter((id) => g.hit[id].some((h) => h !== id));
  c.eq(badHit, [], tag + ': the hit area is the drawn box (centre and 2 px inside each edge hit that button)' + (badHit.length ? ' ' + J(badHit.map((id) => [id, g.hit[id]])) : ''));
  const lowOp = ids.filter((id) => g.btn[id].op < 0.2 - 1e-6);
  c.eq(lowOp, [], tag + ': R5 opacity >= 20 %');
}
async function clearStore(page) { if (!/^http/.test(await page.eval(`location.href`))) await page.navigate(BASE + '/pokemonTactics/?seed=7'); await page.eval(`localStorage.removeItem('tactics.padlayout')`); }
const errorsOf = (page) => page.errors.concat(page.console.filter((x) => x.type === 'error').map((x) => x.text));

/* ------------------------------------------------------------------------------------------------ one phone, one orientation: the abuse */
async function abuse(page, w, h, dpr, insets) {
  const tag = w + 'x' + h + (insets ? '+notch' : '');
  await setView(page, w, h, dpr, insets);
  await clearStore(page);
  await boot(page); await quickBattle(page); await toFree(page);
  const std = await page.eval(MEASURE);
  c.ok(!std.custom, tag + ': nothing stored: the standard layout');
  c.ok(await page.eval(`${P}.open()`), tag + ': the editor opens');
  await sleep(200);
  for (const k of ['done', 'cancel']) { const r = await barReach(page, k); c.ok(r.on && r.top, tag + ' editor open: ' + k.toUpperCase() + ' is on screen and tappable without scrolling the panel', J(r)); }
  // RAPID TAPS while editing: on every control, on the picture, on empty spots; two-finger mashing; nothing reaches the game
  await acts(page);
  const m0 = await model(page);
  const pts = Object.values(std.btn).map((r) => ({ x: r.left + r.w / 2, y: r.top + r.h / 2 })).concat([{ x: std.pic.left + std.pic.w / 2, y: std.pic.top + std.pic.h / 2 }, { x: w / 2, y: h - 10 }, { x: 10, y: h / 2 }]);
  for (let k = 0; k < 2; k++) for (const p of pts) { await touch(page, 'touchStart', [{ x: p.x, y: p.y, id: 1 }]); await touch(page, 'touchEnd', []); }
  for (let i = 0; i + 1 < pts.length; i += 2) { await touch(page, 'touchStart', [{ x: pts[i].x, y: pts[i].y, id: 1 }, { x: pts[i + 1].x, y: pts[i + 1].y, id: 2 }]); await touch(page, 'touchEnd', []); }
  await sleep(400);
  const m1 = await model(page), a1 = await acts(page);
  c.eq(a1, [], tag + ' editing: ' + (pts.length * 2) + ' rapid taps + two-finger mashes send no action');
  c.eq([m1.mode, m1.cursor, m1.tick], [m0.mode, m0.cursor, m0.tick], tag + ' editing: the game did not move');
  c.ok((await st(page)).editing, tag + ' editing: the mashing did not close the editor');
  // DRAG A PAST EVERY EDGE (the finger runs to the very edge pixel of the screen, and into a notch)
  for (const [nm, to] of [['top-left corner', { x: 1, y: 1 }], ['bottom-right corner', { x: w - 1, y: h - 1 }], ['left edge', { x: 0, y: h / 2 }], ['bottom edge', { x: w / 2, y: h - 0.5 }]]) {
    const ga = await ghost(page, 'a'); await drag(page, ga, to);
    const s = await st(page), A = s.rects.items.a, ar = s.area;
    c.ok(PL.inside(A, ar), tag + ': A dragged to the ' + nm + ' stays inside the safe area', J({ A, ar }));
  }
  // DROP THE D-PAD ONTO A, L ONTO R, B ONTO MENU
  for (const [x, y] of [['dpad', 'a'], ['l', 'r'], ['b', 'menu'], ['info', 'dpad']]) {
    const gx = await ghost(page, x), gy = await ghost(page, y); await drag(page, gx, gy);
    const s = await st(page), shown = PL.ITEMS.filter((id) => !s.rects.items[id].hide), over = [];
    for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) if (PL.near(s.rects.items[shown[i]], s.rects.items[shown[j]], 3.9)) over.push(shown[i] + '/' + shown[j]);
    c.eq(over, [], tag + ': ' + x + ' dropped onto ' + y + ': no overlap after the drop');
  }
  // ONTO THE PICTURE (allowed): B on the picture's centre
  { const pic = await rectOf(page, '#hub'), gb = await ghost(page, 'b'); await drag(page, gb, { x: pic.x, y: pic.y }); }
  // SHRINK EVERYTHING
  await slider(page, 'all', 60);
  for (const id of PL.ITEMS) { await page.eval(`${P}.select(${J(id)})`); await slider(page, 'size', 50); }
  { const g = await page.eval(MEASURE); const small = Object.entries(g.btn).filter(([, r]) => r.w < 43.5 || r.h < 43.5).map(([id, r]) => [id, r.w, r.h]); c.eq(small, [], tag + ' editing: all sizes 60 % + every control 50 %: nothing under 44 px'); }
  await page.screenshot(path.join(shots, tag + '_tiny.png'));
  // GROW EVERYTHING
  await slider(page, 'all', 160);
  for (const id of PL.ITEMS) { await page.eval(`${P}.select(${J(id)})`); await slider(page, 'size', 200); }
  { const s = await st(page), shown = PL.ITEMS.filter((id) => !s.rects.items[id].hide), over = [], out = shown.filter((id) => !PL.inside(s.rects.items[id], s.area));
    for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) if (PL.near(s.rects.items[shown[i]], s.rects.items[shown[j]], 3.9)) over.push(shown[i] + '/' + shown[j]);
    c.eq([over, out], [[], []], tag + ' editing: all sizes 160 % + every control 200 %: no overlap, nothing outside'); }
  await page.screenshot(path.join(shots, tag + '_huge.png'));
  // HIDE: none can be (R1 -- [fix of padedit 6ea76f7f: L / R are the only touch route to the box's later pages and INFO to Release, so Hide was
  // taken out]): no Hide button, no chip; every control still has its box
  c.eq(await page.eval(`[document.querySelectorAll('#padEdit [data-pe="hide"], #padEdit [data-show]').length, document.querySelectorAll('#padEdit .pe-item:not(.pe-pic):not([hidden])').length]`), [0, 7], tag + ' editing: no Hide on the panel; all seven controls have their box');
  // the panel at its tallest (a control chosen: its Size row; a message showing): Done / Cancel still on screen, no scrolling
  await page.eval(`${P}.select('a')`); await page.eval(`(() => { const m = document.querySelector('#padEdit .pe-msg'); if (!m.textContent) m.textContent = 'No room for that size.'; })()`); await sleep(50);
  for (const k of ['done', 'cancel']) { const r = await barReach(page, k); c.ok(r.on && r.top, tag + ' editing, after the abuse (a control chosen, a message showing): ' + k.toUpperCase() + ' is on screen and tappable without scrolling the panel', J(r)); }
  await page.screenshot(path.join(shots, tag + '_editor_abused.png'));
  await barBtn(page, 'done'); await sleep(300);
  const s3 = await st(page);
  c.eq([s3.editing, s3.custom, await page.eval(`${H}.input.enabled`)], [false, true, true], tag + ' DONE: closed, custom layout drawn, input back');
  const g = await page.eval(MEASURE);
  judge(tag + ' after DONE', g);
  await page.screenshot(path.join(shots, tag + '_after_done.png'));
  // REAL TAPS at the centre and 2 px inside each edge of A and B, and of each d-pad arm
  await toFree(page); await acts(page);
  const edgePts = (r) => [[r.left + r.w / 2, r.top + r.h / 2], [r.left + 2, r.top + r.h / 2], [r.left + r.w - 2, r.top + r.h / 2], [r.left + r.w / 2, r.top + 2], [r.left + r.w / 2, r.top + r.h - 2]];
  for (const [id, act] of [['bA', 'a'], ['bB', 'b'], ['bUp', 'up'], ['bDown', 'down'], ['bLeft', 'left'], ['bRight', 'right']]) {
    const r = g.btn[id]; if (!r) { c.ok(false, tag + ': ' + id + ' is shown'); continue; }
    const got = [];
    for (const [x, y] of edgePts(r)) { await acts(page); await tap(page, { x, y }, 30); const a = await acts(page); got.push(a.filter((s) => s[0] === '+').join('|') || '-'); if (act === 'a') { await page.eval(`${H}.press('b')`); } }
    c.ok(got.every((x) => x === '+' + act), tag + ' after DONE: a real tap at ' + id + '\'s centre and 2 px inside each edge presses ' + act, J(got));
    await toFree(page);
  }
  // THE D-PAD SLIDE: down on LEFT, slide (no lift) to UP
  { const L = g.btn.bLeft, U = g.btn.bUp; await toFree(page);
    const p0 = { x: L.left + L.w / 2, y: L.top + L.h / 2 }, p1 = { x: U.left + U.w / 2, y: U.top + U.h / 2 };
    await touch(page, 'touchStart', [{ ...p0, id: 1 }]); await sleep(40);
    const h0 = await page.eval(`${H}.dpad.held()`);
    for (let i = 1; i <= 10; i++) { await touch(page, 'touchMove', [{ x: p0.x + (p1.x - p0.x) * i / 10, y: p0.y + (p1.y - p0.y) * i / 10, id: 1 }]); await sleep(15); }
    const h1 = await page.eval(`${H}.dpad.held()`);
    await touch(page, 'touchEnd', []); await sleep(60);
    c.eq([h0, h1, await page.eval(`${H}.dpad.held()`)], [['left'], ['up'], []], tag + ' after DONE: the d-pad rolls: LEFT, slid to UP without lifting, then released'); }
  // MULTI-TOUCH: the d-pad held + A tapped
  { await toFree(page); await acts(page); const dr = g.btn.bRight, ar = g.btn.bA;
    const dp = { x: dr.left + dr.w / 2, y: dr.top + dr.h / 2, id: 1 }, ap = { x: ar.left + ar.w / 2, y: ar.top + ar.h / 2, id: 2 };
    await touch(page, 'touchStart', [dp]); await sleep(40); await touch(page, 'touchStart', [dp, ap]); await sleep(40);
    const both = await page.eval(`[${H}.dpad.held(), ${H}.input.isDown('a')]`);
    await touch(page, 'touchEnd', [dp]); await sleep(30); await touch(page, 'touchEnd', []); await sleep(80);
    c.eq(both, [['right'], true], tag + ' after DONE: multi-touch: the d-pad held and A pressed at once'); await toFree(page); }
  // RELOAD restores
  await boot(page);
  const re = await page.eval(MEASURE);
  const sameBoxes = Object.keys(g.btn).every((id) => re.btn[id] && ['left', 'top', 'w', 'h'].every((k) => Math.abs(re.btn[id][k] - g.btn[id][k]) <= 1));
  c.ok(re.custom && sameBoxes && Object.keys(re.btn).length === Object.keys(g.btn).length, tag + ': a reload draws the same boxes (header bottom before ' + g.head + ', after ' + re.head + ')', J(Object.keys({ ...g.btn, ...re.btn }).filter((id) => !g.btn[id] || !re.btn[id] || ['left', 'top', 'w', 'h'].some((k) => Math.abs(re.btn[id][k] - g.btn[id][k]) > 1)).map((id) => [id, g.btn[id], re.btn[id]])));
  judge(tag + ' after a reload', re);
  return { g };
}

/* ------------------------------------------------------------------------------------------------ the other cases */
async function rotationMidEdit(page) {
  const tag = 'rotation mid-edit 390x844';
  await setView(page, 390, 844, 3); await clearStore(page); await boot(page); await quickBattle(page);
  await page.eval(`${P}.open()`); await sleep(200);
  const ga = await ghost(page, 'a'); const to = { x: ga.x - 120, y: ga.y - 60 }; await drag(page, ga, to);
  const pA = (await st(page)).draft.items.a;
  // rotate WITH A FINGER DOWN on L (a drag in progress)
  const gl = await ghost(page, 'l');
  await touch(page, 'touchStart', [{ x: gl.x, y: gl.y, id: 1 }]); await touch(page, 'touchMove', [{ x: gl.x + 30, y: gl.y + 10, id: 1 }]);
  await setView(page, 844, 390, 3);
  await touch(page, 'touchMove', [{ x: 400, y: 200, id: 1 }]); await touch(page, 'touchEnd', []); await sleep(150);
  const sL = await st(page);
  c.ok(sL.editing && sL.ori === 'landscape', tag + ': turned sideways mid-drag: still editing, now landscape', J([sL.editing, sL.ori]));
  { const shown = PL.ITEMS.filter((id) => !sL.rects.items[id].hide), over = [];
    for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) if (PL.near(sL.rects.items[shown[i]], sL.rects.items[shown[j]], 3.9)) over.push(shown[i] + '/' + shown[j]);
    c.eq([over, shown.filter((id) => !PL.inside(sL.rects.items[id], sL.area))], [[], []], tag + ': after a drag that ended across the rotation: no overlap, nothing outside'); }
  await page.screenshot(path.join(shots, 'rotate_mid_drag_landscape.png'));
  const gb = await ghost(page, 'b'); await drag(page, gb, { x: gb.x - 60, y: gb.y - 80 });
  const lB = (await st(page)).draft.items.b;
  await setView(page, 390, 844, 3);
  const sP = await st(page);
  c.ok(Math.abs(sP.draft.items.a.x - pA.x) < 0.02 && Math.abs(sP.draft.items.a.y - pA.y) < 0.02, tag + ': turned back upright: the portrait edit is still in the draft', J([sP.draft.items.a, pA]));
  await barBtn(page, 'done'); await sleep(300);
  const rec = JSON.parse(await page.eval(`localStorage.getItem('tactics.padlayout')`) || 'null');
  c.ok(rec && rec.portrait && rec.landscape && Math.abs(rec.landscape.items.b.x - lB.x) < 0.02, tag + ': DONE keeps BOTH orientations edited in one session', J(rec && { p: rec.portrait && rec.portrait.items.a, l: rec.landscape && rec.landscape.items.b }));
  judge(tag + ' portrait after DONE', await page.eval(MEASURE));
  await setView(page, 844, 390, 3);
  judge(tag + ' landscape after DONE (rotate restores)', await page.eval(MEASURE));
  await page.screenshot(path.join(shots, 'rotate_restore_landscape.png'));
}

async function storageCases(page) {
  await setView(page, 390, 844, 3); await clearStore(page);
  const bad = {
    garbage: '{oops', jsonNull: 'null', array: '[]', string: '"x"', number: '7',
    future: J({ v: 2, portrait: { g: 1, o: 1, items: { a: { x: 0.1, y: 0.1, s: 1 } } }, extra: { what: 1 } }),
    vString: J({ v: '1', portrait: { g: 1, o: 1, items: { a: { x: 0.1, y: 0.1, s: 1 } } } }),
    old: J({ portrait: { items: { a: { x: 0.1, y: 0.1 } } } }),
    onlyV: J({ v: 1 }),
    portraitArray: J({ v: 1, portrait: [], landscape: 5 }),
    strings: J({ v: 1, portrait: { g: '2', o: '0', items: { a: { x: '0.5', y: 0.5, s: '9' }, b: { x: 0.5, y: 0.5, s: 1, hide: 'yes' } }, pic: { x: 0.5, y: 0.5, k: '0' } } }),
    extremes: J({ v: 1, portrait: { g: 1e308, o: -5, items: { a: { x: 1e9, y: -1e9, s: 0 }, dpad: { x: 0.5, y: 0.5, s: 1, hide: true }, b: { x: 0.5, y: 0.5, s: -1, hide: true } }, pic: { x: -3, y: 9, k: 1e9 } } }),
    pile: J({ v: 1, portrait: { g: 1.6, o: 1, items: Object.fromEntries(PL.ITEMS.map((id) => [id, { x: 0.5, y: 0.5, s: 2, hide: false }])), pic: null } }),
    protoKeys: '{"v":1,"portrait":{"items":{"__proto__":{"x":0.5,"y":0.5},"constructor":{"x":0.1,"y":0.1}}}}',
  };
  for (const [name, text] of Object.entries(bad)) {
    await page.eval(`localStorage.setItem('tactics.padlayout', ${J(text)})`);
    page.errors.length = 0; page.console.length = 0;
    const s = await boot(page);
    const g = await page.eval(MEASURE), stt = await st(page);
    c.eq(s, 'ready', 'storage ' + name + ': the page boots');
    c.eq(errorsOf(page), [], 'storage ' + name + ': no page errors');
    judge('storage ' + name + ' (from ' + stt.from + ', custom ' + g.custom + ')', g);
    if (['garbage', 'jsonNull', 'array', 'string', 'number', 'future', 'vString', 'old'].includes(name)) c.ok(!g.custom, 'storage ' + name + ': not read, the standard layout', stt.from);
    if (name === 'pile') await page.screenshot(path.join(shots, 'storage_pile_390x844.png'));
    // the editor still opens and Done still writes v1
    await page.eval(`${P}.open()`); await sleep(150); await barBtn(page, 'done'); await sleep(200);
    const after = await page.eval(`localStorage.getItem('tactics.padlayout')`);
    let o = null; try { o = JSON.parse(after); } catch (_e) { o = 'unparsable'; }
    // [fix of padedit 6ea76f7f: 'future' is judged by the check below -- a newer version's record must survive an unchanged Done, so it is not v1]
    if (name !== 'future') c.ok(after === null || (o && o.v === 1), 'storage ' + name + ': open + Done leaves a v1 record (or none)', String(after).slice(0, 120));
    if (name === 'future') c.ok(after !== null && JSON.parse(after).v === 2, 'storage future (v2): opening the editor and pressing Done without any change does NOT overwrite a newer version\'s record with v1 (a later version\'s layout would be lost on a rollback)', String(after).slice(0, 160));
  }
  await clearStore(page);
}

async function bigToSmall(page) {
  // a layout made at 430x932 with big controls, packed low, then (a) loaded on 360x640 and (b) the same phone's viewport shrinking (Android's URL bar)
  await setView(page, 430, 932, 3); await clearStore(page); await boot(page); await quickBattle(page);
  await page.eval(`${P}.open()`); await sleep(200);
  await slider(page, 'all', 150);
  for (const id of ['dpad', 'a', 'b']) { await page.eval(`${P}.select(${J(id)})`); await slider(page, 'size', 150); }
  await barBtn(page, 'done'); await sleep(300);
  const g0 = await page.eval(MEASURE); judge('big layout at 430x932', g0);
  await page.screenshot(path.join(shots, 'big_430x932.png'));
  for (const [w, h] of [[430, 800], [430, 700], [360, 640]]) {
    await setView(page, w, h, 3);
    const g = await page.eval(MEASURE), s = await st(page);
    judge('the 430x932 big layout at ' + w + 'x' + h + ' (nudged ' + J(s.rects && s.rects.nudged) + ', stuck ' + J(s.rects && s.rects.stuck) + ')', g);
    await page.screenshot(path.join(shots, 'big_430x932_at_' + w + 'x' + h + '.png'));
  }
  await clearStore(page);
}

async function tablet(page) {
  const tag = 'tablet 768x1024';
  await setView(page, 768, 1024, 2); await clearStore(page); await boot(page); await quickBattle(page);
  await page.eval(`${P}.open()`); await sleep(200);
  const ga = await ghost(page, 'a'); await drag(page, ga, { x: 384, y: ga.y - 300 });
  await barBtn(page, 'done'); await sleep(300);
  const up = await page.eval(MEASURE); judge(tag + ' upright after DONE', up);
  await page.screenshot(path.join(shots, 'tablet_upright.png'));
  await setView(page, 1024, 768, 2);
  const side = await page.eval(MEASURE), s = await st(page);
  judge('tablet 1024x768 (sideways)', side);
  await page.screenshot(path.join(shots, 'tablet_sideways.png'));
  c.ok(!side.custom, 'tablet held sideways (1024x768): the upright layout is NOT applied to the sideways screen ("portrait and landscape are separate"); the page reports layout=' + side.layout + ', the editor orientation=' + s.ori, J({ custom: side.custom, ori: s.ori, A: side.btn.bA }));
  // editing sideways must not replace the upright layout
  await page.eval(`${P}.open()`); await sleep(200);
  const title = await page.eval(`document.querySelector('#padEdit .pe-title').textContent`);
  const gb = await ghost(page, 'b'); await drag(page, gb, { x: gb.x - 200, y: gb.y - 100 });
  await barBtn(page, 'done'); await sleep(300);
  await setView(page, 768, 1024, 2);
  const up2 = await page.eval(MEASURE);
  c.ok(['left', 'top'].every((k) => Math.abs(up2.btn.bB[k] - up.btn.bB[k]) <= 1), 'tablet: an edit made held sideways (editor title "' + title + '") leaves the upright layout as it was', J({ before: up.btn.bB, after: up2.btn.bB }));
  await clearStore(page);
}

async function crisp(page) {
  // screenfit.js SNAP: a whole number of device pixels per GBA pixel whenever that costs under 6 % of the size (fitScale). 360x640 at dpr 2.
  await setView(page, 360, 640, 2); await clearStore(page); await boot(page); await quickBattle(page);
  const std = await page.eval(MEASURE);
  const kStd = std.pic.w * 2 / 240;
  await page.eval(`${P}.open()`); await sleep(150); await barBtn(page, 'pbot'); await barBtn(page, 'done'); await sleep(250);
  const b = await page.eval(MEASURE);
  c.ok(Math.abs(b.pic.w - std.pic.w) < 0.01 && Math.abs(b.pic.h - std.pic.h) < 0.01, 'crisp 360x640@2: picture Bottom keeps the standard size (' + std.pic.w + ' css px, ' + kStd + ' device px per GBA px)', J([std.pic, b.pic]));
  await boot(page);
  const r = await page.eval(MEASURE);
  c.ok(Math.abs(r.pic.w - std.pic.w) < 0.01, 'crisp 360x640@2: ... and after a reload', J([std.pic.w, r.pic.w]));
  // the picture made smaller with Size: 70 % of the widest 3:2 box. fitScale on the SAME room gives the whole scale (k = 2) here.
  await page.eval(`${P}.open()`); await sleep(150); await page.eval(`${P}.select('picture')`); await slider(page, 'size', 70); await barBtn(page, 'done'); await sleep(250);
  const s = await page.eval(MEASURE), k = s.pic.w * 2 / 240, want = fitScale({ availW: s.pic.w, availH: s.pic.h, dpr: 2 });
  c.ok(Math.abs(k - Math.round(k)) < 0.01 || !want.whole, 'crisp 360x640@2: the picture at Size 70 % follows screenfit.js SNAP (fitScale on that room gives a whole scale k=' + want.k + ', ' + want.cssW + ' css px; drawn: ' + s.pic.w + ' css px = ' + k.toFixed(3) + ' device px per GBA pixel)', J({ drawn: s.pic, want }));
  await page.screenshot(path.join(shots, 'crisp_360x640_size70.png'));
  await clearStore(page);
}

async function pageButtons(page) {
  // with a custom layout (A dragged up beside the header): the header's buttons and the Controls panel still work; fullscreen in and out
  await setView(page, 390, 844, 3); await clearStore(page); await boot(page); await quickBattle(page);
  await page.eval(`${P}.open()`); await sleep(150);
  for (const id of ['a', 'r', 'l']) { const gg = await ghost(page, id); await drag(page, gg, { x: gg.x, y: 0 }); }
  await barBtn(page, 'done'); await sleep(250);
  const g = await page.eval(MEASURE); judge('page buttons: controls dragged to the top', g);
  const hits = await page.eval(`(() => { const o = {}; for (const id of ['homeLink', 'fullBtn', 'controlsBtn', 'exportBtn', 'importBtn']) { const e = document.getElementById(id); if (!e) { o[id] = 'missing'; continue; } const r = e.getBoundingClientRect(); if (!r.width) { o[id] = 'not shown'; continue; } const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); o[id] = t && (t === e || e.contains(t)) ? 'ok' : (t ? (t.id || t.tagName) : null); } return o; })()`);
  c.ok(Object.values(hits).every((v) => v === 'ok' || v === 'not shown'), 'page buttons: every header button is still the top element at its centre', J(hits));
  await page.screenshot(path.join(shots, 'page_buttons_top.png'));
  const cb = await rectOf(page, '#controlsBtn'); await tap(page, cb); await sleep(300);
  c.ok(await page.eval(`!document.getElementById('controlsDialog').hidden`), 'page buttons: a tap on Controls opens the Controls panel');
  const close = await rectOf(page, '#controlsClose'); const top = await page.eval(`(() => { const r = document.getElementById('controlsClose').getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t && t.id; })()`);
  c.eq(top, 'controlsClose', 'page buttons: no control is drawn over the Controls panel (its Close is the top element)');
  await tap(page, close); await sleep(250);
  c.ok(await page.eval(`document.getElementById('controlsDialog').hidden`), 'page buttons: Close closes it');
  // fullscreen in / out, both orientations
  for (const [w, h] of [[390, 844], [844, 390]]) {
    await setView(page, w, h, 3);
    await page.eval(`${H}.fullscreen.enter()`); await sleep(500);
    judge('fullscreen ' + w + 'x' + h + ' with the custom layout', await page.eval(MEASURE));
    await page.screenshot(path.join(shots, 'fullscreen_' + w + 'x' + h + '.png'));
    await page.eval(`${H}.fullscreen.leave()`); await sleep(400);
    judge('fullscreen left ' + w + 'x' + h, await page.eval(MEASURE));
  }
  // a note under the picture (the page's own #note line, e.g. "cannot be saved") with the custom layout: not covered by a control
  await setView(page, 390, 844, 3);
  const note = await page.eval(`(() => { const n = document.getElementById('note'); n.textContent = 'This browser cannot save: test note'; n.hidden = false; const r = n.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); const cv = document.getElementById('hub').getBoundingClientRect(); const res = { note: [r.left, r.top, r.width, r.height], top: t && (t.id || t.tagName), underPicture: r.top < cv.bottom && r.bottom > cv.top }; n.hidden = true; n.textContent = ''; return res; })()`);
  c.ok(note.top === 'note' && !note.underPicture, 'page: with a custom layout the page\'s #note line is visible (not under the picture or a control)', J(note));
  await clearStore(page);
}

async function heldThroughEditor(page) {
  // a thumb on the d-pad while the other finger long-presses an empty spot: the editor opens; after DONE nothing is held
  await setView(page, 390, 844, 3); await clearStore(page); await boot(page); await quickBattle(page); await toFree(page);
  const spot = await page.eval(`(() => { const d = document.getElementById('bRight').getBoundingClientRect(), a = document.getElementById('bB').getBoundingClientRect(); for (let x = d.right + 8; x < a.left - 8; x += 4) for (let y = d.top; y < d.bottom; y += 4) { const t = document.elementFromPoint(x, y); if (t && !t.closest('button, canvas, a')) return { x, y }; } return null; })()`);
  const L = await rectOf(page, '#bLeft');
  const dp = { x: L.x, y: L.y, id: 1 }, sp = { x: spot.x, y: spot.y, id: 2 };
  await touch(page, 'touchStart', [dp]); await sleep(50); await touch(page, 'touchStart', [dp, sp]); await sleep(750);
  const opened = (await st(page)).editing;
  await touch(page, 'touchEnd', [dp]); await sleep(40); await touch(page, 'touchEnd', []); await sleep(100);
  if (opened) { await barBtn(page, 'done'); await sleep(250); }
  const held = await page.eval(`[${H}.dpad.held(), ['up','down','left','right','a','b'].filter((a) => ${H}.input.isDown(a)), document.getElementById('bLeft').classList.contains('down')]`);
  c.eq(held, [[], [], false], 'a d-pad held while the long press opened the editor (opened=' + opened + '): nothing is held afterwards');
  const c0 = (await model(page)).cursor; await sleep(400); const c1 = (await model(page)).cursor;
  c.eq(c1, c0, '... and the cursor does not keep moving on its own');
}

/* ------------------------------------------------------------------------------------------------ run */
reapLeaks();
const server = await startServer();
const only = process.env.BREAK_ONLY ? process.env.BREAK_ONLY.split(',') : null;
const want = (k) => !only || only.includes(k);
try {
  await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
    const PH = [[360, 640, 3], [390, 844, 3], [412, 915, 2.625], [430, 932, 3], [768, 1024, 2]];
    const step = async (k, fn) => { if (!want(k)) return; try { await fn(page); } catch (e) { c.ok(false, k + ': the case ran to its end', e && e.stack ? e.stack : e); } };
    const phoneSet = process.env.BREAK_PHONES ? PH.filter(([w]) => process.env.BREAK_PHONES.split(',').includes(String(w))) : PH;
    for (const [w, h, d] of phoneSet) { await step('phones', (p) => abuse(p, w, h, d)); await step('phones', (p) => abuse(p, h, w, d)); }
    await step('notch', (p) => abuse(p, 390, 844, 3, { top: 47, left: 0, right: 0, bottom: 34 }));
    await step('notch', (p) => abuse(p, 844, 390, 3, { top: 0, left: 47, right: 47, bottom: 21 }));
    await step('rotate', rotationMidEdit);
    await step('storage', storageCases);
    await step('bigsmall', bigToSmall);
    await step('tablet', tablet);
    await step('crisp', crisp);
    await step('buttons', pageButtons);
    await step('held', heldThroughEditor);
    c.eq(errorsOf(page).filter((e) => !/test note/.test(e)), [], 'no page errors over the whole run');
  });
} catch (e) {
  c.ok(false, 'the run completed', e && e.stack ? e.stack : e);
} finally {
  stopServer(server);
}
console.log('screenshots: ' + shots);
c.finish();
