// engine/fx.js — camera, hit sparks, dust, KO blasts, floating text, screen shake. Code-drawn (no art assets needed).

export class Camera {
  constructor(stage) {
    this.stage = stage;
    this.cx = stage.w / 2; this.cy = stage.h / 2; this.zoom = 1;
    this.tx = this.cx; this.ty = this.cy; this.tz = 1;
    this.vw = 960; this.vh = 540;
    this.snap = true;
  }
  minZoom(vw, vh) { return Math.max(vw / this.stage.w, vh / this.stage.h); }
  // fighters: array with x,y,z,dead,state ; frames the living ones inside the bg
  update(fighters, vw, vh, extra) {
    this.vw = vw; this.vh = vh;
    const live = fighters.filter((f) => !f.dead && !f.out);
    const minZ = this.minZoom(vw, vh);
    if (live.length) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const f of live) {
        const sy = f.y - Math.max(-60, Math.min(260, f.z)) * 0.9; // heads/airborne
        x0 = Math.min(x0, f.x); x1 = Math.max(x1, f.x);
        y0 = Math.min(y0, sy - 55); y1 = Math.max(y1, f.y + 14);
      }
      if (extra) for (const p of extra) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
      const padX = 120, padY = 90;
      x0 -= padX; x1 += padX; y0 -= padY; y1 += padY + 40; // extra room at the bottom for the HUD
      const need = Math.min(vw / Math.max(60, x1 - x0), vh / Math.max(60, y1 - y0));
      this.tz = Math.max(minZ, Math.min(minZ * 2.4, need));
      this.tx = (x0 + x1) / 2; this.ty = (y0 + y1) / 2;
    }
    const k = this.snap ? 1 : 0.09;
    this.snap = false;
    this.zoom += (this.tz - this.zoom) * k;
    this.zoom = Math.max(minZ, this.zoom);
    this.cx += (this.tx - this.cx) * k; this.cy += (this.ty - this.cy) * k;
    // keep the view inside the background
    const hw = vw / this.zoom / 2, hh = vh / this.zoom / 2;
    this.cx = Math.max(hw, Math.min(this.stage.w - hw, this.cx));
    this.cy = Math.max(hh, Math.min(this.stage.h - hh, this.cy));
  }
  sx(x) { return (x - this.cx) * this.zoom + this.vw / 2; }
  sy(y, z = 0) { return (y - this.cy - z) * this.zoom + this.vh / 2; }
}

export class FX {
  constructor() { this.parts = []; this.texts = []; this.rings = []; this.shake = 0; this.flash = 0; this.flashColor = '#fff'; this.slow = 0; }
  addShake(v) { this.shake = Math.max(this.shake, v); }
  spark(x, y, z, power = 1, color = '#fff') {
    const n = 6 + Math.floor(power * 6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = (2 + Math.random() * 4) * (0.7 + power * 0.4);
      this.parts.push({ k: 'line', x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, vz: Math.sin(a) * s * 0.5 + 1, life: 12 + Math.random() * 8, max: 20, c: i % 2 ? '#fff' : color, g: 0.1 });
    }
    this.rings.push({ x, y, z, r: 4, dr: 3 + power * 1.8, life: 10, max: 10, c: '#fff', w: 3 });
  }
  dust(x, y, n = 4, c = '#d8cfa8') {
    for (let i = 0; i < n; i++) this.parts.push({ k: 'dot', x: x + (Math.random() - 0.5) * 14, y: y + (Math.random() - 0.5) * 6, z: 1, vx: (Math.random() - 0.5) * 1.4, vy: (Math.random() - 0.5) * 0.4, vz: 0.4 + Math.random() * 0.8, life: 16 + Math.random() * 8, max: 24, c, g: 0, r: 2 + Math.random() * 3 });
  }
  ring(x, y, z, color, r = 8, dr = 3, life = 14) { this.rings.push({ x, y, z, r, dr, life, max: life, c: color, w: 4 }); }
  text(x, y, z, str, color = '#fff', size = 14, life = 50) { this.texts.push({ x, y, z, s: str, c: color, size, life, max: life }); }
  koBlast(x, y, z, color) {
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, s = 5 + Math.random() * 9;
      this.parts.push({ k: 'line', x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, vz: Math.sin(a) * s * 0.4, life: 26 + Math.random() * 14, max: 40, c: i % 3 ? color : '#fff', g: 0 });
    }
    this.rings.push({ x, y, z, r: 6, dr: 9, life: 24, max: 24, c: color, w: 8 });
    this.flash = 0.35; this.flashColor = color; this.addShake(9);
  }
  update() {
    for (const p of this.parts) { p.x += p.vx; p.y += p.vy; p.z += p.vz; p.vz -= p.g || 0; p.life--; }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const r of this.rings) { r.r += r.dr; r.dr *= 0.9; r.life--; }
    this.rings = this.rings.filter((r) => r.life > 0);
    for (const t of this.texts) { t.z += 0.5; t.life--; }
    this.texts = this.texts.filter((t) => t.life > 0);
    this.shake *= 0.86; if (this.shake < 0.2) this.shake = 0;
    this.flash *= 0.88; if (this.flash < 0.01) this.flash = 0;
  }
  // world-space effects, drawn after sprites
  draw(ctx, cam) {
    const z = cam.zoom;
    ctx.save();
    for (const r of this.rings) {
      ctx.globalAlpha = Math.max(0, r.life / r.max);
      ctx.strokeStyle = r.c; ctx.lineWidth = Math.max(1, r.w * (r.life / r.max) * z * 0.6);
      ctx.beginPath(); ctx.ellipse(cam.sx(r.x), cam.sy(r.y, r.z), r.r * z, r.r * z * 0.7, 0, 0, Math.PI * 2); ctx.stroke();
    }
    for (const p of this.parts) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / (p.max * 0.6)));
      const px = cam.sx(p.x), py = cam.sy(p.y, p.z);
      if (p.k === 'line') {
        ctx.strokeStyle = p.c; ctx.lineWidth = Math.max(1.5, 2.5 * z * 0.6);
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - p.vx * 2.2 * z, py - (p.vy - p.vz) * 2.2 * z); ctx.stroke();
      } else { ctx.fillStyle = p.c; ctx.fillRect(px - p.r * z / 2, py - p.r * z / 2, p.r * z, p.r * z); }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      ctx.globalAlpha = Math.min(1, t.life / (t.max * 0.5));
      ctx.font = `bold ${Math.round(t.size * Math.max(0.8, z * 0.8))}px "Arial Black", Impact, sans-serif`;
      const px = cam.sx(t.x), py = cam.sy(t.y, t.z);
      ctx.lineWidth = 4; ctx.strokeStyle = '#000'; ctx.strokeText(t.s, px, py);
      ctx.fillStyle = t.c; ctx.fillText(t.s, px, py);
    }
    ctx.restore();
  }
}
