// engine/specials.js - the special-move library (data + deterministic runtime hooks) and the per-kid kit generator.
//
// WHY: every kid used to share the same four special BEHAVIOURS (straight ball / lunge / vertical leap / ground pound); only the numbers differed.
// Now each kid has a "kit": an archetype plus four special TYPES (one per special slot) drawn from the library below. A type = numbers applied to the
// built Move (applySpecial, called by moves.js) + optional runtime behaviour (hooks called by battle.js). `kind` of the four special slots never changes
// (neutral=projectile, side=rush, up=recover, down=burst), so AI / render / state mapping keep working; `mv.sp` / `mv.spp` / `mv.vis` are added.
//
// Library (E = was already possible in the engine, N = new code in this file):
//   neutralSpecial (projectile)  ball E | fast E | heavy E | arc E | charge N (hold B) | multi N (3-way) | boomerang N (turns and comes back) | mine N (slow ground crawler)
//   sideSpecial    (rush)        rush E | ram N (armour) | cgrab N (command grab) | dive N (invulnerable dash-through) | flurry N (multi-hit rush)
//   upSpecial      (recover)     rise E | rocket N (long fast rise) | diag N (angled rise) | tele N (teleport, 8 directions) | glide N (short rise then a glide)
//   downSpecial    (burst)       burst E | armor N | counter N | buff N (power + guard for a while) | reflect N (projectile reflector) | absorb N (projectile heal) | spin N (multi-hit)
//
// DETERMINISM (online lockstep): nothing here uses Math.random / Date / trig. All runtime state lives in integer fighter fields (spK spB spBP spBG, hashed by
// hashFighter) or is a pure function of the move + move tick (counter / reflect / absorb windows) or of existing hashed projectile fields (boomerang turn,
// mine arming use p.life). The kit generator only runs at asset-build time (tools/asset-pipeline/engine-movesets.mjs) and is baked into movesets.json (_kits).
import * as P from './physics.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (x, d) => (typeof x === 'number' && isFinite(x) ? x : d);
const sgn = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
const rn = (x, p = 2) => { const m = p === 3 ? 1000 : p === 1 ? 10 : 100; return Math.round(x * m) / m; };
const REF_H = 9.2;

// ======================================================================================
// 1. Library
// ======================================================================================
export const SP_SLOTS = ['neutralSpecial', 'sideSpecial', 'upSpecial', 'downSpecial'];
// id -> label (used as the move name for kids without an authored name) + ISO anim recipe (render.js merges mv.vis over MOVE_VIS[slot]) + tint (code colour overlay)
export const SP_LIB = {
  neutralSpecial: {
    ball: { label: 'Spiral Pass', vis: { a: 'throw' } },
    fast: { label: 'Quick Fire', vis: { a: 'throw', lean: 0.04 } },
    heavy: { label: 'Cannon Toss', vis: { a: 'ball_raise' } },
    arc: { label: 'Lob Shot', vis: { a: 'throw', rot: -0.12 } },
    charge: { label: 'Charge Shot', vis: { a: 'ball_raise' } },
    multi: { label: 'Triple Throw', vis: { a: 'attack2' } },
    boomerang: { label: 'Boomerang Ball', vis: { a: 'throw', lean: -0.05 } },
    mine: { label: 'Ground Crawler', vis: { a: 'center_snap' } },
  },
  sideSpecial: {
    rush: { label: 'Charge Rush', vis: { a: 'attack2', lean: 0.04 } },
    ram: { label: 'Armor Ram', vis: { a: 'attack2', lean: 0.12 }, tint: '#ffcc66' },
    cgrab: { label: 'Snatch', vis: { a: 'run_reach' } },
    dive: { label: 'Slip Dash', vis: { a: 'getup_dive', lean: 0.08 }, tint: '#88ccff' },
    flurry: { label: 'Flurry Rush', vis: { a: 'attack1', lean: 0.06 } },
  },
  upSpecial: {
    rise: { label: 'Super Leap', vis: { a: 'jump', up: 1, stretch: 1.12 } },
    rocket: { label: 'Rocket Leap', vis: { a: 'jump', up: 1, stretch: 1.2 } },
    diag: { label: 'Angle Leap', vis: { a: 'getup_dive', rot: -0.5 } },
    tele: { label: 'Blink', vis: { a: 'shield' }, tint: '#cc99ff' },
    glide: { label: 'Glide Leap', vis: { a: 'run_reach', up: 1 } },
  },
  downSpecial: {
    burst: { label: 'Ground Pound', vis: { a: 'shield', burst: 1 } },
    armor: { label: 'Iron Stance', vis: { a: 'attack2', burst: 1 }, tint: '#ffcc66' },
    counter: { label: 'Counter Stance', vis: { a: 'shield' }, tint: '#ff7777' },
    buff: { label: 'Fire Up', vis: { a: 'taunt' }, tint: '#ffdd44' },
    reflect: { label: 'Reflector', vis: { a: 'attack2', burst: 1 }, tint: '#88ffee' },
    absorb: { label: 'Soak Up', vis: { a: 'ball_raise' }, tint: '#99ff99' },
    spin: { label: 'Whirl', vis: { a: 'kick_swing', spin: 1 } },
  },
};
export const SP_TYPES = {};
for (const s of SP_SLOTS) SP_TYPES[s] = Object.keys(SP_LIB[s]);

// ======================================================================================
// 2. applySpecial: turn a built Move into the chosen special type (called from moves.js buildMoveset, build time AND runtime: pure, deterministic)
// ======================================================================================
function setFrames(mv, startup, act, total) {
  mv.startup = Math.max(1, Math.round(startup)); mv.hitEnd = mv.startup + Math.max(1, Math.round(act)) - 1;
  mv.total = Math.max(Math.round(total), mv.hitEnd + 5);
  // window-limited boxes must stay inside the new active window
  for (const b of mv.boxes || []) { if (b.t0 != null) b.t0 = clamp(b.t0, mv.startup, mv.hitEnd); if (b.t1 != null) b.t1 = clamp(b.t1, b.t0 != null ? b.t0 : mv.startup, mv.hitEnd); }
}
function syncProj(mv) { if (mv.proj) { mv.proj.dmg = mv.dmg; mv.proj.angle = mv.angle; mv.proj.bkb = mv.bkb; mv.proj.kbg = mv.kbg; } }
function projRange(pj, lo = 72, hi = 128) {        // keep speed*life inside the tested 69..131 band
  pj.life = Math.max(8, Math.round(pj.life));
  if (pj.speed * pj.life > hi) pj.life = Math.floor(hi / pj.speed);
  if (pj.speed * pj.life < lo) pj.life = Math.ceil(lo / pj.speed);
}
const tweak = (mv, dm, km, bm) => { mv.dmg = rn(mv.dmg * dm); mv.kbg = rn(mv.kbg * km); mv.bkb = rn(mv.bkb * bm); };

export function applySpecial(slot, mv, type, ctx) {
  const lib = SP_LIB[slot];
  if (!lib || !lib[type] || !mv) return mv;
  mv.sp = type; mv.spp = {};
  const L = lib[type];
  mv.vis = Object.assign({}, L.vis); if (L.tint) { mv.vis.tint = L.tint; mv.vis.tintA = 0.28; }
  mv.spLabel = L.label;
  const s0 = mv.startup, a0 = mv.hitEnd - mv.startup + 1, t0 = mv.total;
  const pj = mv.proj;
  if (slot === 'neutralSpecial' && pj) {
    switch (type) {
      case 'fast':
        pj.speed = rn(clamp(pj.speed * 1.45, 2.4, 3.6)); pj.r = rn(pj.r * 0.85); tweak(mv, 0.72, 0.85, 1); setFrames(mv, Math.max(8, s0 - 2), 1, t0 - 4);
        pj.life = 30; projRange(pj); break;
      case 'heavy':
        pj.speed = rn(Math.max(1.3, pj.speed * 0.62)); pj.r = rn(clamp(pj.r * 1.45, 2.2, 5)); tweak(mv, 1.5, 1.08, 1.15); setFrames(mv, s0 + 3, 1, t0 + 6);
        pj.life = 80; projRange(pj); break;
      case 'arc':
        pj.speed = rn(Math.max(1.5, pj.speed * 0.82)); pj.gravity = 0.05; pj.bounces = 2; pj.vy = 0.75; pj.y = 7.2; tweak(mv, 1.0, 1, 1);
        pj.life = 60; projRange(pj, 70, 128); break;
      case 'charge':
        mv.spp = { max: 36, mult: 1.9 }; tweak(mv, 0.75, 1, 1); setFrames(mv, s0, 1, t0 + 4); break;
      case 'multi':
        mv.spp = { n: 3, spread: 0.5, pd: 0.55 }; pj.speed = rn(pj.speed * 0.9); tweak(mv, 1.0, 0.8, 0.85); setFrames(mv, s0 + 1, 1, t0 + 4);
        pj.life = 46; projRange(pj); break;
      case 'boomerang':
        pj.speed = 2.2; pj.life = 56; pj.r = rn(pj.r * 1.1); tweak(mv, 0.85, 0.9, 1); setFrames(mv, s0, 1, t0 + 2); projRange(pj); break;
      case 'mine':      // a slow ground crawler: hugs the floor, arms after 14 ticks, one per owner
        pj.speed = 0.5; pj.life = 200; pj.r = 3; pj.y = 3.1; pj.dx = 5; pj.gravity = 0; pj.bounces = 0; pj.vy = 0;
        mv.spp = { arm: 14 }; tweak(mv, 1.25, 0.9, 1); setFrames(mv, s0 + 2, 1, t0 + 4); projRange(pj, 90, 128); break;
      default: break;
    }
    syncProj(mv);
    return mv;
  }
  if (slot === 'sideSpecial') {
    const fixLunge = (act, lungeWant) => { const lg = clamp(lungeWant, 1.3, 2.2); let a = act; if (lg * a < 24) a = Math.ceil(24 / lg); if (lg * a > 40) a = Math.floor(40 / lg); return [a, rn(lg)]; };
    let act = a0, lg = num(mv.lunge, 1.6);
    switch (type) {
      case 'ram': { [act, lg] = fixLunge(16, 1.55); tweak(mv, 1.3, 1.08, 1.05); setFrames(mv, s0 + 2, act, t0 + 8); mv.lunge = lg; mv.noFlinch = true; break; }
      case 'cgrab': { [act, lg] = fixLunge(14, 1.75); setFrames(mv, s0, act, t0 + 6); mv.lunge = lg; mv.noHit = true; mv.spp = { dmg: rn(Math.max(3, mv.dmg * 0.8)) }; break; }
      case 'dive': { [act, lg] = fixLunge(12, 2.1); tweak(mv, 0.7, 0.88, 1); setFrames(mv, Math.max(6, s0 - 1), act, t0 - 2); mv.lunge = lg; mv.landLag = 18; break; }
      case 'flurry': { [act, lg] = fixLunge(18, 1.35); tweak(mv, 0.38, 0.55, 0.3); setFrames(mv, s0, act, t0 + 4); mv.lunge = lg; mv.rehit = 6; break; }
      default: break;
    }
    return mv;
  }
  if (slot === 'upSpecial') {
    const startup = mv.startup;
    switch (type) {
      case 'rocket': mv.rise = 2.55; tweak(mv, 0.8, 0.85, 1); break;
      case 'diag': mv.rise = 1.5; mv.spp = { vx: 1.25 }; break;
      case 'tele': mv.rise = 1.75; mv.spp = { dist: 36, hold: 8 }; tweak(mv, 0.7, 0.9, 1); setFrames(mv, startup + 1, 21, t0 + 2); break;
      case 'glide': mv.rise = 1.45; mv.spp = { fall: 0.32, drift: 1.35, dur: 26 }; setFrames(mv, startup, 21, Math.max(t0, startup + 20 + 26 + 6)); break;
      default: break;
    }
    return mv;
  }
  if (slot === 'downSpecial') {
    switch (type) {
      case 'armor': mv.noFlinch = true; tweak(mv, 1.1, 1.0, 1); setFrames(mv, s0 + 2, a0, t0 + 4); break;
      case 'counter': mv.noHit = true; mv.spp = { win: 16, mult: 1.3, max: 24 }; setFrames(mv, Math.max(3, Math.min(s0, 5)), 3, Math.max(3, Math.min(s0, 5)) + 16 + 16); break;
      case 'buff': mv.noHit = true; mv.spp = { dur: 360, pow: 22, guard: 14 }; setFrames(mv, 10, 3, 50); break;
      case 'reflect': mv.spp = { win: 14, r: 15 }; tweak(mv, 0.5, 0.7, 0.8); setFrames(mv, 5, 12, 34); break;
      case 'absorb': mv.noHit = true; mv.spp = { win: 18, r: 14, heal: 1.0 }; setFrames(mv, 4, 3, 38); break;
      case 'spin': tweak(mv, 0.32, 0.5, 0.3); setFrames(mv, s0, 20, t0 + 14); mv.rehit = 5; break;
      default: break;
    }
    return mv;
  }
  return mv;
}

// ======================================================================================
// 3. Runtime hooks (battle.js calls these; `b` = the Battle, `f` = a fighter, `m` = f.move)
// ======================================================================================
export function initFighter(f) { f.spK = 0; f.spB = 0; f.spBP = 0; f.spBG = 0; }
export function hashFighter(hh, f) { hh.i(f.spK); hh.i(f.spB); hh.i(f.spBP); hh.i(f.spBG); }
export function onStart(f, m) { f.spK = 0; }
/** damage multiplier of a hit from att onto vic (buff: more power for the attacker, guard for the victim) */
export function dmgMul(att, vic) {
  let k = 1;
  if (att && att.spB > 0) k *= 1 + att.spBP / 100;
  if (vic && vic.spB > 0) k *= 1 - vic.spBG / 100;
  return k;
}
const emitSp = (b, f, type, extra) => { try { b.emit('sp', Object.assign({ type, slot: f.slot, x: f.x, y: f.y }, extra || null)); } catch (e) { /* cosmetic */ } };

/** before f.moveT++ in _hMove: hold the move at its charge frame while the button stays down (neutral 'charge'). Returns true to skip the rest of the tick. */
export function preMove(b, f, m) {
  if (m.sp !== 'charge' || f.moveT !== Math.max(1, m.startup - 1)) return false;
  const mx = num(m.spp && m.spp.max, 36);
  if (f.inp.spc && f.spK < mx) {
    f.spK++;
    if (f.grounded) b._friction(f); else b._drift(f, 0.6);
    return true;
  }
  return false;
}

function windowLive(f, m) { return f.state === 'special' && f.moveT >= m.startup && f.moveT <= m.startup + num(m.spp && m.spp.win, 0); }
function reverseProj(f, p) {
  p.owner = f; p.vx = -p.vx; p.face = -p.face; p.hitSet.clear(); p.hitSet.add(f.idx); p.life += 40; p.reflected = true; p.keep = true;
  p.move = Object.assign({}, p.move, { dmg: p.move.dmg * 1.2 });
}
function projectilesNear(b, f, r, fn) {
  const sc = f.height / REF_H, cx = f.x + f.face * 4 * sc, cy = f.y + f.height * 0.5, rr = r * sc;
  for (const p of b.projectiles) {
    if (p.dead || p.owner === f || !b._hostile(f, p.owner)) continue;
    const dx = p.x - cx, dy = p.y - cy;
    if (dx * dx + dy * dy <= (rr + p.r) * (rr + p.r)) fn(p);
  }
}

/** each tick of a special, after the movement and before the activation check */
export function tick(b, f, m, t) {
  switch (m.sp) {
    case 'dive': if (t >= m.startup - 1 && t <= m.hitEnd) f.invuln = Math.max(f.invuln, 2); break;
    case 'cgrab':
      if (t >= m.startup && t <= m.hitEnd && !f.held && f.grounded) {
        b._grabCheck(f, { boxes: m.boxes });
        if (f.held) { const v = f.held; const d = num(m.spp && m.spp.dmg, 3); v.pct = Math.min(999, v.pct + d); f.damageDealt += d; v.flashT = 4; emitSp(b, f, 'cgrab', { vic: v.slot }); }
      }
      break;
    case 'buff':
      if (t === m.startup && f.spB <= 0) { f.spB = Math.round(num(m.spp.dur, 360)); f.spBP = Math.round(num(m.spp.pow, 20)); f.spBG = Math.round(num(m.spp.guard, 10)); emitSp(b, f, 'buff', { dur: f.spB }); }
      break;
    case 'reflect':
      if (windowLive(f, m)) projectilesNear(b, f, num(m.spp.r, 15), (p) => { reverseProj(f, p); emitSp(b, f, 'reflect', { px: p.x, py: p.y }); });
      break;
    case 'absorb':
      if (windowLive(f, m)) projectilesNear(b, f, num(m.spp.r, 14), (p) => { p.dead = true; const h = Math.max(1, num(p.move && p.move.dmg, 3) * num(m.spp.heal, 1)); f.pct = Math.max(0, f.pct - h); emitSp(b, f, 'absorb', { px: p.x, py: p.y }); });
      break;
    default: break;
  }
}

/** replaces _recoverMotion for the 'tele', 'diag' and 'glide' types; returns true when handled */
export function recover(b, f, m, t) {
  const a = f.attrs, inp = f.inp;
  if (m.sp === 'tele') {
    f.recoverEnd = m.startup + Math.round(num(m.spp.hold, 8));
    if (t < m.startup) { f.gravMul = 0; f.mvy = 0; f.mvx *= 0.85; return true; }
    if (t === m.startup) teleport(b, f, m);
    if (t <= f.recoverEnd) { f.gravMul = 0; f.mvx = 0; f.mvy = 0; f.invuln = Math.max(f.invuln, 2); if (f.fastFall) f.fastFall = false; }
    return true;
  }
  if (m.sp === 'diag') {
    f.recoverEnd = m.hitEnd;
    if (t < m.startup) { f.gravMul = 0; f.mvy = 0; f.mvx *= 0.85; return true; }
    if (t <= f.recoverEnd) {
      f.gravMul = 0; f.mvy = num(m.rise, 1.5);
      const dir = Math.abs(inp.x) > 0.3 ? sgn(inp.x) : f.face;
      f.mvx = approachTo(f.mvx, dir * num(m.spp.vx, 1.25), 0.3);
      if (f.fastFall) f.fastFall = false;
    }
    return true;
  }
  if (m.sp === 'glide') {
    f.recoverEnd = m.hitEnd + Math.round(num(m.spp.dur, 26));
    if (t < m.startup) { f.gravMul = 0; f.mvy = 0; f.mvx *= 0.85; return true; }
    f.gravMul = 0; if (f.fastFall) f.fastFall = false;
    if (t <= m.hitEnd) {
      f.mvy = num(m.rise, 1.45);
      const tx = Math.abs(inp.x) > 0.3 ? inp.x * a.airMax * 1.5 : 0;
      f.mvx = approachTo(f.mvx, tx, 0.22);
    } else {
      f.mvy = -num(m.spp.fall, 0.32);
      const tx = Math.abs(inp.x) > 0.3 ? inp.x * a.airMax * num(m.spp.drift, 1.35) : 0;
      f.mvx = approachTo(f.mvx, tx, 0.12);
    }
    return true;
  }
  return false;
}
function approachTo(v, target, step) { return v < target ? Math.min(target, v + step) : Math.max(target, v - step); }

function freeAt(b, f, x, y) {
  const x0 = x - f.halfW, x1 = x + f.halfW, y0 = y, y1 = y + f.height;
  for (const s of b.stage.solids) if (x1 > s.x0 && x0 < s.x1 && y1 > s.bottom + 0.01 && y0 < s.top - 0.01) return false;
  return true;
}
function teleport(b, f, m) {
  const ix = f.inp.x, iy = f.inp.y;     // internal convention: +y is up
  let dx = Math.abs(ix) > 0.4 ? sgn(ix) : 0, dy = iy > 0.4 ? 1 : iy < -0.4 ? -1 : 0;
  if (!dx && !dy) dy = 1;
  else if (dx && !dy) dy = 1;           // never purely sideways: a recovery always gains height (the AI only steers x)
  const k0 = dx && dy ? 0.7071 : 1;
  const D = num(m.spp.dist, 36) * (f.height / REF_H);
  const tries = [1, 0.85, 0.7, 0.55, 0.4];
  for (let i = 0; i < tries.length; i++) {
    const nx = f.x + dx * D * k0 * tries[i], ny = f.y + dy * D * k0 * tries[i];
    if (P.blastZone(b.stage, nx, ny) || !freeAt(b, f, nx, ny)) continue;
    const ox = f.x, oy = f.y;
    f.x = nx; f.y = ny; f.mvx = 0; f.mvy = 0; f.kx = 0; f.ky = 0;
    f.grounded = false; f.surf = null; f.onPlat = false;
    if (dx) f.face = dx;
    emitSp(b, f, 'tele', { x0: ox, y0: oy, x1: nx, y1: ny });
    return;
  }
}

/** neutral special spawn. Returns true when handled here (multi / boomerang / mine / charge); false = the default single projectile */
export function spawn(b, f, m) {
  const t = m.sp;
  if (t !== 'multi' && t !== 'boomerang' && t !== 'mine' && t !== 'charge') return false;
  const pj = m.proj || {};
  const base = { speed: num(pj.speed, 2.2), vy: num(pj.vy, 0), r: num(pj.r, 2.6), life: Math.round(num(pj.life, 60)), grav: num(pj.gravity, 0), bounces: num(pj.bounces, 0), dmg: num(pj.dmg, m.dmg) };
  const out = [];
  if (t === 'multi') {
    const n = Math.round(num(m.spp.n, 3)), sp = num(m.spp.spread, 0.5);
    for (let i = 0; i < n; i++) out.push(Object.assign({}, base, { vy: (i - (n - 1) / 2) * sp, dmg: base.dmg * num(m.spp.pd, 0.55) }));
  } else if (t === 'charge') {
    const c = clamp(f.spK / Math.max(1, num(m.spp.max, 36)), 0, 1), mult = num(m.spp.mult, 1.9);
    out.push(Object.assign({}, base, { dmg: base.dmg * (1 + (mult - 1) * c), speed: base.speed * (1 + 0.3 * c), r: base.r * (1 + 0.5 * c) }));
  } else if (t === 'mine') {
    for (const p of b.projectiles) if (p.owner === f && p.sp === 'mine' && !p.dead) p.dead = true;
    out.push(Object.assign({}, base, { keep: false }));
  } else out.push(Object.assign({}, base, { keep: true }));
  const sc = f.height / REF_H;
  for (const o of out) {
    const hm = Object.assign({}, m, { kind: 'projectile', boxes: [], dmg: o.dmg, angle: num(pj.angle, m.angle), bkb: num(pj.bkb, m.bkb), kbg: num(pj.kbg, m.kbg), setKb: m.setKb });
    const p = {
      owner: f, move: hm, slot: m.slot, x: f.x + f.face * num(pj.dx, 6) * sc, y: f.y + num(pj.y, 5) * sc, vx: t === 'mine' ? f.face * o.speed : f.face * o.speed, vy: o.vy,
      r: o.r * sc, life: o.life, grav: o.grav, bounces: o.bounces, face: f.face, hitSet: new Set(), rot: 0, dead: false, reflected: false,
      sp: t, t0: o.life, half: Math.floor(o.life / 2), arm: Math.round(num(m.spp && m.spp.arm, 0)), keep: !!o.keep,
    };
    b.projectiles.push(p);
    b.emit('proj', { x: p.x, y: p.y, vx: p.vx, owner: f.slot });
  }
  return true;
}
/** per projectile, before it moves */
export function projStep(b, p) {
  if (p.sp === 'boomerang') {
    p.keep = true;
    if (p.life === p.half && p.owner && !p.owner.dead && !p.owner.out) {
      const o = p.owner, L = Math.max(1, p.life);
      p.vx = (o.x - p.x) / L; p.vy = (o.y + 5 * (o.height / REF_H) - p.y) / L; p.face = sgn(p.vx) || p.face; p.hitSet.clear();
    }
  }
}
/** true = this projectile cannot hit victim v yet (mines are unarmed for the first ticks) */
export function projSkip(b, p, v) {
  if (p.sp === 'mine' && p.t0 - p.life < p.arm) return true;
  return false;
}

/** start of _applyHit: counter and armour. Returns true when the hit was fully handled here. */
export function onHit(b, att, vic, m, o) {
  if (o.throw || o.noCounter) return false;
  const vm = vic.move;
  if (!vm || vic.state !== 'special') return false;
  if (vm.sp === 'counter' && windowLive(vic, vm)) {
    if (o.proj) {                         // a counter stance also turns a projectile around
      reverseProj(vic, o.proj); emitSp(b, vic, 'counter', { projectile: true });
      return true;
    }
    const box = o.box || null;
    const dmg0 = num(m.dmg, 1) * (box ? num(box.dmgMul, 1) : 1) * (o.mult || 1);
    const cm = { slot: vm.slot, kind: 'burst', dmg: clamp(dmg0 * num(vm.spp.mult, 1.3), 6, num(vm.spp.max, 24)), angle: 361, bkb: 40, kbg: 90, fromData: false, name: vm.name };
    vic.invuln = Math.max(vic.invuln, 14);
    emitSp(b, vic, 'counter', { att: att.slot });
    b._applyHit(vic, att, cm, { box: null, mult: 1, cx: att.x, cy: att.y + att.height * 0.5, ox: vic.x, face: vic.face, noCounter: true });
    return true;
  }
  if (vm.noFlinch && vic.moveT >= 1 && vic.moveT <= vm.hitEnd + 2) {
    const box = o.box || null;
    const dmg = num(m.dmg, 1) * (box ? num(box.dmgMul, 1) : 1) * (o.mult || 1) * (m.fromData ? clamp(num(att.attrs.powerMul, 1), 0.85, 1.2) : 1) * dmgMul(att, vic);
    const kb = P.knockback({ percentAfter: vic.pct + dmg, damage: dmg, weight: vic.attrs.weight, bkb: num(m.bkb, 0) * (box ? num(box.bkbMul, 1) : 1), kbg: num(m.kbg, 100) * (box ? num(box.kbgMul, 1) : 1), setKnockback: num(m.setKb, 0) });
    if (kb >= 105) return false;          // armour breaks on a really strong hit: normal hit
    vic.pct = Math.min(999, vic.pct + dmg); att.damageDealt += dmg;
    const lag = Math.min(20, P.hitlagFrames(dmg, { electric: !!m.electric }));
    if (!o.noLag && !o.noAttLag) att.hitlag = Math.max(att.hitlag, lag);
    vic.flashT = Math.max(vic.flashT, 4);
    vic.lastHitBy = att; vic.lastHitT = b.t;
    b.emit('hit', { x: o.cx, y: o.cy, att: att.slot, vic: vic.slot, attIdx: att.idx, vicIdx: vic.idx, dmg, kb: 0, angle: 0, dirX: 0, dirY: 0, heavy: false, slot: m.slot, projectile: !!o.proj, cc: false, armor: true });
    return true;
  }
  return false;
}

// ======================================================================================
// 4. Kit generator (asset-build time only; the result is baked into movesets.json under "_kits")
// ======================================================================================
export function hash32(a, b = 0) {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ (b | 0);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35); h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f);
  return (h ^ (h >>> 16)) >>> 0;
}
const U = (seed, k) => hash32(seed, k) / 4294967296;

export const ARCHS = ['rushdown', 'zoner', 'heavy', 'grappler', 'trickster', 'aerialist', 'striker', 'guardian'];
// stat profile (kids.json stat multipliers) + damage mults per move class, and which special types the archetype likes
export const PROFILE = {
  rushdown:  { tag: 'Rushdown',  st: { weight: 0.88, run: 1.2, air: 1.1, jump: 1.05, fall: 1.05, power: 0.94, speed: 1.15 }, pool: { neutralSpecial: ['fast', 'ball', 'multi'], sideSpecial: ['dive', 'rush', 'flurry'], upSpecial: ['diag', 'rocket', 'rise'], downSpecial: ['counter', 'burst', 'spin'] } },
  zoner:     { tag: 'Zoner',     st: { weight: 0.97, run: 0.95, air: 1.0, jump: 1.0, fall: 0.95, power: 0.9, speed: 1.0 }, pool: { neutralSpecial: ['arc', 'multi', 'boomerang', 'charge', 'mine'], sideSpecial: ['rush', 'dive'], upSpecial: ['tele', 'glide', 'diag'], downSpecial: ['reflect', 'absorb', 'counter'] } },
  heavy:     { tag: 'Heavyweight', st: { weight: 1.2, run: 0.84, air: 0.9, jump: 0.93, fall: 1.1, power: 1.15, speed: 0.9 }, pool: { neutralSpecial: ['heavy', 'charge', 'ball'], sideSpecial: ['ram', 'rush'], upSpecial: ['rise', 'rocket'], downSpecial: ['armor', 'burst', 'spin'] } },
  grappler:  { tag: 'Grappler',  st: { weight: 1.12, run: 0.9, air: 0.92, jump: 0.96, fall: 1.05, power: 1.1, speed: 0.93 }, pool: { neutralSpecial: ['heavy', 'mine', 'arc'], sideSpecial: ['cgrab', 'ram'], upSpecial: ['rise', 'rocket', 'glide'], downSpecial: ['armor', 'buff', 'burst'] } },
  trickster: { tag: 'Trickster', st: { weight: 0.92, run: 1.05, air: 1.12, jump: 1.1, fall: 0.9, power: 0.95, speed: 1.08 }, pool: { neutralSpecial: ['mine', 'boomerang', 'multi', 'arc'], sideSpecial: ['dive', 'flurry', 'cgrab'], upSpecial: ['tele', 'glide', 'diag'], downSpecial: ['counter', 'absorb', 'reflect', 'buff'] } },
  aerialist: { tag: 'Aerialist', st: { weight: 0.9, run: 1.0, air: 1.2, jump: 1.2, fall: 0.86, power: 0.98, speed: 1.05 }, pool: { neutralSpecial: ['multi', 'arc', 'fast', 'boomerang'], sideSpecial: ['dive', 'flurry', 'rush'], upSpecial: ['glide', 'diag', 'tele', 'rocket'], downSpecial: ['spin', 'burst', 'reflect'] } },
  striker:   { tag: 'Striker',   st: { weight: 1.0, run: 1.06, air: 1.0, jump: 1.0, fall: 1.0, power: 1.1, speed: 1.05 }, pool: { neutralSpecial: ['fast', 'charge', 'ball'], sideSpecial: ['rush', 'flurry', 'ram'], upSpecial: ['diag', 'rise', 'rocket'], downSpecial: ['spin', 'buff', 'burst'] } },
  guardian:  { tag: 'Guardian',  st: { weight: 1.08, run: 0.95, air: 0.95, jump: 0.95, fall: 1.0, power: 1.0, speed: 0.96 }, pool: { neutralSpecial: ['boomerang', 'ball', 'mine'], sideSpecial: ['rush', 'cgrab', 'ram'], upSpecial: ['rise', 'glide', 'rocket'], downSpecial: ['counter', 'reflect', 'absorb', 'armor'] } },
};
// per-archetype real-ISO-anim preferences for a few normals (render.js merges mv.vis over its per-slot recipe). Only anims every kid sprite has.
export const STYLE = {
  rushdown:  { jab: 'attack1', forwardTilt: 'attack1', dashAttack: 'getup_dive', forwardSmash: 'attack2', neutralAir: 'kick_swing', forwardAir: 'attack2', downAir: 'kick' },
  zoner:     { jab: 'throw', forwardTilt: 'throw', dashAttack: 'run_reach', forwardSmash: 'throw', forwardAir: 'attack1' },
  heavy:     { jab: 'attack2', forwardTilt: 'attack2', dashAttack: 'run_reach', forwardSmash: 'kick_swing', forwardAir: 'attack2', downAir: 'attack2' },
  grappler:  { jab: 'attack2', forwardTilt: 'attack2', dashAttack: 'run_reach', forwardSmash: 'attack2', forwardAir: 'attack2' },
  trickster: { jab: 'attack1', forwardTilt: 'kick', dashAttack: 'getup_dive', forwardSmash: 'kick', neutralAir: 'attack2', forwardAir: 'kick' },
  aerialist: { jab: 'attack1', forwardTilt: 'kick', forwardSmash: 'kick', neutralAir: 'kick_swing', forwardAir: 'kick', backAir: 'kick_swing', downAir: 'kick_swing' },
  striker:   { jab: 'attack1', forwardTilt: 'kick', dashAttack: 'kick', forwardSmash: 'kick', neutralAir: 'kick', forwardAir: 'kick', downAir: 'kick' },
  guardian:  { jab: 'attack1', forwardTilt: 'attack1', dashAttack: 'attack2', forwardSmash: 'attack2', neutralAir: 'attack1' },
};
// archetype -> multipliers of normals for kids WITHOUT authored data (class: tilt/smash/air/dash/jab): [damage, startup]
const CLASS_MUL = {
  rushdown:  { jab: [0.95, 0.9], tilt: [0.95, 0.92], smash: [0.92, 0.95], air: [0.96, 0.92], dash: [1.0, 0.92] },
  zoner:     { jab: [0.92, 1.0], tilt: [0.92, 1.02], smash: [0.92, 1.05], air: [0.95, 1.0], dash: [0.92, 1.05] },
  heavy:     { jab: [1.1, 1.1], tilt: [1.1, 1.08], smash: [1.12, 1.08], air: [1.08, 1.1], dash: [1.1, 1.1] },
  grappler:  { jab: [1.0, 1.0], tilt: [1.05, 1.05], smash: [1.06, 1.05], air: [0.98, 1.05], dash: [1.08, 1.0] },
  trickster: { jab: [0.98, 0.95], tilt: [0.98, 0.97], smash: [0.96, 1.0], air: [1.02, 0.95], dash: [0.98, 0.95] },
  aerialist: { jab: [0.92, 1.0], tilt: [0.93, 1.0], smash: [0.92, 1.02], air: [1.12, 0.9], dash: [0.9, 1.0] },
  striker:   { jab: [1.0, 0.97], tilt: [1.05, 0.97], smash: [1.08, 0.95], air: [1.0, 1.0], dash: [1.05, 0.95] },
  guardian:  { jab: [1.0, 1.0], tilt: [0.98, 1.0], smash: [1.0, 1.0], air: [0.98, 1.0], dash: [0.98, 1.0] },
};
const CLASS_OF = { jab: 'jab', jab2: 'jab', dashAttack: 'dash', forwardTilt: 'tilt', upTilt: 'tilt', downTilt: 'tilt', forwardSmash: 'smash', upSmash: 'smash', downSmash: 'smash',
  neutralAir: 'air', forwardAir: 'air', backAir: 'air', upAir: 'air', downAir: 'air' };


/** runtime (moves.js): style a normal of a kid that has no authored moveset: archetype damage/startup multipliers, per-kid jitter, real-ISO anim choice.
 *  lim = the slot's SPEC.lim row from moves.js (startup / total / damage stay inside it). */
export function styleMove(slot, mv, kit, lim) {
  const cls = CLASS_OF[slot];
  if (!cls || !kit || !CLASS_MUL[kit.arch]) return mv;
  const cm = CLASS_MUL[kit.arch][cls];
  const j = 1 + (U(kit.seed | 0, 100 + slot.length * 7 + slot.charCodeAt(0)) - 0.5) * 0.08;      // +-4% per slot per kid
  mv.dmg = rn(clamp(mv.dmg * cm[0] * j, lim[6], lim[7]));
  const ns = clamp(Math.round(mv.startup * cm[1]), lim[0], lim[1]), d = ns - mv.startup;
  if (d !== 0) {
    mv.startup = ns; mv.hitEnd = mv.hitEnd + d; mv.total = clamp(mv.total + d, Math.max(lim[4], mv.hitEnd + 5), Math.max(lim[5], mv.hitEnd + 5));
    for (const b of mv.boxes || []) { if (b.t0 != null) b.t0 += d; if (b.t1 != null) b.t1 += d; }
    if (mv.autoCancel) { mv.autoCancel.before = clamp(mv.autoCancel.before, 2, Math.max(2, mv.startup)); mv.autoCancel.after = clamp(mv.autoCancel.after + d, mv.hitEnd, mv.total - 1); }
  }
  const a = STYLE[kit.arch] && STYLE[kit.arch][slot];
  if (a) mv.vis = Object.assign(mv.vis || {}, { a });
  return mv;
}

/** a rough "power budget" of a built moveset (damage x knockback / speed of every normal, times mobility). Used to balance the roster (kit.bal). */
const BUDGET_W = { jab: 0.5, dashAttack: 0.6, forwardTilt: 1, upTilt: 0.8, downTilt: 0.8, forwardSmash: 1, upSmash: 0.8, downSmash: 0.8, neutralAir: 1, forwardAir: 1, backAir: 0.8, upAir: 0.8, downAir: 0.8 };
export function budgetOf(ms) {
  let off = 0;
  for (const slot of Object.keys(BUDGET_W)) {
    const m = ms.moves[slot]; if (!m) continue;
    const strength = m.dmg * (0.6 + 0.4 * (m.kbg / 90)) + m.bkb * 0.04;
    off += BUDGET_W[slot] * strength * 100 / (m.startup + 0.5 * (m.total - m.hitEnd) + 10);
  }
  const a = ms.attrs;
  return off * (1 + 0.45 * (a.runMax / 1.6 - 1)) * (1 + 0.25 * (a.weight / 100 - 1));
}

// ---- authored kids (29 with design/movesets): the special TYPE follows each move's concept text (hand-assigned), their frame data and names stay as authored
export const AUTHORED = {
  'kimmy-eckman':       ['grappler',  ['heavy',     'cgrab',  'glide',  'buff']],
  'maria-luna':         ['rushdown',  ['arc',       'rush',   'rocket', 'buff']],
  'angela-delvecchio':  ['heavy',     ['charge',    'ram',    'rocket', 'armor']],
  'vicki-kawaguchi':    ['rushdown',  ['fast',      'dive',   'diag',   'counter']],
  'gretchen-hasselhoff': ['rushdown', ['multi',     'dive',   'diag',   'counter']],
  'sally-dobbs':        ['guardian',  ['charge',    'cgrab',  'diag',   'counter']],
  'billy-jean-blackwood': ['zoner',   ['ball',      'rush',   'glide',  'burst']],
  'ashley-webber':      ['zoner',     ['fast',      'dive',   'rise',   'reflect']],
  'kiesha-phillips':    ['heavy',     ['fast',      'ram',    'rocket', 'buff']],
  'stephanie-morgan':   ['striker',   ['arc',       'cgrab',  'glide',  'reflect']],
  'luanne-lui':         ['rushdown',  ['mine',      'dive',   'diag',   'burst']],
  'annie-frazier':      ['guardian',  ['arc',       'cgrab',  'tele',   'counter']],
  'jocinda-smith':      ['striker',   ['fast',      'dive',   'rocket', 'counter']],
  'lisa-crocket':       ['grappler',  ['mine',      'cgrab',  'rise',   'armor']],
  'ronny-dobbs':        ['guardian',  ['arc',       'flurry', 'diag',   'counter']],
  'achmed-khan':        ['striker',   ['heavy',     'rush',   'glide',  'buff']],
  'amir-khan':          ['trickster', ['ball',      'ram',    'rise',   'absorb']],
  'kenny-kawaguchi':    ['rushdown',  ['fast',      'dive',   'rocket', 'spin']],
  'pete-wheeler':       ['rushdown',  ['arc',       'dive',   'diag',   'armor']],
  'dmitri-petrovich':   ['heavy',     ['mine',      'ram',    'rocket', 'counter']],
  'ricky-johnson':      ['zoner',     ['boomerang', 'dive',   'diag',   'absorb']],
  'marky-dubois':       ['grappler',  ['arc',       'ram',    'glide',  'armor']],
  'reese-worthington':  ['striker',   ['fast',      'flurry', 'rocket', 'armor']],
  'pablo-sanchez':      ['rushdown',  ['multi',     'rush',   'rise',   'buff']],
  'tony-delvecchio':    ['heavy',     ['arc',       'rush',   'rocket', 'armor']],
  'jorge-garcia':       ['zoner',     ['ball',      'dive',   'glide',  'buff']],
  'dante-robinson':     ['rushdown',  ['ball',      'rush',   'rocket', 'buff']],
  'ernie-steele':       ['zoner',     ['boomerang', 'dive',   'tele',   'reflect']],
  'mikey-thomas':       ['heavy',     ['charge',    'ram',    'glide',  'armor']],
};

const RATING_KEYS = ['stamina', 'intelligence', 'coordination', 'speed', 'eye', 'attention', 'arm', 'throwing', 'block1', 'block2', 'block3', 'aggression', 'kickPower', 'kickAccuracy'];
function ratingsOf(k) {
  if (k.ratings) return k.ratings;
  const r = {}, seed = hash32((k.num | 0) * 40503 + 7, 0xA11CE);
  RATING_KEYS.forEach((key, i) => { r[key] = 20 + Math.floor(U(seed, i + 1) * 76); });
  return r;
}
function affinities(r) {
  const z = (v) => (v - 55) / 22;
  const blk = (z(r.block1) + z(r.block2) + z(r.block3)) / 3;
  return {
    rushdown: 1.2 * z(r.speed) + 0.5 * z(r.coordination) - 0.3 * blk,
    zoner: z(r.throwing) + 0.8 * z(r.arm) + 0.4 * z(r.eye) + 0.3 * z(r.intelligence),
    heavy: 1.2 * blk + 0.6 * z(r.aggression) - 0.5 * z(r.speed),
    grappler: 0.9 * blk + 0.7 * z(r.arm) + 0.5 * z(r.aggression) - 0.4 * z(r.coordination),
    trickster: z(r.intelligence) + 0.7 * z(r.coordination) + 0.4 * z(r.eye) - 0.4 * z(r.aggression),
    aerialist: z(r.coordination) + 0.7 * z(r.stamina) + 0.5 * z(r.kickPower),
    striker: z(r.aggression) + 0.7 * z(r.kickPower) + 0.4 * z(r.speed),
    guardian: 0.9 * z(r.attention) + 0.7 * z(r.eye) + 0.4 * blk - 0.3 * z(r.aggression),
  };
}
const tupleKey = (sp) => SP_SLOTS.map((s) => sp[s]).join('/');

/** builds the kit of every kid: { [kidId]: { arch, tag, seed, sp:{slot:type}, stats? (kids without authored data), bal } }. Deterministic. `data` = normalized movesets keyed by rosterId. */
export function buildKits(kids, data) {
  const kits = {}, used = new Set();
  const authored = kids.filter((k) => k.rosterId && data && data[k.rosterId] && AUTHORED[k.rosterId]);
  for (const k of authored) {
    const [arch, types] = AUTHORED[k.rosterId];
    const sp = {}; SP_SLOTS.forEach((s, i) => { sp[s] = types[i]; });
    const key = tupleKey(sp); if (used.has(key)) throw new Error('duplicate authored special tuple ' + key + ' (' + k.id + ')');
    used.add(key);
    kits[k.id] = { arch, tag: PROFILE[arch].tag, seed: hash32((k.num | 0) * 7919, 99), sp, authored: true, bal: 1 };
  }
  // the rest: affinity -> balanced greedy archetype assignment (cap = ceil(n / 8))
  const rest = kids.filter((k) => !kits[k.id]);
  const aff = new Map(rest.map((k) => [k.id, affinities(ratingsOf(k))]));
  const cap = Math.ceil(rest.length / ARCHS.length), count = {}, arch = {}, second = {};
  ARCHS.forEach((a) => { count[a] = 0; });
  const pairs = [];
  for (const k of rest) for (const a of ARCHS) pairs.push({ id: k.id, num: k.num | 0, a, s: aff.get(k.id)[a] });
  pairs.sort((x, y) => (y.s - x.s) || (x.num - y.num) || (x.a < y.a ? -1 : 1));
  for (const p of pairs) { if (arch[p.id] || count[p.a] >= cap) continue; arch[p.id] = p.a; count[p.a]++; }
  for (const k of rest) { const sc = aff.get(k.id); second[k.id] = ARCHS.filter((a) => a !== arch[k.id]).sort((x, y) => sc[y] - sc[x] || (x < y ? -1 : 1))[0]; }
  for (const k of rest) {
    const a = arch[k.id], seed = hash32((k.num | 0) * 7919, 99);
    const poolsFor = (A) => SP_SLOTS.map((s) => PROFILE[A].pool[s]);
    let sp = null;
    const tryPools = (pools, base) => {
      for (let att = 0; att < 48 && !sp; att++) {
        const c = {}; SP_SLOTS.forEach((s, i) => { const pl = pools[i]; c[s] = pl[(hash32(seed, base + i) + att * (i + 1) * 7 + (i === 0 ? att : 0)) % pl.length]; });
        const key = tupleKey(c); if (!used.has(key)) { sp = c; used.add(key); }
      }
    };
    tryPools(poolsFor(a), 1000);
    if (!sp) tryPools(poolsFor(second[k.id]), 2000);
    if (!sp) tryPools(SP_SLOTS.map((s) => SP_TYPES[s]), 3000);
    if (!sp) throw new Error('no unique special loadout for ' + k.id);
    // stats: profile x per-kid jitter; kids that already carry real kids.json stats keep half of them
    const prof = PROFILE[a].st, base = k.stats || {}, real = SP_SLOTS && Object.keys(prof).some((s) => base[s] != null && Math.abs(base[s] - 1) > 0.005);
    const stats = {};
    Object.keys(prof).forEach((s, i) => {
      const jit = 1 + (U(seed, 50 + i) - 0.5) * 0.12;
      let v = prof[s] * jit;
      if (real) v = 0.5 * v + 0.5 * base[s];
      const lo = s === 'weight' ? 0.78 : 0.8, hi = s === 'weight' ? 1.28 : s === 'run' ? 1.3 : 1.25;
      stats[s] = rn(clamp(v, lo, hi));
    });
    kits[k.id] = { arch: a, tag: PROFILE[a].tag, seed, sp, stats, bal: 1 };
  }
  return kits;
}
