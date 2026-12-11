// engine/hudart.js -- HUD / overlay art for the battle renderer. ONLY assets extracted from the Backyard Football ISO (nothing drawn by code, no system fonts):
//   fonts        assets/ui/fonts/bysbody|bysmid|bysbig|bysui.ttf   = the ISO's own bitmap charsets (cards-res charset5/4, create-player-res charset13, records-res charset8)
//   HUD plate    assets/football/scoreboard.png                    = overview-art image406 (JSN scoreboard frame), cut into a 3x3 slice plate; its blue footer strip is palette-swapped
//                                                                    to the player colour (same recolour idea as the game's own costume slots)
//   ring         assets/football/ring.png                          = makeplay-res image1828 (white ring), tinted to the player colour: portrait rings, stock rings
//   arrows       assets/ui/cursors/moveUpWhite|moveUpYellow.png    = helogo image10 / image11 (chunky up arrows): name-tag pointer and off-screen indicators
//   loading      assets/ui/backgrounds/footballPattern.png + assets/ui/icons/footballBrown*.png (4-frame spinning football), no text
// Safe to import in Node (nothing touches the DOM until ensureFonts() / ensureArt() is called in a browser).
import { loadImage, assetUrl } from './sprites.js';

export const FONT = { body: 'bysbody', mid: 'bysmid', big: 'bysbig', ui: 'bysui' };

// ---------------------------------------------------------------- fonts
let fontsP = null, fontsOk = false;
export function ensureFonts() {
  if (fontsP || typeof document === 'undefined' || !document.fonts) return fontsP;
  fontsP = Promise.all(Object.values(FONT).map(async (fam) => {
    let have = false;
    try { document.fonts.forEach((ff) => { if (String(ff.family).replace(/["']/g, '') === fam) have = true; }); } catch (e) { /* ignore */ }
    if (!have && typeof FontFace !== 'undefined') document.fonts.add(new FontFace(fam, `url(${assetUrl('ui/fonts/' + fam + '.ttf')}) format("truetype")`, { weight: '100 900' }));
    await document.fonts.load(`20px ${fam}`, 'AB 0123');
  })).then(() => { fontsOk = true; }).catch((e) => { console.warn('[hudart] ISO fonts failed to load', e); });
  return fontsP;
}
export const fontsReady = () => fontsOk;

// ---------------------------------------------------------------- art
export const art = { ready: false, plate: null, ring: null, arrowW: null, arrowY: null, bg: null, ball: [] };
let artP = null;
export function ensureArt() {
  if (artP || typeof document === 'undefined') return artP;
  artP = (async () => {
    const [plate, ring, arrowW, arrowY, bg, ...ball] = await Promise.all([
      loadImage('football/scoreboard.png'), loadImage('football/ring.png'), loadImage('ui/cursors/moveUpWhite.png'), loadImage('ui/cursors/moveUpYellow.png'),
      loadImage('ui/backgrounds/footballPattern.png'),
      loadImage('ui/icons/footballBrown.png'), loadImage('ui/icons/footballBrown_f1.png'), loadImage('ui/icons/footballBrown_f2.png'), loadImage('ui/icons/footballBrown_f3.png'),
    ]);
    art.plate = plate; art.ring = ring; art.arrowW = arrowW; art.arrowY = arrowY; art.bg = bg; art.ball = ball.filter(Boolean);
    art.ready = true;
  })().catch((e) => { console.warn('[hudart] art failed to load', e); });
  return artP;
}

// ---------------------------------------------------------------- colour helpers (a hex string in, a canvas of the ISO image recoloured out; cached)
const hexRGB = (hex) => { let h = String(hex || '#fff').replace('#', ''); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; const n = parseInt(h, 16) || 0xffffff; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tintCache = new Map();
// multiply tint: white stays the colour, black outlines stay black, transparency kept
export function tinted(img, hex) {
  if (!img || !img.width) return null;
  const key = (img.src || '') + '|' + hex; let c = tintCache.get(key);
  if (c) return c;
  c = mkCanvas(img.width, img.height); const g = c.getContext('2d');
  g.drawImage(img, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = hex; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-in'; g.drawImage(img, 0, 0);
  tintCache.set(key, c); return c;
}
// palette swap of the scoreboard's blue footer strip (R,G < B) to the player colour, keeping its shading
function recolorPlate(img, hex) {
  const key = 'plate|' + hex; let c = tintCache.get(key);
  if (c) return c;
  c = mkCanvas(img.width, img.height); const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, c.width, c.height), d = id.data, col = hexRGB(hex);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] && d[i + 2] > d[i] + 60 && d[i + 2] > d[i + 1] + 60) { const k = d[i + 2] / 255; d[i] = col[0] * k; d[i + 1] = col[1] * k; d[i + 2] = col[2] * k; }
  }
  g.putImageData(id, 0, 0); tintCache.set(key, c); return c;
}

// ---------------------------------------------------------------- the plate: scoreboard.png cut 3x3 (source px: x 0..157, y 25..92)
//   columns  L x0..6  | M x6..100 (flat dark / flat blue, left of the column divider)  | R x151..157        rows  T y25..28 (white line + dark) | Mv y28..48 (flat dark) | B y73..92 (white line, blue strip, border)
//   footer:false uses the last 3 rows of B (white line + black border) as the bottom edge instead of the whole blue strip.
export function plateMetrics(k, footer = true) { return { top: 3 * k, bottom: (footer ? 19 : 3) * k, side: 6 * k }; }
export function drawPlate(ctx, x, y, w, h, k, hex, footer = true) {
  const img = art.plate; if (!img) return false;
  const src = hex ? recolorPlate(img, hex) : img, m = plateMetrics(k, footer);
  const sw = 157, cw = 6;   // sw: full source width; the side slices are 6 px; the middle slice is x6..100
  const by = footer ? 73 : 89, bh = footer ? 19 : 3;
  ctx.save(); ctx.imageSmoothingEnabled = false;
  const mid = (sy, sh, dy, dh) => {
    ctx.drawImage(src, 0, sy, cw, sh, x, dy, m.side, dh);
    ctx.drawImage(src, 6, sy, 94, sh, x + m.side, dy, w - 2 * m.side, dh);   // x6..100: flat dark / flat blue (stops before the scoreboard's column divider at x105)
    ctx.drawImage(src, sw - cw, sy, cw, sh, x + w - m.side, dy, m.side, dh);
  };
  mid(25, 3, y, m.top);
  mid(28, 20, y + m.top, Math.max(1, h - m.top - m.bottom));
  mid(by, bh, y + h - m.bottom, m.bottom);
  ctx.restore();
  return true;
}

// ---------------------------------------------------------------- ring / arrows
export function drawRing(ctx, cx, cy, r, hex, alpha = 1) {
  const img = art.ring; if (!img) return false;
  const s = hex ? tinted(img, hex) : img; if (!s) return false;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.imageSmoothingEnabled = false;
  ctx.drawImage(s, 0, 0, img.width, img.height, cx - r, cy - r, r * 2, r * 2);
  ctx.restore(); return true;
}
// up-arrow cursor, drawn pointing at angle `ang` (radians, 0 = right, y down), `size` px tall
export function drawArrow(ctx, x, y, ang, size, hex, yellow) {
  const img = yellow ? art.arrowY : art.arrowW; if (!img) return false;
  const s = hex ? tinted(img, hex) : img; if (!s) return false;
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang + Math.PI / 2); ctx.imageSmoothingEnabled = false;
  ctx.drawImage(s, 0, 0, img.width, img.height, -size / 2, -size / 2, size, size);
  ctx.restore(); return true;
}

// ---------------------------------------------------------------- loading screen (ISO green football pattern + the ISO spinning football; no text)
export function drawLoading(ctx, w, h) {
  ensureArt();
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, w, h);
  if (art.bg) { const p = ctx.createPattern(art.bg, 'repeat'); if (p) { ctx.fillStyle = p; ctx.fillRect(0, 0, w, h); } }
  if (art.ball.length) {
    const t = typeof performance !== 'undefined' ? performance.now() : 0, f = art.ball[Math.floor(t / 110) % art.ball.length], sc = Math.max(1, Math.round(Math.min(w, h) / 240));
    ctx.drawImage(f, Math.round(w / 2 - (f.width * sc) / 2), Math.round(h / 2 - (f.height * sc) / 2), f.width * sc, f.height * sc);
  }
  ctx.restore();
}
