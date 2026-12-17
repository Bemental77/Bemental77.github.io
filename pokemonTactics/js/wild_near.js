// pokemonTactics/js/wild_near.js -- [wild:near] WHERE A WILD BATTLE'S POKEMON START (rule feature 'near', rules_features.js; RULES.md "Wild placement").
//
//   nearCells({ raw, anchors, units, key }) -> cell[] | null    one start cell per wild unit (side 1, slot order), or null where none fits
//   applyNear({ raw, anchors, units, key })                     sets each wild unit's `anchor` to its cell (sim.createState spawns it exactly there)
//
// In the ROM a wild Pokemon appears where the player walks in the grass, so it is next to the player from the first frame. Before this feature a
// wild battle put its foes on the field's FOE cell (field.js loadFieldStage: the far end of the cut), 7 to 34 walking steps from the squad, and a
// wild battle opened with several turns of walking. With it (site choice, RULES.md):
//   - the squad's cells are found first, exactly as sim.createState places side 0 (spawnCells from the player cell, the no-stacking rule);
//   - a wild Pokemon starts NEAR..FAR (2..4) WALKING STEPS from the nearest squad cell (terrain.js stepTo for a plain land walker, so every foe can be
//     walked up to) and never next to one (Manhattan >= 2): the player moves first and is not swarmed;
//   - on a land cell it can stand on, never a squad cell, never directly above or below a taken cell (createState's no-stacking rule, so the cell is
//     the one createState picks);
//   - preferring, in order: no other wild Pokemon in the 8 cells around it; the ROM's TALL GRASS (terrain.js CLASS.GRASS: the encounter metatiles;
//     a cave has none, so its floor is used); no other wild Pokemon on its row or column (spread, not one line);
//   - ties broken by an FNV-1a hash of `key` (the field id and the drawn foes, which drawWild took from the run seed), slot and cell: the same
//     encounter starts on the same cells, in Node and in the browser;
//   - if no cell fits 2..4 the band widens one step at a time; if none at all, the unit keeps its old anchor.
// Pure ES module: no DOM, no clock, no randomness.

import { classifyGrid, canStand, stepTo, DIRS, CLASS } from './terrain.js';
import { spawnCells, walkable, joinsStart } from './reach.js';

export const NEAR = 2, FAR = 4;

/** a < b, element by element (the first difference decides). */
function lexLess(a, b) { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; }
function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0; return h >>> 0; }

/** The cells side 0 starts on, in slot order, exactly as sim.createState places them ([deploy5] back: the battle plays the rule feature 'deploy5',
 *  so a member never starts in a walled pocket: reach.js joinsStart). */
export function squadCells(terrain, anchors, units, back = false) {
  const taken = [], w = terrain.w;
  for (const u of units.filter((x) => x.side === 0).sort((a, b) => a.slot - b.slot)) {
    const home = Number.isInteger(u.anchor) && u.anchor >= 0 ? u.anchor : anchors[0];
    const got = spawnCells(terrain, u, home, terrain.w * terrain.h, taken);
    if (!got.length) return null;
    const stacked = (c) => taken.indexOf(c - w) >= 0 || taken.indexOf(c + w) >= 0;
    let area = null;
    const ok = back ? (c) => joinsStart(terrain, u, c, home, area || (area = walkable(terrain, u, home))) : () => true;
    const free = got.find((c) => !stacked(c) && ok(c));
    const any = free === undefined ? got.find(ok) : free;
    taken.push(any === undefined ? got[0] : any);
  }
  return taken;
}

/** Walking steps from the nearest of `from` (a plain land walker: no water; a ledge only the way it drops). -1 = cannot be walked to. */
export function walkSteps(terrain, from) {
  const n = terrain.w * terrain.h, d = new Array(n).fill(-1), q = [], walker = { traits: {} };
  for (const c of from) if (d[c] < 0) { d[c] = 0; q.push(c); }
  for (let i = 0; i < q.length; i++) for (const dir of DIRS) { const s = stepTo(terrain, walker, q[i], dir); if (s && d[s.to] < 0) { d[s.to] = d[q[i]] + 1; q.push(s.to); } }
  return d;
}

export function nearCells({ raw, anchors, units, key = '', back = false }) {
  const terrain = classifyGrid(raw), w = terrain.w, n = w * terrain.h;
  const squad = squadCells(terrain, anchors, units, back);
  const foes = units.filter((u) => u.side === 1).sort((a, b) => a.slot - b.slot);
  if (!squad || !squad.length) return foes.map(() => null);
  const steps = walkSteps(terrain, squad);
  const xy = (c) => [c % w, (c / w) | 0];
  const man = (a, b) => { const [ax, ay] = xy(a), [bx, by] = xy(b); return Math.abs(ax - bx) + Math.abs(ay - by); };
  const taken = squad.slice(), wild = [], out = [];
  for (const u of foes) {
    const stacked = (c) => taken.indexOf(c - w) >= 0 || taken.indexOf(c + w) >= 0;
    const fits = (c) => canStand(terrain, u, c) && terrain.cls[c] !== CLASS.WATER && taken.indexOf(c) < 0 && !stacked(c) && squad.every((p) => man(p, c) >= NEAR);
    let best = null;
    for (let far = FAR; best === null && far <= w + terrain.h; far++) {
      for (let c = 0; c < n; c++) {
        if (!(steps[c] >= NEAR && steps[c] <= far) || !fits(c)) continue;
        const [cx, cy] = xy(c);
        const score = [
          wild.some((f) => { const [fx, fy] = xy(f); return Math.abs(fx - cx) <= 1 && Math.abs(fy - cy) <= 1; }) ? 1 : 0,
          terrain.cls[c] === CLASS.GRASS ? 0 : 1,
          wild.filter((f) => { const [fx, fy] = xy(f); return fx === cx || fy === cy; }).length,
          fnv(key + '|' + u.slot + '|' + c),
        ];
        if (!best || lexLess(score, best.score)) best = { c, score };
      }
    }
    if (best === null) { out.push(null); continue; }
    out.push(best.c); taken.push(best.c); wild.push(best.c);
  }
  return out;
}

/** Sets each wild unit's `anchor` (side 1) to its nearCells cell; a unit with no cell keeps the anchor it had. Returns the units. */
export function applyNear({ raw, anchors, units, key = '', back = false }) {
  const cells = nearCells({ raw, anchors, units, key, back });
  units.filter((u) => u.side === 1).sort((a, b) => a.slot - b.slot).forEach((u, i) => { if (cells[i] !== null && cells[i] !== undefined) u.anchor = cells[i]; });
  return units;
}
