// pokemonTactics/js/padlayout.js -- THE PLAYER'S OWN TOUCH-CONTROLS LAYOUT, and the editor that makes it (page UI over the picture: nothing here
// is ever drawn on the 240x160 picture, and no word here is the ROM's; every word is words.js HINTS.padEdit).
//
// THE STANDARD LAYOUT IS UNCHANGED: with no saved layout for the way the phone is held, the page is laid out by its stylesheet alone (index.html,
// rules S1 / S2 / G1 / G2 / P1-P4). A saved layout is drawn ON TOP of that standard layout: every fit() lays the standard layout out first
// (clear(), then screenfit.js fitPicture), MEASURES it (each control's box, font and corner radius, and the picture's box) and then places each
// control where the player put it (apply()), so a size is always "x the standard size on this phone" and the standard layout is the reference.
//
// THE CONTROLS: 'dpad' (the four arms, ONE control, as Delta's skins and the page's rolling d-pad treat it), 'a', 'b', 'l', 'r', 'menu', 'info',
// plus the picture. Hit areas ARE the drawn buttons: the real <button> elements are moved and sized (position: fixed), never a copy of them.
//
// STORAGE (localStorage, per device): PAD_LAYOUT_KEY = 'tactics.padlayout' ->
//   { "v": 1, "portrait": Layout | null, "landscape": Layout | null }        (null = the standard layout)
//   Layout = { g: all-sizes 0.6-1.6, o: opacity 0.2-1,
//              items: { <id>: { x, y: the control's CENTRE as a fraction 0-1 of the SAFE AREA, s: its size 0.5-2 x the standard size } },
//              pic: { x, y: the picture's centre as a fraction of the safe area, k: its width 0.3-1 x the largest 3:2 box that fits the safe area } }
//   THE SCALING RULE (a layout made on another screen): positions are fractions of the safe area, so they stretch with it; sizes are multiples of the
//   STANDARD size on THIS phone (a thumb is the same size on every phone), never pixels from the other one. Then every control is clamped inside the
//   safe area and, if it now overlaps another, moved to the nearest free spot (the same rule the editor uses on a drop). A saved layout that still
//   cannot be drawn with no overlap on this screen (made on a bigger one, or the browser's bar took room) is drawn SMALLER, every size by the same
//   factor (never under 44 px), until it fits; if nothing fits, the standard layout is drawn (fitLayout). The record is not changed by this.
//   THE MIGRATION RULE: v1 is the first version. A record with any other v (none, older, newer) or that does not parse is NOT read: the standard
//   layout is used and the record is left as it is until the player presses Done (which writes v1). Unknown fields are ignored and a missing or
//   out-of-range field takes its standard value, so a later version may ADD fields to v1; a v2 must read v1 by converting it, never by dropping it.
//
// PORTRAIT / LANDSCAPE: by the screen's shape (wider than tall = landscape), so a tablet held sideways keeps its own layout even where the stylesheet
// lays it out as upright (screenfit.js calls a screen landscape only under 560 px tall).
//
// THE SAFE AREA: the viewport less the browser's safe-area insets, less the header when it shows (portrait; landscape outside fullscreen), less 4 px
// at each edge. THE PLAY-SAFETY RULES (what keeps every control reachable):
//   R1 a control may be HIDDEN (the audit: the first build had Hide, and the owner's ask was a layout to "customize"), but never lost: the
//      editor is opened by no game control (Controls > Edit touch controls, or hold an empty spot), and a hidden control stays in it as a dotted box
//      with its Show button, so every hidden control can be brought back. A hidden control keeps its place (R2 / R3 count it) and is simply not drawn.
//      Each one is somewhere the only touch route to something (L / R: the box's later pages; INFO: Release in the box; MENU: START), so hiding one
//      says so in the editor's message.
//   R2 every control lies wholly inside the safe area.  R3 no two controls overlap, nor touch: >= 4 px between them (and the floating exit /
//      speaker / Debug corner buttons of fullscreen count as controls). A drop onto another control moves it to the nearest free spot; with no free spot it goes back.
//   R4 no control is smaller than 44 x 44 CSS px (each d-pad arm included): WCAG 2.5.5 / Apple's 44 pt. R5 opacity is never below 20 %, and a
//      pressed control is drawn fully opaque. The controls may lie over the picture (the player's choice; the picture is not a control).
//
// WHAT WAS TAKEN FROM WHICH EMULATOR (sources in README "Touch controls: the layout editor"):
//   PPSSPP ("Edit touch control layout", UI/TouchControlLayoutScreen.cpp): drag a control to move it; a size per control clamped 0.5-3 (ours 0.5-2);
//     Snap to a grid with centre guides; Reset; positions SAVED AS FRACTIONS of the layout bounds, so a layout follows the screen size; the game does
//     not run behind the editor. (Its show / hide per control: taken, R1.)
//   Azahar / Citra Android (its overlay "Edit Layout" menu: Adjust Scale, Global Scale, Adjust Opacity, Toggle Controls, Reset Overlay, Done):
//     a per-control scale AND one global scale, one opacity, Reset, Done (its Toggle Controls: our Hide / Show, R1); and a SEPARATE layout for portrait and landscape
//     (InputOverlay.kt keys its saved positions with a "-Portrait" suffix). Citra saves pixels; we save fractions (PPSSPP's way) so a layout survives
//     another phone.
//   RetroArch (input_overlay_opacity / input_overlay_scale; overlay descriptors in normalized 0-1 coordinates): global opacity and scale; normalized positions.
//   Delta (skins: a portrait and a landscape representation, each with the game screen's outputFrame): the picture's place is part of the layout,
//     so the picture moves and resizes too; the d-pad is one control.
//   Neither PPSSPP nor Citra resizes by pinching (both drag a slider or a resize mode); pinch on a control is added here because a phone player
//     expects it, beside a corner handle and the Size slider.
//
// Import-safe in Node: the pure functions (parseStore, cleanLayout, resolveLayout, fitLayout, freeSpot, snapMove, fromDefaults ...) touch no DOM.

import { fitScale } from '../../pokemonarena/js/screenfit.js';   // the picture's size keeps the page's whole-scale (SNAP) rule

export const PAD_LAYOUT_KEY = 'tactics.padlayout';
export const PAD_LAYOUT_V = 1;
export const ITEMS = Object.freeze(['dpad', 'a', 'b', 'l', 'r', 'menu', 'info']);
export const ITEM_IDS = Object.freeze({ dpad: ['bUp', 'bDown', 'bLeft', 'bRight'], a: ['bA'], b: ['bB'], l: ['bL'], r: ['bR'], menu: ['bStart'], info: ['bX'] });
export const LIM = Object.freeze({ g: [0.6, 1.6], s: [0.5, 2], o: [0.2, 1], k: [0.3, 1], eMax: 2.5, minPx: 44, gap: 4, grid: 8, guide: 6, edge: 4 });
const MIRROR = Object.freeze({ l: 'r', r: 'l', menu: 'info', info: 'menu', dpad: 'a', a: 'dpad' });
const LONG_MS = 600;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const r4 = (v) => Math.round(v * 10000) / 10000;

/* ------------------------------------------------------------------------------------------------ pure: the stored record */

/** One orientation's layout, cleaned: every number clamped to its range, unknown fields dropped; `hide: true` on a control is kept (R1). null -> null. */
export function cleanLayout(L) {
  if (!L || typeof L !== 'object') return null;
  const out = { g: num(L.g) ? clamp(L.g, LIM.g[0], LIM.g[1]) : 1, o: num(L.o) ? clamp(L.o, LIM.o[0], LIM.o[1]) : 1, items: {}, pic: null };
  const items = L.items && typeof L.items === 'object' ? L.items : {};
  for (const id of ITEMS) {
    const r = items[id];
    if (!r || typeof r !== 'object' || !num(r.x) || !num(r.y)) continue;
    out.items[id] = { x: clamp(r.x, 0, 1), y: clamp(r.y, 0, 1), s: num(r.s) ? clamp(r.s, LIM.s[0], LIM.s[1]) : 1 };
    if (r.hide === true) out.items[id].hide = true;
  }
  const p = L.pic;
  if (p && typeof p === 'object' && num(p.x) && num(p.y) && num(p.k)) out.pic = { x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1), k: clamp(p.k, LIM.k[0], LIM.k[1]) };
  return out;
}

/** The stored text -> { store: { v, portrait, landscape }, from: 'none' | 'v1' | 'unreadable' | 'v<n> not read', newer } (the migration rule above;
 *  newer = a record of a LATER version, which Done never removes unless the player changed something). */
export function parseStore(text) {
  const store = { v: PAD_LAYOUT_V, portrait: null, landscape: null };
  if (text === null || text === undefined || text === '') return { store, from: 'none' };
  let o = null;
  try { o = JSON.parse(text); } catch (_e) { o = null; }
  if (!o || typeof o !== 'object') return { store, from: 'unreadable' };
  if (o.v !== PAD_LAYOUT_V) return { store, from: 'v' + String(o.v) + ' not read', newer: typeof o.v === 'number' && o.v > PAD_LAYOUT_V };
  store.portrait = cleanLayout(o.portrait); store.landscape = cleanLayout(o.landscape);
  return { store, from: 'v1' };
}

/** A layout as it is written (rounded, the editor's own marks dropped). */
export function storable(L) {
  if (!L) return null;
  const c = cleanLayout(L), out = { g: r4(c.g), o: r4(c.o), items: {}, pic: c.pic ? { x: r4(c.pic.x), y: r4(c.pic.y), k: r4(c.pic.k) } : null };
  for (const [id, r] of Object.entries(c.items)) { out.items[id] = { x: r4(r.x), y: r4(r.y), s: r4(r.s) }; if (r.hide) out.items[id].hide = true; }
  return out;
}

/* ------------------------------------------------------------------------------------------------ pure: geometry */

export const rectOf = (cx, cy, w, h) => ({ left: cx - w / 2, top: cy - h / 2, w, h });
const right = (r) => r.left + r.w, bottom = (r) => r.top + r.h;
export const centre = (r) => ({ x: r.left + r.w / 2, y: r.top + r.h / 2 });
/** Do two boxes come closer than `gap` px? */
export const near = (a, b, gap = LIM.gap) => a.left < right(b) + gap && b.left < right(a) + gap && a.top < bottom(b) + gap && b.top < bottom(a) + gap;
export const hitsAny = (r, list, gap = LIM.gap) => list.some((o) => near(r, o, gap));
/** The box moved (not resized) to lie inside the area (a box bigger than the area keeps its top-left corner on the area's). */
export function clampRect(r, a) {
  return { ...r, left: clamp(r.left, a.left, Math.max(a.left, a.left + a.w - r.w)), top: clamp(r.top, a.top, Math.max(a.top, a.top + a.h - r.h)) };
}
export const inside = (r, a) => r.left >= a.left - 0.01 && r.top >= a.top - 0.01 && right(r) <= a.left + a.w + 0.01 && bottom(r) <= a.top + a.h + 0.01;

/** The nearest spot (by the centre's distance, on a 4 px lattice) where the box lies inside the area and clear of every obstacle; null if none. */
export function freeSpot(r, obstacles, area, step = 4) {
  const c = centre(r);
  let best = null, bd = Infinity;
  const xs = [], ys = [];
  for (let x = area.left; x <= area.left + area.w - r.w + 0.001; x += step) xs.push(x);
  xs.push(Math.max(area.left, area.left + area.w - r.w));
  for (let y = area.top; y <= area.top + area.h - r.h + 0.001; y += step) ys.push(y);
  ys.push(Math.max(area.top, area.top + area.h - r.h));
  for (const x of xs) for (const y of ys) {
    const dx = x + r.w / 2 - c.x, dy = y + r.h / 2 - c.y, d = dx * dx + dy * dy;
    if (d >= bd) continue;
    const t = { left: x, top: y, w: r.w, h: r.h };
    if (!inside(t, area) || hitsAny(t, obstacles)) continue;
    best = t; bd = d;
  }
  return best;
}

/** The smallest / largest allowed multiple of the standard size for a control (R4: no side, no d-pad arm, under 44 px; never past the area). */
export function scaleRange(d, area) {
  const side = d.arm || Math.min(d.w, d.h);
  const lo = Math.min(1, LIM.minPx / side);
  const hi = Math.max(lo, Math.min(LIM.eMax, area.w / d.w, area.h / d.h));
  return [lo, hi];
}
/** A control's size as drawn: all sizes x its own size, inside its range. */
export function effScale(id, L, defs, area) {
  const d = defs.items[id], r = L && L.items[id];
  const [lo, hi] = scaleRange(d, area);
  return clamp((L ? L.g : 1) * (r ? r.s : 1), lo, hi);
}
/** The largest 3:2 box that fits the area (the picture's size at k = 1). */
export const picMaxW = (area) => Math.min(area.w, (area.h * 3) / 2);
/** The picture's drawn width for size k: k x picMaxW, put through screenfit.js fitScale, so it is a whole number of device pixels per GBA pixel
 *  whenever that costs under 6 % of the size (SNAP: the page's own rule for a crisp pixel-art picture). */
export function picWidth(k, pa, dpr = 1) { const room = k * picMaxW(pa); return fitScale({ availW: room, availH: (room * 2) / 3, dpr }).cssW; }

/**
 * A layout -> the boxes drawn: { items: { id: { left, top, w, h, e } }, pic: { left, top, w, h } | null, nudged: [ids], stuck: [ids] }.
 * Controls are placed in ITEMS order; one that overlaps an earlier one (or a keep-out box) moves to the nearest free spot (nudged), or stays (stuck).
 * `free` = the control being dragged: placed last, never moved, not an obstacle for the others (so they do not jump while a finger moves it).
 * `last` = the control just dropped / resized: placed last, so it is the one that moves to a free spot (never the control it landed on).
 * The picture is placed in area.pic (the safe area without the 4 px edge: an upright phone's picture runs edge to edge) when given; area.dpr = the
 * device pixel ratio (the picture's whole-scale rule).
 * A box already in place is only moved when it comes closer than LIM.gap - 0.5 px to another (a stored fraction is rounded to 4 places, which can
 * move a box a twentieth of a pixel: that must not send a control to another spot on the next load).
 */
export function resolveLayout(L, defs, area, keepOut = [], { free = null, last = null } = {}) {
  const out = { items: {}, pic: null, nudged: [], stuck: [] };
  const placed = keepOut.slice(), end = free || last;
  const order = ITEMS.filter((id) => id !== end).concat(end && ITEMS.includes(end) ? [end] : []);
  for (const id of order) {
    const d = defs.items[id]; if (!d) continue;
    const r = L && L.items[id], e = L ? effScale(id, L, defs, area) : 1, w = d.w * e, h = d.h * e;
    const cx = r ? area.left + r.x * area.w : d.cx, cy = r ? area.top + r.y * area.h : d.cy;
    let box = clampRect(rectOf(cx, cy, w, h), area);
    if (hitsAny(box, placed, LIM.gap - 0.5)) {
      if (id === free) out.stuck.push(id);
      else { const f = freeSpot(box, placed, area); if (f) { box = f; out.nudged.push(id); } else out.stuck.push(id); }
    }
    placed.push(box);
    out.items[id] = { left: box.left, top: box.top, w, h, e };
  }
  if (defs.pic) {
    const p = L && L.pic, pa = area.pic || area;
    if (p) { const w = picWidth(p.k, pa, area.dpr), h = (w * 2) / 3; out.pic = clampRect(rectOf(pa.left + p.x * pa.w, pa.top + p.y * pa.h, w, h), pa); }
    else out.pic = { left: defs.pic.cx - defs.pic.w / 2, top: defs.pic.cy - defs.pic.h / 2, w: defs.pic.w, h: defs.pic.h };
  }
  return out;
}

/**
 * A SAVED layout -> what is drawn on THIS screen: { rects, L, fit }. As saved when it resolves with no control stuck (fit 'saved'); else every size
 * times the same factor (0.9, 0.8 ... 0.3; each still clamped to its 44 px floor) until nothing is stuck (fit 'smaller', L = that smaller layout);
 * else the standard layout (fit 'standard', rects and L null). So a layout loaded on a screen it does not fit is never drawn overlapping (R3).
 */
export function fitLayout(L, defs, area, keepOut = []) {
  let R = resolveLayout(L, defs, area, keepOut);
  if (!R.stuck.length) return { rects: R, L, fit: 'saved' };
  for (let i = 9; i >= 3; i--) {
    const S = shrink(L, defs, area, i / 10);
    R = resolveLayout(S, defs, area, keepOut);
    if (!R.stuck.length) return { rects: R, L: S, fit: 'smaller' };
  }
  return { rects: null, L: null, fit: 'standard' };
}
/** Every control's drawn size times f, written back as an all-sizes + a per-control size inside their ranges. */
function shrink(L, defs, area, f) {
  const g = clamp(L.g * f, LIM.g[0], LIM.g[1]), items = {};
  for (const id of ITEMS) {
    const r = L.items[id], d = defs.items[id];
    if (!r) continue;
    if (!d) { items[id] = { ...r }; continue; }
    const [lo, hi] = scaleRange(d, area), e = clamp(L.g * r.s * f, lo, hi);
    items[id] = { ...r, s: clamp(e / g, LIM.s[0], LIM.s[1]) };
  }
  return { ...L, g, items };
}

/** The standard layout written as a layout (every control where the stylesheet put it, size 1; the picture where fitPicture put it). */
export function fromDefaults(defs, area) {
  const L = { g: 1, o: 1, items: {}, pic: null };
  for (const id of ITEMS) { const d = defs.items[id]; if (d) L.items[id] = { x: clamp((d.cx - area.left) / area.w, 0, 1), y: clamp((d.cy - area.top) / area.h, 0, 1), s: 1 }; }
  const pa = area.pic || area;
  if (defs.pic) L.pic = { x: clamp((defs.pic.cx - pa.left) / pa.w, 0, 1), y: clamp((defs.pic.cy - pa.top) / pa.h, 0, 1), k: clamp(defs.pic.w / picMaxW(pa), LIM.k[0], LIM.k[1]) };
  return L;
}
/** A stored layout with every missing control / the missing picture filled in from the standard layout (what the editor edits). */
export function complete(L, defs, area) {
  const D = fromDefaults(defs, area), c = cleanLayout(L) || D;
  for (const id of ITEMS) if (!c.items[id] && D.items[id]) c.items[id] = D.items[id];
  if (!c.pic) c.pic = D.pic;
  return c;
}

/**
 * Where a dragged box lands: aligned to another control's centre line / top / bottom, to the area's centre line or to its mirror partner's place
 * (L <-> R, MENU <-> INFO, d-pad <-> A) when within LIM.guide px; else (snap on) its corner on the LIM.grid lattice of the area. Clamped inside.
 * -> { left, top, guides: [{ x } | { y }] }
 */
export function snapMove(box, others, area, { snap = true, mirror = null } = {}) {
  const c = centre(box), gx = [], gy = [];
  const xs = [{ v: area.left + area.w / 2, at: 'c' }], ys = [];
  for (const o of others) { const oc = centre(o); xs.push({ v: oc.x, at: 'c' }); ys.push({ v: oc.y, at: 'c' }, { v: o.top, at: 't' }, { v: bottom(o), at: 'b' }); }
  if (mirror) { const mc = centre(mirror); xs.push({ v: area.left + area.left + area.w - mc.x, at: 'c' }); ys.push({ v: mc.y, at: 'c' }); }
  let left = box.left, top = box.top, bx = LIM.guide + 1, by = LIM.guide + 1;
  for (const g of xs) { const d = Math.abs(g.v - c.x); if (d < bx) { bx = d; left = g.v - box.w / 2; gx[0] = { x: g.v }; } }
  for (const g of ys) {
    const cur = g.at === 'c' ? c.y : g.at === 't' ? box.top : bottom(box), d = Math.abs(g.v - cur);
    if (d < by) { by = d; top = g.at === 'c' ? g.v - box.h / 2 : g.at === 't' ? g.v : g.v - box.h; gy[0] = { y: g.v }; }
  }
  if (snap && !gx.length) left = area.left + Math.round((box.left - area.left) / LIM.grid) * LIM.grid;
  if (snap && !gy.length) top = area.top + Math.round((box.top - area.top) / LIM.grid) * LIM.grid;
  const cl = clampRect({ left, top, w: box.w, h: box.h }, area);
  return { left: cl.left, top: cl.top, guides: [...gx, ...gy] };
}

/* ------------------------------------------------------------------------------------------------ the page */

const px = (v) => parseFloat(v) || 0;

/**
 * createPadLayout({ doc, win, storage, words, refit, onEditing, blocked })
 *   refit()         the page's fit() (clear -> fitPicture -> apply)        onEditing(on)  the page pauses the game / ignores input while on
 *   blocked()       true while a dialog owns the page (no long-press opener then)
 * -> { clear, apply, open, done, cancel, reset, editing, state, ... test helpers }
 */
export function createPadLayout({ doc, win, storage = null, words, refit = () => {}, onEditing = () => {}, blocked = () => false } = {}) {
  const W = words;
  const $ = (id) => doc.getElementById(id);
  const body = doc.body, canvas = $('hub'), top = $('top'), status = $('romStatus'), saveRow = $('saveRow');
  const els = {}; for (const id of ITEMS) els[id] = ITEM_IDS[id].map($).filter(Boolean);
  const read = () => { try { return storage ? storage.getItem(PAD_LAYOUT_KEY) : null; } catch (_e) { return null; } };
  const loaded = parseStore(read());
  const st = { store: loaded.store, from: loaded.from, editing: false, drafts: {}, changed: false, fit: null, defs: null, area: null, keep: [], rects: null, ori: 'portrait', writeOk: true };
  let ed = null;               // the editor's DOM, built on first open

  // by the screen's shape, not by body[data-layout] (which stays 'portrait' on a tablet held sideways: screenfit.js needs under 560 px tall)
  const orientation = () => (doc.documentElement.clientWidth > win.innerHeight ? 'landscape' : 'portrait');
  const padOn = () => body.dataset.pad === 'on';
  const buttons = () => ITEMS.flatMap((id) => els[id]);
  const vis = (e) => { if (!e) return false; const cs = win.getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

  /* ---- the standard layout back: the stylesheet alone decides (called first in every fit) ---- */
  function clear() {
    delete body.dataset.padlayout;
    for (const b of buttons()) for (const p of ['left', 'top', 'width', 'height', 'font-size', 'border-radius', 'opacity', 'display']) b.style.removeProperty(p);   // (display: R1's hidden control, so measure() sees it)
    if (canvas) for (const p of ['left', 'top']) canvas.style.removeProperty(p);
    if (status) for (const p of ['left', 'top', 'width', 'visibility']) status.style.removeProperty(p);
    if (saveRow) for (const p of ['left', 'top', 'width', 'visibility']) saveRow.style.removeProperty(p);
  }

  /* ---- measuring the standard layout as the stylesheet just laid it out ---- */
  function measure() {
    const items = {};
    for (const id of ITEMS) {
      const list = els[id].filter(vis); if (!list.length) continue;
      const rs = list.map((e) => e.getBoundingClientRect());
      const L = Math.min(...rs.map((r) => r.left)), T = Math.min(...rs.map((r) => r.top)), R = Math.max(...rs.map((r) => r.right)), B = Math.max(...rs.map((r) => r.bottom));
      const cs = win.getComputedStyle(list[0]), rad = cs.borderTopLeftRadius;
      const d = { cx: (L + R) / 2, cy: (T + B) / 2, w: R - L, h: B - T, font: px(cs.fontSize) || 16, radius: /%$/.test(rad) ? (px(rad) / 100) * rs[0].width : px(rad) };
      if (id === 'dpad') { d.arm = rs[0].width; d.radius = d.radius || 0; }
      items[id] = d;
    }
    let pic = null;
    if (canvas && !canvas.hidden) { const r = canvas.getBoundingClientRect(); if (r.width > 0) pic = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height }; }
    return { items, pic };
  }
  // the browser's safe-area insets, read from a probe (env() has no JS reader)
  let probe = null;
  function insets() {
    if (!probe) { probe = doc.createElement('div'); probe.setAttribute('aria-hidden', 'true'); probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; body.appendChild(probe); }
    const cs = win.getComputedStyle(probe);
    return { top: px(cs.paddingTop), right: px(cs.paddingRight), bottom: px(cs.paddingBottom), left: px(cs.paddingLeft) };
  }
  function areaNow() {
    const vw = doc.documentElement.clientWidth, vh = win.innerHeight, i = insets(), m = LIM.edge;
    const head = top && vis(top) && win.getComputedStyle(top).position !== 'fixed' ? top.getBoundingClientRect().bottom : 0;
    const t = Math.max(i.top + m, head ? head + m : 0);
    const left = i.left + m, rgt = vw - i.right - m, bot = vh - i.bottom - m;
    // the picture's own area: the same, without the 4 px edge (the standard upright picture runs edge to edge) and 8 px under the header (the page's gap)
    const pt = Math.max(i.top, head ? head + 8 : 0);
    return { left, top: t, w: Math.max(0, rgt - left), h: Math.max(0, bot - t), vw, vh, dpr: win.devicePixelRatio || 1, pic: { left: i.left, top: pt, w: Math.max(0, vw - i.left - i.right), h: Math.max(0, vh - i.bottom - pt) } };
  }
  // the floating fullscreen buttons (exit, speaker, the Debug corner of a phone held sideways) are controls too (R3): nothing is put over them
  function keepOutNow() {
    const out = [];
    for (const e of [$('fullExit'), doc.querySelector('.audiobar.ab-float'), $('debugFull')]) if (e && vis(e)) { const r = e.getBoundingClientRect(); out.push({ left: r.left, top: r.top, w: r.width, h: r.height }); }
    return out;
  }

  const current = () => (st.editing ? st.drafts[st.ori] : st.store[st.ori]);

  /* ---- after the standard layout is fitted: the player's layout over it ---- */
  // A layout is drawn through fitLayout (R3 on any screen: as saved, else smaller, else the standard layout). The editor starts from what is DRAWN.
  const stdDraft = () => Object.assign(fromDefaults(st.defs, st.area), { std: true });
  function apply() {
    st.ori = orientation();
    if (!padOn()) { st.rects = null; st.fit = null; if (st.editing) cancel(); return; }
    st.defs = measure(); st.area = areaNow(); st.keep = keepOutNow();
    let turned = false;
    if (st.editing && !st.drafts[st.ori]) {
      const saved = st.store[st.ori], f = saved ? fitLayout(complete(saved, st.defs, st.area), st.defs, st.area, st.keep) : null;
      st.drafts[st.ori] = f && f.L ? f.L : stdDraft();
      turned = true;
    }
    const L = current();
    if (!L) { st.rects = null; st.fit = null; if (ed) sync(); return; }
    const f = fitLayout(L, st.defs, st.area, st.keep);
    st.fit = f.fit;
    if (st.editing && f.fit !== 'saved') st.drafts[st.ori] = f.L || stdDraft();       // the screen shrank under the editor: the draft is what is drawn
    if (!f.rects) { if (st.editing) paint(resolveLayout(current(), st.defs, st.area, st.keep)); else { st.rects = null; if (ed) sync(); } }
    else paint(f.rects);
    if (st.editing && (turned || ed.lastVw !== st.area.vw || ed.lastVh !== st.area.vh)) { ed.lastVw = st.area.vw; ed.lastVh = st.area.vh; placeBar(); }
  }
  function paint(rects, L = current()) {
    st.rects = rects;
    body.dataset.padlayout = 'custom';
    const dpr = win.devicePixelRatio || 1, snapPx = (v) => Math.round(v * dpr) / dpr;
    const box = (el, l, t, w, h, d, e) => {
      el.style.left = snapPx(l) + 'px'; el.style.top = snapPx(t) + 'px'; el.style.width = snapPx(w) + 'px'; el.style.height = snapPx(h) + 'px';
      el.style.fontSize = Math.round(d.font * Math.min(e, 1.6) * 10) / 10 + 'px';
      if (d.radius) el.style.borderRadius = Math.round(d.radius * e * 10) / 10 + 'px';
      el.style.opacity = String(L.o);
    };
    const hid = (id) => !!(L.items && L.items[id] && L.items[id].hide);
    for (const id of ITEMS) {
      const r = rects.items[id], d = st.defs.items[id]; if (!r || !d) continue;
      for (const el of els[id] || []) el.style.display = hid(id) && !st.editing ? 'none' : '';   // R1: hidden in play, drawn (as a dotted box) in the editor
      if (id === 'dpad') {
        const arm = d.arm * r.e, gap = (r.w - 3 * arm) / 2, at = { bUp: [1, 0], bLeft: [0, 1], bRight: [2, 1], bDown: [1, 2] };
        for (const el of els.dpad) { const [cx, cy] = at[el.id] || [1, 1]; box(el, r.left + cx * (arm + gap), r.top + cy * (arm + gap), arm, arm, d, r.e); }
      } else for (const el of els[id]) box(el, r.left, r.top, r.w, r.h, d, r.e);
    }
    if (rects.pic && canvas && !canvas.hidden) {
      const p = rects.pic;
      canvas.style.left = snapPx(p.left) + 'px'; canvas.style.top = snapPx(p.top) + 'px'; canvas.style.width = snapPx(p.w) + 'px'; canvas.style.height = snapPx(p.h) + 'px';
      // under the picture: the ROM line, which gives way to a control the player put there or to the screen's edge (never text under a button)
      if (status && vis(status)) {
        status.style.left = Math.round(p.left) + 'px'; status.style.top = Math.round(p.top + p.h + 4) + 'px'; status.style.width = Math.round(p.w) + 'px'; status.style.visibility = '';
        const r = status.getBoundingClientRect(), b = { left: r.left, top: r.top, w: r.width, h: r.height };
        if (r.bottom > st.area.vh || ITEMS.some((id) => rects.items[id] && near(b, rects.items[id], 0))) status.style.visibility = 'hidden';
      }
      placeSaveRow(rects, p);
    }
    if (ed) sync();
  }
  /* THE SAVE ROW in the player's own layout (the owner, after the first save row: "Still not seeing the export save on mobile vertical"): the first version put the row
     under the picture and HID it when a control or the screen's edge was there, so a moved pad or picture lost it for good. Now it takes the free
     place nearest under the picture: every height of the screen's area (4 px steps), centred under the picture, then centred on the screen, then
     at either side, clear of every control, the picture, the ROM line and the corner buttons by 4 px. Only when no such place exists is it hidden
     (the Controls panel keeps both buttons: index.html #ctlSave). */
  function placeSaveRow(rects, p) {
    if (!saveRow) return;
    saveRow.style.width = ''; saveRow.style.visibility = '';
    if (!vis(saveRow)) { placed.saveRow = { shown: false, why: 'not this layout' }; return; }
    const r0 = saveRow.getBoundingClientRect(), w = Math.ceil(r0.width), h = Math.ceil(r0.height), A = st.area;
    const obst = ITEMS.map((id) => rects.items[id]).filter(Boolean).concat(st.keep || [], [{ left: p.left, top: p.top, w: p.w, h: p.h }]);
    if (status && vis(status)) { const sr = status.getBoundingClientRect(); if (sr.width && sr.height) obst.push({ left: sr.left, top: sr.top, w: sr.width, h: sr.height }); }
    const free = (b) => b.left >= A.left && right(b) <= A.left + A.w && b.top >= A.top && bottom(b) <= A.top + A.h && !obst.some((o) => near(b, o, 4));
    const clampX = (x) => Math.max(A.left, Math.min(A.left + A.w - w, x));
    const xs = [clampX(p.left + (p.w - w) / 2), clampX((A.vw - w) / 2), A.left, A.left + A.w - w];
    const want = p.top + p.h + 4, ys = [];
    for (let y = A.top; y + h <= A.top + A.h; y += 4) ys.push(y);
    ys.push(Math.max(A.top, Math.min(A.top + A.h - h, want)));
    ys.sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
    for (const y of ys) for (const x of xs) {
      const b = { left: x, top: y, w, h };
      if (!free(b)) continue;
      saveRow.style.left = Math.round(x) + 'px'; saveRow.style.top = Math.round(y) + 'px';
      placed.saveRow = { shown: true, left: Math.round(x), top: Math.round(y), w, h };
      return;
    }
    saveRow.style.visibility = 'hidden'; placed.saveRow = { shown: false, why: 'no free place' };
  }
  const placed = { saveRow: null };

  const repaint = (opts) => { if (st.defs && current()) paint(resolveLayout(current(), st.defs, st.area, st.keep, opts)); };

  function write() {
    const rec = { v: PAD_LAYOUT_V, portrait: storable(st.store.portrait), landscape: storable(st.store.landscape) };
    try { if (storage) { if (!rec.portrait && !rec.landscape) storage.removeItem(PAD_LAYOUT_KEY); else storage.setItem(PAD_LAYOUT_KEY, JSON.stringify(rec)); } st.writeOk = true; } catch (_e) { st.writeOk = false; }
  }

  /* ---- the editor ---- */
  let sel = null, gest = null, msgTimer = 0;
  const pointers = new Map();
  const nameOf = (id) => W.names[id] || id;
  const fill = (t, o) => t.replace('{N}', o.N || '').replace('{O}', o.O || '');
  function say(text) { if (!ed) return; ed.msg.textContent = text; clearTimeout(msgTimer); if (text) msgTimer = setTimeout(() => { if (ed) ed.msg.textContent = ''; }, 4000); }

  function build() {
    const root = doc.createElement('div');
    root.id = 'padEdit'; root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'peTitle');
    const ghosts = {};
    for (const id of ['picture', ...ITEMS]) {
      const g = doc.createElement('button'); g.type = 'button'; g.className = 'pe-item' + (id === 'picture' ? ' pe-pic' : ''); g.dataset.item = id;
      g.setAttribute('aria-pressed', 'false'); g.setAttribute('aria-label', nameOf(id));
      const lab = doc.createElement('span'); lab.className = 'pe-lab'; g.appendChild(lab);
      ghosts[id] = g; root.appendChild(g);
    }
    const handle = doc.createElement('div'); handle.className = 'pe-handle'; handle.hidden = true; handle.setAttribute('aria-hidden', 'true'); root.appendChild(handle);
    const gx = doc.createElement('div'); gx.className = 'pe-guide pe-gx'; gx.hidden = true;
    const gy = doc.createElement('div'); gy.className = 'pe-guide pe-gy'; gy.hidden = true;
    root.append(gx, gy);
    const bar = doc.createElement('div'); bar.className = 'pe-bar'; bar.dataset.dock = 'top';
    // the panel: [title ... snap, fold, move] / the help / chunks that sit side by side when the panel is wide (a phone held sideways): [chosen control:
    // size] [all sizes] [opacity] [picture: top, middle, bottom] / the message / [reset ... cancel, done]. Only the middle part scrolls: the title row,
    // the message and Reset / Cancel / Done stay on screen however short the screen is (CSS: the panel is a column, .pe-more the part that scrolls).
    bar.innerHTML =
      '<div class="pe-row"><strong id="peTitle" class="pe-title"></strong><span class="pe-sp"></span><button type="button" class="pe-b" data-pe="snap" aria-pressed="true"></button><button type="button" class="pe-b pe-ic" data-pe="fold"></button><button type="button" class="pe-b pe-ic" data-pe="dock"></button></div>' +
      '<div class="pe-more">' +
        '<p class="pe-help"></p>' +
        '<div class="pe-chunks">' +
          '<div class="pe-row pe-ch"><span class="pe-sel"></span><label class="pe-sl pe-selsize"><span data-pe-l="size"></span><input type="range" data-pe="size" min="50" max="200" step="5"><output data-pe-o="size"></output></label><button type="button" class="pe-b" data-pe="hide" aria-pressed="false"></button></div>' +
          '<div class="pe-row pe-ch"><label class="pe-sl"><span data-pe-l="all"></span><input type="range" data-pe="all" min="60" max="160" step="5"><output data-pe-o="all"></output></label></div>' +
          '<div class="pe-row pe-ch"><label class="pe-sl"><span data-pe-l="op"></span><input type="range" data-pe="op" min="20" max="100" step="5"><output data-pe-o="op"></output></label></div>' +
          '<div class="pe-row pe-ch"><span data-pe-l="pic"></span><button type="button" class="pe-b" data-pe="ptop"></button><button type="button" class="pe-b" data-pe="pmid"></button><button type="button" class="pe-b" data-pe="pbot"></button></div>' +
        '</div>' +
      '</div>' +
      '<p class="pe-msg" role="status" aria-live="polite"></p>' +
      '<div class="pe-row"><button type="button" class="pe-b pe-reset" data-pe="reset"></button><span class="pe-sp"></span><button type="button" class="pe-b" data-pe="cancel"></button><button type="button" class="pe-b pe-done" data-pe="done"></button></div>';
    root.appendChild(bar);
    body.appendChild(root);
    const q = (s) => bar.querySelector(s);
    const e = { root, ghosts, handle, gx, gy, bar, msg: q('.pe-msg'), title: q('.pe-title'), sel: q('.pe-sel'), more: q('.pe-more'),
      size: q('[data-pe="size"]'), all: q('[data-pe="all"]'), op: q('[data-pe="op"]'), snap: q('[data-pe="snap"]'), fold: q('[data-pe="fold"]'), dock: q('[data-pe="dock"]'),
      selSize: q('.pe-selsize'), hide: q('[data-pe="hide"]'),
      out: { size: q('[data-pe-o="size"]'), all: q('[data-pe-o="all"]'), op: q('[data-pe-o="op"]') } };
    q('.pe-help').textContent = W.help;
    q('[data-pe-l="size"]').textContent = W.size; q('[data-pe-l="all"]').textContent = W.allSize; q('[data-pe-l="op"]').textContent = W.opacity; q('[data-pe-l="pic"]').textContent = W.picture;
    q('[data-pe="ptop"]').textContent = W.top; q('[data-pe="pmid"]').textContent = W.middle; q('[data-pe="pbot"]').textContent = W.bottom;
    e.snap.textContent = W.snap; e.dock.textContent = '\u21c5'; e.dock.setAttribute('aria-label', W.dock); e.dock.title = W.dock; q('[data-pe="reset"]').textContent = W.reset; q('[data-pe="cancel"]').textContent = W.cancel; q('[data-pe="done"]').textContent = W.done;
    e.size.setAttribute('aria-label', W.size); e.all.setAttribute('aria-label', W.allSize); e.op.setAttribute('aria-label', W.opacity);

    // the panel's own buttons
    bar.addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-pe]'); if (!b) return;
      const k = b.dataset.pe;
      if (k === 'done') return done();
      if (k === 'cancel') return cancel();
      if (k === 'reset') return reset();
      if (k === 'hide') return toggleHide(sel);
      if (k === 'snap') { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'); return; }
      if (k === 'fold') { e.more.hidden = !e.more.hidden; sync(); return; }
      if (k === 'dock') { bar.dataset.dock = bar.dataset.dock === 'top' ? 'bottom' : 'top'; return; }
      if (k === 'ptop' || k === 'pmid' || k === 'pbot') return picturePlace(k.slice(1));
    });
    e.size.addEventListener('input', () => setSize(sel, Number(e.size.value) / 100, false));
    e.size.addEventListener('change', () => setSize(sel, Number(e.size.value) / 100, true));
    e.all.addEventListener('input', () => setAll(Number(e.all.value) / 100, false));
    e.all.addEventListener('change', () => setAll(Number(e.all.value) / 100, true));
    e.op.addEventListener('input', () => setOpacity(Number(e.op.value) / 100));
    // the stage: select, drag, the corner handle, pinch (every press here stays here: the game never sees it)
    root.addEventListener('pointerdown', onDown);
    root.addEventListener('pointermove', onMove);
    for (const t of ['pointerup', 'pointercancel']) root.addEventListener(t, onUp);
    root.addEventListener('contextmenu', (ev) => ev.preventDefault());
    root.addEventListener('touchstart', (ev) => { if (ev.cancelable && !ev.target.closest('.pe-bar')) ev.preventDefault(); }, { passive: false });
    root.addEventListener('click', (ev) => { const g = ev.target.closest('.pe-item'); if (g && ev.detail === 0) select(g.dataset.item); });   // a keyboard Enter on a box
    root.addEventListener('keydown', onKey);
    return e;
  }

  const snapOn = () => !ed || ed.snap.getAttribute('aria-pressed') === 'true';
  const rectFor = (id) => (id === 'picture' ? st.rects && st.rects.pic : st.rects && st.rects.items[id]);
  const others = (id) => ITEMS.filter((o) => o !== id && st.rects.items[o]).map((o) => st.rects.items[o]);
  const draft = () => st.drafts[st.ori];
  const touched = () => { const d = draft(); if (d) delete d.std; st.changed = true; };
  const toFrac = (id, box) => {
    const d = draft(), a = id === 'picture' ? st.area.pic : st.area, c = centre(box), x = clamp((c.x - a.left) / a.w, 0, 1), y = clamp((c.y - a.top) / a.h, 0, 1);
    if (id === 'picture') { d.pic.x = x; d.pic.y = y; } else { d.items[id].x = x; d.items[id].y = y; }
  };
  // every control's drawn place written back into the draft (a nudge is kept as the player sees it)
  const bake = () => { for (const id of ITEMS) if (st.rects.items[id]) toFrac(id, st.rects.items[id]); };

  function sync() {
    if (!ed || !st.editing) return;
    const L = draft(); if (!L || !st.rects) return;
    ed.title.textContent = fill(W.title, { O: W[st.ori] });
    ed.fold.textContent = ed.more.hidden ? '\u25bc' : '\u25b2'; ed.fold.setAttribute('aria-label', ed.more.hidden ? W.unfold : W.fold); ed.fold.title = ed.fold.getAttribute('aria-label');
    ed.fold.setAttribute('aria-expanded', ed.more.hidden ? 'false' : 'true');
    for (const id of ['picture', ...ITEMS]) {
      const g = ed.ghosts[id], r = rectFor(id);
      if (!r) { g.hidden = true; continue; }
      g.hidden = false;
      g.style.left = r.left + 'px'; g.style.top = r.top + 'px'; g.style.width = r.w + 'px'; g.style.height = r.h + 'px';
      g.setAttribute('aria-pressed', sel === id ? 'true' : 'false');
      const off = id !== 'picture' && !!(L.items[id] && L.items[id].hide);
      g.classList.toggle('pe-hid', off);
      g.querySelector('.pe-lab').textContent = id === 'picture' ? nameOf(id) : off ? nameOf(id) + ' (' + W.hidden + ')' : '';
    }
    const r = sel && rectFor(sel);
    ed.handle.hidden = !r;
    if (r) { ed.handle.style.left = Math.min(r.left + r.w, st.area.vw - 22) + 'px'; ed.handle.style.top = Math.min(r.top + r.h, st.area.vh - 22) + 'px'; }   // (kept on screen)
    ed.selSize.hidden = !sel;
    const offSel = !!(sel && sel !== 'picture' && L.items[sel] && L.items[sel].hide);
    ed.hide.hidden = !sel || sel === 'picture'; ed.hide.textContent = offSel ? W.show : W.hide; ed.hide.setAttribute('aria-pressed', offSel ? 'true' : 'false');
    ed.sel.textContent = sel ? fill(W.selected, { N: nameOf(sel) }) : W.none;
    ed.sel.classList.toggle('pe-none', !sel);
    ed.size.disabled = !sel;
    if (sel === 'picture') { ed.size.min = String(LIM.k[0] * 100); ed.size.max = String(LIM.k[1] * 100); ed.size.value = String(Math.round(L.pic.k * 100)); }
    else if (sel) { ed.size.min = String(LIM.s[0] * 100); ed.size.max = String(LIM.s[1] * 100); ed.size.value = String(Math.round(L.items[sel].s * 100)); }
    ed.out.size.textContent = sel ? ed.size.value + '%' : '';
    ed.all.value = String(Math.round(L.g * 100)); ed.out.all.textContent = ed.all.value + '%';
    ed.op.value = String(Math.round(L.o * 100)); ed.out.op.textContent = ed.op.value + '%';
  }

  // R1: Hide / Show one control (the picture cannot be hidden). The draft keeps the control's place; Done writes `hide: true`
  function toggleHide(id) {
    const d = draft(); if (!d || !id || id === 'picture' || !d.items[id]) return;
    if (d.items[id].hide) { delete d.items[id].hide; say(fill(W.shownMsg, { N: nameOf(id) })); } else { d.items[id].hide = true; say(fill(W.hiddenMsg, { N: nameOf(id) })); }
    touched(); repaint();
  }
  function select(id) { sel = id && (id === 'picture' || ITEMS.includes(id)) ? id : null; sync(); }

  // ONE RULE FOR EVERY CHANGE (R2 / R3): the layout is resolved with nothing free; a control that has nowhere to go puts the change back
  function commit(id, undo, kindMsg) {
    repaint(id ? { last: id } : undefined);
    if (st.rects.stuck.length) { undo(); repaint(id ? { last: id } : undefined); say(kindMsg === 'size' ? W.tooBig : fill(W.putBack, { N: nameOf(id || st.rects.stuck[0]) })); }
    else if (id && st.rects.nudged.includes(id)) say(fill(W.nudged, { N: nameOf(id) }));
    else if (st.rects.nudged.length) say(fill(W.nudged, { N: st.rects.nudged.map(nameOf).join(', ') }));
    bake(); repaint(); touched();
  }
  const snapItem = (id) => { const d = draft(); return id === 'picture' ? { ...d.pic } : { ...d.items[id] }; };
  const putItem = (id, v) => { const d = draft(); if (id === 'picture') d.pic = v; else d.items[id] = v; };

  function setSize(id, v, final) {
    if (!id || !draft()) return;
    const d = draft();
    if (!gest || gest.kind !== 'slider' || gest.id !== id) gest = { kind: 'slider', id, orig: snapItem(id) };
    if (id === 'picture') d.pic.k = clamp(v, LIM.k[0], LIM.k[1]); else d.items[id].s = clamp(v, LIM.s[0], LIM.s[1]);
    touched();
    if (!final) { repaint({ free: id }); return; }
    const orig = gest.orig; gest = null;
    commit(id, () => putItem(id, orig), 'size');
  }
  let allOrig = null;
  function setAll(v, final) {
    const d = draft(); if (!d) return;
    if (allOrig === null) allOrig = { g: d.g, items: JSON.parse(JSON.stringify(d.items)) };
    d.g = clamp(v, LIM.g[0], LIM.g[1]); touched();
    if (!final) { repaint(); return; }
    const o = allOrig; allOrig = null;
    commit(null, () => { d.g = o.g; d.items = o.items; }, 'size');
  }
  function setOpacity(v) { const d = draft(); if (!d) return; d.o = clamp(v, LIM.o[0], LIM.o[1]); touched(); repaint(); }
  // the picture's place: Top of the safe area / in the Middle of the room above the controls under it / at the Bottom of that room, just above them
  function picturePlace(where) {
    const d = draft(); if (!d || !st.rects || !st.rects.pic) return;
    const a = st.area.pic, p = st.rects.pic;
    const under = ITEMS.map((id) => st.rects.items[id]).filter((r) => r && r.left < p.left + p.w && r.left + r.w > p.left && r.top > a.top + p.h * 0.25);
    const floor = under.length ? Math.min(...under.map((r) => r.top)) - 8 : a.top + a.h;
    let t = where === 'top' ? a.top : where === 'bot' ? floor - p.h : a.top + (floor - a.top - p.h) / 2;
    t = clamp(t, a.top, a.top + a.h - p.h);
    toFrac('picture', { left: p.left, top: t, w: p.w, h: p.h }); touched(); repaint(); select('picture');
  }
  function reset() {
    st.drafts[st.ori] = stdDraft(); st.changed = true;
    say(fill(W.resetDone, { O: W[st.ori] })); repaint(); sync();
  }

  /* ---- pointers on the stage ---- */
  const pt = (ev) => ({ x: ev.clientX, y: ev.clientY });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function onDown(ev) {
    if (ev.target.closest('.pe-bar')) return;
    ev.preventDefault();
    try { ed.root.setPointerCapture(ev.pointerId); } catch (_e) { /* synthetic */ }
    pointers.set(ev.pointerId, pt(ev));
    // a second finger while a control is held: PINCH it (its centre stays)
    if (pointers.size === 2 && gest && (gest.kind === 'drag' || gest.kind === 'resize')) {
      const [p1, p2] = [...pointers.values()];
      const id = gest.id, d = draft();
      gest = { kind: 'pinch', id, d0: Math.max(10, dist(p1, p2)), v0: id === 'picture' ? d.pic.k : d.items[id].s, orig: gest.orig, at: gest.at };
      return;
    }
    if (pointers.size > 1) return;
    const onHandle = !!ev.target.closest('.pe-handle'), gEl = ev.target.closest('.pe-item');
    const id = onHandle ? sel : gEl ? gEl.dataset.item : null;
    if (!id) { select(null); gest = null; return; }
    select(id);
    const r = rectFor(id), c = centre(r), p = pt(ev);
    if (onHandle) {
      const d = draft();
      gest = { kind: 'resize', id, c, d0: Math.max(10, dist(p, c)), v0: id === 'picture' ? d.pic.k : d.items[id].s, orig: snapItem(id) };
    } else gest = { kind: 'drag', id, start: p, off: { x: p.x - c.x, y: p.y - c.y }, moved: false, orig: snapItem(id) };
  }
  function scaleTo(id, v0, ratio) {
    const d = draft();
    if (id === 'picture') d.pic.k = clamp(v0 * ratio, LIM.k[0], LIM.k[1]); else d.items[id].s = clamp(v0 * ratio, LIM.s[0], LIM.s[1]);
    touched(); repaint({ free: id });
  }
  function onMove(ev) {
    if (!pointers.has(ev.pointerId)) return;
    pointers.set(ev.pointerId, pt(ev));
    if (!gest) return;
    if (gest.kind === 'pinch') { const [p1, p2] = [...pointers.values()]; if (p2) scaleTo(gest.id, gest.v0, dist(p1, p2) / gest.d0); return; }
    if (gest.kind === 'resize') { scaleTo(gest.id, gest.v0, dist(pt(ev), gest.c) / gest.d0); return; }
    if (gest.kind !== 'drag') return;
    const p = pt(ev);
    if (!gest.moved && dist(p, gest.start) < 4) return;
    gest.moved = true; ed.root.classList.add('pe-dragging');
    const r = rectFor(gest.id);
    const want = rectOf(p.x - gest.off.x, p.y - gest.off.y, r.w, r.h);
    const id = gest.id, mates = id === 'picture' ? [] : others(id);
    const mirror = MIRROR[id] && st.rects.items[MIRROR[id]] ? st.rects.items[MIRROR[id]] : null;
    const s = snapMove(want, mates, id === 'picture' ? st.area.pic : st.area, { snap: snapOn(), mirror });
    toFrac(id, { left: s.left, top: s.top, w: r.w, h: r.h }); touched();
    repaint(id === 'picture' ? undefined : { free: id });
    guides(s.guides);
    const g = ed.ghosts[id]; g.classList.toggle('pe-bad', id !== 'picture' && st.rects.stuck.includes(id));
  }
  function onUp(ev) {
    if (!pointers.has(ev.pointerId)) return;
    pointers.delete(ev.pointerId);
    if (!gest) return;
    if (gest.kind === 'pinch' && pointers.size === 1) { const id = gest.id, orig = gest.orig; gest = null; finish(id, orig, 'size'); return; }
    if (pointers.size) return;
    const g = gest; gest = null;
    ed.root.classList.remove('pe-dragging'); guides([]);
    for (const x of Object.values(ed.ghosts)) x.classList.remove('pe-bad');
    if (g.kind === 'drag' && !g.moved) return;
    if (g.kind === 'drag' || g.kind === 'resize' || g.kind === 'pinch') finish(g.id, g.orig, g.kind === 'drag' ? 'move' : 'size');
  }
  function finish(id, orig, kind) {
    ed.root.classList.remove('pe-dragging');
    if (id === 'picture') { repaint(); bake(); return; }
    commit(id, () => putItem(id, orig), kind);
  }
  function guides(list) {
    const a = st.area, x = list.find((g) => 'x' in g), y = list.find((g) => 'y' in g);
    ed.gx.hidden = !x; ed.gy.hidden = !y;
    if (x) { ed.gx.style.left = x.x + 'px'; ed.gx.style.top = a.top + 'px'; ed.gx.style.height = a.h + 'px'; }
    if (y) { ed.gy.style.top = y.y + 'px'; ed.gy.style.left = a.left + 'px'; ed.gy.style.width = a.w + 'px'; }
  }
  function onKey(ev) {
    if (ev.key === 'Escape') { ev.preventDefault(); cancel(); return; }
    const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
    const g = ev.target.closest && ev.target.closest('.pe-item');
    if (!mv || !g) return;
    ev.preventDefault();
    const id = g.dataset.item; select(id);
    const r = rectFor(id), orig = snapItem(id);
    toFrac(id, { left: r.left + mv[0] * LIM.grid, top: r.top + mv[1] * LIM.grid, w: r.w, h: r.h }); touched();
    if (id === 'picture') repaint(); else commit(id, () => putItem(id, orig), 'move');
  }

  // THE PANEL'S PLACE: top or bottom, centred, or (a phone held sideways) between the two columns of controls -- whichever covers the least of the
  // controls (measured: the panel's real box against every shown control). "Move panel" flips it top / bottom afterwards.
  function placeBar() {
    if (!ed || !st.rects || !st.area) return;
    const bar = ed.bar, vw = st.area.vw;
    const boxes = ITEMS.map((id) => st.rects.items[id]).filter(Boolean).concat(st.keep);
    const lft = Math.max(0, ...boxes.filter((r) => r.left + r.w / 2 < vw / 2).map((r) => r.left + r.w));
    const rgt = Math.min(vw, ...boxes.filter((r) => r.left + r.w / 2 >= vw / 2).map((r) => r.left));
    const spans = [];
    if (rgt - lft - 16 >= 300) spans.push({ c: (lft + rgt) / 2, w: Math.min(580, rgt - lft - 16) });
    spans.push({ c: vw / 2, w: Math.min(vw - 16, 460) });
    const over = (a, b) => Math.max(0, Math.min(a.right, b.left + b.w) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.top + b.h) - Math.max(a.top, b.top));
    let best = null;
    for (const sp of spans) for (const dock of ['top', 'bottom']) {
      bar.style.width = sp.w + 'px'; bar.style.left = sp.c + 'px'; bar.dataset.dock = dock;
      const r = bar.getBoundingClientRect(), score = boxes.reduce((t, b) => t + over(r, b), 0);
      if (!best || score < best.score - 0.5) best = { sp, dock, score };
    }
    bar.style.width = best.sp.w + 'px'; bar.style.left = best.sp.c + 'px'; bar.dataset.dock = best.dock;
  }

  /* ---- open / close ---- */
  function open() {
    if (st.editing || !padOn()) return false;
    if (!ed) ed = build();
    st.editing = true; st.drafts = {}; st.changed = false; sel = null; gest = null; pointers.clear();
    ed.bar.dataset.dock = 'top'; ed.more.hidden = false; ed.msg.textContent = '';
    ed.root.hidden = false; body.dataset.padedit = '1';
    onEditing(true);
    refit();                      // -> apply(): the draft for this orientation, painted
    sync(); placeBar();
    try { ed.root.querySelector('[data-pe="done"]').focus({ preventScroll: true }); } catch (_e) { /* ignore */ }
    return true;
  }
  function close() {
    st.editing = false; st.drafts = {}; st.changed = false; sel = null; gest = null; pointers.clear();
    if (ed) { ed.root.hidden = true; ed.root.classList.remove('pe-dragging'); }
    delete body.dataset.padedit;
    refit();
    onEditing(false);
  }
  function done() {
    if (!st.editing) return;
    // nothing changed (no move, size, opacity, picture place or Reset): nothing is written, so a newer version's record stays; only a record no
    // version can read (it does not parse, or has no / an older v) is removed
    if (!st.changed) {
      const now = parseStore(read());
      if (now.from !== 'none' && now.from !== 'v1' && !now.newer) { try { if (storage) storage.removeItem(PAD_LAYOUT_KEY); } catch (_e) { /* ignore */ } }
      close(); return;
    }
    // the stored record is read again first: only the orientation(s) edited here are replaced (another tab's or the other orientation's layout stays)
    const fresh = parseStore(read());
    if (fresh.from === 'v1') st.store = fresh.store;
    // kept in memory exactly as written (rounded), so the layout drawn now is the one a reload draws
    for (const [o, d] of Object.entries(st.drafts)) st.store[o] = d && !d.std ? cleanLayout(storable(d)) : null;
    write(); close();
  }
  function cancel() { if (st.editing) close(); }

  /* ---- the shortcut: a long press on an empty spot of the page (beside the pad, not on a button, the picture or a panel) ---- */
  let lp = null;
  const lpStop = () => { if (lp) { clearTimeout(lp.timer); lp = null; } };
  doc.addEventListener('pointerdown', (ev) => {
    lpStop();
    if (ev.pointerType !== 'touch' || st.editing || !padOn() || blocked() || body.dataset.state !== 'ready') return;
    const t = ev.target;
    if (!t || !t.closest || t.closest('button, a, input, select, textarea, label, canvas, [role="dialog"], #top, .audiobar, #padEdit')) return;
    lp = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, timer: setTimeout(() => { lp = null; open(); }, LONG_MS) };
  }, true);
  doc.addEventListener('pointermove', (ev) => { if (lp && ev.pointerId === lp.id && Math.hypot(ev.clientX - lp.x, ev.clientY - lp.y) > 10) lpStop(); }, true);
  for (const t of ['pointerup', 'pointercancel']) doc.addEventListener(t, (ev) => { if (lp && ev.pointerId === lp.id) lpStop(); }, true);

  return {
    clear, apply, open, done, cancel, reset, select, picturePlace,
    setSize: (id, pct) => { setSize(id, pct / 100, true); }, setAll: (pct) => { setAll(pct / 100, true); }, setOpacity: (pct) => setOpacity(pct / 100),
    editing: () => st.editing,
    saveRow: () => placed.saveRow,
    state: () => ({ from: st.from, editing: st.editing, ori: st.ori, fit: st.fit, changed: st.changed, custom: body.dataset.padlayout === 'custom', store: JSON.parse(JSON.stringify(st.store)), draft: st.editing ? JSON.parse(JSON.stringify(draft() || null)) : null, area: st.area, rects: st.rects ? JSON.parse(JSON.stringify(st.rects)) : null, keep: st.keep, sel, writeOk: st.writeOk }),
  };
}
