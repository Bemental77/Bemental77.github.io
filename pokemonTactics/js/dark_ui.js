// pokemonTactics/js/dark_ui.js -- [darkui] OPTIONS > UI DARK everywhere in the picture (SoulGold's Battle/Bag UI DARK, carried to every screen).
// THE RULE. While a picture is drawn with DARK on, every pixel the UI's own pieces write -- the window ring and its fill (ui.drawWindow), the
// party-menu panels (ui.panel: chips, cells, buttons), the message box (helpers.drawMessage), and the letters drawn on them -- is marked "chrome";
// every picture blitted by anything else (Pokemon icons and sprites, item icons, the maps, the ROM bag screen) or a colour block drawn outside a
// UI piece (an HP bar, the selection ring) is marked "kept". At the end the chrome pixels that are not kept are recoloured once (remap): a grey is
// turned light-for-dark (the white fill a dark grey, the dark letters light, their light shadow dark), a light colour (the teal panels) darkened,
// and a strong dark colour (red letters) kept. Only whole-screen frames (240 x 160) are marked; an off-screen frame is not the picture.
// The bag screen keeps its own ROM dark art (bag_rom.js BAG_DARK_PAL), drawn as a kept picture.
// Pure ES module: no DOM, no clock, no storage.

import { Frame, SCREEN_W, SCREEN_H, UI_HOOK } from './frame.js';

const N = SCREEN_W * SCREEN_H;
const S = { on: false, depth: 0, chrome: new Uint8Array(N), kept: new Uint8Array(N) };
const whole = (f) => f.width === SCREEN_W && f.height === SCREEN_H;

/** one colour -> its dark-mode colour ([r,g,b]) */
const cache = new Map();
export function darkColour(r, g, b) {
  const k = (r << 16) | (g << 8) | b; let c = cache.get(k); if (c) return c;
  const L = 0.3 * r + 0.59 * g + 0.11 * b, sat = Math.max(r, g, b) - Math.min(r, g, b);
  if (sat < 40) { const v = Math.max(0, Math.min(255, Math.round(258 - L * 0.84))); c = [v, v, Math.min(255, v + 8)]; }
  else if (L > 140) c = [Math.round(r * 0.36), Math.round(g * 0.36), Math.round(b * 0.42)];
  else c = [r, g, b];
  cache.set(k, c); return c;
}

/** start a picture: DARK on or off; the marks cleared */
export function darkBegin(on) { S.on = !!on; S.depth = 0; if (S.on) { S.chrome.fill(0); S.kept.fill(0); } }
export const darkOn = () => S.on;
/** a UI piece's drawing function, wrapped: what it writes is chrome */
export function chrome(fn) {
  if (fn && fn.__dark) return fn;
  const w = function (...a) { if (!S.on) return fn.apply(this, a); S.depth++; try { return fn.apply(this, a); } finally { S.depth--; } };
  w.__dark = true; return w;
}
/** the finished picture (rgba, 240 x 160): its chrome recoloured in place */
export function darkFinish(rgba) {
  if (!S.on || !rgba || rgba.length !== N * 4) return rgba;
  for (let i = 0; i < N; i++) {
    if (!S.chrome[i] || S.kept[i]) continue;
    const o = i * 4, c = darkColour(rgba[o], rgba[o + 1], rgba[o + 2]); rgba[o] = c[0]; rgba[o + 1] = c[1]; rgba[o + 2] = c[2];
  }
  return rgba;
}

UI_HOOK.run = (fn) => { if (!S.on) return fn(); S.depth++; try { return fn(); } finally { S.depth--; } };
/** a kit's ui: its window ring and its panels are UI pieces (wrapped once) */
export function darkKit(u) { if (!u || u.__darkKit) return; for (const k of ['drawWindow', 'panel']) if (typeof u[k] === 'function') u[k] = chrome(u[k]); u.__darkKit = true; }

// the marks, on the drawing calls of the whole-screen frames
const P = Frame.prototype, rect0 = P.rect, blit0 = P.blit, roles0 = P.blitRoles;
const mark = (i, isChrome) => { if (isChrome) { S.chrome[i] = 1; S.kept[i] = 0; } else S.kept[i] = 1; };
P.rect = function (x0, y0, w, h, c) {
  rect0.call(this, x0, y0, w, h, c);
  if (!S.on || !whole(this)) return;
  x0 = Math.floor(x0); y0 = Math.floor(y0); w = Math.floor(w); h = Math.floor(h);
  const ch = S.depth > 0;
  for (let y = Math.max(0, y0); y < Math.min(SCREEN_H, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(SCREEN_W, x0 + w); x++) mark(y * SCREEN_W + x, ch);
};
P.blit = function (sw, sh, src, dx, dy) {
  blit0.call(this, sw, sh, src, dx, dy);
  if (!S.on || !whole(this)) return;
  dx = Math.floor(dx); dy = Math.floor(dy);
  const ch = S.depth > 0;
  for (let y = 0; y < sh; y++) { const Y = dy + y; if (Y < 0 || Y >= SCREEN_H) continue;
    for (let x = 0; x < sw; x++) { const X = dx + x; if (X < 0 || X >= SCREEN_W || src[(y * sw + x) * 4 + 3] === 0) continue; mark(Y * SCREEN_W + X, ch); } }
};
P.blitRoles = function (bm, dx, dy, fg, shadow) {
  roles0.call(this, bm, dx, dy, fg, shadow);
  if (!S.on || !whole(this) || S.depth === 0) return;               // letters outside a UI piece take the mark of what they are drawn on
  dx = Math.floor(dx); dy = Math.floor(dy);
  for (let y = 0; y < bm.height; y++) { const Y = dy + y; if (Y < 0 || Y >= SCREEN_H) continue;
    for (let x = 0; x < bm.width; x++) { const X = dx + x; if (X < 0 || X >= SCREEN_W || !bm.pixels[y * bm.width + x]) continue; mark(Y * SCREEN_W + X, true); } }
};
