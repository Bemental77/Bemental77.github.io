// engine/fx.js — world-space effects for the side-view platform fighter. Every pixel is an ISO sprite (engine/isofx.js: star / ring / dust / swoosh from the Backyard Football ISO, text in the ISO bysbig face); nothing is drawn by code.
// All positions are WORLD units (u, y UP). The renderer advances the system once per sim tick (update()) and draws it every frame.
//   const fx = new FX();
//   fx.spark(x,y,power,color,dirX,dirY)   hit spark: star flash + streak lines + ring (+ long slash line for heavy hits)
//   fx.ring(x,y,color,r0,r1,life,width)   expanding ring        fx.dust(x,y,n,dir,{color,size,spread})  ground/air puffs
//   fx.poof / fx.motes                    round puffs / sparkle motes
//   fx.text(x,y,str,color,size,life)      floating text          fx.speedLines(x,y,dx,dy,n,len)          streaks behind fast things
//   fx.koBlast(x,y,angleRad,color,power)  KO star-blast: anchored at the world point (the blast-zone edge) and clamped to the screen edge at draw time
//   fx.debris(x,y,color,n)                shield-break shards   fx.shake(mag)  fx.flash(alpha,color)  fx.punch(z)  (camera zoom kick)
//   fx.update()  — 1 tick   fx.draw(ctx, view)  — view = { sx(x), sy(y), pxPerU, w, h }   fx.drawScreen(ctx,w,h) — full-screen flash
// Effects that have no ISO sprite were REMOVED (full-screen flash, gradient KO beam, plain lines/dots/arcs); see isofx.js for the art list.
// Nothing here touches the DOM at import time.

import { drawStar, drawRing, drawSwoosh, drawDust, DUST_FRAMES, isoFont } from './isofx.js';

const TAU = Math.PI * 2;
const rnd = Math.random;
const MAX_LINES = 420, MAX_DOTS = 360, MAX_RINGS = 90, MAX_STARS = 40, MAX_TEXTS = 24, MAX_KOS = 6;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function cap(arr, n) { if (arr.length > n) arr.splice(0, arr.length - n); }

export class FX {
  constructor() {
    this.lines = []; this.dots = []; this.rings = []; this.stars = []; this.texts = []; this.kos = [];
    this.shakeMag = 0;      // px at 1280 wide
    this.flashA = 0; this.flashColor = '#fff';
    this.punchZ = 0;        // camera zoom kick (fraction), decays
    this.t = 0;
  }
  clear() { this.lines.length = this.dots.length = this.rings.length = this.stars.length = this.texts.length = this.kos.length = 0; this.shakeMag = this.flashA = this.punchZ = 0; }
  shake(mag) { this.shakeMag = Math.max(this.shakeMag, mag); }
  flash(a, color = '#fff') { if (a >= this.flashA) { this.flashA = a; this.flashColor = color; } }
  punch(z) { this.punchZ = Math.max(this.punchZ, z); }

  // ---------------------------------------------------------------- hit spark (Melee-like starburst)
  spark(x, y, power = 1, color = '#fff', dx = 0, dy = 0) {
    const dl = Math.hypot(dx, dy), hasDir = dl > 0.01;
    if (hasDir) { dx /= dl; dy /= dl; }
    const n = 8 + Math.floor(power * 6);
    for (let i = 0; i < n; i++) {
      let a = rnd() * TAU;
      if (hasDir && i % 5 < 3) a = Math.atan2(dy, dx) + (rnd() - 0.5) * 1.3; // most streaks follow the launch direction
      const s = (1.0 + rnd() * 1.8) * (0.7 + power * 0.45);
      this.lines.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, ux: Math.cos(a), uy: Math.sin(a), len: 2.4 + rnd() * 3.2 + power, w: 0.55, life: 9 + ((rnd() * 7) | 0), max: 16, c: i % 3 === 0 ? color : '#fff', drag: 0.88, g: 0 });
    }
    // the flash is about the size of the hitbox, NOT of the fighter: r = 1.6 + 0.9*power (power capped at 2.4) -> outer diameter 0.6 .. 0.9 body heights (was 3.4 + 2.7*power = up to 1.9 bodies, opaque from frame 1)
    // it grows in over 3 ticks (age) and is gone in 6-7 so the victim stays readable
    const r = 1.2 + Math.min(power, 2.4) * 0.62;   // GATE-VISUAL: was 1.6 + 0.9*power (outer star up to 0.9 body heights over the victim): now 0.45..0.63 body heights (diameter = r*2.2)
    this.stars.push({ x, y, r, rot: rnd() * 1.6, drot: 0.05, life: 6 + Math.min(1, power | 0), max: 7, age: 0, c: color, c2: '#fff', pts: power > 1.6 ? 10 : 8, inner: 0.3 });
    this.rings.push({ x, y, r: 1, dr: (4.2 + power * 2.6) / 9, life: 9, max: 9, c: '#fff', w: 0.5 + power * 0.25, a: 0.9 });
    if (power >= 1.5 && hasDir) { // long slash line along the hit direction (heavy hits)
      const L = 4.5 + power * 2.2;   // was 8 + power*5 (up to 20 u = 2 bodies of white swoosh over the victim)
      this.lines.push({ x: x + dx * 2, y: y + dy * 2, vx: dx * 1.4, vy: dy * 1.4, ux: dx, uy: dy, len: L, w: 0.4 + power * 0.1, life: 7, max: 7, c: '#fff', drag: 0.9, g: 0 });
      this.lines.push({ x: x - dx * 2, y: y - dy * 2, vx: -dx * 0.6, vy: -dy * 0.6, ux: -dx, uy: -dy, len: L * 0.55, w: 0.4, life: 6, max: 6, c: color, drag: 0.9, g: 0 });
    }
    cap(this.lines, MAX_LINES); cap(this.stars, MAX_STARS); cap(this.rings, MAX_RINGS);
    // FEEL PASS (hit feedback): every real hit now kicks the screen, scaled by the hit's power (render.js passes power = 0.5 + kb/120 (+0.4 heavy)).
    // Before: nothing below kb 35 and only ~2 px at kb 80. Together with the sim's hitlag freeze (battle.js, floor(d/3+3) ticks) this is the "crunch".
    // Non-hit sparks (ledge, projectile spawn, pummel) are below the 0.7 threshold and stay silent.
    if (power >= 0.7) {
      this.shake(clamp(0.9 + (power - 0.7) * 4.2, 0, 14));
      if (power >= 1.35) this.punch(clamp(0.008 + (power - 1.35) * 0.018, 0, 0.05));
      if (power >= 2.4) this.flash(0.1, '#fff');
    }
  }
  ring(x, y, color = '#fff', r0 = 1, r1 = 6, life = 12, width = 0.5, alpha = 1) {
    this.rings.push({ x, y, r: r0, dr: (r1 - r0) / life, life, max: life, c: color, w: width, a: alpha, ease: true });
    cap(this.rings, MAX_RINGS);
  }
  // dir: -1 / 0 / 1 = puffs drift that way (0 = both sides)
  dust(x, y, n = 4, dir = 0, o = {}) {
    const c = o.color || '#dcd5bf', size = o.size || 1, spread = o.spread == null ? 1 : o.spread;
    for (let i = 0; i < n; i++) {
      const side = dir || (i % 2 ? 1 : -1);
      this.dots.push({ x: x + (rnd() - 0.5) * 2.4 * spread, y: y + 0.2 + rnd() * 0.6, vx: side * (0.08 + rnd() * 0.32) * spread + (rnd() - 0.5) * 0.12, vy: 0.04 + rnd() * 0.2, r: (0.55 + rnd() * 0.75) * size, dr: 0.035 * size, life: 14 + ((rnd() * 12) | 0), max: 26, c, g: -0.004, drag: 0.94, a0: o.alpha || 0.62 });
    }
    cap(this.dots, MAX_DOTS);
  }
  // a few round puffs radiating (air jump / airdodge poof)
  poof(x, y, color = '#fff', n = 6, r = 3) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rnd() * 0.4;
      this.dots.push({ x: x + Math.cos(a) * r * 0.3, y: y + Math.sin(a) * r * 0.3, vx: Math.cos(a) * 0.34, vy: Math.sin(a) * 0.34, r: 0.7 + rnd() * 0.5, dr: 0.02, life: 14, max: 14, c: color, g: 0, drag: 0.92, a0: 0.8 });
    }
    cap(this.dots, MAX_DOTS);
  }
  // sparkle motes (respawn halo, charge)
  motes(x, y, color = '#fff', n = 5, spreadX = 4, spreadY = 4, up = 0.12) {
    for (let i = 0; i < n; i++) this.dots.push({ x: x + (rnd() - 0.5) * 2 * spreadX, y: y + (rnd() - 0.5) * 2 * spreadY, vx: (rnd() - 0.5) * 0.06, vy: up * (0.6 + rnd() * 0.8), r: 0.3 + rnd() * 0.3, dr: -0.008, life: 18 + ((rnd() * 10) | 0), max: 28, c: color, g: 0, drag: 0.98, a0: 0.95, mote: true });
    cap(this.dots, MAX_DOTS);
  }
  text(x, y, str, color = '#fff', size = 3.2, life = 46) {
    this.texts.push({ x, y, vy: 0.12, s: str, c: color, size, life, max: life });
    cap(this.texts, MAX_TEXTS);
  }
  speedLines(x, y, dx, dy, n = 3, len = 7) {
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const px = -dy, py = dx;
    for (let i = 0; i < n; i++) {
      const o = (rnd() - 0.5) * 7;
      this.lines.push({ x: x + px * o, y: y + py * o + 3.5, vx: -dx * 0.5, vy: -dy * 0.5, ux: dx, uy: dy, len: len * (0.6 + rnd() * 0.7), w: 0.28, life: 7, max: 7, c: '#fff', drag: 1, g: 0, a0: 0.7 });
    }
    cap(this.lines, MAX_LINES);
  }
  debris(x, y, color = '#9df', n = 14) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, s = 0.5 + rnd() * 1.2;
      this.lines.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 0.3, ux: Math.cos(a), uy: Math.sin(a), len: 1.2 + rnd() * 2, w: 0.7, life: 22 + ((rnd() * 10) | 0), max: 32, c: i % 2 ? color : '#fff', drag: 0.97, g: -0.05 });
    }
    this.rings.push({ x, y, r: 2, dr: 0.9, life: 14, max: 14, c: color, w: 1.2, a: 1 });
    cap(this.lines, MAX_LINES); cap(this.rings, MAX_RINGS);
  }
  // KO star blast. (x,y) = point at the blast-zone edge (world u); ang = exit direction in radians (y up). Clamped onto the screen edge at draw time.
  koBlast(x, y, ang, color = '#fff', power = 1) {
    this.kos.push({ x, y, ang, c: color, life: 34, max: 34, power, seed: rnd() * 6 });
    cap(this.kos, MAX_KOS);
    this.shake(15 * power); this.flash(0.35, '#fff'); this.punch(0.05);
  }

  // ---------------------------------------------------------------- one sim tick
  update() {
    this.t++;
    const L = this.lines;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i]; p.x += p.vx; p.y += p.vy; p.vx *= p.drag; p.vy = p.vy * p.drag + (p.g || 0); if (--p.life <= 0) L.splice(i, 1);
    }
    const D = this.dots;
    for (let i = D.length - 1; i >= 0; i--) {
      const p = D[i]; p.age = (p.age || 0) + 1; p.x += p.vx; p.y += p.vy; p.vx *= p.drag; p.vy = p.vy * p.drag + (p.g || 0); p.r = Math.max(0.05, p.r + p.dr); if (--p.life <= 0) D.splice(i, 1);
    }
    const R = this.rings;
    for (let i = R.length - 1; i >= 0; i--) {
      const p = R[i]; p.r += p.ease ? p.dr * (0.35 + 1.3 * (p.life / p.max)) : p.dr; if (!p.ease) p.dr *= 0.93; if (--p.life <= 0) R.splice(i, 1);
    }
    const S = this.stars;
    for (let i = S.length - 1; i >= 0; i--) { const p = S[i]; p.rot += p.drot; p.age = (p.age || 0) + 1; if (--p.life <= 0) S.splice(i, 1); }
    const T = this.texts;
    for (let i = T.length - 1; i >= 0; i--) { const p = T[i]; p.y += p.vy; p.vy *= 0.95; if (--p.life <= 0) T.splice(i, 1); }
    const K = this.kos;
    for (let i = K.length - 1; i >= 0; i--) if (--K[i].life <= 0) K.splice(i, 1);
    this.shakeMag *= 0.84; if (this.shakeMag < 0.2) this.shakeMag = 0;
    this.flashA *= 0.86; if (this.flashA < 0.01) this.flashA = 0;
    this.punchZ *= 0.88; if (this.punchZ < 0.0015) this.punchZ = 0;
  }

  // ---------------------------------------------------------------- draw (world effects)
  draw(ctx, view) {
    const k = view.pxPerU, sx = view.sx, sy = view.sy;
    ctx.save();
    // dirt puffs (ISO dirt-cloud frames, behind the bright stuff) and sparkle motes (ISO star)
    for (const p of this.dots) {
      const f = p.life / p.max, a = Math.min(1, f * 1.6) * p.a0 * Math.min(1, ((p.age || 0) + 1) / 3);   // puffs fade IN over 3 ticks as well as out
      if (p.mote) { drawStar(ctx, sx(p.x), sy(p.y), Math.max(4, p.r * k * 4.5), p.c, p.life * 0.15, a); continue; }
      drawDust(ctx, (1 - f) * (DUST_FRAMES - 0.01), sx(p.x), sy(p.y) + p.r * k, Math.max(0.05, (p.r * k * 3.2) / 120), a);
    }
    // rings (ISO dotted ring)
    for (const p of this.rings) {
      const f = p.life / p.max, d = Math.max(3, p.r * k * 2);
      drawRing(ctx, sx(p.x), sy(p.y), d, d, p.c, Math.min(1, f * 1.5) * (p.a == null ? 1 : p.a));
    }
    // streaks (ISO whoosh crescent along the travel direction)
    for (const p of this.lines) {
      const f = p.life / p.max, L = p.len * (0.35 + 0.65 * f) * k;
      drawSwoosh(ctx, sx(p.x) - p.ux * L * 0.5, sy(p.y) + p.uy * L * 0.5, Math.max(5, L), Math.atan2(-p.uy, p.ux), p.c, Math.min(1, f * 1.8) * (p.a0 || 1), clamp(0.5 + p.w, 0.7, 1.8));
    }
    // stars (hit flash: ISO star tinted, two layers)
    for (const p of this.stars) {
      const f = p.life / p.max, grow = Math.min(1, ((p.age || 0) + 1) / 3), r = p.r * k * (0.35 + 0.65 * grow) * (0.7 + 0.3 * f), a = Math.min(1, f * 2.2) * (0.4 + 0.6 * grow);   // scale-in + fade-in, then shrink and fade
      drawStar(ctx, sx(p.x), sy(p.y), r * 2.2, p.c, p.rot, a);
      drawStar(ctx, sx(p.x), sy(p.y), r * 1.35, p.c2, p.rot + 0.2, a);
    }
    // floating text (ISO bysbig face; nothing is drawn until the face has loaded)
    if (this.texts.length) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const p of this.texts) {
        const px = Math.max(10, Math.round(p.size * k * 1.15)), font = isoFont(px);
        if (!font) continue;
        ctx.globalAlpha = Math.min(1, (p.life / p.max) * 2.2); ctx.font = font;
        ctx.fillStyle = p.c; ctx.fillText(p.s, sx(p.x), sy(p.y));
      }
    }
    ctx.restore();
    this._drawKOs(ctx, view);
  }

  _drawKOs(ctx, view) {
    if (!this.kos.length) return;
    const w = view.w, h = view.h, sc = h / 720;
    for (const p of this.kos) {
      const t = 1 - p.life / p.max;                       // 0 -> 1
      const m = 46 * sc;
      const ax = Math.max(m, Math.min(w - m, view.sx(p.x))), ay = Math.max(m, Math.min(h - m * 2.6, view.sy(p.y)));
      const ex = 1 - Math.pow(1 - Math.min(1, t * 2.2), 3);  // ease-out expand
      const fade = Math.max(0, t < 0.35 ? 1 : 1 - (t - 0.35) / 0.65);
      ctx.save();
      ctx.globalAlpha = fade;
      // ring (ISO dotted ring)
      // GATE-VISUAL: sized from the FIGHTER's on-screen height (F = 9.2 u in px, clamped 44..120 px at 720 p) and shorter (34 ticks, was 58): the whole burst is ~1.1 fighter heights (was ~2 at the old sizes, up to ~300 px)
      const F = clamp(9.2 * view.pxPerU, 44 * sc, 120 * sc), pw = Math.min(1.15, p.power);
      const d = (0.4 + 0.8 * ex) * F * pw;
      drawRing(ctx, ax, ay, d, d, p.c, 1);
      const r = (0.13 + 0.24 * ex) * F * pw;
      drawStar(ctx, ax, ay, r * 2.2, p.c, p.seed + t * 1.4, 1);
      drawStar(ctx, ax, ay, r * 1.3, '#ffffff', p.seed - t * 2.1, 1);
      for (let i = 0; i < 12; i++) {
        const a = p.seed + (i / 12) * TAU, r0 = (0.28 + 0.3 * ex) * F * pw, len = (0.16 + 0.26 * (1 - t)) * F * pw;
        drawSwoosh(ctx, ax + Math.cos(a) * (r0 + len * 0.5), ay + Math.sin(a) * (r0 + len * 0.5), Math.max(8, len * 1.4), a, null, 1);
      }
      ctx.restore();
    }
  }

  // the full-screen colour flash that used to be drawn here was removed: the ISO has no such art (flash() / flashA stay as inert state)
  drawScreen() {}
}
