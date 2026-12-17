// pokemonTactics/js/win.js -- THE BATTLE WINDOW (rule feature 'win', RULES.md "The ground a trainer battle is fought on"): a trainer battle is fought on
// a SMALLER PIECE of the ROM map CUT AROUND WHERE THE TRAINER STANDS in the ROM (its object event on that map), so each trainer's battle is fought on
// the ground around that trainer, and two trainers' battles look different because the ground around them differs.
//
//   WIN = { w0, h0, wMax, hMax, pad, lean, tries }   the site's window rule:
//        the KEY cells: every trainer on the map at the start (its ROM object / coord event; a trainer that comes later as a REINFORCEMENT is not one)
//        and the SEIZE / DEFEND mark. Size: w0 x h0, grown to hold the key cells with `pad` cells around them, at most wMax x hMax, never more than
//        the stage's rect. Key cells that need more than wMax (hMax) even with one cell around them (trainers far apart on one map): on that axis
//        the window is the smallest piece holding them with `pad` around them (clipped by the rect). A stage rect no bigger than the window: nothing
//        is cut ('whole').
//        Place: centred on the key cells, leaning at most `lean` cells (and at most a quarter of its size) toward the stage's ROM entry -- the side
//        you come from -- kept inside the rect with the key cells' `pad`; then the other placements by distance from that one (then wMax x hMax).
//   windowStage(stage, entry, judge) -> { stage, win }   stage: field.js loadCampaignStage's. -> a stage cut to the window: rect (map cells), raw
//        (the ROM's cells as they are: behaviour, collision, height), anchors { 0: the APPROACH, 1: the leader's }, trainerAnchors (cut-local), and
//        `win` = { mode: 'cut' | 'own' | 'whole', x, y, w, h (map cells), approach (cut-local), from: the rect it was cut from }. A placement holds
//        every key cell; its APPROACHES are the cells where your walk from the stage's ROM entry comes into the window (the entry itself when it is
//        inside), in walking order, one per piece of ground, from which every trainer and mark you could walk to on the whole rect can still be
//        walked to inside the window -- so you deploy on the side you walk in from. `judge(cut)` (game.js: meet's opening on it is as close as on
//        the whole rect, no more foes out of reach) takes the first of at most `tries`; none taken: 'own' (no judge: the first). Cells outside
//        the window are not part of the battle: not walkable, not drawn (the camera stops at the window's edge).
//   nearCell(stage, x, y) -> the cell of a cut stage for the cut-local (x, y), which may lie outside the window: itself when inside, else the nearest
//        cell a ground walker can stand on (Manhattan, then the lowest index). A reinforcement whose ROM warp is outside the window arrives there
//        (mapx_stage.js): at the window's edge nearest its door. A trainer outside the window (only a REINFORCEMENT's) is anchored the same way.
//
// Pure ES module. Imports terrain.js / meet.js only. No DOM, no clock, no randomness: a function of the stage alone. A battle saved before the
// feature (no 'win' in its features) is built on the stage's own rect (game.js does not call this). NOTHING ROM-DERIVED IS WRITTEN HERE.

import { classifyGrid, canStand, stepTo, neighbor, DIRS } from './terrain.js';
import { walkOrder } from './meet.js';

export const WIN = Object.freeze({ w0: 17, h0: 12, wMax: 20, hMax: 14, pad: 2, lean: 4, tries: 64, growTries: 8, growMax: 240 /* [win2] */ });

const GROUND = Object.freeze({ traits: Object.freeze({}) });

function crop(raw, x0, y0, w, h) {
  const n = w * h, b = new Array(n), c = new Array(n), e = new Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (y0 + y) * raw.w + (x0 + x), i = y * w + x; b[i] = raw.b[s]; c[i] = raw.c[s]; e[i] = raw.e[s]; }
  return { w, h, b, c, e };
}

/** the cells (and cells next to them) a ground walker reaches from `from` by the ROM step rule */
function walkable(terrain, from) {
  const seen = new Set([from]), q = [from];
  for (let i = 0; i < q.length; i++) for (const d of DIRS) { const s = stepTo(terrain, GROUND, q[i], d); if (s && !seen.has(s.to)) { seen.add(s.to); q.push(s.to); } }
  return (c) => seen.has(c) || DIRS.some((d) => seen.has(neighbor(terrain.w, terrain.h, c, d)));
}

/** nearest standable cell of `terrain` to (x, y) (which may lie outside it): Manhattan, then the lowest index */
function nearest(terrain, x, y) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < terrain.w * terrain.h; i++) {
    if (!canStand(terrain, GROUND, i)) continue;
    const d = Math.abs((i % terrain.w) - x) + Math.abs(((i / terrain.w) | 0) - y);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

export function nearCell(stage, x, y) {
  const t = classifyGrid(stage.raw);
  if (x >= 0 && y >= 0 && x < t.w && y < t.h) return y * t.w + x;
  return nearest(t, x, y);
}

/** the key cells of a stage (rect-local): the trainers on the map at the start, and the mark */
function keysOf(stage, entry) {
  const R = stage.rect, W = R.w;
  const late = new Set((Array.isArray(entry.reinforce) ? entry.reinforce : []).filter((w) => Number.isInteger(w.trainer)).map((w) => w.trainer));
  const keys = stage.trainerAnchors.filter((_, i) => !late.has(i));
  const ob = entry.objective;
  if (ob && Array.isArray(ob.cell)) keys.push((ob.cell[1] - R.y) * W + (ob.cell[0] - R.x));
  return { keys, late };
}

const span = (lo, hi, w, size, pad, want) => {
  // window start on one axis: holds [lo, hi] with `pad` (clipped by the rect), as near `want` as that allows, inside [0, size - w]
  const a = Math.max(0, Math.min(size - w, hi + pad - (w - 1))), b = Math.min(size - w, Math.max(0, lo - pad));
  const lo2 = Math.min(a, b), hi2 = Math.max(a, b);
  return Math.max(lo2, Math.min(hi2, want));
};

export function windowStage(stage, entry, judge = null, { grow = false } = {}) {
  const R = stage.rect, W = R.w, H = R.h, full = classifyGrid(stage.raw);
  const own = (mode) => ({ stage, win: { mode, x: R.x, y: R.y, w: W, h: H, approach: stage.anchors[0], from: { ...R } } });
  const { keys } = keysOf(stage, entry);
  if (!keys.length) return own('own');
  const xs = keys.map((c) => c % W), ys = keys.map((c) => (c / W) | 0);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const needW = Math.min(W, x1 - x0 + 1 + 2 * WIN.pad), needH = Math.min(H, y1 - y0 + 1 + 2 * WIN.pad);
  // far apart (not even one cell around them fits in wMax x hMax): the window on that axis is the smallest piece holding them with `pad` around
  const farW = Math.min(W, x1 - x0 + 3) > WIN.wMax, farH = Math.min(H, y1 - y0 + 3) > WIN.hMax;
  const p0 = stage.anchors[0], px = p0 % W, py = (p0 / W) | 0;
  const reachFull = walkable(full, p0);
  const want = keys.filter((c) => reachFull(c));
  const order = walkOrder(full, [], p0);   // the ground walk from the entry: the first window cell on it is where you come in
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const lean = (d, size) => Math.sign(d) * Math.min(Math.abs(d), WIN.lean, Math.floor(size / 4));
  const inWalk = new Set(order);
  /** the window of w x h at (wx, wy) -> its cuts, one per APPROACH (the cells where your walk from the entry comes into the window -- the entry
   *  itself when it is inside -- in walking order, those from which every trainer and mark you could walk to on the whole rect can still be
   *  walked to inside the window); [] when it loses a key cell */
  const at = (w, h, wx, wy) => {
    const raw = crop(stage.raw, wx, wy, w, h), t = classifyGrid(raw);
    const local = (c) => { const x = (c % W) - wx, y = ((c / W) | 0) - wy; return x >= 0 && y >= 0 && x < w && y < h ? y * w + x : -1; };
    if (!keys.every((c) => local(c) >= 0)) return [];
    const doors = order.filter((c) => {
      const l = local(c);
      if (l < 0 || !canStand(t, GROUND, l)) return false;
      return c === p0 || DIRS.some((d) => { const n = neighbor(W, H, c, d); return n >= 0 && inWalk.has(n) && local(n) < 0; });
    });
    const ta = stage.trainerAnchors.map((c) => { const l = local(c); return l >= 0 ? l : nearest(t, (c % W) - wx, ((c / W) | 0) - wy); });
    const out = [], seen = [];
    for (const c of doors) {
      const l = local(c);
      if (seen.some((f) => f(l))) continue;          // the same piece of ground as an approach already taken
      const reach = walkable(t, l);
      if (!want.every((k) => reach(local(k)))) continue;
      seen.push(reach);
      const cut = { ...stage, rect: { x: R.x + wx, y: R.y + wy, w, h }, raw, anchors: { 0: l, 1: ta[ta.length - 1] }, trainerAnchors: ta };
      cut.win = { mode: 'cut', x: R.x + wx, y: R.y + wy, w, h, approach: l, from: { ...R } };
      out.push(cut);
    }
    return out;
  };
  /** w x h: the placement nearest the preferred one (centred on the key cells, leaning toward the entry) that keeps every key cell and walk */
  let tried = 0, budget = WIN.tries;
  const tryWin = (w, h) => {
    if (w >= W && h >= H) return { hit: null, first: null };
    const bx = span(x0, x1, w, W, WIN.pad, Math.round(cx - (w - 1) / 2 + lean(px - cx, w)));
    const by = span(y0, y1, h, H, WIN.pad, Math.round(cy - (h - 1) / 2 + lean(py - cy, h)));
    const cand = [];
    for (let wy = 0; wy <= H - h; wy++) for (let wx = 0; wx <= W - w; wx++) cand.push([Math.abs(wx - bx) + Math.abs(wy - by), wy, wx]);
    cand.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    let first = null;
    for (const [, wy, wx] of cand) {
      for (const cut of at(w, h, wx, wy)) {
        if (!judge || judge(cut)) return { hit: cut, first: first || cut };
        if (!first) first = cut;
        if (++tried >= budget) return { hit: null, first };
      }
    }
    return { hit: null, first };
  };
  const w = farW ? needW : Math.min(W, WIN.wMax, Math.max(WIN.w0, needW)), h = farH ? needH : Math.min(H, WIN.hMax, Math.max(WIN.h0, needH));
  if (w >= W && h >= H) return own('whole');
  const w2 = farW ? w : Math.min(W, WIN.wMax), h2 = farH ? h : Math.min(H, WIN.hMax);
  const a = tryWin(w, h), b = a.hit || (w >= w2 && h >= h2) ? { hit: null, first: null } : tryWin(w2, h2);
  let cut = a.hit || b.hit || (judge ? null : a.first || b.first);   // no window opens as close as the whole rect: the stage's own layout
  // [win2] (rule feature 'win2'; the audit: Viridian Forest north and the hidden Kanto's Misty still fought on the whole map) none of those:
  // the window GROWS past wMax x hMax, the smallest first (by area, then by how far past), up to one cell less than the rect on an axis, each size
  // tried at WIN.growTries placements, WIN.growMax tries in all: the smallest piece of the map that keeps your walk to every trainer and opens as
  // close as the whole rect does. Still none: the stage's own rect
  if (!cut && grow && judge) {
    const sizes = [];
    for (let gw = Math.min(W, Math.max(w, w2)); gw <= W; gw++) for (let gh = Math.min(H, Math.max(h, h2)); gh <= H; gh++) if (!(gw >= W && gh >= H) && (gw > w2 || gh > h2)) sizes.push([gw * gh, Math.max(gw - w2, gh - h2), gw, gh]);
    sizes.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[3] - q[3]);
    let all = 0;
    for (const [, , gw, gh] of sizes) {
      if (all >= WIN.growMax) break;
      tried = 0; budget = Math.min(WIN.growTries, WIN.growMax - all);
      const g = tryWin(gw, gh); all += tried || 1;
      if (g.hit) { cut = g.hit; break; }
    }
  }
  return cut ? { stage: cut, win: cut.win } : own('own');
}
