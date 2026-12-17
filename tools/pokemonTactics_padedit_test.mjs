// tools/pokemonTactics_padedit_test.mjs -- THE TOUCH-CONTROLS LAYOUT EDITOR of /pokemonTactics/ (pokemonTactics/js/padlayout.js).
// The owner: "Need to be able to customize where the controls are on mobile, resize, etc".
//
//   TACTICS_PORT=9420 TACTICS_CDP=10620 node tools/pokemonTactics_padedit_test.mjs
//
// Node (no browser): the stored record's migration rule (v1 read; no v / v0 / v2 / garbage not read), cleaning (ranges; `hide: true` kept,
//   any other hide value dropped: R1, 1.1.8), the scaling rule (a 390x844 layout resolved on 412x915: inside the safe area, sizes x the standard size), a pile of controls on one spot
//   settles with no overlap, freeSpot, snapMove's guides and grid.
// Phone arm (headless Chrome, muted, throwaway profile, touch emulation, dpr 3), QUICK BATTLE up, for EACH of 390x844 and 412x915, portrait then landscape:
//   the standard layout is untouched with nothing saved; Controls > Edit touch controls opens the editor (one tap in the panel); while it is open a real
//   tap on A / the d-pad reaches nothing (no action, no frame: the game is paused) and selects the box instead; A is DRAGGED with a real touch drag,
//   the d-pad RESIZED by its corner handle, B by a two-finger PINCH, L by the Size slider; All sizes; Opacity; no Hide on the panel (R1); the
//   picture's Bottom / Top / Middle; DONE: stored v1 with only this orientation; the editor gone,
//   input back; a real tap on the moved A selects a unit (the game sees it), a tap on the resized d-pad moves the cursor, the d-pad HELD + A tapped
//   (multi-touch) both register; every control inside the screen, none overlapping (hit areas = drawn buttons: elementFromPoint at each centre);
//   reload: the same boxes; the other orientation still standard.
// Then: the long press on an empty spot opens the editor; CANCEL puts everything back; a drop onto another control is moved to a free spot;
//   fullscreen (portrait + landscape): the editor works there; RESET + DONE: the standard layout back, the other orientation kept; a layout saved on
//   390x844 loads on 412x915 inside the screen; a phone that goes to a mouse drops the pad and the layout with it.
// Desktop arm (a mouse, no pad): a stored layout changes nothing; the Controls panel has no Edit row.
// Screenshots: TACTICS_OUT/padedit (the editor and the edited layouts, both orientations, both phones).
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, startServer, stopServer, reapLeaks, tmod, outDir, BASE, CDP0, J, sleep } from './pokemonTactics_lib.mjs';
import { withBrowser } from './headless_cdp.mjs';

const c = makeCounter('pokemonTactics padedit');
const H = 'window.__tacticsHub';
const P = H + '.padLayout';
const shots = outDir('padedit');
const PL = await tmod('padlayout.js');
const { HINTS } = await tmod('words.js');
const W = HINTS.padEdit;

/* ------------------------------------------------------------------------------------------------ Node */
{
  c.eq(PL.parseStore(null).from, 'none', 'migration: nothing stored -> the standard layout');
  c.eq(PL.parseStore('{oops').from, 'unreadable', 'migration: a record that does not parse is not read');
  for (const v of [undefined, 0, 2]) {
    const r = PL.parseStore(JSON.stringify({ v, portrait: { g: 1, o: 1, items: { a: { x: 0.5, y: 0.5, s: 1 } } } }));
    c.ok(r.store.portrait === null && /not read/.test(r.from), 'migration: v=' + v + ' is not read (standard layout)', J(r));
  }
  const r1 = PL.parseStore(JSON.stringify({ v: 1, portrait: { g: 9, o: 0, items: { a: { x: 2, y: -1, s: 7, hide: 'yes' }, l: { x: 0.1, y: 0.2, hide: true }, zz: { x: 0, y: 0 } }, pic: { x: 0.5, y: 0.1, k: 5 } }, landscape: 'bad' }));
  c.eq(r1.from, 'v1', 'migration: v1 is read');
  c.eq(r1.store.portrait, { g: 1.6, o: 0.2, items: { a: { x: 1, y: 0, s: 2 }, l: { x: 0.1, y: 0.2, s: 1, hide: true } }, pic: { x: 0.5, y: 0.1, k: 1 } }, 'cleaning: every number clamped, hide: true kept and any other hide value dropped (R1, 1.1.8), unknown controls dropped, a missing size is 1');
  c.eq(PL.storable(r1.store.portrait).items.l, { x: 0.1, y: 0.2, s: 1, hide: true }, 'R1 (1.1.8): a hidden control is written back with hide: true');
  c.eq(PL.storable(r1.store.portrait).items.a, { x: 1, y: 0, s: 2 }, 'R1: a shown control is written with no hide field');
  c.eq(PL.complete(r1.store.portrait, { items: { l: { cx: 50, cy: 50, w: 50, h: 50 } }, pic: null }, { left: 0, top: 0, w: 400, h: 800 }).items.l.hide, true, 'R1: the editor\'s draft (complete) keeps hide');
  c.eq(r1.store.landscape, null, 'cleaning: a broken orientation is the standard layout');
  // the scaling rule: a 390x844 layout on 412x915
  const defsAt = (vw, vh) => ({ items: { dpad: { cx: 104, cy: vh - 200, w: 176, h: 176, arm: 56, font: 20, radius: 12 }, a: { cx: vw - 60, cy: vh - 220, w: 56, h: 56, font: 22, radius: 28 }, b: { cx: vw - 130, cy: vh - 190, w: 56, h: 56, font: 22, radius: 28 }, l: { cx: 54, cy: vh - 330, w: 76, h: 52, font: 15, radius: 12 }, r: { cx: vw - 54, cy: vh - 330, w: 76, h: 52, font: 15, radius: 12 }, menu: { cx: 140, cy: vh - 330, w: 60, h: 48, font: 15, radius: 12 }, info: { cx: vw - 140, cy: vh - 330, w: 60, h: 48, font: 15, radius: 12 } }, pic: { cx: vw / 2, cy: 220, w: vw, h: (vw * 2) / 3 } });
  const areaAt = (vw, vh) => ({ left: 4, top: 60, w: vw - 8, h: vh - 64, pic: { left: 0, top: 64, w: vw, h: vh - 64 } });
  const L0 = { g: 1.2, o: 0.7, items: { dpad: { x: 0.25, y: 0.85, s: 1.1 }, a: { x: 0.9, y: 0.6, s: 1.4 }, b: { x: 0.75, y: 0.7, s: 1 }, l: { x: 0.1, y: 0.45, s: 1 }, r: { x: 0.9, y: 0.45, s: 1 }, menu: { x: 0.4, y: 0.45, s: 1 }, info: { x: 0.6, y: 0.45, s: 1 } }, pic: { x: 0.5, y: 0.2, k: 0.9 } };
  const a1 = areaAt(412, 915), d1 = defsAt(412, 915), R = PL.resolveLayout(L0, d1, a1);
  const shown = PL.ITEMS.filter((id) => !R.items[id].hide);
  c.ok(shown.every((id) => PL.inside(R.items[id], a1)), 'scaling: a 390x844 layout on 412x915: every control inside the safe area', J(R.items));
  c.ok(shown.every((id, i) => shown.slice(i + 1).every((o) => !PL.near(R.items[id], R.items[o]))), 'scaling: ... no two controls overlap (>= 4 px apart)');
  const aw = 56 * 1.2 * 1.4, aLeft = Math.min(a1.left + 0.9 * a1.w - aw / 2, a1.left + a1.w - aw);
  c.ok(Math.abs(R.items.a.w - aw) < 0.01 && (Math.abs(R.items.a.left - aLeft) < 0.01 || R.nudged.includes('a')), 'scaling: A = 56 x all sizes x its size, its centre at 0.9 of the safe area width (clamped inside it)', J([R.items.a, aLeft]));
  c.ok(Math.abs(R.pic.w - 0.9 * Math.min(412, (851 * 3) / 2)) < 0.01 && PL.inside(R.pic, a1.pic), 'scaling: the picture is 0.9 x the widest 3:2 box of the picture area, inside it', J(R.pic));
  // a pile: every control on one spot settles with no overlap
  const pile = { g: 1, o: 1, items: Object.fromEntries(PL.ITEMS.map((id) => [id, { x: 0.5, y: 0.5, s: 1 }])), pic: null };
  const Rp = PL.resolveLayout(pile, d1, a1);
  c.ok(PL.ITEMS.every((id, i) => PL.inside(Rp.items[id], a1) && PL.ITEMS.slice(i + 1).every((o) => !PL.near(Rp.items[id], Rp.items[o]))) && Rp.stuck.length === 0, 'settle: seven controls stored on one spot are spread to free spots, none overlapping', J(Rp.nudged));
  // the size floor (R4) and the d-pad arm
  const tiny = { ...L0, g: 0.6, items: { ...L0.items, dpad: { x: 0.25, y: 0.85, s: 0.5 } } };
  const Rt = PL.resolveLayout(tiny, d1, a1);
  c.ok(Rt.items.dpad.e * 56 >= 44 - 1e-9 && Rt.items.a.w >= 44 - 1e-9, 'R4: at the smallest sizes a d-pad arm and A stay >= 44 px', J([Rt.items.dpad.e * 56, Rt.items.a.w]));
  // freeSpot / snapMove
  const area = { left: 0, top: 0, w: 200, h: 200 };
  const f = PL.freeSpot({ left: 50, top: 50, w: 40, h: 40 }, [{ left: 40, top: 40, w: 60, h: 60 }], area);
  c.ok(f && PL.inside(f, area) && !PL.near(f, { left: 40, top: 40, w: 60, h: 60 }), 'freeSpot: the nearest clear spot', J(f));
  c.eq(PL.freeSpot({ left: 0, top: 0, w: 150, h: 150 }, [{ left: 60, top: 60, w: 80, h: 80 }], area), null, 'freeSpot: none when nothing fits');
  const s1 = PL.snapMove({ left: 93, top: 13, w: 20, h: 20 }, [{ left: 150, top: 10, w: 30, h: 30 }], area, { snap: true });
  c.ok(s1.guides.some((g) => g.x === 100) && s1.left === 90, 'snapMove: a centre 3 px off the area centre line snaps onto it (guide)', J(s1));
  const s2 = PL.snapMove({ left: 33, top: 61, w: 20, h: 20 }, [], area, { snap: true });
  c.eq([s2.left, s2.top], [32, 64], 'snapMove: away from every guide the corner lands on the 8 px grid');
  c.ok(Object.values(W.names).length === 8 && typeof W.open === 'string', 'words: the editor\'s words are in words.js HINTS.padEdit');
}

/* ------------------------------------------------------------------------------------------------ helpers */
const touch = (page, type, pts) => page.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
const rectOf = (page, sel) => page.eval(`(() => { const e = document.querySelector(${J(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height, x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
const st = (page) => page.eval(`${P}.state()`);
const model = (page) => page.eval(`(() => { const m = ${H}.model(); return { mode: m.mode, cursor: m.cursor, tick: m.tick }; })()`);
async function drag(page, from, to, steps = 10, holdMs = 30) {
  await touch(page, 'touchStart', [{ x: from.x, y: from.y, id: 1 }]); await sleep(holdMs);
  for (let i = 1; i <= steps; i++) { await touch(page, 'touchMove', [{ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps, id: 1 }]); await sleep(12); }
  await touch(page, 'touchEnd', []); await sleep(80);
}
async function tap(page, p, ms = 40) { await touch(page, 'touchStart', [{ x: p.x, y: p.y, id: 1 }]); await sleep(ms); await touch(page, 'touchEnd', []); await sleep(120); }
const BTN = { dpad: ['bUp', 'bDown', 'bLeft', 'bRight'], a: ['bA'], b: ['bB'], l: ['bL'], r: ['bR'], menu: ['bStart'], info: ['bX'] };
const MEASURE = `(() => {
  const out = { vw: document.documentElement.clientWidth, vh: innerHeight, layout: document.body.dataset.layout, custom: document.body.dataset.padlayout === 'custom', btn: {}, hit: {} };
  for (const e of document.querySelectorAll('.pbtn')) {
    const cs = getComputedStyle(e); if (cs.display === 'none') continue;
    const r = e.getBoundingClientRect(); out.btn[e.id] = { left: r.left, top: r.top, w: r.width, h: r.height, op: Number(cs.opacity) };
    const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); out.hit[e.id] = t ? (t.id || t.tagName) : null;
  }
  const cv = document.getElementById('hub').getBoundingClientRect(); out.pic = { left: cv.left, top: cv.top, w: cv.width, h: cv.height };
  return out;
})()`;
const near = (a, b, gap = 0) => a.left < b.left + b.w + gap && b.left < a.left + a.w + gap && a.top < b.top + b.h + gap && b.top < a.top + a.h + gap;
const same = (a, b, tol = 1) => a && b && ['left', 'top', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= tol);
function judgeLayout(tag, g, { hidden = [] } = {}) {
  const ids = Object.keys(g.btn);
  c.ok(ids.every((id) => { const r = g.btn[id]; return r.left >= -0.5 && r.top >= -0.5 && r.left + r.w <= g.vw + 0.5 && r.top + r.h <= g.vh + 0.5; }), tag + ': every shown control is fully on screen', J(g.btn));
  const groups = Object.entries(BTN).filter(([k]) => !hidden.includes(k));
  const box = (k) => { const rs = BTN[k].map((id) => g.btn[id]).filter(Boolean); const L = Math.min(...rs.map((r) => r.left)), T = Math.min(...rs.map((r) => r.top)); return { left: L, top: T, w: Math.max(...rs.map((r) => r.left + r.w)) - L, h: Math.max(...rs.map((r) => r.top + r.h)) - T }; };
  let bad = [];
  for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) if (near(box(groups[i][0]), box(groups[j][0]))) bad.push(groups[i][0] + '/' + groups[j][0]);
  c.eq(bad, [], tag + ': no two controls overlap');
  bad = ids.filter((id) => g.hit[id] !== id);
  c.eq(bad, [], tag + ': the hit area IS the drawn button (elementFromPoint at each centre is that button)');
  for (const k of hidden) c.ok(BTN[k].every((id) => !g.btn[id]), tag + ': ' + k + ' is hidden');
}
async function openFromControls(page) {
  await page.eval(`${H}.openControls()`); await sleep(300);
  const b = await rectOf(page, '#padEditBtn');
  c.ok(!!b && b.w > 0, 'the Controls panel shows "' + W.open + '"', J(b));
  await tap(page, b); await sleep(250);
  c.ok((await st(page)).editing, 'one tap on it opens the editor');
}
async function toFree(page) { for (let i = 0; i < 8; i++) { const s = await model(page); if (s.mode === 'free') return; await page.eval(`${H}.press('b')`); await sleep(30); } }
async function quickBattle(page) {
  const rows = (await page.eval(`${H}.cview()`)).title.menu.rows.map((r) => r.id);
  for (let i = 0; i < rows.indexOf('quick'); i++) await page.eval(`${H}.press('down')`);
  await page.eval(`${H}.press('a')`);
  await page.waitFor(`${H}.model() && ${H}.model().scene === 'map' && ${H}.model().sim`, { timeoutMs: 20000 });
  for (let i = 0; i < 200; i++) { const v = await page.eval(`(() => { const m = ${H}.model(); return m.mode === 'free' && !${H}.busy(); })()`); if (v) break; await page.eval(`${H}.press('a'); ${H}.tick(8)`); await sleep(30); }
}
async function boot(page, url = '/pokemonTactics/?seed=7') {
  await page.navigate(BASE + url);
  const s = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 90000 });
  await sleep(500);
  await page.eval(`window.__acts = []; ${H}.input.on('action', (e) => window.__acts.push((e.pressed ? '+' : '-') + e.action))`);
  return s;
}
const acts = (page) => page.eval(`window.__acts.splice(0)`);
// a ghost box's centre / the selected box's corner handle
const ghost = (page, id) => rectOf(page, `#padEdit .pe-item[data-item="${id}"]`);
const handle = (page) => rectOf(page, '#padEdit .pe-handle');
async function slider(page, which, v) { await page.eval(`(() => { const s = document.querySelector('#padEdit [data-pe="${which}"]'); s.value = ${J(String(v))}; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(60); }
const barBtn = async (page, k) => tap(page, await rectOf(page, `#padEdit [data-pe="${k}"]`));
// the free spot nearest `want` for control `id`'s box: inside the safe area, >= 16 px from every other shown control's box (so a drop there is not moved)
const freeTarget = (page, id, want) => page.eval(`(() => {
  const s = ${P}.state(), id = ${J(id)}, me = s.rects.items[id], a = s.area, want = ${J(want)};
  const others = Object.entries(s.rects.items).filter(([k, r]) => k !== id && !r.hide).map(([, r]) => r).concat(s.keep);
  let best = null, bd = Infinity;
  for (let x = a.left + me.w / 2; x <= a.left + a.w - me.w / 2; x += 4) for (let y = a.top + me.h / 2; y <= a.top + a.h - me.h / 2; y += 4) {
    const r = { left: x - me.w / 2, top: y - me.h / 2, w: me.w, h: me.h };
    if (others.some((o) => r.left < o.left + o.w + 16 && o.left < r.left + r.w + 16 && r.top < o.top + o.h + 16 && o.top < r.top + r.h + 16)) continue;
    const d = (x - want.x) ** 2 + (y - want.y) ** 2; if (d < bd) { bd = d; best = { x, y }; }
  }
  return best;
})()`);
const msg = (page) => page.eval(`document.querySelector('#padEdit .pe-msg').textContent`);

/* ------------------------------------------------------------------------------------------------ one phone, one orientation: the whole edit */
async function editFlow(page, w, h, tag) {
  await page.setViewport(w, h, { mobile: true, dpr: 3 }); await sleep(600);
  await toFree(page);
  const land = w > h;
  const s0 = await st(page);
  c.eq([s0.ori, s0.custom], [land ? 'landscape' : 'portrait', false], tag + ': nothing saved for this orientation: the standard layout (no custom layout drawn)');
  const std = await page.eval(MEASURE);
  await openFromControls(page);
  await page.screenshot(path.join(shots, tag + '_editor_open.png'));
  { const bar = await rectOf(page, '#padEdit .pe-bar'), cover = Object.entries(std.btn).filter(([, r]) => near(r, bar)).map(([id]) => id);
    c.eq(cover, [], tag + ': the editor\'s panel covers no control (it sits where they are not)'); }
  const e0 = await page.eval(MEASURE);
  c.ok(Object.keys(std.btn).every((id) => same(std.btn[id], e0.btn[id], 0.6)), tag + ': opening the editor moves nothing (the draft is the standard layout)', J({ std: std.btn.bA, e0: e0.btn.bA }));
  // while editing: presses never reach the game
  await acts(page);
  const m0 = await model(page), A0 = std.btn.bA, R0 = std.btn.bRight;
  await tap(page, { x: A0.left + A0.w / 2, y: A0.top + A0.h / 2 });
  await tap(page, { x: R0.left + R0.w / 2, y: R0.top + R0.h / 2 });
  await sleep(300);
  const m1 = await model(page), a1 = await acts(page);
  c.eq(a1, [], tag + ' editing: a real tap on A and on the d-pad sends no action');
  c.eq([m1.mode, m1.cursor, m1.tick], [m0.mode, m0.cursor, m0.tick], tag + ' editing: the game did not move (paused: no frame, no cursor move)');
  c.eq((await st(page)).sel, 'dpad', tag + ' editing: the tap chose the d-pad box instead');
  c.eq(await page.eval(`${H}.dialogOpen()`), true, tag + ' editing: the page treats it as a dialog (input off)');
  // DRAG A with a real touch drag
  const ga = await ghost(page, 'a');
  const to = await freeTarget(page, 'a', land ? { x: ga.x - 40, y: ga.y - 110 } : { x: ga.x - 30, y: ga.y - 150 });
  await drag(page, ga, to);
  const ga2 = await ghost(page, 'a');
  c.ok(Math.hypot(ga2.x - to.x, ga2.y - to.y) <= 12, tag + ': A dragged with a finger lands where it was dropped (within the 8 px snap)', J({ to, got: [ga2.x, ga2.y] }));
  const bA = await rectOf(page, '#bA');
  c.ok(same(bA, ga2, 1), tag + ': the real A button follows its box live', J({ bA, ga2 }));
  // RESIZE the d-pad by its corner handle
  await tap(page, await ghost(page, 'dpad'));
  const gd = await ghost(page, 'dpad'), hd = await handle(page);
  c.ok(!!hd && Math.abs(hd.x - Math.min(gd.left + gd.w, w - 22)) < 1 && Math.abs(hd.y - Math.min(gd.top + gd.h, h - 22)) < 1, tag + ': the chosen box has its round corner handle (on its corner, kept 22 px inside the screen)', J({ gd, hd }));
  await drag(page, hd, { x: hd.x + (land ? -14 : 24), y: hd.y + (land ? -14 : 24) });
  let sd = await st(page);
  const dScale = sd.draft.items.dpad.s;
  c.ok(land ? dScale < 0.99 : dScale > 1.05, tag + ': the corner handle resizes the d-pad (' + (land ? 'smaller' : 'bigger') + ')', J(dScale));
  const arm = await rectOf(page, '#bUp');
  c.ok(arm.w >= 44 - 0.5, tag + ': each d-pad arm is still >= 44 px', J(arm.w));
  // PINCH B (one finger on it, a second beside it, spread)
  const gb = await ghost(page, 'b'), s1b = (await st(page)).draft.items.b.s;
  await touch(page, 'touchStart', [{ x: gb.x, y: gb.y, id: 1 }]); await sleep(30);
  await touch(page, 'touchStart', [{ x: gb.x, y: gb.y, id: 1 }, { x: gb.x - 40, y: gb.y, id: 2 }]); await sleep(30);
  for (let i = 1; i <= 6; i++) { await touch(page, 'touchMove', [{ x: gb.x, y: gb.y, id: 1 }, { x: gb.x - 40 - i * 6, y: gb.y, id: 2 }]); await sleep(15); }
  await touch(page, 'touchEnd', [{ x: gb.x, y: gb.y, id: 1 }]); await sleep(30);
  await touch(page, 'touchEnd', []); await sleep(120);
  const s2b = (await st(page)).draft.items.b.s;
  c.ok(s2b > s1b * 1.4, tag + ': a two-finger pinch on B makes it bigger', J([s1b, s2b]));
  // L by the Size slider
  await tap(page, await ghost(page, 'l'));
  await slider(page, 'size', 120);
  c.ok(Math.abs((await st(page)).draft.items.l.s - 1.2) < 0.001 || /room|spot/.test(await msg(page)), tag + ': the Size slider sizes the chosen control (L 120 %)', J((await st(page)).draft.items.l));
  // R1 (1.1.8): a control can be hidden and shown again: with L chosen the panel has Hide; Hide leaves L's box in the editor (dotted, "hidden"), Show brings it back
  c.eq(await page.eval(`[!document.querySelector('#padEdit [data-pe="hide"]').hidden, document.querySelectorAll('#padEdit .pe-item:not(.pe-pic)').length]`), [true, 7], tag + ' R1: with L chosen the panel offers Hide; all seven controls have their box');
  await barBtn(page, 'hide'); await sleep(60);
  c.eq(await page.eval(`[!!(${P}.state().draft.items.l.hide), document.querySelector('#padEdit .pe-item[data-item="l"]').classList.contains('pe-hid'), !document.querySelector('#padEdit .pe-item[data-item="l"]').hidden]`), [true, true, true], tag + ' R1: Hide marks L hidden and keeps its dotted box in the editor');
  await barBtn(page, 'hide'); await sleep(60);
  c.eq(await page.eval(`[!!(${P}.state().draft.items.l.hide), document.querySelector('#padEdit .pe-item[data-item="l"]').classList.contains('pe-hid')]`), [false, false], tag + ' R1: Show brings L back');
  // All sizes + Opacity
  await slider(page, 'all', 110);
  c.ok(Math.abs((await st(page)).draft.g - 1.1) < 0.001 || /room/.test(await msg(page)), tag + ': All sizes 110 %', J((await st(page)).draft.g));
  await slider(page, 'op', 60);
  const opA = await page.eval(`Number(getComputedStyle(document.getElementById('bA')).opacity)`);
  c.ok(Math.abs(opA - 0.6) < 0.01, tag + ': Opacity 60 % on the buttons', J(opA));
  // the picture: Bottom puts it right above the controls under it (portrait); Top at the top
  const p0 = await rectOf(page, '#hub');
  await barBtn(page, 'pbot'); const pB = await rectOf(page, '#hub');
  await barBtn(page, 'ptop'); const pT = await rectOf(page, '#hub');
  await barBtn(page, 'pmid'); const pM = await rectOf(page, '#hub');
  c.ok(pT.top <= pM.top && pM.top <= pB.top, tag + ': picture Top <= Middle <= Bottom', J([pT.top, pM.top, pB.top, p0.top]));
  { const s = await st(page), under = Object.values(s.rects.items).filter((r) => !r.hide && r.left < pB.left + pB.w && r.left + r.w > pB.left && r.top > s.area.pic.top + pB.h * 0.25);
    const floor = under.length ? Math.min(...under.map((r) => r.top)) - 8 : s.area.pic.top + s.area.pic.h;
    c.ok(Math.abs(pB.top + pB.h - Math.min(floor, s.area.pic.top + s.area.pic.h)) <= 1.5 || pB.top <= s.area.pic.top + 0.5, tag + ': picture Bottom: its bottom edge 8 px above the highest control under it', J([pB.top + pB.h, floor])); }
  await barBtn(page, 'pbot');
  // drag the picture box a little: it moves
  await page.screenshot(path.join(shots, tag + '_editor_edited.png'));
  // DONE
  await barBtn(page, 'done'); await sleep(300);
  const s3 = await st(page);
  c.eq([s3.editing, s3.custom, await page.eval(`${H}.dialogOpen()`), await page.eval(`${H}.input.enabled`)], [false, true, false, true], tag + ' DONE: the editor is gone, the layout drawn, input back');
  const rec = JSON.parse(await page.eval(`localStorage.getItem('tactics.padlayout')`));
  c.ok(rec && rec.v === 1 && rec[s3.ori] && rec[s3.ori].items.a && !('hide' in rec[s3.ori].items.l), tag + ' DONE: stored as v1 under tactics.padlayout, this orientation (no hide field)', J(rec && rec[s3.ori] && rec[s3.ori].items.a));
  const g = await page.eval(MEASURE);
  judgeLayout(tag + ' after DONE', g);
  c.eq(Object.keys(g.btn).length, 10, tag + ' after DONE: all ten buttons (four d-pad arms, A, B, L, R, MENU, INFO) are shown');
  await page.screenshot(path.join(shots, tag + '_layout_done.png'));
  // presses reach the game where the buttons now are
  await toFree(page); await acts(page);
  await page.eval(`${H}.press('l')`); await sleep(60);
  const gA = g.btn.bA;
  await tap(page, { x: gA.left + gA.w / 2, y: gA.top + gA.h / 2 });
  const mA = await model(page);
  c.ok((await acts(page)).includes('+a') && mA.mode === 'select', tag + ' after DONE: a tap on the MOVED A presses A (the unit under the cursor is chosen)', J(mA));
  const gB = g.btn.bB; await tap(page, { x: gB.left + gB.w / 2, y: gB.top + gB.h / 2 });
  c.eq((await model(page)).mode, 'free', tag + ' after DONE: a tap on the pinched B goes back');
  const c0 = (await model(page)).cursor;
  let arm2 = g.btn.bRight; await tap(page, { x: arm2.left + arm2.w / 2, y: arm2.top + arm2.h / 2 });
  let c1 = (await model(page)).cursor;
  if (c1 === c0) { arm2 = g.btn.bLeft; await tap(page, { x: arm2.left + arm2.w / 2, y: arm2.top + arm2.h / 2 }); c1 = (await model(page)).cursor; }
  c.ok(c1 !== c0, tag + ' after DONE: a tap on the resized d-pad moves the cursor', J([c0, c1]));
  // multi-touch: hold the d-pad, tap A
  await toFree(page); await acts(page);
  const dl = g.btn.bLeft, dp = { x: dl.left + dl.w / 2, y: dl.top + dl.h / 2, id: 1 }, ap = { x: gA.left + gA.w / 2, y: gA.top + gA.h / 2, id: 2 };
  await touch(page, 'touchStart', [dp]); await sleep(40);
  await touch(page, 'touchStart', [dp, ap]); await sleep(40);
  const heldBoth = await page.eval(`[${H}.dpad.held(), ${H}.input.isDown('a')]`);
  await touch(page, 'touchEnd', [dp]); await sleep(30); await touch(page, 'touchEnd', []); await sleep(80);
  c.eq(heldBoth, [['left'], true], tag + ' after DONE: multi-touch: the d-pad held (left) and A pressed at once');
  c.ok((await acts(page)).includes('+a'), tag + ' after DONE: ... A registered while the d-pad was held');
  await toFree(page);
  return { g, rec };
}

/* ------------------------------------------------------------------------------------------------ the phone run */
async function phone(page) {
  const PH = [[390, 844], [412, 915]];
  for (const [w, h] of PH) {
    await page.setViewport(w, h, { mobile: true, dpr: 3 });
    await page.eval(`localStorage.removeItem('tactics.padlayout')`).catch(() => {});
    c.eq(await boot(page), 'ready', w + 'x' + h + ': the page boots to ready');
    await quickBattle(page);
    const P1 = await editFlow(page, w, h, w + 'x' + h);
    // the other orientation is still the standard layout, and editing it leaves this one alone
    const L1 = await editFlow(page, h, w, h + 'x' + w);
    c.ok(L1.rec.portrait && JSON.stringify(L1.rec.portrait) === JSON.stringify(P1.rec.portrait), w + 'x' + h + ': editing landscape left the portrait layout untouched');
    // back to portrait: the portrait layout as left
    await page.setViewport(w, h, { mobile: true, dpr: 3 }); await sleep(600);
    const back = await page.eval(MEASURE);
    c.ok(back.custom && same(back.btn.bA, P1.g.btn.bA, 1), w + 'x' + h + ': turned back upright: the portrait layout is restored on rotation', J([back.btn.bA, P1.g.btn.bA]));
    // reload: both persist
    await boot(page);
    const re = await page.eval(MEASURE);
    c.ok(re.custom && same(re.btn.bA, P1.g.btn.bA, 1) && same(re.btn.bUp, P1.g.btn.bUp, 1) && same(re.pic, P1.g.pic, 1), w + 'x' + h + ': after a reload the moved / resized controls and the picture are where they were', J({ a: [re.btn.bA, P1.g.btn.bA], pic: [re.pic, P1.g.pic] }));
    await page.setViewport(h, w, { mobile: true, dpr: 3 }); await sleep(600);
    const reL = await page.eval(MEASURE);
    c.ok(reL.custom && same(reL.btn.bA, L1.g.btn.bA, 1), h + 'x' + w + ': after a reload the landscape layout too', J([reL.btn.bA, L1.g.btn.bA]));
    await page.setViewport(w, h, { mobile: true, dpr: 3 }); await sleep(500);
    if (w === 390) {
      const saved = await page.eval(`localStorage.getItem('tactics.padlayout')`);
      fs.writeFileSync(path.join(shots, 'layout_390x844.json'), saved);
    }
  }
}

async function extras(page) {
  // a 390x844 layout loads on 412x915 inside the screen
  const saved = fs.readFileSync(path.join(shots, 'layout_390x844.json'), 'utf8');
  await page.setViewport(412, 915, { mobile: true, dpr: 3 });
  await page.eval(`localStorage.setItem('tactics.padlayout', ${J(saved)})`);
  await boot(page);
  const g = await page.eval(MEASURE), s = await st(page);
  c.ok(g.custom, '390x844 layout on 412x915: drawn');
  judgeLayout('390x844 layout on 412x915', g);
  const rec = JSON.parse(saved).portrait;
  const want = s.area.left + rec.items.a.x * s.area.w, got = g.btn.bA.left + g.btn.bA.w / 2;
  c.ok(Math.abs(want - got) < 1.5 || s.rects.nudged.includes('a'), '390x844 layout on 412x915: A\'s centre is at the same FRACTION of the safe area', J([want, got]));
  await page.screenshot(path.join(shots, '390layout_on_412x915.png'));
  await quickBattle(page);

  // the long press on an empty spot (the standard layout: reset first) + CANCEL + RESET
  await page.setViewport(390, 844, { mobile: true, dpr: 3 }); await sleep(500);
  await page.eval(`localStorage.removeItem('tactics.padlayout')`); await boot(page); await quickBattle(page);
  const spot = await page.eval(`(() => { const d = document.getElementById('bRight').getBoundingClientRect(), a = document.getElementById('bB').getBoundingClientRect(); for (let x = d.right + 8; x < a.left - 8; x += 4) for (let y = d.top; y < d.bottom; y += 4) { const t = document.elementFromPoint(x, y); if (t && !t.closest('button, canvas, a')) return { x, y, t: t.id || t.tagName }; } return null; })()`);
  c.ok(!!spot, 'long press: an empty spot beside the pad exists', J(spot));
  if (spot) {
    await touch(page, 'touchStart', [{ x: spot.x, y: spot.y, id: 1 }]); await sleep(750); await touch(page, 'touchEnd', []); await sleep(200);
    c.eq((await st(page)).editing, true, 'long press (750 ms) on an empty spot beside the pad opens the editor');
    const a0 = await ghost(page, 'a');
    await drag(page, a0, { x: a0.x - 60, y: a0.y - 120 });
    await barBtn(page, 'cancel'); await sleep(200);
    const s1 = await st(page), bA = await rectOf(page, '#bA');
    c.ok(!s1.editing && !s1.custom && same(bA, a0, 1) && (await page.eval(`localStorage.getItem('tactics.padlayout')`)) === null, 'CANCEL: A back, nothing stored, the standard layout', J({ bA, a0 }));
    await touch(page, 'touchStart', [{ x: spot.x, y: spot.y, id: 1 }]); await sleep(300); await touch(page, 'touchEnd', []); await sleep(500);
    c.eq((await st(page)).editing, false, 'a short press (300 ms) on the empty spot does nothing');
  }
  // the owner's empty band: in the standard upright layout, picture Bottom puts the picture 8 px above the pad's top row
  await openFromControls(page);
  { const p0 = await rectOf(page, '#hub'), L = await rectOf(page, '#bL');
    await barBtn(page, 'pbot'); const p1 = await rectOf(page, '#hub');
    c.ok(p1.top - p0.top > 20 && Math.abs(L.top - (p1.top + p1.h) - 8) <= 1.5, 'the empty band: picture Bottom moves the picture down to 8 px above the pad (it was ' + Math.round(L.top - p0.top - p0.h) + ' px)', J({ p0, p1, Ltop: L.top }));
    await page.screenshot(path.join(shots, '390x844_picture_bottom_editor.png'));
    await barBtn(page, 'done'); await sleep(300);
    await page.screenshot(path.join(shots, '390x844_picture_bottom.png'));
    await page.eval(`localStorage.removeItem('tactics.padlayout')`); await boot(page); await quickBattle(page); }
  // a drop onto another control: the dropped one moves to a free spot, the other stays
  await openFromControls(page);
  const gr = await ghost(page, 'r'), ga = await ghost(page, 'a');
  await drag(page, ga, { x: gr.x, y: gr.y });
  const sr = await st(page), A = sr.rects.items.a, Rr = sr.rects.items.r;
  c.ok(!near(A, Rr, 3.9) && same(await ghost(page, 'r'), gr, 0.6), 'a drop of A onto R: A goes to the nearest free spot, R stays', J({ A, Rr }));
  c.ok(/free spot/.test(await msg(page)), 'a drop onto another control says it was moved', await msg(page));
  // the panel folds
  await barBtn(page, 'fold');
  const folded = await page.eval(`[document.querySelector('#padEdit .pe-more').hidden, document.querySelector('#padEdit .pe-bar').getBoundingClientRect().height]`);
  c.ok(folded[0] && folded[1] < 130, 'the fold button folds the panel to its title and Done / Cancel', J(folded));
  await barBtn(page, 'fold');
  // RESET -> DONE: the standard layout, nothing stored for portrait (a landscape one kept)
  await page.eval(`localStorage.setItem('tactics.padlayout', JSON.stringify({ v: 1, portrait: null, landscape: { g: 1, o: 0.5, items: {}, pic: null } }))`);
  await barBtn(page, 'reset');
  c.ok(/standard/.test(await msg(page)), 'RESET says the standard layout is back', await msg(page));
  await barBtn(page, 'done'); await sleep(200);
  const rr = JSON.parse(await page.eval(`localStorage.getItem('tactics.padlayout')`) || 'null');
  c.ok(!(await st(page)).custom && rr && rr.portrait === null, 'RESET + DONE: the standard portrait layout, portrait not stored', J(rr));
  // fullscreen: the editor works there (portrait + landscape)
  for (const [w, h] of [[390, 844], [844, 390]]) {
    await page.setViewport(w, h, { mobile: true, dpr: 3 });
    await page.eval(`${H}.fullscreen.enter()`); await sleep(500);
    await openFromControls(page);
    const g1 = await ghost(page, 'a');
    await drag(page, g1, { x: g1.x - 50, y: g1.y - 50 });
    const g2 = await ghost(page, 'a');
    c.ok(Math.hypot(g2.x - g1.x + 50, g2.y - g1.y + 50) < 14 || /free spot/.test(await msg(page)), w + 'x' + h + ' fullscreen: A drags in the editor', J([g1, g2]));
    await page.screenshot(path.join(shots, w + 'x' + h + '_fullscreen_editor.png'));
    await barBtn(page, 'done'); await sleep(300);
    const gf = await page.eval(MEASURE);
    judgeLayout(w + 'x' + h + ' fullscreen after DONE', gf);
    const ex = await rectOf(page, '#fullExit');
    if (ex && ex.w > 0) c.ok(Object.values(gf.btn).every((r) => !near(r, ex)), w + 'x' + h + ' fullscreen: no control over the floating exit button');
    await page.screenshot(path.join(shots, w + 'x' + h + '_fullscreen_layout.png'));
    await page.eval(`${H}.fullscreen.leave()`); await sleep(300);
  }
  // a phone that turns to a mouse: the pad and the custom layout go
  await page.setViewport(390, 844, { mobile: true, dpr: 3 }); await sleep(400);
  c.ok((await st(page)).custom, 'before the mouse: the custom layout is drawn');
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 200, y: 300 });
  await page.click(5, 830); await sleep(800);
  const pm = await page.eval(`[document.body.dataset.pad, document.body.dataset.padlayout || null]`);
  c.eq(pm, ['off', null], 'a mouse used: the pad goes, and the custom layout with it (the page as on a PC)');
  const errs = page.errors.concat(page.console.filter((x) => x.type === 'error').map((x) => x.text));
  c.eq(errs, [], 'no page errors (phone)');
}

async function desktop(page) {
  await page.navigate(BASE + '/pokemonTactics/?seed=7');
  await page.eval(`localStorage.setItem('tactics.padlayout', JSON.stringify({ v: 1, portrait: { g: 1.5, o: 0.3, items: { a: { x: 0.1, y: 0.1, s: 2 } }, pic: { x: 0.5, y: 0.9, k: 0.4 } }, landscape: { g: 1.5, o: 0.3, items: { a: { x: 0.1, y: 0.1, s: 2 } }, pic: { x: 0.5, y: 0.9, k: 0.4 } } }))`);
  await boot(page);
  const d = await page.eval(`[document.body.dataset.pad, document.body.dataset.padlayout || null, document.getElementById('hub').style.left]`);
  c.eq(d, ['off', null, ''], 'PC: a stored layout changes nothing (no pad, no custom layout, the picture where the PC layout puts it)');
  await page.eval(`${H}.openControls()`); await sleep(300);
  c.eq(await page.eval(`(() => { const r = document.getElementById('padEditRow'); return !r || r.hidden; })()`), true, 'PC: the Controls panel has no "' + W.open + '" row');
  const errs = page.errors.concat(page.console.filter((x) => x.type === 'error').map((x) => x.text));
  c.eq(errs, [], 'no page errors (PC)');
}

reapLeaks();
const server = await startServer();
try {
  await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => { await phone(page); await extras(page); });
  await withBrowser({ port: CDP0 + 1, width: 1280, height: 800, mobile: false, lock: false }, desktop);
} catch (e) {
  c.ok(false, 'the run completed', e && e.stack ? e.stack : e);
} finally {
  stopServer(server);
}
console.log('screenshots: ' + shots);
c.finish();
