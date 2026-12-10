// engine/physics.js — ground-plane (x,y) + height (z) helpers. No DOM. Units: world px (= stage image px), ticks (60 Hz).
import { knockbackUnits, KB_SCALE } from './moves.js';

export const GRAVITY_LAUNCH = 1.0;       // multiplier on the kid's gravity while in hitstun
export const Y_SQUASH = 0.8;             // depth (y) speeds are compressed vs x in the 3/4 field view
export const WALK_INSET = 10;            // voluntary movement stays this far inside stage.arena
export const FALL_KO_DEPTH = 190;        // z below -this (while outside the arena) = fell out of the world
export const SKY_KO = 620;               // z above this = star KO
export const BLAST_MARGIN = 150;         // arena expanded by this = blast zone (x,y)
export const Z_SCALE = 0.95;
export const LAUNCH_DRAG = 0.992;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const len2 = (x, y) => Math.sqrt(x * x + y * y);
export function norm(x, y, fx = 0, fy = 1) { const l = Math.sqrt(x * x + y * y); return l < 1e-6 ? [fx, fy] : [x / l, y / l]; }

export function inArena(a, x, y, inset = 0) { return x >= a.x + inset && x <= a.x + a.w - inset && y >= a.y + inset && y <= a.y + a.h - inset; }
export function clampToArena(f, a, inset = WALK_INSET) {
  const x = clamp(f.x, a.x + inset, a.x + a.w - inset), y = clamp(f.y, a.y + inset, a.y + a.h - inset);
  const hit = x !== f.x || y !== f.y;
  f.x = x; f.y = y;
  return hit;
}
export function inBlast(a, x, y) { return x < a.x - BLAST_MARGIN || x > a.x + a.w + BLAST_MARGIN || y < a.y - BLAST_MARGIN || y > a.y + a.h + BLAST_MARGIN; }
// distance (positive) from the arena edge when outside; 0 inside. Also nearest point on the arena rectangle.
export function edgeInfo(a, x, y) {
  const nx = clamp(x, a.x, a.x + a.w), ny = clamp(y, a.y, a.y + a.h);
  return { nx, ny, d: len2(x - nx, y - ny) };
}

// Soft separation of fighters that overlap on the ground plane at similar heights.
export function separate(list) {
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a.collides) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (!b.collides) continue;
      if (Math.abs(a.z - b.z) > 34) continue;
      let dx = b.x - a.x, dy = (b.y - a.y) / Y_SQUASH;
      const d = len2(dx, dy), min = a.radius + b.radius;
      if (d >= min) continue;
      if (d < 0.01) { dx = 1; dy = 0; }
      const push = (min - d) * 0.5, ux = dx / (d || 1), uy = dy / (d || 1);
      const wa = b.attrs.weight / (a.attrs.weight + b.attrs.weight), wb = 1 - wa;
      a.x -= ux * push * 2 * wa * 0.5; a.y -= uy * push * 2 * wa * 0.5 * Y_SQUASH;
      b.x += ux * push * 2 * wb * 0.5; b.y += uy * push * 2 * wb * 0.5 * Y_SQUASH;
    }
  }
}

export function hitstopFor(dmg, heavy) { return clamp(Math.floor(dmg / 3) + 4 + (heavy ? 2 : 0), 4, 15); }
export function hitstunFor(kb) { return Math.max(10, Math.floor(kb * 0.4)); }

// Computes the launch given an attack. Returns {kb, speed, vx, vy, vz, stun, flinch}.
// face = attacker's aim unit vector; toVictim = unit vector attacker->victim (blended in for direction); angle in Smash degrees
export function launchFor({ kbScale, pctAfter, dmg, weight, bkb, kbg, angle, face, toVictim, victimGrounded, radial }) {
  const kb = knockbackUnits(pctAfter, dmg, weight, bkb, kbg);
  const speed = Math.min(kb * (kbScale || KB_SCALE), 28);
  let ang = angle;
  if (ang === 361 || ang == null) ang = victimGrounded ? (kb < 62 ? 0 : 38) : 42;
  const rad = (ang * Math.PI) / 180;
  const c = Math.cos(rad), s = Math.sin(rad);
  let hx, hy;
  if (radial) { hx = toVictim[0]; hy = toVictim[1]; } else { hx = face[0] * 0.65 + toVictim[0] * 0.35; hy = face[1] * 0.65 + toVictim[1] * 0.35; }
  [hx, hy] = norm(hx, hy, face[0], face[1]);
  let vz = s * speed * Z_SCALE;
  let vx = hx * c * speed, vy = hy * c * speed * Y_SQUASH;
  const flinch = kb < 30;
  if (flinch) { vz = 0; vx *= 0.35; vy *= 0.35; }
  return { kb, speed, vx, vy, vz, stun: hitstunFor(kb), flinch, ang };
}
