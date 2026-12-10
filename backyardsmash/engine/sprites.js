// engine/sprites.js — sprite atlas loading, slot->RGB recoloring, frame lookup, drawing.
// Pixel encoding of kid atlases: R = colour SLOT (0 transparent, 1..15), A = 0/255.
// Everything degrades gracefully: a missing kid json/png gives a placeholder figure (one console.warn per id).

export const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const MIRROR = { E: 'W', W: 'E', NE: 'NW', NW: 'NE', SE: 'SW', SW: 'SE', N: 'N', S: 'S' };
export const ASSET_BASE = new URL('../assets/', import.meta.url).href;
export const assetUrl = (p) => (/^(https?:|data:|blob:)/.test(p) ? p : ASSET_BASE + String(p).replace(/^\/+/, ''));

const warned = new Set();
function warnOnce(key, msg) {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn('[sprites] ' + msg);
}

// ---------- generic cached loaders ----------
const jsonCache = new Map();
export function loadJSON(path, quiet = false) {
  if (jsonCache.has(path)) return jsonCache.get(path);
  const p = fetch(assetUrl(path), { cache: 'no-store' })
    .then((r) => { if (!r.ok) throw new Error(r.status + ' ' + path); return r.json(); })
    .catch((e) => { if (!quiet) warnOnce('json:' + path, 'missing ' + path + ' (' + e.message + ')'); return null; });
  jsonCache.set(path, p);
  return p;
}
const imgCache = new Map();
export function loadImage(path) {
  if (imgCache.has(path)) return imgCache.get(path);
  const p = new Promise((res) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => { warnOnce('img:' + path, 'missing image ' + path); res(null); };
    im.src = assetUrl(path);
  });
  imgCache.set(path, p);
  return p;
}

// ---------- colours ----------
let colorsData = null;
let colorsPromise = null;
export function loadColors() {
  if (!colorsPromise) colorsPromise = loadJSON('colors.json').then((d) => { colorsData = d; return d; });
  return colorsPromise;
}
export function setColorsData(d) { colorsData = d; colorsPromise = Promise.resolve(d); }

// Fallback palette (used when colors.json / the kid entry is missing): 16 readable slot colours.
const FALLBACK = [[0, 0, 0], [240, 190, 150], [90, 60, 30], [220, 40, 40], [250, 220, 90], [40, 70, 160], [30, 30, 30], [200, 200, 210], [120, 120, 130], [20, 20, 20],
  [255, 255, 255], [190, 120, 60], [80, 160, 80], [160, 80, 160], [60, 160, 200], [240, 140, 40]];
export function colorsFor(kidId, setIndex = 0) {
  if (!colorsData) { loadColors(); return FALLBACK; }
  const k = colorsData.kids && colorsData.kids[kidId];
  if (!k) { warnOnce('col:' + kidId, 'no colors for ' + kidId + ', using fallback palette'); return FALLBACK; }
  if (!setIndex) return k.default.rgb;
  const s = k.sets && k.sets[(setIndex - 1) % Math.max(1, k.sets.length)];
  return (s || k.default).rgb;
}
export function colorSetCount(kidId) {
  const k = colorsData && colorsData.kids && colorsData.kids[kidId];
  return k && k.sets ? k.sets.length + 1 : 1;
}

// ---------- placeholder kid (synthetic slot atlas, 8 direction frames) ----------
function makePlaceholderKid(id) {
  const W = 26, H = 40, N = 8;
  const c = document.createElement('canvas');
  c.width = W * N; c.height = H;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  const fill = (slot, x, y, w, h) => { g.fillStyle = `rgb(${slot},0,0)`; g.fillRect(x, y, w, h); };
  const frames = [];
  const dv = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
  for (let d = 0; d < N; d++) {
    const ox = d * W;
    fill(9, ox + 5, 33, 7, 6); fill(9, ox + 14, 33, 7, 6);                 // shoes (outline slot)
    fill(5, ox + 6, 24, 6, 10); fill(5, ox + 14, 24, 6, 10);               // pants
    fill(3, ox + 4, 12, 18, 13);                                            // jersey
    fill(1, ox + 1, 13, 4, 9); fill(1, ox + 21, 13, 4, 9);                  // arms (skin)
    fill(1, ox + 7, 1, 12, 12);                                             // head (skin)
    fill(2, ox + 7, 1, 12, 4);                                              // hair
    const nx = Math.round(dv[d][0] * 3), ny = Math.round(dv[d][1] * 2);     // face notch shows direction
    fill(6, ox + 11 + nx, 7 + ny, 4, 3);
    frames.push({ x: ox, y: 0, w: W, h: H, ox: -W / 2, oy: -H });
  }
  const anims = {};
  const names = ['idle', 'run', 'jump', 'fall', 'attack1', 'attack2', 'throw', 'hurt', 'knockdown', 'getup', 'celebrate', 'taunt', 'shield'];
  for (const n of names) {
    anims[n] = { fps: 12, loop: true, dirs: {} };
    DIRS.forEach((d, i) => { anims[n].dirs[d] = [i]; });
  }
  return { id, placeholder: true, json: { id, w: W * N, h: H, frames, anims }, frames, anims, img: c, w: W * N, h: H, rawData: null, colored: new Map() };
}

// ---------- kid loading ----------
const kidCache = new Map();
export function loadKid(id) {
  if (kidCache.has(id)) return kidCache.get(id);
  const p = (async () => {
    const json = await loadJSON('kids/' + id + '.json', true);
    if (!json || !json.frames || !json.anims) { warnOnce('kid:' + id, 'sprite json for ' + id + ' missing/invalid, using placeholder'); return makePlaceholderKid(id); }
    const img = await loadImage(json.atlas || ('kids/' + id + '.png'));
    if (!img) { warnOnce('kid:' + id, 'sprite png for ' + id + ' missing, using placeholder'); return makePlaceholderKid(id); }
    return { id, placeholder: false, json, frames: json.frames, anims: json.anims, img, w: img.naturalWidth || json.w, h: img.naturalHeight || json.h, rawData: null, colored: new Map() };
  })();
  kidCache.set(id, p);
  p.then((k) => { kidSync.set(id, k); });
  return p;
}
const kidSync = new Map();
export function getKidSync(id) { return kidSync.get(id) || null; }

function rawSlotData(kid) {
  if (kid.rawData) return kid.rawData;
  const c = document.createElement('canvas');
  c.width = kid.w; c.height = kid.h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = false;
  g.drawImage(kid.img, 0, 0);
  kid.rawData = g.getImageData(0, 0, kid.w, kid.h);
  return kid.rawData;
}

// slot->RGB remap. rgbTable = array[16] of [r,g,b]. Cached per kid by table hash.
export function getColored(kid, rgbTable) {
  const table = rgbTable || FALLBACK;
  const key = table.map((c) => (c ? c.join(',') : '0')).join('|');
  const hit = kid.colored.get(key);
  if (hit) return hit;
  const src = rawSlotData(kid);
  const out = new ImageData(src.width, src.height);
  const s = src.data, o = out.data;
  const lut = new Uint8ClampedArray(16 * 3);
  for (let i = 0; i < 16; i++) { const c = table[i] || [255, 0, 255]; lut[i * 3] = c[0]; lut[i * 3 + 1] = c[1]; lut[i * 3 + 2] = c[2]; }
  for (let i = 0; i < s.length; i += 4) {
    if (s[i + 3] === 0) continue;
    const slot = s[i] & 15; // slots are 1..15
    o[i] = lut[slot * 3]; o[i + 1] = lut[slot * 3 + 1]; o[i + 2] = lut[slot * 3 + 2]; o[i + 3] = 255;
  }
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  c.getContext('2d').putImageData(out, 0, 0);
  kid.colored.set(key, c);
  return c;
}

// single-colour silhouette (hit flash, shield tint, etc). Cached per kid+colour.
export function getSilhouette(kid, rgb) {
  const key = 'sil:' + rgb.join(',');
  const hit = kid.colored.get(key);
  if (hit) return hit;
  const src = rawSlotData(kid);
  const out = new ImageData(src.width, src.height);
  for (let i = 0; i < src.data.length; i += 4) {
    if (src.data[i + 3] === 0) continue;
    out.data[i] = rgb[0]; out.data[i + 1] = rgb[1]; out.data[i + 2] = rgb[2]; out.data[i + 3] = 255;
  }
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  c.getContext('2d').putImageData(out, 0, 0);
  kid.colored.set(key, c);
  return c;
}

// ---------- animation lookup ----------
const ANIM_FALLBACK = {
  run: 'idle', jump: 'idle', fall: 'jump', attack1: 'idle', attack2: 'attack1', throw: 'attack1', hurt: 'idle', knockdown: 'hurt',
  getup: 'idle', celebrate: 'idle', taunt: 'idle', shield: 'idle', walk: 'run',
};
export function resolveAnim(kid, name) {
  let n = name, guard = 0;
  while (n && !(kid.anims[n]) && guard++ < 6) n = ANIM_FALLBACK[n];
  if (n && kid.anims[n]) return kid.anims[n];
  const first = Object.keys(kid.anims)[0];
  return first ? kid.anims[first] : null;
}
function dirEntry(anim, dir) {
  const dirs = anim.dirs || {};
  let e = dirs[dir];
  let flip = false;
  const mirrored = anim.mirrored || [];
  if (e == null) { e = dirs[MIRROR[dir]]; flip = e != null; }
  if (e == null) { const k = Object.keys(dirs)[0]; e = k ? dirs[k] : null; }
  let frames = e;
  if (e && !Array.isArray(e)) { frames = e.frames || []; if (e.mirror) flip = true; }
  if (mirrored.includes(dir) && !flip) flip = true;
  return { frames: frames || [], flip };
}
// number of frames in the anim for this dir, and its natural duration in 60Hz ticks
export function animInfo(kid, animName, dir = 'S') {
  const a = resolveAnim(kid, animName);
  if (!a) return { count: 1, ticks: 1, loop: true };
  const { frames } = dirEntry(a, dir);
  const fps = a.fps || 12;
  return { count: frames.length || 1, ticks: Math.max(1, Math.round(((frames.length || 1) * 60) / fps)), loop: a.loop !== false, fps };
}
// tick = ticks (60 Hz) since the anim started
export function frameFor(kid, animName, dir = 'S', tick = 0) {
  const a = resolveAnim(kid, animName);
  if (!a) return { frameIdx: 0, flip: false, done: true };
  const { frames, flip } = dirEntry(a, dir);
  if (!frames.length) return { frameIdx: 0, flip, done: true };
  const fps = a.fps || 12;
  const n = Math.floor((Math.max(0, tick) * fps) / 60);
  const loop = a.loop !== false;
  const idx = loop ? n % frames.length : Math.min(n, frames.length - 1);
  return { frameIdx: frames[idx], flip, done: !loop && n >= frames.length - 1 };
}
// t01 in 0..1 = progress through the anim, whatever its natural speed (used to fit anims to move durations)
export function frameForProgress(kid, animName, dir = 'S', t01 = 0) {
  const a = resolveAnim(kid, animName);
  if (!a) return { frameIdx: 0, flip: false, done: true };
  const { frames, flip } = dirEntry(a, dir);
  if (!frames.length) return { frameIdx: 0, flip, done: true };
  const idx = Math.min(frames.length - 1, Math.max(0, Math.floor(t01 * frames.length)));
  return { frameIdx: frames[idx], flip, done: t01 >= 1 };
}

// ---------- drawing ----------
// x,y = feet anchor in ctx space. opts: {flip, scale, alpha, rot (radians about body centre), sx, sy (extra squash)}
export function drawFrame(ctx, kid, canvas, frameIdx, x, y, opts = {}) {
  const fr = kid && kid.frames && kid.frames[frameIdx];
  const scale = opts.scale || 1;
  if (!fr || !canvas) {
    warnOnce('draw:' + (kid && kid.id), 'cannot draw frame ' + frameIdx + ' of ' + (kid && kid.id));
    ctx.save(); ctx.fillStyle = '#f0f'; ctx.fillRect(x - 10 * scale, y - 34 * scale, 20 * scale, 34 * scale); ctx.restore();
    return;
  }
  const sx = (opts.sx || 1) * scale, sy = (opts.sy || 1) * scale;
  ctx.save();
  if (opts.alpha != null && opts.alpha !== 1) ctx.globalAlpha *= opts.alpha;
  ctx.imageSmoothingEnabled = false;
  ctx.translate(x, y);
  if (opts.rot) { ctx.translate(0, (fr.oy + fr.h / 2) * sy); ctx.rotate(opts.rot); ctx.translate(0, -(fr.oy + fr.h / 2) * sy); }
  if (opts.flip) {
    ctx.scale(-1, 1);
    ctx.drawImage(canvas, fr.x, fr.y, fr.w, fr.h, (-(fr.ox + fr.w)) * sx, fr.oy * sy, fr.w * sx, fr.h * sy);
  } else {
    ctx.drawImage(canvas, fr.x, fr.y, fr.w, fr.h, fr.ox * sx, fr.oy * sy, fr.w * sx, fr.h * sy);
  }
  ctx.restore();
}
export function frameBox(kid, frameIdx) {
  const f = kid.frames[frameIdx] || kid.frames[0];
  return f ? { w: f.w, h: f.h, ox: f.ox, oy: f.oy } : { w: 24, h: 36, ox: -12, oy: -36 };
}

// y down = +1. N = up the screen.
export function dirFromVector(dx, dy) {
  if (!dx && !dy) return 'S';
  const a = Math.atan2(dx, -dy); // 0 = N, clockwise
  return DIRS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
}
const DV = DIRS.map((_, i) => { const a = (i * Math.PI) / 4; return [Math.sin(a), -Math.cos(a)]; });
export function vectorFromDir(dir) { const i = DIRS.indexOf(dir); const v = DV[i < 0 ? 4 : i]; return [v[0], v[1]]; }
export function oppositeDir(dir) { return DIRS[(DIRS.indexOf(dir) + 4) % 8]; }
