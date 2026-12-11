// engine/moves.js — per-kid attributes and move tables for the 2D (side-view) platform fighter. Melee-style numbers.
//
//  * Real kids (kids.json `rosterId`, 29 of the 67) use design/movesets/<rosterId>.json, compacted by
//    tools/asset-pipeline/engine-movesets.mjs into assets/movesets.json (normalizeMoveset() does the parsing in both places).
//  * Every other kid gets the shared archetype scaled by kids.json `stats` (speed -> frame data, power -> damage / knockback).
//  * All 67 kids end up with all 30 SLOTS. Values from the movesets are clamped per slot (see SPEC.lim) so a free-text typo
//    can never make a broken move, but the character stays: heavy hitters hit harder, fast kids are faster.
//  * No DOM, no fetch at module level: safe to import from node (loadMoveData has a node/injected path).
//
// Geometry: Move.boxes are circles in u relative to the FEET origin, facing +1 (x forward, y up), authored for a 9.2u tall kid.
// The sim scales them by height/9.2 (contract 6.3). Frame numbers are "ticks since move start, first tick = 1".
//
// Fields beyond the bare contract (all optional; a sim that ignores them still plays sensibly, "strongest box wins"):
//   box.angle      launch angle of THIS box (degrees, same convention as Move.angle). Boxes without it use Move.angle.
//                  Move.angle is always the NON-spike angle of the move; a spike (dair / some fair sweet spots) lives on the sweet box.
//   box.t0/box.t1  move ticks (inclusive) between which this box is live (default startup..hitEnd). Clean/late windows.
//   Move.drift     {vx,vy} per-tick motion of every box while active (swings).
//   Move.away      true: horizontal launch direction is "away from the attacker's centre" (nair, burst, dsmash back hit, getup).
//   Move.landLag   aerial / special landing lag, Move.autoCancel {before,after}: landing at move tick t < before or t > after costs only `landing` lag.
//   Move.lunge     u/tick forward velocity during startup..hitEnd (dash attack, side special).
//   Move.rise      u/tick vertical velocity during startup..hitEnd (up special); helplessAfter:true leaves special-fall.
//   Move.proj      { speed, life, r, gravity, bounces, y, dx, vy, dmg, angle, bkb, kbg } (neutral special; spawned on tick `startup`)
//   Move.noFlinch  armor: while the move runs (up to hitEnd+2) hits do damage but no flinch (battle.js -> specials.onHit); breaks on kb >= 105.
//   Move.sp / spp / vis / spLabel   special TYPE of the four special slots (engine/specials.js), its integer params, the ISO anim recipe render.js merges over MOVE_VIS, a label.
//   Move.noHit     the move has boxes (for the AI / debug) but deals no hit by itself (counter, buff, absorb, command grab).
//   Move.rehit     ticks between repeated hits of the same box on the same victim (flurry, spin).
//   Move.release   throws: tick the victim is thrown (== startup == hitEnd).
//
// Angles are relative to the attacker's facing AT MOVE START. backAir / backThrow are already mirrored (> 90) so they point behind.

import { pow as dpow } from './dmath.js';   // deterministic pow (identical in every JS engine: online lockstep)
import * as SP from './specials.js';        // special-move library (types) + archetype styling; the per-kid kit comes from movesets.json `_kits`

export const SLOTS = ['jab', 'jab2', 'dashAttack', 'forwardTilt', 'upTilt', 'downTilt', 'forwardSmash', 'upSmash', 'downSmash',
  'neutralAir', 'forwardAir', 'backAir', 'upAir', 'downAir', 'neutralSpecial', 'sideSpecial', 'upSpecial', 'downSpecial',
  'grab', 'dashGrab', 'pummel', 'forwardThrow', 'backThrow', 'upThrow', 'downThrow', 'getupAttack', 'ledgeAttack', 'taunt1', 'taunt2', 'taunt3'];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const isNum = (x) => typeof x === 'number' && isFinite(x);
const rn = (x, p = 2) => { const m = dpow(10, p); return Math.round(x * m) / m; };

// ======================================================================================
// 1. Parsing (tolerant of the free-text fields in design/movesets/*.json)
// ======================================================================================
function firstNum(s) {
  const m = /\d+(?:\.\d+)?/.exec(s);
  return m ? parseFloat(m[0]) : null;
}
function num(x) {
  if (x == null) return null;
  if (typeof x === 'number') return isFinite(x) ? x : null;
  if (Array.isArray(x)) return num(x[0]);
  if (typeof x === 'object') return num(x.value);
  return firstNum(String(x));
}
// "jab1 2% (3% tip)" -> numbers only from the part that is not a label / frame count / parenthetical
function stripJunk(s) {
  return String(s).replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b[A-Za-z]+\d+(?:\.\d+)?\b/g, ' ')         // jab1, J2, x3, x1.4
    .replace(/\b\d+(?:\.\d+)?-[A-Za-z]+\b/g, ' ')        // 3-layer, 5-frame
    .replace(/\b(?:spin|hit|jab|part|stage|phase|step|swing|kick|punch|pass|bounce|loop|cycle|word|page|dot|slice|slap|stroke|strike|knee|tap|press|pip|layer|input|wave|stab|bump|slide|jump|lap)\s+\d+\b/gi, ' ')   // "Spin 1 5%"
    .replace(/\b\d+(?:\.\d+)?\s*(?:frames?|f)\b/gi, ' ');
}
const CHARGE_CUT = /(?<!un)charged|\bfull(?:y)?\b|\bmax(?:imum)?\b|\bup to\b|\bto\s+\d/i;
const CHARGED_VALUE = /^\W*\d+(?:\.\d+)?\s*%?\s*(?:fully|full|max|(?<!un)charged)/i;
const SKIP_KEY = /(?<!un)charged|full|max|amplif|per[A-Z]|roll|fill|bonus|shield/i;

function pieces(x) {
  if (x == null) return [];
  if (typeof x === 'number') return [x];
  if (Array.isArray(x)) return x.flatMap(pieces);
  if (typeof x === 'object') {
    if ('value' in x) return pieces(x.value);
    const out = [];
    for (const [k, v] of Object.entries(x)) { if (SKIP_KEY.test(k)) continue; out.push(...pieces(v).slice(0, 1)); }
    return out;
  }
  return String(x).split(/\s*[\/;|]\s*|\s*,\s+(?=[A-Za-z])/);
}
// ordered list of the numbers of a "jab1 2% / jab2 2.5% / finisher 3%"-style field (charged variants dropped)
function segs(x, multi, pct) {
  const out = [];
  for (const p of pieces(x)) {
    if (typeof p === 'number') { if (isFinite(p)) out.push(p); continue; }
    for (const part of multi ? String(p).split('+') : [String(p)]) {
      let s = part.replace(/\([^)]*\)/g, ' ');
      if (CHARGED_VALUE.test(s)) continue;
      const cut = CHARGE_CUT.exec(s);
      if (cut) s = s.slice(0, cut.index);
      const times = multi ? /\bx\s*(\d+)\b/i.exec(s) : null;
      const clean = stripJunk(s);
      const pm = pct ? /(\d+(?:\.\d+)?)\s*%/.exec(clean) : null;      // damage: prefer the number that carries a %
      const n = pm ? parseFloat(pm[1]) : firstNum(clean);
      if (n != null) out.push(times ? n * parseInt(times[1], 10) : n);
    }
  }
  return out;
}
// "4-7 (clean), 8-24 (late)" -> [[4,7],[8,24]]; "4-25 (clean 4-7, late 8-25)" -> [[4,7],[8,25]]
function rangesOf(x) {
  if (x == null) return [];
  if (Array.isArray(x)) {
    if (x.length === 2 && x.every(isNum)) return [[x[0], x[1]]];
    return x.flatMap(rangesOf);
  }
  if (typeof x === 'number') return [[x, x]];
  const s = String(x);
  const scan = (t) => { const o = []; for (const m of t.matchAll(/(\d+)\s*[-–]\s*(\d+)/g)) { const a = +m[1], b = +m[2]; if (b >= a) o.push([a, b]); } return o; };
  const outer = scan(s.replace(/\([^)]*\)/g, ' '));
  const inner = [];
  for (const m of s.matchAll(/\(([^)]*)\)/g)) inner.push(...scan(m[1]));
  if (outer.length === 1 && inner.length >= 2 && inner.every(([a, b]) => a >= outer[0][0] && b <= outer[0][1])) return inner;
  return outer.length ? outer : inner;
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
  w: ['weight'], walk: ['walkMaxSpeed', 'walkSpeed'], run: ['runSpeed'], dash: ['initialDashSpeed', 'initialDash'],
  fric: ['groundFriction', 'traction'], air: ['airMaxSpeed', 'airSpeed'], aa: ['airAccel', 'airAcceleration'], af: ['airFriction'],
  grav: ['gravity'], term: ['terminalVelocity', 'fallSpeed'], ff: ['fastFallVelocity', 'fastFallSpeed'],
  hop: ['fullHopHeight'], sh: ['shortHopHeight'], ajh: ['airJumpHeight', 'doubleJumpHeight', 'midairJumpHeight'],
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

const ALIAS = {
  jab: ['jab', 'rapidJab'], taunt1: ['taunt1', 'taunt'], dashGrab: ['dashGrab'],
  getupAttack: ['getupAttack', 'getUpAttack', 'getUpAttackFaceUp', 'getUpAttackFaceDown', 'getUpAttackTrip'],
  ledgeAttack: ['ledgeAttack', 'ledgeAttackSlow'],
};
const MULTI_RE = /final|finisher|\d\s*%?\s*x\s*\d|\d\s*%?\s*\+\s*\d|hit\d|\blink|multi/i;
const SPIKE = (a) => a >= 225 && a <= 315;
const NO_MULTI = new Set(['neutralSpecial', 'sideSpecial', 'upSpecial', 'downSpecial', 'grab', 'dashGrab', 'pummel', 'taunt1', 'taunt2', 'taunt3']);

// One move of a movesets/<id>.json -> compact entry. Keys: n name, c concept, d/g/b/k = damage/angle/bkb/kbg of the representative hit
// (multi-hit moves: total damage + the finisher's knockback), d2/g2/b2/k2 = second distinct hit (sourspot / late hit),
// f = [d,g,b,k] jab finisher, s startup, a0/a1 first active range, A all active ranges (when more than one), t total, el endlag,
// ll landing lag, ac [before,after] autocancel, rel release frame, cm charge max, p projectile {v,vy,l,r,g}, ru rise distance, ar armor.
function parseMove(slot, m) {
  const src = slot === 'jab' && m.jab1 ? { ...m, ...m.jab1 } : m;
  const fr = src.frames && typeof src.frames === 'object' && !Array.isArray(src.frames) ? src.frames : {};
  const get = (...ks) => { for (const k of ks) { if (src[k] != null) return src[k]; if (fr[k] != null) return fr[k]; } return undefined; };
  const thr = src.throw && typeof src.throw === 'object' ? src.throw : null;
  const e = { n: m.name || slot };
  if (m.concept) e.c = String(m.concept).slice(0, 160);

  const dRaw = thr && thr.damage != null ? thr.damage : get('damage');
  const gRaw = thr && thr.angle != null ? thr.angle : get('angle');
  const bRaw = thr && thr.bkb != null ? thr.bkb : get('bkb', 'BKB');
  const kRaw = thr && thr.kbg != null ? thr.kbg : get('kbg', 'KBG');
  const dText = typeof dRaw === 'string' ? dRaw : JSON.stringify(dRaw == null ? '' : dRaw);
  const isJab = slot === 'jab' || slot === 'jab2';
  const multi = !isJab && !NO_MULTI.has(slot) && (MULTI_RE.test(dText.replace(/\([^)]*\)/g, ' ')) || /\d\s*%?\s*total/i.test(dText));

  let D = segs(dRaw, multi, true), G = segs(gRaw), B = segs(bRaw), K = segs(kRaw);
  const h = pickHit(src);
  if (!D.length && h && num(h.damage) != null) D = [num(h.damage)];
  if (!G.length && h && num(h.angle) != null) G = [num(h.angle)];
  if (!B.length && h && num(h.bkb) != null) B = [num(h.bkb)];
  if (!K.length && h && num(h.kbg) != null) K = [num(h.kbg)];

  const at = (arr, i) => (arr.length ? arr[Math.min(i, arr.length - 1)] : null);
  if (multi && D.length > 1) {
    const tot = /(\d+(?:\.\d+)?)\s*%?\s*total/i.exec(dText) || /total\s*(\d+(?:\.\d+)?)/i.exec(dText) || /=\s*(\d+(?:\.\d+)?)/.exec(dText);
    e.d = tot ? Math.max(parseFloat(tot[1]), D[0]) : D.reduce((x, y) => x + y, 0);
    // several hits collapse into one: total damage, the finisher's angle / bkb, and 90% of its kbg (the summed damage already adds knockback)
    e.g = at(G, G.length - 1); e.b = at(B, B.length - 1); e.k = at(K, K.length - 1);
    if (e.k != null) e.k = Math.round(e.k * 0.9);
  } else {
    e.d = D.length ? D[0] : null; e.g = at(G, 0); e.b = at(B, 0); e.k = at(K, 0);
    if (D.length > 1) { e.d2 = D[1]; e.g2 = G.length > 1 ? G[1] : null; e.b2 = at(B, 1); e.k2 = at(K, 1); }
  }
  if (isJab && D.length > 1) {          // jab finisher = the LAST listed hit (jab3 / finisher / shove)
    const li = D.length - 1;
    e.f = [D[li], at(G, G.length > li ? li : G.length - 1), at(B, li), at(K, li)];
  }
  for (const k of ['d', 'g', 'b', 'k', 'd2', 'g2', 'b2', 'k2']) if (e[k] == null) delete e[k];

  const startupRaw = get('startup');
  const st = startupRaw == null ? null : firstNum(stripJunk(typeof startupRaw === 'object' ? JSON.stringify(startupRaw) : startupRaw));
  const aRaw = get('active', 'activeFrames');
  let ranges = rangesOf(aRaw);
  if (!ranges.length && h && Array.isArray(h.frames)) ranges = rangesOf(h.frames);
  if (!ranges.length && typeof aRaw === 'number') ranges = [[st != null ? st : aRaw, Math.max(aRaw, st != null ? st : aRaw)]];
  if (st != null && st > 0) e.s = st;
  else if (ranges.length) e.s = ranges[0][0];
  if (ranges.length) {
    e.a0 = ranges[0][0]; e.a1 = ranges[0][1];
    if (ranges.length > 1) e.A = ranges.slice(0, 4);
  }
  const lastActive = num(get('lastActiveFrame'));
  const tf = num(get('totalFrames'));
  const el = num(get('endlag'));
  if (el != null) e.el = el;
  if (tf != null) e.t = tf;
  else if (el != null && (lastActive != null || ranges.length)) {
    const end = Math.max(lastActive != null ? lastActive : 0, ranges.length ? Math.max(...ranges.map((r) => r[1])) : 0);
    if (end > 0) e.t = end + el;
  }
  if (thr && num(thr.releaseFrame) != null) e.rel = num(thr.releaseFrame);
  else if (num(src.releaseFrame) != null) e.rel = num(src.releaseFrame);

  // landing lag: "16 / 8" (normal / L-cancelled), "16 (8 L-cancelled)", "L-cancelled 7 / normal 15" -> the larger = normal
  const llRaw = get('landingLag');
  if (llRaw != null) {
    const ns = (String(llRaw).match(/\d+(?:\.\d+)?/g) || []).map(parseFloat);
    if (ns.length) e.ll = ns.length > 1 ? Math.max(ns[0], ns[1]) : ns[0];
  }
  const llc = num(get('lCancelledLandingLag', 'lCancelLandingLag', 'lCancelledLanding', 'lCancelLanding'));
  if (llc != null) e.ll = Math.max(e.ll || 0, llc * 2);
  const acRaw = get('autoCancel', 'autocancelWindows');
  if (acRaw != null) {
    const nums = (JSON.stringify(acRaw).match(/\d+/g) || []).map(Number);
    if (nums.length >= 3) e.ac = [nums[1] + 1, nums[2] - 1];     // "frames 1-3 and 26+" -> land with short lag when t < 4 or t > 25
  }

  const ch = src.chargeable && typeof src.chargeable === 'object' ? src.chargeable : null;
  if (ch && num(ch.maxMult)) e.cm = num(ch.maxMult);
  const notes = String(get('hitboxNotes') || '');
  if (src.armor || (/armor/i.test(notes) && !/no armor|not armor/i.test(notes))) e.ar = 1;

  // projectile data (neutral special): structured entry or text
  const pr = Array.isArray(src.projectiles) && src.projectiles[0] ? src.projectiles[0] : null;
  const actText = typeof aRaw === 'string' ? aRaw : '';
  const lifeM = /(?:lives?|lasts?|lifetime|flies|travels?|rolls?|projectile)[^0-9]{0,26}(\d{2,3})\s*(?:frames|f\b)/i.exec(actText) || /(\d{2,3})\s*frames/i.exec(actText);
  if (pr || lifeM) {
    const p = {};
    if (pr) {
      const vel = pr.velocity;
      if (Array.isArray(vel)) { p.v = num(vel[0]); p.vy = num(vel[1]); } else if (num(vel) != null) p.v = num(vel);
      if (num(pr.lifetime) != null) p.l = num(pr.lifetime);
      if (num(pr.gravity) != null) p.g = num(pr.gravity);
      if (pr.hitbox && num(pr.hitbox.radius) != null) p.r = num(pr.hitbox.radius);
    }
    if (p.l == null && lifeM) p.l = parseInt(lifeM[1], 10);
    if (p.r == null && h && num(h.radius) != null) p.r = num(h.radius);
    for (const k of Object.keys(p)) if (p[k] == null) delete p[k];
    if (Object.keys(p).length) e.p = p;
  }
  const rise = /rises?\s+(?:about\s+)?(\d+(?:\.\d+)?)\s*(?:u\b|units?)/i.exec(notes + ' ' + String(m.concept || ''));
  if (rise) e.ru = parseFloat(rise[1]);
  return e;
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
  for (const slot of SLOTS) {
    let m = null;
    for (const s of ALIAS[slot] || [slot]) if (byslot[s]) { m = byslot[s]; break; }
    if (slot === 'jab2') m = byslot.jab2 || (byslot.jab && byslot.jab.jab2 ? { ...byslot.jab, ...byslot.jab.jab2, slot: 'jab2', name: byslot.jab.name } : null);
    if (!m && /^taunt[123]$/.test(slot) && Array.isArray(j.taunts)) {
      const t = j.taunts.find((x) => x && x.slot === slot) || j.taunts[+slot[5] - 1];
      if (t) m = { slot, name: t.name, concept: t.concept };
    }
    if (!m) continue;
    out.m[slot] = parseMove(slot, m);
  }
  return out;
}

// ======================================================================================
// 2. Archetype + per-slot limits (Melee frame data)
// ======================================================================================
// a = [startup, hitEnd, total, dmg, angle, bkb, kbg]; lim = [sMin,sMax, actMin,actMax, tMin,tMax, dMin,dMax, bMin,bMax, kMin,kMax]
// sour = [dmgMul, kbgMul, bkbMul] of the non-sweet box.
const SPEC = {
  jab:        { kind: 'jab',   anim: 'attack1',    name: 'Quick Jab',      a: [3, 5, 16, 3, 361, 8, 40],      lim: [2, 4, 2, 3, 13, 21, 1.5, 4, 0, 14, 20, 60] },
  jab2:       { kind: 'jab',   anim: 'attack2',    name: 'Follow-Up',      a: [3, 5, 21, 4, 40, 25, 65],      lim: [2, 5, 2, 4, 16, 28, 2, 6, 10, 40, 40, 90] },
  dashAttack: { kind: 'dash',  anim: 'attack2',    name: 'Dash Tackle',    a: [6, 15, 38, 8.5, 45, 40, 75],   lim: [5, 9, 5, 14, 28, 46, 6, 14, 20, 60, 55, 95] },
  forwardTilt: { kind: 'tilt', anim: 'attack1',    name: 'Stiff Arm',      a: [6, 9, 26, 9.5, 361, 18, 95],   lim: [5, 9, 3, 5, 20, 32, 7, 12, 5, 40, 70, 110], sour: [0.8, 0.92, 0.9] },
  upTilt:     { kind: 'tilt',  anim: 'attack1',    name: 'Uppercut',       a: [5, 10, 24, 8, 85, 25, 100],    lim: [4, 8, 4, 7, 19, 30, 5, 11, 10, 45, 70, 115], sour: [0.85, 0.92, 0.9] },
  downTilt:   { kind: 'tilt',  anim: 'attack1',    name: 'Low Sweep',      a: [5, 8, 22, 6.5, 25, 20, 80],    lim: [4, 8, 3, 5, 16, 26, 4, 9, 5, 40, 40, 95], sour: [0.85, 0.92, 0.9] },
  forwardSmash: { kind: 'smash', anim: 'attack2',  name: 'Power Shove',    a: [14, 17, 46, 17, 38, 30, 100],  lim: [11, 20, 2, 5, 38, 62, 13, 24, 22, 42, 85, 112], sour: [0.78, 0.92, 0.85] },
  upSmash:    { kind: 'smash', anim: 'attack2',    name: 'Sky Hook',       a: [11, 16, 44, 15, 88, 30, 100],  lim: [9, 16, 3, 7, 36, 56, 12, 22, 22, 42, 85, 112], sour: [0.8, 0.92, 0.85] },
  downSmash:  { kind: 'smash', anim: 'kick_swing', name: 'Ground Sweep',   a: [8, 12, 44, 14, 28, 30, 90],    lim: [7, 14, 3, 8, 36, 56, 11, 20, 18, 40, 70, 100], sour: [0.9, 0.95, 0.9] },
  neutralAir: { kind: 'aerial', anim: 'attack1',   name: 'Spin Kick',      a: [5, 19, 31, 8, 361, 15, 85],    lim: [3, 7, 6, 24, 20, 42, 6, 12, 0, 28, 70, 100], sour: [0.62, 0.85, 0.45] },
  forwardAir: { kind: 'aerial', anim: 'attack2',   name: 'Air Punch',      a: [9, 13, 32, 11.5, 40, 28, 92],  lim: [6, 13, 3, 8, 24, 44, 8, 16, 15, 35, 80, 105], sour: [0.8, 0.92, 0.9] },
  backAir:    { kind: 'aerial', anim: 'kick',      name: 'Back Kick',      a: [7, 11, 30, 12.5, 140, 25, 100], lim: [5, 10, 3, 7, 20, 36, 8, 16, 10, 32, 85, 108], sour: [0.7, 0.88, 0.6] },
  upAir:      { kind: 'aerial', anim: 'attack1',   name: 'Head Butt',      a: [6, 11, 26, 8, 85, 25, 95],     lim: [4, 8, 3, 8, 18, 34, 5, 12, 10, 38, 70, 110], sour: [0.8, 0.92, 0.9] },
  downAir:    { kind: 'aerial', anim: 'kick_swing', name: 'Stomp',         a: [11, 16, 38, 10, 361, 25, 85],  lim: [10, 16, 3, 12, 30, 52, 8, 16, 15, 35, 70, 100], sour: [0.75, 0.9, 0.9] },
  neutralSpecial: { kind: 'projectile', anim: 'throw', name: 'Football Throw', a: [14, 14, 38, 5, 361, 20, 35], lim: [10, 24, 1, 1, 30, 54, 3, 10, 10, 35, 20, 60] },
  sideSpecial: { kind: 'rush', anim: 'attack2',    name: 'Charge Rush',    a: [10, 27, 46, 9, 40, 40, 70],    lim: [6, 14, 10, 24, 34, 60, 6, 13, 25, 55, 50, 90] },
  upSpecial:  { kind: 'recover', anim: 'attack2',  name: 'Super Leap',     a: [6, 26, 46, 7, 85, 40, 95],     lim: [5, 10, 21, 21, 32, 56, 5, 12, 25, 50, 60, 105] },
  downSpecial: { kind: 'burst', anim: 'attack2',    name: 'Ground Pound',   a: [6, 12, 36, 9, 361, 35, 80],    lim: [4, 12, 4, 14, 28, 50, 6, 14, 20, 50, 50, 95] },
  grab:       { kind: 'grab',  anim: 'throw',      name: 'Grab',           a: [7, 8, 30, 0, 0, 0, 0],         lim: [6, 10, 1, 3, 26, 48, 0, 0, 0, 0, 0, 0] },
  dashGrab:   { kind: 'grab',  anim: 'throw',      name: 'Dash Grab',      a: [9, 10, 38, 0, 0, 0, 0],        lim: [8, 12, 1, 3, 32, 56, 0, 0, 0, 0, 0, 0] },
  pummel:     { kind: 'pummel', anim: 'attack1',   name: 'Pummel',         a: [3, 4, 14, 2, 361, 0, 100],     lim: [2, 4, 1, 2, 8, 24, 1, 3, 0, 10, 0, 120] },
  forwardThrow: { kind: 'throw', anim: 'throw',    name: 'Forward Toss',   a: [14, 14, 34, 8, 38, 55, 60],    lim: [8, 30, 1, 1, 22, 56, 5, 12, 35, 75, 35, 90] },
  backThrow:  { kind: 'throw', anim: 'throw',      name: 'Back Toss',      a: [15, 15, 36, 11, 140, 65, 72],  lim: [8, 30, 1, 1, 22, 56, 7, 14, 45, 80, 45, 95] },
  upThrow:    { kind: 'throw', anim: 'throw',      name: 'Up Toss',        a: [12, 12, 32, 7, 90, 55, 60],    lim: [8, 30, 1, 1, 20, 52, 4, 11, 35, 75, 35, 85] },
  downThrow:  { kind: 'throw', anim: 'throw',      name: 'Pile Driver',    a: [14, 14, 34, 5, 80, 45, 45],    lim: [8, 30, 1, 1, 20, 52, 3, 9, 25, 65, 25, 65] },
  getupAttack: { kind: 'getup', anim: 'attack1',   name: 'Getup Attack',   a: [14, 18, 36, 7, 361, 40, 50],   lim: [10, 20, 2, 6, 28, 52, 5, 9, 25, 55, 25, 70] },
  ledgeAttack: { kind: 'ledge', anim: 'attack2',   name: 'Ledge Attack',   a: [22, 26, 46, 8, 361, 40, 55],   lim: [16, 28, 2, 6, 34, 60, 5, 11, 25, 55, 25, 75] },
  taunt1:     { kind: 'taunt', anim: 'taunt',      name: 'Taunt',          a: [0, 0, 66, 0, 0, 0, 0],         lim: [0, 0, 1, 1, 48, 110, 0, 0, 0, 0, 0, 0] },
  taunt2:     { kind: 'taunt', anim: 'taunt',      name: 'Taunt',          a: [0, 0, 74, 0, 0, 0, 0],         lim: [0, 0, 1, 1, 48, 110, 0, 0, 0, 0, 0, 0] },
  taunt3:     { kind: 'taunt', anim: 'taunt',      name: 'Taunt',          a: [0, 0, 82, 0, 0, 0, 0],         lim: [0, 0, 1, 1, 48, 110, 0, 0, 0, 0, 0, 0] },
};
// aerial landing lag default / fraction of the endlag after which the move autocancels
const AIR_DEF = { neutralAir: [8, 0.45], forwardAir: [16, 0.55], backAir: [13, 0.5], upAir: [11, 0.5], downAir: [20, 0.7] };
// hitbox positions (x forward, y up, radius) for a 9.2u kid. w = sweet / tip box, s = sour / base box, b = behind
const GEO = {
  jab: [[7, 5, 4.5]], jab2: [[8, 5.5, 4.8]], dashAttack: [[6, 4.5, 6]],
  forwardTilt: { w: [13, 6, 4.5], s: [8, 6, 5.5] },
  upTilt: { w: [2, 15, 7], s: [7, 11, 5] },
  downTilt: { w: [11.5, 2.2, 4], s: [7, 2.5, 5] },
  forwardSmash: { w: [16, 7, 5.5], s: [10.5, 7, 7.5] },
  upSmash: { w: [0, 16, 7.5], s: [4, 11, 8.5] },
  downSmash: { w: [10, 2.5, 6.5], b: [-10, 2.5, 6.5] },
  neutralAir: { w: [0, 7, 10], s: [0, 7, 9] },
  forwardAir: { w: [12, 7, 5.5], s: [7.5, 7.5, 7], spike: [11, 1.5, 4.5] },
  backAir: { w: [-12.5, 7, 5.5], s: [-7.5, 7, 7] },
  upAir: { w: [0.5, 16, 6.5], s: [3, 11.5, 7.5] },
  downAir: { w: [0, -1.5, 5.5], s: [0, 4, 7.5] },
  neutralSpecial: [[8, 6.2, 2.2]], sideSpecial: [[5, 5, 6.5]],
  upSpecial: { w: [3, 8, 7], s: [0, 10, 6.5] },
  downSpecial: [[0, 5, 11]],
  grab: [[9, 6, 4.5]], dashGrab: [[11, 6, 4.8]], pummel: [[8, 6, 4.5]],
  forwardThrow: [[9, 6, 4.5]], backThrow: [[9, 6, 4.5]], upThrow: [[9, 6, 4.5]], downThrow: [[9, 6, 4.5]],
  getupAttack: { w: [9, 2.5, 6], b: [-9, 2.5, 6] }, ledgeAttack: [[10, 3.5, 7]],
  taunt1: [[0, 4, 0.5]], taunt2: [[0, 4, 0.5]], taunt3: [[0, 4, 0.5]],
};
const DRIFT = { forwardSmash: { vx: 0.5, vy: 0 }, forwardAir: { vx: 0.35, vy: -0.45 }, backAir: { vx: -0.35, vy: -0.45 }, upAir: { vx: 0, vy: 0.3 }, upSmash: { vx: 0.15, vy: 0.2 } };
const AWAY = new Set(['neutralAir', 'downSpecial', 'downSmash', 'getupAttack']);
const UP_SLOTS = new Set(['upTilt', 'upSmash', 'upAir', 'upThrow', 'upSpecial']);
const AIR_SLOTS = new Set(['neutralAir', 'forwardAir', 'backAir', 'upAir', 'downAir']);

function fixAngle(slot, a, arch) {
  if (!isNum(a)) return arch;
  a = clamp(a, 0, 361);
  if (UP_SLOTS.has(slot)) return a >= 55 && a <= 125 ? a : arch;
  if (slot === 'backAir' || slot === 'backThrow') {
    if (a >= 361 || a === 0) return arch;
    if (a <= 90) return 180 - a;
    return a < 270 ? a : arch;
  }
  if (slot === 'downThrow') return a >= 30 && a <= 100 ? a : arch;
  if (slot === 'forwardThrow') return a >= 15 && a <= 60 ? a : arch;
  if (AIR_SLOTS.has(slot)) return a > 100 && a < 225 ? arch : a;      // spikes (225..315) are allowed on aerials
  return a > 100 && a < 315 ? arch : a;                                // backward / spike angles make no sense on ground moves and specials
}

// ======================================================================================
// 3. Building one Move
// ======================================================================================
const mkBox = (g, extra) => ({ x: rn(g[0]), y: rn(g[1]), r: rn(g[2]), dmgMul: 1, kbgMul: 1, bkbMul: 1, ...extra });

function buildMove(slot, e, ctx) {
  const sp = SPEC[slot];
  const [as, ah, at, ad, ag, ab, ak] = sp.a;
  const L = sp.lim;
  const has = !!e;
  const kind = sp.kind;
  const fs = has ? 1 : ctx.fs;            // frame scale (archetype fill-ins only)
  const pw = has ? 1 : ctx.pw;            // power scale for knockback growth (archetype fill-ins only; damage is scaled by attrs.powerMul in the sim)
  const isTaunt = kind === 'taunt';

  // --- frames
  let s = has && e.s != null && e.s > 0 ? e.s : has && e.a0 != null && e.a0 > 0 ? e.a0 : as * fs;
  s = isTaunt ? 0 : clamp(Math.round(s), L[0], L[1]);
  let end = has && e.a1 != null && e.a1 >= s ? e.a1 : s + (ah - as) * fs;
  if (has && e.A && (AIR_SLOTS.has(slot) || kind === 'recover')) end = Math.max(end, ...e.A.map((r) => r[1]));
  const act = clamp(Math.round(end - s + 1), L[2], L[3]);
  const hitEnd = isTaunt ? 0 : s + act - 1;
  let t;
  if (has && e.t != null && e.t > 0) t = e.t;
  else if (has && e.el != null && e.a1 != null) t = e.a1 + e.el;
  else t = at * fs;
  t = clamp(Math.round(t), L[4], L[5]);
  t = Math.max(t, hitEnd + (kind === 'pummel' ? 4 : 5), 1);

  // --- numbers
  const sane = (v, lo, hi, dflt) => (isNum(v) ? clamp(v, lo, hi) : dflt);
  let dmg = has && isNum(e.d) ? e.d : ad;
  dmg = ad === 0 ? 0 : clamp(dmg, L[6], L[7]);
  let angle = fixAngle(slot, has ? e.g : null, ag);
  const bkb = sane(has ? e.b : null, L[8], L[9], clamp(ab, L[8], L[9]));
  const kbg = sane(has ? e.k : null, L[10], L[11], clamp(ak * Math.sqrt(pw), L[10], L[11]));

  // sour / late hit (second distinct value in the data, else the archetype ratio)
  const sour = sp.sour || [0.8, 0.92, 0.85];
  let sDm = sour[0], sKm = sour[1], sBm = sour[2], sAng = angle;
  if (has && isNum(e.d2) && isNum(e.d) && e.d2 > 0 && e.d2 < e.d) sDm = clamp(e.d2 / e.d, 0.4, 0.95);
  if (has && isNum(e.k2) && isNum(e.k) && e.k > 0 && e.k2 > 0) sKm = clamp(e.k2 / e.k, 0.6, 1.05);
  if (has && isNum(e.b2) && isNum(e.b) && e.b > 0) sBm = clamp(e.b2 / e.b, 0.45, 1.6);
  if (has && isNum(e.g2)) sAng = fixAngle(slot, e.g2, angle);

  const mv = {
    slot, kind, anim: sp.anim, name: (has && e.n) || sp.name, flavor: (has && e.c) || '',
    fromData: has && (e.d != null || e.s != null || e.t != null || isTaunt),
    startup: s, hitEnd, total: t, dmg: rn(dmg), angle: Math.round(angle), bkb: rn(bkb), kbg: rn(kbg), boxes: [],
  };

  // --- boxes
  const geo = GEO[slot];
  if (Array.isArray(geo)) {
    mv.boxes = geo.map((g) => mkBox(g, { angle: mv.angle }));
  } else {
    // spike sweet spot: dair always, fair when its data says so. The move-level angle stays the non-spike one.
    let spikeAng = null;
    if (slot === 'downAir' || slot === 'forwardAir') {
      const gs = has ? [e.g, e.g2].filter(isNum) : [];
      const sp0 = gs.find(SPIKE);
      if (slot === 'downAir' || sp0 != null) {
        spikeAng = sp0 != null ? clamp(Math.round(sp0), 250, 295) : 270;
        const nb = gs.find((x) => !SPIKE(x));
        angle = fixAngle(slot, nb != null ? nb : null, slot === 'downAir' ? 361 : 45);
        sAng = angle; mv.angle = Math.round(angle);
      }
    }
    const wb = mkBox(spikeAng != null && geo.spike ? geo.spike : geo.w, { sweet: true, angle: spikeAng != null ? spikeAng : mv.angle });
    if (geo.b) {                                  // two-sided (down smash, getup attack): same hit both sides, back a bit weaker
      const bm = has && isNum(e.d2) && isNum(e.d) && e.d2 < e.d ? sDm : 0.95;
      mv.boxes = [wb, mkBox(geo.b, { dmgMul: rn(bm), angle: mv.angle })];
      mv.hitsBehind = true;
    } else {
      const sb = mkBox(geo.s, { dmgMul: rn(sDm), kbgMul: rn(sKm), bkbMul: rn(sBm), angle: Math.round(sAng) });
      const A = has && e.A && e.A.length >= 2 ? e.A : null;      // clean/late or sweet/sour windows from the data
      if (A && A[0][1] < hitEnd) {
        wb.t0 = s; wb.t1 = Math.max(s, A[0][1]);
        if (slot === 'neutralAir') { sb.t0 = Math.min(hitEnd, wb.t1 + 1); sb.t1 = hitEnd; }
      }
      if (slot === 'upSpecial') {                 // strong first frames, weaker rising hit
        sb.dmgMul = 0.5; sb.kbgMul = 0.55; sb.bkbMul = 0.8; sb.angle = 90;
        wb.t0 = s; wb.t1 = Math.min(hitEnd, s + 3);
      }
      mv.boxes = [wb, sb];
    }
  }
  if (DRIFT[slot]) mv.drift = { ...DRIFT[slot] };
  if (AWAY.has(slot)) mv.away = true;

  // --- kind specifics
  switch (kind) {
    case 'dash': mv.lunge = rn(clamp(0.9 * ctx.runMax, 1.1, 1.9)); break;
    case 'smash': mv.charge = { max: has && e.cm ? clamp(e.cm, 1.2, 1.6) : 1.4 }; break;
    case 'aerial': {
      const [dl, dfrac] = AIR_DEF[slot];
      const ll = has && isNum(e.ll) && e.ll > 0 ? e.ll : dl * (has ? 1 : Math.sqrt(fs));
      mv.landLag = clamp(Math.round(ll), 6, 30);
      let before = clamp(s - 1, 2, 5), after = Math.round(hitEnd + dfrac * (t - hitEnd));
      if (has && e.ac) { before = e.ac[0]; after = e.ac[1]; }
      mv.autoCancel = { before: clamp(Math.round(before), 2, Math.max(2, s)), after: clamp(Math.round(after), hitEnd, t - 1) };
      break;
    }
    case 'projectile': {
      const p = has && e.p ? e.p : {};
      const speed = isNum(p.v) && p.v > 0 ? clamp(p.v * 0.85, 1.9, 3.1) : 2.6;
      let life = isNum(p.l) && p.l > 0 ? clamp(Math.round(p.l * 0.7), 30, 64) : 44;
      if (speed * life > 130) life = Math.floor(130 / speed);
      if (speed * life < 70) life = Math.ceil(70 / speed);
      const grav = isNum(p.g) && p.g > 0 ? clamp(p.g * 0.5, 0.02, 0.08) : 0;
      mv.proj = {
        speed: rn(speed), life, r: rn(clamp(isNum(p.r) ? 1.6 + p.r * 0.35 : 2.6, 2.2, 3.6)), gravity: rn(grav, 3), bounces: grav > 0 ? 1 : 0,
        y: 6.2, dx: 8, vy: 0, dmg: mv.dmg, angle: mv.angle, bkb: mv.bkb, kbg: mv.kbg,
      };
      mv.total = Math.max(mv.total, mv.hitEnd + 14);
      break;
    }
    case 'rush': {                                  // ~30u under power + the slide out (measured ~40-45u in the sim), further for fast runners
      const dist = 30 * clamp(ctx.runMax / 1.6, 0.85, 1.25);
      mv.lunge = rn(clamp(dist / (mv.hitEnd - mv.startup + 1), 1.3, 2.2));
      mv.helplessAfter = false; mv.landLag = 12;
      break;
    }
    case 'recover': {
      const dist = clamp((has && isNum(e.ru) ? e.ru * 0.8 : 40) * ctx.hopN, 32, 52);
      mv.rise = rn(clamp(dist / (mv.hitEnd - mv.startup + 1), 1.4, 2.8));   // active window = the 21 ticks the sim rises for
      mv.helplessAfter = true; mv.landLag = 30;
      mv.total = Math.max(mv.total, mv.hitEnd + 16);
      break;
    }
    case 'burst': mv.landLag = 16; if (has && e.ar) mv.noFlinch = true; break;
    case 'grab': mv.dmg = 0; mv.angle = 0; mv.bkb = 0; mv.kbg = 0; break;
    case 'throw': {
      const rel = clamp(Math.round(has && isNum(e.rel) ? e.rel : has && isNum(e.s) ? e.s : as), L[0], L[1]);
      mv.startup = rel; mv.hitEnd = rel; mv.release = rel;
      mv.total = Math.max(mv.total, rel + 8);
      break;
    }
    case 'taunt': mv.dmg = 0; mv.angle = 0; mv.bkb = 0; mv.kbg = 0; mv.boxes = [mkBox(geo[0], { dmgMul: 0 })]; break;
    default: break;
  }
  return mv;
}

// ======================================================================================
// 4. Attributes
// ======================================================================================
// a = normalized moveset attributes (or null), stats = kids.json stats (1.0-neutral multipliers).
// ROUND 3 feel multipliers (see buildAttrs). AIRDODGE_FEEL: airdodge 3.1 -> 3.3, because the faster hop puts the dodge higher, so it needs more speed to keep the wavedash slide >= 20 u.
// HOP_APEX 27.84 -> 27.53: the discrete full-hop apex (jump velocity applied, move, then gravity) grows by ~v0/2 with the faster launch, so the continuous apex is trimmed to keep the MEASURED neutral full hop at 29.2 u (was 29.22, 29.53 untrimmed).
const HOP_APEX = 27.53;
const GRAV_FEEL = 1.5, TERM_FEEL = 1.07, AIRDODGE_FEEL = 3.3;
export function buildAttrs(a, stats) {
  const st = Object.assign({ weight: 1, run: 1, air: 1, jump: 1, fall: 1, power: 1, speed: 1 }, stats || {});
  for (const k of Object.keys(st)) if (!isNum(st[k])) st[k] = 1;
  const A = a || {};
  const has = (k) => isNum(A[k]);
  const blend = (dn, sn) => (dn == null ? sn : 0.7 * dn + 0.3 * sn);       // moveset attribute 70% / kids.json stat 30%
  const sw = clamp(st.weight, 0.7, 1.3), fall = clamp(st.fall, 0.7, 1.3);

  const runN = blend(has('run') ? A.run / 1.75 : null, clamp(st.run, 0.7, 1.4));
  const walkN = blend(has('walk') ? A.walk / 1.1 : null, clamp(st.run, 0.7, 1.4));
  const airN = blend(has('air') ? A.air : null, clamp(st.air, 0.7, 1.3));
  const gravN = blend(has('grav') ? A.grav / 0.095 : null, dpow(fall, 0.9) * (1 + 0.3 * (sw - 1)));
  const termN = blend(has('term') ? A.term / 1.7 : null, dpow(fall, 0.6) * (1 + 0.25 * (sw - 1)));
  const hopN = blend(has('hop') ? A.hop / 33 : null, clamp(st.jump, 0.8, 1.25));

  // ROUND 3 (SMASH-FEEL): battle.js tuneAttrs() multiplies these AFTER this function (gravity x1.4, terminal x1.65, fast fall x1.62, launch speeds by sqrt(g1/g0)).
  // GRAV_FEEL / TERM_FEEL stack on top of that so the neutral kid ends at gravity 0.133 -> ~0.200 (reaches terminal in ~15 ticks instead of ~21: Fox-like snap,
  // not Falcon-like), terminal 2.805 -> ~3.0, fast fall 3.40 -> ~3.64. The jump APEX is held (fullHopV below is sqrt(2*g*apex) with the NEW g).
  const gravity = clamp(0.095 * gravN * GRAV_FEEL, 0.07, 0.157);
  const terminal = clamp(1.7 * termN * TERM_FEEL, 1.3, 2.5);
  const ffRatio = has('ff') && has('term') ? clamp(A.ff / A.term, 1.15, 1.4) : 1.235;
  const fastFall = clamp(terminal * ffRatio, terminal * 1.1, 3.0);
  const runMax = clamp(1.6 * runN, 1.2, 2.2);
  const dashRatio = has('dash') && has('run') ? clamp(A.dash / A.run, 1, 1.15) : 1;   // ROUND 3: never below 1.0 -> the dash starts AT full run speed (was 0.9: 10 of 67 kids ramped for 1 extra tick)
  const apex = clamp(HOP_APEX * hopN, 25, 34);                                // full-hop apex height (u)
  const shortRatio = has('sh') && has('hop') ? clamp((A.sh / A.hop) / 0.45, 0.85, 1.15) : 1;
  const shortApex = clamp(apex * 0.5463 * shortRatio, 12.5, 17.5);
  const djApex = has('ajh') ? clamp(A.ajh * 0.84, 22.5, 32) : clamp(apex * 0.915, 22.5, 32);
  const weight = has('w') ? 0.75 * A.w + 0.25 * 100 * dpow(sw, 1.4) : 100 * dpow(sw, 1.4);
  const size = has('size') ? A.size : 1;
  const height = 9.2 * (0.96 + 0.04 * size);
  const jumpsquat = has('js') ? A.js : Math.round(4 - (st.speed - 1) * 8);

  return {
    weight: rn(clamp(weight, 60, 130)),
    gravity: rn(gravity, 4), terminal: rn(terminal), fastFall: rn(fastFall),
    walkMax: rn(clamp(0.8 * walkN, 0.5, 1.2)), walkAccel: rn(0.1 * clamp(dpow(walkN, 0.5), 0.8, 1.25), 3),
    dashInit: rn(clamp(runMax * dashRatio, 1.2, 2.4)), runMax: rn(runMax), runAccel: rn(0.1 * clamp(dpow(runN, 0.7), 0.8, 1.3), 3),
    traction: rn(has('fric') ? clamp(A.fric, 0.035, 0.095) : clamp(0.06 * (1 + 0.5 * (sw - 1)), 0.04, 0.08), 3),
    skidFrames: 12,
    airMax: rn(clamp(0.86 * airN, 0.62, 1.15)),
    airAccel: rn(has('aa') ? clamp(A.aa, 0.035, 0.1) : clamp(0.06 * dpow(airN, 1.3), 0.04, 0.085), 3),
    airFriction: has('af') ? clamp(A.af, 0.01, 0.04) : 0.02,
    jumpsquat: clamp(Math.round(jumpsquat), 3, 6),
    fullHopV: rn(clamp(Math.sqrt(2 * gravity * apex), 2.0, 3.3), 3),
    shortHopV: rn(clamp(Math.sqrt(2 * gravity * shortApex), 1.4, 2.4), 3),
    airJumpV: rn(clamp(Math.sqrt(2 * gravity * djApex), 1.9, 3.2), 3),
    airJumps: has('aj') ? clamp(Math.round(A.aj), 1, 2) : 1,
    jumpMomentum: 0.8, crouchFrames: 6,
    landing: clamp(Math.round(4 - (st.speed - 1) * 6), 3, 5),
    rollSpeed: rn(clamp(dpow(runN, 0.5), 0.9, 1.15)), rollFrames: 30, spotFrames: 21,
    airDodgeFrames: 49, airDodgeSpeed: AIRDODGE_FEEL, shieldMax: 60,
    height: rn(height), halfW: rn(0.36 * height), size,
    // the sim multiplies damage by powerMul: moveset kids already carry their strength in the move data, so theirs is halved
    powerMul: rn(a ? 1 + (clamp(st.power, 0.8, 1.3) - 1) * 0.5 : clamp(st.power, 0.8, 1.3)), speedMul: rn(clamp(st.speed, 0.8, 1.3)),
  };
}

// ======================================================================================
// 5. buildMoveset
// ======================================================================================
// GATE-SIM frame pass (Melee reference rows in the gate): applied to every kid after the per-kid styling so the roster keeps its spread
// but the median startup / first actionable tick of these normals matches Melee. [startup delta, total delta, startup floor].
const MELEE_PASS = {
  dashAttack: [-2, -2, 3], upTilt: [0, -2, 3], downTilt: [0, -1, 3], forwardSmash: [-4, -7, 8], upSmash: [-3, -5, 6],
  downSmash: [-2, -2, 5], forwardAir: [-4, -2, 4], downAir: [-6, -1, 4],
};
function meleePass(slot, mv) {
  const p = MELEE_PASS[slot];
  if (!p) return;
  const ns = Math.max(p[2], mv.startup + p[0]), d = mv.startup - ns, oldT = mv.total;
  if (d > 0) {
    mv.startup = ns; mv.hitEnd -= d;
    for (const b of mv.boxes || []) { if (b.t0 != null) b.t0 = Math.max(ns, b.t0 - d); if (b.t1 != null) b.t1 = Math.max(ns, b.t1 - d); }
  }
  mv.total = Math.max(mv.hitEnd + 5, oldT + p[1]);
  if (mv.autoCancel) mv.autoCancel = { before: clamp(mv.autoCancel.before, 2, Math.max(2, mv.startup)), after: clamp(mv.autoCancel.after + (mv.total - oldT), mv.hitEnd, mv.total - 1) };
}

// kidInfo = kids.json entry {id, rosterId, name, label, stats}; data = loaded movesets.json table ({rosterId: normalized}) or null
export function buildMoveset(kidInfo, data) {
  const info = kidInfo || {};
  const nm = data && info.rosterId && data[info.rosterId] ? data[info.rosterId] : null;
  const kit = data && data._kits && info.id ? data._kits[info.id] || null : null;       // baked by tools/asset-pipeline/engine-movesets.mjs
  const stats = Object.assign({ weight: 1, run: 1, air: 1, jump: 1, fall: 1, power: 1, speed: 1 }, kit && !nm && kit.stats ? kit.stats : info.stats || {});
  const attrs = buildAttrs(nm ? nm.a : null, stats);
  const sp = clamp(stats.speed, 0.8, 1.3), pwr = clamp(stats.power, 0.8, 1.3);
  const hopN = clamp((attrs.fullHopV * attrs.fullHopV) / (2 * attrs.gravity) / HOP_APEX, 0.85, 1.2);
  const ctx = { fs: 1 / dpow(sp, 0.9), pw: pwr, runMax: attrs.runMax, hopN };
  const E = nm ? nm.m : {};
  const moves = {};
  for (const slot of SLOTS) {
    let e = E[slot] || null;
    if (slot === 'jab2' && !e && E.jab && E.jab.f) {       // jab chain: jab1 -> the data's finisher
      const j = E.jab, f = j.f;
      e = { n: (j.n || 'Jab') + ' (2)', d: f[0], g: f[1], b: f[2], k: f[3], s: j.s, a0: j.a0, a1: j.a1, t: (j.t || 18) + 4 };
      for (const k of ['d', 'g', 'b', 'k']) if (e[k] == null) delete e[k];
    }
    if (/^taunt[23]$/.test(slot) && !e && E.taunt1) e = { n: E.taunt1.n, c: E.taunt1.c, t: E.taunt1.t };
    const mv = buildMove(slot, e, ctx);
    if (kit && !nm) SP.styleMove(slot, mv, kit, SPEC[slot].lim);
    if (kit && kit.sp && kit.sp[slot]) { SP.applySpecial(slot, mv, kit.sp[slot], { has: !!e }); if (!e) mv.name = mv.spLabel || mv.name; }
    meleePass(slot, mv);
    moves[slot] = mv;
  }
  if (kit && !nm) {                                   // keep jab <= ftilt <= fsmash startup after the archetype styling
    const m = moves;
    if (m.forwardTilt.startup < m.jab.startup) m.forwardTilt.startup = m.jab.startup;
    if (m.forwardSmash.startup <= m.forwardTilt.startup) m.forwardSmash.startup = m.forwardTilt.startup + 1;
    for (const k of ['forwardTilt', 'forwardSmash']) { const x = m[k]; x.hitEnd = Math.max(x.hitEnd, x.startup); x.total = Math.max(x.total, x.hitEnd + 5); }
  }
  if (kit && kit.bal && kit.bal !== 1) {              // roster balance: scale the damage of every normal so the power budget is level (see specials.budgetOf)
    for (const slot of BAL_SLOTS) { const m = moves[slot]; if (m && m.dmg > 0) m.dmg = rn(m.dmg * kit.bal); }
  }
  return {
    id: info.id, rosterId: (nm && info.rosterId) || null, source: nm ? 'moveset:' + info.rosterId : 'archetype',
    name: info.name || info.label || info.id, nickname: nm ? nm.nick : null, attrs, moves,
    kit: kit ? { arch: kit.arch, tag: kit.tag || null, sp: Object.assign({}, kit.sp), bal: kit.bal || 1 } : null,
  };
}

const BAL_SLOTS = ['jab', 'jab2', 'dashAttack', 'forwardTilt', 'upTilt', 'downTilt', 'forwardSmash', 'upSmash', 'downSmash', 'neutralAir', 'forwardAir', 'backAir', 'upAir', 'downAir'];

// u a move reaches in front of / behind the feet origin (helper for AI / render)
export function moveReach(m) {
  let forward = 0, back = 0;
  for (const b of (m && m.boxes) || []) { forward = Math.max(forward, b.x + b.r); back = Math.max(back, -(b.x - b.r)); }
  return { forward, back };
}

// ======================================================================================
// 6. Loading
// ======================================================================================
let dataPromise = null;
let dataSync = null;
// Browser: fetches assets/movesets.json through sprites.loadJSON. Node / tests: pass the parsed JSON, or let it read assets/movesets.json from disk.
export function loadMoveData(injected) {
  if (injected && typeof injected === 'object') { dataSync = injected; dataPromise = Promise.resolve(injected); return dataPromise; }
  if (!dataPromise) {
    if (typeof window === 'undefined' && typeof process !== 'undefined' && process.versions && process.versions.node) {
      dataPromise = (async () => {
        try {
          const fs = await import('node:fs');
          dataSync = JSON.parse(fs.readFileSync(new URL('../assets/movesets.json', import.meta.url), 'utf8'));
        } catch (err) { dataSync = null; }
        return dataSync;
      })();
    } else {
      dataPromise = import('./sprites.js').then((m) => m.loadJSON('movesets.json')).then((d) => { dataSync = d; return d; }).catch(() => null);
    }
  }
  return dataPromise;
}
export function moveDataSync() { return dataSync; }
export function getMoveset(kidInfo) { return buildMoveset(kidInfo, dataSync); }
