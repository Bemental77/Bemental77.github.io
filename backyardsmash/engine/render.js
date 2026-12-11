// engine/render.js — side-view platform-fighter renderer: camera, fighters, effects, HUD, overlays.   Owner: RENDER agent.
// Exports: drawBattle(battle, ctx, w, h), class View, PLAYER_COLORS, renderState(battle) (debug access).
// Reads only the PUBLIC battle/fighter fields of CONTRACT-2D.md 6.2/6.4 and never throws for missing data (each layer is guarded).
// World: x right, y UP (u). Screen: view.sx(x), view.sy(y) (y flipped). pxPerU = zoom / 0.16.
//
// ============================================================ LOGICAL ANIM -> REAL KID SPRITE ANIM (E / W only) =====================
// The kid sprites are the ISO's 3/4 field-view kids; every kid has these anims (frame counts E: idle 1, walk 4, run 6, run_reach 6,
// jump 6, fall 1, shield 5, attack1 5, attack2 5-6, throw 7, kick 11, kick_swing 9, hurt 2, knockdown 6-7, getup 5, getup_dive 5,
// celebrate 20, taunt 20). Chosen by LOOKING at recoloured E sheets of kid01 (dev-pages/render-demo.html?sheet=kid01, outside the deployed tree, served by serve-local.mjs at /dev-pages/):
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
import { drawStar, drawRing, drawRingDash, drawSwoosh, drawShadow, drawBall, drawHelmet } from './isofx.js';   // ISO effect sprites (star / ring / swoosh / shadow / ball / helmet); nothing in-world is drawn by code
import { FONT, ensureFonts, fontsReady, ensureArt, drawPlate, plateMetrics, drawRing as drawHudRing, drawArrow, drawLoading } from './hudart.js';   // ISO fonts + ISO HUD art only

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
function rgbHex(c) { const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(c); return m ? '#' + [m[1], m[2], m[3]].map((v) => (+v).toString(16).padStart(2, '0')).join('') : '#ffffff'; }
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
    this.snap = true; this.hold = 0;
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
    if (this.hold > 0 && !this.snap) { this.hold -= dt; this.pxPerU = (this.zoom * (1 + this.kickZ)) / 0.16; return; }
    const st = (battle && battle.stage) || {};
    const cam = st.cam || {};
    // Melee-like framing: tight margins, a higher zoom ceiling than the stage data (fighters ~1.6x bigger than the old 1.25 cap), a floor on how far it may pull out
    const zMin = Math.max(cam.zoomMin != null ? cam.zoomMin : 0.45, CAMC.zoomFloor), zMax = Math.max(cam.zoomMax != null ? cam.zoomMax : 1.3, CAMC.zoomCeil);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = 0;       // bbox of the bodies right now (hard "stay in frame" rule)
    let lx0 = 1e9, ly0 = 1e9, lx1 = -1e9, ly1 = -1e9;            // bbox incl. a look-ahead along fast motion (starts zooming out BEFORE a launched fighter leaves)
    const fs = (battle && battle.fighters) || [];
    for (let i = 0; i < fs.length; i++) {
      const f = fs[i];
      if (!f || f.dead || f.out || !isFinite(f.x) || !isFinite(f.y)) continue;
      const hw = f.halfW || 3.3, hh = f.height || 9.2;
      x0 = Math.min(x0, f.x - hw); x1 = Math.max(x1, f.x + hw); y0 = Math.min(y0, f.y); y1 = Math.max(y1, f.y + hh); n++;
      let ax = f.x, ay = f.y + hh * 0.5;
      const v = f.rvx != null ? Math.hypot(f.rvx, f.rvy) : 0;
      if (v > CAMC.lookV) { const k = (v - CAMC.lookV) / v * CAMC.lookT; ax += clamp(f.rvx * k, -CAMC.lookMax, CAMC.lookMax); ay += clamp(f.rvy * k, -CAMC.lookMax, CAMC.lookMax); }
      lx0 = Math.min(lx0, f.x - hw, ax); lx1 = Math.max(lx1, f.x + hw, ax); ly0 = Math.min(ly0, f.y, ay); ly1 = Math.max(ly1, f.y + hh, ay);
    }
    const ps = (battle && battle.projectiles) || [];
    const bl = st.blast;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (!p || !isFinite(p.x) || !isFinite(p.y)) continue;
      if (bl && (p.x < bl.l || p.x > bl.r || p.y < bl.b || p.y > bl.t)) continue;
      if (n) { lx0 = Math.min(lx0, p.x); lx1 = Math.max(lx1, p.x); ly0 = Math.min(ly0, p.y); ly1 = Math.max(ly1, p.y); }
    }
    const hudPx = h * CAMC.hud;                                  // bottom strip is HUD: fit the world into what is left
    if (n) {
      const needW = Math.max(CAMC.minW, lx1 - lx0) + 2 * CAMC.mx, needH = Math.max(CAMC.minH, ly1 - ly0) + CAMC.myTop + CAMC.myBot;
      const fit = Math.min(w / needW, (h - hudPx) / needH);
      this._tz = clamp(fit * 0.16, zMin, zMax);
      const ppuT = this._tz / 0.16;
      this._tx = (lx0 + lx1) / 2;
      this._ty = (ly0 + ly1) / 2 + (CAMC.myTop - CAMC.myBot) / 2 - hudPx / 2 / ppuT;
    } else if (this.snap) {
      this._tz = clamp(0.8, zMin, zMax); this._tx = 0; this._ty = 20;
    }
    if (cam.minX != null) this._tx = clamp(this._tx, cam.minX, cam.maxX);
    if (cam.minY != null) this._ty = clamp(this._ty, cam.minY, cam.maxY);
    // smoothing: centre / zoom in 0.05 / zoom out 0.12 per 60 Hz tick (frame-rate independent: dt is in ticks, fractional with render interpolation)
    // GATE-VISUAL: x follows faster than y (a run stops gliding sooner; jumps do not bob the horizon) and the zoom change per tick is slew-limited (CAMC.zoomSlew), so no zoom pops
    const kx = this.snap ? 1 : 1 - Math.pow(1 - CAMC.follow, dt), ky = this.snap ? 1 : 1 - Math.pow(1 - CAMC.followY, dt);
    const kz = this.snap ? 1 : 1 - Math.pow(1 - (this._tz < this.zoom ? CAMC.zoomOut : CAMC.zoomIn), dt);
    const slew = this.snap ? 1e9 : CAMC.zoomSlew * dt, z0 = this.zoom;
    this.cx += (this._tx - this.cx) * kx; this.cy += (this._ty - this.cy) * ky;
    this.zoom = clamp(z0 + (this._tz - z0) * kz, z0 * (1 - slew), z0 * (1 + slew));
    if (Math.abs(this._tx - this.cx) < 0.002) this.cx = this._tx;
    if (Math.abs(this._ty - this.cy) < 0.002) this.cy = this._ty;
    if (Math.abs(this._tz - this.zoom) < 0.00005) this.zoom = this._tz;
    // HARD RULE: every living fighter stays in frame (the smoothing may lag a launch): zoom out if the bodies + a small margin no longer fit, then slide the centre.
    // Only the zoom floor can break this (the off-screen arrows take over then).
    if (n) {
      const hm = CAMC.hard, hudU = hudPx;   // hudU is in px
      const capPpu = Math.min(w / (x1 - x0 + 2 * hm), (h - hudU) / (y1 - y0 + 2 * hm));
      let z = this.zoom;
      if (z / 0.16 > capPpu) z = Math.max(zMin, capPpu * 0.16);
      const ppu = z / 0.16, hwU = w / ppu / 2, hhU = h / ppu / 2;
      let cx = this.cx, cy = this.cy;
      let lo = x1 + hm - hwU, hi = x0 - hm + hwU;                       // the centre range that keeps every body (+ margin) inside the width
      if (lo <= hi) cx = clamp(cx, lo, hi);
      lo = y1 + hm - hhU; hi = y0 - hm + hhU - hudU / ppu;               // ... and inside the height above the HUD strip
      if (lo <= hi) cy = clamp(cy, lo, hi); else if (cy < hi) cy = hi; else if (cy > lo) cy = lo;
      if (z !== this.zoom || cx !== this.cx || cy !== this.cy) {         // a violation: close most of the gap per tick, but the ZOOM step stays slew-limited (no zoom pops; a respawn from above no longer cuts)
        const kh = this.snap ? 1 : 1 - Math.pow(1 - CAMC.hardK, dt), hs = this.snap ? 1e9 : CAMC.zoomSlewHard * dt, zz = this.zoom;   // the slew budget is measured from the zoom at the START of this update (soft + hard steps together stay <= 3.9%)
        this.zoom = clamp(zz + (z - zz) * kh, z0 * (1 - hs), z0 * (1 + hs)); this.cx += (cx - this.cx) * kh; this.cy += (cy - this.cy) * kh;
      }
    }
    this.snap = false;
    this.pxPerU = (this.zoom * (1 + this.kickZ)) / 0.16;
  }
}
// zoomFloor 0.7 (was 0.52): at 0.52 a strong launch pulled the camera out to 4x smaller than the normal 2.1 zoom (both fighters ~30 px tall for ~60 ticks). 0.7 still shows the whole main stage (>= 292 u wide at 1280 px); a fighter launched beyond it is shown by the off-screen arrow.
// GATE-VISUAL: follow 0.09 -> 0.17 (x) / 0.11 (y); zoom in 0.05 -> 0.06, out 0.12 (now slew-limited to 3.8%/tick, hard rule 3.9%); zoomFloor 0.7 -> 0.95 (fighters never below ~7.6% of a 720 px screen)
const CAMC = { zoomCeil: 2.2, zoomFloor: 0.95, mx: 15, myTop: 12, myBot: 6, hud: 0.12, minW: 40, minH: 20, hard: 4.5, follow: 0.17, followY: 0.11, zoomIn: 0.06, zoomOut: 0.12, zoomSlew: 0.038, zoomSlewHard: 0.039, hardK: 0.8, lookV: 1.2, lookT: 8, lookMax: 14 };

// ================================================================ per-battle render state
const RS = new WeakMap();
function getR(battle) {
  let R = RS.get(battle);
  if (!R) {
    R = { view: new View(null), fx: new FX(), lastSeq: -1, lastT: null, lastWall: 0, acc: 0, pf: [], portraits: new Map(), goT: 0, endT: -1, endReason: null, kos: 0,
      errors: {}, frame: 0, stageKey: null, lastDraw: 0, seeded: false, dustGate: {}, vt: 0 };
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
// ANIMATION TIMELINE (render-only: the sim's startup / hitEnd / total are read, never written). The ISO sprite anims have only 5-9 poses for moves that run 15-60 ticks. The old fit packed the
// strike poses into the 2-4 tick hitbox window (a pose flashed for one tick, frames were skipped), switched sprite on the SAME tick the hitbox went live, then held ONE recovery pose for up to 39 ticks.
//   wind-up   [0, t0)      the anim's pre-strike poses spread over the whole startup; the strike pose shows LEAD (1) tick BEFORE the hitbox goes live (startup >= 3)
//   strike    [t0, t1)     every strike pose is on screen >= 2 ticks; the visible swing runs past hitEnd (visual hold only: the hitbox is the sim's)
//   follow    [t1, total)  the anim's own follow-through poses, then the last one held while the lean / lunge / squash (motionCurve) ease back to the stance
function moveTimeline(n, win, startup, hitEnd, total) {
  const s0 = clamp(Math.round(win[0] * n), 0, n - 1), s1 = clamp(Math.max(s0, Math.round(win[1] * n) - 1), s0, n - 1), nS = s1 - s0 + 1;
  const lead = startup >= 3 ? 1 : 0, t0 = startup - lead;
  let per = Math.max(2, Math.ceil((hitEnd - startup + 1 + lead) / nS));
  if (t0 + per * nS > total - 2) per = Math.max(1, Math.floor((total - 2 - t0) / nS));
  const t1 = t0 + per * nS, rest = n - 1 - s1;
  const rper = rest > 0 ? clamp(Math.floor((total - t1) * 0.5 / rest), 2, 6) : 0;
  return { s0, s1, nS, t0, per, t1, rest, rper, total };
}
function timelineFrame(tl, T) {
  if (T < tl.t0) return tl.s0 > 0 ? Math.min(tl.s0 - 0.001, (T / Math.max(1, tl.t0)) * tl.s0) : 0;
  if (T < tl.t1) return tl.s0 + Math.min(tl.nS - 1, Math.floor((T - tl.t0) / tl.per));
  if (tl.rest <= 0) return tl.s1;
  return tl.s1 + 1 + Math.min(tl.rest - 1, Math.floor((T - tl.t1) / tl.rper));
}
// c(T): -1 wound back (end of the wind-up) .. +1 lunged (the strike) .. 0 back at the stance (end of the move)
const easeInOut = (k) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));
function motionCurve(tl, T, charging) {
  if (charging) return -1;
  if (T < tl.t0) return -easeInOut(clamp(T / Math.max(1, tl.t0), 0, 1));
  if (T < tl.t1) { const u = clamp((T - tl.t0) / 5, 0, 1); return -1 + 2 * u * u * (3 - 2 * u); }   // the lunge takes 5 ticks (smoothstep): at most 0.6 of the range in one tick, never a 1-tick jump
  const ue = clamp((tl.t1 - tl.t0) / 5, 0, 1), peak = -1 + 2 * ue * ue * (3 - 2 * ue);   // where the lunge was when the strike poses ended (a short strike never reached +1)
  return peak * (1 - easeInOut(clamp((T - tl.t1) / Math.max(1, tl.total - tl.t1), 0, 1)));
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
// Wrong-ISO-anim guard (render-side; engine/specials.js STYLE still names them): 'kick' is the football PUNT (a ball appears in the kid's hand from nowhere), 'getup_dive' is a lie-down roll,
// 'attack2' is the flat dive tackle (right for dashAttack / sideSpecial / downAir, wrong for a jab) and 'throw' carries the ball (only the projectile special wants it).
const JABLIKE = { jab: 1, jab2: 1, forwardTilt: 1, upTilt: 1, downTilt: 1, pummel: 1, grab: 1, ledgeAttack: 1 }, SWINGLIKE = { forwardSmash: 1, forwardAir: 1, neutralAir: 1, backAir: 1, downSmash: 1 };
function fixVis(slot, vis) {
  let a = vis.a;
  if (a === 'kick') a = 'kick_swing';
  else if (a === 'getup_dive') a = 'attack2';
  if (a === 'attack2' && JABLIKE[slot]) a = 'attack1';
  else if ((a === 'attack2' || a === 'throw') && SWINGLIKE[slot]) a = 'kick_swing';
  else if (a === 'throw' && JABLIKE[slot]) a = 'attack1';
  else if (a === 'ball_raise' || a === 'center_snap') a = 'throw';   // 3-4 frame ball poses: the 7-frame throw has wind-up, release and a ball-free follow-through
  return a === vis.a ? vis : Object.assign({}, vis, { a });
}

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

// respawn platform glide-in (render-only): the platform and the fighter on it descend RESPAWN_DROP u over ~44 ticks; the platform shows RESPAWN_LEAD ticks before the sim puts the fighter on it
const RESPAWN_LEAD = 36, RESPAWN_DROP = 30;
function respawnDrop(clock) { return RESPAWN_DROP * (1 - easeOut(clamp(clock / 44, 0, 1))); }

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

  // the sim publishes the anim name at the END of the step, so on the tick a hit lands the victim is already in hitstun/tumble while anim.name still says idle: trust the state
  if ((f.state === 'hitstun' || f.state === 'tumble') && name !== 'hit' && name !== 'tumble') { P.name = f.state === 'tumble' ? 'tumble' : 'hit'; return poseOf(Object.assign(Object.create(f), { anim: { name: P.name, t: f.stateT || 0, p: 0 } }), pf, kid, tNow); }

  const throwSlot = name === 'throw' && f.move && f.move.slot && f.move.total != null && f.moveT != null ? f.move.slot : null;   // grab throws run the same timeline as any move
  if (name.startsWith('move:') || throwSlot) {
    const slot = throwSlot || name.slice(5);
    const mv = f.move || {};
    let vis = mv.vis ? Object.assign({}, MOVE_VIS[slot] || HINT_VIS[mv.anim] || { a: 'attack1' }, mv.vis) : (MOVE_VIS[slot] || HINT_VIS[mv.anim] || { a: 'attack1' });   // mv.vis = per-kid / per-special-type ISO anim recipe (engine/specials.js)
    vis = fixVis(slot, vis);
    const T = f.moveT != null ? f.moveT : t;
    const startup = mv.startup != null ? mv.startup : 4, hitEnd = mv.hitEnd != null ? mv.hitEnd : startup + 3, total = mv.total != null ? mv.total : hitEnd + 12;
    const fd = vis.back ? -face : face, dir = fd < 0 ? 'W' : 'E';
    P.faceOverride = fd;
    const n = countOf(kid, vis.a, dir);
    const charging = !!(f.chargeHeld && f.charge > 0);
    let c = 0, tlRec = null;   // motion curve: -1 wound back .. +1 lunged .. 0 stance; tlRec = progress through the follow-through (long recoveries only)
    if (vis.a === 'taunt') { set('taunt', 'prog', clamp(T / Math.max(1, total), 0, 0.999)); }
    else {
      const win = STRIKE[vis.a] || [0.2, 0.8];
      const tl = moveTimeline(n, win, startup, hitEnd, total);
      let idx = timelineFrame(tl, T);
      if (charging) idx = Math.max(0, tl.s0 - 1);   // hold the wind-up pose while charging a smash
      set(vis.a, 'idx', idx);
      c = motionCurve(tl, T, charging);
      if (T >= tl.t1 && !charging) tlRec = { n: total - tl.t1, u: clamp((T - tl.t1) / Math.max(1, total - tl.t1), 0, 1) };
    }
    const active = T >= startup && T <= hitEnd;
    const shapeK = clamp(Math.min(T / 3, (total - T) / 4), 0, 1);   // static recipe shape (lean / squash) eases in over 3 ticks and out over the last 4 instead of popping
    P.rot = ((vis.lean ? vis.lean * face : 0) + (vis.rot ? vis.rot * face * (vis.back ? -1 : 1) : 0)) * shapeK;
    if (vis.spin && active) P.rot += face * TAU * clamp((T - startup) / Math.max(1, hitEnd - startup + 1), 0, 1);
    if (vis.sy) P.sy = 1 + (vis.sy - 1) * shapeK;
    if (vis.sx) P.sx = 1 + (vis.sx - 1) * shapeK;
    if (vis.stretch) { P.sy = 1 + (vis.stretch - 1) * shapeK; P.sx = 1 + (1 / vis.stretch + 0.04 - 1) * shapeK; }
    if (vis.burst) { P.burst = active ? 1 : 0; P.sx = 1 + 0.06 * Math.sin(T * 0.9); }
    if (vis.a === 'attack2' && (slot === 'dashAttack' || slot === 'sideSpecial') && active) P.ghost = 1;   // rush afterimages
    if (slot === 'upSpecial' && active) P.ghost = 1;
    if (!f.grounded && !vis.rot && !vis.spin) P.rot += tilt * 0.6;
    // wind-up / lunge / follow-through (render-only body motion driven by c): lean back + crouch + step back, then lunge forward + stretch, then ease home
    if (c !== 0) {
      const heft = clamp(startup / 14, 0.3, 1.3), still = f.grounded && Math.abs(vx) < 1.2 ? 1 : 0.3;
      if (vis.up || vis.stretch) { P.sy *= 1 + (c > 0 ? 0.05 : -0.05) * Math.abs(c) * heft; }
      else if (!vis.rot && !vis.spin) {
        P.rot += c * 0.1 * heft * fd;
        P.ox += c * (c < 0 ? 0.8 : 1.3) * heft * fd * still;
        if (c < 0) { P.sy *= 1 + 0.06 * c * heft; P.sx *= 1 - 0.03 * c * heft; } else { P.sx *= 1 + 0.06 * c * heft; P.sy *= 1 - 0.03 * c * heft; }
      }
    }
    if (tlRec != null && tlRec.n > 10 && !vis.rot && !vis.spin) { const ur = tlRec.u, dip = Math.sin(Math.PI * clamp(ur * 1.15, 0, 1)); P.sy *= 1 - 0.04 * dip * clamp(startup / 14, 0.4, 1.2); P.sx *= 1 + 0.025 * dip; }   // endlag settle (weight dips, then rises) over the follow-through
    if (vis.tint) { P.tint = vis.tint; P.tintA = vis.tintA != null ? vis.tintA : 0.25; }
    P.charging = charging;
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
    case 'ledgeclimb': set('getup', 'prog', 0.4 + 0.6 * clamp(A.p != null && A.p > 0 ? p : t / 30, 0, 0.999)); break;   // getup frames 2..4 (crouch -> stand): frame 0 is lying flat, never shown on a ledge climb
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
    case 'rebirth': set('idle', 'tick', t); P.oy = 0.3 * Math.sin(tNow * 0.08) + respawnDrop(RESPAWN_LEAD + pf.stateAge); P.sy = 1 + 0.01 * Math.sin(tNow * 0.1); break;
    default: set('idle', 'tick', t);
  }
  if (pf.resid && name !== 'tumble') P.rot += pf.resid;   // the tumble's spin eases out instead of snapping to upright on the tech / getup frame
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
function dustColor(stage) { return (stage && stage.theme && stage.theme.dust) || (stage && stage.theme && stage.theme.kind === 'snowfort' ? '#f8fbfb' : '#f4f2f0'); }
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
        const col = e.projectile ? '#ffb04a' : power < 1.35 ? '#ffffff' : '#ffe14d';   // Melee: white / yellow flash, not the player colour (the swoosh already carries that)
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
        R.view.hold = 9;   // KO beat: the camera holds still for ~9 ticks (the world keeps running; render-only) so the star-out reads before the framing re-targets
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
    else { if (pf.spin) { let r = pf.spin % TAU; if (r > Math.PI) r -= TAU; else if (r < -Math.PI) r += TAU; pf.resid = r; pf.spin = 0; } if (pf.resid) { pf.resid *= 0.62; if (Math.abs(pf.resid) < 0.01) pf.resid = 0; } }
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
  drawHelmet(ctx, x, y, hpx * 0.7, flip);   // stand-in body = the ISO football helmet icon (only while a kid sprite is missing)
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
  drawShadow(ctx, view.sx(cx), view.sy(surf.y) + 1, Math.max(4, hw * ppu * 2), Math.max(2, 1.1 * ppu * k + 1), 0.34 * k);   // ISO fx68 shadow oval
}
function drawRespawnPlatform(ctx, view, f, tNow, clock, fade) {
  // no ISO platform art exists: the plate is the ISO shadow oval + the ISO yellow dashed ring, with ISO dotted rings in the player colour.
  // It glides down onto the respawn point (respawnDrop(clock)) and fades in; it appears RESPAWN_LEAD ticks BEFORE the fighter (drawFighters passes the dead fighter's countdown).
  const ppu = view.pxPerU, col = colorOf(f), x = view.sx(f.x), y = view.sy(f.y - 0.5 + respawnDrop(clock)), pulse = 0.5 + 0.5 * Math.sin(tNow * 0.15);
  const rx = 8.5 * ppu, ry = 1.9 * ppu;
  ctx.save(); ctx.globalAlpha *= fade == null ? 1 : fade;
  drawShadow(ctx, x, y + 0.7 * ppu, rx * 2.1, ry * 2.4, 0.5);
  drawRingDash(ctx, x, y + 0.4 * ppu, rx * 2, ry * 2.4, 0.95);
  drawRing(ctx, x, y + 0.3 * ppu, rx * 1.55, ry * 1.8, col, 0.55 + 0.4 * pulse);
  drawRing(ctx, x, y - 5 * ppu, 12.4 * ppu, 16 * ppu, col, 0.55 + 0.3 * pulse);   // halo around the fighter
  ctx.restore();
}
function drawLedgeHighlight(ctx, view, f, tNow) {
  const l = f.ledge; if (!l || l.x == null) return;
  const ppu = view.pxPerU, x = view.sx(l.x), y = view.sy(l.y), col = colorOf(f), pulse = 0.5 + 0.5 * Math.sin(tNow * 0.2);
  const d = (2.8 + 1.0 * pulse) * 2 * ppu;
  drawRing(ctx, x, y, d, d, col, 0.7 + 0.3 * pulse);
  drawStar(ctx, x, y, 2.4 * ppu, '#ffffff', tNow * 0.06, 0.6 + 0.4 * pulse);   // ISO star glint on the ledge
}
function drawShield(ctx, view, f, pf, tNow) {
  // the bubble is the ISO dotted ring (outer + inner) in the player colour (red when low); the old radial-gradient fill was removed (no ISO equivalent)
  const ppu = view.pxPerU, col = colorOf(f), hp = clamp(f.shield != null ? f.shield : 1, 0, 1);
  const r = shieldRadiusU(f) * ppu, cx = view.sx(f.x), cy = view.sy(f.y + (f.height || 9.2) * 0.52);
  const low = hp < 0.28, blink = low && tNow % 6 < 3;
  const stun = f.state === 'shieldstun' || (f.anim && f.anim.name === 'shieldstun');
  const hpCol = hp > 0.5 ? mix('#8dffb0', '#ffe14d', (1 - hp) / 0.5) : mix('#ffe14d', '#ff4a4a', (0.5 - hp) / 0.5);   // Melee: the bubble shows shield health (green -> yellow -> red)
  const base = blink ? '#ff4a4a' : mix(col, hpCol.startsWith('#') ? hpCol : rgbHex(hpCol), 0.78), flash = pf.shieldFlash > 0;
  const a = clamp(0.55 + 0.35 * hp + (stun ? (tNow % 4 < 2 ? 0.1 : -0.1) : 0) + (flash ? 0.3 : 0), 0.3, 1);
  drawRing(ctx, cx, cy, r * 2, r * 2, flash ? '#ffffff' : base, a);
  drawRing(ctx, cx, cy, r * 1.56, r * 1.56, lighten(base, 0.55), a * 0.55);
}
function drawStars(ctx, view, f, tNow) {
  // dizzy stars: three ISO yellow stars orbiting the head
  const ppu = view.pxPerU, cx = view.sx(f.x), cy = view.sy(f.y + (f.height || 9.2) + 1.2);
  for (let i = 0; i < 3; i++) {
    const a = tNow * 0.14 + (i * TAU) / 3, x = cx + Math.cos(a) * 3.6 * ppu, y = cy + Math.sin(a) * 1.1 * ppu;
    drawStar(ctx, x, y, 2.3 * ppu, '#ffffff', 0, 1, true);
  }
}
function drawBurstRing(ctx, view, f, tNow) {
  const m = f.move; if (!m) return;
  const ppu = view.pxPerU, T = f.moveT || 0, k = clamp((T - (m.startup || 0)) / Math.max(1, (m.hitEnd || 10) - (m.startup || 0) + 4), 0, 1);
  const r0 = ((m.boxes && m.boxes[0] && m.boxes[0].r) || 8) * (f.height || 9.2) / 9.2;
  const x = view.sx(f.x), y = view.sy(f.y + (f.height || 9.2) * 0.5);
  const d1 = 2 * r0 * ppu * (0.5 + 0.7 * k), d2 = 2 * r0 * ppu * (0.4 + 0.5 * k);
  drawRing(ctx, x, y, d1, d1, '#ffffff', 0.9 * (1 - k));            // ISO dotted rings
  drawRing(ctx, x, y, d2, d2, colorOf(f), 0.7 * (1 - k));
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
  if (f.state === 'rebirth') alpha = 0.92 * clamp((pf.stateAge + 1) / 10, 0, 1);   // fades in on the platform (was one frame at 0.92)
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
  // POSE CROSSFADE (render-only): whenever the drawn sprite frame changes, the previous frame is drawn under it and dissolves over ~2.5 ticks (4 on the way out of a move, 1.5 into a hit),
  // so a pose change reads as motion, not a cut. Skipped for a mirror flip (a turn is instant), a different kid, or a pose that has not been drawn for 3 ticks (respawn, first frame).
  const cur = { fi: fr.frameIdx, flip: fr.flip, ox: P.ox + jx, oy: P.oy + jy, rot: P.rot, sx: sxk, sy: syk, al: alpha, mv: P.name.startsWith('move:'), kid };
  let xf = pf.xf;
  if (!xf || xf.kid !== kid) xf = pf.xf = { cur, from: null, t0: 0, d: 2.5, seen: R.vt, kid };
  else if (cur.fi !== xf.cur.fi || cur.flip !== xf.cur.flip) {
    // GATE-VISUAL: a crossfade only runs when the pose change would otherwise POP by more than POP_MIN of the body height (popFrac below); small changes just cut cleanly (no ghost layer),
    // and the fades are shorter (hit 1.2, out of a move 3, other 2 ticks; was 1.5 / 4 / 2.5) so the second exposure is gone before it reads as a smear.
    if (R.vt - xf.seen < 3 && cur.flip === xf.cur.flip && f.state !== 'rebirth' && !(P.alpha < 1) && popFrac(kid, xf.cur, cur) > POP_MIN) {
      xf.from = xf.cur; xf.t0 = R.vt;
      xf.d = P.name === 'hit' || P.name === 'tumble' ? 1.2 : (xf.cur.mv && !cur.mv ? 3 : 2);
    } else xf.from = null;
  }
  xf.cur = cur; xf.seen = R.vt;
  let kf = 1;
  if (xf.from) {
    kf = clamp((R.vt - xf.t0) / xf.d, 0, 1);
    if (kf >= 1) xf.from = null;
    else {
      const o = xf.from;
      drawSprite(ctx, kid, canvas, o.fi, Math.round(view.sx(f.x + o.ox)), Math.round(view.sy(f.y + o.oy) - lift * ppu), { flip: o.flip, scale, alpha: o.al * (1 - kf), rot: o.rot, sx: o.sx, sy: o.sy, smooth });
      opts.alpha = alpha * clamp(0.35 + kf, 0, 1);
    }
  }
  pf.xfK = kf;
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

// how far the drawn silhouette jumps between two poses, as a fraction of the body height: the largest edge move (left / right / top / bottom of the frame rect, sprite px, relative to the feet) plus
// the body offset change (world u / 9.2 u), over the taller frame. Render-only; reads sprite metadata, never sim state.
const POP_MIN = 0.15;
function popFrac(kid, a, b) {
  const fa = (kid.frames && kid.frames[a.fi]) || null, fb = (kid.frames && kid.frames[b.fi]) || null;
  if (!fa || !fb) return 1;
  const H0 = Math.max(1, -fa.oy, -fb.oy, fa.h, fb.h) ;
  const e = Math.max(Math.abs(fa.ox - fb.ox), Math.abs(fa.ox + fa.w - fb.ox - fb.w), Math.abs(fa.oy - fb.oy), Math.abs(fa.oy + fa.h - fb.oy - fb.h)) / H0;
  const d = Math.max(Math.abs((a.ox || 0) - (b.ox || 0)), Math.abs((a.oy || 0) - (b.oy || 0))) / 9.2 + Math.abs((a.rot || 0) - (b.rot || 0)) * 0.5;
  return e + d;
}
function drawSlash(ctx, R, view, f, pf, tNow) {
  const m = f.move; if (!m) return;
  const cur = slashBoxes(f);
  if (!cur) return;
  const ppu = view.pxPerU, col = colorOf(f), face = f.face < 0 ? -1 : 1;
  const age = clamp(((f.moveT || 0) - m.startup) / Math.max(1, m.hitEnd - m.startup + 1), 0, 1);
  const ramp = clamp(((f.moveT || 0) - m.startup + 1) / 3, 0.25, 1);   // swoosh grows / fades in over 3 ticks instead of appearing fully formed on the hitbox tick
  const fade = (1 - age * 0.55) * ramp * (f.hitlag > 0 ? 0.35 : 1);       // and it no longer paints over the victim during hitlag
  const h = f.height || 9.2, c0x = view.sx(f.x), c0y = view.sy(f.y + h * 0.5);
  for (let i = 0; i < cur.length; i++) {
    const b = cur[i], bx = view.sx(b.x), by = view.sy(b.y), r = b.r * ppu;
    const dx = bx - c0x, dy = by - c0y, d = Math.hypot(dx, dy);
    // swoosh: three ISO whoosh crescents along the arc around the body (leading edge at the box, tail fading), tangent to the arc.
    // (the hit-area disc gradient and the stroked arcs were removed: no ISO equivalent)
    const arcR = Math.max(d, r * 0.9) + r * 0.22;
    const head = d > r * 0.45 ? Math.atan2(dy, dx) : (face > 0 ? -0.35 : Math.PI + 0.35);
    const sw = (0.7 + 1.25 * (0.3 + 0.7 * age)) * (m.kind === 'aerial' && d < r * 0.45 ? 1.6 : 1);
    for (let k = 2; k >= 0; k--) {
      const a = head - face * sw * 0.5 * k, q = 1 - k * 0.3;
      drawSwoosh(ctx, c0x + Math.cos(a) * arcR, c0y + Math.sin(a) * arcR, Math.max(10, r * 1.7 * (0.55 + 0.45 * ramp)), a + face * Math.PI / 2, k === 0 ? (b.sweet ? '#ffe14d' : null) : (b.sweet ? '#ffe14d' : col), fade * q, 1.7, face < 0);
    }
    drawStar(ctx, c0x + Math.cos(head) * arcR, c0y + Math.sin(head) * arcR, Math.max(5, r * 0.5), b.sweet ? '#ffe14d' : '#ffffff', 0, 0.85 * fade);   // ISO star at the tip
  }
}

function drawFighters(ctx, R, battle, view, tNow) {
  const fs = battle.fighters || [];
  const order = [];
  for (let i = 0; i < fs.length; i++) { const f = fs[i]; if (f && !f.dead && !f.out && isFinite(f.x) && isFinite(f.y)) order.push(f); }
  const weight = (f) => (f.state === 'rebirth' ? -1 : (f.state === 'attack' || f.state === 'aerial' || f.state === 'special' || (f.anim && String(f.anim.name).startsWith('move:'))) ? 1 : 0);
  order.sort((a, b) => weight(a) - weight(b) || (a.idx || 0) - (b.idx || 0));
  // the respawn plate shows (and glides in) RESPAWN_LEAD ticks before a KO'd fighter returns; the sim publishes the countdown as respawnT
  const rsp = battle.stage && battle.stage.respawn;
  if (rsp) for (const f of fs) {
    if (!f || !f.dead || f.out || !(f.respawnT > 0 && f.respawnT <= RESPAWN_LEAD)) continue;
    const g = Object.create(f); g.x = rsp.x; g.y = rsp.y;
    guard(R, 'respawn', () => drawRespawnPlatform(ctx, view, g, tNow, RESPAWN_LEAD - f.respawnT, clamp((RESPAWN_LEAD - f.respawnT) / 12, 0, 1)));
  }
  // shadows + respawn plates (behind everything)
  for (const f of order) {
    guard(R, 'shadow', () => shadowFor(ctx, R, battle, view, f));
    if (f.state === 'rebirth') guard(R, 'respawn', () => drawRespawnPlatform(ctx, view, f, tNow, RESPAWN_LEAD + getPF(R, f).stateAge, 1));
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
  // projectiles are the ISO football in flight (kid-stuff costume69 side-view ball frames) with ISO shadow and a player-colour silhouette trail
  const ps = battle.projectiles || [];
  const ppu = view.pxPerU;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (!p || !isFinite(p.x) || !isFinite(p.y)) continue;
    const r = (p.r || 2.2), len = Math.max(2.6, r * 2.5) * ppu;
    const vx = p.vx || 0, vy = p.vy || 0, ang = Math.atan2(-vy, vx || (p.face || 1) * 0.001);
    const owner = fighterBySlot(battle, p.owner != null ? p.owner : p.slot) || fighterOf(battle, p.ownerIdx), oc = owner ? colorOf(owner) : '#ffb04a';
    const x = view.sx(p.x), y = view.sy(p.y), step = ((tNow / 3) | 0) + i;
    const sf = surfaceBelow(battle.stage, battle.t || 0, p.x, p.y);
    if (sf) drawShadow(ctx, x, view.sy(sf.y) + 1, len * 0.8, Math.max(2, 0.8 * ppu), 0.25);
    for (let k = 3; k >= 1; k--) drawBall(ctx, step + k, x - vx * k * 2.2 * ppu, y + vy * k * 2.2 * ppu, len * 0.92, ang, 0.12 * (4 - k), oc);
    drawBall(ctx, step, x, y, len * 1.16, ang, 0.85, oc);   // player-colour outline (silhouette behind)
    drawBall(ctx, step, x, y, len, ang, 1);
  }
}

function drawTags(ctx, view, R, battle) {
  const fs = battle.fighters || [], sc = clamp(view.h / 720, 0.6, 2);
  for (const f of fs) {
    if (!f || f.dead || f.out) continue;
    const x = view.sx(f.x), y = view.sy(f.y + (f.height || 9.2)) - 10 * sc - (f.state === 'rebirth' ? 6 * sc : 0);
    if (x < -30 || x > view.w + 30 || y < -30 || y > view.h + 30) continue;
    const col = colorOf(f), label = f.controller === 'cpu' ? 'CPU' : PNAME[(f.slot || 0) % 4];
    // ISO name tag: the label in the ISO bysui font (player colour, black outline) over the ISO up-arrow cursor turned to point down at the fighter (player colour)
    drawArrow(ctx, x, y + 4 * sc, Math.PI / 2, 14 * sc, col, false);
    isoText(ctx, label, x, y - 12 * sc, 21 * sc, '#ffffff', { stroke: 0.14, shadow: false });
  }
}

// ================================================================ HUD
// all canvas text uses the ISO's own fonts (assets/ui/fonts, loaded by hudart.ensureFonts); nothing is drawn until they are loaded, so no system font ever shows.
// family: FONT.big (38 px line, the big headline charset) / FONT.mid / FONT.ui / FONT.body
function isoText(ctx, str, x, y, size, fill, opts = {}) {
  if (!fontsReady()) return;
  ctx.save();
  ctx.textAlign = opts.align || 'center'; ctx.textBaseline = opts.base || 'middle'; ctx.lineJoin = 'round';
  ctx.font = `${Math.round(size)}px ${opts.font || FONT.ui}`;
  ctx.fillStyle = fill; ctx.fillText(str, x, y);
  ctx.restore();
}
function bigText(ctx, str, x, y, size, fill, opts = {}) { isoText(ctx, str, x, y, size, fill, Object.assign({ font: FONT.big }, opts)); }
function textW(ctx, str, size, font) { ctx.save(); ctx.font = `${Math.round(size)}px ${font || FONT.big}`; const w = ctx.measureText(str).width; ctx.restore(); return w; }
const PCT_STOPS = [[0, [255, 255, 255]], [35, [255, 244, 150]], [70, [255, 200, 60]], [110, [255, 120, 40]], [150, [255, 70, 50]], [200, [255, 52, 56]], [300, [255, 80, 100]]];
function pctColor(p) {
  if (p <= 0) return 'rgb(255,255,255)';
  for (let i = 1; i < PCT_STOPS.length; i++) {
    if (p <= PCT_STOPS[i][0]) { const a = PCT_STOPS[i - 1], b = PCT_STOPS[i], k = (p - a[0]) / (b[0] - a[0]); return `rgb(${Math.round(lerp(a[1][0], b[1][0], k))},${Math.round(lerp(a[1][1], b[1][1], k))},${Math.round(lerp(a[1][2], b[1][2], k))})`; }
  }
  return 'rgb(255,80,100)';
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
  if (dim && 'filter' in ctx) ctx.filter = 'brightness(' + (1 - dim) + ')';   // KO / out: plain brightness filter, no painted dim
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
  ctx.restore();
}
function drawHUD(ctx, R, battle, w, h) {
  const fs = battle.fighters || [], n = fs.length;
  if (!n) return;
  const s = clamp(Math.min(w / 1280, h / 720), 0.55, 2);
  // on a touch screen the on-screen pad (left) and buttons (right) cover the bottom corners: pull the plates into the middle 52% of the width
  const touch = typeof document !== 'undefined' && document.body && document.body.dataset && document.body.dataset.touch === '1';
  const span = touch ? w * 0.52 : w, left = (w - span) / 2;
  const pw = Math.min(214 * s, (span - 20) / n - 8), ph = 104 * s, y0 = h - ph - 12 * s;
  for (let i = 0; i < n; i++) {
    const f = fs[i], pf = getPF(R, f), col = colorOf(f);
    const cx = left + (span * (i + 0.5)) / n, x0 = cx - pw / 2;
    const out = !!f.out, ko = !!f.dead && !out;
    const shx = pf.hudShake ? Math.sin(R.frame * 2.1) * 3 * s * pf.hudShake : 0;
    ctx.save();
    ctx.translate(shx, 0);
    ctx.globalAlpha = out ? 0.5 : 1;
    // plate: the ISO scoreboard frame (assets/football/scoreboard.png) cut 3x3; its blue footer strip is palette-swapped to the player colour
    const k = 1.3 * s, pm = plateMetrics(k), dt = y0 + pm.top, db = y0 + ph - pm.bottom, dh = db - dt;
    drawPlate(ctx, x0, y0, pw, ph, k, col);
    // footer strip: tag + name in the ISO bysui font
    const tag = f.controller === 'cpu' ? 'CPU' : PNAME[(f.slot || 0) % 4], fy = y0 + ph - pm.bottom / 2 - 1 * s;
    const tw = textW(ctx, tag, 21 * s, FONT.ui) + 8 * s;
    isoText(ctx, tag, x0 + 12 * s, fy, 21 * s, '#ffffff', { align: 'left', font: FONT.ui, stroke: 0.2, shadow: false });
    const nm = String(f.name || f.kidId || '').slice(0, 13);
    isoText(ctx, nm, x0 + 12 * s + tw, fy, 21 * s, '#ffffff', { align: 'left', font: FONT.ui, stroke: 0.2, shadow: false });
    // portrait + ISO ring (assets/football/ring.png) tinted to the player colour
    const pr = 28 * s, pcx = x0 + pm.side + 6 * s + pr, pcy = dt + dh * 0.5;
    drawPortrait(ctx, R, f, pcx, pcy, pr, out ? 0.6 : ko ? 0.4 : 0);
    drawHudRing(ctx, pcx, pcy, pr + 3 * s, col);
    // percent
    const rx = x0 + pw - 12 * s, base = dt + dh * 0.5 + 14 * s;
    if (out) {
      bigText(ctx, 'OUT', rx - 40 * s, base - 14 * s, 34 * s, '#9aa0aa');
    } else {
      const pct = Math.max(0, f.pct || 0), ip = Math.floor(pct), tenth = Math.floor((pct - ip) * 10);
      const bounce = pf.bounce, sizeBase = 46 * s * (1 + 0.34 * bounce + (bounce > 0.4 ? 0.05 * Math.sin(R.frame * 1.5) : 0));
      const colr = pctColor(pct), txt = String(ip);
      // GATE-VISUAL: on a narrow (phone, 3-4 players) plate the tenth digit is dropped and the whole number gets 12% larger, so the percent reads at arm's length
      const cssK = ctx.canvas && ctx.canvas.clientWidth ? ctx.canvas.clientWidth / w : 1;   // the canvas is CSS-scaled on a phone (1280 px backing store shown at 844 px): judge the plate by the pixels the player sees
      const narrow = pw * cssK < 125, decS = narrow ? '' : '.' + tenth;
      const sizeB = narrow ? sizeBase * 1.12 : sizeBase;
      const wInt = textW(ctx, txt, sizeB), wDec = decS ? textW(ctx, decS, sizeB * 0.42) : 0, wPct = textW(ctx, '%', sizeB * 0.5);
      const totalW = wInt + wDec + wPct;
      let px = rx - totalW;
      const by = base - 14 * s - bounce * 6 * s;
      bigText(ctx, txt, px, by, sizeB, colr, { align: 'left', base: 'middle', stroke: 0.15 });
      if (decS) bigText(ctx, decS, px + wInt, by + sizeB * 0.2, sizeB * 0.42, colr, { align: 'left', stroke: 0.2 });
      bigText(ctx, '%', px + wInt + wDec, by + sizeB * 0.2, sizeB * 0.5, '#ffffff', { align: 'left', stroke: 0.2 });
    }
    // stocks
    const stk = Math.max(0, f.stocks | 0), sy0 = db - 11 * s, sx0 = pcx + pr + 10 * s, ir = 7.2 * s;
    if (!out) {
      if (stk <= 5) {
        for (let k = 0; k < stk; k++) {
          const ix = sx0 + k * (ir * 2.35) + ir;
          drawPortrait(ctx, R, f, ix, sy0, ir, 0);
          drawHudRing(ctx, ix, sy0, ir + 1.5 * s, col);
        }
        if (pf.stockPop > 0) {   // the stock just lost pops and fades (ISO ring, white)
          const k = 1 - pf.stockPop / 40, ix = sx0 + stk * (ir * 2.35) + ir;
          drawHudRing(ctx, ix, sy0 - k * 10 * s, ir * (1 + k * 0.8) + 1.5 * s, '#ffffff', 1 - k);
        }
      } else {
        drawPortrait(ctx, R, f, sx0 + ir, sy0, ir, 0);
        drawHudRing(ctx, sx0 + ir, sy0, ir + 1.5 * s, col);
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
    drawPlate(ctx, w / 2 - tw / 2, 10 * s, tw, th, 1.1 * s, null, false);   // ISO scoreboard plate (no footer)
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
    ctx.translate(L.px, L.py);
    // ISO yellow up-arrow cursor (assets/ui/cursors/moveUpYellow.png) turned toward the fighter, then the ISO portrait icon inside an ISO ring tinted to the player colour
    drawArrow(ctx, Math.cos(L.ang) * (r + 12 * s * L.scale), Math.sin(L.ang) * (r + 12 * s * L.scale), L.ang, 30 * s * L.scale, null, true);
    drawPortrait(ctx, R, f, 0, 0, r, 0, 'icon');
    drawHudRing(ctx, 0, 0, r + 3 * s, col);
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
    // (the old code-drawn sunburst rays are removed: the ISO has no text-free burst sprite for them)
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
    bigText(ctx, 'PAUSED', w / 2, h / 2, 76 * s, '#ffffff', { stroke: 0.1 });
  }
}

// ================================================================ render interpolation (RENDER-SIDE ONLY)
// The sim steps at a fixed 60 Hz; the screen may run at 120 / 144 / 240 Hz. menus/battle.js passes alpha (0..1) = how far the wall clock is between the
// previous and the newest sim state. We keep a small per-fighter / per-projectile record of the last two positions and draw from READ-ONLY proxies
// (Object.create(sim object) with its own x / y); the sim objects are never written, nothing here feeds back into the sim or its hash.
const JUMP = 8;   // u: a one-tick move longer than this is a teleport (respawn, grab snap, ledge snap), never interpolated (real tumbles top out near 6.7 u/tick)
function ipRec(R) { return R.ip || (R.ip = { t: null, fs: [], proj: new WeakMap(), vb: null, alpha: 1 }); }
function ipProxy(rec, key, src) {
  let e = rec.fs[key];
  if (!e || e.src !== src) e = rec.fs[key] = { src, px: src.x, py: src.y, cx: src.x, cy: src.y, st: src.state, dead: !!(src.dead || src.out), prox: Object.create(src) };
  return e;
}
/** record the newest sim positions as "current" (previous current becomes "previous"). Idempotent per battle.t; the battle screen calls it after every step so a 2-step frame is exact. */
export function captureStep(battle) {
  if (!battle || !battle.fighters) return;
  const R = getR(battle), rec = ipRec(R), t = battle.t;
  if (rec.t === t) return;
  rec.t = t;
  const fs = battle.fighters;
  for (let i = 0; i < fs.length; i++) {
    const f = fs[i]; if (!f) continue;
    const e = ipProxy(rec, i, f);
    const gone = !!(f.dead || f.out) || !isFinite(f.x) || !isFinite(f.y);
    e.px = e.cx; e.py = e.cy; e.cx = f.x; e.cy = f.y;
    const d = Math.hypot(e.cx - e.px, e.cy - e.py);
    if (gone || e.dead || d > JUMP || (f.state === 'rebirth') !== (e.st === 'rebirth')) { e.px = e.cx; e.py = e.cy; }   // teleport / respawn / KO: no streak
    e.dead = gone; e.st = f.state;
  }
  const ps = battle.projectiles || [];
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i]; if (!p) continue;
    let e = rec.proj.get(p);
    if (!e) { e = { px: p.x, py: p.y, cx: p.x, cy: p.y, prox: Object.create(p) }; rec.proj.set(p, e); }
    else { e.px = e.cx; e.py = e.cy; e.cx = p.x; e.cy = p.y; if (Math.hypot(e.cx - e.px, e.cy - e.py) > JUMP) { e.px = e.cx; e.py = e.cy; } }
  }
}
/** a read-only "view of the battle" whose fighters / projectiles sit at the interpolated positions (alpha 1 = the real battle) */
function interpBattle(R, battle, alpha) {
  const rec = ipRec(R);
  const a = alpha == null || !(alpha < 1) ? 1 : (alpha < 0 ? 0 : alpha);
  captureStep(battle);
  const fs = battle.fighters || [];
  const out = rec.vbFs || (rec.vbFs = []); out.length = fs.length;
  for (let i = 0; i < fs.length; i++) {
    const f = fs[i]; if (!f) { out[i] = f; continue; }
    const e = ipProxy(rec, i, f), p = e.prox;
    p.x = e.px + (e.cx - e.px) * a; p.y = e.py + (e.cy - e.py) * a;
    p.rvx = e.cx - e.px; p.rvy = e.cy - e.py;     // per-tick velocity from the positions (camera look-ahead)
    out[i] = p;
  }
  const ps = battle.projectiles || [];
  const op = rec.vbPs || (rec.vbPs = []); op.length = ps.length;
  for (let i = 0; i < ps.length; i++) {
    const q = ps[i]; if (!q) { op[i] = q; continue; }
    const e = rec.proj.get(q);
    if (!e) { op[i] = q; continue; }
    e.prox.x = e.px + (e.cx - e.px) * a; e.prox.y = e.py + (e.cy - e.py) * a;
    op[i] = e.prox;
  }
  let vb = rec.vb;
  if (!vb || Object.getPrototypeOf(vb) !== battle) { vb = rec.vb = Object.create(battle); }
  vb.fighters = out; vb.projectiles = op;
  return { vb, a };
}

// ================================================================ main entry
export const renderStats = { last: 0, avg: 0, frames: 0, parts: {} };   // parts = EMA of CPU ms per layer (command issue time)
function timed(name, fn) { const t = performance.now(); fn(); const d = performance.now() - t, p = renderStats.parts; p[name] = p[name] == null ? d : p[name] * 0.9 + d * 0.1; }

export function drawBattle(battle, ctx, w, h, alpha) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ensureFonts(); ensureArt();   // ISO fonts + ISO HUD art (engine/hudart.js); async, text/plates simply wait until loaded
  ctx.clearRect(0, 0, w, h);
  if (!battle || !battle.fighters || !battle.stage || battle.loaded === false) {
    drawLoading(ctx, w, h);   // ISO football-pattern background + the ISO spinning football, no text
    ctx.restore();
    return;
  }
  const R = getR(battle), view = R.view, fx = R.fx;
  // ---- timing: FX/render state advance once per sim tick (when the sim is running) or per wall-clock tick otherwise
  const now = t0 || Date.now();
  let dtWall = R.lastWall ? clamp((now - R.lastWall) / 16.667, 0, 8) : 1;
  R.lastWall = now;
  if (battle.paused) dtWall = 0;
  R.vt += dtWall;   // visual clock in 60 Hz ticks (wall time, frozen while paused): pose crossfades run on it so they stay smooth at any refresh rate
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
  let ib = { vb: battle, a: 1 };
  guard(R, 'interp', () => { ib = interpBattle(R, battle, battle.paused || battle.state !== 'fight' && battle.state !== 'countdown' ? 1 : alpha); });
  const vb = ib.vb;
  guard(R, 'camera', () => timed('camera', () => view.update(vb, w, h, battle.paused ? 0 : dtWall)));
  const sk = fx.shakeMag * (w / 1280);
  view.shx = sk ? (rnd() - 0.5) * 2 * sk : 0; view.shy = sk ? (rnd() - 0.5) * 2 * sk : 0;
  const zoomed = view.zoom >= 1;
  const cam = view.camera();
  const st = battle.stage, bt = (battle.t || 0) - (1 - ib.a);   // fractional tick so moving platforms slide with the interpolated fighters
  // ---- world
  ctx.imageSmoothingEnabled = !zoomed;
  guard(R, 'stage', () => timed('stage', () => {
    if (stagedraw && stagedraw.drawStageBack) {
      try { stagedraw.drawStageBack(ctx, st, cam, bt, w, h); stagedraw.drawStageFront(ctx, st, cam, bt, w, h); }
      catch (e) { if (!R.errors.stagedraw) { R.errors.stagedraw = String(e && e.stack || e); console.warn('[render] stagedraw failed (no non-ISO fallback is drawn): ' + (e && e.message)); } }
    }
  }));
  ctx.imageSmoothingEnabled = !zoomed;
  guard(R, 'fighters', () => timed('fighters', () => drawFighters(ctx, R, vb, view, tNow)));
  guard(R, 'projectiles', () => timed('projectiles', () => drawProjectiles(ctx, R, vb, view, tNow)));
  guard(R, 'fx', () => timed('fx', () => fx.draw(ctx, view)));
  guard(R, 'tags', () => timed('tags', () => drawTags(ctx, view, R, vb)));
  // ---- screen space
  guard(R, 'flash', () => fx.drawScreen(ctx, w, h));
  guard(R, 'indicators', () => timed('indicators', () => drawIndicators(ctx, R, vb, view, w, h)));
  guard(R, 'hud', () => timed('hud', () => drawHUD(ctx, R, battle, w, h)));
  guard(R, 'overlays', () => timed('overlays', () => drawOverlays(ctx, R, battle, w, h)));
  ctx.restore();
  if (t0) { const dt = performance.now() - t0; renderStats.last = dt; renderStats.avg = renderStats.avg ? renderStats.avg * 0.95 + dt * 0.05 : dt; renderStats.frames++; }
}

// pure animation helpers, exported for tools/tests/render.test.mjs (no DOM, no sim access)
export const _anim = { moveTimeline, timelineFrame, motionCurve, fixVis, respawnDrop, STRIKE };
