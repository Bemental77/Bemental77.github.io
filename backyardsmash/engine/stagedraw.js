// engine/stagedraw.js - code-drawn art for every stage in stagedata.js (no image / font files, no ISO art). Owner: STAGES agent.
// DOM module (canvas), but nothing touches the DOM at import time.
//
// EXPORTS (contract):
//   drawStageBack(ctx, stage, cam, t, w, h)   sky + parallax layers + the world-plane backdrop (water, fences, stands...). Behind fighters.
//   drawStageFront(ctx, stage, cam, t, w, h)  solids + static platforms (one cached bitmap) + moving platforms at platRect(p, t)
//                                             + ledge glints + foreground weather. Nothing is drawn above a surface line
//                                             (surfaces are exactly at y), so calling it before OR after the fighters both look right.
//   makeThumb(stage, w=256, h=144)            fresh HTMLCanvasElement showing the whole stage layout (platforms/ledges emphasised)
// cam = { cx, cy, pxPerU, w, h, sx(x), sy(y) }; only cx, cy, pxPerU are read (screen x = w/2 + (x-cx)*pxPerU, screen y = h/2 - (y-cy)*pxPerU).
// EXTRA exports: warmStage(stage, w, h) (pre-build caches), clearStageCache(), stageArtIds.
//
// HOW IT IS CACHED (all keyed by stage id; sky also by canvas size):
//   sky    : screen-sized canvas (gradient, sun/moon, stars)                     - one drawImage
//   layers : 2-3 parallax silhouette bitmaps (own scale + follow factor)         - one cropped drawImage each
//   mid    : world-plane scenery bitmap (behind fighters)                        - one cropped drawImage
//   front  : solids + static platforms + their supports, 8 px per u               - one cropped drawImage
//   movers : one tiny sprite per moving platform                                 - one drawImage each
// Animated details (clouds, snow, leaves, crowd flicker, water...) are cheap vector draws, culled to the view.
// At most 3 stage caches are kept (LRU). makeThumb builds a small throw-away cache.
import { platRect, stageExtents } from './stagedata.js';

const TAU = Math.PI * 2;
const PPU1 = 1 / 0.16;            // px per u at zoom 1
const MAX_PX = 8192;

// ------------------------------------------------------------------------------------------------ small utils
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function rgb(c) { if (c[0] === '#') { if (c.length === 4) return [parseInt(c[1] + c[1], 16), parseInt(c[2] + c[2], 16), parseInt(c[3] + c[3], 16)]; return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; } return [128, 128, 128]; }
function hex(r, g, b) { const h = v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0'); return '#' + h(r) + h(g) + h(b); }
function mix(a, b, f) { const A = rgb(a), B = rgb(b); return hex(A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f); }
function shade(c, f) { return f >= 0 ? mix(c, '#ffffff', f) : mix(c, '#000000', -f); }
function rgba(c, a) { const [r, g, b] = rgb(c); return `rgba(${r},${g},${b},${a})`; }

function newCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }
function grad(g, x0, y0, x1, y1, stops) { const r = g.createLinearGradient(x0, y0, x1, y1); for (const s of stops) r.addColorStop(s[0], s[1]); return r; }
function vgrad(g, yTop, yBot, stops) { return grad(g, 0, yTop, 0, yBot, stops); }
function rgrad(g, x, y, r0, r1, stops) { const r = g.createRadialGradient(x, y, r0, x, y, r1); for (const s of stops) r.addColorStop(s[0], s[1]); return r; }
const fr = (g, x0, y0, x1, y1) => g.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
function circ(g, x, y, r) { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); }
function rrPath(g, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r); g.lineTo(x + w, y + h - r); g.arcTo(x + w, y + h, x + w - r, y + h, r); g.lineTo(x + r, y + h); g.arcTo(x, y + h, x, y + h - r, r); g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r); g.closePath(); }
function poly(g, pts, fill) { g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); if (fill) g.fillStyle = fill; g.fill(); }
// text in a y-up world transform: flips locally so glyphs are upright
function txt(g, s, x, y, size, fill, opt) {
  opt = opt || {};
  g.save(); g.translate(x, y); g.scale(1, -1); if (opt.rot) g.rotate(-opt.rot);
  g.font = `${opt.weight || 'bold'} ${size}px ${opt.font || 'Impact, "Arial Black", sans-serif'}`; g.textAlign = opt.align || 'center'; g.textBaseline = 'middle';
  if (opt.stroke) { g.lineWidth = opt.strokeW || size * 0.12; g.strokeStyle = opt.stroke; g.lineJoin = 'round'; g.strokeText(s, 0, 0); }
  g.fillStyle = fill; g.fillText(s, 0, 0); g.restore();
}

// ------------------------------------------------------------------------------------------------ shared scenery painters (world units, y up)
function cloud(g, x, y, s, col, a) {
  g.save(); g.globalAlpha = a == null ? 1 : a; g.fillStyle = col || '#fff'; g.beginPath();
  circ(g, x, y, 5 * s); circ(g, x + 6.5 * s, y + 2.4 * s, 6.5 * s); circ(g, x + 13.5 * s, y + 0.5 * s, 5.6 * s); circ(g, x + 19 * s, y - 0.6 * s, 4 * s); circ(g, x - 4.5 * s, y - 0.8 * s, 3.6 * s);
  g.fill(); g.fillRect(x - 6 * s, y - 4.6 * s, 29 * s, 3.6 * s); g.restore();
}
function hills(g, x0, x1, base, amp, wl, seed, fill, bottom) {
  const r = rng(seed), p1 = r() * TAU, p2 = r() * TAU, p3 = r() * TAU;
  g.beginPath(); g.moveTo(x0, bottom);
  for (let x = x0; x <= x1 + 4; x += 4) g.lineTo(x, base + amp * (0.55 * Math.sin(x / wl + p1) + 0.3 * Math.sin(x / (wl * 0.43) + p2) + 0.15 * Math.sin(x / (wl * 0.19) + p3)));
  g.lineTo(x1 + 4, bottom); g.closePath(); g.fillStyle = fill; g.fill();
}
function peaks(g, x0, x1, base, hMin, hMax, wMin, wMax, seed, fill, bottom, cap) {
  const r = rng(seed); let x = x0 - 20; g.beginPath(); g.moveTo(x, bottom); const tops = [];
  while (x < x1 + 20) { const w = wMin + r() * (wMax - wMin), h = hMin + r() * (hMax - hMin); g.lineTo(x + w / 2, base + h); tops.push([x + w / 2, base + h, w]); x += w; g.lineTo(x, base + r() * 3); }
  g.lineTo(x, bottom); g.closePath(); g.fillStyle = fill; g.fill();
  if (cap) { g.fillStyle = cap; for (const [px, py, w] of tops) { g.beginPath(); g.moveTo(px, py); g.lineTo(px - w * 0.17, py - w * 0.2); g.lineTo(px - w * 0.04, py - w * 0.15); g.lineTo(px + w * 0.05, py - w * 0.24); g.lineTo(px + w * 0.19, py - w * 0.2); g.closePath(); g.fill(); } }
}
function skyline(g, x0, x1, base, o, seed) {
  const r = rng(seed); let x = x0 - 10;
  while (x < x1 + 10) {
    const w = o.wMin + r() * (o.wMax - o.wMin), h = o.hMin + r() * (o.hMax - o.hMin);
    g.fillStyle = o.col; g.fillRect(x, o.bottom, w, base + h - o.bottom);
    if (o.edge) { g.fillStyle = o.edge; g.fillRect(x, base + h - 0.5, w, 0.5); g.fillRect(x + w - 0.6, o.bottom, 0.6, base + h - o.bottom); }
    const kind = r();
    if (kind < 0.18) { g.fillStyle = o.col; g.fillRect(x + w * 0.42, base + h, 0.5, 4 + r() * 6); if (o.blink) o.blink.push([x + w * 0.42 + 0.25, base + h + 5 + r() * 4]); }
    else if (kind < 0.32) { g.fillStyle = o.col; g.fillRect(x + w * 0.2, base + h, w * 0.6, 1.6); g.fillRect(x + w * 0.3, base + h + 1.6, w * 0.4, 1.4); }
    else if (kind < 0.42) { g.fillStyle = o.col; g.beginPath(); g.moveTo(x + w * 0.15, base + h); g.lineTo(x + w * 0.5, base + h + 3.5); g.lineTo(x + w * 0.85, base + h); g.fill(); }
    if (o.win) {
      g.fillStyle = o.win; const cw = o.cw || 2.2, ch = o.ch || 3.2;
      for (let yy = o.bottom + 2; yy < base + h - 2; yy += ch) for (let xx = x + 1.2; xx < x + w - 2; xx += cw) if (r() < o.winP) g.fillRect(xx, yy, cw * 0.55, ch * 0.5);
    }
    x += w + (o.gap == null ? 0 : o.gap) + r() * (o.gapRand || 0);
  }
}
function pine(g, x, base, h, w, col, snow) {
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const f = i / tiers, ty = base + h * (0.2 + f * 0.72), tw = w * (1 - f * 0.62), th = h * 0.36;
    g.fillStyle = col; poly(g, [x - tw / 2, ty, x, ty + th, x + tw / 2, ty], col);
    if (snow) { g.fillStyle = snow; poly(g, [x - tw * 0.3, ty + th * 0.5, x, ty + th, x + tw * 0.3, ty + th * 0.5, x + tw * 0.1, ty + th * 0.43, x - tw * 0.12, ty + th * 0.46], snow); }
  }
  g.fillStyle = shade(col, -0.45); g.fillRect(x - w * 0.05, base, w * 0.1, h * 0.25);
}
function roundTree(g, x, base, h, w, cols, seed) {
  const r = rng(seed);
  g.fillStyle = shade(cols[0], -0.5); g.fillRect(x - w * 0.07, base, w * 0.14, h * 0.45);
  for (let i = 0; i < 4; i++) { g.fillStyle = cols[i % cols.length]; g.beginPath(); circ(g, x + (r() - 0.5) * w * 0.45, base + h * (0.55 + r() * 0.3), w * (0.28 + r() * 0.14)); g.fill(); }
  g.fillStyle = cols[cols.length - 1]; g.beginPath(); circ(g, x - w * 0.12, base + h * 0.85, w * 0.14); g.fill();
}
function crowd(g, x0, x1, y0, y1, seed, pal, dens) {
  const r = rng(seed);
  for (let y = y0; y < y1; y += 1.7) for (let x = x0 + (Math.floor(y / 1.7) % 2) * 0.9; x < x1; x += 1.8) {
    if (r() > (dens || 0.8)) continue; g.fillStyle = pal[(r() * pal.length) | 0]; g.beginPath(); circ(g, x, y, 0.62); g.fill(); g.fillStyle = 'rgba(255,220,190,.9)'; g.beginPath(); circ(g, x, y + 0.95, 0.42); g.fill();
  }
}
function glow(g, x, y, r, col, a) { g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = rgrad(g, x, y, 0, r, [[0, rgba(col, a)], [0.4, rgba(col, a * 0.35)], [1, rgba(col, 0)]]); g.fillRect(x - r, y - r, 2 * r, 2 * r); g.restore(); }

// ------------------------------------------------------------------------------------------------ generic solid / platform painters
// o: { body:[[0,c],[1,c]] gradient top->bottom, band:[top,bottom] colours, bandH, lip, edge, tex(g,s,B), r (corner radius), wall (wall shade alpha), ledge: colour of the ledge cap }
function paintSolid(g, s, o) {
  const x0 = s.x0, x1 = s.x1, top = s.top, bottom = s.bottom, W = x1 - x0, H = top - bottom, r = o.r == null ? 1.8 : o.r;
  g.save();
  g.beginPath(); rrPath(g, x0, bottom, W, H, r); g.clip();
  g.fillStyle = vgrad(g, top, bottom, o.body); g.fillRect(x0, bottom, W, H);
  if (o.tex) o.tex(g, s);
  // wall shading (darker towards the outer vertical edges) + underside shade
  const ws = o.wall == null ? 0.42 : o.wall;
  g.fillStyle = grad(g, x0, 0, x0 + 5.5, 0, [[0, `rgba(0,0,0,${ws})`], [1, 'rgba(0,0,0,0)']]); g.fillRect(x0, bottom, 5.5, H);
  g.fillStyle = grad(g, x1, 0, x1 - 5.5, 0, [[0, `rgba(0,0,0,${ws})`], [1, 'rgba(0,0,0,0)']]); g.fillRect(x1 - 5.5, bottom, 5.5, H);
  g.fillStyle = vgrad(g, bottom + 8, bottom, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.5)']]); g.fillRect(x0, bottom, W, 8);
  // surface band + lip highlight
  const bh = o.bandH == null ? 2.6 : o.bandH;
  if (bh > 0) { g.fillStyle = vgrad(g, top, top - bh, [[0, o.band[0]], [1, o.band[1]]]); g.fillRect(x0, top - bh, W, bh); }
  if (o.bandEdge) o.bandEdge(g, s, bh);
  g.fillStyle = o.lip; g.fillRect(x0, top - 0.95, W, 0.95);
  g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x0, top - 0.35, W, 0.35);
  // ledge caps: bright bevel on the grabbable corners
  for (const side of ['L', 'R']) {
    if (!s['ledge' + side]) continue;
    const cx = side === 'L' ? x0 : x1, dir = side === 'L' ? 1 : -1;
    g.fillStyle = o.ledge || '#fff7c8'; g.beginPath(); g.moveTo(cx, top); g.lineTo(cx + dir * 5.5, top); g.lineTo(cx + dir * 2.4, top - 1.8); g.lineTo(cx + dir * 1.0, top - 6.5); g.lineTo(cx, top - 6.5); g.closePath(); g.globalAlpha = 0.85; g.fill(); g.globalAlpha = 1;
    g.fillStyle = vgrad(g, top - 6.5, top - 15, [[0, 'rgba(0,0,0,.38)'], [1, 'rgba(0,0,0,0)']]); g.fillRect(side === 'L' ? x0 : x1 - 2.4, top - 15, 2.4, 8.5);
  }
  g.restore();
  // dark outline hugging the whole block (this is the "stage edge")
  g.save(); g.lineWidth = 0.62; g.strokeStyle = o.edge || 'rgba(8,6,20,.85)'; g.beginPath(); rrPath(g, x0 + 0.31, bottom + 0.31, W - 0.62, H - 0.62, r); g.stroke(); g.restore();
  if (o.after) o.after(g, s);
}
// o: { th, top, bot, edge, hi, grain(g,x0,x1,y,th), support(g,x0,x1,y,th), cap }
function paintPlat(g, x0, x1, y, o) {
  const th = o.th || 1.9, W = x1 - x0;
  if (o.support) o.support(g, x0, x1, y, th);
  g.save(); g.beginPath(); rrPath(g, x0, y - th, W, th, Math.min(0.8, th / 2)); g.clip();
  g.fillStyle = vgrad(g, y, y - th, [[0, o.top], [1, o.bot]]); g.fillRect(x0, y - th, W, th);
  if (o.grain) o.grain(g, x0, x1, y, th);
  g.fillStyle = o.hi || 'rgba(255,255,255,.7)'; g.fillRect(x0, y - 0.55, W, 0.55);
  g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x0, y - th, W, 0.45);
  g.restore();
  g.save(); g.lineWidth = 0.4; g.strokeStyle = o.edge || 'rgba(10,8,20,.85)'; g.beginPath(); rrPath(g, x0 + 0.2, y - th + 0.2, W - 0.4, th - 0.4, Math.min(0.8, th / 2)); g.stroke(); g.restore();
  if (o.cap) { g.fillStyle = o.cap; fr(g, x0 + 0.3, y - 0.35, x0 + 1.6, y); fr(g, x1 - 1.6, y - 0.35, x1 - 0.3, y); }
}

// ================================================================================================ ART DEFINITIONS
// Each art: { sky(g,w,h,st), skyAnim?(ctx,t,w,h), layers:[{p,base,g,y0,y1,floor,paint(g,x0,x1,y0,y1),anim?(g,t,V)}], mid:{bounds,R,paint(g,B)}, back?(g,t,V), midAnim?(g,t,V),
//           solid(g,s,st), plat(g,x0,x1,y,p,st), front?(g,st,B), over?(g,t,V), frontExtra? {y0} }
// Layer: screen scale S = base * (pxPerU/4)^g ; follow factor p: screen centre shows layer coordinate cam*p.
const ART = {};
// ---------------------------------------------------------------------------------------------- BACKYARD (sunny day)
const WOOD_PLAT = {
  th: 2.0, top: '#eab27a', bot: '#a76f38', hi: 'rgba(255,240,205,.9)', cap: '#6a4020',
  grain(g, x0, x1, y, th) { g.fillStyle = 'rgba(70,35,10,.28)'; for (let x = x0 + 5; x < x1 - 2; x += 5.5) g.fillRect(x, y - th, 0.3, th); g.fillStyle = 'rgba(70,35,10,.18)'; g.fillRect(x0, y - th * 0.55, x1 - x0, 0.25); },
  support(g, x0, x1, y, th) {
    const cx = (x0 + x1) / 2, W = x1 - x0;
    g.fillStyle = 'rgba(70,40,18,.92)'; poly(g, [cx - W * 0.3, y - th, cx + W * 0.3, y - th, cx + W * 0.13, y - th - 4.8, cx - W * 0.13, y - th - 4.8]);
    g.fillStyle = 'rgba(40,22,8,.9)'; fr(g, cx - W * 0.13, y - th - 5.6, cx + W * 0.13, y - th - 4.6);
    g.fillStyle = 'rgba(255,230,180,.25)'; fr(g, cx - W * 0.3, y - th - 0.5, cx + W * 0.3, y - th);
  },
};
ART.backyard = {
  sky(g, w, h) {
    g.fillStyle = grad(g, 0, 0, 0, h, [[0, '#2f8fe8'], [0.45, '#7cc4fb'], [0.8, '#c9ebff'], [1, '#effaff']]); g.fillRect(0, 0, w, h);
    const sx = w * 0.82, sy = h * 0.2; g.fillStyle = rgrad(g, sx, sy, 0, h * 0.5, [[0, 'rgba(255,248,200,.95)'], [0.12, 'rgba(255,240,170,.55)'], [1, 'rgba(255,240,170,0)']]); g.fillRect(0, 0, w, h);
    g.fillStyle = '#fffbe0'; g.beginPath(); g.arc(sx, sy, h * 0.045, 0, TAU); g.fill();
  },
  layers: [
    { p: 0.10, base: 2.6, g: 0.3, y0: -50, y1: 55, floor: '#9fd8b8',
      paint(g, x0, x1, y0, y1, r) {
        hills(g, x0, x1, 10, 13, 70, 11, '#c3e8d8', y0); hills(g, x0, x1, 1, 10, 42, 12, '#9fd8b8', y0);
        for (let x = x0 + 20; x < x1; x += 55 + r() * 60) { const hy = 3 + r() * 5; g.fillStyle = '#f4ead8'; fr(g, x, hy, x + 11, hy + 7); poly(g, [x - 1.5, hy + 7, x + 5.5, hy + 12.5, x + 12.5, hy + 7], '#d86a5a'); g.fillStyle = '#7ab0d8'; fr(g, x + 2, hy + 2, x + 4.4, hy + 5); fr(g, x + 6.6, hy + 2, x + 9, hy + 5); }
      },
      anim(g, t, V) { for (let i = 0; i < 7; i++) { const sp = 0.012 + (i % 3) * 0.006, span = 760, x = ((i * 190 + t * sp * 6) % span) - span / 2; cloud(g, x + (i * 71 % 40), 30 + (i * 13) % 22, 1.1 + (i % 3) * 0.35, '#ffffff', 0.92); } } },
    { p: 0.28, base: 3.4, g: 0.65, y0: -70, y1: 70, floor: '#4a9a50',
      paint(g, x0, x1, y0, y1, r) {
        g.fillStyle = vgrad(g, 6, y0, [[0, '#62b45a'], [1, '#3f8f45']]); g.fillRect(x0, y0, x1 - x0, 6 - y0);
        const cols = ['#2f7d3a', '#3f9847', '#56b255'];
        for (let x = x0; x < x1; x += 11 + r() * 16) {
          if (r() < 0.2) { const hy = 3, c = ['#e9d9b8', '#cfe3ef', '#f1c9b8'][(r() * 3) | 0]; g.fillStyle = c; fr(g, x, hy, x + 24, hy + 14); poly(g, [x - 2.5, hy + 14, x + 12, hy + 24, x + 26.5, hy + 14], ['#b8473a', '#4d6a98', '#7a5a8a'][(r() * 3) | 0]); g.fillStyle = '#5b86b0'; fr(g, x + 3, hy + 6, x + 8, hy + 11); fr(g, x + 16, hy + 6, x + 21, hy + 11); g.fillStyle = '#7a4a2a'; fr(g, x + 10.5, hy, x + 13.5, hy + 8); x += 20; }
          else roundTree(g, x, 3, 26 + r() * 20, 15 + r() * 10, cols, (r() * 1e6) | 0);
        }
        g.fillStyle = vgrad(g, 6, -2, [[0, 'rgba(255,255,255,.18)'], [1, 'rgba(255,255,255,0)']]); g.fillRect(x0, -2, x1 - x0, 8);
      } },
  ],
  mid: {
    bounds: { x0: -236, x1: 236, y0: -150, y1: 104 }, R: 5.6,
    paint(g, B, r) {
      // back lawn
      g.fillStyle = vgrad(g, -27, B.y0, [[0, '#6cc24b'], [0.25, '#4a9f3a'], [1, '#2f7a2f']]); g.fillRect(B.x0, B.y0, B.x1 - B.x0, -27 - B.y0);
      g.strokeStyle = 'rgba(160,230,110,.45)'; g.lineWidth = 0.3; g.beginPath(); for (let i = 0; i < 700; i++) { const x = B.x0 + r() * (B.x1 - B.x0), y = B.y0 + r() * (-27 - B.y0); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 1.2, y + 1.2 + r() * 1.2); } g.stroke();
      // fence
      for (const rail of [[-22.5, -21], [-13, -11.5]]) { g.fillStyle = '#cdb892'; fr(g, B.x0, rail[0], B.x1, rail[1]); g.fillStyle = 'rgba(0,0,0,.18)'; fr(g, B.x0, rail[0], B.x1, rail[0] + 0.4); }
      for (let x = B.x0; x < B.x1; x += 4.3) {
        const tone = 0.04 * ((x * 13 | 0) % 5);
        g.fillStyle = mix('#f1e5c8', '#d6c29a', tone * 5); fr(g, x, -28, x + 3.5, -7.5); poly(g, [x, -7.5, x + 1.75, -5.4, x + 3.5, -7.5], g.fillStyle);
        g.fillStyle = 'rgba(0,0,0,.14)'; fr(g, x + 2.8, -28, x + 3.5, -7.5);
      }
      g.fillStyle = vgrad(g, -27, -35, [[0, 'rgba(30,70,20,.0)'], [1, 'rgba(30,70,20,.45)']]); g.fillRect(B.x0, -35, B.x1 - B.x0, 8);
      // bushes + flowers along the fence base
      for (let x = B.x0 + 6; x < B.x1; x += 12 + r() * 20) { const c = ['#2f8a3a', '#3d9d45', '#4fb04f'][(r() * 3) | 0]; g.fillStyle = c; g.beginPath(); circ(g, x, -26, 4.5 + r() * 2.4); circ(g, x + 4.5, -27, 3.3 + r() * 1.5); g.fill(); }
      for (let i = 0; i < 90; i++) { const x = B.x0 + r() * (B.x1 - B.x0), y = -30 - r() * 9; g.fillStyle = ['#ff6b8b', '#ffd23c', '#ffffff', '#9a7bff'][(r() * 4) | 0]; g.beginPath(); circ(g, x, y, 0.55); g.fill(); }
      // big oak (left)
      const tx = -122;
      g.fillStyle = vgrad(g, 40, -30, [[0, '#7a4f2a'], [1, '#5a3819']]); poly(g, [tx - 6.5, -30, tx - 4, 20, tx - 5, 44, tx + 5, 44, tx + 4, 20, tx + 7, -30]);
      g.strokeStyle = 'rgba(30,15,5,.35)'; g.lineWidth = 0.35; g.beginPath(); for (let i = 0; i < 9; i++) { const xx = tx - 4 + i, y0 = -28 + r() * 10; g.moveTo(xx, y0); g.lineTo(xx + (r() - 0.5) * 1.2, y0 + 20 + r() * 20); } g.stroke();
      g.fillStyle = '#6a4423'; poly(g, [tx + 2, 28, tx + 22, 40, tx + 22, 43, tx + 1, 34]); poly(g, [tx - 2, 33, tx - 20, 46, tx - 20, 49, tx - 3, 40]);
      const cc = ['#1f6e2b', '#2f8a36', '#46a843', '#69c654'];
      for (let i = 0; i < 46; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 30; g.fillStyle = cc[(r() * 3) | 0]; g.beginPath(); circ(g, tx + Math.cos(a) * d * 1.15, 62 + Math.sin(a) * d * 0.72, 6 + r() * 6); g.fill(); }
      for (let i = 0; i < 40; i++) { const a = r() * Math.PI, d = Math.sqrt(r()) * 28; g.fillStyle = cc[3]; g.beginPath(); circ(g, tx + Math.cos(a) * d * 1.1 - 3, 66 + Math.sin(a) * d * 0.6, 2.6 + r() * 3.6); g.fill(); }
      g.fillStyle = '#b87a40'; fr(g, tx + 4.5, 20, tx + 11, 27); poly(g, [tx + 3.6, 27, tx + 7.75, 31, tx + 11.9, 27], '#8a3f2a'); g.fillStyle = '#2a1608'; g.beginPath(); circ(g, tx + 7.75, 23.5, 1.3); g.fill();
      // swing frame (right)
      const sx = 118;
      g.strokeStyle = '#4a5666'; g.lineWidth = 1.5; g.lineCap = 'round'; g.beginPath(); g.moveTo(sx - 16, -28); g.lineTo(sx - 6, 8); g.lineTo(sx + 4, -28); g.moveTo(sx + 16 + 4, -28); g.lineTo(sx + 6 + 4, 8); g.lineTo(sx - 4 + 4, -28); g.moveTo(sx - 6, 8); g.lineTo(sx + 10, 8); g.stroke();
      g.strokeStyle = '#7a8aa0'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(sx - 5.5, 8.7); g.lineTo(sx + 9.5, 8.7); g.stroke();
      // slide + sandbox
      g.fillStyle = '#e6cf8a'; fr(g, 62, -33, 100, -28); g.fillStyle = '#c3a85c'; fr(g, 62, -33, 100, -32);
    },
  },
  midAnim(g, t, V) {
    const sx = 118; // swing seats
    for (let i = 0; i < 2; i++) {
      const a = Math.sin(t * 0.04 + i * 1.7) * 0.34, ox = sx - 2 + i * 8 + 1, px = ox + Math.sin(a) * 15, py = 8 - Math.cos(a) * 15;
      g.strokeStyle = '#3a3a44'; g.lineWidth = 0.28; g.beginPath(); g.moveTo(ox - 1, 8); g.lineTo(px - 1.6, py); g.moveTo(ox + 1, 8); g.lineTo(px + 1.6, py); g.stroke();
      g.fillStyle = '#e2503c'; fr(g, px - 2.6, py - 0.9, px + 2.6, py + 0.2);
    }
    for (let i = 0; i < 7; i++) { // falling oak leaves
      const ph = ((t * 0.35 + i * 140) % 520) / 520, lx = -122 + Math.sin(ph * 9 + i) * 9 + ph * 50 * (0.5 + (i % 3) * 0.3) - 12, ly = 58 - ph * 100;
      g.save(); g.translate(lx, ly); g.rotate(ph * 11 + i); g.fillStyle = i % 2 ? '#5fb84a' : '#c8b43c'; g.beginPath(); g.ellipse(0, 0, 1.3, 0.7, 0, 0, TAU); g.fill(); g.restore();
    }
    for (let i = 0; i < 2; i++) { // butterflies
      const bx = -30 + i * 80 + Math.sin(t * 0.013 + i * 3) * 38, by = 20 + i * 12 + Math.sin(t * 0.021 + i) * 6, fl = Math.abs(Math.sin(t * 0.38 + i)) * 1.5 + 0.2;
      g.fillStyle = i ? '#ffb347' : '#ff7fb0'; g.beginPath(); g.ellipse(bx - 0.6, by, fl, 1.1, -0.3, 0, TAU); g.ellipse(bx + 0.6, by, fl, 1.1, 0.3, 0, TAU); g.fill();
    }
  },
  solid(g, s) {
    paintSolid(g, s, {
      body: [[0, '#9a6636'], [0.45, '#774a26'], [1, '#4c2d17']], band: ['#7fdc4c', '#47a038'], bandH: 3.3, lip: '#d4ff9a', ledge: '#ffffd0',
      tex(g, s) {
        const r = rng(hash(s.id) + 5); g.fillStyle = 'rgba(40,20,5,.25)'; for (let i = 0; i < 60; i++) { g.beginPath(); g.ellipse(s.x0 + r() * (s.x1 - s.x0), s.bottom + r() * (s.top - s.bottom - 4), 0.8 + r() * 1.8, 0.5 + r() * 1.0, 0, 0, TAU); g.fill(); }
        g.fillStyle = 'rgba(255,220,170,.22)'; for (let i = 0; i < 40; i++) { g.beginPath(); g.ellipse(s.x0 + r() * (s.x1 - s.x0), s.bottom + r() * (s.top - s.bottom - 4), 0.5 + r() * 1.2, 0.35 + r() * 0.6, 0, 0, TAU); g.fill(); }
        g.strokeStyle = 'rgba(40,20,5,.2)'; g.lineWidth = 0.35; for (let k = 0; k < 3; k++) { g.beginPath(); const yy = s.top - 8 - k * 9; g.moveTo(s.x0, yy); for (let x = s.x0; x <= s.x1; x += 4) g.lineTo(x, yy + Math.sin(x * 0.4 + k) * 0.7); g.stroke(); }
      },
      bandEdge(g, s, bh) { const r = rng(7); g.fillStyle = '#47a038'; for (let x = s.x0; x < s.x1; x += 1.4) { const d = 0.8 + r() * 1.5; poly(g, [x, s.top - bh, x + 0.7, s.top - bh - d, x + 1.4, s.top - bh]); } },
      after(g, s) { const r = rng(21); g.strokeStyle = '#5d3a1c'; g.lineWidth = 0.45; g.lineCap = 'round'; for (let i = 0; i < 14; i++) { const x = s.x0 + 5 + r() * (s.x1 - s.x0 - 10), l = 2 + r() * 4; g.beginPath(); g.moveTo(x, s.bottom + 0.2); g.quadraticCurveTo(x + (r() - 0.5) * 3, s.bottom - l * 0.6, x + (r() - 0.5) * 3, s.bottom - l); g.stroke(); } },
    });
  },
  plat(g, x0, x1, y, p) { paintPlat(g, x0, x1, y, WOOD_PLAT); },
  frontY0: -42,
};
// ---------------------------------------------------------------------------------------------- END ZONE (night stadium)
const flick = (a, b) => { let h = Math.imul(a + 374761393, 668265263) ^ Math.imul(b + 1274126177, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
ART.endzone = {
  sky(g, w, h) {
    g.fillStyle = grad(g, 0, 0, 0, h, [[0, '#03061a'], [0.5, '#0b1745'], [0.85, '#1e3270'], [1, '#2c4690']]); g.fillRect(0, 0, w, h);
    const r = rng(99); for (let i = 0; i < 160; i++) { const y = r() * h * 0.62; g.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.6})`; g.fillRect(r() * w, y, r() < 0.15 ? 2 : 1, r() < 0.15 ? 2 : 1); }
    g.fillStyle = rgrad(g, w * 0.5, h * 0.95, 0, h * 0.7, [[0, 'rgba(255,240,200,.42)'], [1, 'rgba(255,240,200,0)']]); g.fillRect(0, 0, w, h);
  },
  layers: [
    { p: 0.08, base: 3.0, g: 0.35, y0: -60, y1: 92, floor: '#0a1030',
      paint(g, x0, x1, y0, y1, r) {
        g.fillStyle = vgrad(g, 50, y0, [[0, '#1b2a5e'], [0.4, '#101a44'], [1, '#0a1030']]); g.fillRect(x0, y0, x1 - x0, 50 - y0);
        crowd(g, x0, x1, 6, 44, 5, ['#2f4486', '#4a3a86', '#8a3a50', '#3a7488', '#aab0cc', '#caa860'], 0.72);
        g.fillStyle = 'rgba(5,8,28,.5)'; for (let y = 12; y < 46; y += 8) g.fillRect(x0, y, x1 - x0, 0.8);
        g.fillStyle = '#44579c'; g.fillRect(x0, 47, x1 - x0, 3.2); g.fillStyle = '#7f95d8'; g.fillRect(x0, 49.4, x1 - x0, 0.8);
        for (let i = -4; i <= 4; i++) { const x = i * 135 + 40; g.fillStyle = '#20284c'; g.fillRect(x - 1, 48, 2, 34); g.fillStyle = '#10163a'; g.fillRect(x - 9, 80, 18, 10); g.fillStyle = '#fff6d0'; for (let a = 0; a < 3; a++) for (let b = 0; b < 6; b++) { g.beginPath(); g.arc(x - 7.2 + b * 2.9, 82 + a * 3, 1, 0, TAU); g.fill(); } }
      },
      anim(g, t, V) { for (let i = -4; i <= 4; i++) { const x = i * 135 + 40, k = 0.85 + 0.15 * Math.sin(t * 0.05 + i * 2.1); glow(g, x, 84, 52 * k, '#fff2c0', 0.55); } } },
    { p: 0.28, base: 3.6, g: 0.6, y0: -70, y1: 54, floor: '#0c1230',
      paint(g, x0, x1, y0, y1, r) {
        g.fillStyle = vgrad(g, 44, y0, [[0, '#17225a'], [0.5, '#0f1840'], [1, '#0a1030']]); g.fillRect(x0, y0, x1 - x0, 44 - y0);
        crowd(g, x0, x1, 4, 40, 17, ['#e04848', '#f4f4f4', '#3a6ee0', '#ffd23c', '#58d08a', '#f08a3a', '#8a5ae0'], 0.9);
        g.fillStyle = 'rgba(8,12,40,.34)'; g.fillRect(x0, 4, x1 - x0, 38);
        g.fillStyle = 'rgba(4,6,22,.55)'; for (let y = 9; y < 42; y += 6.4) g.fillRect(x0, y, x1 - x0, 0.9);
        g.fillStyle = '#0a1030'; g.fillRect(x0, 42, x1 - x0, 12); g.fillStyle = '#394b92'; g.fillRect(x0, 41.6, x1 - x0, 0.9);
        g.strokeStyle = 'rgba(110,130,215,.4)'; g.lineWidth = 0.4; g.beginPath(); for (let x = Math.floor(x0 / 14) * 14; x < x1; x += 14) { g.moveTo(x, 42); g.lineTo(x + 7, 54); g.moveTo(x + 14, 42); g.lineTo(x + 7, 54); } g.stroke();
        g.fillStyle = '#fff0c0'; for (let x = Math.floor(x0 / 7) * 7; x < x1; x += 7) { g.beginPath(); g.arc(x + 3.5, 43.1, 0.55, 0, TAU); g.fill(); }
        g.fillStyle = vgrad(g, 6, y0, [[0, 'rgba(8,12,40,0)'], [1, 'rgba(8,12,40,.9)']]); g.fillRect(x0, y0, x1 - x0, 6 - y0);
        const pal = ['#d03a3a', '#f4f4f4', '#2f5ad0', '#ffd23c']; for (let x = x0, i = 0; x < x1; x += 26, i++) { g.fillStyle = pal[i & 3]; g.fillRect(x, -10, 24, 8); g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x, -10, 24, 1.6); }
        g.fillStyle = '#d8dff5'; g.fillRect(x0, -2, x1 - x0, 1.2);
      },
      anim(g, t, V) { // camera flashes
        for (let k = 0; k < 16; k++) { const ph = Math.floor(t / 4 + k * 7), f = flick(ph, k); if (f < 0.3) { const x = V.x0 + flick(ph, k + 50) * (V.x1 - V.x0), y = 6 + flick(ph, k + 90) * 34, a = 1 - ((t % 4) / 4); glow(g, x, y, 5 + f * 6, '#ffffff', 0.9 * a); } }
      } },
  ],
  mid: {
    bounds: { x0: -236, x1: 236, y0: -150, y1: 100 }, R: 5.6,
    paint(g, B, r) {
      g.fillStyle = vgrad(g, -2, B.y0, [[0, '#18244f'], [0.4, '#0f1a3e'], [1, '#080e26']]); g.fillRect(B.x0, B.y0, B.x1 - B.x0, -2 - B.y0);
      g.fillStyle = '#d6def5'; g.fillRect(B.x0, -3, B.x1 - B.x0, 1.4); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(B.x0, -4.6, B.x1 - B.x0, 1.6);
      const cols = ['#c0392b', '#f1f1f1', '#2c5ad0', '#f2c230'];
      for (const rowY of [-18, -48]) for (let x = B.x0, i = 0; x < B.x1; x += 34, i++) {
        g.fillStyle = '#05091d'; g.fillRect(x + 1, rowY - 1, 32, 13); g.fillStyle = cols[(i + (rowY < -30 ? 2 : 0)) & 3]; g.fillRect(x + 1.8, rowY - 0.2, 30.4, 11.4);
        g.fillStyle = 'rgba(0,0,0,.22)'; for (let k = 0; k < 6; k++) g.fillRect(x + 3 + k * 5, rowY + 2, 2.4, 7); g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x + 1.8, rowY + 10, 30.4, 1.2);
      }
      g.fillStyle = 'rgba(6,10,32,.52)'; g.fillRect(B.x0, B.y0, B.x1 - B.x0, -2.5 - B.y0);
      for (const gx of [-124, 124]) { // goal posts
        g.fillStyle = '#c93a2a'; g.fillRect(gx - 2, -3, 4, 9); g.fillStyle = '#ffd23c'; g.fillRect(gx - 0.7, 5, 1.4, 12); g.fillRect(gx - 9, 16, 18, 1.3); g.fillRect(gx - 9.6, 16, 1.2, 28); g.fillRect(gx + 8.4, 16, 1.2, 28);
        g.fillStyle = '#fff6b0'; g.fillRect(gx - 0.2, 5, 0.4, 12); g.fillRect(gx - 9.1, 17, 0.4, 27); g.fillRect(gx + 8.9, 17, 0.4, 27);
      }
    },
  },
  solid(g, s) {
    paintSolid(g, s, {
      body: [[0, '#2a6a38'], [0.2, '#1d4a2b'], [1, '#0e2417']], band: ['#46c25a', '#2f8f43'], bandH: 3.4, lip: '#d8ffd8', ledge: '#ffffff',
      tex(g, s) {
        g.fillStyle = '#e8eef8'; g.fillRect(s.x0, s.top - 6.2, s.x1 - s.x0, 0.55);
        const cols = ['#c0392b', '#f2f2f2', '#2c5ad0', '#f2c230'];
        for (let x = s.x0 + 2, i = 0; x < s.x1 - 6; x += 11, i++) { g.fillStyle = '#05091d'; g.fillRect(x, s.bottom + 5, 10, 9); g.fillStyle = cols[i & 3]; g.fillRect(x + 0.6, s.bottom + 5.6, 8.8, 7.8); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + 0.6, s.bottom + 5.6, 8.8, 2); }
        g.fillStyle = 'rgba(255,255,255,.07)'; for (let x = s.x0; x < s.x1; x += 20) g.fillRect(x, s.bottom, 10, s.top - s.bottom);
      },
      bandEdge(g, s, bh) {
        g.fillStyle = 'rgba(255,255,255,.10)'; for (let x = s.x0, i = 0; x < s.x1; x += 10, i++) if (i & 1) g.fillRect(x, s.top - bh, 10, bh);
        g.fillStyle = 'rgba(205,50,42,.78)'; g.fillRect(s.x0, s.top - bh, 16, bh); g.fillStyle = 'rgba(40,90,220,.78)'; g.fillRect(s.x1 - 16, s.top - bh, 16, bh);
        g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(s.x0 + 16, s.top - bh, 0.7, bh); g.fillRect(s.x1 - 16.7, s.top - bh, 0.7, bh);
        for (let x = s.x0 + 26; x < s.x1 - 22; x += 10) { g.fillRect(x - 0.25, s.top - bh + 0.2, 0.5, bh - 1.2); }
      },
    });
  },
  plat() {},
  skyAnim(ctx, t, w, h) { const r = rng(4242); for (let i = 0; i < 26; i++) { const x = r() * w, y = r() * h * 0.6, k = 0.4 + 0.6 * Math.abs(Math.sin(t * (0.02 + r() * 0.03) + i)); ctx.fillStyle = `rgba(255,255,255,${0.35 * k})`; ctx.fillRect(x, y, 2, 2); } },
};
// ---------------------------------------------------------------------------------------------- TREEHOUSE (leafy, warm light)
const ROPE_PLAT = {
  th: 2.0, top: '#e8ad66', bot: '#a06a34', hi: 'rgba(255,238,196,.92)', cap: '#5a3a1a',
  grain(g, x0, x1, y, th) { g.fillStyle = 'rgba(70,35,10,.3)'; for (let x = x0 + 4.5; x < x1 - 2; x += 4.5) g.fillRect(x, y - th, 0.28, th); },
  support(g, x0, x1, y, th) {
    for (const x of [x0 + 2.6, x1 - 2.6]) {
      g.strokeStyle = grad(g, 0, y, 0, y + 15, [[0, 'rgba(226,196,130,.95)'], [1, 'rgba(226,196,130,0)']]); g.lineWidth = 0.55; g.beginPath(); g.moveTo(x - 0.35, y); g.lineTo(x - 0.35, y + 15); g.moveTo(x + 0.35, y); g.lineTo(x + 0.35, y + 15); g.stroke();
      g.fillStyle = '#c9a25c'; g.beginPath(); g.arc(x, y + 0.6, 0.9, 0, TAU); g.fill();
    }
    g.fillStyle = 'rgba(60,34,14,.85)'; const cx = (x0 + x1) / 2; poly(g, [cx - 5, y - th, cx + 5, y - th, cx + 2.5, y - th - 3.4, cx - 2.5, y - th - 3.4]);
  },
};
ART.treehouse = {
  sky(g, w, h) {
    g.fillStyle = grad(g, 0, 0, 0, h, [[0, '#14543f'], [0.4, '#2f8f58'], [0.75, '#9ed67e'], [1, '#e9f6b4']]); g.fillRect(0, 0, w, h);
    g.fillStyle = rgrad(g, w * 0.55, h * 0.18, 0, h * 0.7, [[0, 'rgba(255,250,190,.75)'], [0.3, 'rgba(255,240,150,.28)'], [1, 'rgba(255,240,150,0)']]); g.fillRect(0, 0, w, h);
  },
  layers: [
    { p: 0.08, base: 2.8, g: 0.3, y0: -50, y1: 72, floor: '#2a8458',
      paint(g, x0, x1, y0, y1, r) {
        const tones = ['#6fc58a', '#4fae76', '#3a9a68', '#2a8458'];
        for (let k = 0; k < 4; k++) { g.fillStyle = tones[k]; g.beginPath(); for (let x = x0; x < x1 + 12; x += 6 + r() * 6) circ(g, x, 36 - k * 12 + Math.sin(x * 0.07 + k * 2) * 6, 11 + r() * 9); g.fill(); g.fillRect(x0, y0, x1 - x0, 26 - k * 12 - y0 + 4); }
      } },
    { p: 0.3, base: 3.4, g: 0.6, y0: -70, y1: 96, floor: '#1d5a37',
      paint(g, x0, x1, y0, y1, r) {
        g.fillStyle = '#1d5a37'; g.fillRect(x0, y0, x1 - x0, 10 - y0);
        for (let x = x0 + 10; x < x1; x += 42 + r() * 38) {
          const tw = 6 + r() * 6; g.fillStyle = grad(g, x - tw, 0, x + tw, 0, [[0, '#26331f'], [0.5, '#4a5a34'], [1, '#26331f']]); g.fillRect(x - tw, y0, tw * 2, 90 - y0);
          g.fillStyle = 'rgba(110,200,90,.5)'; for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(x - tw + r() * tw * 2, r() * 70, 1.4, 3 + r() * 5, 0, 0, TAU); g.fill(); }
          const cc = ['#1f6e36', '#2f8a3c', '#49a84c']; for (let i = 0; i < 7; i++) { g.fillStyle = cc[i % 3]; g.beginPath(); circ(g, x + (r() - 0.5) * 30, 80 + r() * 12, 7 + r() * 7); g.fill(); }
          g.strokeStyle = '#2f9a3c'; g.lineWidth = 0.5; for (let i = 0; i < 4; i++) { const vx = x + (r() - 0.5) * 26; g.beginPath(); g.moveTo(vx, 76); g.lineTo(vx + (r() - 0.5) * 3, 76 - 8 - r() * 22); g.stroke(); }
        }
        g.fillStyle = vgrad(g, 20, y0, [[0, 'rgba(160,230,130,.0)'], [1, 'rgba(20,70,40,.55)']]); g.fillRect(x0, y0, x1 - x0, 20 - y0);
      } },
  ],
  mid: {
    bounds: { x0: -236, x1: 236, y0: -150, y1: 150 }, R: 5.6,
    paint(g, B, r) {
      g.fillStyle = vgrad(g, 150, 88, [[0, '#0f3a1e'], [1, 'rgba(19,74,38,0)']]); g.fillRect(B.x0, 88, B.x1 - B.x0, 62);
      // central trunk
      g.fillStyle = grad(g, -22, 0, 22, 0, [[0, '#35200f'], [0.45, '#66411f'], [0.8, '#4d3016'], [1, '#2e1b0c']]);
      poly(g, [-30, B.y0, -22, -80, -16, -20, -12.5, 30, -9.5, 70, -8.5, 106, 8.5, 106, 9.5, 70, 12.5, 30, 16, -20, 22, -80, 30, B.y0]);
      g.strokeStyle = 'rgba(25,12,4,.45)'; g.lineWidth = 0.45; for (let i = 0; i < 16; i++) { const x = -18 + i * 2.4; g.beginPath(); g.moveTo(x * (i % 2 ? 1 : 0.95), B.y0 + 2); g.bezierCurveTo(x * 0.8 + (r() - 0.5) * 4, -20, x * 0.6 + (r() - 0.5) * 3, 40, x * 0.45, 104); g.stroke(); }
      g.fillStyle = '#1a0d04'; g.beginPath(); g.ellipse(2, 14, 3, 4.4, 0, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,200,120,.25)'; g.beginPath(); g.ellipse(1, 16, 1.4, 2, 0, 0, TAU); g.fill();
      // big branches
      g.fillStyle = '#4e3218'; poly(g, [-14, 8, -70, 20, -150, 10, -150, 3, -70, 9, -14, -6]); poly(g, [10, 58, 60, 72, 120, 66, 120, 61, 60, 64, 10, 48]);
      // cabin on the left branch
      const cx = -108, cy = 14; g.fillStyle = '#7a5230'; fr(g, cx - 22, cy, cx + 22, cy + 26); g.fillStyle = 'rgba(0,0,0,.2)'; for (let x = cx - 22; x < cx + 22; x += 4) fr(g, x, cy, x + 0.35, cy + 26);
      g.fillStyle = '#8f3d2c'; poly(g, [cx - 27, cy + 25, cx, cy + 46, cx + 27, cy + 25]); g.fillStyle = 'rgba(0,0,0,.22)'; poly(g, [cx - 27, cy + 25, cx, cy + 46, cx, cy + 25]);
      g.fillStyle = '#2c1a0c'; fr(g, cx - 5, cy, cx + 5, cy + 14); g.fillStyle = '#ffd27a'; fr(g, cx - 18, cy + 11, cx - 9, cy + 20); fr(g, cx + 9, cy + 11, cx + 18, cy + 20); g.fillStyle = '#5a3a1a'; fr(g, cx - 13.8, cy + 11, cx - 13.2, cy + 20); fr(g, cx + 13.2, cy + 11, cx + 13.8, cy + 20); fr(g, cx - 18, cy + 15.2, cx - 9, cy + 15.8); fr(g, cx + 9, cy + 15.2, cx + 18, cy + 15.8);
      g.fillStyle = '#4a2e18'; fr(g, cx + 14, cy + 36, cx + 18, cy + 50); g.fillStyle = '#3a2410'; fr(g, cx - 1, cy + 46, cx - 0.2, cy + 62);
      // rope ladder (right)
      g.strokeStyle = '#d2b078'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(92, 64); g.lineTo(92, -70); g.moveTo(98, 64); g.lineTo(98, -70); for (let y = 58; y > -70; y -= 4.2) { g.moveTo(92, y); g.lineTo(98, y); } g.stroke();
      // top canopy frame + vines
      const cc = ['#134a26', '#1d6a34', '#2f8a3c', '#52b050'];
      for (let i = 0; i < 150; i++) { g.fillStyle = cc[(r() * 3) | 0]; g.beginPath(); circ(g, B.x0 + r() * (B.x1 - B.x0), 98 + r() * 52, 8 + r() * 9); g.fill(); }
      for (let i = 0; i < 26; i++) { g.fillStyle = cc[(r() * 4) | 0]; g.beginPath(); circ(g, -140 + r() * 280, 66 + r() * 26, 5 + r() * 7); g.fill(); }
      for (const bx of [-96, 80, 44, -44]) for (let i = 0; i < 9; i++) { g.fillStyle = cc[(r() * 4) | 0]; g.beginPath(); circ(g, bx + (r() - 0.5) * 36, 66 + (r() - 0.5) * 12, 3.5 + r() * 4); g.fill(); }
      g.strokeStyle = '#2f9a3c'; g.lineWidth = 0.55; for (let i = 0; i < 26; i++) { const x = B.x0 + r() * (B.x1 - B.x0), l = 8 + r() * 24; g.beginPath(); g.moveTo(x, 90); g.bezierCurveTo(x + 3, 90 - l * 0.4, x - 3, 90 - l * 0.7, x + (r() - 0.5) * 3, 90 - l); g.stroke(); }
    },
  },
  midAnim(g, t, V) {
    const k = 0.8 + 0.2 * Math.sin(t * 0.07); glow(g, 80, 26, 22 * k, '#ffcf6a', 0.55);
    g.fillStyle = '#ffcf6a'; g.beginPath(); g.arc(80, 26, 1.8, 0, TAU); g.fill(); g.strokeStyle = '#d2b078'; g.lineWidth = 0.35; g.beginPath(); g.moveTo(80, 28); g.lineTo(80, 62); g.stroke(); g.fillStyle = '#2c1a0c'; fr(g, 78.6, 27.6, 81.4, 28.2);
    const fw = Math.sin(t * 0.12) * 1.2; g.fillStyle = '#e24a3c'; poly(g, [-108, 72, -108, 66, -98 + fw, 68.5 + fw * 0.2, -91 + fw * 1.4, 70 - fw * 0.3]); g.fillStyle = '#3a2410'; fr(g, -108.4, 58, -107.6, 74);
    g.save(); g.globalCompositeOperation = 'lighter'; // light shafts
    for (let i = 0; i < 4; i++) { const a = 0.06 + 0.04 * Math.sin(t * 0.02 + i * 1.9), x = -90 + i * 62; g.fillStyle = `rgba(255,245,170,${a})`; poly(g, [x, 104, x + 12, 104, x + 52, -60, x + 20, -60]); }
    g.restore();
    for (let i = 0; i < 9; i++) { const x = -70 + i * 17 + Math.sin(t * 0.017 + i * 2.3) * 14, y = 10 + (i * 29 % 40) + Math.sin(t * 0.023 + i) * 7, a = 0.5 + 0.5 * Math.sin(t * 0.06 + i * 5); glow(g, x, y, 3.2, '#e8ff7a', a * 0.95); }
  },
  over(g, t, V) {
    for (let i = 0; i < 9; i++) { const ph = ((t * 0.5 + i * 97) % 640) / 640, x = V.x0 + ((i * 53 + ph * 160 + Math.sin(ph * 12 + i) * 10) % (V.x1 - V.x0 + 20)), y = V.y1 + 6 - ph * (V.y1 - V.y0 + 12); g.save(); g.translate(x, y); g.rotate(ph * 14 + i); g.fillStyle = i % 3 ? '#5fc050' : '#d6b83a'; g.globalAlpha = 0.85; g.beginPath(); g.ellipse(0, 0, 1.5, 0.8, 0, 0, TAU); g.fill(); g.restore(); }
  },
  solid(g, s) {
    paintSolid(g, s, {
      body: [[0, '#855a30'], [0.45, '#62401f'], [1, '#3a2411']], band: ['#86d654', '#4d9c3a'], bandH: 3.0, lip: '#dfffa6', ledge: '#ffffd0',
      tex(g, s) {
        const r = rng(hash(s.id) + 3); g.strokeStyle = 'rgba(25,12,4,.35)'; g.lineWidth = 0.4;
        for (let x = s.x0 + 1; x < s.x1; x += 1.8 + r() * 2.4) { g.beginPath(); g.moveTo(x, s.top - 3); g.bezierCurveTo(x + (r() - 0.5) * 2, s.top - 10, x + (r() - 0.5) * 2, s.bottom + 10, x + (r() - 0.5) * 2, s.bottom); g.stroke(); }
        g.fillStyle = 'rgba(20,10,2,.5)'; for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(s.x0 + 8 + r() * (s.x1 - s.x0 - 16), s.bottom + 6 + r() * 14, 1.5 + r() * 1.5, 2.2 + r() * 2, 0, 0, TAU); g.fill(); }
        g.fillStyle = 'rgba(255,220,170,.14)'; for (let x = s.x0; x < s.x1; x += 9) g.fillRect(x, s.bottom, 1.1, s.top - s.bottom);
      },
      bandEdge(g, s, bh) { const r = rng(5); g.fillStyle = '#4d9c3a'; for (let x = s.x0; x < s.x1; x += 2.2) { g.beginPath(); g.ellipse(x + 1, s.top - bh, 1.3, 0.7 + r() * 1.3, 0, 0, TAU); g.fill(); } g.fillStyle = '#a4e86c'; for (let x = s.x0 + 4; x < s.x1; x += 7 + r() * 8) { g.beginPath(); g.ellipse(x, s.top - 1.6, 1.2, 0.45, 0.3, 0, TAU); g.fill(); } },
      after(g, s) { const r = rng(17); g.lineCap = 'round'; for (let i = 0; i < 11; i++) { const x = s.x0 + 4 + r() * (s.x1 - s.x0 - 8), l = 3 + r() * 8; g.strokeStyle = '#3f9a3c'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(x, s.bottom + 0.3); g.quadraticCurveTo(x + (r() - 0.5) * 3, s.bottom - l * 0.5, x + (r() - 0.5) * 2, s.bottom - l); g.stroke(); g.fillStyle = '#58c050'; g.beginPath(); g.ellipse(x + (r() - 0.5) * 2, s.bottom - l, 1.2, 0.6, 0.6, 0, TAU); g.fill(); } },
    });
  },
  plat(g, x0, x1, y) { paintPlat(g, x0, x1, y, ROPE_PLAT); },
  frontY0: -44,
};
// ---------------------------------------------------------------------------------------------- ROOFTOP (city at dusk)
const BLD = {};
function bldList(key, seed, o) {
  if (BLD[key]) return BLD[key];
  const r = rng(seed), out = []; let x = -1900;
  while (x < 1900) { const w = o.wMin + r() * (o.wMax - o.wMin), h = o.hMin + r() * (o.hMax - o.hMin); out.push({ x, w, h, kind: r(), a: r(), b: r() }); x += w + (o.gap || 0) + r() * (o.gapRand || 0); }
  return (BLD[key] = out);
}
function drawBld(g, list, base, o, x0, x1) {
  for (const b of list) {
    if (b.x + b.w < x0 - 5 || b.x > x1 + 5) continue;
    g.fillStyle = o.col; g.fillRect(b.x, o.bottom, b.w, base + b.h - o.bottom);
    if (o.edge) { g.fillStyle = o.edge; g.fillRect(b.x, o.bottom, 0.7, base + b.h - o.bottom); g.fillRect(b.x, base + b.h - 0.5, b.w, 0.5); }
    if (b.kind < 0.2) { g.fillStyle = o.col; g.fillRect(b.x + b.w * 0.45, base + b.h, 0.55, 5 + b.a * 7); }
    else if (b.kind < 0.36) { g.fillStyle = o.col; g.fillRect(b.x + b.w * 0.18, base + b.h, b.w * 0.64, 1.8); g.fillRect(b.x + b.w * 0.3, base + b.h + 1.8, b.w * 0.4, 1.6); }
    else if (b.kind < 0.46) { poly(g, [b.x + b.w * 0.12, base + b.h, b.x + b.w * 0.5, base + b.h + 4, b.x + b.w * 0.88, base + b.h], o.col); }
    if (o.win) {
      const rr = rng(Math.floor(b.x * 7) + 11), cw = o.cw || 2.2, ch = o.ch || 3.2;
      for (let yy = o.bottom + 3; yy < base + b.h - 2.5; yy += ch) for (let xx = b.x + 1.3; xx < b.x + b.w - 2; xx += cw) { const f = rr(); if (f < o.winP) { g.fillStyle = f < o.winP * 0.35 ? o.win2 || o.win : o.win; g.fillRect(xx, yy, cw * 0.55, ch * 0.5); } }
    }
  }
}
const STEEL_PLAT = {
  th: 1.8, top: '#d9e2f2', bot: '#6c7892', hi: 'rgba(255,255,255,.85)', edge: 'rgba(12,10,30,.9)',
  grain(g, x0, x1, y, th) { g.fillStyle = 'rgba(20,24,44,.45)'; for (let x = x0 + 1; x < x1; x += 1.3) g.fillRect(x, y - th, 0.35, th * 0.62); g.fillStyle = '#ffcf2a'; for (let k = 0; k < 2; k++) { const ex = k ? x1 - 4 : x0; for (let i = 0; i < 4; i++) poly(g, [ex + i, y - th, ex + i + 0.9, y - th, ex + i + 0.45, y - 0.5], '#ffcf2a'); } },
  support(g, x0, x1, y, th) {
    g.strokeStyle = 'rgba(70,82,112,.95)'; g.lineWidth = 0.5; g.beginPath(); const n = 6, W = x1 - x0, bot = y - th - 3.8;
    g.moveTo(x0 + 2, y - th); for (let i = 0; i <= n; i++) { const x = x0 + 2 + (W - 4) * i / n; g.lineTo(x, i % 2 ? y - th : bot); }
    g.moveTo(x0 + 2, bot); g.lineTo(x1 - 2, bot); g.stroke(); g.fillStyle = '#4a5570'; fr(g, x0 + 3, bot - 0.8, x0 + 4.6, y - th); fr(g, x1 - 4.6, bot - 0.8, x1 - 3, y - th);
  },
};
ART.rooftop = {
  sky(g, w, h) {
    g.fillStyle = grad(g, 0, 0, 0, h, [[0, '#1d1450'], [0.3, '#5a2a86'], [0.55, '#c4477a'], [0.78, '#ff8a5c'], [1, '#ffc27a']]); g.fillRect(0, 0, w, h);
    const r = rng(7); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.5})`; g.fillRect(r() * w, r() * h * 0.3, 1.2, 1.2); }
    const sx = w * 0.3, sy = h * 0.66; g.fillStyle = rgrad(g, sx, sy, 0, h * 0.6, [[0, 'rgba(255,230,160,.9)'], [0.15, 'rgba(255,170,110,.5)'], [1, 'rgba(255,120,120,0)']]); g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff1c4'; g.beginPath(); g.arc(sx, sy, h * 0.07, 0, TAU); g.fill();
  },
  layers: [
    { p: 0.06, base: 2.6, g: 0.3, y0: -70, y1: 100, floor: '#a8609e',
      paint(g, x0, x1) { drawBld(g, bldList('rt0', 71, { wMin: 14, wMax: 34, hMin: 28, hMax: 70, gap: 0, gapRand: 2 }), 0, { col: '#a8609e', bottom: -70, win: 'rgba(255,225,170,.85)', winP: 0.14 }, x0, x1); g.fillStyle = vgrad(g, 20, -20, [[0, 'rgba(255,150,120,0)'], [1, 'rgba(255,150,120,.55)']]); g.fillRect(x0, -20, x1 - x0, 40); } },
    { p: 0.2, base: 3.0, g: 0.5, y0: -70, y1: 100, floor: '#5d3478',
      paint(g, x0, x1) { drawBld(g, bldList('rt1', 83, { wMin: 16, wMax: 38, hMin: 30, hMax: 82, gap: 0, gapRand: 3 }), -10, { col: '#5d3478', edge: '#7a4896', bottom: -70, win: '#ffd27a', win2: '#ff9a6a', winP: 0.26 }, x0, x1); g.fillStyle = vgrad(g, 14, -26, [[0, 'rgba(255,140,110,0)'], [1, 'rgba(255,140,110,.35)']]); g.fillRect(x0, -26, x1 - x0, 40); },
      anim(g, t) { const l = bldList('rt1', 83, { wMin: 16, wMax: 38, hMin: 30, hMax: 82, gap: 0, gapRand: 3 }); for (const b of l) if (b.kind < 0.2) { const on = ((t + b.a * 90) % 90) < 45; if (on) glow(g, b.x + b.w * 0.45 + 0.27, -10 + b.h + 5 + b.a * 7, 5, '#ff4040', 0.95); } } },
    { p: 0.42, base: 3.6, g: 0.7, y0: -80, y1: 70, floor: '#291a47',
      paint(g, x0, x1) { drawBld(g, bldList('rt2', 97, { wMin: 22, wMax: 50, hMin: 22, hMax: 52, gap: 0, gapRand: 4 }), -14, { col: '#291a47', edge: '#4a3270', bottom: -80, win: '#ffc86a', win2: '#7ad0ff', winP: 0.2, cw: 3, ch: 4.2 }, x0, x1); } },
  ],
  mid: {
    bounds: { x0: -236, x1: 236, y0: -150, y1: 100 }, R: 5.6,
    paint(g, B, r) {
      const wins = (x0, x1, y0, y1) => { for (let y = y0; y < y1; y += 7) for (let x = x0; x < x1; x += 6) { const f = r(); g.fillStyle = f < 0.4 ? '#ffd27a' : f < 0.5 ? '#7ad0ff' : '#15102e'; g.fillRect(x, y, 3.4, 4.2); } };
      // tower under the main roof
      g.fillStyle = vgrad(g, -34, B.y0, [[0, '#3a2562'], [1, '#1b1034']]); g.fillRect(-72, B.y0, 144, -32 - B.y0); wins(-68, 66, B.y0 + 4, -38);
      g.fillStyle = '#7a8099'; g.fillRect(60, B.y0, 2, -34 - B.y0);
      // left neighbour roof (lower) + water tower
      g.fillStyle = '#251a42'; g.fillRect(B.x0, B.y0, -90 - B.x0, -26 - B.y0); g.fillStyle = '#4a3a74'; g.fillRect(B.x0, -27, -90 - B.x0, 2.6); g.fillStyle = '#6a5a96'; g.fillRect(B.x0, -25, -90 - B.x0, 0.6); wins(B.x0 + 4, -92, B.y0 + 4, -32);
      g.fillStyle = '#3a2a5e'; for (const lx of [-148, -134]) { g.fillRect(lx, -26, 1.3, 14); } g.fillRect(-150, -13, 18, 1.2); g.fillStyle = '#7a4a34'; g.fillRect(-150, -12, 18, 15); g.fillStyle = '#5a3424'; for (let x = -148; x < -132; x += 3.3) g.fillRect(x, -12, 0.4, 15); g.fillStyle = '#4a2a1e'; poly(g, [-151.5, 3, -141, 9, -130.5, 3]); g.fillStyle = '#2a2040'; g.fillRect(-120, -25, 9, 5); g.fillStyle = '#6a5a96'; g.fillRect(-120, -21, 9, 0.5);
      // right neighbour roof + chimney + billboard
      g.fillStyle = '#2a1c48'; g.fillRect(90, B.y0, B.x1 - 90, -18 - B.y0); g.fillStyle = '#4a3a74'; g.fillRect(90, -19, B.x1 - 90, 2.6); g.fillStyle = '#6a5a96'; g.fillRect(90, -17, B.x1 - 90, 0.6); wins(94, B.x1 - 4, B.y0 + 4, -24);
      g.fillStyle = '#7a3e32'; g.fillRect(100, -18, 6, 18); g.fillStyle = '#5a2e26'; g.fillRect(99, 0, 8, 2); g.fillStyle = '#2a2040'; g.fillRect(114, -17, 10, 6);
      g.fillStyle = '#2a2040'; g.fillRect(134, -17, 1.3, 20); g.fillRect(156, -17, 1.3, 20); g.fillStyle = '#10102a'; g.fillRect(130, 3, 32, 15); g.fillStyle = '#ff3d9a'; g.fillRect(131.2, 4.2, 29.6, 12.6); g.fillStyle = '#ffe14d'; g.fillRect(133, 6, 11, 2.6); g.fillStyle = '#59e0ff'; g.fillRect(133, 10, 18, 2); g.fillRect(146, 6, 6, 2.6);
    },
  },
  midAnim(g, t, V) {
    for (let i = 0; i < 6; i++) { const ph = ((t * 0.45 + i * 40) % 240) / 240; g.fillStyle = `rgba(190,180,215,${0.5 * (1 - ph)})`; g.beginPath(); g.arc(103 + Math.sin(ph * 5 + i) * 2.5 + ph * 10, 2 + ph * 36, 1.8 + ph * 4.2, 0, TAU); g.fill(); }
    const f = (Math.floor(t / 7) % 23 === 0) ? 0.35 : 1; glow(g, 146, 10, 34, '#ff3d9a', 0.5 * f); g.fillStyle = `rgba(255,255,255,${0.1 * f})`; g.fillRect(131.2, 4.2, 29.6, 12.6);
    for (let i = 0; i < 3; i++) { const bx = ((t * 0.2 + i * 160) % 420) - 210, by = 60 + i * 14 + Math.sin(t * 0.05 + i) * 3, w = Math.sin(t * 0.3 + i) * 1.2; g.strokeStyle = '#3a2056'; g.lineWidth = 0.4; g.beginPath(); g.moveTo(bx - 2, by + w); g.lineTo(bx, by); g.lineTo(bx + 2, by + w); g.stroke(); }
  },
  solid(g, s) {
    paintSolid(g, s, {
      body: [[0, '#9a5242'], [0.5, '#7a3e32'], [1, '#4a241e']], band: ['#d4d8ea', '#9298b0'], bandH: 2.5, lip: '#ffffff', ledge: '#ffe9a8',
      tex(g, s) {
        const r = rng(hash(s.id) + 9); g.fillStyle = 'rgba(20,6,6,.25)'; for (let y = s.top - 4; y > s.bottom; y -= 2.3) g.fillRect(s.x0, y, s.x1 - s.x0, 0.3);
        g.fillStyle = 'rgba(20,6,6,.22)'; let row = 0; for (let y = s.top - 4; y > s.bottom; y -= 2.3, row++) for (let x = s.x0 + (row % 2) * 2.4; x < s.x1; x += 4.8) g.fillRect(x, y - 2.3, 0.3, 2.3);
        g.fillStyle = '#5a3a34'; g.fillRect(s.x0, s.top - 7, s.x1 - s.x0, 3.2); g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(s.x0, s.top - 4.2, s.x1 - s.x0, 0.4);
        for (let x = s.x0 + 6; x < s.x1 - 8; x += 12) { g.fillStyle = '#1a1230'; g.fillRect(x - 0.6, s.bottom + 6.6, 7.2, 10.2); const f = r(); g.fillStyle = f < 0.55 ? '#ffd27a' : f < 0.75 ? '#8ad4ff' : '#2a2050'; g.fillRect(x, s.bottom + 7.2, 6, 9); g.fillStyle = 'rgba(20,16,40,.6)'; g.fillRect(x + 2.8, s.bottom + 7.2, 0.5, 9); g.fillRect(x, s.bottom + 11.4, 6, 0.5); g.fillStyle = '#b0a8c8'; g.fillRect(x - 0.8, s.bottom + 6, 7.6, 0.7); }
      },
      bandEdge(g, s) { g.fillStyle = 'rgba(40,40,70,.4)'; g.fillRect(s.x0, s.top - 3.3, s.x1 - s.x0, 0.7); },
    });
  },
  plat(g, x0, x1, y) { paintPlat(g, x0, x1, y, STEEL_PLAT); },
  frontY0: -44,
};
// ---------------------------------------------------------------------------------------------- PITCHER'S MOUND (ballpark)
const BENCH_PLAT = {
  th: 2.1, top: '#fbfcff', bot: '#5b6d8c', hi: 'rgba(255,255,255,1)', cap: '#2a3a58', edge: 'rgba(8,16,44,.95)',
  grain(g, x0, x1, y, th) { g.fillStyle = 'rgba(30,45,75,.3)'; g.fillRect(x0, y - th * 0.55, x1 - x0, 0.3); g.fillStyle = 'rgba(30,45,75,.55)'; for (let x = x0 + 3; x < x1 - 2; x += 9) { g.beginPath(); g.arc(x, y - th * 0.3, 0.32, 0, TAU); g.fill(); } },
  support(g, x0, x1, y, th) {
    g.strokeStyle = 'rgba(58,74,100,.95)'; g.lineWidth = 0.6; g.beginPath();
    for (const x of [x0 + 4, x1 - 4]) { g.moveTo(x, y - th); g.lineTo(x, y - th - 5.2); }
    g.moveTo(x0 + 4, y - th - 5.2); g.lineTo(x1 - 4, y - th - 5.2); g.moveTo(x0 + 4, y - th - 5.2); g.lineTo((x0 + x1) / 2, y - th); g.lineTo(x1 - 4, y - th - 5.2); g.stroke();
  },
};
ART.moundpit = {
  sky(g, w, h) {
    g.fillStyle = grad(g, 0, 0, 0, h, [[0, '#3f94e6'], [0.5, '#8fcaf8'], [1, '#e4f4ff']]); g.fillRect(0, 0, w, h);
    const sx = w * 0.18, sy = h * 0.18; g.fillStyle = rgrad(g, sx, sy, 0, h * 0.45, [[0, 'rgba(255,248,200,.9)'], [0.15, 'rgba(255,240,170,.45)'], [1, 'rgba(255,240,170,0)']]); g.fillRect(0, 0, w, h); g.fillStyle = '#fffbe0'; g.beginPath(); g.arc(sx, sy, h * 0.04, 0, TAU); g.fill();
  },
  layers: [
    { p: 0.08, base: 2.8, g: 0.3, y0: -60, y1: 96, floor: '#6f80a0',
      paint(g, x0, x1, y0, y1, r) {
        g.fillStyle = vgrad(g, 44, y0, [[0, '#93a6c6'], [1, '#6f80a0']]); g.fillRect(x0, y0, x1 - x0, 44 - y0);
        crowd(g, x0, x1, 4, 40, 3, ['#c8d4ea', '#8aa0c8', '#d86a6a', '#e6d27a', '#7ab0d8'], 0.6);
        g.fillStyle = 'rgba(40,55,90,.35)'; for (let y = 10; y < 44; y += 7) g.fillRect(x0, y, x1 - x0, 0.9);
        g.fillStyle = '#f4f8ff'; g.fillRect(x0, 44, x1 - x0, 4); g.fillStyle = '#c0cde4'; g.fillRect(x0, 44, x1 - x0, 1);
        for (let i = -3; i <= 3; i++) { const x = i * 150 + 30; g.fillStyle = '#5a6a88'; g.fillRect(x - 1.2, 48, 2.4, 40); g.fillStyle = '#3a4868'; g.fillRect(x - 10, 86, 20, 9); g.fillStyle = '#fffbe8'; for (let a = 0; a < 2; a++) for (let b = 0; b < 6; b++) g.fillRect(x - 9 + b * 3.1, 87 + a * 3.6, 2.4, 2.6); }
      },
      anim(g, t) { for (let i = -3; i <= 3; i++) { const x = i * 150 + 30; const w = Math.sin(t * 0.14 + i) * 1.4; g.fillStyle = i % 2 ? '#e2503c' : '#2f6ee0'; poly(g, [x + 1.2, 94, x + 1.2, 88, x + 10 + w, 91 + w * 0.3, x + 16 + w * 1.6, 92 - w * 0.3]); } } },
    { p: 0.26, base: 3.5, g: 0.6, y0: -70, y1: 52, floor: '#2c6a3a',
      paint(g, x0, x1, y0, y1, r) {
        g.fillStyle = vgrad(g, 40, 4, [[0, '#8d9ab8'], [1, '#5a6a8c']]); g.fillRect(x0, 4, x1 - x0, 36);
        crowd(g, x0, x1, 8, 38, 33, ['#e04848', '#f4f4f4', '#3a6ee0', '#ffd23c', '#7ad08a', '#f2a24a'], 0.88);
        g.fillStyle = 'rgba(24,34,80,.34)'; g.fillRect(x0, 4, x1 - x0, 36);
        g.fillStyle = 'rgba(30,40,80,.4)'; for (let y = 8; y < 40; y += 6.2) g.fillRect(x0, y, x1 - x0, 0.9);
        g.fillStyle = '#d8e2f4'; g.fillRect(x0, 39.5, x1 - x0, 1.2);
        g.fillStyle = vgrad(g, 6, y0, [[0, '#3a8548'], [1, '#27602f']]); g.fillRect(x0, y0, x1 - x0, 6 - y0);
        g.fillStyle = 'rgba(255,255,255,.055)'; for (let x = Math.floor(x0 / 18) * 18, i = 0; x < x1; x += 18, i++) if (i & 1) g.fillRect(x, y0, 18, 6 - y0);
        g.fillStyle = '#ffd23c'; g.fillRect(x0, 5, x1 - x0, 1.6);
        const pal = ['#2f5ad0', '#f4f4f4', '#d03a3a', '#f2c230']; for (let x = x0, i = 0; x < x1; x += 30, i++) { g.fillStyle = pal[i & 3]; g.fillRect(x + 1, -10, 27, 12); g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(x + 1, 0, 27, 1.3); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x + 4, -7, 20, 1.5); }
      },
      anim(g, t) { const c = ((t * 0.9) % 520) - 260; g.save(); g.globalCompositeOperation = 'lighter'; for (let k = -1; k <= 1; k++) { g.fillStyle = rgrad(g, c + k * 520, 23, 0, 46, [[0, 'rgba(255,255,255,.32)'], [1, 'rgba(255,255,255,0)']]); g.fillRect(c + k * 520 - 46, 6, 92, 34); } g.restore(); } },
  ],
  mid: {
    bounds: { x0: -236, x1: 236, y0: -150, y1: 100 }, R: 5.6,
    paint(g, B, r) {
      for (const fx of [-134, 134]) { g.fillStyle = '#ffd23c'; g.fillRect(fx - 0.9, -40, 1.8, 100); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(fx - 0.3, -40, 0.5, 100); g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 0.25; g.beginPath(); const dir = fx < 0 ? 1 : -1; for (let y = -30; y < 56; y += 3) { g.moveTo(fx, y); g.lineTo(fx + dir * 14, y); } g.stroke(); }
      g.fillStyle = vgrad(g, -6, B.y0, [[0, 'rgba(10,40,20,0)'], [1, 'rgba(10,40,20,.6)']]); g.fillRect(B.x0, B.y0, B.x1 - B.x0, -6 - B.y0);
    },
  },
  midAnim(g, t) { // bunting
    for (let seg = 0; seg < 2; seg++) { const x0 = -168 + seg * 168, x1 = x0 + 168; g.strokeStyle = '#3a3a48'; g.lineWidth = 0.3; g.beginPath(); g.moveTo(x0, 80); g.quadraticCurveTo((x0 + x1) / 2, 62, x1, 80); g.stroke();
      const pal = ['#e2503c', '#f4f4f4', '#2f6ee0', '#ffd23c'];
      for (let i = 1; i < 24; i++) { const u = i / 24, x = x0 + (x1 - x0) * u, y = 80 - 2 * 18 * u * (1 - u) * 1, sw = Math.sin(t * 0.1 + i * 0.7) * 0.5; g.fillStyle = pal[i & 3]; poly(g, [x - 2, y, x + 2, y, x + sw, y - 4.4]); } }
  },
  solid(g, s) {
    const mound = s.id === 'mound';
    paintSolid(g, s, {
      body: mound ? [[0, '#d9a36a'], [0.5, '#b87c46'], [1, '#6a3d1c']] : [[0, '#be8350'], [0.5, '#955a30'], [1, '#583218']], band: mound ? ['#ecc08a', '#cf9a5e'] : ['#e6b47c', '#c38c54'], bandH: 2.6, lip: '#fff2d0', ledge: '#fffbe0',
      tex(g, s) {
        const r = rng(hash(s.id) + 4); g.fillStyle = 'rgba(70,35,10,.22)'; for (let i = 0; i < 90; i++) g.fillRect(s.x0 + r() * (s.x1 - s.x0), s.bottom + r() * (s.top - s.bottom - 3), 0.4 + r() * 1.2, 0.35);
        g.fillStyle = 'rgba(255,230,190,.2)'; for (let i = 0; i < 70; i++) g.fillRect(s.x0 + r() * (s.x1 - s.x0), s.bottom + r() * (s.top - s.bottom - 3), 0.4 + r() * 1.2, 0.35);
        g.strokeStyle = 'rgba(70,35,10,.2)'; g.lineWidth = 0.3; for (let y = s.top - 7; y > s.bottom; y -= 4.4) { g.beginPath(); g.moveTo(s.x0, y); for (let x = s.x0; x <= s.x1; x += 5) g.lineTo(x, y + Math.sin(x * 0.5 + y) * 0.5); g.stroke(); }
        if (mound) { const cx = (s.x0 + s.x1) / 2, cy = (s.top + s.bottom) / 2 - 2; g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 0.7; g.beginPath(); g.arc(cx, cy, 14, 0, TAU); g.stroke(); g.strokeStyle = 'rgba(220,60,50,.5)'; g.lineWidth = 0.5; g.beginPath(); g.arc(cx - 20, cy, 15, -0.9, 0.9); g.stroke(); g.beginPath(); g.arc(cx + 20, cy, 15, Math.PI - 0.9, Math.PI + 0.9); g.stroke(); for (let k = -3; k <= 3; k++) { const a = k * 0.28; g.beginPath(); g.moveTo(cx - 6.4 + Math.cos(a) * 12 - 13.6, cy + Math.sin(a) * 12); g.lineTo(cx - 6.4 + Math.cos(a) * 12 - 11, cy + Math.sin(a) * 12 + 1); g.stroke(); } }
      },
      bandEdge(g, s, bh) {
        for (const side of ['L', 'R']) {
          if (!s['ledge' + side]) continue; const a = side === 'L' ? s.x0 : s.x1 - 15;
          g.fillStyle = vgrad(g, s.top, s.top - bh, [[0, '#7bd05a'], [1, '#3f9a3f']]); g.fillRect(a, s.top - bh, 15, bh);
          const r = rng(side === 'L' ? 3 : 8); g.fillStyle = '#3f9a3f'; for (let x = a; x < a + 15; x += 1.3) poly(g, [x, s.top - bh, x + 0.65, s.top - bh - 0.9 - r() * 0.9, x + 1.3, s.top - bh]);
          g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(side === 'L' ? a + 15 : a - 0.5, s.top - bh, 0.5, bh);
        }
        if (mound) { g.fillStyle = '#fafafa'; g.fillRect((s.x0 + s.x1) / 2 - 3.4, s.top - 1.5, 6.8, 0.95); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect((s.x0 + s.x1) / 2 - 3.4, s.top - 1.5, 6.8, 0.25); }
      },
    });
  },
  plat(g, x0, x1, y) { paintPlat(g, x0, x1, y, BENCH_PLAT); },
  frontY0: -44,
};
// ---------------------------------------------------------------------------------------------- SKATE PARK (dusk concrete)
function deckPlat(top, bot, tape) {
  return {
    th: 2.1, top, bot, hi: 'rgba(255,255,255,.75)', cap: null, edge: 'rgba(14,8,30,.92)',
    grain(g, x0, x1, y, th) { g.fillStyle = tape; g.fillRect(x0 + 0.5, y - 0.9, x1 - x0 - 1, 0.45); g.fillStyle = 'rgba(255,255,255,.35)'; for (let x = x0 + 2; x < x1 - 2; x += 4) g.fillRect(x, y - th + 0.3, 1.6, 0.3); },
    support(g, x0, x1, y, th) {
      for (const x of [x0 + (x1 - x0) * 0.22, x1 - (x1 - x0) * 0.22]) {
        g.fillStyle = '#8890a8'; g.fillRect(x - 2.2, y - th - 1, x + 2.2 - (x - 2.2), 1); g.fillRect(x - 2.2, y - th - 1, 4.4, 1);
        for (const wx of [x - 1.8, x + 1.8]) { g.fillStyle = '#f4f4fa'; g.beginPath(); g.arc(wx, y - th - 2.2, 1.3, 0, TAU); g.fill(); g.strokeStyle = 'rgba(14,8,30,.85)'; g.lineWidth = 0.3; g.stroke(); g.fillStyle = '#c0384a'; g.beginPath(); g.arc(wx, y - th - 2.2, 0.45, 0, TAU); g.fill(); }
      }
    },
  };
}
const SK_LIFT = deckPlat('#ff6aa8', '#c21f66', '#1a1226'), SK_SLIDE = deckPlat('#46ecd4', '#139a88', '#1a1226');
ART.skatepark = {
  moverDepth: 7,
  sky(g, w, h) {
    g.fillStyle = grad(g, 0, 0, 0, h, [[0, '#15114a'], [0.35, '#4a3492'], [0.62, '#c8508c'], [0.85, '#ff8c6a'], [1, '#ffc080']]); g.fillRect(0, 0, w, h);
    const r = rng(5); for (let i = 0; i < 50; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.5})`; g.fillRect(r() * w, r() * h * 0.32, 1.2, 1.2); }
    const sx = w * 0.7, sy = h * 0.7; g.fillStyle = rgrad(g, sx, sy, 0, h * 0.5, [[0, 'rgba(255,230,160,.8)'], [0.2, 'rgba(255,160,110,.4)'], [1, 'rgba(255,120,120,0)']]); g.fillRect(0, 0, w, h);
  },
  layers: [
    { p: 0.07, base: 2.6, g: 0.3, y0: -70, y1: 100, floor: '#6a3e8c',
      paint(g, x0, x1) { drawBld(g, bldList('sk0', 31, { wMin: 14, wMax: 36, hMin: 26, hMax: 64, gap: 0, gapRand: 2 }), 0, { col: '#6a3e8c', bottom: -70, win: 'rgba(255,215,150,.8)', winP: 0.13 }, x0, x1); } },
    { p: 0.22, base: 3.2, g: 0.5, y0: -70, y1: 100, floor: '#33256a',
      paint(g, x0, x1) { drawBld(g, bldList('sk1', 47, { wMin: 18, wMax: 40, hMin: 22, hMax: 56, gap: 0, gapRand: 3 }), -8, { col: '#33256a', edge: '#4e3a90', bottom: -70, win: '#ffd27a', win2: '#7ad0ff', winP: 0.22 }, x0, x1); } },
  ],
  mid: {
    bounds: { x0: -236, x1: 236, y0: -150, y1: 100 }, R: 5.6,
    paint(g, B, r, stage) {
      // back wall
      g.fillStyle = vgrad(g, 36, -34, [[0, '#4a4468'], [1, '#2e2a48']]); g.fillRect(B.x0, -34, B.x1 - B.x0, 70);
      g.fillStyle = '#8e88b0'; g.fillRect(B.x0, 34, B.x1 - B.x0, 2.4); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(B.x0, 36, B.x1 - B.x0, 0.5);
      g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 0.3; for (let x = B.x0; x < B.x1; x += 24) { g.beginPath(); g.moveTo(x, -34); g.lineTo(x, 34); g.stroke(); }
      // graffiti (muted so fighters stay readable)
      g.save(); g.globalAlpha = 0.36;
      txt(g, 'SK8', -104, 8, 30, '#ff4d94', { stroke: '#1a1030', strokeW: 2.6, rot: 0.06 });
      txt(g, 'SMASH', 6, 2, 22, '#46ecd4', { stroke: '#1a1030', strokeW: 2.2, rot: -0.04 });
      txt(g, 'BKS', 112, 12, 22, '#ffe14d', { stroke: '#1a1030', strokeW: 2.2, rot: 0.08 });
      g.fillStyle = '#7a5cff'; poly(g, [-50, 22, -44, 8, -48, 8, -42, -6, -52, 12, -48, 12]); g.fillStyle = '#ffe14d'; poly(g, [62, 24, 64.4, 18, 70, 18, 65.5, 14.4, 67.4, 9, 62, 12.4, 56.6, 9, 58.5, 14.4, 54, 18, 59.6, 18]);
      g.strokeStyle = '#ff4d94'; g.lineWidth = 1.2; g.lineCap = 'round'; g.beginPath(); g.moveTo(-150, 20); g.bezierCurveTo(-140, 28, -128, 12, -118, 24); g.stroke(); g.strokeStyle = '#46ecd4'; g.beginPath(); g.moveTo(130, -6); g.bezierCurveTo(140, 4, 150, -12, 160, 0); g.stroke();
      g.restore();
      // floor + ramps (decoration only)
      g.fillStyle = vgrad(g, -34, B.y0, [[0, '#7a7890'], [1, '#2e2c40']]); g.fillRect(B.x0, B.y0, B.x1 - B.x0, -34 - B.y0); g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(B.x0, -34.6, B.x1 - B.x0, 0.7);
      g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 0.35; for (let x = B.x0; x < B.x1; x += 22) { g.beginPath(); g.moveTo(x, -34); g.lineTo(x - 18, B.y0); g.stroke(); }
      for (const dir of [-1, 1]) {
        const bx = dir * 96, tx = dir * 150, top = 6; g.fillStyle = grad(g, bx, 0, tx, 0, [[0, '#a0a0b8'], [1, '#6e6e88']]);
        g.beginPath(); g.moveTo(bx, -34); for (let i = 0; i <= 14; i++) { const u = i / 14; g.lineTo(bx + (tx - bx) * Math.sin(u * Math.PI / 2) * 0.9 - 0, -34 + (top + 34) * (1 - Math.cos(u * Math.PI / 2))); } g.lineTo(tx + dir * 14, top); g.lineTo(tx + dir * 14, -34); g.closePath(); g.fill();
        g.strokeStyle = '#e8ecf8'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(tx - dir * 2.5, top); g.lineTo(tx + dir * 14, top); g.stroke(); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(Math.min(tx, tx + dir * 14), -34, 14, top + 34);
      }
      g.fillStyle = '#3a3858'; for (const lx of [-120, 120]) { g.fillRect(lx - 0.7, -34, 1.4, 64); g.fillRect(lx - (lx < 0 ? 0 : 5), 29.6, 5.7, 1.2); }
      // tracks of the moving boards
      for (const p of stage.plats) if (p.move) {
        g.save(); g.strokeStyle = p.id === 'lift' ? 'rgba(255,106,168,.6)' : 'rgba(70,236,212,.6)'; g.lineWidth = 0.45; g.setLineDash([1.6, 1.4]);
        g.beginPath(); if (p.move.ax === 'y') { const cx = (p.x0 + p.x1) / 2; g.moveTo(cx, p.y - p.move.amp - 3); g.lineTo(cx, p.y + p.move.amp + 3); } else { g.moveTo(p.x0 - p.move.amp, p.y - 3.4); g.lineTo(p.x1 + p.move.amp, p.y - 3.4); } g.stroke(); g.restore();
      }
    },
  },
  midAnim(g, t) {
    for (const lx of [-120, 120]) { const f = (Math.floor(t / 5) % 37 === 0) ? 0.45 : 1; glow(g, lx + (lx < 0 ? 3 : -3), 30, 30 * f, '#ffe9a0', 0.55 * f); g.fillStyle = '#fff2c0'; g.fillRect(lx + (lx < 0 ? 0 : -5), 29, 5.7, 0.9); }
    const f = 0.7 + 0.3 * Math.sin(t * 0.2) * (Math.floor(t / 11) % 9 === 0 ? 0.3 : 1); glow(g, -104, 8, 38, '#ff4d94', 0.2 * f);
  },
  solid(g, s) {
    paintSolid(g, s, {
      body: [[0, '#b0b0c0'], [0.55, '#82829a'], [1, '#4c4c62']], band: ['#dcdce8', '#b6b6c8'], bandH: 2.0, lip: '#ffffff', ledge: '#fff0a0',
      tex(g, s) {
        const r = rng(hash(s.id) + 2); const stripe = ['#e24a3c', '#f4f4f4']; for (let x = s.x0, i = 0; x < s.x1; x += 5, i++) { g.fillStyle = stripe[i & 1]; g.fillRect(x, s.top - 6, 5, 2.6); } g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(s.x0, s.top - 6, s.x1 - s.x0, 0.4); g.fillRect(s.x0, s.top - 3.7, s.x1 - s.x0, 0.4);
        g.strokeStyle = 'rgba(30,30,50,.35)'; g.lineWidth = 0.35; for (let i = 0; i < 6; i++) { let x = s.x0 + 8 + r() * (s.x1 - s.x0 - 16), y = s.top - 8 - r() * 8; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (r() - 0.5) * 5; y -= 1 + r() * 4; g.lineTo(x, y); } g.stroke(); }
        g.fillStyle = 'rgba(30,25,45,.22)'; for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(s.x0 + r() * (s.x1 - s.x0), s.bottom + r() * 12, 3 + r() * 6, 1.2 + r() * 2, 0, 0, TAU); g.fill(); }
        txt(g, 'SK8', s.x0 + 30, s.bottom + 12, 11, '#ff4d94', { stroke: '#150f24', strokeW: 1.1, rot: 0.05 }); txt(g, 'SMASH', s.x1 - 34, s.bottom + 10, 9, '#46ecd4', { stroke: '#150f24', strokeW: 1, rot: -0.04 });
      },
      bandEdge(g, s) { g.fillStyle = 'rgba(40,40,70,.35)'; for (let x = s.x0 + 18; x < s.x1; x += 19) g.fillRect(x, s.top - 2, 0.35, 2); g.fillStyle = '#eef0fa'; g.fillRect(s.x0, s.top - 1.15, s.x1 - s.x0, 0.2); },
    });
  },
  plat(g, x0, x1, y, p) { paintPlat(g, x0, x1, y, p && p.id === 'slide' ? SK_SLIDE : SK_LIFT); },
  frontY0: -44,
};
// ---------------------------------------------------------------------------------------------- SNOW FORT
function snowfall(g, t, V, n, size, speed, alpha, seed) {
  const W0 = 640, H0 = 320;
  g.fillStyle = `rgba(255,255,255,${alpha})`;
  for (let i = 0; i < n; i++) {
    const a = flick(i + seed, 1), b = flick(i + seed, 2);
    const x = (((a * W0 + t * 0.1 * speed + Math.sin(t * 0.021 + i) * 3.2) % W0) + W0) % W0 - W0 / 2;
    const y = 190 - (((b * H0 + t * 0.34 * speed) % H0) + H0) % H0;
    if (x < V.x0 - 2 || x > V.x1 + 2 || y < V.y0 - 2 || y > V.y1 + 2) continue;
    g.beginPath(); g.arc(x, y, size, 0, TAU); g.fill();
    if (x + W0 < V.x1 + 2 && x + W0 > V.x0 - 2) { g.beginPath(); g.arc(x + W0, y, size, 0, TAU); g.fill(); }
    if (x - W0 > V.x0 - 2 && x - W0 < V.x1 + 2) { g.beginPath(); g.arc(x - W0, y, size, 0, TAU); g.fill(); }
  }
}
const SNOW_PLAT = {
  th: 2.0, top: '#dcae72', bot: '#946034', hi: 'rgba(255,255,255,.95)', cap: '#ffffff', edge: 'rgba(20,34,70,.9)',
  grain(g, x0, x1, y, th) { g.fillStyle = 'rgba(70,40,15,.3)'; for (let x = x0 + 5; x < x1 - 2; x += 5.5) g.fillRect(x, y - th, 0.3, th); },
  support(g, x0, x1, y, th) {
    const r = rng(Math.floor(x0 * 10) + 77); g.fillStyle = 'rgba(190,232,255,.92)';
    for (let x = x0 + 2; x < x1 - 2; x += 2.6 + r() * 3) { const l = 2.2 + r() * 5; poly(g, [x - 0.65, y - th, x + 0.65, y - th, x + 0.1, y - th - l]); }
    g.strokeStyle = grad(g, 0, y, 0, y + 13, [[0, 'rgba(200,170,110,.95)'], [1, 'rgba(200,170,110,0)']]); g.lineWidth = 0.5; g.beginPath(); for (const x of [x0 + 3, x1 - 3]) { g.moveTo(x, y); g.lineTo(x, y + 13); } g.stroke();
  },
};
ART.snowfort = {
  sky(g, w, h) {
    g.fillStyle = grad(g, 0, 0, 0, h, [[0, '#5f8ccc'], [0.45, '#a6c6ec'], [0.8, '#dcebfa'], [1, '#f4f9ff']]); g.fillRect(0, 0, w, h);
    const sx = w * 0.26, sy = h * 0.26; g.fillStyle = rgrad(g, sx, sy, 0, h * 0.5, [[0, 'rgba(255,250,225,.95)'], [0.12, 'rgba(255,250,225,.5)'], [1, 'rgba(255,250,225,0)']]); g.fillRect(0, 0, w, h);
    g.fillStyle = '#fffdf0'; g.beginPath(); g.arc(sx, sy, h * 0.035, 0, TAU); g.fill();
  },
  layers: [
    { p: 0.06, base: 2.6, g: 0.3, y0: -70, y1: 90, floor: '#b4c8e6',
      paint(g, x0, x1) { peaks(g, x0, x1, -4, 40, 88, 50, 110, 8, '#98b2d8', -70, '#ffffff'); peaks(g, x0, x1, -4, 22, 52, 40, 80, 19, '#b4c8e6', -70, '#ffffff'); } },
    { p: 0.22, base: 3.2, g: 0.5, y0: -70, y1: 70, floor: '#d8e6f6',
      paint(g, x0, x1, y0, y1, r) { hills(g, x0, x1, 2, 6, 38, 4, '#d8e6f6', y0); for (let x = x0; x < x1; x += 7 + r() * 9) pine(g, x, 1 + r() * 3, 22 + r() * 22, 10 + r() * 6, '#2f6460', '#ffffff'); g.fillStyle = '#d8e6f6'; g.fillRect(x0, y0, x1 - x0, 1 - y0); hills(g, x0, x1, -1, 4, 30, 7, '#e8f1fb', y0); } },
    { p: 0.42, base: 3.8, g: 0.7, y0: -80, y1: 60, floor: '#ecf3fb',
      paint(g, x0, x1, y0, y1, r) { hills(g, x0, x1, -10, 9, 46, 21, '#ecf3fb', y0); for (let x = x0 + 30; x < x1; x += 90 + r() * 110) pine(g, x, -10 + r() * 3, 34 + r() * 12, 16, '#285a58', '#ffffff'); hills(g, x0, x1, -24, 6, 30, 23, '#f7fbff', y0); } },
  ],
  mid: {
    bounds: { x0: -236, x1: 236, y0: -150, y1: 100 }, R: 5.6,
    paint(g, B, r) {
      g.fillStyle = vgrad(g, -44, B.y0, [[0, '#d4e4f6'], [1, '#7f9cc8']]); g.fillRect(B.x0, B.y0, B.x1 - B.x0, -44 - B.y0);
      g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(B.x0, -44.6, B.x1 - B.x0, 0.8);
      for (const sx of [-132, 136]) { // snowmen
        const by = -44; g.fillStyle = '#9ab4d8'; g.beginPath(); g.ellipse(sx + 1.5, by + 0.5, 11, 2, 0, 0, TAU); g.fill();
        for (const [cy, rr] of [[by + 8, 9], [by + 19.5, 6.8], [by + 28.4, 5]]) { g.fillStyle = rgrad(g, sx - rr * 0.3, cy + rr * 0.3, 0, rr * 1.4, [[0, '#ffffff'], [1, '#bcd2ee']]); g.beginPath(); circ(g, sx, cy, rr); g.fill(); }
        g.fillStyle = '#2a2a3a'; g.beginPath(); circ(g, sx - 1.8, by + 29.4, 0.55); circ(g, sx + 1.8, by + 29.4, 0.55); circ(g, sx, by + 20, 0.6); circ(g, sx, by + 16.4, 0.6); g.fill();
        g.fillStyle = '#ff8a2a'; poly(g, [sx, by + 28.4, sx + 4.4, by + 27.7, sx, by + 27.2]); g.fillStyle = '#d83a3a'; g.fillRect(sx - 5.6, by + 24.6, 11.2, 1.8); g.fillRect(sx + 2.8, by + 21, 1.8, 4);
        g.fillStyle = '#2a2a3a'; g.fillRect(sx - 4, by + 32.6, 8, 0.9); g.fillRect(sx - 2.8, by + 33.4, 5.6, 4.4);
        g.strokeStyle = '#6a4424'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(sx - 6, by + 20); g.lineTo(sx - 13, by + 26); g.moveTo(sx + 6, by + 20); g.lineTo(sx + 13, by + 25); g.stroke();
      }
      for (const px of [-150, 152]) pine(g, px, -44, 56, 26, '#2a5a58', '#ffffff');
      g.fillStyle = vgrad(g, 0, B.y0, [[0, 'rgba(26,52,110,.72)'], [1, 'rgba(8,16,52,.95)']]); g.fillRect(-23, B.y0, 46, -B.y0); g.fillStyle = 'rgba(160,210,255,.5)'; g.fillRect(-23, B.y0, 0.8, -B.y0); g.fillRect(22.2, B.y0, 0.8, -B.y0);
    },
  },
  back(g, t, V) { snowfall(g, t, V, 70, 0.34, 0.6, 0.55, 0); },
  midAnim(g, t) { // bunting across the gap
    g.strokeStyle = '#4a3a30'; g.lineWidth = 0.3; g.beginPath(); g.moveTo(-60, 64); g.quadraticCurveTo(0, 52, 60, 64); g.stroke();
    const pal = ['#e2503c', '#2f6ee0', '#ffd23c', '#46c070'];
    for (let i = 1; i < 18; i++) { const u = i / 18, x = -60 + 120 * u, y = 64 - 2 * 6 * u * (1 - u) * 2, sw = Math.sin(t * 0.09 + i * 0.8) * 0.5; g.fillStyle = pal[i & 3]; poly(g, [x - 1.8, y, x + 1.8, y, x + sw, y - 4]); }
    glow(g, 0, 26, 60, '#bfe8ff', 0.1);
  },
  over(g, t, V) { snowfall(g, t, V, 44, 0.55, 1.0, 0.8, 500); },
  solid(g, s) {
    paintSolid(g, s, {
      body: [[0, '#eef5fd'], [0.5, '#c4d8f0'], [1, '#7f9cc8']], band: ['#ffffff', '#e2edfa'], bandH: 3.2, lip: '#ffffff', ledge: '#4cc4f4', edge: 'rgba(16,38,86,.92)', wall: 0.3,
      tex(g, s) {
        const r = rng(hash(s.id) + 11); g.strokeStyle = 'rgba(70,104,160,.5)'; g.lineWidth = 0.45; let row = 0;
        for (let y = s.top - 4; y > s.bottom - 2; y -= 6, row++) { g.beginPath(); g.moveTo(s.x0, y); g.lineTo(s.x1, y); g.stroke(); for (let x = s.x0 + (row % 2) * 6; x < s.x1; x += 12) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 6); g.stroke(); } }
        g.fillStyle = 'rgba(255,255,255,.55)'; row = 0; for (let y = s.top - 4; y > s.bottom - 2; y -= 6, row++) for (let x = s.x0 + (row % 2) * 6; x < s.x1; x += 12) g.fillRect(x + 0.7, y - 1.6, 4, 0.6);
        g.fillStyle = 'rgba(100,140,200,.18)'; for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(s.x0 + r() * (s.x1 - s.x0), s.bottom + r() * 20, 4 + r() * 6, 1.4 + r() * 2, 0, 0, TAU); g.fill(); }
      },
      bandEdge(g, s, bh) { const r = rng(hash(s.id)); g.fillStyle = '#e2edfa'; for (let x = s.x0; x < s.x1; x += 3.4) { g.beginPath(); g.ellipse(x + 1.7, s.top - bh, 1.9, 0.6 + r() * 1.4, 0, 0, TAU); g.fill(); } g.fillStyle = 'rgba(120,160,220,.35)'; g.fillRect(s.x0, s.top - bh - 0.1, s.x1 - s.x0, 0.35); },
      after(g, s) { const r = rng(hash(s.id) + 31); for (let i = 0; i < 18; i++) { const x = s.x0 + 3 + r() * (s.x1 - s.x0 - 6), l = 2.5 + r() * 6.5; poly(g, [x - 0.7, s.bottom + 0.2, x + 0.7, s.bottom + 0.2, x + 0.05, s.bottom - l], 'rgba(190,232,255,.95)'); g.fillStyle = 'rgba(255,255,255,.8)'; poly(g, [x - 0.2, s.bottom, x + 0.1, s.bottom, x - 0.05, s.bottom - l * 0.7]); } },
    });
  },
  plat(g, x0, x1, y) { paintPlat(g, x0, x1, y, SNOW_PLAT); },
  frontY0: -46,
};
// ---------------------------------------------------------------------------------------------- POND DOCK (sunset over water)
const DOCK_PLAT = Object.assign({}, ROPE_PLAT, { top: '#dba767', bot: '#855526', cap: '#4a2e14' });
const DOCK_PYL = [-84, -42, 0, 42, 84];
ART.dock = {
  sky(g, w, h) {
    g.fillStyle = grad(g, 0, 0, 0, h, [[0, '#4a62b8'], [0.3, '#a07ab8'], [0.55, '#f09a84'], [0.75, '#ffc88a'], [1, '#fff0c8']]); g.fillRect(0, 0, w, h);
    const sx = w * 0.64, sy = h * 0.56; g.fillStyle = rgrad(g, sx, sy, 0, h * 0.6, [[0, 'rgba(255,240,190,.95)'], [0.12, 'rgba(255,200,130,.6)'], [1, 'rgba(255,170,120,0)']]); g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff6d8'; g.beginPath(); g.arc(sx, sy, h * 0.055, 0, TAU); g.fill();
  },
  layers: [
    { p: 0.05, py: 1, base: 4, g: 1, rcap: 5, y0: -30, y1: 62, floor: '#4a4a8c',
      paint(g, x0, x1, y0, y1, r) {
        hills(g, x0, x1, 2, 20, 80, 41, '#8c78b8', y0); hills(g, x0, x1, -10, 12, 46, 43, '#6a62a4', y0);
        const lx = 96; g.fillStyle = '#f4f0f0'; poly(g, [lx - 4.2, -14, lx - 2.6, 24, lx + 2.6, 24, lx + 4.2, -14]); g.fillStyle = '#d04a4a'; poly(g, [lx - 3.8, -2, lx - 3.3, 6, lx + 3.3, 6, lx + 3.8, -2]); poly(g, [lx - 3, 14, lx - 2.7, 20, lx + 2.7, 20, lx + 3, 14]);
        g.fillStyle = '#3a3a5a'; g.fillRect(lx - 3.4, 24, 6.8, 1.2); g.fillStyle = '#fff2a0'; g.fillRect(lx - 2.2, 25.2, 4.4, 3.8); g.fillStyle = '#3a3a5a'; poly(g, [lx - 3.4, 29, lx, 33.4, lx + 3.4, 29]);
      },
      anim(g, t) { const a = Math.sin(t * 0.03), k = 0.35 + 0.65 * Math.max(0, a); g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgba(255,240,170,${0.2 * k})`; poly(g, [96, 27, 96 - 70, 33, 96 - 70, 21]); g.restore(); glow(g, 96, 27, 12, '#fff2a0', 0.7 * k + 0.2); } },
    { p: 0.14, py: 1, base: 4, g: 1, rcap: 5, y0: -30, y1: 50, floor: '#1f3a4c',
      paint(g, x0, x1, y0, y1, r) {
        g.fillStyle = '#1f3a4c'; g.fillRect(x0, y0, x1 - x0, -10 - y0);
        for (let x = x0; x < x1; x += 4 + r() * 8) pine(g, x, -14 + r() * 3, 18 + r() * 24, 8 + r() * 6, r() < 0.5 ? '#274e5a' : '#2e5a60');
        hills(g, x0, x1, -16, 2, 30, 45, '#1f3a4c', y0);
        const bx = -60; g.fillStyle = '#6a3c2a'; fr(g, bx, -14, bx + 18, -4); poly(g, [bx - 2, -4, bx + 9, 4, bx + 20, -4], '#4a2a22'); g.fillStyle = '#ffd27a'; fr(g, bx + 3, -11, bx + 6, -7); fr(g, bx + 12, -11, bx + 15, -7);
      } },
  ],
  mid: {
    bounds: { x0: -236, x1: 236, y0: -50, y1: 60 }, R: 5.6,
    paint(g, B, r, st) {
      const wy = st.theme.waterY;
      for (const px of [-112, 112]) { g.fillStyle = '#4e3018'; g.fillRect(px - 1.5, wy - 6, 3, 15); g.fillStyle = '#6a4524'; g.fillRect(px - 1.9, 8, 3.8, 1.2); g.fillStyle = '#c9a25c'; g.fillRect(px - 1.6, 4, 3.2, 1); g.fillRect(px - 1.6, 2, 3.2, 1); }
      const bx = -138; g.fillStyle = '#7a4a2a'; poly(g, [bx - 13, wy + 3, bx + 13, wy + 3, bx + 8, wy - 3.6, bx - 8, wy - 3.6]); g.fillStyle = '#c28a52'; fr(g, bx - 13, wy + 3, bx + 13, wy + 3.8); g.fillStyle = '#4a2a16'; fr(g, bx - 9, wy + 0.4, bx + 9, wy + 1); g.fillStyle = '#e8e0d0'; fr(g, bx - 1, wy + 3.8, bx + 1, wy + 11); poly(g, [bx - 1, wy + 11, bx + 8, wy + 6.5, bx + 1, wy + 5.5], '#e24a3c');
    },
  },
  back(g, t, V, st) {
    const wy = st.theme.waterY, x0 = V.x0 - 3, x1 = V.x1 + 3, yb = V.y0 - 3;
    g.fillStyle = vgrad(g, wy, wy - 80, [[0, '#f3a884'], [0.1, '#d68c9c'], [0.35, '#5a74b4'], [1, '#17305a']]);
    g.beginPath(); g.moveTo(x0, yb); for (let x = x0; x <= x1; x += 4) g.lineTo(x, wy + 0.35 * Math.sin(x * 0.2 + t * 0.05)); g.lineTo(x1, yb); g.closePath(); g.fill();
    for (let k = 0; k < 44; k++) { const y = wy - 0.6 - k * 1.5, w = Math.max(1.5, 13 - k * 0.22), a = 0.75 * flick(k, Math.floor(t / 9) + k * 3) * (1 - k / 50), jx = (flick(k, 7) - 0.5) * 6; g.fillStyle = `rgba(255,244,200,${a})`; g.fillRect(30 + jx - w / 2, y, w, 0.34); }
    for (let k = 0; k < 11; k++) { const y = wy - 3 - k * 4.6 - k * k * 0.12, sp = 0.045 * (1 + k * 0.12), L = 6 + k * 0.7, step = 20 + k * 2; g.fillStyle = `rgba(255,255,255,${0.2 - k * 0.012})`; for (let x = Math.floor((V.x0 - 12) / step) * step; x < V.x1 + 12; x += step) { const xx = x + ((k * 13) % step) + ((t * sp) % step); g.fillRect(xx, y, L, 0.3); } }
  },
  midAnim(g, t, V, st) {
    const wy = st.theme.waterY;
    for (const [cx0, dir] of [[-148, 1], [134, -1], [-100, 1], [106, -1]]) for (let i = 0; i < 10; i++) {
      const x = cx0 + dir * i * 2.2 + (i % 3) * 0.7, h = 16 + (i * 7 % 11), sw = Math.sin(t * 0.03 + i * 0.9 + cx0) * 2.2 * (h / 20);
      g.strokeStyle = i % 2 ? '#5a8a3a' : '#4a7a30'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(x, wy - 2); g.quadraticCurveTo(x + sw * 0.3, wy + h * 0.5, x + sw, wy + h); g.stroke();
      if (i % 3 === 0) { g.fillStyle = '#6a3c1e'; g.beginPath(); g.ellipse(x + sw, wy + h + 1.8, 0.7, 2.4, sw * 0.1, 0, TAU); g.fill(); }
    }
    const cyc = Math.floor(t / 420), ph = (t % 420) / 38; if (ph < 1) { const fx = -50 + (cyc * 37 % 100), u = ph, fy = wy + 4 * 4 * u * (1 - u) * 5; g.save(); g.translate(fx + u * 14, fy); g.rotate(Math.atan2(4 * 5 * (1 - 2 * u), 14) * 0.9); g.fillStyle = '#c8dce8'; g.beginPath(); g.ellipse(0, 0, 2.6, 1, 0, 0, TAU); g.fill(); poly(g, [-2.4, 0, -4.4, 1.2, -4.4, -1.2], '#a8c0d4'); g.restore(); }
    if (ph > 0.6 && ph < 3) { const q = (ph - 0.6) / 2.4; g.strokeStyle = `rgba(255,255,255,${0.7 * (1 - q)})`; g.lineWidth = 0.3; g.beginPath(); g.ellipse(-50 + (cyc * 37 % 100), wy, 2 + q * 9, 0.6 + q * 1.2, 0, 0, TAU); g.stroke(); }
    for (let i = 0; i < 2; i++) { const x = -60 + i * 110 + Math.sin(t * 0.011 + i * 2) * 40, y = 12 + i * 10 + Math.sin(t * 0.03 + i) * 4; g.fillStyle = 'rgba(40,40,70,.7)'; g.fillRect(x, y, 1.6, 0.35); g.fillStyle = `rgba(200,240,255,${0.6 + 0.4 * Math.sin(t * 0.8 + i)})`; g.fillRect(x + 0.2, y + 0.4, 1.3, 0.25); }
  },
  over(g, t, V, st) { // ripples around the pylons, over the post bases
    const wy = st.theme.waterY;
    for (let i = 0; i < DOCK_PYL.length; i++) for (let k = 0; k < 2; k++) { const q = ((t * 0.012 + i * 0.31 + k * 0.5) % 1); g.strokeStyle = `rgba(255,255,255,${0.5 * (1 - q)})`; g.lineWidth = 0.3; g.beginPath(); g.ellipse(DOCK_PYL[i], wy, 2.4 + q * 6, 0.5 + q * 1.1, 0, 0, TAU); g.stroke(); }
  },
  front(g, st) {
    const wy = st.theme.waterY, s = st.solids[0];
    for (let i = 0; i < DOCK_PYL.length - 1; i++) { g.strokeStyle = 'rgba(70,44,20,.8)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(DOCK_PYL[i], s.bottom - 1); g.lineTo(DOCK_PYL[i + 1], wy - 3); g.moveTo(DOCK_PYL[i + 1], s.bottom - 1); g.lineTo(DOCK_PYL[i], wy - 3); g.stroke(); }
    for (const x of DOCK_PYL) {
      g.fillStyle = grad(g, x - 1.9, 0, x + 1.9, 0, [[0, '#4a2c14'], [0.5, '#7a4f28'], [1, '#3e2410']]); g.fillRect(x - 1.9, wy - 10, 3.8, s.bottom - (wy - 10) + 0.5);
      g.fillStyle = 'rgba(25,60,100,.55)'; g.fillRect(x - 1.9, wy - 10, 3.8, 10); g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(x - 2.1, wy - 0.15, 4.2, 0.3);
    }
  },
  solid(g, s) {
    paintSolid(g, s, {
      body: [[0, '#bb844c'], [0.5, '#8a5a2c'], [1, '#5a3a1c']], band: ['#e2ab70', '#bf8548'], bandH: 2.2, lip: '#ffe8bc', ledge: '#fff5c8', r: 1.2,
      tex(g, s) {
        const r = rng(hash(s.id) + 6); g.fillStyle = 'rgba(40,22,8,.35)'; g.fillRect(s.x0, s.bottom + 2.6, s.x1 - s.x0, 3.2); g.fillStyle = 'rgba(255,220,160,.2)'; g.fillRect(s.x0, s.bottom + 5.4, s.x1 - s.x0, 0.4);
        g.fillStyle = '#9a9aa6'; for (let x = s.x0 + 8; x < s.x1; x += 14) { g.beginPath(); g.arc(x, s.bottom + 4.2, 0.55, 0, TAU); g.fill(); }
        g.strokeStyle = 'rgba(40,22,8,.3)'; g.lineWidth = 0.3; for (let i = 0; i < 22; i++) { const x = s.x0 + r() * (s.x1 - s.x0), y = s.bottom + 7 + r() * 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 2 + r() * 6, y + (r() - 0.5) * 0.6); g.stroke(); }
        g.fillStyle = 'rgba(70,130,60,.4)'; g.fillRect(s.x0, s.bottom, s.x1 - s.x0, 1.6);
      },
      bandEdge(g, s, bh) { g.fillStyle = 'rgba(50,28,10,.4)'; for (let x = s.x0 + 9; x < s.x1; x += 9) g.fillRect(x, s.top - bh, 0.35, bh - 0.9); g.fillStyle = 'rgba(40,24,10,.55)'; for (let x = s.x0 + 9; x < s.x1; x += 9) { g.beginPath(); g.arc(x - 1.1, s.top - 1.7, 0.22, 0, TAU); g.arc(x + 1.1, s.top - 1.7, 0.22, 0, TAU); g.fill(); } },
      after(g, s) { const r = rng(61); g.lineCap = 'round'; for (let i = 0; i < 12; i++) { const x = s.x0 + 4 + r() * (s.x1 - s.x0 - 8), l = 2 + r() * 5; g.strokeStyle = '#4a8a3a'; g.lineWidth = 0.4; g.beginPath(); g.moveTo(x, s.bottom + 0.2); g.quadraticCurveTo(x + (r() - 0.5) * 2, s.bottom - l * 0.5, x + (r() - 0.5) * 2.4, s.bottom - l); g.stroke(); } },
    });
  },
  plat(g, x0, x1, y) { paintPlat(g, x0, x1, y, DOCK_PLAT); },
  frontY0: -38,
};

// ================================================================================================ cache building
const WORLD = new Map();   // stage.id -> cache (LRU, max 3)
const SKIES = new Map();   // `${id}:${w}x${h}` -> canvas
const THUMBS = new Map();  // `${id}:${w}x${h}` -> canvas

export const stageArtIds = Object.keys(ART);
export function clearStageCache() { WORLD.clear(); SKIES.clear(); THUMBS.clear(); }

function artOf(stage) { return ART[stage.id] || ART.backyard; }
const layerScale = (L, ppu) => L.base * Math.pow(ppu / 4, L.g);

function makeBmp(x0, yTop, wU, hU, R, paint) {
  let r = R; if (wU * r > MAX_PX) r = MAX_PX / wU; if (hU * r > MAX_PX) r = MAX_PX / hU;
  const cv = newCanvas(wU * r, hU * r), g = cv.getContext('2d');
  g.setTransform(r, 0, 0, -r, -x0 * r, yTop * r); g.lineJoin = 'round';
  paint(g);
  return { cv, ox: x0, oyTop: yTop, wU, hU, R: r };
}

// ppuMin/ppuMax: the on-screen scale range this cache must serve; res: bitmap resolution relative to ppuMax
function buildWorld(stage, covW, ppuMin, ppuMax, res) {
  const art = artOf(stage), cam = stage.cam, ext = stageExtents(stage), seed = hash(stage.id);
  const C = { id: stage.id, covW, ppuMin, ppuMax, res, layers: [], movers: {} };
  art.layers.forEach((L, i) => {
    const Smin = layerScale(L, ppuMin), Smax = layerScale(L, ppuMax);
    const half = (covW / 2) / Smin + 24;
    const lx0 = cam.minX * L.p - half, lx1 = cam.maxX * L.p + half;
    const R = Math.max(0.5, Math.min(L.rcap || 99, Smax * 0.95 * res));
    C.layers.push(makeBmp(lx0, L.y1, lx1 - lx0, L.y1 - L.y0, R, g => L.paint(g, lx0, lx1, L.y0, L.y1, rng(seed + i * 977), stage)));
  });
  const mb = art.mid.bounds || { x0: ext.x0 - 90, x1: ext.x1 + 90, y0: ext.y0 - 40, y1: 100 };
  C.mid = makeBmp(mb.x0, mb.y1, mb.x1 - mb.x0, mb.y1 - mb.y0, Math.min(8, (art.mid.R || 7) * ppuMax / 7.8 * res), g => art.mid.paint(g, mb, rng(seed + 31), stage));
  const fy1 = Math.max(ext.y1 + 8, 12), fy0 = art.frontY0 != null ? Math.min(ext.y0 - 10, art.frontY0) : ext.y0 - 10;
  const fb = { x0: ext.x0 - 12, x1: ext.x1 + 12, y0: Math.min(fy0, ext.y0 - 10), y1: fy1 };
  C.front = makeBmp(fb.x0, fb.y1, fb.x1 - fb.x0, fb.y1 - fb.y0, Math.min(8.5, 8 * ppuMax / 7.8 * res), g => {
    for (const s of stage.solids) art.solid(g, s, stage);
    for (const p of stage.plats) if (!p.move) art.plat(g, p.x0, p.x1, p.y, p, stage);
    if (art.front) art.front(g, stage, fb, rng(seed + 57));
  });
  for (const p of stage.plats) if (p.move) {
    const hw = (p.x1 - p.x0) / 2, pad = 3, top = 4, bot = -(art.moverDepth || 9);
    const B = makeBmp(-hw - pad, top, 2 * hw + 2 * pad, top - bot, Math.min(8.5, 8 * ppuMax / 7.8 * res), g => art.plat(g, -hw, hw, 0, p, stage));
    B.hw = hw; C.movers[p.id] = B;
  }
  return C;
}

function ensure(stage, w) {
  let C = WORLD.get(stage.id);
  const cam = stage.cam, covW = Math.max(1920, w);
  if (C && C.covW >= w && C.res === 1.03) { WORLD.delete(stage.id); WORLD.set(stage.id, C); return C; }
  C = buildWorld(stage, covW, cam.zoomMin * PPU1 * 0.85, cam.zoomMax * PPU1, 1.03);
  WORLD.set(stage.id, C);
  while (WORLD.size > 3) WORLD.delete(WORLD.keys().next().value);
  return C;
}
function skyOf(stage, w, h, art) {
  const key = `${stage.id}:${w}x${h}`; let c = SKIES.get(key);
  if (!c) { c = newCanvas(w, h); art.sky(c.getContext('2d'), w, h, stage); SKIES.set(key, c); if (SKIES.size > 8) SKIES.delete(SKIES.keys().next().value); }
  return c;
}

// crop-aware bitmap blit. (sx0, sy0) = screen position of the bitmap's top-left corner, S = screen px per bitmap unit
function blit(ctx, B, S, sx0, sy0, vw, vh) {
  const dw = B.wU * S, dh = B.hU * S;
  const l = Math.max(0, -sx0), t = Math.max(0, -sy0), r = Math.min(dw, vw - sx0), b = Math.min(dh, vh - sy0);
  if (r - l < 0.5 || b - t < 0.5) return;
  const k = B.R / S;
  ctx.drawImage(B.cv, l * k, t * k, (r - l) * k, (b - t) * k, sx0 + l, sy0 + t, r - l, b - t);
}

function viewOf(cx, cy, px, py, S, w, h) { return { x0: cx * px - w / (2 * S), x1: cx * px + w / (2 * S), y0: cy * py - h / (2 * S), y1: cy * py + h / (2 * S), S }; }

function backImpl(ctx, stage, cam, t, w, h, C, sky) {
  const art = artOf(stage), ppu = cam.pxPerU, cx = cam.cx, cy = cam.cy;
  ctx.save();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sky, 0, 0, w, h);
  if (art.skyAnim) art.skyAnim(ctx, t, w, h, stage);
  for (let i = 0; i < art.layers.length; i++) {
    const L = art.layers[i], B = C.layers[i], S = layerScale(L, ppu), py = L.py == null ? L.p : L.py;
    const sx0 = w / 2 + (B.ox - cx * L.p) * S, sy0 = h / 2 - (B.oyTop - cy * py) * S;
    blit(ctx, B, S, sx0, sy0, w, h);
    const bottom = sy0 + B.hU * S;
    if (bottom < h) { ctx.fillStyle = L.floor; ctx.fillRect(0, bottom - 0.5, w, h - bottom + 0.5); }
    if (L.anim) { ctx.save(); ctx.transform(S, 0, 0, -S, w / 2 - cx * L.p * S, h / 2 + cy * py * S); L.anim(ctx, t, viewOf(cx, cy, L.p, py, S, w, h), stage); ctx.restore(); }
  }
  ctx.save(); ctx.transform(ppu, 0, 0, -ppu, w / 2 - cx * ppu, h / 2 + cy * ppu);
  const V = viewOf(cx, cy, 1, 1, ppu, w, h);
  if (art.back) art.back(ctx, t, V, stage);
  ctx.restore();
  blit(ctx, C.mid, ppu, w / 2 + (C.mid.ox - cx) * ppu, h / 2 - (C.mid.oyTop - cy) * ppu, w, h);
  if (art.midAnim) { ctx.save(); ctx.transform(ppu, 0, 0, -ppu, w / 2 - cx * ppu, h / 2 + cy * ppu); art.midAnim(ctx, t, V, stage); ctx.restore(); }
  ctx.restore();
}

function frontImpl(ctx, stage, cam, t, w, h, C, opt) {
  const art = artOf(stage), ppu = cam.pxPerU, cx = cam.cx, cy = cam.cy;
  ctx.save();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  blit(ctx, C.front, ppu, w / 2 + (C.front.ox - cx) * ppu, h / 2 - (C.front.oyTop - cy) * ppu, w, h);
  for (const p of stage.plats) {
    if (!p.move) continue;
    const B = C.movers[p.id], r = platRect(p, t), mx = (r.x0 + r.x1) / 2;
    blit(ctx, B, ppu, w / 2 + (mx + B.ox - cx) * ppu, h / 2 - (r.y + B.oyTop - cy) * ppu, w, h);
  }
  ctx.save(); ctx.transform(ppu, 0, 0, -ppu, w / 2 - cx * ppu, h / 2 + cy * ppu);
  const V = viewOf(cx, cy, 1, 1, ppu, w, h);
  // ledge glints: a soft pulsing spark on every grabbable corner
  const pulse = 0.5 + 0.5 * Math.sin(t * 0.09);
  ctx.globalCompositeOperation = 'lighter';
  for (const s of stage.solids) for (const side of ['L', 'R']) {
    if (!s['ledge' + side]) continue;
    const x = side === 'L' ? s.x0 : s.x1;
    if (x < V.x0 - 5 || x > V.x1 + 5) continue;
    ctx.fillStyle = rgrad(ctx, x, s.top, 0, 2.8, [[0, `rgba(255,248,200,${0.22 + 0.28 * pulse})`], [1, 'rgba(255,248,200,0)']]);
    ctx.beginPath(); ctx.arc(x, s.top, 2.8, 0, TAU); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  if (art.over) art.over(ctx, t, V, stage);
  if (opt && opt.thumb) opt.thumb(ctx, stage, t);
  ctx.restore();
  ctx.restore();
}

// optional: build every cache of a stage up front (call once while the match loads so the first frame does not hitch)
export function warmStage(stage, w = 1280, h = 720) { if (typeof document === 'undefined' || !stage) return; ensure(stage, w); skyOf(stage, w, h, artOf(stage)); }
export function drawStageBack(ctx, stage, cam, t, w, h) {
  if (typeof document === 'undefined' || !stage) return;
  const art = artOf(stage);
  backImpl(ctx, stage, cam, t, w, h, ensure(stage, w), skyOf(stage, w, h, art));
}
export function drawStageFront(ctx, stage, cam, t, w, h) {
  if (typeof document === 'undefined' || !stage) return;
  frontImpl(ctx, stage, cam, t, w, h, ensure(stage, w));
}

export function makeThumb(stage, w = 256, h = 144) {
  const key = `${stage.id}:${w}x${h}`;
  let base = THUMBS.get(key);
  if (!base) {
    const ext = stageExtents(stage), art = artOf(stage);
    const xSpan = ext.x1 - ext.x0 + 60, ySpan = Math.max(ext.y1 - ext.y0 + 56, xSpan * h / w * 0.85);
    const ppu = Math.min(w / xSpan, h / ySpan);
    const cam = { cx: (ext.x0 + ext.x1) / 2, cy: ext.y0 - 14 + (h / ppu) / 2, pxPerU: ppu, w, h };
    // the layer / mid caches are built for exactly this scale
    const C = buildWorld(stage, w, ppu * 0.8, ppu * 1.25, 1.7);
    base = newCanvas(w, h); const g = base.getContext('2d');
    backImpl(g, stage, cam, 40, w, h, C, skyOf(stage, w, h, art));
    frontImpl(g, stage, cam, 40, w, h, C, {
      thumb(ctx, st) {
        // schematic emphasis: thick bright bars on every platform, dots on every ledge, arrows on movers
        const px = 1 / ppu, th = Math.max(2.4 * px, 1.6);
        for (const p of st.plats) {
          const r = platRect(p, 40);
          ctx.fillStyle = 'rgba(10,8,24,.85)'; ctx.fillRect(r.x0 - px, r.y - th - px, r.x1 - r.x0 + 2 * px, th + 2 * px);
          ctx.fillStyle = p.move ? '#ffd23c' : '#fff3c8'; ctx.fillRect(r.x0, r.y - th, r.x1 - r.x0, th);
        }
        ctx.fillStyle = '#fff7c8';
        for (const s of st.solids) for (const side of ['L', 'R']) if (s['ledge' + side]) { ctx.beginPath(); ctx.arc(side === 'L' ? s.x0 : s.x1, s.top, 2.2 * px, 0, TAU); ctx.fill(); }
      },
    });
    THUMBS.set(key, base);
  }
  const out = newCanvas(w, h); out.getContext('2d').drawImage(base, 0, 0);
  return out;
}
