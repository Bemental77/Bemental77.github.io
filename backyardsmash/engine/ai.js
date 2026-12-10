// engine/ai.js — CPU brain for Backyard Kids Smash (INPUT/AUDIO agent).
//
//   cpuInput(self, battle, level) -> { x, y, cx, cy, atk, spc, jump, shield, grab, taunt, start, up, down, left, right, confirm, back }
//
// Call once per fixed 60 Hz tick per CPU fighter. Reads (all optional unless marked):
//   self / battle.fighters[i] = { slot*, x*, y*, z, vx, vy, vz, dir, pct, stocks, state, grounded, shield (energy 0..1, 1 = full), dead, invincible, team }
//   battle.stage.arena = { x, y, w, h }   (walkable rectangle, world units = stage pixels; velocities are per tick)
//   battle.rng            optional () => [0,1) for deterministic play; otherwise a per-slot seeded generator is used (also deterministic)
//   self.reach / battle.cpuReach   optional melee reach in world units (default 48) used for spacing and "in range"
//   self.jumpsLeft (remaining air jumps; else self.airJumps), self.specialUsed   optional hints for recovery (if absent the CPU just keeps trying, rate-limited)
// Memory lives in a WeakMap keyed by `battle` (then slot), so nothing is stored on the fighter objects.
// Conventions: stick y DOWN = +1; one-tick-accurate button presses are emitted as short pulses (2-3 ticks) with a cooldown so
// an edge-detecting engine sees distinct presses. Recovery assumption: airborne CPU steers the stick toward the arena centre,
// double-jumps, and presses `spc` (up-special/recovery) while holding that direction when it is out over the edge.

const DIRS = { N: [0, -1], NE: [0.7071, -0.7071], E: [1, 0], SE: [0.7071, 0.7071], S: [0, 1], SW: [-0.7071, 0.7071], W: [-1, 0], NW: [-0.7071, -0.7071] };
const ATTACKING = /attack|atk|smash|tilt|special|spc|jab|punch|swing|tackle|throw|dive|aerial|strike|slam|kick|grab/i;
const HURT = /hurt|hitstun|stun|launch|tumble|knock|flinch|stagger|dizzy|dead|down|getup|get_up|thrown|grabbed|held|respawn|helpless/i;
const SHIELDING = /shield|guard|block/i;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const MEM = new WeakMap();
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Everything the level changes. Exported so tests / the Options screen can describe a level. */
export function levelParams(level) {
  const L = clamp(Number.isFinite(+level) ? +level : 5, 1, 9), t = (L - 1) / 8;
  const lerp = (a, b) => a + (b - a) * t;
  return {
    level: L,
    react: Math.round(lerp(26, 3)),        // ticks between decisions (reaction time)
    aimErr: lerp(0.7, 0.03),               // radians of aim error on approach / attacks
    aggr: lerp(0.22, 0.95),                // chance to attack per decision when in range
    cool: Math.round(lerp(80, 16)),        // ticks between its own attacks
    shieldReact: lerp(0.04, 0.88),         // chance to put the shield up against an attack it noticed
    shieldHold: Math.round(lerp(10, 26)),  // ticks the shield stays up
    recover: lerp(0.28, 1),                // chance each recovery decision is executed correctly
    spcEarly: lerp(0, 1),                  // how early the recovery special is used (0 = only when already far out)
    edge: lerp(0.05, 0.12),                // safe margin kept from the edge (fraction of the shorter arena side)
    grab: L < 3 ? 0 : lerp(0.05, 0.75),    // grab a shielding enemy
    smash: L < 4 ? 0 : lerp(0.05, 0.55),   // right-stick smash attacks
    spcAtk: lerp(0.02, 0.14),              // special as a normal attack
    mistake: lerp(0.32, 0),                // chance a decision is a pointless wander / hesitation
    jumpy: lerp(0.04, 0.012),              // random hops while approaching
    taunt: L <= 4 ? lerp(0.012, 0.004) : 0,
  };
}

function newMem(slot, battle) {
  return {
    t: 0, nextDecide: 0, rng: mulberry32(slot * 7919 + 12345), targetSlot: null, retargetAt: 0, seen: null, aimNoise: 0,
    mode: 'approach', wander: null, wanderUntil: 0, atkCoolUntil: 0, pend: null, pulse: { atk: 0, spc: 0, jump: 0, grab: 0, taunt: 0, c: 0 },
    pvec: [0, 0], cvec: [0, 0], jumpLock: 0, spcLock: 0, tauntLock: 0, shieldTimer: 0, shieldLock: 0, threatCool: 0,
    rec: true, recAt: 0, offAt: -1, shieldMode: null, lastShieldSlot: null,
  };
}
function memFor(battle, self) {
  if (!battle || typeof battle !== 'object') return newMem(self.slot | 0, battle);
  let m = MEM.get(battle); if (!m) { m = new Map(); MEM.set(battle, m); }
  let s = m.get(self.slot); if (!s) { s = newMem(self.slot | 0, battle); m.set(self.slot, s); }
  return s;
}
/** forget memory (new match on the same battle object) */
export function resetAI(battle) { if (battle && typeof battle === 'object') MEM.delete(battle); }

function neutral() {
  return { x: 0, y: 0, cx: 0, cy: 0, atk: false, spc: false, jump: false, shield: false, grab: false, taunt: false, start: false,
    up: false, down: false, left: false, right: false, confirm: false, back: false };
}
const unit = (dx, dy) => { const d = Math.hypot(dx, dy); return d > 1e-6 ? [dx / d, dy / d] : [0, 0]; };
const rot = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c]; };
const facing = (f) => DIRS[f.dir] || [0, 0];
const isAtk = (f) => typeof f.state === 'string' && !HURT.test(f.state) && ATTACKING.test(f.state);
const isHurt = (f) => typeof f.state === 'string' && HURT.test(f.state);
const isShield = (f) => (typeof f.state === 'string' && SHIELDING.test(f.state)) || false;

export function cpuInput(self, battle, level = 5) {
  const out = neutral();
  if (!self || self.dead || !battle) return out;
  const P = levelParams(level), mem = memFor(battle, self), now = ++mem.t;
  const R = () => (typeof battle.rng === 'function' ? battle.rng() : mem.rng());
  const x = self.x, y = self.y, vx = self.vx || 0, vy = self.vy || 0, z = self.z || 0, vz = self.vz || 0;
  const grounded = self.grounded !== undefined ? !!self.grounded : z <= 0.01;
  const A = battle.stage && battle.stage.arena;
  const hasArena = !!(A && A.w > 0 && A.h > 0);
  const ax = hasArena ? A.x : -1e9, ay = hasArena ? A.y : -1e9, aw = hasArena ? A.w : 2e9, ah = hasArena ? A.h : 2e9;
  const cxA = hasArena ? ax + aw / 2 : x, cyA = hasArena ? ay + ah / 2 : y;
  const minDim = hasArena ? Math.min(aw, ah) : 1e9;
  const soft = hasArena ? P.edge * minDim : 0, hard = soft * 0.35;
  const range = (self.reach || battle.cpuReach || 48);
  const hurt = isHurt(self);
  for (const k of ['jumpLock', 'spcLock', 'tauntLock', 'shieldLock', 'threatCool']) if (mem[k] > 0) mem[k]--;

  if (mem.shieldMode === null) mem.shieldMode = (self.shield !== undefined && self.shield >= 0.5) ? 'energy' : 'unknown';
  const shieldEnergy = mem.shieldMode === 'energy' ? self.shield : 1;

  // ------------------------------------------------------------ edge geometry / recovery
  const inside = !hasArena || (x >= ax && x <= ax + aw && y >= ay && y <= ay + ah);
  const lead = grounded ? 6 : 14, cap = 0.35 * minDim;
  const px = x + clamp(vx * lead, -cap, cap), py = y + clamp(vy * lead, -cap, cap);
  const inset = grounded && !hurt ? hard : soft;
  const danger = hasArena && (!inside || px < ax + inset || px > ax + aw - inset || py < ay + inset || py > ay + ah - inset);
  if (danger && mem.offAt < 0) mem.offAt = now; else if (!danger) mem.offAt = -1;

  if (danger && (!grounded || hurt)) {
    // knocked / falling toward the edge: steer home, double-jump, use the recovery special
    if (now >= mem.recAt) { mem.rec = R() < P.recover; mem.recAt = now + Math.max(2, Math.round(P.react * 0.6)); }
    if (mem.rec) {
      const [ux, uy] = unit(cxA - x, cyA - y);
      out.x = ux; out.y = uy;
      // buttons are useless (and would burn the cooldown locks) while in hitstun: only steer then
      const hasJump = self.jumpsLeft !== undefined ? self.jumpsLeft > 0 : self.airJumps !== undefined ? self.airJumps > 0 : true;   // jumpsLeft = remaining, airJumps = max
      if (!hurt && !grounded && hasJump && mem.jumpLock <= 0 && vz <= 1.5 && (!inside || now - mem.offAt > 3)) { mem.pulse.jump = 2; mem.jumpLock = 16; }
      const far = !inside ? Math.max(ax - x, x - (ax + aw), ay - y, y - (ay + ah)) : 0;
      const outsideEnough = !inside && (far > (1 - P.spcEarly) * 0.12 * minDim || (now - mem.offAt) > Math.round(30 * (1 - P.spcEarly) + 4));
      const spcFree = self.specialUsed !== undefined ? !self.specialUsed : true;
      if (!hurt && !grounded && spcFree && mem.spcLock <= 0 && outsideEnough && (mem.pulse.jump === 0)) { mem.pulse.spc = 2; mem.spcLock = 45; mem.pvec = [ux, uy]; }
    }
    return finish(out, mem);
  }
  if (hurt) return finish(out, mem);                                   // grounded hitstun: nothing useful to press
  if (danger) {                                                          // standing too near the edge: walk back in
    const [ux, uy] = unit(cxA - x, cyA - y); out.x = ux; out.y = uy; return finish(out, mem);
  }

  // ------------------------------------------------------------ perception (stale between decisions)
  const enemies = [];
  for (const f of battle.fighters || []) if (f && f !== self && f.slot !== self.slot && !f.dead && !(self.team != null && f.team === self.team)) enemies.push(f);
  const decide = now >= mem.nextDecide;
  if (decide) {
    mem.nextDecide = now + P.react + (R() < 0.5 ? 0 : 1);
    mem.aimNoise = (R() * 2 - 1) * P.aimErr;
    // target: nearest, with stickiness; higher levels prefer the weaker (higher %) player when similarly close
    let best = null, bs = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.x - x, e.y - y);
      let s = d - (e.slot === mem.targetSlot ? 45 : 0) - (P.level >= 4 ? Math.min(150, (e.pct || 0)) * 0.4 : 0) + (e.invincible ? 120 : 0);
      if (s < bs) { bs = s; best = e; }
    }
    mem.targetSlot = best ? best.slot : null;
    // (levels >= 5 lead a moving target, e.g. someone sliding away after a hit)
    const lead = best && P.level >= 5 ? clamp(Math.hypot(best.x - x, best.y - y) / 3, 0, 14) : 0;
    mem.seen = best ? { x: best.x + (best.vx || 0) * lead, y: best.y + (best.vy || 0) * lead, z: best.z || 0, slot: best.slot, pct: best.pct || 0, shielding: isShield(best), hurt: isHurt(best) } : null;
    if (R() < P.mistake) { const a = R() * Math.PI * 2; mem.wander = [Math.cos(a), Math.sin(a)]; mem.wanderUntil = now + P.react * 2; }
  }
  const target = enemies.find((e) => e.slot === mem.targetSlot) || null;
  if (!target || !mem.seen) {                                           // nobody to fight: stay central, maybe taunt
    const [ux, uy] = unit(cxA - x, cyA - y);
    if (Math.hypot(cxA - x, cyA - y) > 0.12 * minDim) { out.x = ux * 0.8; out.y = uy * 0.8; }
    if (P.taunt > 0 && mem.tauntLock <= 0 && R() < P.taunt * 0.2) { mem.pulse.taunt = 2; mem.tauntLock = 600; }
    return finish(out, mem);
  }
  const seen = mem.seen;
  const dxs = seen.x - x, dys = seen.y - y, dseen = Math.hypot(dxs, dys);
  const dxr = target.x - x, dyr = target.y - y, dreal = Math.hypot(dxr, dyr);
  const atkRange = range * 0.9;

  // ------------------------------------------------------------ shield against incoming attacks
  if (isAtk(self)) { mem.shieldTimer = 0; return finish(out, mem); }   // committed to our own attack (the shield cannot come up anyway)
  if (decide && grounded && mem.threatCool <= 0) {
    for (const e of enemies) {
      if (!isAtk(e)) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d > range * 1.8) continue;
      const f = facing(e), [tx, ty] = unit(x - e.x, y - e.y);
      if (P.level >= 3 && f[0] * tx + f[1] * ty < 0.2) continue;       // not facing us (low levels can't tell)
      mem.threatCool = 30;
      const ok = shieldEnergy >= 0.3;
      if (ok && mem.shieldLock <= 0 && R() < P.shieldReact) { mem.shieldTimer = P.shieldHold; mem.lastShieldSlot = e.slot; }
      break;
    }
  }
  if (mem.shieldTimer > 0 && grounded && shieldEnergy > 0.12) {
    mem.shieldTimer--; out.shield = true;
    if (mem.shieldTimer === 0) { mem.shieldLock = 10; if (dreal <= atkRange && P.level >= 6 && R() < P.grab * 0.8) { mem.pulse.grab = 2; mem.pvec = unit(dxr, dyr); } }
    return finish(out, mem);
  } else mem.shieldTimer = 0;

  // ------------------------------------------------------------ attack decisions (never swing at an invincible, respawning target)
  if (decide && !mem.pend && now >= mem.atkCoolUntil && !hurt && !target.invincible) {
    const [ux0, uy0] = unit(dxr, dyr), aim = rot([ux0, uy0], mem.aimNoise * (dreal < range ? 0.5 : 1));
    if (!grounded && dreal <= atkRange && Math.abs((target.z || 0) - z) < 45 && R() < P.aggr) {
      mem.pend = { type: 'atk', vec: aim }; // aerial
    } else if (grounded && dreal <= atkRange) {
      const tShield = isShield(target) || (target.shield !== undefined && target.shield > 0.6 && isShield(target));
      if (tShield && R() < P.grab) mem.pend = { type: 'grab', vec: aim };
      else if (R() < P.aggr) {
        const r = R();
        if (r < P.smash * (target.pct >= 60 ? 1 : 0.4)) mem.pend = { type: 'smash', vec: Math.abs(ux0) > Math.abs(uy0) ? [Math.sign(ux0), 0] : [0, Math.sign(uy0)] };
        else if (r < P.smash + P.spcAtk) mem.pend = { type: 'spc', vec: aim };
        else mem.pend = { type: 'atk', vec: aim };
      }
    } else if (grounded && (target.z || 0) > 22 && dreal < range * 1.3 && P.level >= 4 && mem.jumpLock <= 0) {
      mem.pulse.jump = 2; mem.jumpLock = 18;                             // anti-air: hop up to meet a jumper
    }
    if (mem.pend) mem.atkCoolUntil = now + Math.round(P.cool * (0.75 + R() * 0.5));
  }
  if (mem.pend) {
    const p = mem.pend; mem.pend = null;
    if (p.type === 'atk') { mem.pulse.atk = 2; mem.pvec = p.vec; }
    else if (p.type === 'spc') { mem.pulse.spc = 2; mem.pvec = p.vec; }
    else if (p.type === 'grab') { mem.pulse.grab = 2; mem.pvec = p.vec; }
    else if (p.type === 'smash') { mem.pulse.c = 3; mem.cvec = p.vec; }
  }

  // ------------------------------------------------------------ movement
  let mx = 0, my = 0;
  if (mem.pulse.atk || mem.pulse.spc || mem.pulse.grab) { mx = mem.pvec[0]; my = mem.pvec[1]; }
  else if (mem.pulse.c) { /* flicking the right stick: stand still */ }
  else if (now < mem.wanderUntil && mem.wander && dseen > atkRange * 1.4) { mx = mem.wander[0] * 0.7; my = mem.wander[1] * 0.7; }
  else {
    const d = rot(unit(dxs, dys), mem.aimNoise);
    if (dseen > atkRange * 0.8) {
      // clamp the chase point to the safe zone so we never run after someone out over the edge
      const tx = hasArena ? clamp(seen.x, ax + soft, ax + aw - soft) : seen.x, ty = hasArena ? clamp(seen.y, ay + soft, ay + ah - soft) : seen.y;
      const [cx2, cy2] = unit(tx - x, ty - y);
      const dd = Math.hypot(tx - x, ty - y) > atkRange * 0.5 ? rot([cx2, cy2], mem.aimNoise) : [0, 0];
      mx = dd[0]; my = dd[1];
    } else if (dseen > atkRange * 0.5) { mx = d[0] * 0.4; my = d[1] * 0.4; }
    else if (P.level >= 6 && dseen < range * 0.3) { mx = -d[0] * 0.5; my = -d[1] * 0.5; }   // spacing
  }
  // never walk outward at the edge
  if (hasArena) {
    if ((x < ax + hard && mx < 0) || (x > ax + aw - hard && mx > 0)) mx = 0;
    if ((y < ay + hard && my < 0) || (y > ay + ah - hard && my > 0)) my = 0;
  }
  out.x = mx; out.y = my;
  if (decide && grounded && dseen > range * 1.5 && mem.jumpLock <= 0 && R() < P.jumpy) { mem.pulse.jump = 2; mem.jumpLock = 25; }
  if (decide && dseen > 220 && P.taunt > 0 && mem.tauntLock <= 0 && R() < P.taunt) { mem.pulse.taunt = 2; mem.tauntLock = 600; }
  return finish(out, mem);
}

function finish(out, mem) {
  const p = mem.pulse;
  if ((p.atk > 0 || p.spc > 0 || p.grab > 0) && !out.x && !out.y) { out.x = mem.pvec[0]; out.y = mem.pvec[1]; }   // hold the aim direction through the press
  if (p.atk > 0) { out.atk = true; p.atk--; }
  if (p.spc > 0) { out.spc = true; p.spc--; }
  if (p.jump > 0) { out.jump = true; p.jump--; }
  if (p.grab > 0) { out.grab = true; p.grab--; }
  if (p.taunt > 0) { out.taunt = true; p.taunt--; }
  if (p.c > 0) { out.cx = mem.cvec[0]; out.cy = mem.cvec[1]; p.c--; }
  out.x = Math.round(out.x * 1000) / 1000; out.y = Math.round(out.y * 1000) / 1000;
  out.up = out.y < -0.5; out.down = out.y > 0.5; out.left = out.x < -0.5; out.right = out.x > 0.5;
  return out;
}

export default cpuInput;
