// pokemonTactics/js/world.js -- THE WORLD OUTSIDE THE BATTLES, READ FROM THE ROM: the region map picture (the game's own fly / town map), its nodes
// (the ROM's map sections: towns, routes, Sprout Tower), the roads between them (the ROM's map connections and warps), and each route's wild table.
//
//   const region = loadRegion(rom, world, storyManifest, story);
//   region.picture                 { width: 240, height: 160, rgba }: the region map, decoded from the ROM (tiles, tilemap, palette at the manifest's offsets)
//   region.nodes[i]                { id, kind: 'town' | 'route' | 'dungeon', need, maps, section, box: { x, y, w, h }, cx, cy, name (the ROM's section name),
//                                    stages: [story stage indexes], wild: { group, num, rate, slots } | null, field (a wild battle's map cut) | null,
//                                    center: { group, num } | null (the town's Pokemon Center map: its warp into a ROM Center) }
//   region.adj[i]                  the node indexes a road joins to node i (ascending)
//   region.start                   the start node's index
//   wildLand(rom, W, group, num)   -> { rate, slots: [{ min, max, species }] } | null: the ROM's land table (time-of-day block 0) for a map
//   drawWild(table, seed, count)   -> { seed, foes: [{ species, level }] }: `count` wild Pokemon drawn with the engine's land-slot odds
//   encounterChance(rate)          the percent chance that stopping on a route starts a wild battle (site choice: twice the ROM's land rate, max 100)
//   isOpen(node, cleared) / pathBetween(region, a, b, cleared) / nodeToward(region, from, dir, cleared) / nodeOfStage(region, stageIdx)
//
// How the picture is laid out (measured on this ROM): 256 8bpp tiles (smol), a 64x64 one-byte-per-tile affine tilemap (smol tilemap; the bytes are
// tile numbers), 32 colours; a pixel value v draws colour v - 112 (the palette's place in BG palette memory, inferred from the values used, 113..138).
// The visible map is the tilemap's top-left 30x20 tiles. A section's box is gRegionMapEntries[section] = { x, y, w, h } (8 bytes each, +4 the name
// pointer), drawn at ((x + 1) * 8, (y + 1) * 8), w * 8 by h * 8 pixels (measured by overlay).
// NOTHING ROM-DERIVED IS WRITTEN HERE: offsets and ids come from story.manifest.json; names, boxes, pixels and wild tables are decoded at run time.
// Pure ES module: no DOM, no clock, no storage.

import { decompressAny, smolTilemapDecode, readPalette, paletteToRGBA } from '../../pokemonarena/js/gfxcodec.js';
import { WORLD_OFFSETS } from '../../pokemonarena/js/world_rom.js';
import { sectionName } from './story.js';
import { nextSeed } from './model.js';

export class WorldError extends Error { constructor(msg, code) { super(msg); this.name = 'WorldError'; this.code = code; } }

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ptrOf = (b, o) => { const p = u32(b, o); return p >= 0x08000000 && p - 0x08000000 < b.length ? p - 0x08000000 : -1; };
export const SCREEN = Object.freeze({ w: 240, h: 160 });
/** The Emerald engine's land-slot odds in percent (pokeemerald ChooseWildMonIndex_Land: 20 20 10 10 10 10 5 5 4 4 1 1). INFERRED from the engine
 *  source, not read from this ROM's code. */
export const LAND_ODDS = Object.freeze([20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1]);
export const WILD_IV = 15;                  // site choice: a wild Pokemon's IVs (all six)

/** The region map picture, 240x160 RGBA, every pixel a ROM colour. */
export function regionPicture(rom, R) {
  const tiles = decompressAny(rom, R.tiles);
  if (!tiles || tiles.data.length < 64 * 64) throw new WorldError('the region map tiles do not decode at ' + R.tiles, 'region');
  const tm = smolTilemapDecode(rom, R.tilemap).entries;
  const bytes = new Uint8Array(tm.buffer, tm.byteOffset, tm.length * 2);
  if (bytes.length < R.mapTiles * 20) throw new WorldError('the region tilemap is too short', 'region');
  const pal = paletteToRGBA(readPalette(rom, R.palette, R.colors));
  const nTiles = tiles.data.length / 64, out = new Uint8Array(SCREEN.w * SCREEN.h * 4);
  for (let py = 0; py < SCREEN.h; py++) for (let px = 0; px < SCREEN.w; px++) {
    const t = bytes[(py >> 3) * R.mapTiles + (px >> 3)];
    if (t >= nTiles) throw new WorldError('the region tilemap names tile ' + t + ' of ' + nTiles, 'region');
    const v = tiles.data[t * 64 + (px & 7) + (py & 7) * 8];
    const k = v - R.palBase, c = (k >= 0 && k < R.colors ? k : 0) * 4, o = (py * SCREEN.w + px) * 4;
    out[o] = pal[c]; out[o + 1] = pal[c + 1]; out[o + 2] = pal[c + 2]; out[o + 3] = 255;
  }
  return { width: SCREEN.w, height: SCREEN.h, rgba: out };
}

/** The ROM's map header offset of map group.num (gMapGroups, as world_rom.js reads it). */
function headerAt(rom, group, num) {
  const arr = ptrOf(rom, WORLD_OFFSETS.mapGroups + 4 * group);
  return arr < 0 ? -1 : ptrOf(rom, arr + 4 * num);
}
/** The ROM's map connections of a map: [{ dir: 1 down | 2 up | 3 left | 4 right | 5 dive | 6 emerge, offset, group, num }]. */
export function connectionsOf(rom, group, num) {
  const h = headerAt(rom, group, num);
  if (h < 0) return [];
  const c = ptrOf(rom, h + 12);
  if (c < 0) return [];
  const n = u32(rom, c) | 0, list = ptrOf(rom, c + 4);
  if (!(n >= 0 && n <= 16) || list < 0) return [];
  const out = [];
  for (let i = 0; i < n; i++) { const o = list + 12 * i; out.push({ dir: rom[o], offset: u32(rom, o + 4) | 0, group: rom[o + 8], num: rom[o + 9] }); }
  return out;
}

/** The ROM's land encounter table (time-of-day block 0) of map group.num, or null. */
export function wildLand(rom, W, group, num) {
  for (let i = 0; i < W.max; i++) {
    const o = W.offset + i * W.stride;
    if (rom[o] === 0xff && rom[o + 1] === 0xff) break;
    if (rom[o] !== group || rom[o + 1] !== num) continue;
    const p = ptrOf(rom, o + 4);
    if (p < 0) return null;
    const mons = ptrOf(rom, p + 4);
    if (mons < 0) return null;
    const slots = [];
    for (let k = 0; k < W.landSlots; k++) { const q = mons + 4 * k; slots.push({ min: rom[q], max: rom[q + 1], species: u16(rom, q + 2) }); }
    return { rate: rom[p], slots };
  }
  return null;
}

/** `count` wild Pokemon from a land table: each a slot by LAND_ODDS, then a level in [min, max]; the GBA's Random() takes the high half of the LCG. */
export function drawWild(table, seed, count) {
  let s = seed >>> 0;
  const foes = [];
  for (let k = 0; k < count; k++) {
    s = nextSeed(s); let r = (s >>> 16) % 100, slot = 0;
    while (slot < LAND_ODDS.length - 1 && r >= LAND_ODDS[slot]) { r -= LAND_ODDS[slot]; slot++; }
    const sl = table.slots[Math.min(slot, table.slots.length - 1)];
    s = nextSeed(s);
    const lo = Math.min(sl.min, sl.max), hi = Math.max(sl.min, sl.max);
    foes.push({ species: sl.species, level: Math.max(1, lo + ((s >>> 16) % (hi - lo + 1))) });
  }
  return { seed: s, foes };
}
/** Site choice: stopping on a route node starts a wild battle with this percent chance (twice the ROM's land encounter rate, at most 100). */
export function encounterChance(rate) { return Math.max(0, Math.min(100, (rate | 0) * 2)); }

export function loadRegion(rom, world, sm, story) {
  const W = sm && sm.world;
  if (!W) throw new WorldError('story manifest: no world section', 'schema');
  const picture = regionPicture(rom, W.regionMap);
  const maps = world.maps();
  const info = (g, n) => { const mi = maps.find((x) => x.group === g && x.num === n); if (!mi) throw new WorldError('no map ' + g + '.' + n, 'no-map'); return mi; };
  const centers = world.centers;
  const isCenter = (g, n) => centers.some((c) => c.group === g && c.num === n);
  const stageIndex = new Map(story.stages.map((s, i) => [s.id, i]));
  const nodes = W.nodes.map((e) => {
    const mi = info(e.maps[0][0], e.maps[0][1]);
    for (const [g, n] of e.maps) info(g, n);
    const section = mi.regionSection, o = W.sections.offset + section * W.sections.stride;
    const x = rom[o], y = rom[o + 1], w = rom[o + 2], h = rom[o + 3];
    if (!(w >= 1 && h >= 1 && (x + 1 + w) * 8 <= SCREEN.w && (y + 1 + h) * 8 <= SCREEN.h)) throw new WorldError('node ' + e.id + ': section ' + section + ' is not on the visible map', 'section');
    const box = { x: (x + 1) * 8, y: (y + 1) * 8, w: w * 8, h: h * 8 };
    const stages = (e.stages || []).map((id) => { if (!stageIndex.has(id)) throw new WorldError('node ' + e.id + ': no story stage ' + id, 'stage'); return stageIndex.get(id); });
    let wild = null;
    if (e.wild) {
      const t = wildLand(rom, W.wild, e.wild[0], e.wild[1]);
      if (!t || !t.slots.length || t.slots.some((s) => !s.species)) throw new WorldError('node ' + e.id + ': no ROM land table for map ' + e.wild.join('.'), 'wild');
      wild = { group: e.wild[0], num: e.wild[1], rate: t.rate, slots: t.slots };
    }
    let center = null;
    if (e.center) {
      for (const [g, n] of e.maps) for (const wp of world.map(g, n).events.warps) if (!center && isCenter(wp.destGroup, wp.destNum)) center = { group: wp.destGroup, num: wp.destNum };
      if (!center) throw new WorldError('node ' + e.id + ': no warp into a ROM Pokemon Center', 'center');
    }
    return { id: e.id, kind: e.kind, need: e.need | 0, maps: e.maps.map((m) => m.slice()), section, box, cx: box.x + box.w / 2, cy: box.y + box.h / 2,
      name: sectionName(rom, sm.sectionNames, section), stages, wild, field: e.field ? { id: 'wild-' + e.id, ...e.field } : null, center };
  });
  // the roads: two nodes are joined when one of A's maps has a ROM connection or a warp into one of B's maps (either way round)
  const owner = new Map();
  nodes.forEach((nd, i) => { for (const [g, n] of nd.maps) owner.set(g + '.' + n, i); });
  const adj = nodes.map(() => new Set());
  nodes.forEach((nd, i) => {
    for (const [g, n] of nd.maps) {
      const dests = [...connectionsOf(rom, g, n).filter((c) => c.dir >= 1 && c.dir <= 4).map((c) => c.group + '.' + c.num), ...world.map(g, n).events.warps.map((wp) => wp.destGroup + '.' + wp.destNum)];
      for (const d of dests) { const j = owner.get(d); if (j !== undefined && j !== i) { adj[i].add(j); adj[j].add(i); } }
    }
  });
  const start = nodes.findIndex((n) => n.id === W.start);
  if (start < 0) throw new WorldError('no start node ' + W.start, 'start');
  return { picture, nodes, adj: adj.map((s) => [...s].sort((a, b) => a - b)), start };
}

export const isOpen = (node, cleared) => cleared >= node.need;
/** The shortest road from a to b through open nodes (breadth-first, lower index first): [a, ..., b], or [] if b cannot be reached. */
export function pathBetween(region, a, b, cleared) {
  if (a === b) return [a];
  const prev = new Array(region.nodes.length).fill(-1), seen = new Set([a]), q = [a];
  while (q.length) {
    const x = q.shift();
    for (const y of region.adj[x]) {
      if (seen.has(y) || !isOpen(region.nodes[y], cleared)) continue;
      seen.add(y); prev[y] = x; q.push(y);
      if (y === b) { const p = [b]; let k = b; while (prev[k] !== -1) { k = prev[k]; p.unshift(k); } return p; }
    }
  }
  return [];
}
/** The open node a cursor moves to from `from` for a direction: among the open nodes that lie that way, the nearest (distance along + twice the
 *  distance across), ties to the lower index; `from` itself when there is none. */
export function nodeToward(region, from, dir, cleared) {
  const D = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
  if (!D) return from;
  const a = region.nodes[from];
  let best = from, bestScore = Infinity;
  region.nodes.forEach((n, i) => {
    if (i === from || !isOpen(n, cleared)) return;
    const dx = n.cx - a.cx, dy = n.cy - a.cy, along = dx * D[0] + dy * D[1], across = Math.abs(dx * D[1] - dy * D[0]);
    if (along <= 0 || across > along * 2) return;
    const score = along + 2 * across;
    if (score < bestScore) { bestScore = score; best = i; }
  });
  return best;
}
export function nodeOfStage(region, stageIdx) { const i = region.nodes.findIndex((n) => n.stages.includes(stageIdx)); return i < 0 ? region.start : i; }
/** The story stage waiting at node i (the next one the run has not cleared), or -1. */
export function pendingAt(region, i, cleared) { return region.nodes[i].stages.includes(cleared) ? cleared : -1; }
