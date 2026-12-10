// engine/render.js — side-view platform-fighter renderer: camera, fighters, effects, HUD, overlays.   Owner: RENDER agent.
// Exports: drawBattle(battle, ctx, w, h), class View, PLAYER_COLORS, renderState(battle) (debug access).
// Reads only the PUBLIC battle/fighter fields of CONTRACT-2D.md 6.2/6.4 and never throws for missing data (each layer is guarded).
// World: x right, y UP (u). Screen: view.sx(x), view.sy(y) (y flipped). pxPerU = zoom / 0.16.
//
// ============================================================ LOGICAL ANIM -> REAL KID SPRITE ANIM (E / W only) =====================
// The kid sprites are the ISO's 3/4 field-view kids; every kid has these anims (frame counts E: idle 1, walk 4, run 6, run_reach 6,
// jump 6, fall 1, shield 5, attack1 5, attack2 5-6, throw 7, kick 11, kick_swing 9, hurt 2, knockdown 6-7, getup 5, getup_dive 5,
// celebrate 20, taunt 20). Chosen by LOOKING at recoloured E sheets of kid01 (engine/render-demo.html?sheet=kid01):
//   idle 1f stand.  walk 4f.  run 6f (arms out, leaning).  run_reach 6f = run with arms reaching forward (used for dash).
//   jump 6f: f0 crouch-ish, f1-2 rising, f3 BIG stretch with arms straight UP, f4-5 apex/tuck.   fall 1f = jump f4 pose.
//   shield 5f hunched.  attack1 5f quick stiff-arm jab (f1-3 arm out).  attack2 5f/6f DIVE/tackle (f1-3 horizontal in the air).
//   throw 7f football throw (HAS THE BALL in the sprite: only used for the projectile special).  kick 11f football punt (ball in sprite: unused).
//   kick_swing 9f leg kick, no ball (f4-7 leg out).  hurt 2f recoil.  knockdown 6-7f stand->fall->lie flat.  getup 5f lie->stand.
//   getup_dive 5f dive-roll up (unused).  celebrate / taunt 20f loops.
//
//   logical anim            sprite anim (+ transform so the STATE reads clearly)
//   idle                    idle, 1.2% breathing bob
//   walk                    walk, frame rate ∝ |vx|/walkMax
//   run / dash              run (6f, rate ∝ speed, +0.06 rad forward lean) / dash = run_reach, lean 0.09, dust + afterimages
//   skid                    run f2 held, leaned BACK 0.2 rad, dust spray forward
//   turn                    idle, x-pinch squash while the facing flips
//   crouch                  idle squashed (sy 0.66, sx 1.12), eased in
//   jumpsquat               jump f0, squash sy 0.8
//   jump                    jump f3 (arms up) fast rise -> f2 -> f4 near apex; stretch while fast; tilt with vx
//   jump2 (double jump)     jump f3/f4 + 360 degree forward somersault (ease-out) + poof ring
//   fall / fastfall         fall pose, slight tilt; fastfall = vertical stretch (sy 1.1) + speed lines
//   helpless (special fall) fall pose, wobble, pulsing port-colour tint (reads "can't act")
//   land                    idle squashed, recovering (sy 0.78 -> 1)
//   shield / shieldstun     shield f4 + the translucent SHIELD BUBBLE (shrinks with hp, red when low); shieldstun jitters
//   roll                    jump f1 curled, 360 degree barrel roll in the roll direction, alpha 0.55, afterimages
//   spotdodge               shield f2, x-squeezed 0.78, alpha 0.5, blue tint + flicker
//   airdodge                jump f4, spin, alpha 0.5, blue tint, afterimages + poof
//   hit                     hurt f0 -> f1, recoil lean back, white flash on hitlag
//   tumble                  hurt f1 spinning end over end ∝ speed (+ streaks / afterimages when fast)
//   knockdown               knockdown progressing to the "lying" frame, held
//   getup / ledgeclimb      getup anim by progress (lie -> stand)
//   tech                    getup f3 crouch + white flash + ring
//   ledge (hang)            jump f3 (arms straight up = hands on the ledge), pulse + highlighted ledge corner
//   dizzy                   hurt f0, wobble + orbiting stars        grabbed  hurt f0 shaking          hold  attack1 f2 (arm out)
//   pummel                  attack1 looped                           throw   by direction: attack1 / kick_swing / jump(up) / attack2(down)
//   taunt / celebrate       taunt / celebrate loops                   rebirth  idle on the respawn platform + halo
//   move:<slot>             sprite anim picked PER SLOT (table MOVE_VIS) and time-fitted so the sprite's strike frames land exactly on
//                           [startup..hitEnd]: jab/jab2/forwardTilt/grab/pummel/ledgeAttack = attack1; dashAttack/sideSpecial/getupAttack/downThrow
//                           = attack2 (dive); forwardSmash/forwardAir/downTilt/downSmash/nairs = kick_swing (nair & downSmash spin 360);
//                           backAir/backThrow face BACKWARD; upTilt/upSmash/upAir/upSpecial/upThrow = jump (arms-up f3); downAir = attack2
//                           nose-down; neutralSpecial = throw; downSpecial = shield pose + burst ring; dashGrab = run_reach; taunts = taunt.
// =====================================================================================================================================

import { frameFor, frameForProgress, frameBox, getSilhouette, loadImage, animInfo } from './sprites.js';
import { FX } from './fx.js';

export const PLAYER_COLORS = ['#ff5a5a', '#5aa0ff', '#ffd84a', '#5adf7a'];
const PNAME = ['P1', 'P2', 'P3', 'P4'];
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;
const easeOut = (k) => 1 - (1 - k) * (1 - k);
const rnd = Math.random;

// ---------------------------------------------------------------- optional sibling modules (loaded lazily, never required)
let stagedraw = null, physics = null;
try { import('./stagedraw.js').then((m) => { stagedraw = m; }).catch(() => { /* not there yet: built-in fallback stage */ }); } catch (e) { /* ignore */ }
try { import('./physics.js').then((m) => { physics = m; }).catch(() => { /* optional */ }); } catch (e) { /* ignore */ }

// ---------------------------------------------------------------- colour helpers
const rgbCache = new Map();
function hexRGB(hex) {
  let c = rgbCache.get(hex);
  if (c) return c;
  let h = String(hex || '#fff').replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16) || 0xffffff;
  c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  rgbCache.set(hex, c);
  return c;
}
function rgba(hex, a) { const c = hexRGB(hex); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }
function mix(hexA, hexB, k) { const a = hexRGB(hexA), b = hexRGB(hexB); return `rgb(${Math.round(lerp(a[0], b[0], k))},${Math.round(lerp(a[1], b[1], k))},${Math.round(lerp(a[2], b[2], k))})`; }
function lighten(hex, k) { return mix(hex, '#ffffff', k); }
function colorOf(f) { return f.color || PLAYER_COLORS[(f.slot || 0) % 4]; }

// ---------------------------------------------------------------- stage helpers (local copies: no hard dependency)
function platRectLocal(p, t) {
  const m = p.move;
  if (!m) return { x0: p.x0, x1: p.x1, y: p.y, vx: 0, vy: 0 };
  const a = TAU * (t / m.period + (m.phase || 0)), off = m.amp * Math.sin(a);
  return m.ax === 'x' ? { x0: p.x0 + off, x1: p.x1 + off, y: p.y } : { x0: p.x0, x1: p.x1, y: p.y + off };
}
function surfaceBelow(stage, t, x, y) {
  let best = null;
  if (!stage) return null;
  const solids = stage.solids || [], plats = stage.plats || [];
  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    if (x >= s.x0 && x <= s.x1 && s.top <= y + 0.6 && (!best || s.top > best.y)) best = { y: s.top, x0: s.x0, x1: s.x1 };
  }
  for (let i = 0; i < plats.length; i++) {
    const r = platRectLocal(plats[i], t);
    if (x >= r.x0 && x <= r.x1 && r.y <= y + 0.6 && (!best || r.y > best.y)) best = { y: r.y, x0: r.x0, x1: r.x1 };
  }
  return best;
}

// ================================================================ VIEW (camera)
export class View {
  constructor(battle) {
    this.cx = 0; this.cy = 20; this.zoom = 0.8; this.pxPerU = 0.8 / 0.16;
    this.w = 1280; this.h = 720;
    this.shx = 0; this.shy = 0;      // current shake offset (px)
    this.kickZ = 0;                  // transient zoom kick (fraction)
    this.snap = true;
    this._tz = 0.8; this._tx = 0; this._ty = 20;
    this.sx = (x) => this.w * 0.5 + (x - this.cx) * this.pxPerU + this.shx;
    this.sy = (y) => this.h * 0.5 - (y - this.cy) * this.pxPerU + this.shy;
    this._cam = { cx: 0, cy: 0, pxPerU: 1, w: 1, h: 1, sx: this.sx, sy: this.sy, zoom: 1 };
    if (battle) this.reset(battle);
  }
  reset(battle) { this.snap = true; if (battle && battle.stage) this.update(battle, this.w, this.h, 1); }
  // camera object handed to stagedraw (shake folded into cx/cy so cam.sx/sy match view.sx/sy)
  camera() {
    const c = this._cam, k = this.pxPerU;
    c.cx = this.cx - this.shx / k; c.cy = this.cy + this.shy / k; c.pxPerU = k; c.w = this.w; c.h = this.h; c.zoom = this.zoom;
    return c;
  }
  // visible world rectangle (u)
  bounds() { const k = this.pxPerU, hw = this.w / k / 2, hh = this.h / k / 2; return { x0: this.cx - hw, x1: this.cx + hw, y0: this.cy - hh, y1: this.cy + hh }; }
  update(battle, w, h, dt = 1) {
    this.w = w; this.h = h;
    const st = (battle && battle.stage) || {};
    const cam = st.cam || {};
    const zMin = cam.zoomMin != null ? cam.zoomMin : 0.45, zMax = cam.zoomMax != null ? cam.zoomMax : 1.3;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = 0;
    const fs = (battle && battle.fighters) || [];
    for (let i = 0; i < fs.length; i++) {
      const f = fs[i];
      if (!f || f.dead || f.out || !isFinite(f.x) || !isFinite(f.y)) continue;
      const hw = f.halfW || 3.3, hh = f.height || 9.2;
      x0 = Math.min(x0, f.x - hw); x1 = Math.max(x1, f.x + hw); y0 = Math.min(y0, f.y); y1 = Math.max(y1, f.y + hh); n++;
    }
    const ps = (battle && battle.projectiles) || [];
    const bl = st.blast;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (!p || !isFinite(p.x) || !isFinite(p.y)) continue;
      if (bl && (p.x < bl.l || p.x > bl.r || p.y < bl.b || p.y > bl.t)) continue;
      if (n) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    }
    if (n) {
      const needW = Math.max(40, x1 - x0) + 2 * 28, needH = Math.max(20, y1 - y0) + 2 * 22;
      const hudPx = h * 0.15;                                   // bottom strip is HUD: fit the world into what is left
      const fit = Math.min(w / needW, (h - hudPx) / needH);
      this._tz = clamp(fit * 0.16, zMin, zMax);
      const ppuT = this._tz / 0.16;
      this._tx = (x0 + x1) / 2;
      this._ty = (y0 + y1) / 2 - hudPx / 2 / ppuT;
    } else if (this.snap) {
      this._tz = clamp(0.8, zMin, zMax); this._tx = 0; this._ty = 20;
    }
    if (cam.minX != null) this._tx = clamp(this._tx, cam.minX, cam.maxX);
    if (cam.minY != null) this._ty = clamp(this._ty, cam.minY, cam.maxY);
    // smoothing: centre 0.08/tick, zoom in 0.05 / out 0.12 (frame-rate independent)
    const kc = this.snap ? 1 : 1 - Math.pow(1 - 0.08, dt);
    const kz = this.snap ? 1 : 1 - Math.pow(1 - (this._tz < this.zoom ? 0.12 : 0.05), dt);
    this.cx += (this._tx - this.cx) * kc; this.cy += (this._ty - this.cy) * kc; this.zoom += (this._tz - this.zoom) * kz;
    if (Math.abs(this._tx - this.cx) < 0.002) this.cx = this._tx;
    if (Math.abs(this._ty - this.cy) < 0.002) this.cy = this._ty;
    if (Math.abs(this._tz - this.zoom) < 0.00005) this.zoom = this._tz;
    this.snap = false;
    this.pxPerU = (this.zoom * (1 + this.kickZ)) / 0.16;
  }
}

// ================================================================ per-battle render state
const RS = new WeakMap();
function getR(battle) {
  let R = RS.get(battle);
  if (!R) {
    R = { view: new View(null), fx: new FX(), lastSeq: -1, lastT: null, lastWall: 0, acc: 0, pf: [], portraits: new Map(), goT: 0, endT: -1, endReason: null, kos: 0,
      errors: {}, frame: 0, stageKey: null, lastDraw: 0, seeded: false, dustGate: {} };
    RS.set(battle, R);
  }
  return R;
}
export function renderState(battle) { return RS.get(battle) || null; }
function getPF(R, f) {
  const i = f.idx != null ? f.idx : f.slot || 0;
  let pf = R.pf[i];
  if (!pf) {
    pf = R.pf[i] = { ghosts: [], spin: 0, flash: 0, bounce: 0, pctSeen: 0, hudShake: 0, stockSeen: null, stockPop: 0, trail: [], dustT: 0, ghostT: 0, charge: 0, landT: 0, jumpT: 0, rollDir: 1, lastState: '', stateAge: 0,
      shieldFlash: 0, popT: 0, koAlpha: 1, idx: i, lastX: f.x, lastY: f.y, lastBoxes: null, burstT: 0 };
  }
  return pf;
}
function guard(R, name, fn) {
  try { fn(); } catch (e) {
    if (!R.errors[name]) { R.errors[name] = String((e && e.stack) || e); console.warn('[render] ' + name + ' failed: ' + (e && e.message)); }
  }
}

// ================================================================ kid metrics + frame helpers
const metricsCache = new WeakMap();
function kidMetrics(kid) {
  let m = metricsCache.get(kid);
  if (m) return m;
  let px = 48, lift = 0;
  try {
    const fi = frameFor(kid, 'idle', 'E', 0).frameIdx, b = frameBox(kid, fi);
    px = b.h || 48; lift = Math.max(0, b.oy + b.h);   // part of the idle frame below the feet anchor
  } catch (e) { /* keep defaults */ }
  const height = clamp(9.2 * Math.pow(px / 48, 0.6), 7.6, 11.5);
  m = { px, lift, height, scaleU: height / px };
  metricsCache.set(kid, m);
  return m;
}
function frameAt(kid, anim, dir, idx) {
  const n = animInfo(kid, anim, dir).count || 1;
  const i = clamp(Math.floor(idx), 0, n - 1);
  return frameForProgress(kid, anim, dir, (i + 0.5) / n);
}
function countOf(kid, anim, dir) { return animInfo(kid, anim, dir).count || 1; }

// strike windows (fractions of the anim): the sprite frames that should be on screen while the hitbox is live
const STRIKE = { attack1: [0.2, 0.8], attack2: [0.2, 0.8], kick_swing: [0.45, 0.9], throw: [0.57, 0.86], kick: [0.3, 0.7], jump: [0.5, 0.84], run_reach: [0.0, 1.0], taunt: [0, 1], shield: [0.4, 1.0] };
function fitFrame(n, win, T, startup, hitEnd, total) {
  const s0 = Math.max(0, Math.round(win[0] * n)), s1 = Math.max(s0, Math.round(win[1] * n) - 1);
  if (T < startup) return s0 > 0 ? Math.min(s0 - 0.001, (T / Math.max(1, startup)) * s0) : 0;
  if (T <= hitEnd) { const span = hitEnd - startup + 1; return s0 + Math.min(s1 - s0 + 0.999, ((T - startup) / span) * (s1 - s0 + 1)); }
  const rest = n - 1 - s1;
  if (rest <= 0) return s1;
  return Math.min(n - 0.001, s1 + 1 + ((T - hitEnd - 1) / Math.max(1, total - hitEnd)) * rest);
}
// per-slot visual recipe
const MOVE_VIS = {
  jab: { a: 'attack1' }, jab2: { a: 'attack1' }, forwardTilt: { a: 'attack1', lean: 0.05 },
  upTilt: { a: 'jump', up: 1 }, downTilt: { a: 'kick_swing', sy: 0.8, sx: 1.06 },
  dashAttack: { a: 'attack2', lean: 0.05 }, forwardSmash: { a: 'kick_swing', lean: 0.06 }, upSmash: { a: 'jump', up: 1 }, downSmash: { a: 'kick_swing', spin: 1, sy: 0.88 },
  neutralAir: { a: 'kick_swing', spin: 1 }, forwardAir: { a: 'kick_swing' }, backAir: { a: 'kick_swing', back: 1 }, upAir: { a: 'jump', up: 1, rot: -0.3 }, downAir: { a: 'attack2', rot: 1.05 },
  neutralSpecial: { a: 'throw' }, sideSpecial: { a: 'attack2', lean: 0.04 }, upSpecial: { a: 'jump', up: 1, stretch: 1.12 }, downSpecial: { a: 'shield', burst: 1 },
  grab: { a: 'attack1' }, dashGrab: { a: 'run_reach' }, pummel: { a: 'attack1' },
  forwardThrow: { a: 'attack1' }, backThrow: { a: 'kick_swing', back: 1 }, upThrow: { a: 'jump', up: 1 }, downThrow: { a: 'attack2', sy: 0.9 },
  getupAttack: { a: 'attack2' }, ledgeAttack: { a: 'attack1' }, taunt1: { a: 'taunt' }, taunt2: { a: 'taunt' }, taunt3: { a: 'taunt' },
};
const HINT_VIS = { attack1: { a: 'attack1' }, attack2: { a: 'attack2' }, throw: { a: 'throw' }, kick: { a: 'kick_swing' }, kick_swing: { a: 'kick_swing' }, taunt: { a: 'taunt' } };

// sprites.drawFrame always forces nearest-neighbour; the contract wants smoothing ON below zoom 1 (nearest-neighbour downscale looks harsh),
// so this is a drawFrame twin with a smoothing switch. opts: {flip, scale, alpha, rot (about the body centre), sx, sy (squash), smooth}
function drawSprite(ctx, kid, canvas, frameIdx, x, y, o) {
  const fr = kid.frames && kid.frames[frameIdx];
  if (!fr || !canvas) return;
  const scale = o.scale || 1, sx = (o.sx || 1) * scale, sy = (o.sy || 1) * scale;
  ctx.save();
  if (o.alpha != null && o.alpha !== 1) ctx.globalAlpha *= o.alpha;
  ctx.imageSmoothingEnabled = !!o.smooth;
  ctx.translate(x, y);
  if (o.rot) { const cy = (fr.oy + fr.h / 2) * sy; ctx.translate(0, cy); ctx.rotate(o.rot); ctx.translate(0, -cy); }
  if (o.flip) { ctx.scale(-1, 1); ctx.drawImage(canvas, fr.x, fr.y, fr.w, fr.h, -(fr.ox + fr.w) * sx, fr.oy * sy, fr.w * sx, fr.h * sy); }
  else ctx.drawImage(canvas, fr.x, fr.y, fr.w, fr.h, fr.ox * sx, fr.oy * sy, fr.w * sx, fr.h * sy);
  ctx.restore();
}

// ================================================================ POSE
// Returns a plain object describing how to draw fighter f this frame (sprite anim/frame, transform, tint). Also used for afterimages.
function poseOf(f, pf, kid, tNow) {
  const A = f.anim || {};
  const name = A.name || f.state || 'idle';
  const t = A.t != null ? A.t : f.stateT || 0;
  const p = A.p != null ? A.p : 0;
  const face = f.face < 0 ? -1 : 1;
  const vx = f.vx || 0, vy = f.vy || 0;
  const P = { anim: 'idle', mode: 'idx', v: 0, face, flip: null, rot: 0, sx: 1, sy: 1, alpha: 1, ox: 0, oy: 0, tint: null, tintA: 0, ghost: 0, white: 0, burst: 0, glowStars: 0, name };
  const set = (anim, mode, v) => { P.anim = anim; P.mode = mode; P.v = v; };
  const attrs = f.attrs || {};
  const tilt = clamp(vx * 0.06, -0.14, 0.14);

  if (name.startsWith('move:')) {
    const slot = name.slice(5);
    const mv = f.move || {};
    const vis = MOVE_VIS[slot] || HINT_VIS[mv.anim] || { a: 'attack1' };
    const T = f.moveT != null ? f.moveT : t;
    const startup = mv.startup != null ? mv.startup : 4, hitEnd = mv.hitEnd != null ? mv.hitEnd : startup + 3, total = mv.total != null ? mv.total : hitEnd + 12;
    const dir = (vis.back ? -face : face) < 0 ? 'W' : 'E';
    P.faceOverride = vis.back ? -face : face;
    const n = countOf(kid, vis.a, dir);
    let idx;
    if (vis.a === 'taunt') { set('taunt', 'prog', clamp(T / Math.max(1, total), 0, 0.999)); }
    else {
      const win = STRIKE[vis.a] || [0.2, 0.8];
      idx = fitFrame(n, win, T, startup, hitEnd, total);
      if (f.chargeHeld && f.charge > 0) idx = Math.max(0, Math.round(win[0] * n) - 1);   // hold the wind-up pose while charging a smash
      set(vis.a, 'idx', idx);
    }
    const active = T >= startup && T <= hitEnd;
    P.rot = (vis.lean ? vis.lean * face : 0) + (vis.rot ? vis.rot * face * (vis.back ? -1 : 1) : 0);
    if (vis.spin && active) P.rot += face * TAU * clamp((T - startup) / Math.max(1, hitEnd - startup + 1), 0, 1);
    if (vis.sy) P.sy = vis.sy;
    if (vis.sx) P.sx = vis.sx;
    if (vis.stretch) { P.sy = vis.stretch; P.sx = 1 / vis.stretch + 0.04; }
    if (vis.burst) { P.burst = active ? 1 : 0; P.sx = 1 + 0.06 * Math.sin(T * 0.9); }
    if (vis.a === 'attack2' && (slot === 'dashAttack' || slot === 'sideSpecial') && active) P.ghost = 1;   // rush afterimages
    if (slot === 'upSpecial' && active) P.ghost = 1;
    if (!f.grounded && !vis.rot && !vis.spin) P.rot += tilt * 0.6;
    P.charging = !!(f.chargeHeld && f.charge > 0);
    return P;
  }

  switch (name) {
    case 'idle': set('idle', 'tick', t); P.sy = 1 + 0.012 * Math.sin(tNow * 0.07 + (f.idx || 0) * 1.7); P.sx = 1 - 0.006 * Math.sin(tNow * 0.07 + (f.idx || 0) * 1.7); break;
    case 'walk': set('walk', 'tick', t * clamp(Math.abs(vx) / (attrs.walkMax || 0.8), 0.45, 1.7)); break;
    case 'run': set('run', 'tick', t * clamp(Math.abs(vx) / (attrs.runMax || 1.6), 0.6, 1.5)); P.rot = 0.06 * face; break;
    case 'dash': set('run_reach', 'tick', t * 1.3); P.rot = 0.09 * face; P.ghost = 1; break;
    case 'skid': set('run', 'idx', 2); P.rot = -0.2 * face; P.sx = 0.96; break;
    case 'turn': set('idle', 'tick', 0); P.sx = 1 - 0.38 * Math.sin(clamp(p || t / 4, 0, 1) * Math.PI); break;
    case 'crouch': set('getup', 'idx', 3); { const k = easeOut(clamp(A.p != null && A.p > 0 ? p : t / 6, 0, 1)); P.sy = 1 - 0.1 * k; P.sx = 1 + 0.04 * k; } break;
    case 'jumpsquat': set('jump', 'idx', 0); { const k = clamp(p || t / Math.max(1, attrs.jumpsquat || 4), 0, 1); P.sy = 1 - 0.2 * k; P.sx = 1 + 0.1 * k; } break;
    case 'jump': set('jump', 'idx', vy > 1.1 ? 3 : vy > 0.35 ? 2 : 4); if (vy > 1.2) { P.sy = 1.05; P.sx = 0.97; } P.rot = tilt; break;
    case 'jump2': { set('jump', 'idx', t < 14 ? 3 : 4); P.rot = face * TAU * easeOut(clamp(t / 22, 0, 1)); P.sy = 1.03; } break;
    case 'fall': set('fall', 'tick', 0); P.rot = tilt; break;
    case 'fastfall': set('fall', 'tick', 0); P.sy = 1.12; P.sx = 0.92; P.rot = tilt * 0.5; break;
    case 'helpless': set('fall', 'tick', 0); P.rot = Math.sin(tNow * 0.4) * 0.1 + tilt; P.tint = f.color || '#fff'; P.tintA = 0.2 + 0.15 * Math.sin(tNow * 0.5); break;
    case 'land': set('idle', 'tick', 0); { const k = clamp(A.p != null && A.p > 0 ? p : t / 6, 0, 1); P.sy = 0.78 + 0.22 * easeOut(k); P.sx = 1.14 - 0.14 * easeOut(k); } break;
    case 'shield': set('shield', 'idx', Math.min(4, t / 2)); break;
    case 'shieldstun': set('shield', 'idx', 4); P.ox = Math.sin(tNow * 2.4) * 0.3; break;
    case 'roll': {
      set('jump', 'idx', 1);
      const k = clamp(A.p != null && A.p > 0 ? p : t / 30, 0, 1);
      const dirR = vx !== 0 ? Math.sign(vx) : pf.rollDir;
      pf.rollDir = dirR;
      P.rot = dirR * TAU * k; P.alpha = 0.55; P.ghost = 1; P.sx = 0.9; P.sy = 0.88;
    } break;
    case 'spotdodge': set('shield', 'idx', 2); P.sx = 0.78; P.alpha = 0.5; P.tint = '#6cf'; P.tintA = 0.35; P.ghost = 1; P.alpha *= (tNow % 4 < 2 ? 1 : 0.7); break;
    case 'airdodge': set('jump', 'idx', 4); P.rot = face * 0.5 * Math.sin(t * 0.3) + tilt; P.alpha = 0.5; P.tint = '#6cf'; P.tintA = 0.3; P.ghost = 1; break;
    case 'hit': set('hurt', 'idx', t < 5 ? 0 : 1); P.rot = -face * 0.12 * (1 - clamp(t / 10, 0, 1)); break;
    case 'tumble': set('hurt', 'idx', 1); P.rot = pf.spin; P.sy = 1.04; break;
    case 'knockdown': set('knockdown', 'prog', 0.4 + 0.6 * clamp(t / 8, 0, 1)); break;
    case 'getup': set('getup', 'prog', clamp(A.p != null && A.p > 0 ? p : t / 25, 0, 0.999)); break;
    case 'ledgeclimb': set('getup', 'prog', clamp(A.p != null && A.p > 0 ? p : t / 30, 0, 0.999)); break;
    case 'tech': { set('getup', 'idx', 3); const k = clamp(A.p != null && A.p > 0 ? p : t / 20, 0, 1); P.sy = 0.9; P.white = 0.7 * (1 - k); } break;
    case 'ledge': set('jump', 'idx', 3); P.sy = 1.0 + 0.012 * Math.sin(tNow * 0.12); P.rot = 0.04 * face; if (t < 7) { const k = 1 - t / 7; P.sy += 0.08 * k; P.sx -= 0.05 * k; } break;
    case 'dizzy': set('hurt', 'idx', 0); P.rot = Math.sin(tNow * 0.3) * 0.12; P.glowStars = 1; break;
    case 'grabbed': set('hurt', 'idx', 0); P.ox = Math.sin(tNow * 1.7) * 0.25; P.rot = -face * 0.08; break;
    case 'hold': set('attack1', 'idx', 2); break;
    case 'pummel': set('attack1', 'tick', t * 1.6); break;
    case 'throw': {
      const slot = (f.move && f.move.slot) || '';
      const vis = MOVE_VIS[slot] || { a: 'attack1' };
      const dir = (vis.back ? -face : face) < 0 ? 'W' : 'E';
      P.faceOverride = vis.back ? -face : face;
      const n = countOf(kid, vis.a, dir), win = STRIKE[vis.a] || [0.2, 0.8];
      set(vis.a, 'idx', clamp(A.p != null ? A.p : t / 20, 0, 0.999) * n);
      if (A.p == null) P.v = clamp(Math.floor(win[0] * n + t / 6), 0, n - 1);
      if (vis.sy) P.sy = vis.sy;
    } break;
    case 'taunt': set('taunt', 'tick', t); break;
    case 'celebrate': set('celebrate', 'tick', t); break;
    case 'rebirth': set('idle', 'tick', t); P.oy = 0.3 * Math.sin(tNow * 0.08); P.sy = 1 + 0.01 * Math.sin(tNow * 0.1); break;
    default: set('idle', 'tick', t);
  }
  return P;
}
function resolveFrame(kid, P, face) {
  const dirFace = P.faceOverride != null ? P.faceOverride : face;
  const dir = dirFace < 0 ? 'W' : 'E';
  if (P.mode === 'tick') return frameFor(kid, P.anim, dir, P.v);
  if (P.mode === 'prog') return frameForProgress(kid, P.anim, dir, clamp(P.v, 0, 0.999));
  return frameAt(kid, P.anim, dir, P.v);
}

// ================================================================ EVENTS -> FX
function fighterOf(battle, v) {
  const fs = battle.fighters || [];
  if (v == null) return null;
  if (typeof v === 'object') return v;
  return fs[v] || null;
}
function fighterBySlot(battle, slot) {
  const fs = battle.fighters || [];
  if (slot == null) return null;
  for (let i = 0; i < fs.length; i++) if (fs[i].slot === slot) return fs[i];
  return fs[slot] || null;
}
// hit/block events name players by SLOT (att, vic) and also carry attIdx/vicIdx; accept either (or a fighter object)
function fighterPick(battle, ev, key) {
  const v = ev[key], i = ev[key + 'Idx'];
  if (v && typeof v === 'object') return v;
  if (i != null && battle.fighters[i]) return battle.fighters[i];
  return fighterBySlot(battle, v);
}
function dustColor(stage) { return (stage && stage.theme && stage.theme.dust) || (stage && stage.theme && stage.theme.kind === 'snowfort' ? '#f4f8ff' : '#dcd5bf'); }
function gate(R, key, t, gap) { const last = R.dustGate[key]; if (last != null && t - last < gap) return false; R.dustGate[key] = t; return true; }

function handleEvents(R, battle) {
  const evs = battle.events;
  // seed on the FIRST frame we see, even when the list is still empty (so a 'go' emitted later is not mistaken for history)
  if (!R.seeded) { R.seeded = true; if (evs && evs.length && battle.t > 90) R.lastSeq = evs[evs.length - 1].seq; }   // joined late: do not replay history
  if (!evs || !evs.length) return;
  const fx = R.fx, stage = battle.stage, tNow = R.frame;
  for (let i = 0; i < evs.length; i++) {
    const e = evs[i];
    if (e.seq == null || e.seq <= R.lastSeq) continue;
    R.lastSeq = e.seq;
    switch (e.type) {
      case 'go': R.goT = 36; fx.flash(0.18, '#fff'); break;
      case 'hit': {
        const att = fighterPick(battle, e, 'att'), vic = fighterPick(battle, e, 'vic');
        const kb = e.kb != null ? e.kb : (e.dmg || 5) * 8;
        const power = clamp(0.5 + kb / 120 + (e.heavy ? 0.4 : 0), 0.55, 3.2);
        const col = e.projectile ? '#ffb04a' : att ? colorOf(att) : '#fff';
        fx.spark(e.x, e.y, power, col, e.dirX || 0, e.dirY || 0);
        if (kb > 35) fx.shake(clamp((kb - 40) * 0.05, 0, 13));
        if (kb > 120) fx.punch(0.025);
        if (kb > 160) fx.flash(0.1, '#fff');
        if (vic) { const pf = getPF(R, vic); pf.flash = Math.max(pf.flash, (vic.hitlag || 8) + 2); pf.hudShake = clamp(kb / 80, 0.3, 1.6); }
        if (att) getPF(R, att).burstT = 0;
        break;
      }
      case 'block': {
        const vic = fighterPick(battle, e, 'vic') || fighterBySlot(battle, e.slot);
        fx.ring(e.x, e.y, e.power ? '#fff' : '#bff', 1, e.power ? 9 : 6, 10, e.power ? 1.2 : 0.6);
        fx.spark(e.x, e.y, e.power ? 1.1 : 0.55, '#9ef');
        if (e.power) { fx.flash(0.14, '#cff'); if (vic) getPF(R, vic).shieldFlash = 8; }
        break;
      }
      case 'shieldbreak': {
        const f = fighterBySlot(battle, e.slot != null ? e.slot : e.vic);
        if (f) { fx.debris(f.x, f.y + (f.height || 9.2) * 0.55, colorOf(f), 18); fx.shake(6); fx.flash(0.12, '#fff'); }
        break;
      }
      case 'jump': {
        const x = e.x != null ? e.x : 0, y = e.y != null ? e.y : 0;
        if (e.ledge) { fx.ring(x, y + 5, '#fff', 1, 5, 9, 0.4, 0.8); }
        else if (e.air) { const f = fighterBySlot(battle, e.slot); fx.ring(x, y + 0.5, '#fff', 1, 6.5, 13, 0.5, 0.9); fx.poof(x, y + 0.5, '#fff', 6, 3); if (f) getPF(R, f).jumpT = 8; }
        else { fx.dust(x, y, 4, 0, { color: dustColor(stage) }); }
        break;
      }
      case 'land': fx.dust(e.x, e.y, e.hard ? 8 : 4, 0, { color: dustColor(stage), size: e.hard ? 1.4 : 1, spread: e.hard ? 1.6 : 1 }); if (e.hard) fx.shake(1.5); { const f = fighterBySlot(battle, e.slot); if (f) getPF(R, f).landT = 6; } break;
      case 'dash': if (gate(R, 'dash' + e.slot, tNow, 4)) fx.dust(e.x, e.y, 5, -(e.dir || 1), { color: dustColor(stage), spread: 1.3 }); break;
      case 'skid': if (gate(R, 'skid' + e.slot, tNow, 3)) fx.dust(e.x, e.y, 3, (e.dir || 1), { color: dustColor(stage) }); break;
      case 'run': if (gate(R, 'run' + e.slot, tNow, 5)) fx.dust(e.x, e.y, 2, -(e.dir || 1), { color: dustColor(stage), size: 0.8 }); break;
      case 'airdodge': { const f = fighterBySlot(battle, e.slot); const x = e.x != null ? e.x : f ? f.x : 0, y = e.y != null ? e.y : f ? f.y : 0; fx.ring(x, y + 4.5, '#9df', 2, 9, 12, 0.7); fx.poof(x, y + 4.5, '#cef', 6, 4); } break;
      case 'dodge': { const f = fighterBySlot(battle, e.slot); if (f) fx.ring(f.x, f.y + 4.6, '#9df', 2, 8, 10, 0.5); } break;
      case 'wavedash': fx.dust(e.x, e.y, 6, e.dir || 0, { color: dustColor(stage), spread: 1.5 }); break;
      case 'lcancel': { const f = fighterBySlot(battle, e.slot); if (f) { fx.ring(f.x, f.y + 0.6, '#fff', 1, 5, 9, 0.5); fx.text(f.x, f.y + (f.height || 9.2) + 4, 'L-CANCEL', '#ffffff', 2.2, 36); } } break;
      case 'ledge': fx.ring(e.x, e.y, '#ffe14d', 1, 6, 12, 0.7); fx.spark(e.x, e.y, 0.5, '#ffe14d'); break;
      case 'tech': fx.ring(e.x, e.y + 1, '#fff', 1, 7, 12, 0.8); fx.dust(e.x, e.y, 4, 0, { color: '#fff', alpha: 0.7 }); fx.text(e.x, e.y + 10, 'TECH', '#cfe8ff', 2.4, 34); break;
      case 'bounce': fx.ring(e.x, e.y, '#fff', 1, 6, 10, 0.6); fx.dust(e.x, e.y, 4, 0, { color: dustColor(stage) }); fx.shake(3); break;
      case 'grab': { const f = fighterBySlot(battle, e.slot != null ? e.slot : e.att); if (f) fx.ring(f.x + f.face * 6, f.y + 5, '#fff', 1, 4.5, 8, 0.5); } break;
      case 'pummel': { const f = fighterPick(battle, e, 'vic') || fighterBySlot(battle, e.slot); if (f) fx.spark(f.x, f.y + 5, 0.55, '#fff'); } break;
      case 'throw': { const f = fighterPick(battle, e, 'vic') || fighterBySlot(battle, e.slot); if (f) { fx.spark(f.x, f.y + 5, 1.2, '#fff', e.dirX || 0, e.dirY || 0); fx.shake(3); } } break;
      case 'proj': if (e.x != null) fx.spark(e.x, e.y, 0.4, '#ffb04a'); break;
      case 'ko': {
        const f = fighterBySlot(battle, e.slot);
        const bl = stage && stage.blast;
        let ex = e.bx != null ? e.bx : e.x, ey = e.by != null ? e.by : e.y;   // battle.js sends the clamped blast-edge point as bx,by
        if (bl) { ex = clamp(ex, bl.l, bl.r); ey = clamp(ey, bl.b, bl.t); }
        let ang = Math.atan2(e.vy || 0, e.vx || 0);
        if (!(e.vx || e.vy)) ang = e.side === 'left' ? Math.PI : e.side === 'top' ? Math.PI / 2 : e.side === 'bottom' ? -Math.PI / 2 : 0;
        // the exit angle is the direction of travel; make sure it points OUT of the box for the side that was crossed
        if (e.side === 'left' && Math.cos(ang) > 0) ang = Math.PI - ang;
        if (e.side === 'right' && Math.cos(ang) < 0) ang = Math.PI - ang;
        if (e.side === 'top' && Math.sin(ang) < 0) ang = -ang;
        if (e.side === 'bottom' && Math.sin(ang) > 0) ang = -ang;
        fx.koBlast(ex, ey, ang, f ? colorOf(f) : '#fff', 1 + clamp((e.pct || 0) / 400, 0, 0.4));
        R.kos++;
        break;
      }
      case 'respawn': {
        const f = fighterBySlot(battle, e.slot);
        const rs = (stage && stage.respawn) || { x: e.x || 0, y: e.y || 40 };
        const col = f ? colorOf(f) : '#fff';
        fx.ring(rs.x, rs.y, col, 2, 16, 20, 1.2); fx.motes(rs.x, rs.y + 4, '#fff', 10, 6, 6, 0.1);
        break;
      }
      case 'end': R.endT = 0; R.endReason = e.reason || null; break;
      default: break;
    }
  }
}

// ================================================================ per-tick simulation of render-only state (FX, ghosts, trails, HUD bounce)
function slashBoxes(f) {
  const m = f.move;
  if (!m || !m.boxes || f.moveT == null) return null;
  if (f.moveT < m.startup || f.moveT > m.hitEnd) return null;
  const sc = (f.height || 9.2) / 9.2, face = f.face < 0 ? -1 : 1, age = f.moveT - m.startup;
  const dr = m.drift || null;
  const out = [];
  for (let i = 0; i < m.boxes.length; i++) {
    const b = m.boxes[i];
    out.push({ x: f.x + face * ((b.x || 0) + (dr ? dr.vx * age : 0)) * sc, y: f.y + ((b.y || 0) + (dr ? dr.vy * age : 0)) * sc, r: (b.r || 4) * sc, sweet: !!b.sweet });
  }
  return out;
}

function runTick(R, battle) {
  const fx = R.fx, stage = battle.stage;
  fx.update();
  R.frame++;
  if (R.goT > 0) R.goT--;
  if (R.endT >= 0) R.endT++;
  const fs = battle.fighters || [];
  for (let i = 0; i < fs.length; i++) {
    const f = fs[i];
    if (!f) continue;
    const pf = getPF(R, f);
    const state = f.state || '';
    if (pf.flash > 0) pf.flash--;
    if (pf.bounce > 0.01) pf.bounce *= 0.9; else pf.bounce = 0;
    if (pf.hudShake > 0.02) pf.hudShake *= 0.88; else pf.hudShake = 0;
    if (pf.stockPop > 0) pf.stockPop--;
    if (pf.shieldFlash > 0) pf.shieldFlash--;
    if (pf.landT > 0) pf.landT--;
    if (pf.jumpT > 0) pf.jumpT--;
    // % tracking for the HUD bounce
    const pct = Math.floor(f.pct || 0);
    if (pct > pf.pctSeen) pf.bounce = clamp(0.35 + (pct - pf.pctSeen) * 0.03, 0.35, 1.2);
    pf.pctSeen = pct;
    if (pf.stockSeen != null && f.stocks < pf.stockSeen) pf.stockPop = 40;
    pf.stockSeen = f.stocks;
    // state age
    if (state !== pf.lastState) { pf.lastState = state; pf.stateAge = 0; } else pf.stateAge++;
    if (f.dead || f.out) { pf.ghosts.length = 0; continue; }
    const h = f.height || 9.2, face = f.face < 0 ? -1 : 1, vx = f.vx || 0, vy = f.vy || 0, speed = Math.hypot(vx, vy);
    // tumble spin
    if (state === 'tumble' || (f.anim && f.anim.name === 'tumble')) pf.spin += clamp(speed * 0.1, 0.12, 0.5) * (vx >= 0 ? 1 : -1) * (face > 0 || true ? 1 : 1);
    else pf.spin = 0;
    // dust while running / skidding on the ground
    if (f.grounded) {
      const dc = dustColor(stage);
      if ((state === 'run' || state === 'dash') && Math.abs(vx) > 0.5 && (R.frame + i) % (state === 'dash' ? 2 : 5) === 0) fx.dust(f.x - Math.sign(vx) * 1.5, f.y, state === 'dash' ? 2 : 1, -Math.sign(vx), { color: dc, size: 0.8 });
      if (state === 'skid' && (R.frame + i) % 2 === 0) fx.dust(f.x + Math.sign(vx || face) * 1.2, f.y, 2, Math.sign(vx || face), { color: dc, size: 0.9 });
      if (state === 'land' && Math.abs(vx) > 0.8 && (R.frame + i) % 3 === 0) fx.dust(f.x, f.y, 2, -Math.sign(vx), { color: dc });
    }
    // fast streaks
    if ((state === 'tumble' || state === 'hit') && speed > 2.4 && R.frame % 2 === 0) fx.speedLines(f.x, f.y + h * 0.5, vx, vy, 2, 6 + speed * 1.2);
    if (f.fastFall && vy < -1.8 && R.frame % 3 === 0) fx.speedLines(f.x, f.y + h * 0.5, 0, -1, 2, 6);
    if (state === 'helpless' && R.frame % 6 === 0) fx.motes(f.x, f.y + h * 0.5, colorOf(f), 1, 2.5, 3.5, 0.06);
    // smash charge: gather sparks
    if (f.chargeHeld && f.charge > 0) {
      if (R.frame % 3 === 0) fx.motes(f.x + face * 3, f.y + h * 0.5, f.charge > 45 ? '#ff7a4a' : '#ffe14d', 1, 4, 4, 0.09);
    }
    // rebirth halo motes
    if (state === 'rebirth' && R.frame % 5 === 0) fx.motes(f.x, f.y + h * 0.5, '#fff', 1, 5, 4, 0.12);
    // dizzy / shield-break stars are drawn directly in the fighter pass
    // afterimages
    const anim = (f.anim && f.anim.name) || state;
    let wantGhost = false, gap = 2, gAlpha = 0.5;
    if (anim === 'dash' || state === 'dash') { wantGhost = true; gap = 3; gAlpha = 0.38; }
    else if (anim === 'airdodge' || anim === 'roll' || anim === 'spotdodge' || state === 'airdodge' || state === 'roll' || state === 'spotdodge') { wantGhost = true; gap = 2; gAlpha = 0.36; }
    else if (anim === 'tumble' && speed > 3.2) { wantGhost = true; gap = 3; gAlpha = 0.3; }
    else if (typeof anim === 'string' && anim.startsWith('move:') && f.move && f.moveT >= f.move.startup && f.moveT <= f.move.hitEnd && (anim === 'move:dashAttack' || anim === 'move:sideSpecial' || anim === 'move:upSpecial')) { wantGhost = true; gap = 2; gAlpha = 0.45; }
    else if (f.fastFall && vy < -1.9) { wantGhost = true; gap = 3; gAlpha = 0.22; }
    for (const g of pf.ghosts) g.life--;
    while (pf.ghosts.length && pf.ghosts[0].life <= 0) pf.ghosts.shift();
    if (wantGhost && f.kid && (R.frame % gap === 0) && !(f.hitlag > 0)) {
      const P = poseOf(f, pf, f.kid, R.frame);
      const fr = resolveFrame(f.kid, P, face);
      pf.ghosts.push({ x: f.x + P.ox, y: f.y + P.oy, fi: fr.frameIdx, flip: fr.flip, rot: P.rot, sx: P.sx, sy: P.sy, life: 10, max: 10, a: gAlpha, face });
      if (pf.ghosts.length > 8) pf.ghosts.shift();
    }
  }
}

// ================================================================ DRAW: stage
function fallbackBack(ctx, stage, cam, t, w, h) {
  const sky = (stage && stage.theme && stage.theme.sky) || ['#4aa8f0', '#a9dcff', '#e9f7ff'];
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, sky[0]); g.addColorStop(0.6, sky[1] || sky[0]); g.addColorStop(1, sky[2] || sky[1] || sky[0]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // soft parallax hills + clouds so motion reads even without the real stage art
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 0; i < 6; i++) {
    const wx = ((i * 97 + (t * 0.05) % 600) % 600) - 100, x = cam.sx(wx * 0.6 - 120) * 0.5 + w * 0.25, y = h * (0.15 + 0.06 * (i % 3));
    ctx.beginPath(); ctx.ellipse(x + i * 140, y, 70, 18, 0, 0, TAU); ctx.fill();
  }
}
function fallbackFront(ctx, stage, cam, t) {
  const k = cam.pxPerU, th = (stage && stage.theme) || {};
  const solids = stage.solids || [], plats = stage.plats || [];
  for (const s of solids) {
    const x = cam.sx(s.x0), y = cam.sy(s.top), wd = (s.x1 - s.x0) * k, hd = Math.max(8, (s.top - s.bottom) * k);
    ctx.fillStyle = th.soil || '#7a4b26'; ctx.fillRect(x, y, wd, hd);
    ctx.fillStyle = th.grass || '#59b83a'; ctx.fillRect(x, y, wd, Math.max(4, 3 * k));
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(x, y, wd, Math.max(1, 0.5 * k));
    if (s.ledgeL) { ctx.fillStyle = th.accent || '#ffd23c'; ctx.beginPath(); ctx.arc(x, y, Math.max(3, 1.1 * k), 0, TAU); ctx.fill(); }
    if (s.ledgeR) { ctx.fillStyle = th.accent || '#ffd23c'; ctx.beginPath(); ctx.arc(x + wd, y, Math.max(3, 1.1 * k), 0, TAU); ctx.fill(); }
  }
  for (const p of plats) {
    const r = platRectLocal(p, t);
    const x = cam.sx(r.x0), y = cam.sy(r.y), wd = (r.x1 - r.x0) * k;
    ctx.fillStyle = th.wood || '#c88a4a'; ctx.fillRect(x, y, wd, Math.max(4, 1.8 * k));
    ctx.fillStyle = th.woodDark || '#7a4a22'; ctx.fillRect(x, y + Math.max(4, 1.8 * k) - 2, wd, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(x, y, wd, 1);
  }
}

// ---- silhouettes (white flash, port colour afterimages, dodge/ledge/charge tints) are built from the full atlas on first use (~15 ms each);
// build them one per frame during the countdown so the first hit / dodge / charge never hitches.
const WARM_COLORS = ['#ffffff', null, '#66ccff', '#aee4ff', '#ffe14d', '#ff5a3a'];
function warmSilhouettes(R, battle) {
  if (!R.warmQ) R.warmQ = [];
  const fs = battle.fighters || [];
  for (let i = 0; i < fs.length; i++) {
    const f = fs[i];
    if (!f || !f.kid || !f.canvas || f.kid.placeholder) continue;
    const pf = getPF(R, f);
    if (pf.warmed) continue;
    pf.warmed = true;
    for (const c of WARM_COLORS) R.warmQ.push([f.kid, hexRGB(c || colorOf(f))]);
  }
  const job = R.warmQ.shift();
  if (job) getSilhouette(job[0], job[1]);
}

// ================================================================ DRAW: fighters
const SIL_WHITE = [255, 255, 255];
function shieldRadiusU(f) {
  const hp = clamp(f.shield != null ? f.shield : 1, 0, 1);
  if (physics && typeof physics.shieldRadius === 'function') {
    try { const r = physics.shieldRadius(hp, f.attrs); if (isFinite(r) && r > 1.5 && r < 40) return r; } catch (e) { /* fallback */ }
  }
  return (f.height || 9.2) * (0.3 + 0.45 * hp) + 0.5;
}
function placeholder(ctx, x, y, hpx, color, flip) {
  ctx.save(); ctx.translate(x, y); if (flip) ctx.scale(-1, 1);
  ctx.fillStyle = color; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, -hpx * 0.4, hpx * 0.22, hpx * 0.4, 0, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(hpx * 0.08, -hpx * 0.62, hpx * 0.07, 0, TAU); ctx.fill();
  ctx.restore();
}
function shadowFor(ctx, R, battle, view, f) {
  if (f.dead || f.out || f.state === 'ledge' || f.state === 'ledgeclimb') return;
  const t = battle.t || 0;
  let surf = null;
  if (f.grounded && f.surf && f.surf.y != null && f.state !== 'rebirth') surf = f.surf;
  else surf = surfaceBelow(battle.stage, t, f.x, f.y + 0.6);
  if (!surf) return;
  const d = Math.max(0, f.y - surf.y), k = clamp(1 - d / 70, 0.28, 1);
  const ppu = view.pxPerU, hw = (f.halfW || 3.3) * 1.35 * k;
  // keep the blob on the surface even near the edge: clamp its x range to the surface
  const cx = clamp(f.x, surf.x0 + hw * 0.4, surf.x1 - hw * 0.4);
  ctx.save();
  ctx.globalAlpha = 0.34 * k;
  ctx.fillStyle = '#000';
  ctx.beginPath(); ctx.ellipse(view.sx(cx), view.sy(surf.y) + 1, Math.max(2, hw * ppu), Math.max(1, 0.55 * ppu * k + 0.5), 0, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawRespawnPlatform(ctx, view, f, tNow) {
  const ppu = view.pxPerU, col = colorOf(f), x = view.sx(f.x), y = view.sy(f.y - 0.5), pulse = 0.5 + 0.5 * Math.sin(tNow * 0.15);
  const rx = 8.5 * ppu, ry = 1.9 * ppu;
  ctx.save();
  // halo glow
  const g = ctx.createRadialGradient(x, y - 4 * ppu, 1, x, y - 4 * ppu, 12 * ppu);
  g.addColorStop(0, rgba(col, 0.38 + 0.12 * pulse)); g.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y - 4 * ppu, 12 * ppu, 0, TAU); ctx.fill();
  // plate
  ctx.fillStyle = '#d7dde6'; ctx.beginPath(); ctx.ellipse(x, y + 0.5 * ppu, rx, ry, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#8c97a8'; ctx.beginPath(); ctx.ellipse(x, y + 1.2 * ppu, rx * 0.96, ry * 0.9, 0, 0, Math.PI); ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, 0.45 * ppu); ctx.beginPath(); ctx.ellipse(x, y + 0.4 * ppu, rx * 0.86, ry * 0.7, 0, 0, TAU); ctx.stroke();
  ctx.strokeStyle = rgba('#ffffff', 0.5 + 0.4 * pulse); ctx.lineWidth = Math.max(1, 0.2 * ppu); ctx.beginPath(); ctx.ellipse(x, y + 0.2 * ppu, rx * 0.7, ry * 0.5, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  // halo ring around the fighter
  ctx.strokeStyle = rgba(col, 0.55 + 0.3 * pulse); ctx.lineWidth = Math.max(2, 0.4 * ppu);
  ctx.beginPath(); ctx.ellipse(x, y - 5 * ppu, 6.2 * ppu, 8 * ppu, 0, 0, TAU); ctx.stroke();
  ctx.restore();
}
function drawLedgeHighlight(ctx, view, f, tNow) {
  const l = f.ledge; if (!l || l.x == null) return;
  const ppu = view.pxPerU, x = view.sx(l.x), y = view.sy(l.y), col = colorOf(f), pulse = 0.5 + 0.5 * Math.sin(tNow * 0.2);
  ctx.save();
  const g = ctx.createRadialGradient(x, y, 1, x, y, 5.5 * ppu);
  g.addColorStop(0, rgba('#ffffff', 0.75)); g.addColorStop(0.4, rgba(col, 0.5)); g.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 5.5 * ppu, 0, TAU); ctx.fill();
  ctx.strokeStyle = rgba('#fff', 0.7 + 0.3 * pulse); ctx.lineWidth = Math.max(2, 0.35 * ppu);
  ctx.beginPath(); ctx.arc(x, y, (1.4 + 0.5 * pulse) * ppu, 0, TAU); ctx.stroke();
  ctx.restore();
}
function drawShield(ctx, view, f, pf, tNow) {
  const ppu = view.pxPerU, col = colorOf(f), hp = clamp(f.shield != null ? f.shield : 1, 0, 1);
  const r = shieldRadiusU(f) * ppu, cx = view.sx(f.x), cy = view.sy(f.y + (f.height || 9.2) * 0.52);
  const low = hp < 0.28, blink = low && tNow % 6 < 3;
  const stun = f.state === 'shieldstun' || (f.anim && f.anim.name === 'shieldstun');
  ctx.save();
  const base = blink ? '#ff4a4a' : col;
  ctx.globalAlpha = (0.3 + 0.22 * hp) * (stun ? (tNow % 4 < 2 ? 1.25 : 0.8) : 1) + (pf.shieldFlash > 0 ? 0.3 : 0);
  const g = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.3, r * 0.1, cx, cy, r);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, base); g.addColorStop(1, base);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
  ctx.globalAlpha = 0.9; ctx.strokeStyle = pf.shieldFlash > 0 ? '#fff' : lighten(base, 0.55); ctx.lineWidth = Math.max(2, 0.28 * ppu);
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
  ctx.globalAlpha = 0.55; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, 0.2 * ppu);
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.78, Math.PI * 1.05, Math.PI * 1.45); ctx.stroke();
  ctx.restore();
}
function drawStars(ctx, view, f, tNow) {
  const ppu = view.pxPerU, cx = view.sx(f.x), cy = view.sy(f.y + (f.height || 9.2) + 1.2);
  ctx.save(); ctx.fillStyle = '#ffe14d'; ctx.strokeStyle = '#a07800'; ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    const a = tNow * 0.14 + (i * TAU) / 3, x = cx + Math.cos(a) * 3.6 * ppu, y = cy + Math.sin(a) * 1.1 * ppu, r = 0.9 * ppu;
    ctx.beginPath();
    for (let k = 0; k < 10; k++) { const rr = k % 2 ? r * 0.45 : r, aa = -Math.PI / 2 + (k * Math.PI) / 5; ctx.lineTo(x + Math.cos(aa) * rr, y + Math.sin(aa) * rr); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
function drawBurstRing(ctx, view, f, tNow) {
  const m = f.move; if (!m) return;
  const ppu = view.pxPerU, T = f.moveT || 0, k = clamp((T - (m.startup || 0)) / Math.max(1, (m.hitEnd || 10) - (m.startup || 0) + 4), 0, 1);
  const r0 = ((m.boxes && m.boxes[0] && m.boxes[0].r) || 8) * (f.height || 9.2) / 9.2;
  ctx.save(); ctx.strokeStyle = rgba('#ffffff', 0.9 * (1 - k)); ctx.lineWidth = Math.max(2, 0.8 * ppu * (1 - k * 0.6));
  ctx.beginPath(); ctx.arc(view.sx(f.x), view.sy(f.y + (f.height || 9.2) * 0.5), r0 * ppu * (0.5 + 0.7 * k), 0, TAU); ctx.stroke();
  ctx.strokeStyle = rgba(colorOf(f), 0.7 * (1 - k)); ctx.lineWidth = Math.max(2, 1.6 * ppu * (1 - k));
  ctx.beginPath(); ctx.arc(view.sx(f.x), view.sy(f.y + (f.height || 9.2) * 0.5), r0 * ppu * (0.4 + 0.5 * k), 0, TAU); ctx.stroke();
  ctx.restore();
}

function drawFighterBody(ctx, R, battle, view, f, pf, tNow) {
  const ppu = view.pxPerU, kid = f.kid, canvas = f.canvas, col = colorOf(f);
  const face = f.face < 0 ? -1 : 1;
  const P = poseOf(f, pf, kid || { anims: {}, frames: [] }, tNow);
  const scaleU = f.scaleU || (kid ? kidMetrics(kid).scaleU : 0.2);
  const lift = kid ? kidMetrics(kid).lift * scaleU : 0;
  const scale = scaleU * ppu;
  // hitlag jitter for the VICTIM (stun>0) only, attackers freeze
  let jx = 0, jy = 0;
  const victim = f.hitlag > 0 && (f.stun > 0 || pf.flash > 0);
  if (victim) { jx = (tNow % 2 ? 1 : -1) * (0.45 + rnd() * 0.35); jy = (rnd() - 0.5) * 0.3; }
  if (f.chargeHeld && f.charge > 0) { jx += (rnd() - 0.5) * 0.35 * (0.4 + f.charge / 60); }
  // squash/stretch from events (landing pop, air-jump stretch)
  let sxk = P.sx, syk = P.sy;
  if (pf.landT > 0 && P.name !== 'land') { const k = pf.landT / 6; syk *= 1 - 0.16 * k; sxk *= 1 + 0.1 * k; }
  if (pf.jumpT > 0 && P.name !== 'jump2') { const k = pf.jumpT / 8; syk *= 1 + 0.1 * k; sxk *= 1 - 0.06 * k; }
  const X = Math.round(view.sx(f.x + P.ox + jx)), Y = Math.round(view.sy(f.y + P.oy + jy) - lift * ppu);
  let alpha = P.alpha;
  // invincibility look
  const intang = !!f.intangible, inv = !!f.invincible && f.state !== 'rebirth' && !intang;
  if (intang && P.alpha === 1) alpha = 0.6;
  if (f.state === 'rebirth') alpha = 0.92;
  const faceDraw = P.faceOverride != null ? P.faceOverride : face;
  if (!kid || !canvas) { placeholder(ctx, X, Y, 9.2 * ppu, col, faceDraw < 0); return { X, Y, scale, P }; }
  const fr = resolveFrame(kid, P, face);
  const smooth = view.zoom < 1;
  const opts = { flip: fr.flip, scale, alpha, rot: P.rot, sx: sxk, sy: syk, smooth };
  // afterimages first (behind)
  if (pf.ghosts.length) {
    const sil = getSilhouette(kid, hexRGB(col));
    for (const g of pf.ghosts) {
      const k = g.life / g.max;
      drawSprite(ctx, kid, sil, g.fi, Math.round(view.sx(g.x)), Math.round(view.sy(g.y) - lift * ppu), { flip: g.flip, scale, alpha: g.a * k, rot: g.rot, sx: g.sx, sy: g.sy, smooth });
    }
  }
  drawSprite(ctx, kid, canvas, fr.frameIdx, X, Y, opts);
  // overlays (silhouettes share the frame geometry)
  const over = (rgb, a) => { if (a > 0.01) drawSprite(ctx, kid, getSilhouette(kid, rgb), fr.frameIdx, X, Y, { flip: fr.flip, scale, alpha: Math.min(1, a), rot: P.rot, sx: sxk, sy: syk, smooth }); };
  const fl = Math.max(pf.flash, f.flashT || 0);
  if (fl > 0) over(SIL_WHITE, (f.hitlag > 0 ? 0.75 : 0.35) * clamp(fl / 5, 0.3, 1) * (f.hitlag > 0 && tNow % 2 ? 0.7 : 1));
  if (P.white > 0) over(SIL_WHITE, P.white);
  if (P.tint) over(hexRGB(P.tint === '#6cf' ? '#66ccff' : P.tint), P.tintA);
  if (inv) over(hexRGB(f.color && f.state === 'ledge' ? '#aee4ff' : '#ffffff'), 0.14 + 0.12 * Math.sin(tNow * 0.35));
  if (f.state === 'ledge' && f.invincible) over(hexRGB('#aee4ff'), 0.16 + 0.1 * Math.sin(tNow * 0.3));
  if (P.charging) { const c = clamp((f.charge || 0) / 60, 0, 1); over(hexRGB(c > 0.75 ? '#ff5a3a' : '#ffe14d'), 0.15 + 0.25 * c * (0.5 + 0.5 * Math.sin(tNow * 0.5))); }
  return { X, Y, scale, P };
}

function drawSlash(ctx, R, view, f, pf, tNow) {
  const m = f.move; if (!m) return;
  const cur = slashBoxes(f);
  if (!cur) return;
  const ppu = view.pxPerU, col = colorOf(f), face = f.face < 0 ? -1 : 1;
  const age = clamp(((f.moveT || 0) - m.startup) / Math.max(1, m.hitEnd - m.startup + 1), 0, 1);
  const fade = 1 - age * 0.55;
  const h = f.height || 9.2, c0x = view.sx(f.x), c0y = view.sy(f.y + h * 0.5);
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < cur.length; i++) {
    const b = cur[i], bx = view.sx(b.x), by = view.sy(b.y), r = b.r * ppu;
    const dx = bx - c0x, dy = by - c0y, d = Math.hypot(dx, dy);
    // faint hit-area disc
    const g = ctx.createRadialGradient(bx, by, r * 0.1, bx, by, r);
    g.addColorStop(0, rgba('#ffffff', 0.22 * fade)); g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bx, by, r, 0, TAU); ctx.fill();
    // swoosh: arc around the body, brightest at the leading edge (the box), tail fading into the player colour
    const arcR = Math.max(d, r * 0.9) + r * 0.22;
    const head = d > r * 0.45 ? Math.atan2(dy, dx) : (face > 0 ? -0.35 : Math.PI + 0.35);
    const sw = (0.7 + 1.25 * (0.3 + 0.7 * age)) * (m.kind === 'aerial' && d < r * 0.45 ? 1.6 : 1);
    const N = 8;
    for (let k = 0; k < N; k++) {
      const t0 = k / N, t1 = (k + 1) / N;
      const a0 = head - face * sw * (1 - t0), a1 = head - face * sw * (1 - t1);
      const q = Math.pow(t1, 1.15);
      ctx.strokeStyle = b.sweet ? rgba('#ffe14d', 0.9 * q * fade) : k > N - 3 ? rgba('#ffffff', 0.95 * q * fade) : rgba(mix(col, '#ffffff', 0.35 + 0.5 * q), 0.8 * q * fade);
      ctx.lineWidth = Math.max(2.5, r * (0.12 + 0.5 * q));
      ctx.beginPath(); ctx.arc(c0x, c0y, arcR, a0, a1, face < 0); ctx.stroke();
    }
    // bright tip
    ctx.fillStyle = rgba('#ffffff', 0.85 * fade);
    ctx.beginPath(); ctx.arc(c0x + Math.cos(head) * arcR, c0y + Math.sin(head) * arcR, Math.max(2, r * 0.18), 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawFighters(ctx, R, battle, view, tNow) {
  const fs = battle.fighters || [];
  const order = [];
  for (let i = 0; i < fs.length; i++) { const f = fs[i]; if (f && !f.dead && !f.out && isFinite(f.x) && isFinite(f.y)) order.push(f); }
  const weight = (f) => (f.state === 'rebirth' ? -1 : (f.state === 'attack' || f.state === 'aerial' || f.state === 'special' || (f.anim && String(f.anim.name).startsWith('move:'))) ? 1 : 0);
  order.sort((a, b) => weight(a) - weight(b) || (a.idx || 0) - (b.idx || 0));
  // shadows + respawn plates (behind everything)
  for (const f of order) {
    guard(R, 'shadow', () => shadowFor(ctx, R, battle, view, f));
    if (f.state === 'rebirth') guard(R, 'respawn', () => drawRespawnPlatform(ctx, view, f, tNow));
    if (f.state === 'ledge') guard(R, 'ledge', () => drawLedgeHighlight(ctx, view, f, tNow));
  }
  for (const f of order) {
    const pf = getPF(R, f);
    guard(R, 'fighter', () => {
      const r = drawFighterBody(ctx, R, battle, view, f, pf, tNow);
      if (r.P.glowStars || f.state === 'dizzy') drawStars(ctx, view, f, tNow);
      if (f.state === 'shield' || f.state === 'shieldstun' || (f.anim && (f.anim.name === 'shield' || f.anim.name === 'shieldstun'))) drawShield(ctx, view, f, pf, tNow);
      if (r.P.burst) drawBurstRing(ctx, view, f, tNow);
    });
  }
  for (const f of order) { const pf = getPF(R, f); guard(R, 'slash', () => drawSlash(ctx, R, view, f, pf, tNow)); }
}

function drawProjectiles(ctx, R, battle, view, tNow) {
  const ps = battle.projectiles || [];
  const ppu = view.pxPerU;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (!p || !isFinite(p.x) || !isFinite(p.y)) continue;
    const r = (p.r || 2.2), len = Math.max(2.6, r * 2.5) * ppu, wid = len * 0.52;
    const vx = p.vx || 0, vy = p.vy || 0, ang = Math.atan2(-vy, vx || (p.face || 1) * 0.001);
    const owner = fighterBySlot(battle, p.owner != null ? p.owner : p.slot) || fighterOf(battle, p.ownerIdx), oc = owner ? colorOf(owner) : '#ffb04a';
    const x = view.sx(p.x), y = view.sy(p.y);
    ctx.save();
    // blob shadow below
    const sf = surfaceBelow(battle.stage, battle.t || 0, p.x, p.y);
    if (sf) { ctx.globalAlpha = 0.25; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(x, view.sy(sf.y) + 1, len * 0.4, Math.max(1, 0.4 * ppu), 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
    // motion trail
    for (let k = 3; k >= 1; k--) {
      ctx.globalAlpha = 0.12 * (4 - k);
      ctx.fillStyle = oc; ctx.beginPath(); ctx.ellipse(x - vx * k * 2.2 * ppu, y + vy * k * 2.2 * ppu, len * 0.46, wid * 0.46, ang, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.translate(x, y); ctx.rotate(-ang);
    const spin = Math.sin(tNow * 0.5 + i) * 0.18;
    ctx.fillStyle = '#8a4b1f'; ctx.strokeStyle = '#2a1408'; ctx.lineWidth = Math.max(1.5, 0.25 * ppu);
    ctx.beginPath(); ctx.ellipse(0, 0, len * 0.5, wid * (0.5 + spin), 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#e8d8c0'; ctx.lineWidth = Math.max(1, 0.16 * ppu);
    ctx.beginPath(); ctx.moveTo(-len * 0.17, 0); ctx.lineTo(len * 0.17, 0); ctx.stroke();
    for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(k * len * 0.09, -wid * 0.12); ctx.lineTo(k * len * 0.09, wid * 0.12); ctx.stroke(); }
    ctx.strokeStyle = rgba(oc, 0.9); ctx.lineWidth = Math.max(1.5, 0.22 * ppu); ctx.beginPath(); ctx.ellipse(0, 0, len * 0.56, wid * 0.62, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }
}

function drawTags(ctx, view, R, battle) {
  const fs = battle.fighters || [], sc = clamp(view.h / 720, 0.6, 2);
  for (const f of fs) {
    if (!f || f.dead || f.out) continue;
    const x = view.sx(f.x), y = view.sy(f.y + (f.height || 9.2)) - 10 * sc - (f.state === 'rebirth' ? 6 * sc : 0);
    if (x < -30 || x > view.w + 30 || y < -30 || y > view.h + 30) continue;
    const col = colorOf(f), label = f.controller === 'cpu' ? 'CPU' : PNAME[(f.slot || 0) % 4];
    ctx.save();
    ctx.font = `bold ${Math.round(12 * sc)}px Arial, sans-serif`;
    const tw = ctx.measureText(label).width + 10 * sc, th = 15 * sc;
    ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = Math.max(1.5, 1.5 * sc);
    ctx.beginPath(); ctx.moveTo(x - 5 * sc, y + 1); ctx.lineTo(x + 5 * sc, y + 1); ctx.lineTo(x, y + 8 * sc); ctx.closePath(); ctx.stroke(); ctx.fill();
    ctx.beginPath(); ctx.rect(x - tw / 2, y - th + 2, tw, th); ctx.stroke(); ctx.fill();
    ctx.fillStyle = '#000'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x, y - th / 2 + 2.5);
    ctx.restore();
  }
}

// ================================================================ DRAW: debug
function drawDebug(ctx, battle, view, tNow) {
  const ppu = view.pxPerU, st = battle.stage || {};
  ctx.save(); ctx.lineWidth = 1.5; ctx.font = '11px monospace';
  // surfaces + ledges
  ctx.strokeStyle = 'rgba(0,255,255,0.9)';
  for (const s of st.solids || []) {
    ctx.strokeRect(view.sx(s.x0), view.sy(s.top), (s.x1 - s.x0) * ppu, (s.top - s.bottom) * ppu);
    ctx.fillStyle = '#ff0';
    if (s.ledgeL) { ctx.beginPath(); ctx.arc(view.sx(s.x0), view.sy(s.top), 4, 0, TAU); ctx.fill(); ctx.strokeRect(view.sx(s.x0 - 14), view.sy(s.top + 10), 14 * ppu, 14 * ppu); }
    if (s.ledgeR) { ctx.beginPath(); ctx.arc(view.sx(s.x1), view.sy(s.top), 4, 0, TAU); ctx.fill(); ctx.strokeRect(view.sx(s.x1), view.sy(s.top + 10), 14 * ppu, 14 * ppu); }
  }
  for (const p of st.plats || []) { const r = platRectLocal(p, battle.t || 0); ctx.beginPath(); ctx.moveTo(view.sx(r.x0), view.sy(r.y)); ctx.lineTo(view.sx(r.x1), view.sy(r.y)); ctx.stroke(); }
  if (st.blast) { ctx.strokeStyle = 'rgba(255,80,80,0.8)'; ctx.setLineDash([8, 6]); ctx.strokeRect(view.sx(st.blast.l), view.sy(st.blast.t), (st.blast.r - st.blast.l) * ppu, (st.blast.t - st.blast.b) * ppu); ctx.setLineDash([]); }
  for (const f of battle.fighters || []) {
    if (!f || f.dead) continue;
    const hh = (f.crouch ? 0.62 : 1) * (f.height || 9.2), hw = f.halfW || 3.3;
    ctx.strokeStyle = '#3f3'; ctx.strokeRect(view.sx(f.x - hw), view.sy(f.y + hh), hw * 2 * ppu, hh * ppu);
    const sb = slashBoxes(f);
    if (sb) { ctx.strokeStyle = '#f33'; for (const b of sb) { ctx.beginPath(); ctx.arc(view.sx(b.x), view.sy(b.y), b.r * ppu, 0, TAU); ctx.stroke(); } }
    ctx.fillStyle = '#fff'; ctx.fillText(`${f.state} ${(f.anim && f.anim.name) || ''} v${(f.vx || 0).toFixed(2)},${(f.vy || 0).toFixed(2)}`, view.sx(f.x) - 40, view.sy(f.y) + 14);
  }
  ctx.restore();
}

// ================================================================ HUD
function bigText(ctx, str, x, y, size, fill, opts = {}) {
  ctx.save();
  ctx.textAlign = opts.align || 'center'; ctx.textBaseline = opts.base || 'middle'; ctx.lineJoin = 'round';
  ctx.font = `900 ${Math.round(size)}px "Arial Black", Impact, sans-serif`;
  if (opts.shadow !== false) { ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillText(str, x + size * 0.04, y + size * 0.06); }
  ctx.lineWidth = Math.max(3, size * (opts.stroke || 0.16)); ctx.strokeStyle = opts.outline || '#14101f'; ctx.strokeText(str, x, y);
  if (opts.grad) { const g = ctx.createLinearGradient(0, y - size * 0.5, 0, y + size * 0.5); g.addColorStop(0, '#ffffff'); g.addColorStop(1, fill); ctx.fillStyle = g; } else ctx.fillStyle = fill;
  ctx.fillText(str, x, y);
  ctx.restore();
}
function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r); ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r); ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r); ctx.closePath();
}
const PCT_STOPS = [[0, [255, 255, 255]], [35, [255, 244, 150]], [70, [255, 200, 60]], [110, [255, 120, 40]], [150, [240, 50, 36]], [200, [190, 20, 24]], [300, [120, 8, 24]]];
function pctColor(p) {
  if (p <= 0) return 'rgb(255,255,255)';
  for (let i = 1; i < PCT_STOPS.length; i++) {
    if (p <= PCT_STOPS[i][0]) { const a = PCT_STOPS[i - 1], b = PCT_STOPS[i], k = (p - a[0]) / (b[0] - a[0]); return `rgb(${Math.round(lerp(a[1][0], b[1][0], k))},${Math.round(lerp(a[1][1], b[1][1], k))},${Math.round(lerp(a[1][2], b[1][2], k))})`; }
  }
  return 'rgb(120,8,24)';
}
// kind 'big' = kids.json portrait (bust, cropped to the face) / 'icon' = kids.json icon (48x48 head)
function portraitOf(R, f, kind) {
  const id = f.kidId; if (!id) return null;
  const key = id + ':' + kind;
  let e = R.portraits.get(key);
  if (e === undefined) {
    e = { img: null };
    R.portraits.set(key, e);
    const info = f.info || {};
    const path = kind === 'icon' ? (info.icon || ('portraits/' + id + '_icon.png')) : (info.portrait || ('portraits/' + id + '.png'));
    loadImage(path).then((im) => { e.img = im || null; }).catch(() => { e.img = null; });
  }
  return e.img;
}
function drawPortrait(ctx, R, f, cx, cy, r, dim, kind) {
  kind = kind || (r < 24 ? 'icon' : 'big');
  const im = portraitOf(R, f, kind);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
  ctx.fillStyle = '#2a2f3d'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  if (im && im.naturalWidth && kind === 'icon') {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(im, 0, 0, im.naturalWidth, im.naturalHeight, cx - r, cy - r, r * 2, r * 2);
  } else if (im && im.naturalWidth) {
    const side = Math.min(im.naturalWidth, im.naturalHeight * 0.92);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(im, (im.naturalWidth - side) / 2, 0, side, side, cx - r, cy - r, r * 2, r * 2);
  } else if (f.kid && f.canvas) {
    try {
      const fi = frameFor(f.kid, 'idle', 'E', 0).frameIdx, fr = f.kid.frames[fi];
      if (fr) { ctx.imageSmoothingEnabled = false; const sc = (r * 2.1) / Math.max(fr.w, fr.h * 0.8); ctx.drawImage(f.canvas, fr.x, fr.y, fr.w, fr.h * 0.6, cx - fr.w * sc / 2, cy - r * 0.95, fr.w * sc, fr.h * 0.6 * sc); }
    } catch (e) { /* ignore */ }
  }
  if (dim) { ctx.fillStyle = 'rgba(10,12,20,' + dim + ')'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2); }
  ctx.restore();
}
function drawHUD(ctx, R, battle, w, h) {
  const fs = battle.fighters || [], n = fs.length;
  if (!n) return;
  const s = clamp(Math.min(w / 1280, h / 720), 0.55, 2);
  const pw = Math.min(214 * s, (w - 20) / n - 8), ph = 104 * s, y0 = h - ph - 12 * s;
  for (let i = 0; i < n; i++) {
    const f = fs[i], pf = getPF(R, f), col = colorOf(f);
    const cx = (w * (i + 0.5)) / n, x0 = cx - pw / 2;
    const out = !!f.out, ko = !!f.dead && !out;
    const shx = pf.hudShake ? Math.sin(R.frame * 2.1) * 3 * s * pf.hudShake : 0;
    ctx.save();
    ctx.translate(shx, 0);
    ctx.globalAlpha = out ? 0.5 : 1;
    // plate
    const g = ctx.createLinearGradient(0, y0, 0, y0 + ph);
    g.addColorStop(0, rgba(col, out ? 0.12 : 0.34)); g.addColorStop(0.5, 'rgba(12,14,24,0.78)'); g.addColorStop(1, 'rgba(8,10,18,0.9)');
    rrect(ctx, x0, y0, pw, ph, 12 * s); ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 2.5 * s; ctx.strokeStyle = rgba(col, 0.95); ctx.stroke();
    // tag chip + name
    const tag = f.controller === 'cpu' ? 'CPU' : PNAME[(f.slot || 0) % 4];
    ctx.font = `bold ${Math.round(12 * s)}px Arial, sans-serif`;
    const tw = ctx.measureText(tag).width + 12 * s;
    ctx.fillStyle = col; rrect(ctx, x0 + 10 * s, y0 - 9 * s, tw, 18 * s, 5 * s); ctx.fill();
    ctx.lineWidth = 1.5 * s; ctx.strokeStyle = '#000'; ctx.stroke();
    ctx.fillStyle = '#000'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(tag, x0 + 10 * s + tw / 2, y0 + 0.5 * s);
    ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(13 * s)}px Arial, sans-serif`;
    const nm = String(f.name || f.kidId || '').slice(0, 13);
    ctx.lineWidth = 3 * s; ctx.strokeStyle = '#000'; ctx.strokeText(nm, x0 + 16 * s + tw, y0 + 0.5 * s); ctx.fillText(nm, x0 + 16 * s + tw, y0 + 0.5 * s);
    // portrait
    const pr = 31 * s, pcx = x0 + 15 * s + pr + 3 * s, pcy = y0 + ph * 0.56;
    drawPortrait(ctx, R, f, pcx, pcy, pr, out ? 0.6 : ko ? 0.4 : 0);
    ctx.lineWidth = 4 * s; ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(pcx, pcy, pr + 1.5 * s, 0, TAU); ctx.stroke();
    ctx.lineWidth = 1.5 * s; ctx.strokeStyle = '#000'; ctx.beginPath(); ctx.arc(pcx, pcy, pr + 4 * s, 0, TAU); ctx.stroke();
    // percent
    const rx = x0 + pw - 12 * s, base = y0 + ph * 0.64;
    if (out) {
      bigText(ctx, 'OUT', rx - 40 * s, base - 14 * s, 34 * s, '#9aa0aa', { grad: false });
    } else {
      const pct = Math.max(0, f.pct || 0), ip = Math.floor(pct), tenth = Math.floor((pct - ip) * 10);
      const bounce = pf.bounce, sizeBase = 52 * s * (1 + 0.34 * bounce + (bounce > 0.4 ? 0.05 * Math.sin(R.frame * 1.5) : 0));
      const colr = pctColor(pct), txt = String(ip);
      ctx.save();
      ctx.font = `900 ${Math.round(sizeBase)}px "Arial Black", Impact, sans-serif`;
      const wInt = ctx.measureText(txt).width;
      ctx.font = `900 ${Math.round(sizeBase * 0.42)}px "Arial Black", Impact, sans-serif`;
      const wDec = ctx.measureText('.' + tenth).width, wPct = ctx.measureText('%').width;
      ctx.restore();
      const totalW = wInt + wDec + wPct;
      let px = rx - totalW;
      const by = base - 14 * s - bounce * 6 * s;
      bigText(ctx, txt, px, by, sizeBase, colr, { align: 'left', base: 'middle', stroke: 0.15 });
      bigText(ctx, '.' + tenth, px + wInt, by + sizeBase * 0.2, sizeBase * 0.42, colr, { align: 'left', stroke: 0.2 });
      bigText(ctx, '%', px + wInt + wDec, by + sizeBase * 0.2, sizeBase * 0.42, '#ffffff', { align: 'left', stroke: 0.2 });
    }
    // stocks
    const stk = Math.max(0, f.stocks | 0), sy0 = y0 + ph - 15 * s, sx0 = x0 + 78 * s, ir = 7.2 * s;
    if (!out) {
      if (stk <= 5) {
        for (let k = 0; k < stk; k++) {
          const ix = sx0 + k * (ir * 2.35) + ir;
          drawPortrait(ctx, R, f, ix, sy0, ir, 0);
          ctx.lineWidth = 2 * s; ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(ix, sy0, ir + 0.5 * s, 0, TAU); ctx.stroke();
        }
        if (pf.stockPop > 0) {   // the stock just lost pops and fades
          const k = 1 - pf.stockPop / 40, ix = sx0 + stk * (ir * 2.35) + ir;
          ctx.save(); ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * s;
          ctx.beginPath(); ctx.arc(ix, sy0 - k * 10 * s, ir * (1 + k * 0.8), 0, TAU); ctx.stroke(); ctx.restore();
        }
      } else {
        drawPortrait(ctx, R, f, sx0 + ir, sy0, ir, 0);
        ctx.lineWidth = 2 * s; ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(sx0 + ir, sy0, ir + 0.5 * s, 0, TAU); ctx.stroke();
        bigText(ctx, 'x' + stk, sx0 + ir * 2.6, sy0, 15 * s, '#ffffff', { align: 'left', stroke: 0.2 });
      }
    }
    if (ko) { ctx.globalAlpha = 0.9; bigText(ctx, 'K.O.', pcx, pcy, 22 * s, '#ff6b6b', { stroke: 0.18 }); }
    ctx.restore();
  }
  // timer
  if (battle.timeLeft != null && isFinite(battle.timeLeft)) {
    const sec = Math.max(0, Math.ceil(battle.timeLeft / 60)), mm = Math.floor(sec / 60), ss = String(sec % 60).padStart(2, '0');
    const low = sec <= 10, pulse = low ? 1 + 0.08 * Math.sin(R.frame * 0.5) : 1;
    ctx.save();
    const tw = 112 * s, th = 40 * s;
    rrect(ctx, w / 2 - tw / 2, 10 * s, tw, th, 10 * s); ctx.fillStyle = 'rgba(8,10,18,0.72)'; ctx.fill(); ctx.lineWidth = 2 * s; ctx.strokeStyle = low ? '#ff6b6b' : 'rgba(255,255,255,0.55)'; ctx.stroke();
    bigText(ctx, `${mm}:${ss}`, w / 2, 10 * s + th / 2 + 1 * s, 28 * s * pulse, low ? '#ff6b6b' : '#ffffff', { stroke: 0.14 });
    ctx.restore();
  }
}

// ================================================================ off-screen indicators
function drawIndicators(ctx, R, battle, view, w, h) {
  const fs = battle.fighters || [], s = clamp(Math.min(w / 1280, h / 720), 0.55, 2);
  const m = 44 * s, hudBottom = h - 124 * s;
  const midY = (m + hudBottom) / 2, hx = w / 2 - m, hy = (hudBottom - m) / 2, cx = w / 2;
  const list = [];
  for (const f of fs) {
    if (!f || f.dead || f.out || !isFinite(f.x)) continue;
    const bx = view.sx(f.x), by = view.sy(f.y + (f.height || 9.2) * 0.5), pad = 12 * s;
    if (bx >= -pad && bx <= w + pad && by >= -pad && by <= h + pad) continue;   // visible: no indicator
    // ray from the centre of the playable strip (above the HUD) to the fighter, clipped to the inset rectangle
    const rdx = bx - cx, rdy = by - midY;
    const k = Math.min(rdx !== 0 ? hx / Math.abs(rdx) : 1e9, rdy !== 0 ? hy / Math.abs(rdy) : 1e9);
    const dist = Math.hypot(bx - cx, by - h / 2), scale = clamp(1.05 - dist / (w * 2.6), 0.62, 1);
    list.push({ f, px: cx + rdx * k, py: midY + rdy * k, ang: Math.atan2(rdy, rdx), r: 20 * s * scale, scale });
  }
  // keep stacked indicators from sitting on top of each other
  for (let it = 0; it < 4; it++) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const A = list[i], Bq = list[j], dx = Bq.px - A.px, dy = Bq.py - A.py, d = Math.hypot(dx, dy), need = (A.r + Bq.r) * 1.15;
      if (d < need) {
        const nx = d > 0.01 ? dx / d : 0, ny = d > 0.01 ? dy / d : 1, push = (need - d) / 2;
        A.px -= nx * push; A.py -= ny * push; Bq.px += nx * push; Bq.py += ny * push;
      }
    }
    for (const A of list) { A.px = clamp(A.px, m * 0.6, w - m * 0.6); A.py = clamp(A.py, m * 0.6, hudBottom); }
  }
  for (const L of list) {
    const f = L.f, col = colorOf(f), r = L.r;
    ctx.save();
    ctx.translate(L.px, L.py); ctx.rotate(L.ang);
    ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = 2.5 * s; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(r + 15 * s * L.scale, 0); ctx.lineTo(r - 1 * s, -10 * s * L.scale); ctx.lineTo(r - 1 * s, 10 * s * L.scale); ctx.closePath(); ctx.stroke(); ctx.fill();
    ctx.rotate(-L.ang);
    ctx.fillStyle = 'rgba(10,12,20,0.85)'; ctx.beginPath(); ctx.arc(0, 0, r + 3 * s, 0, TAU); ctx.fill();
    drawPortrait(ctx, R, f, 0, 0, r, 0, 'icon');
    ctx.lineWidth = 3.5 * s; ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(0, 0, r + 1 * s, 0, TAU); ctx.stroke();
    ctx.restore();
  }
}

// ================================================================ overlays (countdown / GO / game / pause)
function drawOverlays(ctx, R, battle, w, h) {
  const s = clamp(h / 720, 0.55, 2);
  if (battle.state === 'countdown') {
    const c = battle.countT != null ? battle.countT : 0;
    const num = c < 60 ? '3' : c < 120 ? '2' : c < 180 ? '1' : '';
    if (num) {
      const ph = (c % 60) / 60, pop = 1 + 0.6 * Math.pow(1 - clamp(ph * 5, 0, 1), 2);
      const cols = { 3: '#ffe066', 2: '#ffb347', 1: '#ff7a59' };
      ctx.save(); ctx.globalAlpha = clamp(1.15 - ph * 0.45, 0, 1);
      bigText(ctx, num, w / 2, h * 0.36, 170 * s * pop, cols[num], { grad: true, stroke: 0.1 });
      ctx.restore();
    }
  }
  if (R.goT > 0 || (battle.goT > 0 && R.goT <= 0)) {
    const g = R.goT > 0 ? R.goT : battle.goT, k = 1 - g / 36;
    ctx.save();
    ctx.globalAlpha = clamp(g / 18, 0, 1);
    // sunburst rays
    ctx.translate(w / 2, h * 0.34); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 8 * s;
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU + k * 0.5, r0 = 70 * s + k * 120 * s, r1 = r0 + (80 + 100 * (1 - k)) * s; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.stroke(); }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    bigText(ctx, 'GO!', w / 2, h * 0.34, 150 * s * (1 + k * 0.4), '#7dff7d', { grad: true, stroke: 0.1 });
    ctx.restore();
  }
  const ended = battle.state === 'ended' || battle.finishing || R.endT >= 0;
  if (ended) {
    const t = Math.max(R.endT, battle.finishT || 0, 0), k = clamp(t / 14, 0, 1), reason = battle.endReason || R.endReason;
    ctx.save(); ctx.globalAlpha = k;
    const sc = 1 + 0.5 * (1 - easeOut(k));
    bigText(ctx, reason === 'time' ? 'TIME!' : 'GAME!', w / 2, h * 0.38, 170 * s * sc, '#ffe14d', { grad: true, stroke: 0.1 });
    ctx.restore();
  }
  if (battle.paused && battle.pauseOverlay !== false) {
    ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, w, h); ctx.restore();
    bigText(ctx, 'PAUSED', w / 2, h / 2, 76 * s, '#ffffff', { stroke: 0.1 });
  }
}

// ================================================================ main entry
export const renderStats = { last: 0, avg: 0, frames: 0, parts: {} };   // parts = EMA of CPU ms per layer (command issue time)
function timed(name, fn) { const t = performance.now(); fn(); const d = performance.now() - t, p = renderStats.parts; p[name] = p[name] == null ? d : p[name] * 0.9 + d * 0.1; }

export function drawBattle(battle, ctx, w, h) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#10141c'; ctx.fillRect(0, 0, w, h);
  if (!battle || !battle.fighters || !battle.stage) {
    bigText(ctx, 'Loading...', w / 2, h / 2, 34, '#ffffff', { stroke: 0.12 });
    ctx.restore();
    return;
  }
  if (battle.loaded === false) { bigText(ctx, 'Loading...', w / 2, h / 2, 34, '#ffffff', { stroke: 0.12 }); ctx.restore(); return; }
  const R = getR(battle), view = R.view, fx = R.fx;
  // ---- timing: FX/render state advance once per sim tick (when the sim is running) or per wall-clock tick otherwise
  const now = t0 || Date.now();
  let dtWall = R.lastWall ? clamp((now - R.lastWall) / 16.667, 0, 8) : 1;
  R.lastWall = now;
  if (battle.paused) dtWall = 0;
  let ticks;
  if (battle.state === 'fight' && typeof battle.t === 'number') {
    ticks = R.lastT == null ? 1 : clamp(battle.t - R.lastT, 0, 8);
    R.lastT = battle.t;
  } else {
    R.acc += dtWall; ticks = Math.min(8, Math.floor(R.acc)); R.acc -= ticks; R.lastT = typeof battle.t === 'number' ? battle.t : R.lastT;
  }
  guard(R, 'warm', () => warmSilhouettes(R, battle));
  guard(R, 'events', () => timed('events', () => handleEvents(R, battle)));
  guard(R, 'ticks', () => timed('ticks', () => { for (let i = 0; i < ticks; i++) runTick(R, battle); }));
  const tNow = R.frame;
  // ---- camera
  view.kickZ = fx.punchZ;
  guard(R, 'camera', () => timed('camera', () => view.update(battle, w, h, battle.paused ? 0 : dtWall)));
  const sk = fx.shakeMag * (w / 1280);
  view.shx = sk ? (rnd() - 0.5) * 2 * sk : 0; view.shy = sk ? (rnd() - 0.5) * 2 * sk : 0;
  const zoomed = view.zoom >= 1;
  const cam = view.camera();
  const st = battle.stage, bt = battle.t || 0;
  // ---- world
  ctx.imageSmoothingEnabled = !zoomed;
  guard(R, 'stage', () => timed('stage', () => {
    if (stagedraw && stagedraw.drawStageBack) {
      try { stagedraw.drawStageBack(ctx, st, cam, bt, w, h); stagedraw.drawStageFront(ctx, st, cam, bt, w, h); }
      catch (e) { if (!R.errors.stagedraw) { R.errors.stagedraw = String(e && e.stack || e); console.warn('[render] stagedraw failed, using fallback: ' + (e && e.message)); } fallbackBack(ctx, st, cam, bt, w, h); fallbackFront(ctx, st, cam, bt); }
    } else { fallbackBack(ctx, st, cam, bt, w, h); fallbackFront(ctx, st, cam, bt); }
  }));
  ctx.imageSmoothingEnabled = !zoomed;
  guard(R, 'fighters', () => timed('fighters', () => drawFighters(ctx, R, battle, view, tNow)));
  guard(R, 'projectiles', () => timed('projectiles', () => drawProjectiles(ctx, R, battle, view, tNow)));
  guard(R, 'fx', () => timed('fx', () => fx.draw(ctx, view)));
  if (battle.debug) guard(R, 'debug', () => drawDebug(ctx, battle, view, tNow));
  guard(R, 'tags', () => timed('tags', () => drawTags(ctx, view, R, battle)));
  // ---- screen space
  guard(R, 'flash', () => fx.drawScreen(ctx, w, h));
  guard(R, 'indicators', () => timed('indicators', () => drawIndicators(ctx, R, battle, view, w, h)));
  guard(R, 'hud', () => timed('hud', () => drawHUD(ctx, R, battle, w, h)));
  guard(R, 'overlays', () => timed('overlays', () => drawOverlays(ctx, R, battle, w, h)));
  ctx.restore();
  if (t0) { const dt = performance.now() - t0; renderStats.last = dt; renderStats.avg = renderStats.avg ? renderStats.avg * 0.95 + dt * 0.05 : dt; renderStats.frames++; }
}
