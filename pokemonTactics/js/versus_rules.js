// pokemonTactics/js/versus_rules.js -- THE VERSUS RULESET: what a squad is, when it is legal, and the units both machines build from the two squads.
//
//   VS_LEVEL (50), VS_MAX (4)                       every unit fights at L50 (the Arena's level), at most four a side (RULES.md "Versus")
//   legalMoves(pack, species, level) -> Set          level-up moves at or below `level` + TM/HM + tutor + egg moves (the ROM tables, through the pack)
//   cleanMon(pack, rec) -> { species, moves } | null a record from the campaign, an Arena team or a saved team, cut to the versus ruleset: moves the
//                                                    species cannot know at L50 are dropped, and a record left with none takes its last four L50 level-up moves
//   judgeTeam(pack, team) -> { ok, why }             the check BOTH machines run on BOTH squads (a modified client cannot field an illegal one)
//   versusUnits(pack, teams) -> Unit[]               side 0 (the host) P0.., side 1 (the guest) F0..; nature 0, ability slot 0, no item, IV 31, EV 0, L50
//   [vsmodes] VS_MODES                               the match modes the host picks (RULES.md "Versus modes"): rout (BATTLE), captain, hill, timed
//   modeObjective(mode, stage, units) -> obj | null  the sim objective (objective.js) of a mode on a map: captain = both slot-0 units, hill = hillCell,
//                                                    timed = TIMED_TURNS
//   hillCell(stage) -> cell                          the mark of HILL: a ground cell a plain walker reaches from both anchors, as near the same number of
//                                                    steps from each as there is (then the fewest steps, then the lowest cell)
//   mixSeed(a, b) -> u32                             the shared seed from the host's revealed number and the guest's
//   sha256hex(str) -> hex                            synchronous SHA-256 (the host's commitment to its number before it sees the guest's)
//
// Pure ES module: no DOM, no clock, no storage. NOTHING ROM-DERIVED IS WRITTEN HERE.

import { foeUnits, levelUpMoves, moveMeta } from './units.js';
import { learnableMoves } from '../../pokemonarena/js/tables.js';
import { fnv1a } from './sim.js';
import { classifyGrid, stepTo, canStand, DIRS } from './terrain.js';   // [vsmodes]

export const VS_LEVEL = 50;
export const VS_MAX = 4;
export const VS_VERSION = 1;
export const VS_SPECIES_MAX = 493;          // the national dex of the ROM: forms past it have no follower art on the map

const isId = (v) => Number.isInteger(v) && v > 0;

export function legalMoves(pack, species, level = VS_LEVEL) {
  const sp = pack.species[species];
  if (!sp) return new Set();
  const out = new Set();
  for (const [mv, lv] of sp.levelUp) if (lv <= level) out.add(mv);
  const L = learnableMoves(pack, species);
  if (L) for (const mv of [...L.machine, ...L.tutor, ...L.egg]) out.add(mv);
  return out;
}

function speciesOk(pack, species) {
  return isId(species) && species <= VS_SPECIES_MAX && !!pack.species[species] && Array.isArray(pack.species[species].levelUp);
}
function moveOk(pack, id) { try { moveMeta(pack, id); return true; } catch (_e) { return false; } }

export function cleanMon(pack, rec) {
  if (!rec || !speciesOk(pack, rec.species)) return null;
  const legal = legalMoves(pack, rec.species);
  const ids = [];
  for (const m of rec.moves || []) {
    const id = typeof m === 'object' && m ? m.id : m;
    if (isId(id) && legal.has(id) && moveOk(pack, id) && !ids.includes(id)) ids.push(id);
    if (ids.length === 4) break;
  }
  const moves = ids.length ? ids : levelUpMoves(pack, rec.species, VS_LEVEL);
  return moves.length ? { species: rec.species, moves } : null;
}

export function judgeTeam(pack, team) {
  if (!Array.isArray(team) || team.length < 1 || team.length > VS_MAX) return { ok: false, why: 'size' };
  for (const m of team) {
    if (!m || typeof m !== 'object' || !speciesOk(pack, m.species)) return { ok: false, why: 'species' };
    if (!Array.isArray(m.moves) || m.moves.length < 1 || m.moves.length > 4) return { ok: false, why: 'moves' };
    if (new Set(m.moves).size !== m.moves.length) return { ok: false, why: 'moves' };
    const legal = legalMoves(pack, m.species);
    for (const id of m.moves) if (!isId(id) || !legal.has(id) || !moveOk(pack, id)) return { ok: false, why: 'move ' + id };
    if (Object.keys(m).some((k) => k !== 'species' && k !== 'moves')) return { ok: false, why: 'fields' };
  }
  return { ok: true, why: '' };
}

const STAT6 = (v) => ({ hp: v, atk: v, def: v, spa: v, spd: v, spe: v });
function party(team) {
  return { party: team.map((m) => ({ species: m.species, level: VS_LEVEL, nature: 0, abilitySlot: 0, heldItem: 0, moves: m.moves.slice(), ev: STAT6(0), iv: STAT6(31) })) };
}

export function versusUnits(pack, teams) {
  const a = foeUnits(pack, party(teams[0])).map((u) => ({ ...u, id: 'P' + u.slot, side: 0 }));
  const b = foeUnits(pack, party(teams[1]));
  return [...a, ...b];
}

/* ---- [vsmodes] begin: the match modes ---- */
export const VS_MODES = Object.freeze(['rout', 'captain', 'hill', 'timed']);
export const TIMED_TURNS = 5;
const WALKER = { traits: {} };                // a plain ground walker (no Flying, no Water, no Surf): the mark is somewhere every squad can stand
function stepsFrom(t, from) {
  const d = new Array(t.w * t.h).fill(-1);
  if (!(from >= 0 && from < d.length)) return d;
  d[from] = 0;
  const q = [from];
  for (let i = 0; i < q.length; i++) for (const dir of DIRS) { const s = stepTo(t, WALKER, q[i], dir); if (s && d[s.to] < 0) { d[s.to] = d[q[i]] + 1; q.push(s.to); } }
  return d;
}
export function hillCell(stage) {
  const t = classifyGrid(stage.raw), a = stepsFrom(t, stage.anchors[0]), b = stepsFrom(t, stage.anchors[1]);
  let best = -1, key = null;
  for (let c = 0; c < a.length; c++) {
    if (a[c] < 0 || b[c] < 0 || !canStand(t, WALKER, c) || c === stage.anchors[0] || c === stage.anchors[1]) continue;
    const k = [Math.abs(a[c] - b[c]), Math.max(a[c], b[c]), c];
    if (!key || k[0] < key[0] || (k[0] === key[0] && (k[1] < key[1] || (k[1] === key[1] && k[2] < key[2])))) { key = k; best = c; }
  }
  if (best < 0) {                              // no ground both reach on foot: the cell midway between the anchors (as the crow flies) that a walker stands on
    const W = stage.raw.w, ax = stage.anchors[0] % W, ay = (stage.anchors[0] / W) | 0, bx = stage.anchors[1] % W, by = (stage.anchors[1] / W) | 0;
    let bd = Infinity;
    for (let c = 0; c < t.w * t.h; c++) {
      if (!canStand(t, WALKER, c)) continue;
      const x = c % W, y = (c / W) | 0, dd = Math.abs(2 * x - ax - bx) + Math.abs(2 * y - ay - by);
      if (dd < bd) { bd = dd; best = c; }
    }
  }
  return best;
}
export function modeObjective(mode, stage, units) {
  if (mode === 'captain') {
    const cap = (side) => (units.find((u) => u.side === side && u.slot === 0) || units.find((u) => u.side === side) || {}).id;
    return { kind: 'captain', units: [cap(0), cap(1)] };
  }
  if (mode === 'hill') return { kind: 'hill', cell: hillCell(stage) };
  if (mode === 'timed') return { kind: 'timed', turns: TIMED_TURNS };
  return null;
}
/* ---- [vsmodes] end ---- */

export function mixSeed(a, b) { return parseInt(fnv1a('tactics-vs|' + (a >>> 0) + '|' + (b >>> 0)), 16) >>> 0; }

/* ---- SHA-256 (FIPS 180-4), synchronous, over the UTF-8 bytes of a string ---- */
const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d,
  0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
export function sha256hex(str) {
  const msg = new TextEncoder().encode(String(str));
  const len = msg.length, total = ((len + 9 + 63) >> 6) << 6, b = new Uint8Array(total);
  b.set(msg); b[len] = 0x80;
  const bits = len * 8;
  b[total - 4] = (bits >>> 24) & 255; b[total - 3] = (bits >>> 16) & 255; b[total - 2] = (bits >>> 8) & 255; b[total - 1] = bits & 255;
  b[total - 5] = Math.floor(bits / 2 ** 32) & 255;
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const W = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = (b[o + 4 * i] << 24) | (b[o + 4 * i + 1] << 16) | (b[o + 4 * i + 2] << 8) | b[o + 4 * i + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3), s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, bb, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = (e & f) ^ (~e & g), t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), mj = (a & bb) ^ (a & c) ^ (bb & c), t2 = (S0 + mj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += bb; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return Array.from(H, (x) => x.toString(16).padStart(8, '0')).join('');
}
