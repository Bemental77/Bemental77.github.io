// engine/footballdraw.js -- canvas renderer for the Football mode. Reads a FootballSim (engine/football.js) and draws a scrolling 3/4 view field,
// the kids (real Backyard Football sprites, team-coloured through the slot palette), the ball, scoreboard and pop-up text. Everything on screen is Backyard Football ISO art
// (field backdrop = field-art bitmaps, ball/shadows/buttons = kid-stuff fx costumes, scoreboard/banners/lettering = overview-art); see engine/footballart.js.
//
//   const r = new FootballRenderer(canvas);   await r.init(sim);      // loads colors.json + the 12 kid atlases
//   r.resize(cssW, cssH, dpr);                                         // call on layout changes
//   r.draw(sim, nowMs, { humans:[bool,bool], showTargets:bool });      // once per animation frame
//   r.hits  -> [{ id, slot (0..2), x, y, r }] receiver tap targets in CSS px (valid after draw())
import * as spr from './sprites.js';
import { ST, FIELD } from './football.js';
import { FbArt, FIELD_IDS } from './footballart.js';

const LH = 360, PPY = 26, FIELD_TOP = 72, KY = 8.8, FW = FIELD.w, FL = FIELD.len, EZ = FIELD.ez;
const SPR_SCALE = 0.86;
// the field bitmap (field-art image125..160, 1600x640): white-line rectangle x 96..1522, y 230..602 = the 120 x 30 yd field (stages.json arena)
const SRC_X0 = 96, SRC_PX = (1522 - 96) / FL, SRC_Y0 = 230, SRC_PY = (602 - 230) / FW, SRC_W = 1600, SRC_H = 640;
const luma = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const rgbs = (c, a) => (a == null ? 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')' : 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')');
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// the ISO fields whose bitmap has clearly painted yard lines (the sand / dirt fields only have faint ones, so they are not picked automatically; any field can be set with setStage)
const LINED_FIELDS = ['dmitri_dome', 'phillips_phield', 'playground_commons', 'parks_dept_field_3', 'metro_civic_playfield', 'highland_greens'];
// home field: one of the lined ISO fields picked from the home team's name (stable for a given matchup)
function fieldFor(sim) { let h = 0; const n = String((sim.tm && sim.tm[0] && sim.tm[0].name) || ''); for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0; return LINED_FIELDS[h % LINED_FIELDS.length]; }

export class FootballRenderer {
  constructor(canvas) {
    this.canvas = canvas; this.g = canvas.getContext('2d');
    this.W = 640; this.H = 360; this.scale = 1; this.offY = 0; this.cssW = 640; this.cssH = 360; this.dpr = 1;
    this.cam = 60; this.camInit = false; this.colors = null; this.tables = new Map(); this.anim = new Map();
    this.popups = []; this.lastEv = 0; this.shake = 0; this.flash = null; this.last = 0; this.hits = [];
    this.art = new FbArt(); this.stage = null; this.stageId = ''; this.teamCol = [[220, 60, 50], [60, 120, 230]];
  }
  async init(sim) {
    this.colors = await spr.loadColors();
    const ids = new Set(); for (const p of sim.players) ids.add(p.kid);
    await Promise.all([...ids].map(id => spr.loadKid(id)));
    this.setTeams(sim);
    this.lastEv = sim.evId;
    await this.art.load();
    await this.setStage(this.stageId || fieldFor(sim));
  }
  // field backdrop = the ISO field-art bitmap (assets/stages/<id>[_rain|_snow].png); weather: '' | 'rain' | 'snow'
  async setStage(id, weather = '') { this.stageId = id; this.stage = await spr.loadImage('stages/' + id + (weather ? '_' + weather : '') + '.png'); }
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
      else if (e.type === 'tackle') { this.shake = Math.max(this.shake, 4); }
      else if (e.type === 'score' && e.pts >= 6) { this.flash = { t0: this.last, col: '#ffd23f' }; }
    }
  }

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
    tx = clamp(tx, halfV - 6, FL - halfV + 6);   // the field bitmap has ~8 yd of margin each side
    if (!this.camInit) { this.cam = tx; this.camInit = true; }
    this.cam += (tx - this.cam) * Math.min(1, dt * (sim.phase === 'live' ? 5.5 : 3.5));
    const s = this.scale;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.canvas.width, this.canvas.height);   // the ISO field bitmap covers the whole view
    let shx = 0, shy = 0;
    if (this.shake > 0.2) { shx = Math.sin(now * 0.09) * this.shake; shy = Math.cos(now * 0.11) * this.shake * 0.6; this.shake *= Math.pow(0.02, dt); }
    g.setTransform(s, 0, 0, s, shx * s, shy * s);
    this._field(g, sim, now);
    this._markers(g, sim);
    this._entities(g, sim, now, dt, opts);
    g.setTransform(s, 0, 0, s, 0, 0);
    this._scoreboard(g, sim, now);
    this._popups(g, now);
    if (this.flash && now - this.flash.t0 > 700) this.flash = null;   // (the old full-screen colour flash is gone: the ISO TOUCHDOWN banner is the score cue)
  }

  // ---------------------------------------------------------------- field
  // The whole field -- stands, grass, yard lines, hash marks, numbers, goal posts, sideline -- is the ISO bitmap, drawn in thin horizontal strips so each strip
  // gets the same perspective scale as the players (_sx). Nothing here is drawn by code.
  _band(g, img, sy0, sy1, dy0, dy1, ps) {
    const W = this.W, z = PPY * ps / SRC_PX, sc = SRC_X0 + this.cam * SRC_PX, half = (W / 2) / z; let s0 = sc - half, s1 = sc + half, d0 = 0, d1 = W;
    if (s0 < 0) { d0 = -s0 * z; s0 = 0; } if (s1 > SRC_W) { d1 = W - (s1 - SRC_W) * z; s1 = SRC_W; }
    if (d1 <= d0 || dy1 <= dy0) return; g.drawImage(img, s0, sy0, s1 - s0, Math.max(0.01, sy1 - sy0), d0, dy0, d1 - d0, dy1 - dy0);
  }
  _field(g, sim, now) {
    const img = this.stage; if (!img) return;
    const W = this.W, H = this.H, topY = this.offY + FIELD_TOP, zy = KY / SRC_PY, step = 0.5;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'low';
    // above the field (stands / fence / scenery): as many source rows as fit; any rest above is the bitmap's top row stretched
    const rows = Math.min(SRC_Y0, topY / zy), y0 = topY - rows * zy;
    if (y0 > 0) this._band(g, img, 0, 1, 0, Math.ceil(y0) + 1, this._ps(0));
    this._band(g, img, SRC_Y0 - rows, SRC_Y0, Math.floor(y0), topY + 1, this._ps(0));
    // the playing field, strip by strip
    for (let yd = 0; yd < FW; yd += step) {
      const dy0 = Math.floor(topY + yd * KY), dy1 = Math.ceil(topY + (yd + step) * KY);
      this._band(g, img, SRC_Y0 + yd * SRC_PY, SRC_Y0 + (yd + step) * SRC_PY, dy0, dy1, this._ps(yd + step / 2));
    }
    // below the field (near sideline / border): the bitmap rows under the field, then its last row stretched to the bottom of the view
    const by = Math.floor(topY + FW * KY), bh = Math.min(SRC_H - (SRC_Y0 + FW * SRC_PY), (H - (by - this.offY)) / zy + 1);
    this._band(g, img, SRC_Y0 + FW * SRC_PY, SRC_Y0 + FW * SRC_PY + bh, by, Math.ceil(by + bh * zy), this._ps(FW));
    const fy = Math.ceil(by + bh * zy) - 1; if (fy < this.canvas.height / this.scale) this._band(g, img, SRC_H - 1, SRC_H, fy, Math.ceil(this.canvas.height / this.scale) + 2, this._ps(FW));
    // end-zone team names: ISO lettering, rotated along the end zone (custom names have no ISO art, so they use the game's own glyphs)
    const art = this.art;
    if (art.ok) for (let t = 0; t < 2; t++) {
      const cx = t === 0 ? EZ / 2 : FL - EZ / 2, sx = this._sx(cx, FW / 2); if (sx < -80 || sx > W + 80) continue;
      const nm = sim.tm[t].name.toUpperCase().slice(0, 16), sc = Math.max(1, Math.min(2, Math.floor(236 / Math.max(1, art.textW(nm, 1)))));
      g.save(); g.translate(sx, this._sy(FW / 2)); g.rotate(t === 0 ? -Math.PI / 2 : Math.PI / 2); g.scale(1, 0.62);
      art.text(g, nm, 0, -8 * sc, { sc, col: rgbs(this.teamTrim[t]), align: 'c', shade: '#000', alpha: 0.6 }); g.restore();
    }
  }
  _pixel(col) { let c = this._pix && this._pix.get(col); if (c) return c; if (!this._pix) this._pix = new Map(); c = document.createElement('canvas'); c.width = c.height = 1; const k = c.getContext('2d'); k.fillStyle = col; k.fillRect(0, 0, 1, 1); this._pix.set(col, c); return c; }
  // line of scrimmage / first-down line: plain lines in the game's own blue and yellow (sampled from the ISO scoreboard glyphs)
  _markers(g, sim) {
    if (sim.phase === 'intro' || sim.phase === 'gameover' || sim.phase === 'between') return;
    const d = sim.dirO, art = this.art;
    const fdLine = (sim.fd - sim.los) * d > 0.01 && sim.fd > EZ - 0.01 && sim.fd < FL - EZ + 0.01;
    const draw = (x, col, w) => {   // one pixel of the ISO scoreboard art (its colour) stretched along the line: no stroke / path drawing
      const x0 = this._sx(x, 0), y0 = this._sy(0), x1 = this._sx(x, FW), y1 = this._sy(FW), px = this._pixel(col); if (!px) return;
      g.save(); g.globalAlpha = 0.9; g.translate(x0, y0); g.rotate(Math.atan2(y1 - y0, x1 - x0)); g.imageSmoothingEnabled = false; g.drawImage(px, 0, -w / 2, Math.hypot(x1 - x0, y1 - y0), w); g.restore();
    };
    if (!sim.conv) draw(sim.los, art.colorOf('digitsBlue', (r, g, b) => b > r + 60 && b > g + 40), 3);
    if (fdLine && !sim.conv) draw(sim.fd, art.colorOf('digitsLed', (r, g, b) => r > 200 && g > 180 && b < 120), 3.2);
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
      this.art.shadow(g, sx, sy, 20 * sc, 8 * sc, 0.3);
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
    this.art.shadow(g, sx, sy, 11 * k, 4.4 * k, 0.35);
  }
  // the ISO football (kid-stuff costume69): spiral frames in flight (anim 6), tumbling frames when loose (anim 10), resting frame otherwise
  _ball(g, sim, now) {
    const b = sim.ball, sc = this._ps(b.y), sx = this._sx(b.x, b.y), sy = this._sy(clamp(b.y, -3, FW + 3)) - Math.max(0, b.z) * 17 * sc;
    let kind = 'rest', dx = 1, dy = 0;
    if (b.st === 'air' || b.st === 'kick') { kind = 'fly'; dx = b.x1 - b.x0; dy = (b.y1 - b.y0) * 0.5; }
    else if (b.st === 'loose') { kind = 'tumble'; dx = b.vx; dy = b.vy * 0.5; }
    const dir = spr.dirFromVector(dx, dy), fi = this.art.ballFrame(kind, dir, now * 0.018);
    if (fi < 0 || !this.art.fxFrame(g, 'fx69', fi, sx, sy, 0.7 * sc)) return;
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
  // the kid atlas is the only player art; until it loads nothing is drawn for the player (no code-drawn stand-in)
  _fallbackPlayer(g, p, sx, sy, sc) { /* intentionally empty */ }
  _overlays(g, sim, now, opts) {
    const P = sim.play, art = this.art;
    // receiver buttons for the human offense during a pass: the ISO pass-target buttons (kid-stuff costume71) numbered with the ISO lettering
    if (opts.showTargets && P && sim.phase === 'live' && sim.ball.st === 'held' && sim.ball.holder === P.qb && !P.thrown && (P.kind === 'pass' || (P.kind === 'trick' && P.fleaStage === 3))) {
      const BTN = [{ f: 2, cx: -4 }, { f: 6, cx: -4 }, { f: 0, cx: 5 }];   // purple / cyan / purple round buttons (circle centre relative to the anchor)
      P.recv.forEach((id, i) => {
        const p = sim.players[id], sx = this._sx(p.x, p.y), sc = this._ps(p.y), y = this._sy(p.y) - 48 * sc, k = this.scale / this.dpr, b = BTN[i] || BTN[0], z = 0.62;
        if (art.fxFrame(g, 'fx71', b.f, sx - b.cx * z, y, z)) art.text(g, String(i + 1), sx, y - 5, { sc: 0.6, col: '#ffffff', align: 'c', shade: '#000' });
        this.hits.push({ id, slot: i, x: sx * k, y: (y + 10) * k, r: 34 });
      });
    }
    // marker over the human-controlled player: the ISO triangle marker (overview-art image357 cyan / 358 green; frame 0 = "1", 1 = "2")
    const both = opts.humans && opts.humans[0] && opts.humans[1];
    for (let t = 0; t < 2; t++) {
      if (!opts.humans || !opts.humans[t]) continue; const id = sim.ctl[t]; if (id < 0) continue;
      const p = sim.players[id], sx = this._sx(p.x, p.y), sc = this._ps(p.y), y = this._sy(p.y) - 56 * sc + Math.sin(now * 0.008) * 2, im = art.img[t ? 'markerTri2' : 'markerTri'];
      if (im) art.frame(g, t ? 'markerTri2' : 'markerTri', both ? t : 0, sx - 12, y - 10, 0.5, im);
    }
    // landing spot of the ball in the air: the ISO dotted ring of the play-calling board (makeplay-res image1828)
    const b = sim.ball;
    if (b.st === 'air' && !b.auto && b.u < 1) {
      const sx = this._sx(b.x1, b.y1), sy = this._sy(clamp(b.y1, -2, FW + 2)), r = 9 * (1 - b.u * 0.4), ring = this.art.img.ring;
      if (ring) { g.save(); g.imageSmoothingEnabled = false; g.drawImage(ring, sx - r * 1.3, sy - r * 0.55, r * 2.6, r * 1.1); g.restore(); }
    }
  }

  // ---------------------------------------------------------------- HUD
  // Scoreboard = the ISO JSN scoreboard frame (overview-art image406, 157x92) filled with the ISO LED digits (image410), blue digits (image414),
  // labels (image407 QTR, 408 DOWN &, 416 OPP./OWN) and the ISO lettering (image423) for team names. Pinned to the top-left corner.
  _scoreboard(g, sim, now) {
    const art = this.art; if (!art.ok || !art.img.scoreboard) return;
    const X = 4, Y = this.offY + 4;
    g.save(); g.translate(X, Y); g.imageSmoothingEnabled = false;
    art.frame(g, 'scoreboard', 0, 0, 0);
    // clock + quarter (top band)
    const secs = Math.ceil(sim.clock / 60), mm = Math.floor(secs / 60), ss = secs % 60;
    art.digits(g, String(mm % 10), 111, 11, { set: 'digitsBlue', gap: 1 });
    art.digits(g, String(Math.floor(ss / 10)) + String(ss % 10), 122, 11, { set: 'digitsBlue', gap: 1 });
    art.frame(g, 'labelQtr', 0, 62, 10); art.digits(g, String(Math.min(9, sim.qs)), 84, 10, { set: 'digitsBlue' });
    // team rows: colour tab, name (ISO lettering), possession ball, timeouts, score (LED digits)
    for (let t = 0; t < 2; t++) {
      const ry = 27 + t * 24;
      art.text(g, sim.tm[t].name.toUpperCase().slice(0, 9), 11, ry + 2, { col: rgbs(this.teamCol[t].map(v => Math.min(255, v + 70))), shade: '#000' });   // the team colour rides on the ISO lettering (no painted tab)
      if (sim.off === t && sim.phase !== 'gameover') art.fxFrame(g, 'fx69', art.ballFrame('rest', 'E', 0), 97, ry + 11, 0.7);
      for (let k = 0; k < sim.tm[t].to; k++) art.fxFrame(g, 'fx69', art.ballFrame('rest', 'E', 0), 14 + k * 8, ry + 21, 0.32);   // timeouts left = small ISO footballs
      art.digits(g, String(sim.tm[t].score), 150, ry + 5, { set: 'digitsLed', align: 'r', gap: 1 });
    }
    // down & distance strip (bottom band)
    if (sim.phase !== 'gameover') {
      const goal = (sim.fd === (sim.off === 0 ? FL - EZ : EZ));
      const yl = sim._yl(sim.off, sim.los), side = yl < 50 ? 'labelOpp' : 'labelOpp', sideFr = yl < 50 ? 1 : 0, yn = Math.round(yl < 50 ? yl : 100 - yl);
      const calm = sim.phase !== 'live' && sim.phase !== 'dead';          // down & distance is only re-read between plays (a turnover flips the possession mid-play)
      const st = { conv: !!sim.conv, down: sim.down, dist: goal ? -1 : sim.ydsToGo, yn, sideFr, mid: yl === 50 };
      if (calm || !this._dd) this._dd = st; const d = this._dd;
      if (d.conv) art.text(g, 'CONVERSION', 6, 74, { col: '#ffffff', shade: '#202080' });
      else {
        art.digits(g, String(Math.min(4, d.down)), 6, 76, { set: 'digitsBlue' });
        art.frame(g, 'labelDown', 0, 16, 76);
        if (d.dist < 0) art.frame(g, 'digitsBlue', 11, 16 + 47, 76); else art.digits(g, String(d.dist), 16 + 47, 76, { set: 'digitsBlue' });
        if (!d.mid) art.frame(g, 'labelOpp', d.sideFr, 90, 76);
        art.digits(g, String(d.yn), d.mid ? 90 : 113, 76, { set: 'digitsBlue' });
      }
    }
    g.restore();
  }
  // Pop-ups: the ISO banners where the game has one (TOUCHDOWN, SAFETY, FUMBLE!, INTERCEPTION!, RECOVERED, INCOMPLETE PASS, TURNOVER ON DOWNS), everything else in the ISO lettering.
  _banner(text) {
    const t = String(text).toUpperCase();
    if (t === 'TOUCHDOWN!') return ['tdBanner', 0]; if (t === 'SAFETY!') return ['safetyBanner', 0]; if (t === 'FUMBLE!') return ['fumble', 0];
    if (t === 'INTERCEPTED!') return ['fumble', 1]; if (t === 'FUMBLE RECOVERED!') return ['fumble', 2]; if (t === 'INCOMPLETE') return ['incBanner', 0]; if (t === 'TURNOVER ON DOWNS') return ['downsBanner', 0];
    return null;
  }
  _popups(g, now) {
    const W = this.W, cy = this.offY + FIELD_TOP + FW * KY * 0.42, art = this.art; if (!art.ok) return;
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const q = this.popups[i], age = (now - q.t0) / 1000, life = q.big ? 2.6 : 1.5;
      if (age > life) { this.popups.splice(i, 1); continue; }
      const k = age < 0.18 ? age / 0.18 : 1, a = age > life - 0.4 ? (life - age) / 0.4 : 1;
      const slide = k < 1 ? (1 - k) * 14 : 0, y0 = cy + q.slot * 56 - (q.big ? 0 : 38) - slide;
      g.save(); g.globalAlpha = clamp(a, 0, 1); g.imageSmoothingEnabled = false;
      const bn = this._banner(q.text); let y = y0;
      const col = q.col === 0 || q.col === 1 ? rgbs(this.teamCol[q.col].map(v => Math.min(255, v + 70))) : rgbs([255, 214, 80]);
      if (bn) { const [w, h] = art.size(bn[0], bn[1]); const sc = bn[0] === 'downsBanner' ? 0.5 : 1; art.frame(g, bn[0], bn[1], Math.round(W / 2 - w * sc / 2), Math.round(y0 - h * sc / 2), sc); y = y0 + h * sc / 2 + 4; }
      else { const sc = art.textW(q.text, 2) <= W - 24 ? 2 : 1; art.text(g, q.text, W / 2, y0 - 8 * sc, { sc, col, align: 'c', shade: '#000' }); y = y0 + 8 * sc + 4; }
      if (q.sub) art.text(g, q.sub, W / 2, y, { sc: 1, col: '#ffffff', align: 'c', shade: '#000' });
      g.restore();
    }
  }
}
