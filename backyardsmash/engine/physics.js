// engine/physics.js -- side-view 2D platform-fighter physics + Melee combat math.   PURE: no DOM, no imports.
// Owner: PHYSICS agent.  Spec: build/CONTRACT-2D.md section 4.  Tests: tools/tests/physics.test.mjs.
//
// ============================================================================================================
// CONVENTIONS
//   x right, y UP.  Units "u"; velocities u/tick; 60 ticks/s.  Fighter position (f.x, f.y) = FEET, centred.
//   Fighter-like object (only these fields are read/written):
//     f.x f.y f.vx f.vy          position / velocity (written by moveAir / moveGround)
//     f.height (default 9.2)     body height.  f.halfW (default 0.36*height) body half width.   f.crouch  (hurtRect only)
//   Collision body = the box [x-halfW, x+halfW] x [y, y+height] (crouching does NOT change it: no standing up into ceilings),
//   except the LOWER 30% of the body narrows to a point at the feet (like Melee's diamond ECB). Effect: when you fall onto a
//   block corner with your centre outside the block, you slide off the corner smoothly instead of snapping.
//   Support (standing / landing) is decided by the CENTRE x: you stand on a surface while x0 <= f.x <= x1 (inclusive).
//   Time: `t` = the battle tick being simulated (battle.t BEFORE you increment it for this step).  Fighter state at the START
//   of the call is consistent with platRect(plat, t); at the END of the call it is consistent with platRect(plat, t+1), which is
//   what render draws once battle.t has been incremented. If you increment first the error is <= 1 tick of platform motion.
//   Platform positions are always taken from exact platRect() values (no accumulated drift when carrying).
//   All functions are deterministic (no Math.random, no Date).
//   Integration-order hint (parity): apply the jump velocity, MOVE with moveAir, THEN apply gravity. With the contract defaults (g 0.095,
//   fullHopV 2.3) that gives a 29.0 u full hop in 25 ticks; applying gravity before the move gives 26.7 u (< the 27 u parity floor).
//   moveAir/moveGround write f.vx = 0 on a wall hit and f.vy = 0 on a ceiling/landing: copy the velocity you need (res.impactVx/Vy has it).
//
// SHAPES
//   (imports only ./dmath.js: deterministic sin/cos/hypot, identical in every JS engine, for online lockstep play)
//   Stage   = CONTRACT-2D section 3.  Used: solids[{id,x0,x1,top,bottom,ledgeL,ledgeR}], plats[{id,x0,x1,y,move?}], blast{l,r,t,b}.
//   Surface = { kind:'solid'|'plat', id, y, x0, x1, vx, vy, ledgeL?, ledgeR? }   y = standing height; vx,vy = per-tick platform velocity
//             (0 for solids); ledgeL/ledgeR only on solids.  A fresh plain object every call (safe to store in f.surf).
//   Ledge   = { id:'<solidId>:L'|'<solidId>:R', x, y, side:'L'|'R', solid:<the stage solid object>, solidId }
//             side 'L' = the top-LEFT corner (x0,top) (hang on the left of the block, face +1); 'R' = top-right (face -1).
//
// ============================================================================================================
// EXPORTS
//
// Constants: FPS=60, GROUND_EPS=0.01, KB_DECAY=0.051, DI_MAX_DEG=18, SDI_DIST=6, TECH_WINDOW=20,
//   LEDGE = { catchFrames:7, intangible:30, maxHang:300, regrabLock:30,
//             hangDx:2.5,      hangPos x offset from the corner, outward (so a hanging body overlaps the wall by halfW-2.5, harmless;
//                              moveAir pushes the body flush out on the first tick after a drop)
//             hangDy:0.95,     hangPos y = corner.y - f.height*hangDy   (head ends 5% of the height above the corner)
//             headFrac:0.85,   the grab test point is the head point (f.x, f.y + f.height*headFrac)
//             reachOut:14,     head point must be 0..14 u OUTSIDE the corner horizontally (x on the open side, never inside)
//             reachBelow:5,    ... and between 5 u below and
//             reachAbove:9     ... 9 u above the corner height.   (=> feet 12.8 u below .. 1.2 u above the corner for a 9.2 kid) }
//   SHIELD = { max:60, decay:0.28, regen:0.07, powerWindow:3, minFrac:0.22 }   (decay/regen are hp per tick; 60/0.28 = 214 ticks = 3.57 s)
//
// --- combat math (Melee) -------------------------------------------------------------------------------------
// knockback({percentAfter, damage, weight, bkb, kbg, setKnockback}) -> kb
//     Melee: kb = ((((p/10 + p*d/20) * 200/(w+100) * 1.4) + 18) * kbg/100) + bkb, p = victim percent AFTER the hit (already
//     includes `damage`).  weight 100 -> factor 1.  setKnockback>0 (fixed-KB moves): the percent term is replaced by (S/2 + 1)
//     [INFERRED, approximate]; no percent growth.  Missing numbers default: weight 100, bkb 0, kbg 100, damage 0.
//     Worked numbers (see tests): d=17 kbg=100 bkb=30 w=100: victim 100% before the hit (p=117) -> kb 203.6 -> 6.11 u/tick;
//     victim 0% before (p=17) -> kb 70.6 -> 2.12 u/tick.
// launchSpeed(kb) -> kb*0.03 (u/tick).         hitstunFrames(kb) -> floor(kb*0.4).
// hitlagFrames(damage, {electric,crouchCancel}={}) -> floor(floor(floor(d/3+3)*(electric?1.5:1))*(crouchCancel?0.67:1)), capped at 20.
// launchAngle({angle, kb, grounded}) -> degrees.  angle 361 (Sakurai) -> grounded ? (kb<32.1 ? 0 : 44) : 45; any other angle unchanged.
// launchVector({speed, angleDeg, attackerFace, reverse}) -> {vx,vy}: vx = cos(a)*speed*attackerFace, vy = sin(a)*speed (y up).
//     angles 90<a<270 therefore point BACKWARD relative to the attacker.  `reverse` is accepted and IGNORED (the contract says
//     use attackerFace; bair etc. already carry their own angle).  attackerFace defaults to +1.
// applyDI({vx,vy}, stickX, stickY /*y UP*/) -> {vx,vy}: rotates the launch vector by up to 18 deg toward the side of the stick,
//     angle = 18deg * clamp(cross(launchDir, stick), -1, 1)  (perpendicular component: stick parallel to the launch = no change,
//     stick perpendicular = full 18 deg).  Speed preserved.  |stick| < 0.2 or |v| ~ 0 -> returned unchanged.
// sdiOffset(stickX, stickY /*y UP*/, flicked) -> {dx,dy}: 6 u along the stick direction when `flicked`, else {0,0}.  |stick|<0.2 -> 0.
// shieldStunFrames(damage) -> floor(damage*0.45+2) [inferred];   shieldPushback(damage) -> initial u/tick slide of the shielder away
//     from the attacker = min(1.6, 0.28+0.07*damage) (decay with traction);   shieldDamage(damage) -> damage*1.0;
// shieldRadius(shield01, attrs) -> bubble radius u = max(1.4, attrs.height(9.2)*0.62*(0.22+0.78*clamp(shield01,0,1))).
//
// --- stage queries --------------------------------------------------------------------------------------------
// platRect(plat, t) -> {x0,x1,y,vx,vy}  identical math to stagedata.platRect (re-implemented so physics.js has no imports).
// surfaceAt(stage, t, x, y, {tol=0.5, ignorePlatId=null}) -> Surface|null
//     Standing surface for a fighter whose FEET are at (x,y): a solid top or plat top with x0<=x<=x1 and |y - surface.y| <= tol.
//     Nearest in y wins; ties (adjacent flush solids) -> the one with the larger margin to its edges.  Plats are evaluated at tick t.
// surfaceBelow(stage, t, x, y, {maxDrop=Infinity, ignorePlatId=null}) -> Surface|null    (EXTRA) highest surface with y_s <= y+0.01
//     directly under x (for drop shadows / AI).
// moveAir(f, stage, t, {dropThroughPlat=false}) -> res
//     ONE tick of f.x += f.vx, f.y += f.vy with continuous swept collision. Sub-steps of <= 2 u (max 24); each sub-step sweeps X
//     then Y analytically, so even 40 u/tick cannot tunnel.
//       * solid tops : land when the feet cross the top moving down (or resting) with the CENTRE x in [x0,x1].
//       * solid sides: walls. f.x ends flush (f.x = x0 - halfW or x1 + halfW), f.vx = 0, res.hitWall set.
//       * solid undersides: ceiling. f.y = bottom - height, f.vy = 0, res.hitCeil.
//       * plat tops  : land only if the feet were at/above the top at the start of the sub-step and are at/below the top at its end
//                      (relative to the platform's own motion), not dropThrough. Pass through from below and from the sides.
//                      dropThroughPlat===true ignores ALL plats this tick; a plat id (string/number) ignores only that platform.
//                      Sim hint: hold the flag >= 8 ticks / until the feet are 1.5 u below the plat top, and give vy <= -0.3.
//       * on landing: f.y = surface.y exactly, f.vy = 0 (vx kept: wavedash slide). Remaining sub-steps keep sliding in x only.
//         Landing on a moving plat: f.y snaps to the plat top at t+1 and f.x is carried for the rest of the tick.
//         NOTE a fighter resting exactly on a top with vy<=0 also reports `landed` (call moveGround while grounded, not moveAir).
//       * fighters that start the call overlapping a solid (SDI, ledge hang position, respawn, teleport) are depenetrated first by the
//         cheapest exit: out left/right, up (only if the centre is over the top -> counts as a landing when vy<=0), or down.
//     res = { landed:Surface|null, hitWall:-1|0|1 (-1: wall on the fighter's LEFT, +1: on the RIGHT), wallSide (same value),
//             hitCeil:bool, impactVx, impactVy (velocity component removed by the collision, signed as it was; 0 if none),
//             bounceVx, bounceVy (= -impact*0.8: ready-made reflection for wall/ceiling/floor bounces; 0 if none),
//             wallSolid, ceilSolid (the stage solid objects or null), pushed (-1|0|1 depenetration direction), moved:{dx,dy} }
// moveGround(f, stage, t, surf) -> res
//     ONE tick of walking/sliding on `surf` (the Surface you stored in f.surf; if null/stale it is looked up under the feet).
//     Moves f.x by f.vx PLUS the platform carry (exact platRect(t+1)-platRect(t) displacement; f.y snaps to the platform: never drifts,
//     never squashes -- a platform that rises into a ceiling pushes the fighter out by the cheapest exit instead of crushing).
//     Solid walls (any solid whose y range overlaps the body, i.e. taller than the surface by > GROUND_EPS) stop the fighter flush
//     with the wall: f.vx = 0, res.hitWall = -1|+1.  Then support is re-evaluated at the new x: still on the surface, or an
//     adjacent surface at the same height (|dy|<=0.05: touching blocks, platform next to a block) -> res.surf = that one (f.y snapped);
//     otherwise res.walkedOff = true, res.surf = null and f.x is NOT clamped (sim decides: fall, or set f.x = res.edgeX to stay).
//     res = { surf:Surface|null (updated, carried; null when walkedOff or when nothing is under the feet), walkedOff:bool,
//             hitWall:-1|0|1, impactVx, edgeX (the x0/x1 that was passed), edgeSide (-1 left end, +1 right end; 0 if none),
//             carryVx, carryVy (platform velocity this tick: add to f.vx/f.vy if you want walk-off inheritance), prevSurf }
// findLedge(stage, t, f, {lockedLedgeIds}) -> Ledge|null     lockedLedgeIds: Array|Set of ledge ids to skip (regrab lock, occupied).
//     Considers only exposed ledges (solid.ledgeL / ledgeR true and no other solid covering the corner), head point test as in LEDGE;
//     closest corner wins. Does NOT test f.vy, facing, stick: the sim decides when it may grab (falling vy<=0 or helpless).
// allLedges(stage) -> Ledge[]   (EXTRA) every exposed ledge of the stage (for AI recovery targeting).
// hangPos(ledge, f) -> {x, y, face}   x = ledge.x -/+ LEDGE.hangDx (L: outward = left), y = ledge.y - f.height*LEDGE.hangDy,
//     face = +1 for an 'L' ledge, -1 for 'R' (toward the stage).
// ledgeGetupPos(ledge, f) -> {x, y}   (EXTRA) standing position on the solid after a getup / roll-up / jump: centre
//     max(halfW+1, 4) u inside the corner, y = corner.y.
// ledgeIntangibleFrames(consecutiveGrabs) -> 30,20,10,0,0,...   (EXTRA) ledge-stall prevention table.
// blastZone(stage, x, y) -> null|'left'|'right'|'top'|'bottom'   outside stage.blast (strict <, >); if several, the largest excess wins.
// pointInCircle(px,py,cx,cy,r) -> bool;  circleVsRect(cx,cy,r,x0,y0,x1,y1) -> bool (touching counts);
// circleHitsSolid(stage,cx,cy,r) -> solid|null (EXTRA, projectiles);  hurtRect(f) -> {x0,y0,x1,y1}  (crouch: height*0.62).
// ============================================================================================================

export const FPS = 60;
export const GROUND_EPS = 0.01;
export const KB_DECAY = 0.051;
export const DI_MAX_DEG = 18;
export const SDI_DIST = 6;
export const TECH_WINDOW = 20;
export const LEDGE = {
  catchFrames: 7, intangible: 30, maxHang: 300, regrabLock: 30,
  hangDx: 2.5, hangDy: 0.95, headFrac: 0.85,
  reachOut: 14, reachBelow: 5, reachAbove: 9,
};
export const SHIELD = { max: 60, decay: 0.28, regen: 0.07, powerWindow: 3, minFrac: 0.22 };

import { sin as dsin, cos as dcos, hypot as dhypot } from "./dmath.js";   // deterministic math (identical in every JS engine: needed for online lockstep)
const TAU = Math.PI * 2;
const EPS = 1e-6;            // geometric comparison epsilon (also the depenetration slack: keep them equal)
const TOP_EPS = GROUND_EPS;  // feet may be this far below a top and still count as standing on / landing on it
const PLAT_EPS = 0.06;       // same for platforms (moving platform interpolation slack)
const MAX_STEP = 2;          // sub-step length (u)
const MAX_SUB = 24;
const BODY_TIP = 0.3;        // lower fraction of the body that narrows to the feet point
const RESTITUTION = 0.8;
const DEF_H = 9.2;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ------------------------------------------------------------------------------------------------ combat math
export function knockback({ percentAfter = 0, damage = 0, weight = 100, bkb = 0, kbg = 100, setKnockback = 0 } = {}) {
  const wf = 200 / (weight + 100);
  const pTerm = setKnockback > 0 ? (setKnockback * 0.5 + 1) : (percentAfter / 10 + (percentAfter * damage) / 20);
  return ((pTerm * wf * 1.4 + 18) * kbg) / 100 + bkb;
}
export function launchSpeed(kb) { return kb * 0.03; }
export function hitstunFrames(kb) { return Math.floor(kb * 0.4); }
export function hitlagFrames(damage, opts) {
  const electric = !!(opts && opts.electric), cc = !!(opts && opts.crouchCancel);
  const v = Math.floor(Math.floor(Math.floor(damage / 3 + 3) * (electric ? 1.5 : 1)) * (cc ? 0.67 : 1));
  return Math.min(20, v);
}
export function launchAngle({ angle = 361, kb = 0, grounded = false } = {}) {
  if (angle === 361 || angle == null) return grounded ? (kb < 32.1 ? 0 : 44) : 45;
  return angle;
}
export function launchVector({ speed = 0, angleDeg = 0, attackerFace = 1 } = {}) {
  const a = (angleDeg * Math.PI) / 180;
  const face = attackerFace < 0 ? -1 : 1;
  return { vx: dcos(a) * speed * face, vy: dsin(a) * speed };
}
export function applyDI(v, stickX, stickY) {
  const sl = dhypot(stickX, stickY);
  const sp = dhypot(v.vx, v.vy);
  if (sl < 0.2 || sp < 1e-9) return { vx: v.vx, vy: v.vy };
  const dx = v.vx / sp, dy = v.vy / sp;
  const perp = clamp(dx * stickY - dy * stickX, -1, 1);          // + = stick is counter-clockwise of the launch direction
  // Melee: knockback within 17 degrees of the horizontal / vertical axis can only be DI-ed to a lesser degree (tan 17 = 0.3057): 50% on the axis, 100% at 17 degrees
  const ax = Math.abs(dx), ay = Math.abs(dy), near = ax < ay ? ax / (ay || 1) : ay / (ax || 1);
  const axisK = near >= 0.30573 ? 1 : 0.5 + 0.5 * (near / 0.30573);
  const a = ((DI_MAX_DEG * Math.PI) / 180) * perp * axisK;
  const c = dcos(a), s = dsin(a);
  return { vx: v.vx * c - v.vy * s, vy: v.vx * s + v.vy * c };
}
export function sdiOffset(stickX, stickY, flicked) {
  const sl = dhypot(stickX, stickY);
  if (!flicked || sl < 0.2) return { dx: 0, dy: 0 };
  return { dx: (stickX / sl) * SDI_DIST, dy: (stickY / sl) * SDI_DIST };
}
// ASDI (automatic SDI): holding the stick on the LAST hitlag tick nudges the victim 3 u that way (Melee). Deterministic (dhypot only).
export const ASDI_DIST = 3;
export function asdiOffset(stickX, stickY) {
  const sl = dhypot(stickX, stickY);
  if (sl < 0.7) return { dx: 0, dy: 0 };
  return { dx: (stickX / sl) * ASDI_DIST, dy: (stickY / sl) * ASDI_DIST };
}
export function shieldStunFrames(damage) { return Math.floor(damage * 0.45 + 2); }
// Melee: defender slides min(2, (floor(d)*0.09+0.4) * 0.6), 1.0 instead of 0.6 on a power shield; the shield takes 0.7 x damage
export function shieldPushback(damage, power) { return Math.min(2, (Math.floor(damage) * 0.09 + 0.4) * (power ? 1 : 0.6)); }
export function shieldDamage(damage) { return damage * 0.7; }
export function shieldRadius(shield01, attrs) {
  const h = (attrs && attrs.height > 0) ? attrs.height : DEF_H;
  return Math.max(1.4, h * 0.62 * (SHIELD.minFrac + (1 - SHIELD.minFrac) * clamp(shield01, 0, 1)));
}

// ------------------------------------------------------------------------------------------------ geometry helpers
export function pointInCircle(px, py, cx, cy, r) { const dx = px - cx, dy = py - cy; return dx * dx + dy * dy <= r * r; }
export function circleVsRect(cx, cy, r, x0, y0, x1, y1) {
  const nx = cx < x0 ? x0 : cx > x1 ? x1 : cx, ny = cy < y0 ? y0 : cy > y1 ? y1 : cy;
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy <= r * r;
}
export function hurtRect(f) {
  const H = f.height > 0 ? f.height : DEF_H, hw = f.halfW > 0 ? f.halfW : 0.36 * H;
  return { x0: f.x - hw, y0: f.y, x1: f.x + hw, y1: f.y + H * (f.crouch ? 0.62 : 1) };
}
export function circleHitsSolid(stage, cx, cy, r) {
  const ss = stage.solids || [];
  for (let i = 0; i < ss.length; i++) { const s = ss[i]; if (circleVsRect(cx, cy, r, s.x0, s.bottom, s.x1, s.top)) return s; }
  return null;
}
export function blastZone(stage, x, y) {
  const b = stage.blast;
  if (!b) return null;
  let best = null, ex = 0;
  if (x < b.l && b.l - x > ex) { ex = b.l - x; best = 'left'; }
  if (x > b.r && x - b.r > ex) { ex = x - b.r; best = 'right'; }
  if (y > b.t && y - b.t > ex) { ex = y - b.t; best = 'top'; }
  if (y < b.b && b.b - y > ex) { ex = b.b - y; best = 'bottom'; }
  return best;
}

// ------------------------------------------------------------------------------------------------ platforms & surfaces
export function platRect(p, t = 0) {
  const m = p.move;
  if (!m) return { x0: p.x0, x1: p.x1, y: p.y, vx: 0, vy: 0 };
  const a = TAU * (t / m.period + (m.phase || 0));
  const off = m.amp * dsin(a);
  const d = m.amp * (TAU / m.period) * dcos(a);
  return m.ax === 'x'
    ? { x0: p.x0 + off, x1: p.x1 + off, y: p.y, vx: d, vy: 0 }
    : { x0: p.x0, x1: p.x1, y: p.y + off, vx: 0, vy: d };
}
function solidSurface(s) { return { kind: 'solid', id: s.id, y: s.top, x0: s.x0, x1: s.x1, vx: 0, vy: 0, ledgeL: !!s.ledgeL, ledgeR: !!s.ledgeR }; }
function platSurface(p, r) { return { kind: 'plat', id: p.id, y: r.y, x0: r.x0, x1: r.x1, vx: r.vx, vy: r.vy }; }
function findPlat(stage, id) { const ps = stage.plats || []; for (let i = 0; i < ps.length; i++) if (ps[i].id === id) return ps[i]; return null; }
function surfaceById(stage, t, kind, id) {
  if (kind === 'plat') { const p = findPlat(stage, id); return p ? platSurface(p, platRect(p, t)) : null; }
  const ss = stage.solids || [];
  for (let i = 0; i < ss.length; i++) if (ss[i].id === id) return solidSurface(ss[i]);
  return null;
}

export function surfaceAt(stage, t, x, y, opts) {
  const tol = opts && opts.tol != null ? opts.tol : 0.5;
  const ign = opts ? opts.ignorePlatId : null;
  let best = null, bestD = Infinity, bestM = -Infinity;
  const ss = stage.solids || [], ps = stage.plats || [];
  const consider = (isSolid, ref, y0, x0, x1, r) => {
    if (x < x0 - 1e-9 || x > x1 + 1e-9) return;
    const d = Math.abs(y - y0);
    if (d > tol) return;
    const m = Math.min(x - x0, x1 - x);
    if (d < bestD - 1e-6 || (d <= bestD + 1e-6 && m > bestM)) { bestD = d; bestM = m; best = isSolid ? solidSurface(ref) : platSurface(ref, r); }
  };
  for (let i = 0; i < ss.length; i++) consider(true, ss[i], ss[i].top, ss[i].x0, ss[i].x1, null);
  for (let i = 0; i < ps.length; i++) {
    if (ign != null && ps[i].id === ign) continue;
    const r = platRect(ps[i], t);
    consider(false, ps[i], r.y, r.x0, r.x1, r);
  }
  return best;
}

export function surfaceBelow(stage, t, x, y, opts) {
  const maxDrop = opts && opts.maxDrop != null ? opts.maxDrop : Infinity;
  const ign = opts ? opts.ignorePlatId : null;
  let best = null, by = -Infinity;
  const ss = stage.solids || [], ps = stage.plats || [];
  for (let i = 0; i < ss.length; i++) {
    const s = ss[i];
    if (x >= s.x0 && x <= s.x1 && s.top <= y + TOP_EPS && y - s.top <= maxDrop && s.top > by) { by = s.top; best = solidSurface(s); }
  }
  for (let i = 0; i < ps.length; i++) {
    if (ign != null && ps[i].id === ign) continue;
    const r = platRect(ps[i], t);
    if (x >= r.x0 && x <= r.x1 && r.y <= y + TOP_EPS && y - r.y <= maxDrop && r.y > by) { by = r.y; best = platSurface(ps[i], r); }
  }
  return best;
}

// ------------------------------------------------------------------------------------------------ solid collision core
// effective half width of the body against a solid whose top is `depth` above the feet (lower 30% narrows to the feet point)
function effHW(hw, H, depth) { const tip = H * BODY_TIP; return depth >= tip ? hw : hw * (depth / tip); }

// Depenetrate f from every solid. out.up = solid the fighter was lifted onto (landing), out.dir = -1|0|1 horizontal push.
// horizOnly: never exit up/down (grounded fighters). Returns true if anything moved.
function pushOut(f, H, hw, solids, out, horizOnly) {
  let moved = false;
  for (let iter = 0; iter < 4; iter++) {
    let again = false;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i], y = f.y;
      if (!(y < s.top - TOP_EPS && y + H > s.bottom + TOP_EPS)) continue;
      const ehw = effHW(hw, H, s.top - y);
      const lo = s.x0 - ehw, hi = s.x1 + ehw;
      if (!(f.x > lo + EPS && f.x < hi - EPS)) continue;
      let best = f.x - lo, kind = 0;
      const dR = hi - f.x; if (dR < best) { best = dR; kind = 1; }
      if (!horizOnly) {
        if (f.x >= s.x0 && f.x <= s.x1) { const dU = s.top - y; if (dU < best) { best = dU; kind = 2; } }
        const dD = y + H - s.bottom; if (dD < best) { best = dD; kind = 3; }
      }
      if (kind === 0) { f.x = lo; out.dir = -1; } else if (kind === 1) { f.x = hi; out.dir = 1; }
      else if (kind === 2) { f.y = s.top; out.up = s; } else { f.y = s.bottom - H; }
      moved = again = true;
    }
    if (!again) break;
  }
  if (moved && !horizOnly) {   // last resort (e.g. a gap narrower than the body: sideways exits push into the other block): pop up onto the highest top
    let topY = -Infinity, ts = null;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i], y = f.y;
      if (!(y < s.top - TOP_EPS && y + H > s.bottom + TOP_EPS)) continue;
      const ehw = effHW(hw, H, s.top - y);
      if (f.x > s.x0 - ehw + EPS && f.x < s.x1 + ehw - EPS && s.top > topY) { topY = s.top; ts = s; }
    }
    if (ts) { f.y = topY; out.up = ts; }
  }
  return moved;
}

// ------------------------------------------------------------------------------------------------ moveAir
export function moveAir(f, stage, t, opts) {
  const drop = opts ? opts.dropThroughPlat : false;
  const H = f.height > 0 ? f.height : DEF_H, hw = f.halfW > 0 ? f.halfW : 0.36 * H;
  const solids = stage.solids || [], plats = stage.plats || [];
  if (!isFinite(f.vx)) f.vx = 0;
  if (!isFinite(f.vy)) f.vy = 0;
  const sx = f.x, sy = f.y;
  const res = {
    landed: null, hitWall: 0, wallSide: 0, hitCeil: false, impactVx: 0, impactVy: 0, bounceVx: 0, bounceVy: 0,
    wallSolid: null, ceilSolid: null, pushed: 0, moved: null,
  };
  const push = { up: null, dir: 0 };
  const land = (surface, impact) => { res.landed = surface; res.impactVy = impact; res.bounceVy = -impact * RESTITUTION; f.vy = 0; };

  pushOut(f, H, hw, solids, push, false);
  if (push.dir) res.pushed = push.dir;
  let landSweep = false;
  if (push.up && f.vy <= 0) { land(solidSurface(push.up), f.vy); landSweep = f.x >= push.up.x0 && f.x <= push.up.x1; }

  // platform rectangles at the start / end of this tick (exact), linearly interpolated per sub-step
  let r0 = null, r1 = null;
  if (plats.length && drop !== true) {
    r0 = new Array(plats.length); r1 = new Array(plats.length);
    for (let i = 0; i < plats.length; i++) { r0[i] = platRect(plats[i], t); r1[i] = platRect(plats[i], t + 1); }
  }

  const impVx = f.vx, impVy = f.vy;
  let n = Math.ceil(Math.max(Math.abs(f.vx), Math.abs(f.vy)) / MAX_STEP);
  if (n < 1) n = 1; else if (n > MAX_SUB) n = MAX_SUB;
  let sdx = f.vx / n, sdy = f.vy / n;
  let landPlat = -1, landFrac = 1;

  for (let k = 0; k < n; k++) {
    if (k > 0) { push.up = null; pushOut(f, H, hw, solids, push, false); }

    // ---- X sweep
    if (sdx !== 0) {
      let target = f.x + sdx, hit = null;
      const y = f.y, top = y + H;
      for (let i = 0; i < solids.length; i++) {
        const s = solids[i];
        if (!(y < s.top - TOP_EPS && top > s.bottom + TOP_EPS)) continue;
        const ehw = effHW(hw, H, s.top - y);
        if (sdx > 0) { const face = s.x0 - ehw; if (f.x <= face + EPS && target > face) { target = face; hit = s; } }
        else { const face = s.x1 + ehw; if (f.x >= face - EPS && target < face) { target = face; hit = s; } }
      }
      f.x = target;
      if (hit) {
        res.hitWall = sdx > 0 ? 1 : -1; res.wallSide = res.hitWall; res.wallSolid = hit;
        res.impactVx = impVx; res.bounceVx = -impVx * RESTITUTION;
        f.vx = 0; sdx = 0;
      }
    }

    // ---- Y sweep
    if (res.landed === null) {
      if (sdy > 0) {
        const head = f.y + H;
        let lim = f.y + sdy, hit = null;
        for (let i = 0; i < solids.length; i++) {
          const s = solids[i];
          if (head <= s.bottom + TOP_EPS && head + sdy > s.bottom && f.x + hw > s.x0 + EPS && f.x - hw < s.x1 - EPS) {
            const l = s.bottom - H;
            if (l < lim) { lim = l; hit = s; }
          }
        }
        f.y = lim;
        if (hit) { res.hitCeil = true; res.ceilSolid = hit; res.impactVy = impVy; res.bounceVy = -impVy * RESTITUTION; f.vy = 0; sdy = 0; }
      } else {
        const y0 = f.y, y1 = y0 + sdy;
        let bestY = -Infinity, bs = null, bp = -1;
        for (let i = 0; i < solids.length; i++) {
          const s = solids[i];
          if (f.x >= s.x0 - EPS && f.x <= s.x1 + EPS && y0 >= s.top - TOP_EPS && y1 <= s.top + EPS && s.top > bestY) { bestY = s.top; bs = s; bp = -1; }
        }
        if (r0) {
          const a = k / n, b = (k + 1) / n;
          for (let i = 0; i < plats.length; i++) {
            if (drop && plats[i].id === drop) continue;
            const top0 = r0[i].y + (r1[i].y - r0[i].y) * a, top1 = r0[i].y + (r1[i].y - r0[i].y) * b;
            const xa = r0[i].x0 + (r1[i].x0 - r0[i].x0) * b, xb = r0[i].x1 + (r1[i].x1 - r0[i].x1) * b;
            if (f.x >= xa - EPS && f.x <= xb + EPS && y0 >= top0 - PLAT_EPS && y1 <= top1 + EPS && top1 > bestY) { bestY = top1; bs = null; bp = i; }
          }
        }
        if (bestY > -Infinity) {
          f.y = bestY;
          if (bp >= 0) { landPlat = bp; landFrac = (k + 1) / n; land(platSurface(plats[bp], r1[bp]), impVy); }
          else land(solidSurface(bs), impVy);
          landSweep = true;
          sdy = 0;
        } else f.y = y1;
      }
    }
  }

  // a platform we landed on keeps moving for the rest of the tick: snap to its final position
  if (landPlat >= 0) {
    f.x += (r1[landPlat].x0 - r0[landPlat].x0) * (1 - landFrac);
    f.y = r1[landPlat].y;
  }
  if (landSweep) {                                  // sliding after the landing sub-step must not carry the centre past the surface end
    const L = res.landed;
    if (f.x < L.x0) f.x = L.x0; else if (f.x > L.x1) f.x = L.x1;
  }
  push.up = null; push.dir = 0;
  pushOut(f, H, hw, solids, push, false);
  if (push.dir && !res.pushed) res.pushed = push.dir;
  if (push.up && res.landed === null && f.vy <= 0) land(solidSurface(push.up), f.vy);
  res.moved = { dx: f.x - sx, dy: f.y - sy };
  return res;
}

// ------------------------------------------------------------------------------------------------ moveGround
export function moveGround(f, stage, t, surf) {
  const H = f.height > 0 ? f.height : DEF_H, hw = f.halfW > 0 ? f.halfW : 0.36 * H;
  const solids = stage.solids || [];
  if (!isFinite(f.vx)) f.vx = 0;
  const res = {
    surf: null, walkedOff: false, hitWall: 0, impactVx: 0, edgeX: 0, edgeSide: 0, carryVx: 0, carryVy: 0, prevSurf: surf || null,
  };
  let cur = surf ? surfaceById(stage, t, surf.kind, surf.id) : null;
  if (cur && Math.abs(f.y - cur.y) > 1.0) cur = null;
  if (!cur) cur = surfaceAt(stage, t, f.x, f.y, { tol: 1.0 });
  if (!cur) { res.walkedOff = true; return res; }

  let dx = f.vx, next = cur;
  if (cur.kind === 'plat') {
    const p = findPlat(stage, cur.id);
    const a = platRect(p, t), b = platRect(p, t + 1);
    res.carryVx = b.x0 - a.x0; res.carryVy = b.y - a.y;
    dx += res.carryVx;
    next = platSurface(p, b);
  }
  f.y = next.y;                                         // exact snap (no drift), also removes tiny float error on solids

  const push = { up: null, dir: 0 };
  pushOut(f, H, hw, solids, push, true);                // SDI / carry shoved us into a wall: slide out sideways only
  if (dx !== 0) {
    let target = f.x + dx, hit = null;
    const y = f.y, top = y + H;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      if (!(y < s.top - TOP_EPS && top > s.bottom + TOP_EPS)) continue;
      if (dx > 0) { const face = s.x0 - hw; if (f.x <= face + EPS && target > face) { target = face; hit = s; } }
      else { const face = s.x1 + hw; if (f.x >= face - EPS && target < face) { target = face; hit = s; } }
    }
    f.x = target;
    if (hit) { res.hitWall = dx > 0 ? 1 : -1; res.impactVx = f.vx; f.vx = 0; }
  }

  // squash protection: a rising platform must not push the head into a ceiling -> cheapest exit instead of a crush
  pushOut(f, H, hw, solids, { up: null, dir: 0 }, false);

  if (Math.abs(f.y - next.y) > 1e-9) {                  // pushed vertically off the surface by a ceiling: no longer standing
    res.walkedOff = true; res.edgeX = f.x; res.edgeSide = 0; return res;
  }
  if (f.x >= next.x0 - 1e-9 && f.x <= next.x1 + 1e-9) { res.surf = next; return res; }
  const alt = surfaceAt(stage, t + 1, f.x, next.y, { tol: 0.05 });
  if (alt) { res.surf = alt; f.y = alt.y; return res; }
  res.walkedOff = true;
  res.edgeSide = f.x > next.x1 ? 1 : -1;
  res.edgeX = res.edgeSide > 0 ? next.x1 : next.x0;
  return res;
}

// ------------------------------------------------------------------------------------------------ ledges
// a corner is NOT hangable when another solid occupies the space just outside it (touching blocks of equal/higher top)
function ledgeCovered(stage, s, side) {
  const px = side === 'L' ? s.x0 - 0.05 : s.x1 + 0.05, py = s.top - 0.05;
  const ss = stage.solids || [];
  for (let i = 0; i < ss.length; i++) {
    const o = ss[i];
    if (o !== s && px >= o.x0 && px <= o.x1 && py >= o.bottom && py <= o.top) return true;
  }
  return false;
}
function ledgeOf(s, side) {
  return { id: s.id + ':' + side, x: side === 'L' ? s.x0 : s.x1, y: s.top, side, solid: s, solidId: s.id };
}
export function allLedges(stage) {
  const out = [], ss = stage.solids || [];
  for (let i = 0; i < ss.length; i++) {
    const s = ss[i];
    if (s.ledgeL && !ledgeCovered(stage, s, 'L')) out.push(ledgeOf(s, 'L'));
    if (s.ledgeR && !ledgeCovered(stage, s, 'R')) out.push(ledgeOf(s, 'R'));
  }
  return out;
}
export function findLedge(stage, t, f, opts) {
  const lock = opts && opts.lockedLedgeIds;
  const locked = (id) => !!lock && (typeof lock.has === 'function' ? lock.has(id) : lock.indexOf(id) >= 0);
  const H = f.height > 0 ? f.height : DEF_H;
  const hy = f.y + H * LEDGE.headFrac;
  let best = null, bd = Infinity;
  const ls = allLedges(stage);
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    if (locked(l.id)) continue;
    const out = l.side === 'L' ? l.x - f.x : f.x - l.x;       // > 0 = on the open (outside) side
    if (out < 0 || out > LEDGE.reachOut) continue;
    const dy = hy - l.y;
    if (dy < -LEDGE.reachBelow || dy > LEDGE.reachAbove) continue;
    const d = dhypot(out, dy);
    if (d < bd) { bd = d; best = l; }
  }
  return best;
}
export function hangPos(ledge, f) {
  const H = f.height > 0 ? f.height : DEF_H;
  const left = ledge.side === 'L';
  return { x: ledge.x + (left ? -LEDGE.hangDx : LEDGE.hangDx), y: ledge.y - H * LEDGE.hangDy, face: left ? 1 : -1 };
}
export function ledgeGetupPos(ledge, f) {
  const H = f.height > 0 ? f.height : DEF_H, hw = f.halfW > 0 ? f.halfW : 0.36 * H;
  const inset = Math.max(hw + 1, 4);
  return { x: ledge.x + (ledge.side === 'L' ? inset : -inset), y: ledge.y };
}
export function ledgeIntangibleFrames(consecutiveGrabs) {
  const n = consecutiveGrabs | 0;
  return n <= 0 ? LEDGE.intangible : Math.max(0, LEDGE.intangible - 10 * n);
}
