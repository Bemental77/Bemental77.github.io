// pokemonTactics/js/meet.js -- THE MEETING (rule feature 'meet', RULES.md "Where a trainer battle starts"): a trainer battle opens with the two sides
// a short walk apart -- a battlefield between them, crossed in one or two turns -- instead of the whole map apart.
//
//   MEET = { min, max, man, far }   the band (site choices). The GAP = the least walking cost from a deploy tile of yours to a free cell next to a
//                                   foe. In the band: min <= GAP <= max, and no deploy tile is fewer than `man` cells (Manhattan) from a foe. When the
//                                   map allows no opening in the band (tall grass costs 2 a step), the opening with the least GAP that keeps `man`
//                                   is taken (looked for up to GAP `far`).
//   meetStage({ raw, anchors, units, feat, objective })   -> { anchors, units, mode, gap, tiles, moved }
//        units: copies; each unit of yours carries `anchor` = its DEPLOY TILE (by slot: slot k starts on tiles[k], whoever it is), so the opening
//        does not depend on who is deployed. mode:
//          'kept'  the stage's own entry already opens in the band (or nothing better can be found): the tiles are the ones around it
//          'you'   your DEPLOY area walks up: its first tile is the first cell, in walking order from the stage's own entry (the ROM's warp or entry
//                  cell), whose tiles open in the band -- you walk up to the trainers, who stay around their ROM objects
//          'foe'   a DEFEND stage (you start on the mark you hold): your tiles stay on the mark, and the nearest trainer's party starts around the
//                  first cell, in walking order from its ROM object, that opens in the band -- the trainer walks up to you, as a ROM trainer does
//                  when it sees you
//        Kept in every mode: every foe that could be met on foot (and the objective's mark) still can be, from your first tile; no foe on the mark.
//        `stuck` = { foes, mark }: how many foes cannot be met on foot from your first tile, and can the mark be reached (win.js compares fields by it)
//   [afoot] with the rule feature 'afoot' (RULES.md "Every foe can be met") and `tags` (the stage's foe AI tags), a ROUT / DEFEAT / SEIZE stage
//        whose opening leaves a foe nobody can MEET (no ground walk from your first tile to it, and it does not come: a BOSS / HOLD party, or a
//        CHARGE / ZONE party that cannot walk, swim or fly to your ground) opens again: first from the nearest ground that meets every foe
//        (afoot = { mode: 'ground', cell }), else each trainer party not met starts on your ground, MEET.man or more from your tiles
//        (afoot = { mode: 'walk', walked: { trainer index: cell } }). A stage that meets every foe, and a battle saved without 'afoot', open as before.
//   gapOf(terrain, feat, cells, foeCells, budget) -> the GAP (a number), or -1 when it is more than `budget`
//   placeCells(terrain, list, anchor0, taken, strict) -> the cells sim.js createState gives `list` (one side's units, slot order); strict: null
//                                   when a unit would need the fallback (every candidate has a unit directly above or below it)
//
// The walker is a plain ground Pokemon (no Flying, no Water, no Surf): the ROM's step rule (terrain.js stepTo: walls, one-way ledges, heights, water
// barred) and, with the rule feature 'fh', the climbing cost (facing.js reachFh) -- reach.js, the same walk a unit takes, the foes blocking. Every
// choice is a pure function of the stage (its ROM map, its anchors, the foes' kinds and anchors, how many you deploy): the same stage always opens
// the same way, and a battle saved before the feature (no 'meet' in its features) is built exactly as before (game.js does not call this).
// Pure ES module. Imports reach.js / terrain.js only. No DOM, no clock, no randomness. NOTHING ROM-DERIVED IS WRITTEN HERE.

import { reach, spawnCells } from './reach.js';
import { classifyGrid, canStand, stepTo, neighbor, DIRS } from './terrain.js';

export const MEET = Object.freeze({ min: 3, max: 4, man: 4, far: 16 });

const GROUND = Object.freeze({ traits: Object.freeze({}) });
const man = (W, a, b) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
const bySlot = (list) => list.slice().sort((a, b) => (a.slot | 0) - (b.slot | 0));

/** sim.js createState's placement for one side: one cell per unit in slot order, BFS from its own anchor (else anchor0), the first candidate with no
 *  taken cell directly above or below it (else, not strict, the first). `taken` grows. */
export function placeCells(terrain, list, anchor0, taken, strict = false) {
  const out = [];
  for (const u of bySlot(list)) {
    const got = spawnCells(terrain, u, Number.isInteger(u.anchor) && u.anchor >= 0 ? u.anchor : anchor0, terrain.w * terrain.h, taken);
    if (!got.length) return null;
    const stacked = (c) => taken.indexOf(c - terrain.w) >= 0 || taken.indexOf(c + terrain.w) >= 0;
    const free = got.find((c) => !stacked(c));
    if (free === undefined && strict) return null;
    const cell = free === undefined ? got[0] : free;
    taken.push(cell); out.push(cell);
  }
  return out;
}

function walkState(terrain, feat, from, foeCells) {
  const units = [{ id: '_w', side: 0, alive: true, cell: from, traits: {}, baseSpe: 80, stages: {} }];
  foeCells.forEach((c, i) => units.push({ id: '_f' + i, side: 1, alive: true, cell: c, traits: {} }));
  return { terrain, units, feat: Array.isArray(feat) ? feat.slice().sort() : [] };
}

/** The GAP: the least walking cost from any of `cells` to a free cell next to a foe (Manhattan 1), at most `budget`; -1 when more. */
export function gapOf(terrain, feat, cells, foeCells, budget) {
  const W = terrain.w, foe = new Set(foeCells);
  let best = -1;
  for (const c0 of cells) {
    const r = reach(walkState(terrain, feat, c0, foeCells), '_w', budget);
    for (const c of r.stops) {
      if (foe.has(c) || r.cost[c] < 0) continue;
      if (!foeCells.some((f) => man(W, c, f) === 1)) continue;
      if (best < 0 || r.cost[c] < best) best = r.cost[c];
    }
  }
  return best;
}

/** Walking order from `from` for the ground walker (no units in the way): the cells it can stand on, by (cost, cell). */
export function walkOrder(terrain, feat, from) {
  const r = reach(walkState(terrain, feat, from, []), '_w', terrain.w * terrain.h * 4);
  const out = [];
  for (let c = 0; c < r.cost.length; c++) if (r.cost[c] >= 0 && canStand(terrain, GROUND, c)) out.push([c, r.cost[c]]);
  out.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return out.map((x) => x[0]);
}

/** Which foes cannot be met on foot from `from` (the ROM step rule, any distance), and can the mark be reached (the story suites' F71 rule). */
function stuckOf(terrain, from, foeCells, mark) {
  const seen = new Set([from]), q = [from], W = terrain.w, H = terrain.h;
  for (let i = 0; i < q.length; i++) for (const d of DIRS) { const s = stepTo(terrain, GROUND, q[i], d); if (s && !seen.has(s.to)) { seen.add(s.to); q.push(s.to); } }
  const near = (c) => seen.has(c) || DIRS.some((d) => seen.has(neighbor(W, H, c, d)));
  return { foes: foeCells.filter((c) => !near(c)).length, mark: mark >= 0 ? seen.has(mark) : true };
}

/* ---- [afoot] rule feature 'afoot' (RULES.md "Every foe can be met"): a trainer battle never opens as a stand-off. A foe is MET when a plain ground
 * walker from your first tile reaches it (a cell next to it, the F71 rule), or when it is a foe that comes to you (tag 'charge' or 'zone', or no tag:
 * ai_tags.js) and its own walk (its own Flying / Water / Surf) reaches a cell next to that ground. A foe that is neither -- a land Pokemon on another
 * shore of the Lake of Rage, a BOSS party on the lower floor of Victory Road 3F -- leaves a squad of land Pokemon nothing it can ever do but wait for
 * TIME UP. Under 'afoot' the opening is mended in two steps, each a pure function of the stage:
 *   1. your deploy area: when another ground meets every foe, the opening is made again from the nearest such cell (breadth-first over every cell from
 *      the stage's entry: the ROM walk to it lies outside the battle's window), as 'meet' makes it from the entry;
 *   2. else each trainer party with a foe not met walks up, as a ROM trainer does when it sees you ('meet' DEFEND's 'foe' mode): it starts around the
 *      first cell, breadth-first from its ROM object over every cell, on your ground, with no tile of yours within MEET.man of it and every one of its
 *      Pokemon met. A battle saved without 'afoot' is built exactly as before. ---- */
const MOBILE = Object.freeze(['charge', 'zone']);
/** the cells a ground walker reaches from `from` (the ROM step rule, any distance; no units in the way) */
function groundOf(terrain, from) {
  const seen = new Uint8Array(terrain.w * terrain.h), q = [from];
  seen[from] = 1;
  for (let i = 0; i < q.length; i++) for (const d of DIRS) { const s = stepTo(terrain, GROUND, q[i], d); if (s && !seen[s.to]) { seen[s.to] = 1; q.push(s.to); } }
  return seen;
}
/** per foe, the cells from which your ground MEETS it: its cell and the cells next to it, and, for a foe that comes, every cell its own walk takes and
 *  the cells next to those */
function meetSets(terrain, foeList, cells, tags) {
  const W = terrain.w, H = terrain.h;
  const ring = (set, c) => { set.add(c); for (const d of DIRS) { const n = neighbor(W, H, c, d); if (n >= 0) set.add(n); } };
  return foeList.map((u, i) => {
    const set = new Set(), c0 = cells[i];
    ring(set, c0);
    const t = !tags || u.extra || u.wild ? 'charge' : (tags.trainers && tags.trainers[u.trainer | 0]) || 'charge';
    if (MOBILE.includes(t)) {
      const seen = new Uint8Array(W * H), q = [c0];
      seen[c0] = 1;
      for (let k = 0; k < q.length; k++) { ring(set, q[k]); for (const d of DIRS) { const s = stepTo(terrain, u, q[k], d); if (s && !seen[s.to]) { seen[s.to] = 1; q.push(s.to); } } }
    }
    return set;
  });
}
/** the indexes of the foes your ground `S` (groundOf) does not meet */
const unmet = (S, sets) => sets.map((set, i) => i).filter((i) => { for (const c of sets[i]) if (S[c]) return false; return true; });
/** every cell breadth-first from `from` over the whole grid (walls, water and heights ignored), nearest first */
function anyOrder(terrain, from) {
  const n = terrain.w * terrain.h, seen = new Uint8Array(n), q = [from];
  seen[from] = 1;
  for (let i = 0; i < q.length; i++) for (const d of DIRS) { const m = neighbor(terrain.w, terrain.h, q[i], d); if (m >= 0 && !seen[m]) { seen[m] = 1; q.push(m); } }
  return q;
}

export function meetStage(args) {
  const out = meetCore(args);
  if (!(Array.isArray(args.feat) && args.feat.includes('afoot')) || out.mode === 'none' || !out.tiles.length) return out;
  // SURVIVE and HOLD THE MARK are won by lasting the turns, so a foe that never comes cannot keep them from ending: left as they open.
  const ob = args.objective;
  if (ob && (ob.kind === 'survive' || ob.kind === 'defend')) return out;
  return afoot(args, out);
}

function placeAll(terrain, out, anchors) {
  const mine = bySlot(out.units.filter((u) => u.side === 0)), foes = bySlot(out.units.filter((u) => u.side === 1));
  const taken = [];
  const you = placeCells(terrain, mine.map((u) => ({ ...GROUND, slot: u.slot, anchor: u.anchor })), anchors[0], taken, false);
  const them = you ? placeCells(terrain, foes, anchors[1], taken) : null;
  return them ? { you, them, foes } : null;
}

function afoot(args, out) {
  const { raw, anchors, objective = null } = args, tags = args.tags || null;
  const terrain = classifyGrid(raw), W = terrain.w;
  const mark = objective && Number.isInteger(objective.cell) ? objective.cell : -1;
  const p0 = placeAll(terrain, out, out.anchors);
  if (!p0) return out;
  const sets0 = meetSets(terrain, p0.foes, p0.them, tags);
  const S0 = groundOf(terrain, p0.you[0]);
  if (!unmet(S0, sets0).length) return out;                                          // (every stage the ROM opens well: unchanged)
  // 1. another ground that meets every foe: the opening made again from the nearest such cell
  const seenS = new Uint8Array(W * terrain.h);
  for (const c of anyOrder(terrain, anchors[0])) {
    if (seenS[c] || !canStand(terrain, GROUND, c)) continue;
    const S = groundOf(terrain, c);
    for (let i = 0; i < S.length; i++) if (S[i]) seenS[i] = 1;                      // (one test per ground: every cell of it gives the same answer)
    if (unmet(S, sets0).length) continue;
    const again = meetCore({ ...args, anchors: { 0: c, 1: anchors[1] } });
    if (again.mode === 'none' || !again.tiles.length) continue;
    const p = placeAll(terrain, again, again.anchors);
    if (!p || unmet(groundOf(terrain, p.you[0]), meetSets(terrain, p.foes, p.them, tags)).length) continue;
    return { ...again, mode: again.mode === 'kept' ? 'you' : again.mode, moved: true, cell: Number.isInteger(again.cell) ? again.cell : c, afoot: { mode: 'ground', cell: c } };
  }
  // 2. no ground meets them all: each trainer party (an added wild Pokemon on its own) with a foe not met walks up onto yours
  let units = out.units.map((u) => ({ ...u }));
  const tiles = out.tiles.slice(), walked = {};
  const groupOf = (u) => (u.extra || u.wild ? 'x' + u.id : 't' + (u.trainer | 0));
  const first = unmet(S0, sets0).map((i) => groupOf(p0.foes[i]));
  const groups = [...new Set(first)];
  for (const gk of groups) {
    const cur = placeAll(terrain, { units }, out.anchors);
    if (!cur) break;
    const party = cur.foes.filter((u) => groupOf(u) === gk);
    if (!party.length) continue;
    const from = Number.isInteger(party[0].anchor) && party[0].anchor >= 0 ? party[0].anchor : cur.them[cur.foes.indexOf(party[0])];
    let hit = -1, fallback = -1;
    for (const c of anyOrder(terrain, from)) {
      if (!S0[c] || !canStand(terrain, party[0], c)) continue;
      const trial = units.map((u) => (u.side === 1 && groupOf(u) === gk ? { ...u, anchor: c } : u));
      const p = placeAll(terrain, { units: trial }, out.anchors);
      if (!p) continue;
      const idx = p.foes.map((u, i) => i).filter((i) => groupOf(p.foes[i]) === gk);
      const cells = idx.map((i) => p.them[i]);
      if (cells.includes(mark) || !p.you.every((a) => cells.every((b) => man(W, a, b) >= MEET.man))) continue;
      if (fallback < 0) fallback = c;
      const sets = meetSets(terrain, idx.map((i) => p.foes[i]), cells, tags);
      if (unmet(S0, sets).length) continue;
      hit = c; break;
    }
    const c = hit >= 0 ? hit : fallback;
    if (c < 0) continue;
    units = units.map((u) => (u.side === 1 && groupOf(u) === gk ? { ...u, anchor: c } : u));
    walked[gk] = c;
  }
  if (!Object.keys(walked).length) return out;
  const p = placeAll(terrain, { units }, out.anchors);
  return { ...out, units, moved: true, gap: p ? gapOf(terrain, args.feat, p.you, p.them, MEET.far) : out.gap, stuck: p ? stuckOf(terrain, p.you[0], p.them, mark) : out.stuck, tiles,
    afoot: { mode: 'walk', walked: Object.fromEntries(Object.entries(walked).filter(([k]) => k[0] === 't').map(([k, v]) => [+k.slice(1), v])) } };
}

function meetCore({ raw, anchors, units, feat = [], objective = null }) {
  const terrain = classifyGrid(raw), W = terrain.w;
  const mine = bySlot(units.filter((u) => u.side === 0)), foes = bySlot(units.filter((u) => u.side === 1));
  const mark = objective && Number.isInteger(objective.cell) ? objective.cell : -1;
  /** your tiles from a first cell, then every foe's cell as createState places them (null: no strict tiles there) */
  const open = (a0, foeList) => {
    const taken = [];
    const you = placeCells(terrain, mine.map((u) => ({ ...GROUND, slot: u.slot })), a0, taken, true);
    if (!you) return null;
    const them = placeCells(terrain, foeList, anchors[1], taken);
    return them ? { you, them } : null;
  };
  const spaced = (o) => o.you.every((a) => o.them.every((b) => man(W, a, b) >= MEET.man)) && !o.them.includes(mark);
  const finish = (mode, a0, o, foeList, extra = {}) => {
    const tile = new Map(mine.map((u, k) => [u, o.you[k]]));
    const out = units.map((u) => (u.side === 0 ? { ...u, anchor: tile.get(u) } : foeList.includes(u) ? u : { ...foeList.find((f) => f.id === u.id) }));
    return { anchors: { 0: a0, 1: anchors[1] }, units: out, mode, gap: gapOf(terrain, feat, o.you, o.them, MEET.far), tiles: o.you.slice(), moved: mode !== 'kept', stuck: stuckOf(terrain, o.you[0], o.them, mark) /* [win:stage] */, ...extra };
  };
  if (!mine.length) return { anchors, units, mode: 'none', gap: -1, tiles: [], moved: false };
  const o0 = open(anchors[0], foes);
  if (!o0) return { anchors, units, mode: 'none', gap: -1, tiles: [], moved: false };   // (no strict tiles at the entry: createState places as before)
  const keep = () => finish('kept', anchors[0], o0, foes);
  if (!foes.length) return keep();
  const s0 = stuckOf(terrain, o0.you[0], o0.them, mark);
  const same = (o) => { const s = stuckOf(terrain, o.you[0], o.them, mark); return s.foes <= s0.foes && (s.mark || !s0.mark); };
  /** the first candidate in the band, else the one with the least GAP (the earliest of equals); -> [index, opening, gap] or null */
  const search = (cands, build) => {
    let best = null;
    for (const pass of [MEET.max, MEET.far]) {
      for (let i = 0; i < cands.length; i++) {
        const o = build(cands[i]);
        if (!o || !spaced(o) || !same(o)) continue;
        const g = gapOf(terrain, feat, o.you, o.them, pass);
        if (g < MEET.min) continue;
        if (pass === MEET.max) return [i, o, g];
        if (!best || g < best[2]) best = [i, o, g];
      }
      if (best) return best;
    }
    return null;
  };
  if (spaced(o0) && gapOf(terrain, feat, o0.you, o0.them, MEET.max) >= MEET.min) return keep();
  if (objective && objective.kind === 'defend') {
    // 'foe': the trainer whose party is the nearest walk from your tiles comes to you (a reinforcement or an extra wild Pokemon never does)
    const trainers = [...new Set(foes.filter((u) => !u.extra).map((u) => u.trainer | 0))].sort((a, b) => a - b);
    let k = -1, kd = Infinity;
    for (const t of trainers) {
      const cells = o0.them.filter((_, i) => (foes[i].trainer | 0) === t && !foes[i].extra);
      const g = gapOf(terrain, feat, o0.you, cells, W * terrain.h * 4);
      if (g >= 0 && g < kd) { kd = g; k = t; }
    }
    if (k < 0) return keep();
    const party = foes.filter((u) => (u.trainer | 0) === k && !u.extra);
    const moveTo = (c) => foes.map((u) => (party.includes(u) ? { ...u, anchor: c } : u));
    const hit = search(walkOrder(terrain, feat, party[0].anchor), (c) => { const o = open(anchors[0], moveTo(c)); return o; });
    if (!hit) return keep();
    const cand = walkOrder(terrain, feat, party[0].anchor)[hit[0]];
    if (hit[2] >= gapOf(terrain, feat, o0.you, o0.them, MEET.far) && gapOf(terrain, feat, o0.you, o0.them, MEET.far) >= 0 && spaced(o0)) return keep();
    return finish('foe', anchors[0], hit[1], moveTo(cand), { trainer: k, cell: cand });
  }
  // 'you': your deploy area walks up from the stage's entry
  // (the full merge) a stage whose ROM entry is no cell a ground walker stands on (Ultra Violet's Bond Bridge east: its entry cell is water, behaviour 0x15)
  // walks from your first tile instead -- from the entry the order was empty, and the opening stayed 2 cells from a foe with the band in reach
  const order0 = walkOrder(terrain, feat, anchors[0]), order = order0.length ? order0 : walkOrder(terrain, feat, o0.you[0]);
  const hit = search(order, (c) => open(c, foes));
  if (!hit) return keep();
  const c = order[hit[0]];
  return c === anchors[0] ? keep() : finish('you', c, hit[1], foes, { cell: c });
}
