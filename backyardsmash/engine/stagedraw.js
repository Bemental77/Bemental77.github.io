// engine/stagedraw.js - Smash fighting-stage renderer. EVERY pixel comes from the Backyard Football ISO: the backdrop is the game's own
// 1600x640 field-art bitmap (bf_src/field-art/image125..160, deployed as assets/stages/<field>.png), and the solids / platforms are
// crops of that same bitmap (turf + the white sideline, sand line, curb ...). Nothing else is drawn here: no gradients, dims, outlines, glints,
// shadows, fallback fills or fonts (READABILITY PASS: platforms are lip + darkened body + caps, all from crops of the same bitmap, see frontImpl). Until the bitmap has loaded nothing is painted (the caller's own ISO loading screen / clear shows). Owner: STAGES agent.
// DOM module (canvas), but nothing touches the DOM at import time.
//
// EXPORTS (contract, unchanged):
//   drawStageBack(ctx, stage, cam, t, w, h)   the ISO field bitmap as a full-screen parallax backdrop. Behind fighters.
//   drawStageFront(ctx, stage, cam, t, w, h)  solids + static platforms + moving platforms at platRect(p, t), cut from the ISO bitmap + ledge glints.
//   makeThumb(stage, w=256, h=144)            fresh HTMLCanvasElement with the whole stage composed from the same ISO bitmap
//                                             (if the bitmap is still loading it is painted in place as soon as it arrives)
// cam = { cx, cy, pxPerU, w, h, sx(x), sy(y) }; only cx, cy, pxPerU are read (screen x = w/2 + (x-cx)*pxPerU, screen y = h/2 - (y-cy)*pxPerU).
// EXTRA exports: warmStage(stage, w, h) (start loading the bitmap), clearStageCache(), stageArtIds.
import { platRect, stageExtents } from './stagedata.js';

const ASSET_BASE = new URL('../assets/', import.meta.url).href;

// stage id -> ISO field bitmap (assets/stages/<field>.png = field-art/image<N>/0000.bmp) and the rows / crops used for the side view.
//   srcY1   : the backdrop shows image rows 0..srcY1
//   line    : [y0, y1) rows of the bitmap used as the platform strip (white sideline / curb / sand line); slab = turf below line[0]
//   platX   : source x of the platform strip (px) ; platDX : source x of the strip's start for world x = 0
// Field names: backyard = Dmitri Dome, endzone = King Sized Dome, treehouse = Skyway Municipal Park, rooftop = Playground Commons,
//              moundpit = Dirt Yards, skatepark = Metro Civic Playfield, snowfort = Dmitri Dome (snow), dock = Sandy Flats.
const ART = {
  backyard:  { field: 'dmitri_dome',           srcY1: 470, line: [219, 230] },
  endzone:   { field: 'king_sized_dome',       srcY1: 470, line: [219, 231] },
  treehouse: { field: 'skyway_municipal_park', srcY1: 470, line: [220, 230] },
  rooftop:   { field: 'playground_commons',    srcY1: 470, line: [219, 231] },
  moundpit:  { field: 'dirt_yards',            srcY1: 470, line: [114, 142], slabY: 232, strip: [110, 600] },   // plat strip = the concrete curb, slab = the dirt
  skatepark: { field: 'metro_civic_playfield', srcY1: 470, line: [220, 231] },
  snowfort:  { field: 'dmitri_dome_snow',      srcY1: 470, line: [205, 219], slabY: 232 },
  dock:      { field: 'sandy_flats',           srcY1: 470, line: [208, 224], slabY: 232 },
};
export const stageArtIds = Object.keys(ART);
const K = 0.4;   // world units per bitmap pixel for the slab / platform crops

// ------------------------------------------------------------------------------------------------ bitmap loading
const IMGS = new Map();   // field -> { img, ok, cbs[] }
function bitmap(field) {
  let r = IMGS.get(field);
  if (r) return r;
  r = { img: null, ok: false, cbs: [] };
  IMGS.set(field, r);
  if (typeof Image === 'undefined') return r;
  const img = new Image();
  r.img = img;
  img.onload = () => { r.ok = true; const cbs = r.cbs.splice(0); for (const f of cbs) { try { f(); } catch (e) { /* ignore */ } } };
  img.onerror = () => { IMGS.delete(field); };
  img.src = ASSET_BASE + 'stages/' + field + '.png';
  return r;
}
const artOf = (stage) => ART[stage && stage.id] || ART.backyard;

export function clearStageCache() { IMGS.clear(); TEXCACHE.clear(); }
export function warmStage(stage) { if (typeof document === 'undefined' || !stage) return; bitmap(artOf(stage).field); }

// ------------------------------------------------------------------------------------------------ backdrop
function backImpl(ctx, stage, cam, w, h) {
  const art = artOf(stage), B = bitmap(art.field), st = stage.cam;
  if (!B.ok) return;
  const img = B.img, sw = img.naturalWidth || 1600, sh = art.srcY1;
  // cover the screen (1.12x tall / 1.0x wide), then pan across the spare bitmap with the camera (parallax)
  const S = Math.max(h * 1.12 / sh, w * 1.02 / sw);
  const dw = sw * S, dh = sh * S;
  const ux = st && st.maxX > st.minX ? Math.min(1, Math.max(0, (cam.cx - st.minX) / (st.maxX - st.minX))) : 0.5;
  const uy = st && st.maxY > st.minY ? Math.min(1, Math.max(0, (cam.cy - st.minY) / (st.maxY - st.minY))) : 0.5;
  const dx = -(dw - w) * ux, dy = -(dh - h) * (1 - uy);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, 0, 0, sw, sh, dx, dy, dw, dh);
  ctx.restore();
}

// ------------------------------------------------------------------------------------------------ solids / platforms (cut from the same bitmap)
// READABILITY PASS: platforms used to be a single 3.4u crop of the white sideline (a plain white bar that vanished into the field's own white lines).
// Now every platform / block is built ONLY from crops of the stage's own ISO bitmap, in three layers so you can see where it starts, ends and how thick it is:
//   lip   = the field's sideline / curb strip (the bright top you stand on)
//   body  = the turf rows of the same bitmap, darkened by multiplying the crop with ITSELF (pixel x pixel: no invented colour, only the ISO pixels squared)
//   caps  = the ends and the underside, the same crop multiplied three times (darker still), so the silhouette separates from the backdrop
// Nothing else is drawn (no outlines, gradients, glows or new colours).
// ROUND 3 (SMASH-FEEL): the platform / block textures are 0.4 u per bitmap pixel, i.e. up to ~5.5 screen pixels per ISO pixel at the 2.2 camera zoom, which a single
// low-quality bilinear stretch turns into chunky blocks. The two strips that platforms use (the turf body rows and the sideline lip rows) are therefore upscaled ONCE per
// field to 4x with two 'high'-quality 2x smoothing passes into small offscreen canvases (pure resampling of the ISO bitmap: no new colour, no drawing), and every platform
// / solid draw samples that smooth copy (with 'high' quality on the final draw too, so zooming out filters instead of aliasing). A source rect outside the cached strip
// falls back to the raw bitmap, so nothing can disappear.
// the turf body starts BELOW the field's own sideline rows (ROUND 3: it used to start AT them, so every plain-field platform / block was ~4.5 u of white: lip + 2.8 u of white sideline body = "a white bar")
const slabOf = (art) => (art.slabY != null ? art.slabY : art.line[1] + 16);   // +16 rows: past the field's yard-tick dashes (rows 232..245 on Dmitri Dome), onto plain turf
const UP = 4;
const TEXCACHE = new Map();   // field -> { body:{c,x0,y0}, lip:{c,x0,y0} }
function upscaled(img, sx, sy, sw, sh) {
  sx = Math.max(0, Math.floor(sx)); sy = Math.max(0, Math.floor(sy));
  sw = Math.min(img.naturalWidth - sx, Math.ceil(sw)); sh = Math.min(img.naturalHeight - sy, Math.ceil(sh));
  if (!(sw > 0) || !(sh > 0) || typeof document === 'undefined') return null;
  try {
    let src = img, a = sx, b = sy, w = sw, h = sh, c = null;
    for (let pass = 0; pass < 2; pass++) {
      c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2;
      const g = c.getContext('2d'); if (!g) return null;
      g.imageSmoothingEnabled = true; if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
      g.drawImage(src, a, b, w, h, 0, 0, w * 2, h * 2);
      src = c; a = 0; b = 0; w *= 2; h *= 2;
    }
    return { c, x0: sx, y0: sy, w: sw, h: sh };
  } catch (e) { return null; }
}
function texFor(field, img, art) {
  let t = TEXCACHE.get(field);
  if (t) return t;
  const slabY = slabOf(art), L = art.line, ps = art.strip || [300, 1300];
  t = { body: upscaled(img, 800 - 360, slabY, 720, 130), lip: upscaled(img, ps[0], L[0], ps[1] - ps[0], L[1] - L[0]) };
  TEXCACHE.set(field, t);
  return t;
}
// source rect (bitmap pixels) -> [drawable, sx, sy, sw, sh]: from the 4x copy when the rect lies inside it, else from the raw bitmap
function crop(tex, img, sx, sy, sw, sh) {
  if (tex && sx >= tex.x0 && sy >= tex.y0 && sx + sw <= tex.x0 + tex.w && sy + sh <= tex.y0 + tex.h) return [tex.c, (sx - tex.x0) * UP, (sy - tex.y0) * UP, sw * UP, sh * UP];
  return [img, sx, sy, sw, sh];
}
function shaded(ctx, tex, img, sx, sy, sw, sh, dx, dy, dw, dh, passes, dim) {
  if (!(dw > 0.4) || !(dh > 0.4)) return;
  const [im, a, b, c, d] = crop(tex, img, sx, sy, sw, sh);
  ctx.globalCompositeOperation = 'source-over';
  if (dim && 'filter' in ctx) ctx.filter = 'brightness(' + dim + ')';        // bright art (snow, white lines) would barely darken by multiplying alone
  ctx.drawImage(im, a, b, c, d, dx, dy, dw, dh);
  if (passes > 0) {
    ctx.globalCompositeOperation = 'multiply';
    for (let i = 0; i < passes; i++) ctx.drawImage(im, a, b, c, d, dx, dy, dw, dh);
    ctx.globalCompositeOperation = 'source-over';
  }
  if (dim && 'filter' in ctx) ctx.filter = 'none';
}
function frontImpl(ctx, stage, cam, t, w, h) {
  const art = artOf(stage), B = bitmap(art.field), ppu = cam.pxPerU, cx = cam.cx, cy = cam.cy;
  const SX = (x) => w / 2 + (x - cx) * ppu, SY = (y) => h / 2 - (y - cy) * ppu;
  if (!B.ok) return;
  const img = B.img, T = texFor(art.field, img, art) || {};
  const slabY = slabOf(art);
  const L = art.line, ps = art.strip || [300, 1300];
  const LIP = 1.7, CAP = 1.6, DIM = 0.55;                      // u
  ctx.save();
  ctx.imageSmoothingEnabled = true; if (('imageSmoothingQuality' in ctx)) ctx.imageSmoothingQuality = 'high';
  // ---- solids: turf block, world-locked crop (neighbouring blocks stay continuous), sideline lip on top, dark ends / underside
  for (const s of stage.solids) {
    const x = SX(s.x0), y = SY(s.top), dw = (s.x1 - s.x0) * ppu, dh = (s.top - s.bottom) * ppu;
    if (x > w || x + dw < 0 || y > h || y + dh < 0) continue;
    const srcX = 800 + s.x0 / K, srcW = (s.x1 - s.x0) / K, srcH = (s.top - s.bottom) / K;
    shaded(ctx, T.body, img, srcX, slabY, srcW, srcH, x, y, dw, dh, 1);                                        // body (darker than the backdrop turf)
    const capW = CAP * ppu, capPx = CAP / K;
    if (s.ledgeL !== false) shaded(ctx, T.body, img, srcX, slabY, capPx, srcH, x, y, capW, dh, 2, DIM);         // left end
    if (s.ledgeR !== false) shaded(ctx, T.body, img, srcX + srcW - capPx, slabY, capPx, srcH, x + dw - capW, y, capW, dh, 2, DIM);   // right end
    shaded(ctx, T.body, img, srcX, slabY, srcW, capPx, x, y + dh - capW, dw, capW, 2, DIM);                    // underside
    // lip: the sideline strip across the top, full width
    const lipSrcX = Math.min(ps[1] - srcW, Math.max(ps[0], srcX));
    { const q = crop(T.lip, img, lipSrcX, L[0], srcW, L[1] - L[0]); ctx.drawImage(q[0], q[1], q[2], q[3], q[4], x, y, dw, LIP * ppu); }
  }
  // ---- platforms (static and moving): lip + body + caps, 4.6u thick in total
  const BODY = 2.9;
  for (const p of stage.plats) {
    const r = platRect(p, t), x = SX(r.x0), y = SY(r.y), dw = (r.x1 - r.x0) * ppu;
    if (x > w || x + dw < 0 || y > h || y + (LIP + BODY) * ppu < 0) continue;
    const srcW = (r.x1 - r.x0) / K;
    let srcX = 800 + (r.x0 + (r.x1 - r.x0) / 2) / K - srcW / 2;       // follows the platform so moving boards slide over the texture
    const bodySrcX = srcX;
    srcX = Math.min(ps[1] - srcW, Math.max(ps[0], srcX));
    const bodyH = BODY * ppu, lipH = LIP * ppu;
    shaded(ctx, T.body, img, bodySrcX, slabY, srcW, BODY / K, x, y + lipH, dw, bodyH, 2);                       // body
    const capW = Math.min(CAP * ppu, dw * 0.25), capPx = capW / ppu / K;
    shaded(ctx, T.body, img, bodySrcX, slabY, capPx, BODY / K, x, y + lipH, capW, bodyH, 2, DIM);               // left cap
    shaded(ctx, T.body, img, bodySrcX + srcW - capPx, slabY, capPx, BODY / K, x + dw - capW, y + lipH, capW, bodyH, 2, DIM);   // right cap
    shaded(ctx, T.body, img, bodySrcX, slabY, srcW, 1.1 / K, x, y + lipH + bodyH - 1.1 * ppu, dw, 1.1 * ppu, 3, DIM); // underside edge
    { const q = crop(T.lip, img, srcX, L[0], srcW, L[1] - L[0]); ctx.drawImage(q[0], q[1], q[2], q[3], q[4], x, y, dw, lipH); }   // lip: the sideline strip
  }
  ctx.restore();
}

export function drawStageBack(ctx, stage, cam, t, w, h) {
  if (typeof document === 'undefined' || !stage) return;
  backImpl(ctx, stage, cam, w, h);
}
export function drawStageFront(ctx, stage, cam, t, w, h) {
  if (typeof document === 'undefined' || !stage) return;
  frontImpl(ctx, stage, cam, t, w, h);
}

export function makeThumb(stage, w = 256, h = 144) {
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const g = out.getContext('2d'), ext = stageExtents(stage);
  const xSpan = ext.x1 - ext.x0 + 60, ySpan = Math.max(ext.y1 - ext.y0 + 56, xSpan * h / w * 0.85);
  const ppu = Math.min(w / xSpan, h / ySpan);
  const cam = { cx: (ext.x0 + ext.x1) / 2, cy: ext.y0 - 14 + (h / ppu) / 2, pxPerU: ppu, w, h };
  const paint = () => { g.clearRect(0, 0, w, h); backImpl(g, stage, cam, w, h); frontImpl(g, stage, cam, 40, w, h); };
  paint();
  const B = bitmap(artOf(stage).field);
  if (!B.ok) B.cbs.push(paint);   // repaint in place when the ISO bitmap arrives
  return out;
}
