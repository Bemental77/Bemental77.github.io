// engine/footballdraw.js -- canvas renderer for the Football mode. Reads a FootballSim (engine/football.js) and draws a scrolling 3/4 view field,
// the kids (real Backyard Football sprites, team-coloured through the slot palette), the ball, scoreboard and pop-up text. Everything but the kids is drawn in code.
//
//   const r = new FootballRenderer(canvas);   await r.init(sim);      // loads colors.json + the 12 kid atlases
//   r.resize(cssW, cssH, dpr);                                         // call on layout changes
//   r.draw(sim, nowMs, { humans:[bool,bool], showTargets:bool });      // once per animation frame
//   r.hits  -> [{ id, slot (0..2), x, y, r }] receiver tap targets in CSS px (valid after draw())
import * as spr from './sprites.js';
import { ST, FIELD } from './football.js';

const LH = 360, PPY = 26, FIELD_TOP = 72, KY = 8.8, FW = FIELD.w, FL = FIELD.len, EZ = FIELD.ez;
const SPR_SCALE = 0.86;
const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
const BTN_COL = ['#ff6b5b', '#5aa7ff', '#ffd23f'];
const BTN_LBL = ['1', '2', '3'];
const luma = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const rgbs = (c, a) => (a == null ? 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')' : 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')');
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ORD = ['1st', '2nd', '3rd', '4th'];

function rng32(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class FootballRenderer {
  constructor(canvas) {
    this.canvas = canvas; this.g = canvas.getContext('2d');
    this.W = 640; this.H = 360; this.scale = 1; this.offY = 0; this.cssW = 640; this.cssH = 360; this.dpr = 1;
    this.cam = 60; this.camInit = false; this.colors = null; this.tables = new Map(); this.anim = new Map();
    this.popups = []; this.lastEv = 0; this.shake = 0; this.flash = null; this.last = 0; this.hits = []; this.parts = [];
    this.crowd = null; this.teamCol = [[220, 60, 50], [60, 120, 230]];
  }
  async init(sim) {
    this.colors = await spr.loadColors();
    const ids = new Set(); for (const p of sim.players) ids.add(p.kid);
    await Promise.all([...ids].map(id => spr.loadKid(id)));
    this.setTeams(sim);
    this.lastEv = sim.evId;
  }
  setTeams(sim) {
    this.schemes = sim.tm.map(t => t.colorSet | 0);
    const S = this.colors && this.colors.teamSchemes ? this.colors.teamSchemes : null;
    this.teamCol = [0, 1].map(t => (S ? S[this.schemes[t] % S.length].jersey : (t ? [60, 120, 230] : [220, 60, 50])));
    this.teamTrim = [0, 1].map(t => (S ? S[this.schemes[t] % S.length].rampB[2] : [231, 231, 231]));
    this.tables.clear();
  }
  resize(cssW, cssH, dpr) {
    this.cssW = cssW; this.cssH = cssH; this.dpr = dpr;
    const c = this.canvas; c.width = Math.max(2, Math.round(cssW * dpr)); c.height = Math.max(2, Math.round(cssH * dpr));
    // portrait: keep a full-width view and centre it vertically
    const sH = c.height / LH, sW = c.width / 520;
    this.scale = Math.min(sH, sW);
    this.W = c.width / this.scale; this.H = c.height / this.scale; this.offY = Math.max(0, (this.H - LH) / 2);
    this.crowd = null;
  }

  // ---------------------------------------------------------------- colours
  _table(kidId, team) {
    const key = kidId + '|' + team + '|' + this.schemes[team];
    let t = this.tables.get(key); if (t) return t;
    const colors = this.colors, ck = colors && colors.kids && colors.kids[kidId];
    if (!ck || !colors.teamSchemes) { t = spr.colorsFor(kidId, 0); this.tables.set(key, t); return t; }
    const S = colors.teamSchemes[this.schemes[team] % colors.teamSchemes.length], base = ck.default.rgb, roles = ck.roles || [];
    const out = base.map(c => (c ? c.slice() : [0, 0, 0]));
    const groups = { jersey: [], helmet: [], jerseyTrim: [] };
    for (let k = 1; k < 16; k++) { const r = roles[k]; if (groups[r]) groups[r].push(k); }
    const apply = (arr, ramp, lo, hi) => { arr.sort((a, b) => luma(base[a]) - luma(base[b])); arr.forEach((k, i) => { const f = arr.length > 1 ? i / (arr.length - 1) : 0.5; out[k] = ramp[Math.round(lo + f * (hi - lo))].slice(); }); };
    apply(groups.jersey, S.rampA, 1, 3); apply(groups.helmet, S.rampB, 0, 3);
    groups.jerseyTrim.forEach(k => { out[k] = S.rampA[0].slice(); });
    this.tables.set(key, out); return out;
  }

  // ---------------------------------------------------------------- projection
  _ps(y) { return 0.84 + 0.16 * (y / FW); }
  _sx(x, y) { return this.W / 2 + (x - this.cam) * PPY * this._ps(y); }
  _sy(y) { return this.offY + FIELD_TOP + y * KY; }

  // ---------------------------------------------------------------- events -> popups
  _events(sim) {
    for (const e of sim.ev) {
      if (e.n <= this.lastEv) continue; this.lastEv = e.n;
      if (e.type === 'popup') this.popups.push({ text: e.text, sub: e.sub, col: e.col, big: !!e.big, t0: this.last || performance.now(), slot: Math.min(2, this.popups.length) });   // slot: a second message that arrives while one is showing sits below it
      else if (e.type === 'tackle') { this.shake = Math.max(this.shake, 4); const p = sim.players[e.id]; this._puff(p.x, p.y, 7); }
      else if (e.type === 'score' && e.pts >= 6) { this.flash = { t0: this.last, col: '#ffd23f' }; }
      else if (e.type === 'whiff') { const p = sim.players[e.id]; this._puff(p.x, p.y, 3); }
    }
  }
  _puff(x, y, n) { for (let i = 0; i < n; i++) this.parts.push({ x, y, z: 0.3, vx: (Math.sin(i * 2.3 + x) * 2.2), vy: (Math.cos(i * 1.7 + y) * 1.2), vz: 1.5 + (i % 3) * 0.6, life: 0.5 + (i % 4) * 0.1, age: 0 }); }

  // ---------------------------------------------------------------- main draw
  draw(sim, now, opts = {}) {
    const g = this.g, dt = this.last ? clamp((now - this.last) / 1000, 0, 0.1) : 0.016;
    this.last = now;
    this._events(sim);
    // camera
    const b = sim.ball;
    let tx = sim.los;
    const hold = b.holder >= 0 ? sim.players[b.holder] : null;
    if (sim.phase === 'live' || sim.phase === 'dead') {
      if (hold) tx = hold.x + (hold.vx > 0.5 ? 2.5 : hold.vx < -0.5 ? -2.5 : 0); else if (b.st === 'air' || b.st === 'kick') tx = b.x + (b.x1 - b.x0) * 0.12; else tx = b.x;
    } else tx = sim.los + sim.dirO * 4;
    const halfV = (this.W / 2) / (PPY * 0.84);
    tx = clamp(tx, halfV - 8, FL - halfV + 8);
    if (!this.camInit) { this.cam = tx; this.camInit = true; }
    this.cam += (tx - this.cam) * Math.min(1, dt * (sim.phase === 'live' ? 5.5 : 3.5));
    const s = this.scale;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#05080a'; g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    let shx = 0, shy = 0;
    if (this.shake > 0.2) { shx = Math.sin(now * 0.09) * this.shake; shy = Math.cos(now * 0.11) * this.shake * 0.6; this.shake *= Math.pow(0.02, dt); }
    g.setTransform(s, 0, 0, s, shx * s, shy * s);
    this._field(g, sim, now);
    this._markers(g, sim);
    this._entities(g, sim, now, dt, opts);
    this._particles(g, dt);
    g.setTransform(s, 0, 0, s, 0, 0);
    this._scoreboard(g, sim, now);
    this._popups(g, now);
    if (this.flash) { const a = 1 - (now - this.flash.t0) / 700; if (a <= 0) this.flash = null; else { g.fillStyle = this.flash.col; g.globalAlpha = a * 0.35; g.fillRect(0, 0, this.W, this.H); g.globalAlpha = 1; } }
  }

  // ---------------------------------------------------------------- field
  _crowdImg() {
    if (this.crowd) return this.crowd;
    const c = document.createElement('canvas'); const w = 1400, h = 86; c.width = w; c.height = h; const k = c.getContext('2d'); const r = rng32(1234567);
    const grd = k.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#0a1020'); grd.addColorStop(1, '#1c2236'); k.fillStyle = grd; k.fillRect(0, 0, w, h);
    const cols = ['#c0392b', '#2e86de', '#f1c40f', '#ecf0f1', '#27ae60', '#e67e22', '#8e44ad', '#ff9ff3', '#1abc9c', '#bdc3c7'];
    for (let row = 0; row < 7; row++) {
      const y = 8 + row * 11;
      for (let x = (row % 2) * 4; x < w; x += 8) {
        const col = cols[Math.floor(r() * cols.length)];
        k.fillStyle = '#2a2f45'; k.fillRect(x - 1, y + 3, 7, 8);        // shoulders
        k.fillStyle = col; k.fillRect(x, y + 4, 5, 7);                  // shirt
        k.fillStyle = r() < 0.5 ? '#f2c9a0' : r() < 0.5 ? '#c68642' : '#8d5524'; k.beginPath(); k.arc(x + 2.5, y + 1.8, 2.4, 0, 6.3); k.fill();
      }
    }
    k.fillStyle = '#00000055'; k.fillRect(0, h - 10, w, 10);
    this.crowd = c; return c;
  }
  _field(g, sim, now) {
    const W = this.W, H = this.H;
    // stands
    const top = this.offY + FIELD_TOP - 8 * KY * 0 - 74;
    g.fillStyle = '#0a1020'; g.fillRect(0, 0, W, this.offY + FIELD_TOP);
    const crowd = this._crowdImg(); const off = -((this.cam * 5) % 1400);
    for (let i = 0; i < 3; i++) g.drawImage(crowd, off + i * 1400, this.offY + FIELD_TOP - 86 + 2);
    // far wall / ad board
    g.fillStyle = '#10231a'; g.fillRect(0, this.offY + FIELD_TOP - 8, W, 8);
    g.fillStyle = '#ffd23f'; g.font = '800 7px ' + FONT; g.textAlign = 'left';
    for (let x = ((-this.cam * 22) % 220) - 220; x < W; x += 220) g.fillText('BACKYARD KIDS SMASH  FOOTBALL', x, this.offY + FIELD_TOP - 2);
    // grass
    const x0 = clamp(Math.floor(this.cam - (W / 2) / (PPY * 0.84) - 2), 0, FL), x1 = clamp(Math.ceil(this.cam + (W / 2) / (PPY * 0.84) + 2), 0, FL);
    const quad = (xa, xb, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(this._sx(xa, 0), this._sy(0)); g.lineTo(this._sx(xb, 0), this._sy(0)); g.lineTo(this._sx(xb, FW), this._sy(FW)); g.lineTo(this._sx(xa, FW), this._sy(FW)); g.closePath(); g.fill(); };
    // outside the field: dark grass band left and right
    g.fillStyle = '#1d4d2b'; g.fillRect(0, this.offY + FIELD_TOP, W, FW * KY);
    for (let x = Math.floor(x0 / 5) * 5; x < x1; x += 5) {
      if (x < 0 || x >= FL) continue;
      if (x < EZ || x >= FL - EZ) { const t = x < EZ ? 0 : 1; quad(x, x + 5, rgbs(this.teamCol[t].map(v => Math.round(v * 0.42 + 30)))); }
      else quad(x, x + 5, ((x / 5) | 0) % 2 ? '#2f8a3a' : '#35963f');
    }
    // end zone text
    for (let t = 0; t < 2; t++) {
      const cx = t === 0 ? EZ / 2 : FL - EZ / 2; const sx = this._sx(cx, FW / 2);
      if (sx < -80 || sx > W + 80) continue;
      g.save(); g.translate(sx, this._sy(FW / 2)); g.rotate(t === 0 ? -Math.PI / 2 : Math.PI / 2); g.scale(1, 0.62);
      const nm = sim.tm[t].name.toUpperCase().slice(0, 16); let fz = 30; g.font = '900 ' + fz + 'px ' + FONT; while (fz > 12 && g.measureText(nm).width > 236) { fz -= 2; g.font = '900 ' + fz + 'px ' + FONT; }
      g.textAlign = 'center'; g.fillStyle = rgbs(this.teamTrim[t], 0.55); g.strokeStyle = '#0006'; g.lineWidth = 3;
      g.strokeText(nm, 0, 10); g.fillText(nm, 0, 10); g.restore();
    }
    // lines
    g.lineCap = 'butt';
    const line = (x, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(this._sx(x, 0), this._sy(0)); g.lineTo(this._sx(x, FW), this._sy(FW)); g.stroke(); };
    for (let x = Math.max(EZ, Math.floor(x0 / 5) * 5); x <= Math.min(FL - EZ, x1); x += 5) line(x, x === EZ || x === FL - EZ ? 3 : x % 10 === 0 ? 2 : 1.4, 'rgba(255,255,255,.85)');
    line(0, 3, '#fff'); line(FL, 3, '#fff');
    // hash marks + numbers
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1;
    for (let x = Math.max(EZ + 1, x0); x < Math.min(FL - EZ, x1); x++) {
      for (const y of [0.4, 11.5, 18.5, FW - 1.2]) { g.beginPath(); g.moveTo(this._sx(x, y), this._sy(y)); g.lineTo(this._sx(x, y + 0.8), this._sy(y + 0.8)); g.stroke(); }
    }
    g.fillStyle = 'rgba(255,255,255,.7)'; g.font = '900 16px ' + FONT; g.textAlign = 'center';
    for (let x = 20; x <= 100; x += 10) {
      if (x < x0 - 2 || x > x1 + 2) continue;
      const n = Math.min(x - EZ, FL - EZ - x), txt = String(n);
      for (const y of [4, FW - 4.5]) { g.save(); g.translate(this._sx(x, y), this._sy(y)); g.scale(1, 0.62); g.fillText(txt, 0, 6); g.restore(); }
    }
    // sidelines
    g.strokeStyle = '#fff'; g.lineWidth = 2.5;
    for (const y of [0, FW]) { g.beginPath(); g.moveTo(this._sx(x0, y), this._sy(y)); g.lineTo(this._sx(x1, y), this._sy(y)); g.stroke(); }
    // near sideline strip: benches / coaches / pylons
    const yb = this._sy(FW);
    g.fillStyle = '#16301f'; g.fillRect(0, yb, W, H - yb);
    g.fillStyle = '#0c1a12'; g.fillRect(0, yb + 14, W, H - yb);
    for (let x = Math.floor(this.cam / 12) * 12 - 40; x < this.cam + 50; x += 12) { const sx = this._sx(x, FW); g.fillStyle = '#5a3b1f'; g.fillRect(sx - 20, yb + 6, 40, 6); g.fillStyle = '#7b5230'; g.fillRect(sx - 20, yb + 4, 40, 3); }
    // goal posts
    for (const gx of [0, FL]) {
      const sx = this._sx(gx, FW / 2); if (sx < -60 || sx > W + 60) continue;
      const sy = this._sy(FW / 2), sc = PPY * 0.9;
      g.strokeStyle = '#ffd23f'; g.lineWidth = 2.5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx, sy - 3.2 * sc); g.stroke();
      g.beginPath(); g.moveTo(sx - 3.1 * PPY * 0.2 * 3, sy - 3.2 * sc); g.lineTo(sx + 3.1 * PPY * 0.2 * 3, sy - 3.2 * sc); g.stroke();
      g.beginPath(); g.moveTo(sx - 3.1 * PPY * 0.2 * 3, sy - 3.2 * sc); g.lineTo(sx - 3.1 * PPY * 0.2 * 3, sy - 7.4 * sc); g.moveTo(sx + 3.1 * PPY * 0.2 * 3, sy - 3.2 * sc); g.lineTo(sx + 3.1 * PPY * 0.2 * 3, sy - 7.4 * sc); g.stroke();
      g.lineCap = 'butt';
    }
  }
  _markers(g, sim) {
    if (sim.phase === 'intro' || sim.phase === 'gameover' || sim.phase === 'between') return;
    const d = sim.dirO;
    const fdLine = (sim.fd - sim.los) * d > 0.01 && sim.fd > EZ - 0.01 && sim.fd < FL - EZ + 0.01;
    const draw = (x, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(this._sx(x, 0), this._sy(0)); g.lineTo(this._sx(x, FW), this._sy(FW)); g.stroke(); };
    if (sim.phase !== 'live' || true) {
      if (!sim.conv) draw(sim.los, 'rgba(60,140,255,.9)', 3);
      if (fdLine && !sim.conv) draw(sim.fd, 'rgba(255,214,0,.95)', 3.2);
    }
  }

  // ---------------------------------------------------------------- entities
  _animFor(p, sim, speed) {
    const b = sim.ball, hasBall = b.holder === p.id && b.st === 'held';
    const P = sim.play;
    let name = 'idle', tick = 0, loop = true;
    const a = this.anim.get(p.id) || { run: 0 }; this.anim.set(p.id, a);
    switch (p.st) {
      case ST.RUN: name = hasBall ? (p.jukeT > 0 || p.spinT > 0 ? 'run_ball_side' : 'run_ball') : (speed > 6.2 ? 'run' : 'run'); tick = a.run; break;
      case ST.DOWN: name = hasBall ? 'knockdown_ball' : 'knockdown'; tick = p.stT * 1.4; break;
      case ST.GETUP: name = 'getup'; tick = p.stT * 1.1; break;
      case ST.THROW: name = 'throw'; tick = p.stT * 2.2; break;
      case ST.LUNGE: name = 'attack2'; tick = p.stT * 1.8; break;
      case ST.BLOCK: name = 'shield'; tick = Math.min(14, p.stT) * 1.2; break;
      case ST.STUN: name = 'hurt'; tick = p.stT * 0.6; break;
      case ST.CELEB: name = 'celebrate'; tick = Math.max(0, p.stT) * 0.9; break;
      case ST.KICK: name = 'kick'; tick = p.stT * 2.1; break;
      case ST.SNAP: name = 'center_snap'; tick = p.stT * 1.2; break;
      default: {
        // standing
        const pre = sim.phase === 'presnap' || sim.phase === 'select' || sim.phase === 'intro';
        if (hasBall) name = 'idle_ball';
        else if (sim.phase === 'presnap' && p.team === sim.off) name = p.k === 0 ? 'qb_stance' : p.k === 4 ? 'center_stance' : 'stance_a';
        else if (sim.phase === 'presnap') name = p.k >= 4 ? 'stance_b' : 'ready';
        else if (sim.phase === 'live' && p.team !== sim.off && p.stT === 0) name = 'ready';
        else name = 'idle';
        if (P && sim.phase === 'live' && P.fake > 0 && b.holder === p.id) name = 'ball_raise';
        tick = 0;
      }
    }
    if (p.dive > 0 && p.st !== ST.LUNGE) { name = 'jump'; tick = (14 - p.dive) * 2.2; }
    return { name, tick };
  }
  _entities(g, sim, now, dt, opts) {
    this.hits.length = 0;
    const b = sim.ball, ents = [];
    for (const p of sim.players) ents.push({ k: 'p', y: p.y, x: p.x, p });
    ents.sort((a, c) => a.y - c.y || a.x - c.x);
    // shadows first
    for (const e of ents) {
      const p = e.p, sx = this._sx(p.x, p.y), sy = this._sy(p.y), sc = this._ps(p.y);
      g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(sx, sy, 9 * sc, 3.6 * sc, 0, 0, 6.3); g.fill();
    }
    // controlled-player rings
    for (let t = 0; t < 2; t++) {
      if (!opts.humans || !opts.humans[t]) continue; const id = sim.ctl[t]; if (id < 0) continue;
      const p = sim.players[id], sx = this._sx(p.x, p.y), sy = this._sy(p.y), sc = this._ps(p.y);
      g.strokeStyle = rgbs(this.teamCol[t].map(v => Math.min(255, v + 60))); g.lineWidth = 2.5; g.beginPath(); g.ellipse(sx, sy, 13 * sc, 5.4 * sc, 0, 0, 6.3); g.stroke();
      g.strokeStyle = '#ffffffaa'; g.lineWidth = 1; g.beginPath(); g.ellipse(sx, sy, 15.5 * sc, 6.4 * sc, 0, 0, 6.3); g.stroke();
    }
    this._ballShadow(g, sim);
    let ballDrawn = false;
    const drawBallNow = (z0) => { /* ball is drawn in depth order with the players when in the air */ };
    // draw in depth order: players, with the free ball inserted by its ground y
    const bf = this._ballFree(sim);
    for (const e of ents) {
      if (bf && !ballDrawn && b.y <= e.y) { this._ball(g, sim, now); ballDrawn = true; }
      this._player(g, sim, e.p, now, dt, opts);
    }
    if (bf && !ballDrawn) this._ball(g, sim, now);
    // markers over heads
    this._overlays(g, sim, now, opts);
  }
  _ballFree(sim) { const st = sim.ball.st; return st === 'air' || st === 'kick' || st === 'loose' || st === 'spot' || st === 'snap'; }
  _ballShadow(g, sim) {
    const b = sim.ball; if (!this._ballFree(sim)) return;
    const sx = this._sx(b.x, b.y), sy = this._sy(clamp(b.y, -3, FW + 3)), k = 1 / (1 + Math.max(0, b.z) * 0.12);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(sx, sy, 5 * k, 2.2 * k, 0, 0, 6.3); g.fill();
  }
  _ball(g, sim, now) {
    const b = sim.ball, sc = this._ps(b.y), sx = this._sx(b.x, b.y), sy = this._sy(clamp(b.y, -3, FW + 3)) - Math.max(0, b.z) * 17 * sc;
    let ang = 0;
    if (b.st === 'air' || b.st === 'kick') { const dx = (b.x1 - b.x0), dy = (b.y1 - b.y0) * 0.5; ang = Math.atan2(dy, dx) - (b.u < 1 ? (0.6 - b.u * 1.2) : 0) * Math.sign(dx || 1); }
    else if (b.st === 'loose') ang = now * 0.012;
    g.save(); g.translate(sx, sy); g.rotate(ang);
    g.fillStyle = '#7a3b12'; g.beginPath(); g.ellipse(0, 0, 6.2 * sc, 3.7 * sc, 0, 0, 6.3); g.fill();
    g.strokeStyle = '#e6c9a0'; g.lineWidth = 1; g.beginPath(); g.moveTo(-2.2 * sc, 0); g.lineTo(2.2 * sc, 0); g.moveTo(-1 * sc, -1.2 * sc); g.lineTo(-1 * sc, 1.2 * sc); g.moveTo(1 * sc, -1.2 * sc); g.lineTo(1 * sc, 1.2 * sc); g.stroke();
    g.fillStyle = '#ffffff44'; g.beginPath(); g.ellipse(-1.5 * sc, -1.2 * sc, 2.2 * sc, 0.9 * sc, 0, 0, 6.3); g.fill();
    g.restore();
  }
  _player(g, sim, p, now, dt, opts) {
    const sx = this._sx(p.x, p.y), sy = this._sy(p.y), sc = this._ps(p.y);
    const speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
    const a = this.anim.get(p.id) || { run: 0 }; this.anim.set(p.id, a);
    a.run += dt * 60 * (0.35 + speed * 0.115);
    const kid = spr.getKidSync(p.kid);
    const rgb = this._table(p.kid, p.team);
    if (!kid || kid.placeholder && false) { this._fallbackPlayer(g, p, sx, sy, sc); return; }
    const an = this._animFor(p, sim, speed);
    const dir = spr.dirFromVector(p.fx, p.fy * 0.8);
    const canvas = spr.getColored(kid, rgb);
    const f = spr.frameFor(kid, an.name, dir, an.tick);
    let lift = 0;
    if (p.dive > 0 && p.st !== ST.LUNGE) lift = Math.sin((14 - p.dive) / 14 * 3.1416) * 7;
    spr.drawFrame(g, kid, canvas, f.frameIdx, sx, sy - lift, { flip: f.flip, scale: SPR_SCALE * sc });
  }
  _fallbackPlayer(g, p, sx, sy, sc) {
    g.fillStyle = rgbs(this.teamCol[p.team]); g.beginPath(); g.ellipse(sx, sy - 14 * sc, 7 * sc, 12 * sc, 0, 0, 6.3); g.fill();
    g.fillStyle = '#f1c9a0'; g.beginPath(); g.arc(sx, sy - 28 * sc, 5 * sc, 0, 6.3); g.fill();
  }
  _overlays(g, sim, now, opts) {
    const P = sim.play;
    // receiver buttons for the human offense during a pass
    if (opts.showTargets && P && sim.phase === 'live' && sim.ball.st === 'held' && sim.ball.holder === P.qb && !P.thrown && (P.kind === 'pass' || (P.kind === 'trick' && P.fleaStage === 3))) {
      P.recv.forEach((id, i) => {
        const p = sim.players[id], sx = this._sx(p.x, p.y), sc = this._ps(p.y), y = this._sy(p.y) - 46 * sc;
        g.fillStyle = BTN_COL[i]; g.strokeStyle = '#000b'; g.lineWidth = 2; g.beginPath(); g.arc(sx, y, 10, 0, 6.3); g.fill(); g.stroke();
        g.fillStyle = '#101010'; g.font = '900 12px ' + FONT; g.textAlign = 'center'; g.fillText(BTN_LBL[i], sx, y + 4.2);
        g.fillStyle = BTN_COL[i]; g.beginPath(); g.moveTo(sx - 4, y + 9); g.lineTo(sx + 4, y + 9); g.lineTo(sx, y + 14); g.fill();
        // CSS px hit target (generous)
        const k = this.scale / this.dpr;
        this.hits.push({ id, slot: i, x: sx * k, y: (y + 10) * k, r: 34 });
      });
    }
    // defensive marker for the human defense: a small arrow over the controlled player
    for (let t = 0; t < 2; t++) {
      if (!opts.humans || !opts.humans[t]) continue; const id = sim.ctl[t]; if (id < 0) continue;
      const p = sim.players[id], sx = this._sx(p.x, p.y), sc = this._ps(p.y), y = this._sy(p.y) - 44 * sc + Math.sin(now * 0.008) * 2;
      g.fillStyle = rgbs(this.teamCol[t].map(v => Math.min(255, v + 80))); g.strokeStyle = '#000b'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(sx, y + 7); g.lineTo(sx - 6, y - 3); g.lineTo(sx + 6, y - 3); g.closePath(); g.fill(); g.stroke();
      const lab = opts.humans[0] && opts.humans[1] ? 'P' + (t + 1) : '';
      if (lab) { g.fillStyle = '#fff'; g.font = '900 9px ' + FONT; g.textAlign = 'center'; g.fillText(lab, sx, y - 6); }
    }
    // landing spot of the ball in the air
    const b = sim.ball;
    if (b.st === 'air' && !b.auto && b.u < 1) {
      const sx = this._sx(b.x1, b.y1), sy = this._sy(clamp(b.y1, -2, FW + 2)), r = 9 * (1 - b.u * 0.4);
      g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; g.beginPath(); g.ellipse(sx, sy, r * 1.3, r * 0.55, 0, 0, 6.3); g.stroke();
    }
  }
  _particles(g, dt) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const q = this.parts[i]; q.age += dt; if (q.age >= q.life) { this.parts.splice(i, 1); continue; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.vz -= 9 * dt; q.z = Math.max(0, q.z + q.vz * dt);
      const sx = this._sx(q.x, q.y), sy = this._sy(q.y) - q.z * 12, a = 1 - q.age / q.life;
      g.fillStyle = 'rgba(230,220,190,' + (a * 0.6).toFixed(2) + ')'; g.beginPath(); g.arc(sx, sy, 2.4 + (1 - a) * 2, 0, 6.3); g.fill();
    }
  }

  // ---------------------------------------------------------------- HUD
  _rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  _scoreboard(g, sim, now) {
    const W = this.W, y0 = this.offY + 6, bw = 340, bh = 40, x0 = W / 2 - bw / 2;
    g.fillStyle = 'rgba(8,14,10,.82)'; this._rr(g, x0, y0, bw, bh, 9); g.fill(); g.strokeStyle = '#2f6b3f'; g.lineWidth = 2; g.stroke();
    // team blocks
    for (let t = 0; t < 2; t++) {
      const left = t === 0, bx = left ? x0 + 4 : x0 + bw - 4 - 112;
      g.fillStyle = rgbs(this.teamCol[t]); this._rr(g, bx, y0 + 4, 112, bh - 8, 6); g.fill();
      g.fillStyle = '#fff'; g.font = '900 11px ' + FONT; g.textAlign = left ? 'left' : 'right';
      const nm = sim.tm[t].name.toUpperCase().slice(0, 14);
      let fs = 11; g.font = '900 ' + fs + 'px ' + FONT; while (fs > 7 && g.measureText(nm).width > 76) { fs -= 0.5; g.font = '900 ' + fs + 'px ' + FONT; }
      g.save(); g.shadowColor = '#000'; g.shadowBlur = 3;
      g.fillText(nm, left ? bx + 7 : bx + 105, y0 + 17);
      g.font = '900 20px ' + FONT; g.textAlign = left ? 'right' : 'left'; g.fillText(String(sim.tm[t].score), left ? bx + 105 : bx + 7, y0 + 31);
      g.restore();
      // possession football + timeouts
      if (sim.off === t && sim.phase !== 'gameover') { g.fillStyle = '#7a3b12'; g.beginPath(); g.ellipse(left ? bx + 13 : bx + 99, y0 + 28, 6, 3.6, 0, 0, 6.3); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1; g.beginPath(); g.moveTo(left ? bx + 10 : bx + 96, y0 + 28); g.lineTo(left ? bx + 16 : bx + 102, y0 + 28); g.stroke(); }
      for (let i = 0; i < sim.tm[t].to; i++) { g.fillStyle = '#ffd23f'; g.fillRect((left ? bx + 8 : bx + 90) + i * 8, y0 + 35, 6, 2.4); }
    }
    // centre: quarter + clock
    const secs = Math.ceil(sim.clock / 60), mm = Math.floor(secs / 60), ss = secs % 60;
    g.textAlign = 'center'; g.fillStyle = '#ffd23f'; g.font = '900 10px ' + FONT; g.fillText('Q' + sim.qs, W / 2, y0 + 14);
    g.fillStyle = '#fff'; g.font = '900 18px ' + FONT; g.fillText(mm + ':' + (ss < 10 ? '0' : '') + ss, W / 2, y0 + 32);
    // down & distance strip
    if (sim.phase !== 'gameover') {
      const goal = (sim.fd === (sim.off === 0 ? FL - EZ : EZ));
      const yl = sim._yl(sim.off, sim.los); const spot = yl < 50 ? 'OWN ' + Math.round(yl) : yl === 50 ? 'MIDFIELD' : 'OPP ' + Math.round(100 - yl);
      const calm = sim.phase !== 'live' && sim.phase !== 'dead';          // down & distance is only re-read between plays (a turnover flips the possession mid-play)
      let txt = sim.conv ? 'CONVERSION' : ORD[sim.down - 1] + ' & ' + (goal ? 'GOAL' : sim.ydsToGo) + '  at ' + spot;
      if (calm || !this._dd) this._dd = txt; else txt = this._dd;
      g.font = '800 11px ' + FONT; const tw = g.measureText(txt).width + 22;
      g.fillStyle = 'rgba(8,14,10,.82)'; this._rr(g, W / 2 - tw / 2, y0 + bh + 3, tw, 17, 8); g.fill();
      g.fillStyle = '#e8f6e0'; g.fillText(txt, W / 2, y0 + bh + 15.5);
    }
  }
  _popups(g, now) {
    const W = this.W, cy = this.offY + FIELD_TOP + FW * KY * 0.42;
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const q = this.popups[i], age = (now - q.t0) / 1000, life = q.big ? 2.6 : 1.5;
      if (age > life) { this.popups.splice(i, 1); continue; }
      const k = age < 0.18 ? age / 0.18 : 1, a = age > life - 0.4 ? (life - age) / 0.4 : 1;
      const sc = (q.big ? 1.25 : 0.85) * (0.6 + 0.4 * (k < 1 ? 1 + (1 - k) * 0.6 : 1));
      g.save(); g.globalAlpha = clamp(a, 0, 1); g.translate(W / 2, cy + q.slot * 50 - (q.big ? 0 : 38)); g.scale(sc, sc);
      g.font = '900 36px ' + FONT; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = 8; g.strokeStyle = '#000d';
      g.strokeText(q.text, 0, 0);
      const col = q.col === 0 || q.col === 1 ? this.teamCol[q.col].map(v => Math.min(255, v + 70)) : [255, 214, 80];
      g.fillStyle = rgbs(col); g.fillText(q.text, 0, 0);
      if (q.sub) { g.font = '900 16px ' + FONT; g.lineWidth = 5; g.strokeText(q.sub, 0, 24); g.fillStyle = '#fff'; g.fillText(q.sub, 0, 24); }
      g.restore();
    }
  }
}
