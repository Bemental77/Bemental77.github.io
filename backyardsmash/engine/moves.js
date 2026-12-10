// engine/moves.js — per-kid move tables.
// Real kids (kids.json rosterId set) use design/movesets/<rosterId>.json, compacted by
// tools/asset-pipeline/engine-movesets.mjs into assets/movesets.json (this file's normalizeMoveset() does the parsing in both places).
// Every other kid gets the shared archetype scaled by kids.json `stats`.
// No DOM use at module level: safe to import from node.
import { loadJSON } from './sprites.js';

export const SLOTS = ['jab', 'jab2', 'dashAttack', 'forwardTilt', 'upTilt', 'downTilt', 'forwardSmash', 'upSmash', 'downSmash',
  'neutralAir', 'forwardAir', 'backAir', 'upAir', 'downAir', 'neutralSpecial', 'sideSpecial', 'upSpecial', 'downSpecial',
  'grab', 'pummel', 'forwardThrow', 'backThrow', 'upThrow', 'downThrow', 'taunt1', 'taunt2', 'taunt3'];

// ---------------- parsing helpers (tolerant of the free-text fields in the movesets) ----------------
function num(x) {
  if (x == null) return null;
  if (typeof x === 'number') return isFinite(x) ? x : null;
  if (typeof x === 'object') return num(x.value);
  const m = String(x).match(/-?\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
}
function range(x) {
  if (x == null) return null;
  if (Array.isArray(x)) return [num(x[0]), num(x[x.length - 1])];
  if (typeof x === 'number') return [x, x];
  const m = String(x).match(/(\d+)\s*[-–]\s*(\d+)/);
  if (m) return [parseInt(m[1], 10), parseInt(m[2], 10)];
  const n = num(x);
  return n == null ? null : [n, n];
}
function pickHit(m) {
  if (!m) return null;
  const lists = [];
  if (Array.isArray(m.hitboxes)) lists.push(m.hitboxes);
  if (m.hitbox && typeof m.hitbox === 'object') lists.push(Array.isArray(m.hitbox) ? m.hitbox : [m.hitbox]);
  if (m.jab1 && m.jab1.hitboxes) lists.push(m.jab1.hitboxes);
  if (Array.isArray(m.projectiles)) for (const p of m.projectiles) if (p.hitbox) lists.push([p.hitbox]);
  let best = null;
  for (const l of lists) for (const h of l) { const d = num(h.damage); if (d != null && (!best || d > num(best.damage))) best = h; }
  return best;
}
const attrNames = {
  w: ['weight'], walk: ['walkMaxSpeed', 'walkSpeed'], run: ['runSpeed'], air: ['airMaxSpeed', 'airSpeed'], grav: ['gravity'],
  term: ['terminalVelocity', 'fallSpeed'], hop: ['fullHopHeight'], sh: ['shortHopHeight'], ajh: ['airJumpHeight', 'doubleJumpHeight'],
  aj: ['airJumps', 'midairJumps'], js: ['jumpsquat', 'jumpsquatFrames'],
};
function attrOf(a, key) {
  for (const n of attrNames[key]) { const v = num(a && a[n]); if (v != null) return v; }
  return null;
}

function sizeOf(sc) {
  const small = /small/.test(sc), med = /medium/.test(sc), big = /large|tall/.test(sc);
  if (small && med) return 0.5;
  if (small) return 0;
  if (med && big) return 1.5;
  if (big) return 2;
  return 1;
}

// Parse one movesets/<id>.json into a compact, runtime-friendly object.
export function normalizeMoveset(j) {
  const out = { id: j.id, name: j.name, nick: j.nickname || null, arch: j.archetype || null, a: {}, m: {} };
  const at = j.attributes || {};
  for (const k of Object.keys(attrNames)) { const v = attrOf(at, k); if (v != null) out.a[k] = v; }
  const sc = String((at.sizeClass && (at.sizeClass.value || at.sizeClass)) || '').replace(/\(.*?\)/g, '').toLowerCase();
  out.a.size = sizeOf(sc);
  const byslot = {};
  for (const m of j.moves || []) byslot[m.slot] = m;
  const alias = { taunt1: ['taunt1', 'taunt'], jab: ['jab', 'rapidJab'] };
  for (const slot of SLOTS) {
    let m = null;
    for (const s of alias[slot] || [slot]) if (byslot[s]) { m = byslot[s]; break; }
    if (slot === 'jab2') { m = byslot.jab2 || (byslot.jab && byslot.jab.jab2 ? { ...byslot.jab, ...byslot.jab.jab2, slot: 'jab2', name: byslot.jab.name } : null); }
    if (!m) continue;
    const src = slot === 'jab' && m.jab1 ? { ...m, ...m.jab1 } : m;
    const e = { n: m.name || slot };
    if (m.concept) e.c = String(m.concept).slice(0, 160);
    const h = pickHit(src);
    const topDmg = num(src.damage), topAng = num(src.angle), topB = num(src.BKB != null ? src.BKB : src.bkb), topK = num(src.KBG != null ? src.KBG : src.kbg);
    const thr = src.throw && typeof src.throw === 'object' ? src.throw : null;
    const pick = (hv, tv, thv) => (thr && thv != null ? thv : hv != null ? hv : tv);
    e.d = pick(h ? num(h.damage) : null, topDmg, thr ? num(thr.damage) : null);
    e.g = pick(h ? num(h.angle) : null, topAng, thr ? num(thr.angle) : null);
    e.b = pick(h ? num(h.bkb) : null, topB, thr ? num(thr.bkb) : null);
    e.k = pick(h ? num(h.kbg) : null, topK, thr ? num(thr.kbg) : null);
    if (h && num(h.radius) != null) e.r = num(h.radius);
    if (h && Array.isArray(h.offset)) e.o = num(h.offset[0]);
    const st = num(src.startup);
    const act = range(src.active) || (h && range(h.frames)) || null;
    if (st != null) e.s = st;
    if (act) { e.a0 = act[0]; e.a1 = act[1]; }
    const tf = num(src.totalFrames);
    const el = num(src.endlag);
    if (tf != null) e.t = tf; else if (act && el != null) e.t = act[1] + el;
    if (thr && num(thr.releaseFrame) != null) e.rel = num(thr.releaseFrame);
    else if (num(src.releaseFrame) != null) e.rel = num(src.releaseFrame);
    const ch = src.chargeable && typeof src.chargeable === 'object' ? src.chargeable : null;
    if (ch && num(ch.maxMult)) e.cm = num(ch.maxMult);
    if (Array.isArray(src.projectiles) && src.projectiles[0]) {
      const p = src.projectiles[0];
      const sp = num(p.velocity), life = num(p.lifetime);
      e.p = { v: sp, l: life, r: p.hitbox && num(p.hitbox.radius) };
    }
    if (e.d == null && e.g == null && e.b == null && slot !== 'taunt1' && slot !== 'taunt2' && slot !== 'taunt3') { /* no numbers parsed: archetype fills in */ }
    out.m[slot] = e;
  }
  return out;
}

// ---------------- archetype (shared moves for kids without a moveset) ----------------
// [startup, hitEnd, total, dmg, angle, bkb, kbg, reach, radius]   (ticks, %, degrees, px)
const ARCH = {
  jab:          [3, 6, 20, 3, 361, 8, 30, 22, 17],
  jab2:         [4, 7, 26, 4, 40, 30, 50, 24, 18],
  dashAttack:   [8, 18, 40, 8, 50, 40, 75, 26, 20],
  forwardTilt:  [7, 11, 28, 9, 361, 25, 80, 28, 19],
  upTilt:       [6, 11, 28, 8, 80, 25, 90, 24, 21],
  downTilt:     [5, 9, 24, 6, 75, 18, 70, 28, 18],
  forwardSmash: [14, 19, 48, 16, 38, 35, 102, 32, 23],
  upSmash:      [12, 18, 48, 15, 82, 30, 100, 26, 26],
  downSmash:    [10, 17, 46, 14, 28, 30, 90, 30, 28],
  neutralAir:   [5, 19, 30, 7, 361, 15, 70, 14, 24],
  forwardAir:   [9, 15, 32, 10, 45, 30, 85, 26, 20],
  backAir:      [7, 13, 30, 11, 140, 30, 92, 26, 20],
  upAir:        [6, 12, 28, 8, 85, 25, 85, 18, 22],
  downAir:      [11, 17, 34, 9, 270, 20, 70, 14, 20],
  neutralSpecial: [12, 14, 32, 7, 361, 20, 45, 24, 14],
  sideSpecial:  [10, 26, 44, 11, 40, 30, 90, 22, 22],
  upSpecial:    [5, 26, 42, 5, 82, 40, 60, 16, 24],
  downSpecial:  [8, 15, 36, 9, 361, 30, 80, 6, 36],
  grab:         [6, 9, 32, 0, 0, 0, 0, 24, 16],
  pummel:       [2, 4, 12, 2, 0, 0, 0, 0, 0],
  forwardThrow: [8, 8, 30, 8, 40, 55, 60, 0, 0],
  backThrow:    [9, 9, 32, 9, 145, 55, 65, 0, 0],
  upThrow:      [8, 8, 30, 7, 88, 60, 60, 0, 0],
  downThrow:    [6, 6, 28, 5, 80, 40, 50, 0, 0],
  taunt1:       [0, 0, 72, 0, 0, 0, 0, 0, 0],
  taunt2:       [0, 0, 72, 0, 0, 0, 0, 0, 0],
  taunt3:       [0, 0, 72, 0, 0, 0, 0, 0, 0],
};
const ARCH_NAMES = {
  jab: 'Quick Jab', jab2: 'Follow-Up', dashAttack: 'Dash Tackle', forwardTilt: 'Stiff Arm', upTilt: 'Uppercut', downTilt: 'Low Sweep',
  forwardSmash: 'Power Shove', upSmash: 'Sky Hook', downSmash: 'Ground Sweep', neutralAir: 'Spin Kick', forwardAir: 'Air Punch',
  backAir: 'Back Kick', upAir: 'Head Butt', downAir: 'Stomp', neutralSpecial: 'Football Throw', sideSpecial: 'Charge Rush',
  upSpecial: 'Super Leap', downSpecial: 'Ground Pound', grab: 'Grab', pummel: 'Pummel', forwardThrow: 'Forward Toss',
  backThrow: 'Back Toss', upThrow: 'Up Toss', downThrow: 'Pile Driver', taunt1: 'Taunt', taunt2: 'Taunt', taunt3: 'Taunt',
};

const KIND = {
  jab: 'jab', jab2: 'jab', dashAttack: 'dash', forwardTilt: 'tilt', upTilt: 'tilt', downTilt: 'tilt',
  forwardSmash: 'smash', upSmash: 'smash', downSmash: 'smash',
  neutralAir: 'aerial', forwardAir: 'aerial', backAir: 'aerial', upAir: 'aerial', downAir: 'aerial',
  neutralSpecial: 'projectile', sideSpecial: 'rush', upSpecial: 'recover', downSpecial: 'burst',
  grab: 'grab', pummel: 'pummel', forwardThrow: 'throw', backThrow: 'throw', upThrow: 'throw', downThrow: 'throw',
  taunt1: 'taunt', taunt2: 'taunt', taunt3: 'taunt',
};
// which AKOS animation each move plays
const ANIM = {
  jab: 'attack1', jab2: 'attack1', dashAttack: 'attack2', forwardTilt: 'attack1', upTilt: 'attack1', downTilt: 'attack1',
  forwardSmash: 'attack2', upSmash: 'attack2', downSmash: 'attack2', neutralAir: 'attack1', forwardAir: 'attack1', backAir: 'attack2',
  upAir: 'attack1', downAir: 'attack2', neutralSpecial: 'throw', sideSpecial: 'attack2', upSpecial: 'attack2', downSpecial: 'attack2',
  grab: 'throw', pummel: 'attack1', forwardThrow: 'throw', backThrow: 'throw', upThrow: 'throw', downThrow: 'throw',
  taunt1: 'taunt', taunt2: 'taunt', taunt3: 'taunt',
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const U = 3.0; // px per movesets "u"

function finalizeMove(slot, arch, e, stats, sizeMul) {
  // arch = defaults [startup, hitEnd, total, dmg, angle, bkb, kbg, reach, radius]; e = parsed data (may be undefined)
  const kind = KIND[slot];
  const m = { slot, kind, anim: ANIM[slot] || 'attack1', name: (e && e.n) || ARCH_NAMES[slot] || slot, flavor: (e && e.c) || '', fromData: !!e };
  let [s, h1, t, d, g, b, k, reach, rad] = arch;
  if (e) {
    if (e.s != null && e.s > 0) { const delta = e.s - s; s = e.s; h1 += delta; t += delta; }
    if (e.a1 != null && e.a1 >= s) h1 = e.a1;
    if (e.t != null && e.t >= h1 + 4) t = e.t; else if (t < h1 + 6) t = h1 + 6;
    if (e.d != null) d = e.d;
    if (e.g != null) g = e.g;
    if (e.b != null) b = e.b;
    if (e.k != null) k = e.k;
    if (e.r != null) rad = clamp(rad * (0.8 + e.r / 12), rad * 0.85, rad * 1.3);
    if (e.cm) m.chargeMax = e.cm;
    if (e.rel) m.release = e.rel;
    if (e.p) m.projData = e.p;
  }
  // readability clamps (movesets have 2-frame jabs; players need to see a wind-up)
  const spd = clamp(stats.speed || 1, 0.7, 1.4);
  s = clamp(Math.round(s / Math.sqrt(spd)), kind === 'jab' ? 3 : 4, 40);
  h1 = Math.max(s + 2, Math.round(h1 / Math.sqrt(spd)));
  t = clamp(Math.round(t / Math.sqrt(spd)), h1 + 6, kind === 'smash' ? 90 : 120);
  if (kind === 'taunt') { s = 0; h1 = 0; t = clamp(t, 48, 110); }
  const pw = clamp(stats.power || 1, 0.7, 1.4);
  if (kind !== 'grab' && kind !== 'taunt') {
    d = clamp(d * pw, 1, 40);
    k = clamp(k * Math.sqrt(pw), 0, 220);
  }
  Object.assign(m, { startup: s, hitEnd: h1, total: t, dmg: d, angle: g, bkb: b, kbg: k,
    reach: reach * sizeMul, radius: rad * sizeMul, zr: kind === 'aerial' ? 56 : kind === 'smash' ? 46 : 42 });
  if (kind === 'smash') m.chargeMax = m.chargeMax || 1.4;
  if (kind === 'projectile') {
    const pd = m.projData || {};
    m.proj = { speed: clamp((pd.v != null ? pd.v * 1.5 : 6.5), 4.5, 9), life: clamp(pd.l != null ? pd.l + 10 : 55, 34, 80), radius: clamp(10 + (pd.r || 2) * 1.2, 10, 18) };
    delete m.projData;
  }
  if (kind === 'rush') m.lunge = 8 + 2.2 * (stats.run || 1);      // px per tick during active frames
  if (kind === 'dash') m.lunge = 5.6 * (stats.run || 1);
  if (kind === 'recover') m.rise = 9.2;                           // vz applied
  return m;
}

// Convert movesets attributes (u units) and kids.json stats (1.0-neutral multipliers) into px/tick physics numbers.
export function buildAttrs(a, stats) {
  const st = Object.assign({ weight: 1, run: 1, air: 1, jump: 1, fall: 1, power: 1, speed: 1 }, stats || {});
  const runN = a && a.run != null ? clamp(a.run / 1.75, 0.7, 1.45) : clamp(st.run, 0.7, 1.45);
  const walkN = a && a.walk != null ? clamp(a.walk / 1.0, 0.7, 1.4) : runN;
  const airN = a && a.air != null ? clamp(a.air / 1.0, 0.75, 1.4) : clamp(st.air, 0.75, 1.4);
  const hopN = a && a.hop != null ? clamp(a.hop / 32, 0.8, 1.2) : clamp(st.jump, 0.8, 1.25);
  const gravN = a && a.grav != null ? clamp(a.grav / 0.095, 0.75, 1.3) : clamp(st.fall, 0.75, 1.3);
  const termN = a && a.term != null ? clamp(a.term / 1.6, 0.8, 1.3) : clamp(st.fall, 0.8, 1.3);
  const weight = a && a.w != null ? clamp(a.w / 100, 0.6, 1.3) : clamp(st.weight, 0.6, 1.3);
  const size = a && a.size != null ? a.size : 1;
  const grav = 0.46 * gravN;
  const jumpH = 72 * hopN;                                                // full-hop height in px
  return {
    weight, size, radius: 13 + size * 2,
    walk: 2.3 * walkN, run: 4.7 * runN, groundAccel: 0.62, friction: 0.5,
    airSpeed: 3.0 * airN, airAccel: 0.26,
    gravity: grav, terminal: 9.5 * termN,
    jumpV: Math.sqrt(2 * grav * jumpH), shortV: Math.sqrt(2 * grav * jumpH * 0.45),
    airJumpV: Math.sqrt(2 * grav * jumpH * 0.88),
    airJumps: a && a.aj != null ? Math.max(1, Math.round(a.aj)) : 1,
    jumpsquat: clamp(Math.round(a && a.js != null ? a.js : 4), 3, 6),
    power: st.power, speed: st.speed, stats: st,
  };
}

// kidInfo = kids.json entry {id, rosterId, name, label, stats}; data = loaded movesets.json table ({rosterId: normalized}) or null
export function buildMoveset(kidInfo, data) {
  const info = kidInfo || {};
  const nm = data && info.rosterId && data[info.rosterId] ? data[info.rosterId] : null;
  const stats = Object.assign({ weight: 1, run: 1, air: 1, jump: 1, fall: 1, power: 1, speed: 1 }, info.stats || {});
  const attrs = buildAttrs(nm ? nm.a : null, stats);
  const sizeMul = clamp(0.88 + attrs.size * 0.12, 0.88, 1.15);
  const moves = {};
  for (const slot of SLOTS) {
    const e = nm && nm.m[slot];
    moves[slot] = finalizeMove(slot, ARCH[slot], e, stats, sizeMul);
  }
  // taunts: if the kid has fewer than 3, reuse taunt1
  for (const s of ['taunt2', 'taunt3']) if (!(nm && nm.m[s])) { moves[s] = moves.taunt1; }
  return { id: info.id, rosterId: (nm && info.rosterId) || null, source: nm ? 'moveset:' + info.rosterId : 'archetype', name: info.name || info.label || info.id,
    nickname: nm ? nm.nick : null, attrs, moves };
}

// ---------------- loading ----------------
let dataPromise = null;
let dataSync = null;
export function loadMoveData() {
  if (!dataPromise) dataPromise = loadJSON('movesets.json').then((d) => { dataSync = d; return d; });
  return dataPromise;
}
export function moveDataSync() { return dataSync; }
export function getMoveset(kidInfo) { return buildMoveset(kidInfo, dataSync); }

// ---------------- knockback (Smash 4 style, tuned to this engine's px/tick units) ----------------
export const KB_SCALE = 0.072;       // launch speed (px/tick) per knockback unit (battle.js scales it by arena size)
export function knockbackUnits(percentAfter, damage, weight, bkb, kbg) {
  const w = weight * 100;
  const base = ((percentAfter / 10 + (percentAfter * damage) / 20) * (200 / (w + 100)) * 1.4 + 18) * (kbg / 100) + bkb;
  return base;
}
