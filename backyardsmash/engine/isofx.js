// engine/isofx.js -- in-world effect sprites for the side-view fighter. EVERY pixel comes from the Backyard Football ISO; nothing is drawn by code.
//   star      assets/football/star.png      teamname-res image998   (frame 0 white star mask = tinted at runtime like the game does; frame 1 = yellow outlined star)
//   ring      assets/football/ring.png      makeplay-res image1828  (white dotted ring, tinted)
//   ringDash  assets/football/ringDash.png  makeplay-res image1844  (yellow dashed ring, natural colour)
//   dust      assets/football/dust.png      overview-art costume187 cels 13..20 (8-frame dirt cloud, natural colour)
//   swoosh    assets/football/swoosh.png    overview-art costume149 cel 19 (white crescent whoosh, black outline)
//   shadow    assets/kids/fx68 frame 5      kid-stuff costume68 ground shadow oval (tinted black)
//   ball      assets/kids/fx69 frames 14/8/15  kid-stuff costume69 football in flight (26x18)
//   helmet    assets/ui/icons/helmetCyan.png   teamname-res image1046 football helmet (stand-in body when a kid sprite is missing)
//   font      assets/ui/fonts/bysbig.ttf    ISO charset13 (declared as @font-face "bysbig" in style.css)
// Built by tools/asset-pipeline/fb-art-build.mjs (star, ring, ringDash, dust, swoosh). Draw calls are no-ops until the images have loaded (nothing is substituted).
// Nothing here touches the DOM at import time. All coordinates are screen px.
import { loadJSON, loadImage, assetUrl } from './sprites.js';

const TAU = Math.PI * 2;
const S = { p: null, ok: false, idx: null, img: {}, fx: {}, helmet: null, tint: new Map(), fontReq: false };
export const BALL_FRAMES = [14, 8, 15];

export function loadIsoFx() {
  if (S.p) return S.p;
  S.p = (async () => { try {
    S.idx = await loadJSON('football.json', true);
    if (S.idx) await Promise.all(['star', 'ring', 'ringDash', 'dust', 'swoosh'].map(async (k) => { if (S.idx[k]) S.img[k] = await loadImage(S.idx[k].src); }));
    await Promise.all(['fx68', 'fx69'].map(async (id) => {
      const json = await loadJSON('kids/' + id + '.json', true), img = json ? await loadImage(json.atlas || 'kids/' + id + '.png') : null;
      if (json && img) S.fx[id] = { json, img };
    }));
    S.helmet = await loadImage('ui/icons/helmetCyan.png');
    S.ok = !!(S.idx && S.img.star && S.img.ring);
  } catch (e) { S.ok = false; } })();
  return S.p;
}
function ready(name) { if (!S.p) loadIsoFx(); return S.ok && !!(S.img[name] && S.idx && S.idx[name]); }
export function isoFxReady() { if (!S.p) loadIsoFx(); return S.ok; }

function cache(key, make) {
  let c = S.tint.get(key); if (c) return c;
  if (S.tint.size > 300) S.tint.clear();
  c = make(); S.tint.set(key, c); return c;
}
function tinted(w, h, draw, color) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const k = c.getContext('2d');
  draw(k); k.globalCompositeOperation = 'source-in'; k.fillStyle = color; k.fillRect(0, 0, w, h); return c;
}
// frame i of strip `name` as a canvas of exactly its own size (optionally flat-tinted)
function stripFrame(name, i, color) {
  return cache(name + '|' + i + '|' + (color || ''), () => {
    const e = S.idx[name], [w, h] = e.fr[i] || [e.fw, e.fh];
    const put = (k) => { k.imageSmoothingEnabled = false; k.drawImage(S.img[name], i * e.fw, 0, w, h, 0, 0, w, h); };
    if (color) return tinted(w, h, put, color);
    const c = document.createElement('canvas'); c.width = w; c.height = h; put(c.getContext('2d')); return c;
  });
}
function fxFrameCanvas(id, i, color) {
  return cache(id + '|' + i + '|' + (color || ''), () => {
    const a = S.fx[id], f = a.json.frames[i];
    const put = (k) => { k.imageSmoothingEnabled = false; k.drawImage(a.img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h); };
    if (color) return tinted(f.w, f.h, put, color);
    const c = document.createElement('canvas'); c.width = f.w; c.height = f.h; put(c.getContext('2d')); return c;
  });
}

// ---- star: size = diameter px. natural=true -> the yellow outlined ISO star; otherwise the white mask tinted `color`
export function drawStar(ctx, x, y, size, color = '#ffffff', rot = 0, alpha = 1, natural = false) {
  if (!ready('star') || size < 1) return;
  const c = natural ? stripFrame('star', 1) : stripFrame('star', 0, color);
  ctx.save(); ctx.globalAlpha *= alpha; ctx.imageSmoothingEnabled = false; ctx.translate(x, y); if (rot) ctx.rotate(rot);
  ctx.drawImage(c, -size / 2, -size / 2, size, size); ctx.restore();
}
// ---- ring: the ISO dotted ring stretched to w x h px, tinted
export function drawRing(ctx, x, y, w, h, color = '#ffffff', alpha = 1) {
  if (!ready('ring') || w < 2 || h < 1) return;
  const c = stripFrame('ring', 0, color);
  ctx.save(); ctx.globalAlpha *= alpha; ctx.imageSmoothingEnabled = false; ctx.drawImage(c, x - w / 2, y - h / 2, w, h); ctx.restore();
}
// ---- the ISO yellow dashed ring (natural colour), stretched to w x h px
export function drawRingDash(ctx, x, y, w, h, alpha = 1) {
  if (!ready('ringDash') || w < 2 || h < 1) return;
  const c = stripFrame('ringDash', 0);
  ctx.save(); ctx.globalAlpha *= alpha; ctx.imageSmoothingEnabled = false; ctx.drawImage(c, x - w / 2, y - h / 2, w, h); ctx.restore();
}
// ---- swoosh: ISO white crescent centred on (x,y), `len` px long along angle `ang` (screen radians), thick = height multiplier. color null = natural white
export function drawSwoosh(ctx, x, y, len, ang, color = null, alpha = 1, thick = 1, flip = false) {
  if (!ready('swoosh') || len < 2) return;
  const c = stripFrame('swoosh', 0, color && color !== '#fff' && color !== '#ffffff' ? color : null), h = len * (c.height / c.width) * thick;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.imageSmoothingEnabled = false; ctx.translate(x, y); ctx.rotate(ang); if (flip) ctx.scale(1, -1);
  ctx.drawImage(c, -len / 2, -h / 2, len, h); ctx.restore();
}
// ---- dust: frame 0..7 of the ISO dirt cloud, bottom-centre at (x,y), `scale` = px per source px
export const DUST_FRAMES = 8;
export function drawDust(ctx, frame, x, y, scale, alpha = 1) {
  if (!ready('dust') || scale <= 0) return;
  const i = Math.max(0, Math.min(DUST_FRAMES - 1, frame | 0)), c = stripFrame('dust', i);
  ctx.save(); ctx.globalAlpha *= alpha; ctx.imageSmoothingEnabled = false;
  ctx.drawImage(c, x - (c.width * scale) / 2, y - c.height * scale, c.width * scale, c.height * scale); ctx.restore();
}
// ---- ground shadow: the fx68 oval (kid-stuff costume68) tinted black, centred on (x,y) as w x h px
export function drawShadow(ctx, x, y, w, h, alpha = 0.3) {
  if (!S.fx.fx68) { if (!S.p) loadIsoFx(); return; }
  const c = fxFrameCanvas('fx68', 5, '#000');
  ctx.save(); ctx.globalAlpha *= alpha; ctx.imageSmoothingEnabled = w < c.width * 2 ? true : false; ctx.drawImage(c, x - w / 2, y - h / 2, w, h); ctx.restore();
}
// ---- the ISO football in flight (fx69 frames 14/8/15, 26x18), centred on (x,y), `len` px long, rotated `ang`; color = flat silhouette tint (null = natural)
export function drawBall(ctx, step, x, y, len, ang, alpha = 1, color = null) {
  if (!S.fx.fx69) { if (!S.p) loadIsoFx(); return false; }
  const c = fxFrameCanvas('fx69', BALL_FRAMES[((step % 3) + 3) % 3], color), h = len * (c.height / c.width);
  ctx.save(); ctx.globalAlpha *= alpha; ctx.imageSmoothingEnabled = false; ctx.translate(x, y); ctx.rotate(ang);
  ctx.drawImage(c, -len / 2, -h / 2, len, h); ctx.restore(); return true;
}
// ---- stand-in body when a kid sprite is missing: the ISO helmet icon, feet at (x,y), `hpx` tall
export function drawHelmet(ctx, x, y, hpx, flip = false, alpha = 1) {
  if (!S.helmet) { if (!S.p) loadIsoFx(); return false; }
  const s = hpx / S.helmet.height;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(x, y); if (flip) ctx.scale(-1, 1);
  ctx.drawImage(S.helmet, -S.helmet.width * s * 0.5, -S.helmet.height * s, S.helmet.width * s, S.helmet.height * s); ctx.restore(); return true;
}
// ---- ISO lettering: returns a ctx.font string for the ISO "bysbig" face once it is loaded, else null (callers draw no text until then)
export function isoFont(px) {
  if (typeof document === 'undefined' || !document.fonts) return null;
  if (!S.fontReq) {   // declare the ISO face ourselves if the page did not (style.css declares the same family)
    S.fontReq = true;
    let have = false; document.fonts.forEach((ff) => { if (String(ff.family).replace(/[\"']/g, '') === 'bysbig') have = true; });
    if (!have && typeof FontFace !== 'undefined') { const ff = new FontFace('bysbig', 'url(' + assetUrl('ui/fonts/bysbig.ttf') + ')'); document.fonts.add(ff); ff.load().catch(() => {}); }
    else document.fonts.load('20px bysbig').catch(() => {});
  }
  const f = Math.round(px) + 'px bysbig';
  return document.fonts.check(f) ? f : null;
}
export { TAU };
