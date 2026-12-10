// engine/fx.js — world-space effects for the side-view platform fighter. Code-drawn, no assets.
// All positions are WORLD units (u, y UP). The renderer advances the system once per sim tick (update()) and draws it every frame.
//   const fx = new FX();
//   fx.spark(x,y,power,color,dirX,dirY)   hit spark: star flash + streak lines + ring (+ long slash line for heavy hits)
//   fx.ring(x,y,color,r0,r1,life,width)   expanding ring        fx.dust(x,y,n,dir,{color,size,spread})  ground/air puffs
//   fx.poof / fx.motes                    round puffs / sparkle motes
//   fx.text(x,y,str,color,size,life)      floating text          fx.speedLines(x,y,dx,dy,n,len)          streaks behind fast things
//   fx.koBlast(x,y,angleRad,color,power)  KO star-blast: anchored at the world point (the blast-zone edge) and clamped to the screen edge at draw time
//   fx.debris(x,y,color,n)                shield-break shards   fx.shake(mag)  fx.flash(alpha,color)  fx.punch(z)  (camera zoom kick)
//   fx.update()  — 1 tick   fx.draw(ctx, view)  — view = { sx(x), sy(y), pxPerU, w, h }   fx.drawScreen(ctx,w,h) — full-screen flash
// Nothing here touches the DOM at import time.

const TAU = Math.PI * 2;
const rnd = Math.random;
const MAX_LINES = 420, MAX_DOTS = 360, MAX_RINGS = 90, MAX_STARS = 40, MAX_TEXTS = 24, MAX_KOS = 6;

function cap(arr, n) { if (arr.length > n) arr.splice(0, arr.length - n); }

// n-point star path centred on 0,0
function starPath(ctx, r, inner, pts, rot) {
  ctx.beginPath();
  for (let i = 0; i < pts * 2; i++) {
    const a = rot + (i * Math.PI) / pts;
    const rr = i % 2 ? r * inner : r;
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.closePath();
}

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
    const r = 3.4 + power * 2.7;
    this.stars.push({ x, y, r, rot: rnd() * 1.6, drot: 0.05, life: 7 + Math.min(4, power | 0), max: 9, c: color, c2: '#fff', pts: power > 1.6 ? 10 : 8, inner: 0.3 });
    this.rings.push({ x, y, r: 1, dr: (4.2 + power * 2.6) / 9, life: 9, max: 9, c: '#fff', w: 0.5 + power * 0.25, a: 0.9 });
    if (power >= 1.5 && hasDir) { // long slash line along the hit direction (heavy hits)
      const L = 8 + power * 5;
      this.lines.push({ x: x + dx * 2, y: y + dy * 2, vx: dx * 1.4, vy: dy * 1.4, ux: dx, uy: dy, len: L, w: 0.9 + power * 0.2, life: 9, max: 9, c: '#fff', drag: 0.9, g: 0 });
      this.lines.push({ x: x - dx * 2, y: y - dy * 2, vx: -dx * 0.6, vy: -dy * 0.6, ux: -dx, uy: -dy, len: L * 0.55, w: 0.7, life: 8, max: 8, c: color, drag: 0.9, g: 0 });
    }
    cap(this.lines, MAX_LINES); cap(this.stars, MAX_STARS); cap(this.rings, MAX_RINGS);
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
    for (let i = 0; i < n; i++) this.dots.push({ x: x + (rnd() - 0.5) * 2 * spreadX, y: y + (rnd() - 0.5) * 2 * spreadY, vx: (rnd() - 0.5) * 0.06, vy: up * (0.6 + rnd() * 0.8), r: 0.3 + rnd() * 0.3, dr: -0.008, life: 18 + ((rnd() * 10) | 0), max: 28, c: color, g: 0, drag: 0.98, a0: 0.95 });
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
    this.kos.push({ x, y, ang, c: color, life: 58, max: 58, power, seed: rnd() * 6 });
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
      const p = D[i]; p.x += p.vx; p.y += p.vy; p.vx *= p.drag; p.vy = p.vy * p.drag + (p.g || 0); p.r = Math.max(0.05, p.r + p.dr); if (--p.life <= 0) D.splice(i, 1);
    }
    const R = this.rings;
    for (let i = R.length - 1; i >= 0; i--) {
      const p = R[i]; p.r += p.ease ? p.dr * (0.35 + 1.3 * (p.life / p.max)) : p.dr; if (!p.ease) p.dr *= 0.93; if (--p.life <= 0) R.splice(i, 1);
    }
    const S = this.stars;
    for (let i = S.length - 1; i >= 0; i--) { const p = S[i]; p.rot += p.drot; if (--p.life <= 0) S.splice(i, 1); }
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
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // dust / motes (behind the bright stuff)
    for (const p of this.dots) {
      const f = p.life / p.max;
      ctx.globalAlpha = Math.min(1, f * 1.6) * p.a0;
      ctx.fillStyle = p.c;
      const r = Math.max(0.8, p.r * k);
      ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), r, 0, TAU); ctx.fill();
    }
    // rings
    for (const p of this.rings) {
      const f = p.life / p.max;
      ctx.globalAlpha = Math.min(1, f * 1.5) * (p.a == null ? 1 : p.a);
      ctx.strokeStyle = p.c; ctx.lineWidth = Math.max(1, p.w * k * (0.4 + 0.6 * f));
      ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), Math.max(1, p.r * k), 0, TAU); ctx.stroke();
    }
    // streak lines
    for (const p of this.lines) {
      const f = p.life / p.max;
      ctx.globalAlpha = Math.min(1, f * 1.8) * (p.a0 || 1);
      ctx.strokeStyle = p.c; ctx.lineWidth = Math.max(1, p.w * k * (0.5 + 0.5 * f));
      const L = p.len * (0.35 + 0.65 * f);
      const x1 = sx(p.x), y1 = sy(p.y);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - p.ux * L * k, y1 + p.uy * L * k); ctx.stroke();
    }
    // stars (hit flash)
    for (const p of this.stars) {
      const f = p.life / p.max, r = p.r * k * (0.55 + 0.7 * f);
      ctx.save(); ctx.translate(sx(p.x), sy(p.y)); ctx.globalAlpha = Math.min(1, f * 2);
      starPath(ctx, r, p.inner, p.pts, p.rot); ctx.fillStyle = p.c; ctx.fill();
      starPath(ctx, r * 0.62, p.inner + 0.08, p.pts, p.rot + 0.2); ctx.fillStyle = p.c2; ctx.fill();
      ctx.restore();
    }
    // floating text
    if (this.texts.length) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const p of this.texts) {
        ctx.globalAlpha = Math.min(1, (p.life / p.max) * 2.2);
        const px = Math.max(10, Math.round(p.size * k));
        ctx.font = `bold ${px}px "Arial Black", Impact, sans-serif`;
        ctx.lineWidth = Math.max(3, px / 5); ctx.strokeStyle = '#000'; ctx.strokeText(p.s, sx(p.x), sy(p.y));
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
      const dx = Math.cos(p.ang), dy = -Math.sin(p.ang);  // screen direction of the exit (y down)
      const ex = 1 - Math.pow(1 - Math.min(1, t * 2.2), 3);  // ease-out expand
      const fade = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.translate(ax, ay);
      // light beam pointing back along the flight path (into the screen)
      const bl = (120 + 520 * ex) * sc * p.power, bw = (46 * (1 - t * 0.7)) * sc;
      const g = ctx.createLinearGradient(0, 0, -dx * bl, -dy * bl);
      g.addColorStop(0, '#fff'); g.addColorStop(0.35, p.c); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = g; ctx.lineCap = 'round'; ctx.lineWidth = bw;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-dx * bl, -dy * bl); ctx.stroke();
      // ring
      ctx.strokeStyle = p.c; ctx.lineWidth = Math.max(1, 18 * sc * (1 - t));
      ctx.beginPath(); ctx.arc(0, 0, (30 + 250 * ex) * sc * p.power, 0, TAU); ctx.stroke();
      // star (two layers)
      const r = (26 + 120 * ex) * sc * p.power;
      starPath(ctx, r, 0.32, 8, p.seed + t * 1.4); ctx.fillStyle = p.c; ctx.fill();
      starPath(ctx, r * 0.6, 0.36, 8, p.seed - t * 2.1); ctx.fillStyle = '#fff'; ctx.fill();
      // rays
      ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, 5 * sc * (1 - t));
      for (let i = 0; i < 14; i++) {
        const a = p.seed + (i / 14) * TAU;
        const r0 = (40 + 100 * ex) * sc * p.power, r1 = r0 + (30 + 70 * (1 - t)) * sc;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawScreen(ctx, w, h) {
    if (this.flashA > 0.01) { ctx.save(); ctx.globalAlpha = Math.min(0.8, this.flashA); ctx.fillStyle = this.flashColor; ctx.fillRect(0, 0, w, h); ctx.restore(); }
  }
}
