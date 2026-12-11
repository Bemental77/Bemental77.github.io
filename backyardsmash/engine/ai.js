// engine/ai.js — CPU brain for the side-view 2D platform fighter (AI agent).
//
//   cpuInput(self, battle, level) -> { x, y, cx, cy, atk, spc, jump, shield, grab, taunt, start }
//
// Called once per fixed 60 Hz tick per CPU fighter. Stick y is DOWN +1 (the sim converts), world y is UP.
// Pure ES module, no DOM, node-importable. Reads only public fighter fields (CONTRACT-2D 6.2), battle.stage
// (solids / plats / blast; moving platforms with the same sine formula as stagedata.platRect), battle.t,
// battle.rng(), battle.fighters, battle.projectiles. Per-fighter memory lives in a WeakMap keyed by the fighter.
//
// Layers (highest priority first):
//   hit reaction (DI, tech, getup, mash)  >  ledge hang options  >  recovery (off-stage)  >  defence (shield, spot dodge,
//   roll, shield-grab)  >  offence (punish, edge-guard, poke, smash, aerial approach, grab)  >  navigation (platforms).
// Buttons are emitted as pulses through a small script queue (press, release gap) because the sim detects presses by edge.
// Directional aerials and smash attacks use the C-stick (flick), tilts use the main stick below the dash threshold.
// Level 1..9 scales: reaction delay (stale perception ring buffer), decision rate, aggression, move-choice quality, DI / tech /
// recovery success, shield-grab punishing, edge-guarding, L-cancel.
//
// Exports: cpuInput (also default), levelParams, resetAI, aiStats, resetAiStats, aiMemory (debug).

import * as D from './dmath.js';   // deterministic math (a CPU fighter in an online lockstep match must decide identically on every machine)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sgn = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
const lerp = (a, b, t) => a + (b - a) * t;
const UP = -1, DOWN = 1; // stick y convention of the input object (y DOWN +1)

// ------------------------------------------------------------------------------------------------ debug counters
export const aiStats = {
  calls: 0, errors: 0, lastError: null, act: {},
  recover: { episodes: 0, ledge: 0, landed: 0, died: 0, djUsed: 0, upBUsed: 0 },
  stuckBreaks: 0, techs: 0, dis: 0, shieldGrabs: 0, edgeGuards: 0, lcancels: 0,
};
export function resetAiStats() {
  aiStats.calls = 0; aiStats.errors = 0; aiStats.lastError = null; aiStats.act = {};
  for (const k of Object.keys(aiStats.recover)) aiStats.recover[k] = 0;
  aiStats.stuckBreaks = aiStats.techs = aiStats.dis = aiStats.shieldGrabs = aiStats.edgeGuards = aiStats.lcancels = 0;
}
const bump = (k) => { aiStats.act[k] = (aiStats.act[k] | 0) + 1; };

// ------------------------------------------------------------------------------------------------ level parameters
const PCACHE = new Map();
/** Everything the level (1..9) changes. Exported so tests / the options screen can describe a level. */
export function levelParams(level) {
  const L = clamp(Math.round(Number.isFinite(+level) ? +level : 5), 1, 9);
  let P = PCACHE.get(L);
  if (P) return P;
  const t = (L - 1) / 8, t2 = t * t;
  P = {
    level: L, t,
    react: Math.round(lerp(30, 6, t)),            // ticks of stale perception about opponents
    think: Math.max(1, Math.round(lerp(9, 1, t))),// ticks between decisions
    aggr: lerp(0.22, 0.95, t),                    // chance to commit to an attack per decision when something is in range
    cool: Math.round(lerp(70, 8, t)),             // min ticks between own attack commitments
    sharp: lerp(0.0, 1, t),                       // move-choice optimality (0 = random among those that reach)
    aimErr: lerp(9, 0.4, t),                      // u of position error when judging reach
    lead: lerp(0, 1, t2),                         // how much opponent velocity is extrapolated
    mistake: lerp(0.3, 0.015, t),                 // chance of a pointless dither per think
    shieldReact: lerp(0.07, 0.93, t),             // chance to notice + shield an attack
    dodge: L < 4 ? 0 : lerp(0.05, 0.8, (L - 4) / 5), // spot dodge / roll instead of shielding
    grabPunish: L < 3 ? 0 : lerp(0.1, 0.92, (L - 3) / 6), // shield-grab after blocking
    punish: lerp(0.15, 0.95, t),                  // exploits knockdown / dizzy / endlag
    smash: L < 2 ? 0.02 : lerp(0.08, 0.55, t),    // weight of smash attacks
    grab: L < 2 ? 0 : lerp(0.1, 0.5, t),          // grab as neutral option
    hop: L < 3 ? 0.05 : lerp(0.1, 0.55, (L - 3) / 6), // short-hop aerial approach
    di: L < 3 ? 0 : lerp(0.15, 1, (L - 3) / 6),   // survival / combo DI success
    tech: L < 2 ? 0 : lerp(0.1, 0.97, (L - 2) / 7), // tech success
    getup: L < 3 ? 0 : lerp(0.1, 0.9, (L - 3) / 6), // smart getup choice
    recover: lerp(0.45, 1.0, D.pow(t, 0.6)),   // chance a recovery episode is executed cleanly
    edge: L < 4 ? 0 : lerp(0.1, 0.95, (L - 4) / 5), // edge-guarding
    chase: L < 8 ? 0 : (L === 8 ? 0.18 : 0.35),   // leaves the stage to hit a recovering opponent
    lcancel: L < 3 ? 0 : lerp(0.15, 0.95, (L - 3) / 6),
    fastfall: L < 4 ? 0.05 : lerp(0.2, 0.9, (L - 4) / 5),
    spcUse: L < 2 ? 0.1 : lerp(0.2, 0.55, t),     // specials as attacks
    ledgeWait: Math.round(lerp(150, 18, t)),      // ticks hanging before choosing an option
    mash: Math.round(lerp(12, 4, t)),            // ticks between mash events when grabbed / dizzy
    pummel: Math.round(lerp(1, 4, t)),
    taunt: L <= 4 ? 0.0012 : L >= 8 ? 0.0006 : 0,
    pressure: lerp(0.1, 0.8, t),                  // keeps attacking a shield
  };
  PCACHE.set(L, P);
  return P;
}

// ------------------------------------------------------------------------------------------------ rng / memory
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const RING = 40;
const MEM = new WeakMap();
function newMem(self, battle) {
  return {
    battle, now: 0, rng: mulberry32(((self.slot | 0) + 1) * 7919 + 12345),
    ring: new Array(RING).fill(null), targetSlot: null, nextThink: 0,
    script: [], last: { atk: false, spc: false, jump: false, shield: false, grab: false, taunt: false },
    plan: { mode: 'approach', dir: 0, speed: 0, until: 0 },
    atkCool: 0, projCool: 0, tauntCool: 0, jumpCool: 0,
    shieldUntil: 0, seen: Object.create(null), grabAfter: -1,
    lastState: '', stateEnter: 0, aimNoise: 0, hopId: null, hopUntil: 0, airPlan: null, lcDone: false,
    di: { ok: true, roll: -1 }, tech: { done: false },
    knock: { at: -1, done: false }, ledgeP: { at: -1, choice: null, done: false },
    rec: { active: false, since: 0, err: 0, djDone: false, upDone: false, badUntil: 0 },
    stuck: { x: 0, y: 0, t: 0, n: 0, until: 0, dir: 1 }, hold: { dir: null, max: 0, pummeled: 0, at: 0 },
    ffHold: false, respawn: { at: -1 }, lastX: 0,
  };
}
function memFor(self, battle) {
  let m = MEM.get(self);
  if (!m || m.battle !== battle) {
    m = newMem(self, battle); MEM.set(self, m);
    // battle.rng() is deterministic (seeded) and must be called as a method; fall back to a per-fighter generator
    m.R = typeof battle.rng === 'function' ? () => battle.rng() : m.rng;
  }
  return m;
}
/** kept for API parity with the old module; memory is keyed per fighter so a new match starts clean anyway */
export function resetAI(/* battle */) { /* nothing global to clear */ }
/** debug: the AI memory of a fighter (tests) */
export function aiMemory(self) { return MEM.get(self) || null; }

// ------------------------------------------------------------------------------------------------ stage geometry
const GEO = new WeakMap();
function stageGeo(stage, t) {
  let g = GEO.get(stage);
  if (!g) {
    g = { stage, rects: [], byId: Object.create(null), ledges: [], minX: Infinity, maxX: -Infinity, topY: -Infinity, lowY: Infinity, t: -1, dyn: false };
    const add = (o) => { g.rects.push(o); g.byId[o.id] = o; };
    for (const s of stage.solids || []) {
      add({ id: s.id, kind: 'solid', x0: s.x0, x1: s.x1, y: s.top, bottom: s.bottom, vx: 0, vy: 0, move: null, b0: s.x0, b1: s.x1, by: s.top });
      g.minX = Math.min(g.minX, s.x0); g.maxX = Math.max(g.maxX, s.x1);
      if (s.ledgeL) g.ledges.push({ id: s.id + ':L', x: s.x0, y: s.top, side: 'L', out: -1, solidId: s.id });
      if (s.ledgeR) g.ledges.push({ id: s.id + ':R', x: s.x1, y: s.top, side: 'R', out: 1, solidId: s.id });
    }
    for (const p of stage.plats || []) {
      add({ id: p.id, kind: 'plat', x0: p.x0, x1: p.x1, y: p.y, bottom: p.y - 1, vx: 0, vy: 0, move: p.move || null, b0: p.x0, b1: p.x1, by: p.y });
      if (p.move) g.dyn = true;
    }
    for (const r of g.rects) { g.topY = Math.max(g.topY, r.y); g.lowY = Math.min(g.lowY, r.y); }
    if (!isFinite(g.minX)) { g.minX = -60; g.maxX = 60; }
    g.cx = (g.minX + g.maxX) / 2;
    GEO.set(stage, g);
  }
  if (g.dyn && g.t !== t) {
    for (const r of g.rects) {
      const mv = r.move; if (!mv) continue;
      const per = mv.period || 240, a = (t / per + (mv.phase || 0)) * 2 * Math.PI;
      const off = mv.amp * D.sin(a), d = mv.amp * (2 * Math.PI / per) * D.cos(a);
      if (mv.ax === 'x') { r.x0 = r.b0 + off; r.x1 = r.b1 + off; r.vx = d; r.vy = 0; } else { r.y = r.by + off; r.vy = d; r.vx = 0; }
    }
  }
  g.t = t;
  return g;
}
/** highest surface whose top is at or below y (+tol) with x over it (+margin) */
function surfBelow(g, x, y, tol = 0.8, mg = 0) {
  let best = null;
  const R = g.rects;
  for (let i = 0; i < R.length; i++) {
    const s = R[i];
    if (x < s.x0 - mg || x > s.x1 + mg || s.y > y + tol) continue;
    if (!best || s.y > best.y) best = s;
  }
  return best;
}
const apexH = (v, gr) => v * v / (2 * gr) + v / 2;
const CAPS = new WeakMap();
const DEFAULT_ATTRS = {};
function capsOf(f) {
  const a = f.attrs || DEFAULT_ATTRS;
  let c = CAPS.get(a);
  if (c) return c;
  const g = a.gravity || 0.095, fh = a.fullHopV || 2.3, sh = a.shortHopV || 1.7, dj = a.airJumpV || 2.2;
  c = { g, fh, sh, dj, up1: apexH(fh, g) - 1.4, dj1: apexH(dj, g) - 1.4, airMax: a.airMax || 0.86, runMax: a.runMax || 1.6,
    traction: a.traction || 0.06, dashInit: a.dashInit || 1.6, walkMax: a.walkMax || 0.8, terminal: a.terminal || 1.7, skidFrames: a.skidFrames || 12 };
  CAPS.set(a, c);
  return c;
}
function airJumpsLeft(f) {
  if (typeof f.jumpsLeft === 'number') return f.jumpsLeft;
  if (typeof f.airJumps === 'number') return f.airJumps;
  const a = f.attrs && f.attrs.airJumps;
  return typeof a === 'number' ? a : 1;
}

/** cost of getting from standing surface A onto surface B (Infinity = not possible) */
function hopCost(A, B, C) {
  const dy = B.y - A.y, gx = Math.max(0, B.x0 - A.x1, A.x0 - B.x1);
  if (dy > 0.5) {
    if (dy <= C.up1 && gx <= 24) return 2 + gx * 0.05;
    if (dy <= C.up1 + C.dj1 && gx <= 28) return 4 + gx * 0.05;
    return Infinity;
  }
  if (gx <= 1) return 1 + Math.max(0, -dy) * 0.01;
  const reach = 16 + Math.min(60, Math.max(0, -dy)) * 0.5;
  if (gx <= reach) return 2 + gx * 0.05;
  if (dy > -6 && gx <= 46) return 4 + gx * 0.05;
  return Infinity;
}
/** Dijkstra over surfaces; returns the first hop rect from A toward B (or null) */
function nextHop(g, A, B, C) {
  if (A === B) return null;
  const R = g.rects, n = R.length;
  const ia = R.indexOf(A), ib = R.indexOf(B);
  if (ia < 0 || ib < 0) return null;
  const dist = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
  dist[ia] = 0;
  for (let k = 0; k < n; k++) {
    let u = -1, best = Infinity;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
    if (u < 0 || u === ib) break;
    done[u] = true;
    for (let v = 0; v < n; v++) {
      if (done[v] || v === u) continue;
      const c = hopCost(R[u], R[v], C);
      if (c !== Infinity && dist[u] + c < dist[v]) { dist[v] = dist[u] + c; prev[v] = u; }
    }
  }
  if (dist[ib] === Infinity) return null;
  let v = ib;
  while (prev[v] !== ia && prev[v] >= 0) v = prev[v];
  return prev[v] === ia ? R[v] : null;
}

// ------------------------------------------------------------------------------------------------ move geometry
const MINFO = new WeakMap();
function minfo(m) {
  let i = MINFO.get(m);
  if (i) return i;
  let x1 = -Infinity, x0 = Infinity, y1 = -Infinity, y0 = Infinity;
  for (const b of m.boxes || []) { x1 = Math.max(x1, b.x + b.r); x0 = Math.min(x0, b.x - b.r); y1 = Math.max(y1, b.y + b.r); y0 = Math.min(y0, b.y - b.r); }
  const startup = m.startup | 0, hitEnd = Math.max(m.hitEnd | 0, startup), total = Math.max(m.total | 0, hitEnd + 1);
  i = { x0, x1, y0, y1, startup, hitEnd, total, endlag: total - hitEnd, dmg: m.dmg || 0, kind: m.kind || '', reach: Math.max(0, x1) };
  MINFO.set(m, i);
  return i;
}
function circleRect(cx, cy, r, x0, y0, x1, y1) {
  const px = cx < x0 ? x0 : cx > x1 ? x1 : cx, py = cy < y0 ? y0 : cy > y1 ? y1 : cy;
  const dx = cx - px, dy = cy - py;
  return dx * dx + dy * dy <= r * r;
}
/** does move m (attacker origin ax,ay, facing face, scale S) hit rect r? pad widens the circles */
function moveHits(m, S, ax, ay, face, r, pad) {
  const bs = m.boxes;
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i], bx = b.x * S, by = b.y * S, br = b.r * S + pad;
    if (circleRect(ax + face * bx, ay + by, br, r.x0, r.y0, r.x1, r.y1)) return true;
    if (m.hitsBehind && circleRect(ax - face * bx, ay + by, br, r.x0, r.y0, r.x1, r.y1)) return true;
  }
  return false;
}
const rectOf = (x, y, halfW, h) => ({ x0: x - halfW, x1: x + halfW, y0: y, y1: y + h });
function myRect(f) { return rectOf(f.x, f.y, f.halfW || 3.3, (f.height || 9.2) * (f.crouch ? 0.62 : 1)); }

/** rough kill factor of a move on a snapshot: >=1 means likely a KO, 0 = nowhere near */
function koFactor(ctx, m, v, face) {
  const info = minfo(m);
  const p = (v.pct || 0) + info.dmg;
  const w = v.weight || 100;
  const kb = ((((p / 10 + p * info.dmg / 20) * 200 / (w + 100) * 1.4) + 18) * (m.kbg == null ? 100 : m.kbg) / 100) + (m.bkb || 0);
  const v0 = kb * 0.03, travel = v0 * v0 / (2 * 0.051);
  let ang = m.angle == null ? 45 : m.angle; if (ang === 361) ang = 45;
  const a = ang * Math.PI / 180, dx = D.cos(a) * face, dy = D.sin(a);
  const bz = ctx.battle.stage.blast || { l: -224, r: 224, t: 200, b: -108 };
  let d = Infinity;
  if (dx > 0.05) d = Math.min(d, (bz.r - v.x) / dx); else if (dx < -0.05) d = Math.min(d, (v.x - bz.l) / -dx);
  if (dy > 0.05) d = Math.min(d, (bz.t - v.y) / dy); else if (dy < -0.05) d = Math.min(d, (v.y - bz.b) / -dy);
  if (!isFinite(d) || d <= 0) return 0;
  return clamp(travel * 0.8 / d, 0, 2);
}

// ------------------------------------------------------------------------------------------------ perception
const STUN = new Set(['hitstun', 'tumble']);
const MOVE_STATES = new Set(['attack', 'aerial', 'special', 'grab', 'throw', 'pummel']);
const GROUND_FREE = new Set(['idle', 'walk', 'dash', 'run', 'skid', 'turn', 'crouch']);
const AIR_FREE = new Set(['jump', 'fall']);
function snapOf(e) {
  const a = e.attrs;
  return {
    f: e, slot: e.slot, x: e.x, y: e.y, vx: e.vx || 0, vy: e.vy || 0, face: e.face || 1, grounded: !!e.grounded, state: e.state, stateT: e.stateT | 0,
    move: e.move || null, moveT: e.moveT | 0, moveSlot: e.moveSlot || null, shield: e.shield == null ? 1 : e.shield, pct: e.pct || 0,
    inv: !!e.invincible, hitlag: e.hitlag | 0, stun: e.stun | 0, ledge: !!e.ledge, helpless: !!e.helpless,
    height: e.height || 9.2, halfW: e.halfW || 3.3, crouch: e.crouch ? 1 : 0, weight: (a && a.weight) || 100,
  };
}
function buildCtx(self, battle, P, mem, now, R) {
  const g = stageGeo(battle.stage, battle.t | 0);
  const enemies = [];
  for (const f of battle.fighters || []) {
    if (!f || f === self || f.dead || f.out) continue;
    if (self.team != null && f.team != null && f.team === self.team) continue;
    enemies.push(f);
  }
  const entry = [];
  for (const e of enemies) entry[e.slot] = snapOf(e);
  mem.ring[now % RING] = entry;
  const D = Math.max(0, Math.min(P.react, RING - 2, now - 1));
  const old = mem.ring[(now - D + RING * 4) % RING] || entry;
  const view = (e) => (old[e.slot] || entry[e.slot]);
  const ctx = { self, battle, P, mem, now, R, g, enemies, view, D, C: capsOf(self), S: (self.height || 9.2) / 9.2, mySurf: null, tg: null, tgf: null, thinkNow: false };
  if (self.grounded) ctx.mySurf = (self.surf && g.byId[self.surf.id]) || surfBelow(g, self.x, self.y, 1.2, 0.5);
  return ctx;
}
/** where will the (stale) snapshot v be h ticks from now */
function predict(ctx, v, h) {
  const t = (ctx.D + h) * ctx.P.lead;
  const gr = (v.f.attrs && v.f.attrs.gravity) || 0.095;
  if (v.grounded || v.state === 'ledge') return { x: v.x + v.vx * t * 0.6, y: v.y };
  let vy = v.vy, y = v.y;
  const x = v.x + v.vx * t, n = Math.min(60, Math.round(t));
  for (let i = 0; i < n; i++) { vy = Math.max(-1.7, vy - gr); y += vy; }
  return { x, y };
}
const isOffstage = (g, v) => !v.grounded && v.state !== 'ledge' && v.state !== 'ledgeclimb' && !surfBelow(g, v.x, v.y, 1, 3);
const isShielding = (v) => v.state === 'shield' || v.state === 'shieldstun';

// ------------------------------------------------------------------------------------------------ output scripting
const BTN = ['atk', 'spc', 'jump', 'shield', 'grab', 'taunt'];
function neutral() { return { x: 0, y: 0, cx: 0, cy: 0, atk: false, spc: false, jump: false, shield: false, grab: false, taunt: false, start: false }; }
/** queue frames [{x?,y?,cx?,cy?,atk?...,n}]; a press needs a release gap in front when the last tick had that button down */
function queue(mem, frames) {
  if (mem.script.length) return false;
  let gap = false;
  const f0 = frames[0];
  for (const b of BTN) if (f0[b] && mem.last[b] && b !== 'shield') gap = true;
  if (gap) mem.script.push({ n: 1 });
  for (const f of frames) mem.script.push({ ...f });
  return true;
}
function runScript(mem, out) {
  const s = mem.script;
  if (!s.length) return false;
  const f = s[0];
  if (f.x !== undefined) out.x = f.x;
  if (f.y !== undefined) out.y = f.y;
  if (f.cx !== undefined) out.cx = f.cx;
  if (f.cy !== undefined) out.cy = f.cy;
  for (const b of BTN) if (f[b] !== undefined) out[b] = f[b];
  if (--f.n <= 0) s.shift();
  return true;
}
const pressAtk = (x, y) => [{ x, y, atk: true, n: 2 }, { n: 1 }];
const fullHop = (x) => [{ x, jump: true, n: 6 }, { n: 1 }];
const shortHop = (x) => [{ x, jump: true, n: 2 }, { n: 1 }];
const doubleJump = (x) => [{ x, jump: true, n: 2 }, { n: 1 }];

// ------------------------------------------------------------------------------------------------ edge / wall helpers
/** distance to the end of my surface in direction dir, and whether stepping off is safe (something below / a wall) */
function edgeInfo(ctx, dir) {
  const { self, g, mySurf: s } = ctx;
  if (!s) return { dist: Infinity, safe: true };
  const end = dir > 0 ? s.x1 : s.x0;
  const dist = Math.max(0, dir > 0 ? end - self.x : self.x - end);
  const R = g.rects;
  for (let i = 0; i < R.length; i++) {
    const w = R[i];
    if (w === s || w.kind !== 'solid') continue;
    if (w.y > s.y + 0.5 && w.bottom < s.y + 4 && (dir > 0 ? w.x0 <= end + 1.5 && w.x1 > end : w.x1 >= end - 1.5 && w.x0 < end)) return { dist, safe: true, wall: w };
  }
  const below = surfBelow(g, end + dir * 1.5, s.y + 1.2, 0, 0.3);
  return { dist, safe: !!(below && below !== s && below.y > s.y - 80) };
}
/** wall (solid taller than my feet) directly ahead in dir */
function wallAhead(ctx, dir) {
  const { self, g } = ctx, R = g.rects, hw = self.halfW || 3.3;
  let best = null;
  for (let i = 0; i < R.length; i++) {
    const w = R[i];
    if (w.kind !== 'solid' || w.y <= self.y + 0.5 || w.bottom >= self.y + (self.height || 9.2) - 1) continue;
    const gap = dir > 0 ? w.x0 - (self.x + hw) : (self.x - hw) - w.x1;
    if (gap >= -1 && gap <= 7 && (dir > 0 ? self.x < w.x1 : self.x > w.x0) && (!best || gap < best.gap)) best = { w, gap, h: w.y - self.y };
  }
  return best;
}
/** how far the fighter slides if the stick is released now (matches the sim: skid / dash / walk deceleration) */
function stopDist(self, C) {
  const vx = Math.abs(self.vx || 0), st = self.state;
  let dec = C.traction;
  if (st === 'run' || st === 'skid') dec = Math.max(C.traction * 1.5, vx / Math.max(4, C.skidFrames));
  else if (st === 'dash') dec = C.traction * 1.4;
  return vx * vx / (2 * dec);
}
/** safe horizontal stick on the ground: never steps/slides off a void edge unless allowDrop */
function safeStick(ctx, dir, speed, allowDrop) {
  if (!dir || !speed) return 0;
  const { self, C } = ctx;
  if (!self.grounded || !ctx.mySurf) return dir * speed;
  const e = edgeInfo(ctx, dir);
  if (e.safe || allowDrop) return dir * speed;
  const vx = Math.abs(self.vx || 0);
  const stop = stopDist(self, C) + 2.5;
  if (e.dist <= Math.max(stop, 3.2)) return (vx > 0.6 && e.dist > 3 && sgn(self.vx) === dir) ? -dir * 0.9 : 0; // brake (skid) or stand still
  if (speed > 0.8 && e.dist < C.dashInit * C.dashInit / (2 * C.traction * 1.4) + 8) return dir * 0.6;
  return dir * speed;
}

// ------------------------------------------------------------------------------------------------ entry point
export function cpuInput(self, battle, level = 5) {
  const out = neutral();
  if (!self || !battle || self.dead || self.out) return out;
  aiStats.calls++;
  try { return brain(self, battle, level, out); } catch (e) { aiStats.errors++; aiStats.lastError = e; return neutral(); }
}
export default cpuInput;

function brain(self, battle, level, out) {
  const P = levelParams(level);
  const mem = memFor(self, battle);
  const now = ++mem.now;
  if (battle.state && battle.state !== 'fight') { mem.script.length = 0; return out; }
  const R = mem.R;
  const ctx = buildCtx(self, battle, P, mem, now, R);
  const st = self.state;
  for (const k of ['atkCool', 'projCool', 'tauntCool', 'jumpCool']) if (mem[k] > 0) mem[k]--;

  if (st !== mem.lastState) { onEnter(ctx, mem.lastState, st); mem.lastState = st; mem.stateEnter = now; }
  const sT = now - mem.stateEnter;

  // scripts do not survive losing control
  if (STUN.has(st) || st === 'grabbed' || st === 'dizzy' || st === 'dead') mem.script.length = 0;

  // targeting (re-picked on think ticks)
  if (now >= mem.nextThink) {
    mem.nextThink = now + P.think + (R() < 0.5 ? 0 : 1);
    mem.aimNoise = (R() * 2 - 1) * P.aimErr;
    mem.targetSlot = pickTarget(ctx);
    ctx.thinkNow = true;
  }
  const te = findEnemy(ctx, mem.targetSlot);
  ctx.tgf = te; ctx.tg = te ? ctx.view(te) : null;

  stuckWatch(ctx);

  if (st === 'rebirth') rebirth(ctx, out, sT);
  else if (STUN.has(st)) hitReaction(ctx, out, sT);
  else if (st === 'knockdown' || st === 'getup') knockdown(ctx, out, sT);
  else if (st === 'grabbed' || st === 'dizzy') mash(ctx, out);
  else if (st === 'ledge') ledgeHang(ctx, out, sT);
  else if (st === 'ledgeclimb' || st === 'tech' || st === 'dead' || st === 'celebrate' || st === 'taunt') { /* committed */ }
  else if (st === 'hold') holding(ctx, out, sT);
  else if (st === 'shield' || st === 'shieldstun') shielding(ctx, out, sT);
  else if (st === 'aerial') aerialCommitted(ctx, out);
  else if (st === 'special') specialCommitted(ctx, out);
  else if (st === 'helpless' || self.helpless) helplessSteer(ctx, out);
  else if (!self.grounded) { if (st !== 'airdodge') air(ctx, out); }
  else if (GROUND_FREE.has(st)) ground(ctx, out);
  // other committed states (attack, land, jumpsquat, roll, spotdodge, throw, pummel, grab...) just continue their script

  return finish(ctx, out);
}

function findEnemy(ctx, slot) { if (slot == null) return null; for (const e of ctx.enemies) if (e.slot === slot) return e; return null; }

function finish(ctx, out) {
  const { mem } = ctx;
  runScript(mem, out);
  for (const b of BTN) mem.last[b] = !!out[b];
  mem.lastX = out.x;
  out.x = Math.round(clamp(out.x, -1, 1) * 1000) / 1000; out.y = Math.round(clamp(out.y, -1, 1) * 1000) / 1000;
  out.cx = Math.round(clamp(out.cx, -1, 1) * 1000) / 1000; out.cy = Math.round(clamp(out.cy, -1, 1) * 1000) / 1000;
  return out;
}

function onEnter(ctx, from, to) {
  const { mem, now, self } = ctx;
  if (STUN.has(to) && !STUN.has(from)) { mem.di.roll = -1; mem.tech = { done: false }; mem.script.length = 0; mem.shieldUntil = 0; mem.grabAfter = -1; }
  if (to === 'knockdown') mem.knock = { at: -1, done: false };
  if (to === 'ledge') mem.ledgeP = { at: -1, choice: null, done: false };
  if (to === 'hold' && from !== 'pummel') mem.hold = { dir: null, max: 0, pummeled: 0, at: now };
  if (to === 'rebirth') mem.respawn = { at: -1 };
  if (to === 'aerial') mem.lcDone = false;
  if (!self.grounded) { mem.shieldUntil = 0; mem.grabAfter = -1; }
  if (mem.rec.active) {
    if (to === 'ledge') { aiStats.recover.ledge++; mem.rec.active = false; }
    else if (to === 'rebirth' || to === 'dead') { aiStats.recover.died++; mem.rec.active = false; }
    else if (self.grounded && to !== 'hitstun' && to !== 'tumble') { aiStats.recover.landed++; mem.rec.active = false; }
  }
}

// ------------------------------------------------------------------------------------------------ targeting
function pickTarget(ctx) {
  const { self, mem, P, enemies, g } = ctx;
  let best = null, bs = Infinity;
  for (const e of enemies) {
    const v = ctx.view(e);
    let s = D.hypot(v.x - self.x, (v.y - self.y) * 1.4);
    if (e.slot === mem.targetSlot) s -= 25;
    if (v.inv) s += 90;
    if (P.level >= 4) s -= Math.min(150, v.pct) * 0.25;
    if (isOffstage(g, v)) {
      let nd = Infinity;
      for (const l of g.ledges) nd = Math.min(nd, D.hypot(l.x - v.x, (l.y - v.y) * 0.8));
      if (nd > 110) s += 140;                                    // already past saving: go and fight someone else
      else if (P.level >= 6) s -= 30;
    }
    if (s < bs) { bs = s; best = e; }
  }
  return best ? best.slot : null;
}

// ------------------------------------------------------------------------------------------------ anti-stuck
const PASSIVE = new Set(['shield', 'shieldstun', 'hold', 'dizzy', 'ledge', 'rebirth', 'grabbed', 'hitstun', 'tumble', 'knockdown', 'celebrate', 'getup', 'ledgeclimb', 'dead']);
function stuckWatch(ctx) {
  const { self, mem, now, R, g } = ctx, k = mem.stuck;
  if (now - k.t >= 90) {
    const moved = D.hypot(self.x - k.x, self.y - k.y);
    const tgOff = ctx.tg ? isOffstage(g, ctx.tg) || ctx.tg.state === 'ledge' : true;
    // standing still while trading blows with someone in reach is fighting, not being stuck
    const engaged = ctx.tg && Math.abs(ctx.tg.x - self.x) < 34 && Math.abs(ctx.tg.y - self.y) < 16;
    if (moved < 2.5 && !PASSIVE.has(self.state) && ctx.enemies.length && !tgOff && !engaged) k.n++; else if (moved >= 2.5 || engaged) k.n = 0;
    if (k.n >= 2) { k.until = now + 40; k.dir = R() < 0.7 ? (sgn(g.cx - self.x) || 1) : (R() < 0.5 ? -1 : 1); k.n = 0; aiStats.stuckBreaks++; bump('stuckBreak'); }
    k.x = self.x; k.y = self.y; k.t = now;
  }
}

// ------------------------------------------------------------------------------------------------ hit reaction
/** the attacker that hit us (the sim stores the fighter object; accept a slot too) */
function attackerOf(ctx) {
  const l = ctx.self.lastHitBy;
  if (l == null) return null;
  if (typeof l === 'object') return l;
  return (ctx.battle.fighters || []).find((f) => f && (f.slot === l || f.idx === l)) || null;
}
/** stick (y UP) that rotates the launch toward safety: perpendicular to it, toward the stage / up */
function diStick(ctx, vx, vy) {
  const { self, P, g } = ctx;
  const sp = D.hypot(vx, vy);
  if (sp < 0.15) return [0, 0];
  const ux = vx / sp, uy = vy / sp, toward = sgn(g.cx - self.x);
  const att = attackerOf(ctx);
  if ((self.pct || 0) < 35 && att && P.level >= 6 && self.grounded === false && surfBelow(g, self.x, self.y, 30, 0)) return [sgn(self.x - att.x) * 0.95, 0];   // combo DI: away from the attacker
  const p1 = [-uy, ux], p2 = [uy, -ux];
  const want = [toward * 0.7, 0.55];
  return (p1[0] * want[0] + p1[1] * want[1]) >= (p2[0] * want[0] + p2[1] * want[1]) ? p1 : p2;
}
function hitReaction(ctx, out) {
  const { self, mem, P, R, g } = ctx;
  if (mem.di.roll < 0) { mem.di.roll = R(); mem.di.ok = mem.di.roll < P.di; mem.tech = { done: false, ok: false, dir: 0 }; if (mem.di.ok) aiStats.dis++; }
  if (self.hitlag > 0) {
    // hitlag: SDI flicks (top levels) while it lasts, then hold DI on the tick the launch is applied (the sim reads the stick then)
    const pend = self.pend;
    let vx = pend ? pend.vx : (self.vx || 0), vy = pend ? pend.vy : (self.vy || 0);
    if (!pend && D.hypot(vx, vy) < 0.2) { const att = attackerOf(ctx); if (att) { vx = sgn(self.x - att.x) || 1; vy = 0.6; } }
    let dx = 0, dy = 0;
    if (mem.di.ok) [dx, dy] = diStick(ctx, vx, vy);
    else if (mem.di.roll > 0.85) dx = (mem.di.roll < 0.93 ? -1 : 1) * 0.6;
    if (P.level >= 7 && mem.di.ok && self.hitlag >= 3 && (!pend || pend.air) && !surfBelow(g, self.x, self.y, 1, 12) && (self.hitlag & 1)) {
      out.x = sgn(g.cx - self.x) * 0.9; out.y = -0.7;           // SDI toward the stage and up (flick on odd ticks)
    } else if (P.level >= 7 && mem.di.ok && self.hitlag >= 3 && (self.hitlag & 1)) { out.x = 0; out.y = 0; }
    else { out.x = clamp(dx, -1, 1); out.y = clamp(-dy, -1, 1); }
    return;
  }
  // after the launch the stick only chooses the tech direction
  const tk = mem.tech;
  out.x = tk.ok ? tk.dir : 0; out.y = 0;
  if (!self.grounded && !tk.done && P.tech > 0) {
    const t = timeToContact(ctx);
    if (t >= 0 && t <= 12 && (self.stun <= 0 || self.stun >= t)) {
      tk.done = true;
      if (R() < P.tech) {
        let dir = 0;
        const tg = ctx.tg;
        if (tg && Math.abs(tg.x - self.x) < 30 && P.level >= 6) dir = -sgn(tg.x - self.x) * 0.9;
        const s = surfBelow(g, self.x, self.y + 2, 4, 0);
        if (s && Math.min(self.x - s.x0, s.x1 - self.x) < 14) dir = sgn((s.x0 + s.x1) / 2 - self.x) * 0.9;
        tk.ok = true; tk.dir = dir; out.x = dir; out.shield = true; aiStats.techs++; bump('tech');
      } else bump('techMiss');
    }
  }
}
/** ticks until the (stunned) fighter touches a surface top / wall / ceiling, or -1. Mirrors the sim: gravity on mvy, knockback decays 0.051/tick */
function timeToContact(ctx) {
  const { self, g, C } = ctx;
  const h = self.height || 9.2, hw = self.halfW || 3.3;
  let kx = self.kx, ky = self.ky, mx = self.mvx, my = self.mvy;
  if (typeof kx !== 'number' || typeof my !== 'number') { kx = self.vx || 0; ky = self.vy || 0; mx = 0; my = 0; }
  let x = self.x, y = self.y;
  const R = g.rects;
  for (let t = 1; t <= 26; t++) {
    my = Math.max(-C.terminal, my - C.g);
    const sp = D.hypot(kx, ky);
    if (sp > 0) { const ns = Math.max(0, sp - 0.051), k = ns / sp; kx *= k; ky *= k; }
    const vx = mx + kx, vy = my + ky, nx = x + vx, ny = y + vy;
    for (let i = 0; i < R.length; i++) {
      const s = R[i];
      if (vy < 0 && y >= s.y - 0.5 && ny <= s.y && nx >= s.x0 - 1 && nx <= s.x1 + 1) return t;
      if (s.kind === 'solid') {
        if (vy > 0 && y + h <= s.bottom + 0.5 && ny + h >= s.bottom && nx >= s.x0 && nx <= s.x1) return t;
        if (y < s.y && y + h > s.bottom) {
          if (vx > 0 && x + hw <= s.x0 && nx + hw >= s.x0) return t;
          if (vx < 0 && x - hw >= s.x1 && nx - hw <= s.x1) return t;
        }
      }
    }
    x = nx; y = ny;
  }
  return -1;
}

// ------------------------------------------------------------------------------------------------ knockdown / getup
function knockdown(ctx, out, sT) {
  const { self, mem, P, R, tg, g } = ctx;
  if (self.state !== 'knockdown') return;
  const k = mem.knock;
  if (k.at < 0) k.at = 32 + Math.floor(R() * lerp(16, 4, P.t));      // the sim accepts a getup choice from tick 34 (inputs buffer 7 ticks)
  if (k.done || sT < k.at) return;
  k.done = true;
  const near = tg && Math.abs(tg.x - self.x) < 30 && Math.abs(tg.y - self.y) < 12;
  const dir = tg ? sgn(tg.x - self.x) || self.face : self.face;
  const toC = sgn(g.cx - self.x);
  if (near && P.getup > R()) {
    const q = R();
    if (q < 0.4) { queue(mem, pressAtk(0, 0)); bump('getupAttack'); }
    else if (q < 0.75) { queue(mem, [{ x: -dir, n: 2 }]); bump('getupRoll'); }
    else { queue(mem, [{ y: UP * 0.7, n: 2 }]); bump('getupStand'); }
  } else if (near) { queue(mem, [{ y: UP * 0.7, n: 2 }]); bump('getupStand'); }
  else if (R() < 0.35) { queue(mem, [{ x: toC, n: 2 }]); bump('getupRoll'); }
  else { queue(mem, [{ y: UP * 0.7, n: 2 }]); bump('getupStand'); }
}

// ------------------------------------------------------------------------------------------------ grabbed / dizzy
function mash(ctx, out) {
  const { P, now } = ctx;
  const iv = P.mash, ph = Math.floor(now / iv) % 4;           // each mash event shortens the grab / dizzy
  out.x = (now % (iv * 2)) < iv ? 1 : -1; out.y = 0;
  if (now % iv === 0) {
    if (ph === 0) out.atk = true; else if (ph === 1) out.jump = true; else if (ph === 2) out.spc = true; else out.shield = true;
  }
}

// ------------------------------------------------------------------------------------------------ holding an opponent
function holding(ctx, out) {
  const { self, mem, P, R, g, now } = ctx;
  const h = mem.hold, victim = self.held, sT = now - h.at;
  if (!victim) return;
  if (h.dir === null) {
    const pct = victim.pct || 0;
    h.max = Math.max(0, Math.round(P.pummel * (pct < 80 ? 1 : 0.6)) + (R() < 0.3 ? 1 : 0));
    const toSide = sgn(victim.x - g.cx) || self.face;   // toward the nearer blast side
    if (pct >= 90 || P.level <= 2) h.dir = { x: toSide, y: 0 };
    else if (R() < 0.5 && P.level >= 5) h.dir = { x: 0, y: R() < 0.6 ? UP : DOWN };
    else h.dir = { x: self.face, y: 0 };
  }
  // the victim mashes: every press takes mashReduce(8) off the hold timer, so throw before they break free
  const left = self.holdT == null ? 60 : self.holdT;
  if (h.lastLeft != null && sT > 0) h.rate = (h.rate || 1) * 0.8 + 0.2 * Math.max(1, (h.lastLeft - left) / Math.max(1, now - h.lastAt));
  h.lastLeft = left; h.lastAt = now;
  const pumTotal = (self.moves && self.moves.pummel && self.moves.pummel.total) || 14;
  const canPummel = left > (pumTotal + 14) * (h.rate || 1);
  if (self.state !== 'hold' || mem.script.length) return;
  if (h.pummeled < h.max && sT > 4 && canPummel) { queue(mem, [{ atk: true, n: 2 }, { n: 1 }]); h.pummeled++; bump('pummel'); return; }
  if ((h.pummeled >= h.max || !canPummel) && sT > 6) { queue(mem, [{ cx: h.dir.x, cy: h.dir.y, n: 2 }, { n: 1 }]); bump('throw'); }   // C-stick flick = throw (forward/back relative to facing is decided by the sim)
}

// ------------------------------------------------------------------------------------------------ ledge hang
function ledgeHang(ctx, out, sT) {
  const { self, mem, P, R, g, tg, now } = ctx, lp = mem.ledgeP;
  if (lp.at < 0) lp.at = Math.round(P.ledgeWait * (0.5 + R()) + 4);
  out.y = 0;
  if (lp.done || sT < lp.at) return;
  lp.done = true;
  const L = self.ledge;
  const into = L && L.side ? (L.side === 'L' ? 1 : -1) : sgn(g.cx - self.x);
  const near = tg && Math.abs(tg.x - self.x) < 35 && tg.y > self.y - 18 && tg.y < self.y + 22;
  const r = R();
  let choice;
  if (P.level <= 2) choice = r < 0.7 ? 'getup' : r < 0.85 ? 'attack' : 'jump';
  else if (near) choice = r < 0.3 ? 'attack' : r < 0.6 ? 'jump' : r < 0.8 ? 'roll' : 'getup';
  else choice = r < 0.4 ? 'getup' : r < 0.6 ? 'roll' : r < 0.8 ? 'jump' : 'attack';
  lp.choice = choice;
  bump('ledge:' + choice);
  if (choice === 'getup') queue(mem, [{ y: UP * 0.8, n: 2 }]);
  else if (choice === 'roll') queue(mem, [{ x: into, n: 2 }]);
  else if (choice === 'attack') queue(mem, pressAtk(0, 0));
  else { queue(mem, [{ x: into * 0.7, jump: true, n: 2 }, { x: into * 0.7, n: 1 }]); mem.airPlan = { until: now + 50, aerial: true }; }
}

// ------------------------------------------------------------------------------------------------ respawn platform
function rebirth(ctx, out, sT) {
  const { self, mem, P, R, g } = ctx, rb = mem.respawn;
  if (rb.at < 0) rb.at = Math.round(lerp(120, 36, P.t) * (0.6 + R() * 0.9));
  if (sT < rb.at) return;
  const k = Math.floor((sT - rb.at) / 18) % 3;
  if (k === 0) { out.y = DOWN; out.x = sgn((ctx.tg ? ctx.tg.x : g.cx) - self.x) * 0.5; }
  else if (k === 1) { if (!mem.script.length && (sT - rb.at) % 18 < 2) queue(mem, [{ jump: true, n: 2 }, { n: 1 }]); }
  else out.x = sgn(g.cx - self.x) || 1;
}

// ------------------------------------------------------------------------------------------------ shield
function shielding(ctx, out) {
  const { self, mem, now } = ctx;
  const hp = self.shield == null ? 1 : self.shield;
  if (mem.grabAfter >= 0 && now >= mem.grabAfter) {
    mem.grabAfter = -1; mem.shieldUntil = 0;
    const tg = ctx.tg;
    if (tg && Math.abs(tg.x - self.x) < 16 && Math.abs(tg.y - self.y) < 8 && !mem.script.length) {
      queue(mem, [{ shield: true, grab: true, n: 2 }, { n: 1 }]);
      aiStats.shieldGrabs++; bump('shieldGrab');
    }
    return;
  }
  if (mem.script.length || (now < mem.shieldUntil && hp > 0.1)) out.shield = true;
}

// ------------------------------------------------------------------------------------------------ committed states
function aerialCommitted(ctx, out) {
  const { self, mem, P, R } = ctx;
  out.x = airDrift(ctx);
  // L-cancel: press shield a few ticks before touching the ground
  const t = groundIn(ctx);
  const left = self.move ? self.move.total - self.moveT : 99;
  if (!mem.lcDone && t >= 1 && t <= 5 && t <= left && P.lcancel > 0) {
    mem.lcDone = true;
    if (R() < P.lcancel) { mem.script.length = 0; queue(mem, [{ shield: true, n: 3 }]); aiStats.lcancels++; bump('lcancel'); }
  }
  if (self.move && self.moveT > (self.move.hitEnd || 0) && (self.vy || 0) < 0 && P.fastfall > 0.5) out.y = DOWN;
}
function specialCommitted(ctx, out) {
  const { self } = ctx;
  const m = self.move;
  if (!m) return;
  if (m.kind === 'recover' || m.slot === 'upSpecial') {
    const rec = recoveryDest(ctx);
    out.x = rec ? clamp((rec.x - self.x) * 0.5, -1, 1) : sgn(ctx.g.cx - self.x);
  } else if ((m.kind === 'rush' || m.kind === 'burst') && ctx.tg) out.x = sgn(ctx.tg.x - self.x) * 0.5;
}
function helplessSteer(ctx, out) {
  const { self, g } = ctx;
  const rec = recoveryDest(ctx);
  out.x = rec ? clamp((rec.x - self.x) * 0.4, -1, 1) : sgn(g.cx - self.x);
  out.y = 0;
}
/** ticks until the ground below is reached at the current velocity (99 when none) */
function groundIn(ctx) {
  const { self, g, C } = ctx;
  let y = self.y, vy = self.vy || 0;
  for (let t = 1; t <= 30; t++) {
    vy = Math.max(-C.terminal, vy - C.g);
    const x = self.x + (self.vx || 0) * t, ny = y + vy;
    const s = surfBelow(g, x, y, 0.6, 0);
    if (s && ny <= s.y) return t;
    y = ny;
  }
  return 99;
}
/** drift while attacking / falling on stage: toward the opponent, never off a stage edge */
function airDrift(ctx) {
  const { self, g, tg } = ctx;
  let d = tg ? sgn(tg.x - self.x) : sgn(g.cx - self.x);
  if (!surfBelow(g, self.x + (self.vx || 0) * 10, self.y, 1, -2)) d = sgn(g.cx - self.x);
  return d * 0.7;
}

// ------------------------------------------------------------------------------------------------ recovery (off-stage)
function ledgeFree(ctx, L) {
  for (const f of ctx.battle.fighters || []) if (f && f !== ctx.self && !f.dead && f.ledge && f.ledge.id === L.id) return false;
  return true;
}
function upGain(self) {
  const m = self.moves && self.moves.upSpecial;
  if (!m) return 0;
  if (m.rise) return m.rise * 20;
  return 28;
}
/** where should an off-stage fighter go: nearest free ledge, or the top of a platform */
function recoveryDest(ctx) {
  const { self, g } = ctx;
  let best = null, bc = Infinity;
  for (const L of g.ledges) {
    if (!ledgeFree(ctx, L)) continue;
    const px = L.x + L.out * 4.5, py = L.y - 4;
    const c = Math.abs(px - self.x) + Math.max(0, py - self.y) * 1.6;
    if (c < bc) { bc = c; best = { x: px, y: py, kind: 'ledge', ledge: L }; }
  }
  for (const s of g.rects) {
    if (s.kind !== 'plat') continue;
    const px = clamp(self.x, s.x0 + 2, s.x1 - 2), py = s.y + 3;
    const c = Math.abs(px - self.x) + Math.max(0, s.y - 3 - self.y) * 1.6 + 6;
    if (c < bc) { bc = c; best = { x: px, y: py, kind: 'plat', plat: s }; }
  }
  return best;
}
function recoveryNeeded(ctx) {
  const { self, g } = ctx;
  const lead = clamp((self.vx || 0) * 6, -14, 14);
  return !surfBelow(g, self.x, self.y, 1, 1.5) || !surfBelow(g, self.x + lead, self.y, 1, 1.5);
}
function recoverAir(ctx, out) {
  const { self, mem, P, R, g, C, now } = ctx;
  const rc = mem.rec;
  if (!rc.active) {
    rc.active = true; rc.since = now; rc.djDone = false; rc.upDone = false;
    aiStats.recover.episodes++;
    rc.err = R() > P.recover ? 1 + Math.floor(R() * 4) : 0; // 1 forgets the double jump, 2 up-B too early, 3 up-B too late, 4 drifts the wrong way
    rc.badUntil = now + 40;
  }
  const dest = recoveryDest(ctx);
  if (!dest) { out.x = sgn(g.cx - self.x); return; }
  const dx = dest.x - self.x, dy = dest.y - self.y;           // dy > 0: need to go up
  let steer = Math.abs(dx) < 1.2 ? 0 : clamp(dx * 0.5, -1, 1);
  if (rc.err === 4 && now < rc.badUntil) steer = -steer;
  out.x = steer; out.y = 0;
  if (!AIR_FREE.has(self.state)) return;                      // only jump / fall take buttons
  const jl = airJumpsLeft(self), gain = upGain(self), vy = self.vy || 0;
  const canUp = !self.upUsed && gain > 0 && self.moves && self.moves.upSpecial && !self.helpless;
  const djY = dest.y - (C.dj1 - 6);                            // jump when at/below this height
  const upY = dest.y - gain + 11 + (rc.err === 2 ? 22 : rc.err === 3 ? -9 : 0);
  if (jl > 0 && !rc.djDone && rc.err !== 1 && vy <= 0.4 && dy > -6 && (self.y <= djY || (Math.abs(dx) > 26 && dy > 4)) && !mem.script.length) {
    rc.djDone = true; aiStats.recover.djUsed++; bump('recoverJump');
    queue(mem, doubleJump(steer)); return;
  }
  const djCovers = jl > 0 && rc.err !== 1 && dy <= C.dj1 - 4;
  if (canUp && !rc.upDone && !djCovers && self.y <= upY && dy > -2 && !mem.script.length) {
    rc.upDone = true; aiStats.recover.upBUsed++; bump('recoverUpB');
    queue(mem, [{ x: clamp(steer * 0.35, -0.4, 0.4), y: UP, spc: true, n: 2 }, { n: 1 }]);
  }
}

// ------------------------------------------------------------------------------------------------ air (on stage)
function air(ctx, out) {
  const { self, mem, P, R, g, C, now, tg } = ctx;
  if (recoveryNeeded(ctx)) return recoverAir(ctx, out);
  if (mem.rec.active) { aiStats.recover.landed++; mem.rec.active = false; }
  if (!AIR_FREE.has(self.state)) return;
  const vy = self.vy || 0;
  let goalX = null, wantDJ = false;
  if (mem.hopId && now < mem.hopUntil) {
    const B = g.byId[mem.hopId];
    if (B) {
      goalX = clamp(self.x, B.x0 + 3, B.x1 - 3);
      const need = B.y - self.y;
      if (need > 1 && vy <= 0.2 && airJumpsLeft(self) > 0 && need <= C.dj1 + 3 && !mem.script.length && mem.jumpCool <= 0) wantDJ = true;
    } else mem.hopId = null;
  }
  // attack in the air
  if (tg && ctx.tgf && !(tg.inv && !tg.ledge) && ctx.thinkNow && decideAerial(ctx)) return;
  // steer
  let dir = 0;
  if (goalX != null) dir = clamp((goalX - self.x) * 0.4, -1, 1);
  else if (tg) {
    const tx = isOffstage(g, tg) ? edgeStandX(ctx, tg) : tg.x;
    dir = clamp((tx - self.x) * 0.3, -1, 1);
    if (mem.airPlan && now < mem.airPlan.until && Math.abs(tg.x - self.x) < 4) dir = 0;
  }
  // keep over a surface when low
  const under = surfBelow(g, self.x + (self.vx || 0) * 8, self.y, 1, -3);
  if (goalX == null && (!under || (self.y - under.y < 36 && (self.x + (self.vx || 0) * 8 < under.x0 + 1 || self.x + (self.vx || 0) * 8 > under.x1 - 1)))) {
    dir = clamp(((under ? (under.x0 + under.x1) / 2 : g.cx) - self.x) * 0.5, -1, 1);
  }
  out.x = dir;
  if (wantDJ) { mem.jumpCool = 14; queue(mem, doubleJump(dir)); bump('hopDJ'); return; }
  // fast fall when nothing to hit
  if (vy < 0 && !mem.script.length && R() < 0.02 + P.fastfall * 0.06 && (!tg || Math.abs(tg.x - self.x) > 14 || tg.y > self.y)) mem.ffHold = true;
  if (mem.ffHold && vy < 0 && under && self.y - under.y > 3) out.y = DOWN; else mem.ffHold = false;
}
/** x where we can stand safely on the stage side nearest to an off-stage opponent */
function edgeStandX(ctx, v) {
  let best = null, bd = Infinity;
  for (const L of ctx.g.ledges) { const d = Math.abs(L.x - v.x); if (d < bd) { bd = d; best = L; } }
  return best ? best.x - best.out * 5 : ctx.g.cx;
}

/** aerial attack decision; true when something was queued */
function decideAerial(ctx) {
  const { self, mem, P, R, tg } = ctx;
  if (mem.atkCool > 0 || mem.script.length) return false;
  const aer = [['neutralAir', null], ['forwardAir', 'f'], ['backAir', 'b'], ['upAir', 'u'], ['downAir', 'd']];
  let best = null, bs = 0;
  const vuln = tg.state === 'knockdown' || tg.state === 'dizzy' || STUN.has(tg.state) || tg.helpless;
  const shielded = isShielding(tg);
  for (const [slot, dirKey] of aer) {
    const m = self.moves && self.moves[slot]; if (!m || !m.boxes || !m.boxes.length) continue;
    const ev = evalHit(ctx, slot, m, tg, true);
    if (!ev) continue;
    let w = scoreMove(ctx, ev, tg, vuln, shielded);
    if (w <= 0) continue;
    w *= 1 + (R() - 0.5) * (0.3 + 1.7 * (1 - P.sharp));
    if (w > bs) { bs = w; best = { slot, dirKey, m, ev }; }
  }
  if (!best) return false;
  if (R() > P.aggr * (vuln ? 1.2 : 0.9)) return false;
  mem.atkCool = Math.round(P.cool * (0.6 + R() * 0.6) * 0.5);
  const f = self.face, k = best.dirKey, fx = clamp(sgn(tg.x - self.x) * 0.7, -1, 1);
  if (k === 'f') queue(mem, [{ x: fx, cx: f, n: 2 }, { n: 1 }]);
  else if (k === 'b') queue(mem, [{ x: fx, cx: -f, n: 2 }, { n: 1 }]);
  else if (k === 'u') queue(mem, [{ x: fx, cy: UP, n: 2 }, { n: 1 }]);
  else if (k === 'd') queue(mem, [{ x: fx, cy: DOWN, n: 2 }, { n: 1 }]);
  else queue(mem, [{ x: fx * 0.3, atk: true, n: 2 }, { n: 1 }]);
  bump('air:' + best.slot);
  return true;
}

// ------------------------------------------------------------------------------------------------ move evaluation
/** does move m reach the (stale, predicted) snapshot v at its first active frames? returns {slot,m,info,...} or null */
function evalHit(ctx, slot, m, v, airborne) {
  const { self, S, mem, C } = ctx;
  const info = minfo(m);
  const h = info.startup + 0.3 * (info.hitEnd - info.startup);
  const pr = predict(ctx, v, h);
  let ax = self.x, ay = self.y;
  if (airborne) { ax += (self.vx || 0) * h; ay += (self.vy || 0) * h - 0.5 * C.g * h * h; }
  if (m.lunge) ax += self.face * m.lunge * Math.max(0, h - info.startup + 2);
  const tx = pr.x + mem.aimNoise * 0.6, ty = pr.y;
  const rect = rectOf(tx, ty, v.halfW, v.height * (v.crouch ? 0.62 : 1));
  if (!moveHits(m, S, ax, ay, self.face, rect, 0.4)) return null;
  return { slot, m, info, tx, ty, h };
}
function scoreMove(ctx, ev, tg, vuln, shielded) {
  const { P } = ctx;
  const { m, info } = ev;
  const face = sgn(tg.x - ctx.self.x) || ctx.self.face;
  const ko = koFactor(ctx, m, tg, face);
  // expected damage per committed frame: fast moves connect more often in neutral, slow ones are only good on helpless / kill-range targets
  const hitProb = vuln ? 0.95 : clamp(1.05 - info.startup / 24, 0.2, 0.92);
  let w = ((info.dmg || 1) + 38 * ko) * hitProb / (6 + info.total * 0.35);
  if (!vuln) w /= 1 + info.endlag / 60;
  if (info.kind === 'smash') w *= 0.55 + P.smash;
  if (shielded && ev.slot !== 'grab') w *= 0.06;
  return w;
}

// ------------------------------------------------------------------------------------------------ ground behaviour
function ground(ctx, out) {
  const { self, mem, P, R, g, now, tg, tgf } = ctx;
  mem.hopId = mem.hopId && now < mem.hopUntil ? mem.hopId : null;
  if (mem.rec.active) { aiStats.recover.landed++; mem.rec.active = false; }

  // stuck breaker: do something else for a moment
  if (now < mem.stuck.until) {
    out.x = safeStick(ctx, mem.stuck.dir, 0.8, false);
    if (now === mem.stuck.until - 38 && !mem.script.length) queue(mem, fullHop(mem.stuck.dir));
    return;
  }
  if (defend(ctx, out)) return;
  if (!tg || !tgf) { idleMove(ctx, out); return; }

  // edge guard / lip standing when the opponent is off the stage
  if (isOffstage(g, tg) || tg.state === 'ledge') {
    if (P.edge > 0 && edgeGuard(ctx, out)) return;
    out.x = safeStick(ctx, sgn(g.cx - self.x), Math.abs(g.cx - self.x) > 20 ? 0.6 : 0, false);
    return;
  }
  // attack opportunities (decision rate follows the level)
  if (ctx.thinkNow && mem.atkCool <= 0 && !mem.script.length && !tg.inv) {
    if (decideGround(ctx, false)) return;
  }
  groundMove(ctx, out);
}

function idleMove(ctx, out) {
  const { self, g, P, mem, R } = ctx;
  const d = g.cx - self.x;
  out.x = safeStick(ctx, sgn(d), Math.abs(d) > 14 ? 0.55 : 0, false);
  if (!out.x && P.taunt > 0 && mem.tauntCool <= 0 && R() < P.taunt && !mem.script.length) { mem.tauntCool = 900; queue(mem, [{ taunt: true, n: 2 }, { n: 1 }]); bump('taunt'); }
}

/** movement toward the target on the same level / navigation to other platforms */
function groundMove(ctx, out) {
  const { self, mem, P, R, g, C, now, tg } = ctx;
  const dxRaw = tg.x - self.x, dyRaw = tg.y - self.y, dist = Math.abs(dxRaw), dir = sgn(dxRaw) || self.face;
  const my = ctx.mySurf;
  const ts = tg.grounded ? (tg.f.surf && g.byId[tg.f.surf.id]) || surfBelow(g, tg.x, tg.y, 1.2, 0.5) : surfBelow(g, tg.x, tg.y, 1, 0);
  // "same level" only when the two surfaces actually touch: two blocks at the same height with a pit between them need a jump
  const touching = !!(ts && my && Math.max(0, ts.x0 - my.x1, my.x0 - ts.x1) <= 1.5);
  const sameLevel = !ts || !my || ts === my || (Math.abs(ts.y - my.y) < 6 && touching);

  if (ctx.thinkNow && R() < P.mistake) { mem.plan = { mode: 'dither', dir: R() < 0.5 ? -1 : 1, speed: 0.5, until: now + 14 + Math.round(R() * 20) }; }
  if (mem.plan.mode === 'dither' && now < mem.plan.until) { out.x = safeStick(ctx, mem.plan.dir, mem.plan.speed, false); return; }
  mem.plan.mode = 'approach';

  if (!sameLevel && my && ts) {
    const hop = nextHop(g, my, ts, C);
    if (hop) return navigate(ctx, out, my, hop);
  }
  const want = spacing(ctx, tg);
  let speed = 0;
  if (dist > want + 3) {
    const far = dist - want;
    const e = edgeInfo(ctx, dir);
    const stopD = stopDist(self, C);
    const running = (self.state === 'run' || self.state === 'dash') && sgn(self.vx) === dir;
    const runOk = far > 26 && (e.safe || e.dist > far + 24);
    if (running && far < stopD + 3) speed = 0;             // let the slide carry us into range
    else speed = runOk ? 1 : clamp(far / 14, 0.35, 0.7);
  } else if (dist < want - 9 && P.level >= 5 && !tg.inv && !(tg.state === 'knockdown' || tg.state === 'dizzy' || STUN.has(tg.state))) {
    out.x = safeStick(ctx, -dir, 0.5, false); return;       // too close: spacing
  }
  let x = safeStick(ctx, dir, speed, false);
  // the sim only starts a dash on a stick FLICK (neutral shortly before the push): release for one tick when coming from a walk
  if (Math.abs(x) >= 0.9 && self.state !== 'dash' && self.state !== 'run' && Math.abs(mem.lastX) > 0.29) x = 0;
  const w = wallAhead(ctx, dir);
  if (w && x !== 0 && w.gap < 4.5 && w.h <= C.up1 && mem.jumpCool <= 0 && !mem.script.length) { mem.jumpCool = 20; queue(mem, fullHop(dir)); bump('wallHop'); }
  out.x = x;
  if (x !== 0 && dist > 16 && dist < 56 && mem.atkCool <= 0 && mem.jumpCool <= 0 && !mem.script.length && ctx.thinkNow && R() < P.hop * 0.6 && !isShielding(tg) && Math.abs(dyRaw) < 22) {
    mem.jumpCool = 40; mem.airPlan = { until: now + 40, aerial: true };
    queue(mem, shortHop(dir)); bump('shortHop');
  } else if (!out.x && dist < 20 && self.face !== dir) out.x = dir * 0.35;   // turn to face them
  if (P.taunt > 0 && mem.tauntCool <= 0 && dist > 90 && R() < P.taunt && !mem.script.length) { mem.tauntCool = 900; queue(mem, [{ taunt: true, n: 2 }, { n: 1 }]); bump('taunt'); }
}

function spacing(ctx, tg) {
  const { self, S } = ctx;
  const mv = self.moves || {};
  let r = 0;
  for (const s of ['forwardTilt', 'jab']) { const m = mv[s]; if (m && m.boxes && m.boxes.length) r = Math.max(r, minfo(m).reach * S); }
  if (!r) r = 10;
  return Math.max(4, r * 0.82 + (tg.halfW || 3.3) * 0.5);
}

/** walk to the launch point and jump / drop / step off toward the next surface */
function navigate(ctx, out, my, hop) {
  const { self, mem, C, now } = ctx;
  const dy = hop.y - my.y;
  if (dy > 0.5) {
    const lo = Math.max(hop.x0 + 2, my.x0 + 1.5), hi = Math.min(hop.x1 - 2, my.x1 - 1.5);
    const overlapping = lo <= hi;
    const lx = overlapping ? clamp(self.x, lo, hi) : ((hop.x0 + hop.x1) / 2 > (my.x0 + my.x1) / 2 ? my.x1 - 2 : my.x0 + 2);
    const cdx = lx - self.x;
    if (Math.abs(cdx) > 2.5) { out.x = safeStick(ctx, sgn(cdx), Math.abs(cdx) > 22 ? 0.9 : 0.6, false); return; }
    if (mem.jumpCool <= 0 && !mem.script.length) {
      mem.jumpCool = 30; mem.hopId = hop.id; mem.hopUntil = now + 80;
      const sx = overlapping ? 0 : sgn((hop.x0 + hop.x1) / 2 - lx) * 0.9;
      queue(mem, dy > 12 ? fullHop(sx) : shortHop(sx)); bump('navJump');
    }
    return;
  }
  const overlap = Math.min(my.x1, hop.x1) - Math.max(my.x0, hop.x0);
  if (my.kind === 'plat' && overlap > 2) {                  // drop through
    const tx = clamp(self.x, Math.max(my.x0, hop.x0) + 3, Math.min(my.x1, hop.x1) - 3);
    if (Math.abs(tx - self.x) > 3) { out.x = safeStick(ctx, sgn(tx - self.x), 0.6, false); return; }
    out.y = DOWN; out.x = 0; mem.hopId = hop.id; mem.hopUntil = now + 60; bump('drop');
    return;
  }
  const dirE = sgn((hop.x0 + hop.x1) / 2 - (my.x0 + my.x1) / 2) || 1;
  const edgeX = dirE > 0 ? my.x1 - 1.5 : my.x0 + 1.5, toEdge = edgeX - self.x;
  if (Math.abs(toEdge) > 3) { out.x = safeStick(ctx, sgn(toEdge), Math.abs(toEdge) > 20 ? 0.9 : 0.6, true); return; }
  mem.hopId = hop.id; mem.hopUntil = now + 90;
  if (dy <= -0.5) { out.x = dirE * 0.6; return; }              // walk off (lands on hop)
  if (mem.jumpCool <= 0 && !mem.script.length) { mem.jumpCool = 40; queue(mem, fullHop(dirE)); bump('navGap'); }
}

// ---------------------------------------------------------------- edge guarding
function edgeGuard(ctx, out) {
  const { self, mem, P, R, g, tg, now } = ctx;
  let L = null, bd = Infinity;
  for (const l of g.ledges) { const d = Math.abs(l.x - tg.x); if (d < bd) { bd = d; L = l; } }
  if (!L) return false;
  const stand = L.x - L.out * 4;                           // just inside the lip
  if (ctx.thinkNow && mem.atkCool <= 0 && !mem.script.length && !tg.inv && decideGround(ctx, true)) { aiStats.edgeGuards++; return true; }
  const dx = stand - self.x;
  if (Math.abs(dx) > 3) out.x = safeStick(ctx, sgn(dx), Math.abs(dx) > 24 ? 0.9 : 0.6, false);
  else out.x = self.face !== -L.out ? -L.out * 0.35 : 0;
  // leave the stage to hit a recovering opponent (top levels only; needs the whole recovery kit)
  if (P.chase > 0 && tg.state !== 'ledge' && !STUN.has(tg.state) && Math.abs(dx) < 4 && mem.atkCool <= 0 && !mem.script.length && ctx.thinkNow) {
    const rel = tg.y - L.y, away = Math.abs(tg.x - L.x);
    if (rel < -2 && rel > -26 && away < 30 && airJumpsLeft(self) > 0 && !self.upUsed && R() < P.chase * 0.5 && (self.pct || 0) < (tg.pct || 0) + 40) {
      mem.atkCool = 90; mem.airPlan = { until: now + 60, aerial: true, chase: true };
      queue(mem, [{ x: -L.out * 0.8, jump: true, n: 2 }, { x: -L.out * 0.8, n: 6 }]);
      bump('chaseOff');
    }
  }
  return true;
}

// ---------------------------------------------------------------- defence
function defend(ctx, out) {
  const { self, mem, P, R, now, enemies } = ctx;
  if (mem.shieldUntil > now && (self.shield == null || self.shield > 0.12)) { out.shield = true; return true; }
  const me = myRect(self);
  let best = null;
  for (const e of enemies) {
    const v = ctx.view(e);
    if (!v.move || !MOVE_STATES.has(v.state) || !v.move.boxes || !v.move.boxes.length) continue;
    const m = v.move, info = minfo(m);
    if (Math.abs(v.x - self.x) > 70 + info.reach) continue;
    const fh = (info.startup - v.moveT) - ctx.D;           // ticks until the box becomes live (now)
    const live = (info.hitEnd - v.moveT) - ctx.D;           // ticks of the active window left
    if (live < -1) continue;
    const ex = v.x + v.face * (m.lunge || 0) * (Math.max(0, Math.min(fh, 8)) + 4);
    if (!moveHits(m, (v.height || 9.2) / 9.2, ex, v.y, v.face, me, 3.0)) continue;
    if (!best || fh < best.fh) best = { e, v, m, info, fh, live };
  }
  if (best) {
    const key = best.e.slot + ':' + best.v.moveSlot + ':' + (now - ctx.D - best.v.moveT);
    const seen = mem.seen[best.e.slot];
    if (seen && seen.key === key) return false;
    mem.seen[best.e.slot] = { key };
    if (R() >= P.shieldReact) return false;                  // did not notice it
    const r = R(), strong = best.info.kind === 'smash' || best.info.dmg >= 12, dir = sgn(best.v.x - self.x) || -self.face;
    const isGrab = best.info.kind === 'grab' || best.v.moveSlot === 'grab' || best.v.moveSlot === 'dashGrab';
    if (isGrab) {                                            // shields lose to grabs: hop away / dodge
      if (P.level >= 3 && R() < P.t + 0.2 && !mem.script.length) {
        if (P.dodge > 0 && r < 0.5) queue(mem, [{ shield: true, y: DOWN, n: 3 }, { n: 1 }]); else queue(mem, fullHop(-dir * 0.8));
        bump('antiGrab'); return true;
      }
    } else if (P.dodge > 0 && r < P.dodge * 0.7 && best.fh >= 2 && !mem.script.length) {
      if (strong && r < P.dodge * 0.35) { queue(mem, [{ shield: true, y: DOWN, n: 3 }, { n: 1 }]); bump('spotDodge'); }
      else { queue(mem, [{ shield: true, x: -dir, n: 3 }, { n: 1 }]); bump('rollAway'); }
      return true;
    }
    mem.shieldUntil = now + clamp(best.live + 4, 6, 60);
    out.shield = true;
    if (R() < P.grabPunish && best.info.endlag >= 6) mem.grabAfter = now + Math.max(1, best.live + 1);
    bump('shield');
    return true;
  }
  const pj = projectileThreat(ctx, me);
  if (pj && pj.ttc <= (P.level >= 7 ? 4 : 14) && R() < P.shieldReact) { mem.shieldUntil = now + pj.ttc + 8; out.shield = true; bump('shieldProj'); return true; }
  return false;
}
function projectileThreat(ctx, me) {
  const { self, battle } = ctx;
  const pr = battle.projectiles;
  if (!pr || !pr.length) return null;
  let best = null;
  for (const p of pr) {
    if (!p || p.dead) continue;
    if (p.owner === self || p.owner === self.slot || p.owner === self.idx || p.slot === self.slot || p.ownerSlot === self.slot) continue;
    const own = typeof p.owner === 'number' ? (battle.fighters || []).find((f) => f && (f.slot === p.owner || f.idx === p.owner)) : p.owner;
    if (own && self.team != null && own.team === self.team) continue;
    const vx = p.vx || 0; if (!vx) continue;
    const dx = (me.x0 + me.x1) / 2 - p.x;
    if (dx * vx <= 0) continue;
    const r = p.r || p.radius || 3;
    if (p.y + r < me.y0 - 1 || p.y - r > me.y1 + 1) continue;
    const ttc = Math.max(0, (Math.abs(dx) - (me.x1 - me.x0) / 2 - r) / Math.abs(vx));
    if (ttc > 30) continue;
    if (!best || ttc < best.ttc) best = { p, ttc };
  }
  return best;
}

// ---------------------------------------------------------------- ground attack choice
const GROUND_CANDS = ['jab', 'forwardTilt', 'upTilt', 'downTilt', 'forwardSmash', 'upSmash', 'downSmash', 'grab', 'dashAttack'];
const SPECIAL_CANDS = ['sideSpecial', 'downSpecial'];   // FEEL PASS: the CPU used only the neutral special + up-B; now it also rushes / bursts and grabs more
function decideGround(ctx, edge) {
  const { self, mem, P, R, tg } = ctx;
  const st = self.state;
  const shielded = isShielding(tg);
  const vuln = tg.state === 'knockdown' || tg.state === 'dizzy' || tg.helpless || (P.level >= 5 && STUN.has(tg.state)) ||
    (tg.move && MOVE_STATES.has(tg.state) && (tg.moveT + ctx.D) > minfo(tg.move).hitEnd + 2 && P.punish > R());
  const running = st === 'run' || st === 'dash';
  const dx = tg.x - self.x, dir = sgn(dx) || self.face, adx = Math.abs(dx);
  let best = null, bs = 0;
  const cands = P.spcUse > 0 && !edge ? GROUND_CANDS.concat(SPECIAL_CANDS) : GROUND_CANDS;
  for (const slot of cands) {
    const m = self.moves && self.moves[slot]; if (!m || !m.boxes || !m.boxes.length) continue;
    if (slot === 'dashAttack' && !running) continue;
    if (slot === 'grab' && !(P.grab > 0)) continue;
    if (edge && (slot === 'dashAttack' || m.lunge)) continue;
    const ev = evalHit(ctx, slot, m, tg, false);
    if (!ev) continue;
    if (!(self.face === dir || adx < 2.5 || m.hitsBehind)) continue;       // must face them
    let w = scoreMove(ctx, ev, tg, vuln, shielded);
    if (slot === 'grab') w = shielded ? 1.2 : (vuln ? 0.9 : 0.55) * P.grab * 3.6;
    else if (slot === 'sideSpecial' || slot === 'downSpecial') w *= P.spcUse * 1.5;
    if (shielded && slot !== 'grab') w *= (0.4 + P.pressure);
    if (w <= 0) continue;
    w *= 1 + (R() - 0.5) * (0.3 + 1.7 * (1 - P.sharp));
    if (w > bs) { bs = w; best = { slot, m, ev }; }
  }
  if (!best && mem.projCool <= 0 && P.spcUse > 0 && adx > 28 && adx < 110 && Math.abs(tg.y - self.y) < 8 && !shielded && R() < P.spcUse * 0.18) {
    const m = self.moves && self.moves.neutralSpecial;
    if (m && (m.kind === 'projectile' || m.proj) && self.face === dir) {
      mem.projCool = 90; mem.atkCool = Math.round(P.cool * 0.7);
      queue(mem, [{ x: 0, y: 0, spc: true, n: 2 }, { n: 1 }]); bump('proj'); return true;
    }
  }
  if (!best) return false;
  if (R() > P.aggr * (vuln ? 1.25 : 1) * (shielded ? (0.4 + P.pressure) : 1)) return false;
  commitGround(ctx, best, dir, vuln);
  return true;
}
function commitGround(ctx, best, dir, vuln) {
  const { mem, P, R } = ctx;
  const slot = best.slot;
  const chg = vuln && P.level >= 5 && R() < 0.5 ? 6 + Math.floor(R() * 26) : 0;   // holding the C-stick charges the smash in the sim
  mem.atkCool = Math.max(4, Math.round(P.cool * (0.6 + R() * 0.8)));
  bump('atk:' + slot);
  switch (slot) {
    case 'jab': queue(mem, [{ x: 0, y: 0, atk: true, n: 2 }, { n: 1 }]); break;
    case 'forwardTilt': queue(mem, [{ x: dir * 0.45, n: 1 }, { x: dir * 0.45, atk: true, n: 2 }, { n: 1 }]); break;
    case 'upTilt': queue(mem, [{ y: UP * 0.55, n: 1 }, { y: UP * 0.55, atk: true, n: 2 }, { n: 1 }]); break;
    case 'downTilt': queue(mem, [{ y: DOWN * 0.66, n: 1 }, { y: DOWN * 0.66, atk: true, n: 2 }, { n: 1 }]); break;
    case 'forwardSmash': queue(mem, [{ cx: dir, n: 2 + chg }, { n: 1 }]); break;
    case 'upSmash': queue(mem, [{ cy: UP, n: 2 + chg }, { n: 1 }]); break;
    case 'downSmash': queue(mem, [{ cy: DOWN, n: 2 + chg }, { n: 1 }]); break;
    case 'grab': queue(mem, [{ grab: true, n: 2 }, { n: 1 }]); break;
    case 'sideSpecial': queue(mem, [{ x: dir * 0.8, n: 1 }, { x: dir * 0.8, spc: true, n: 2 }, { n: 1 }]); break;
    case 'downSpecial': queue(mem, [{ y: DOWN * 0.85, n: 1 }, { y: DOWN * 0.85, spc: true, n: 2 }, { n: 1 }]); break;
    case 'dashAttack': queue(mem, [{ x: dir, atk: true, n: 2 }, { x: dir, n: 1 }]); break;
    default: queue(mem, [{ atk: true, n: 2 }, { n: 1 }]);
  }
}
