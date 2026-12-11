// engine/footballart.js -- Smash-mode football art that comes straight out of the Backyard Football ISO (nothing drawn by code, no web fonts).
//   field backdrop  assets/stages/<id>[_rain|_snow].png   = field-art/image125..160 (1600x640, stands + grass + lines + numbers + posts)
//   lettering       assets/football/font.png               = overview-art image423 (37 white 8..10x16 glyphs: A-Z, 1-9, ' and -)
//   scoreboard      assets/football/scoreboard.png         = overview-art image406 (JSN scoreboard frame) + digitsLed (410) / digitsBlue (414) / labels (407 408 416)
//   banners         assets/football/{tdBanner,safetyBanner,incBanner,downsBanner,fumble}.png = overview-art costumes 150/151, image430
//   ball / shadows / pass buttons: assets/kids/fx69 / fx68 / fx71 (kid-stuff costumes 69 / 68 / 71)
// Built by tools/asset-pipeline/fb-art-build.mjs.
import * as spr from './sprites.js';

const GLYPH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ123456789\'-';   // frame order of image423

export class FbArt {
  constructor() { this.idx = null; this.img = {}; this.fx = {}; this.tint = new Map(); this.ok = false; }
  async load() {
    this.idx = await spr.loadJSON('football.json', true);
    if (this.idx) await Promise.all(Object.keys(this.idx).map(async (k) => { this.img[k] = await spr.loadImage(this.idx[k].src); }));
    await Promise.all(['fx68', 'fx69', 'fx71'].map(async (id) => {
      const json = await spr.loadJSON('kids/' + id + '.json', true), img = json ? await spr.loadImage(json.atlas || 'kids/' + id + '.png') : null;
      if (json && img) this.fx[id] = { json, img };
    }));
    this.ok = !!this.idx;
  }
  // ---- strip frames
  has(name) { return !!(this.img[name] && this.idx && this.idx[name]); }
  size(name, i = 0) { const e = this.idx[name]; return e.fr ? e.fr[i] : [e.fw, e.fh]; }
  // draw frame i of strip `name` with its top-left at (x,y), scaled; returns [w,h] drawn
  frame(g, name, i, x, y, sc = 1, img = null) {
    const e = this.idx && this.idx[name], im = img || this.img[name]; if (!e || !im) return [0, 0];
    const [w, h] = this.size(name, i); g.imageSmoothingEnabled = false;
    g.drawImage(im, i * e.fw, 0, w, h, x, y, w * sc, h * sc); return [w * sc, h * sc];
  }
  // ---- ISO lettering (tinted copies of the white glyphs, cached)
  _glyphImg(ch, col) {
    const key = ch + col; let c = this.tint.get(key); if (c) return c;
    const gi = GLYPH.indexOf(ch), e = this.idx.font, src = this.img.font; if (gi < 0 || !src) return null;
    const [w, h] = e.fr[gi]; c = document.createElement('canvas'); c.width = w; c.height = h; const k = c.getContext('2d');
    k.drawImage(src, gi * e.fw, 0, w, h, 0, 0, w, h); k.globalCompositeOperation = 'source-in'; k.fillStyle = col; k.fillRect(0, 0, w, h);
    this.tint.set(key, c); return c;
  }
  // text width in source px at scale 1 (characters with no glyph are spaces; the ISO font has no 0 so the letter O stands in)
  textW(str, sc = 1, gap = 1) { let w = 0; for (const ch of this._norm(str)) w += ((GLYPH.indexOf(ch) >= 0 && this.idx.font.fr[GLYPH.indexOf(ch)][0]) || 5) * sc + gap * sc; return Math.max(0, w - gap * sc); }
  _norm(str) { return String(str).toUpperCase().replace(/[!.,:&?]/g, '').replace(/0/g, 'O').replace(/[^A-Z1-9'\- ]/g, ' '); }
  // draw ISO lettering; align 'l' | 'c' | 'r' at x; (x,y) = top of the glyphs; opts.shade = outline colour
  text(g, str, x, y, { sc = 1, col = '#ffffff', align = 'l', shade = null, gap = 1, alpha = 1 } = {}) {
    if (!this.ok || !this.img.font) return 0;
    const s = this._norm(str), tw = this.textW(s, sc, gap); let cx = align === 'c' ? x - tw / 2 : align === 'r' ? x - tw : x;
    g.save(); g.imageSmoothingEnabled = false; g.globalAlpha *= alpha;
    const run = (c, dx, dy) => { let px = cx; for (const ch of s) { const gi = GLYPH.indexOf(ch); if (gi < 0) { px += (5 + gap) * sc; continue; } const im = this._glyphImg(ch, c); const w = this.idx.font.fr[gi][0], h = this.idx.font.fr[gi][1]; if (im) g.drawImage(im, 0, 0, w, h, Math.round(px + dx), Math.round(y + dy), w * sc, h * sc); px += (w + gap) * sc; } };
    if (shade) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [1, -1], [-1, 1]]) run(shade, dx * sc, dy * sc);
    run(col, 0, 0); g.restore(); return tw;
  }
  // ---- scoreboard numerals: the ISO LED digits (image410: 0-9 yellow dotted 9x13) or the blue ones (image414: 0-9 + 4 symbol frames)
  digits(g, str, x, y, { sc = 1, set = 'digitsLed', align = 'l', gap = 1 } = {}) {
    if (!this.img[set]) return 0; const e = this.idx[set], s = String(str);
    let w = 0; for (const ch of s) w += (ch >= '0' && ch <= '9' ? e.fr[+ch][0] : 4) * sc + gap * sc; w -= gap * sc;
    let cx = align === 'c' ? x - w / 2 : align === 'r' ? x - w : x; g.imageSmoothingEnabled = false;
    for (const ch of s) { if (ch >= '0' && ch <= '9') { const [fw, fh] = e.fr[+ch]; g.drawImage(this.img[set], +ch * e.fw, 0, fw, fh, Math.round(cx), Math.round(y), fw * sc, fh * sc); cx += (fw + gap) * sc; } else cx += (4 + gap) * sc; }
    return w;
  }
  // most frequent opaque colour of frame 0 of a strip (so plain chrome can use the game's own colours)
  colorOf(name, pred = null) {
    const key = '@' + name + (pred ? pred.toString() : ''); if (this.tint.has(key)) return this.tint.get(key); const im = this.img[name]; if (!im) return '#fff';
    const e = this.idx[name], c = document.createElement('canvas'); c.width = e.fr[0][0]; c.height = e.fr[0][1]; const k = c.getContext('2d'); k.drawImage(im, 0, 0, c.width, c.height, 0, 0, c.width, c.height);
    const d = k.getImageData(0, 0, c.width, c.height).data, cnt = new Map(); let best = '#fff', bn = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && (!pred || pred(d[i], d[i + 1], d[i + 2]))) { const col = 'rgb(' + d[i] + ',' + d[i + 1] + ',' + d[i + 2] + ')', n = (cnt.get(col) || 0) + 1; cnt.set(col, n); if (n > bn) { bn = n; best = col; } }
    this.tint.set(key, best); return best;
  }
  // ground shadow: the fx68 oval (kid-stuff costume68) tinted dark; drawn centred on (x,y) as w x h px
  shadow(g, x, y, w, h, alpha = 0.3) {
    const a = this.fx.fx68; if (!a) return; let c = this.tint.get('@shadow');
    if (!c) { const f = a.json.frames[5]; c = document.createElement('canvas'); c.width = f.w; c.height = f.h; const k = c.getContext('2d'); k.drawImage(a.img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h); k.globalCompositeOperation = 'source-in'; k.fillStyle = '#000'; k.fillRect(0, 0, f.w, f.h); this.tint.set('@shadow', c); }
    g.save(); g.globalAlpha *= alpha; g.drawImage(c, x - w / 2, y - h / 2, w, h); g.restore();
  }
  // ---- kid-stuff fx atlases (true colour): frame i of fx<id> drawn with its anchor at (x,y)
  fxFrame(g, id, i, x, y, sc = 1, flip = false, alpha = 1) {
    const a = this.fx[id], f = a && a.json.frames[i]; if (!f) return false;
    g.save(); g.imageSmoothingEnabled = false; if (alpha !== 1) g.globalAlpha *= alpha; g.translate(x, y);
    if (flip) { g.scale(-1, 1); g.drawImage(a.img, f.x, f.y, f.w, f.h, -(f.ox + f.w) * sc, f.oy * sc, f.w * sc, f.h * sc); } else g.drawImage(a.img, f.x, f.y, f.w, f.h, f.ox * sc, f.oy * sc, f.w * sc, f.h * sc);
    g.restore(); return true;
  }
  // ball frame for a travel direction (anim 6 = spiral in flight, anim 10 = tumble, anim 7 = at rest); dir from spr.dirFromVector
  ballFrame(kind, dir, t) { const a = this.fx.fx69; if (!a) return -1; const an = a.json.anims[kind === 'tumble' ? 10 : kind === 'rest' ? 7 : 6]; const fr = (an && an.dirs && (an.dirs[dir] || an.dirs.E)) || [0]; return fr[Math.floor(t) % fr.length]; }
}

// the 12 field backdrops (stages.json ids) in the order the in-game field picker lists them
export const FIELD_IDS = ['dmitri_dome', 'phillips_phield', 'sandy_flats', 'playground_commons', 'dirt_yards', 'parks_dept_field_3', 'skyway_municipal_park', 'metro_civic_playfield', 'highland_greens', 'ps_132', 'tech_state_u', 'king_sized_dome'];
