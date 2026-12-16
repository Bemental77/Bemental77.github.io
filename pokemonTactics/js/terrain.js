// pokemonTactics/js/terrain.js -- behaviour byte + collision + elevation -> terrain class, step rule, standability.
// CORE module (CONTRACT.md section 3). Pure: no imports, no DOM, no clock, no randomness. Every value is a plain integer or
// string so a Terrain can be written as JSON.
// The behaviour labels were checked against ROM renders in Step 0 (CONTRACT.md section 11). The costs, the water rule and the
// ledge cost are SITE CHOICES (RULES.md).

export const CLASS = Object.freeze({ GROUND: 'ground', GRASS: 'grass', SAND: 'sand', WATER: 'water', LEDGE: 'ledge', WALL: 'wall' });
export const COST = Object.freeze({ ground: 1, grass: 2, sand: 2, water: 1 });     // water: only for units that may enter it
export const MB_GRASS = Object.freeze([0x02, 0x03, 0x06, 0x07]);
export const MB_SAND = Object.freeze([0x17, 0x21]);
export const MB_WATER = Object.freeze([0x10, 0x15]);
export const MB_LEDGE = Object.freeze({ 0x38: 'right', 0x39: 'left', 0x3b: 'down' });   // 0x3a (north) occurs on no cell of this ROM

/** The shared direction order (CONTRACT.md section 1; world_rom.js DIRS). Every neighbour loop uses it. */
export const DIRS = Object.freeze(['down', 'up', 'left', 'right']);
export const DELTA = Object.freeze({ down: Object.freeze([0, 1]), up: Object.freeze([0, -1]), left: Object.freeze([-1, 0]), right: Object.freeze([1, 0]) });

/** The cell next to `i` in `dir`, or -1 outside the w x h grid. */
export function neighbor(w, h, i, dir) {
  const d = DELTA[dir];
  if (!d) return -1;
  const x = (i % w) + d[0], y = ((i / w) | 0) + d[1];
  if (x < 0 || y < 0 || x >= w || y >= h) return -1;
  return y * w + x;
}

function isWaterRaw(raw, i) { return raw.e[i] === 1 || MB_WATER.indexOf(raw.b[i]) >= 0; }

/** RawGrid { w, h, b[], c[], e[] } -> Terrain { w, h, cls[], e[], ledge[] }. */
export function classifyGrid(raw) {
  const { w, h } = raw;
  const n = w * h;
  if (!(w > 0 && h > 0) || raw.b.length !== n || raw.c.length !== n || raw.e.length !== n) throw new Error('classifyGrid: RawGrid arrays must be w*h long');
  const cls = new Array(n), ledge = new Array(n), e = new Array(n);
  for (let i = 0; i < n; i++) {
    e[i] = raw.e[i] | 0;
    ledge[i] = null;
    const b = raw.b[i];
    if (raw.c[i] === 1) {
      const dir = MB_LEDGE[b];
      let isLedge = false;
      if (dir) {
        const opp = dir === 'down' ? 'up' : dir === 'left' ? 'right' : 'left';
        const before = neighbor(w, h, i, opp), beyond = neighbor(w, h, i, dir);
        isLedge = before >= 0 && beyond >= 0 && raw.c[before] === 0 && raw.c[beyond] === 0 && !isWaterRaw(raw, before) && !isWaterRaw(raw, beyond);
      }
      if (isLedge) { cls[i] = CLASS.LEDGE; ledge[i] = dir; } else cls[i] = CLASS.WALL;
    } else if (isWaterRaw(raw, i)) cls[i] = CLASS.WATER;
    else if (MB_GRASS.indexOf(b) >= 0) cls[i] = CLASS.GRASS;
    else if (MB_SAND.indexOf(b) >= 0) cls[i] = CLASS.SAND;
    else cls[i] = CLASS.GROUND;
  }
  return { w, h, cls, e, ledge };
}

/** May this unit enter water: Flying type, Water type, or Surf among its learnable moves. */
export function mayWater(unit) {
  const t = (unit && unit.traits) || {};
  return !!(t.flying || t.water || t.surf);
}

/** Can the unit stand on `cell`: ground, grass or sand; or water when it may enter water. Walls and ledges never. */
export function canStand(terrain, unit, cell) {
  if (!(cell >= 0 && cell < terrain.w * terrain.h)) return false;
  const c = terrain.cls[cell];
  if (c === CLASS.GROUND || c === CLASS.GRASS || c === CLASS.SAND) return true;
  return c === CLASS.WATER && mayWater(unit);
}

function elevOk(e0, e1) { return e1 === 0 || e1 === 15 || e0 === 0 || e0 === 15 || e1 === e0; }

/** One step from `from` in `dir` -> { to, cost, elev } or null. A ledge is jumped over: `to` is the landing cell. */
export function stepTo(terrain, unit, from, dir) {
  const { w, h, cls, e } = terrain;
  const n = neighbor(w, h, from, dir);
  if (n < 0) return null;
  const c = cls[n];
  if (c === CLASS.WALL) return null;
  if (c === CLASS.LEDGE) {
    if (terrain.ledge[n] !== dir) return null;
    const m = neighbor(w, h, n, dir);
    if (m < 0 || !canStand(terrain, unit, m)) return null;
    return { to: m, cost: COST[cls[m]] + 1, elev: e[m] };
  }
  if (c === CLASS.WATER) {
    if (!mayWater(unit)) return null;
    return { to: n, cost: COST.water, elev: e[n] };
  }
  const flying = !!(unit && unit.traits && unit.traits.flying);
  const leavingWater = cls[from] === CLASS.WATER && mayWater(unit);
  if (!flying && !leavingWater && !elevOk(e[from], e[n])) return null;
  return { to: n, cost: COST[c], elev: e[n] };
}
