// pokemonTactics/js/world.js -- THE WORLD OUTSIDE THE BATTLES, READ FROM THE ROM: the region map picture (the game's own fly / town map), its nodes
// (the ROM's map sections: towns, routes, Sprout Tower), the roads between them (the ROM's map connections and warps), and each route's wild table.
//
//   const region = loadRegion(rom, world, storyManifest, story);     // (zones) the region of story.region; a zone with world.picture.kind 'stitched'
//                                                                    //   (Kanto) draws its picture from its ROM overworld maps (stitchedPicture)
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
// A zone on the second ROM (region.rom 'uv', FireRed's layouts) has its own region map: world.regionMap.codec 'frlg' (world_frlg.js frlgRegionPicture:
// LZ77 4bpp tiles + an LZ77 text tilemap + the palette the map code loads), its nodes' boxes from FireRed's section grid (world.sections.grid,
// frlgSectionBoxes), its roads from the zone world's own map connections (world.connections), its wild tables at FireRed's 20-byte stride.
// NOTHING ROM-DERIVED IS WRITTEN HERE: offsets and ids come from story.manifest.json; names, boxes, pixels and wild tables are decoded at run time.
// Pure ES module: no DOM, no clock, no storage.

import { decompressAny, smolTilemapDecode, readPalette, paletteToRGBA } from '../../pokemonarena/js/gfxcodec.js';
import { WORLD_OFFSETS } from '../../pokemonarena/js/world_rom.js';
import { sectionName, regionManifest } from './story.js';
import { nextSeed } from './model.js';
import { frlgRegionPicture, frlgSectionBoxes } from './world_frlg.js';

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

/* ---- A REGION WITH NO REGION-MAP GRAPHIC (Kanto: the ROM holds one region map set, Johto's; every Kanto section box is 0,0,1,1). SITE CHOICE (RULES.md
 * "Zones"): its world picture is the ROM's own overworld maps (picture.maps), each drawn by world_rom.js renderMap, placed by the ROM's map connections
 * (dir 1 down / 2 up / 3 left / 4 right + offset, from picture.root), shrunk to fit 240x160 (each picture pixel the mean colour of the map pixels under
 * it; where no map lies, black). A node's box is its first picture map's rectangle; a node with no map on the picture (a forest, a cave) sits at the
 * mean place of the picture maps' warps into its maps (or into a map, a gate, that warps into them), an 8x8 box. */
const stitchMemo = new WeakMap();
export const STITCH_TOP = 22;               // site choice: the stitched maps sit below the world map's header window (y 6..20), so no node hides under it
export function stitchedPicture(rom, world, P) {
  const key = JSON.stringify(P);
  let per = stitchMemo.get(rom); if (!per) { per = new Map(); stitchMemo.set(rom, per); }
  if (per.has(key)) return per.get(key);
  if (!P || !Array.isArray(P.root) || !Array.isArray(P.maps) || !P.maps.length) throw new WorldError('stitched picture: root and maps expected', 'picture');
  const want = new Set(P.maps.map(([g, n]) => g + '.' + n)), dims = new Map(), pos = new Map();
  const dim = (k) => { if (!dims.has(k)) { const [g, n] = k.split('.').map(Number); const m = world.map(g, n); dims.set(k, [m.width, m.height]); } return dims.get(k); };
  const rootK = P.root[0] + '.' + P.root[1];
  if (!want.has(rootK)) throw new WorldError('stitched picture: the root is not one of its maps', 'picture');
  pos.set(rootK, { x: 0, y: 0 });
  const q = [rootK];
  while (q.length) {
    const k = q.shift(), p = pos.get(k), [w, h] = dim(k), [g, n] = k.split('.').map(Number);
    for (const c of connectionsOf(rom, g, n)) {
      const ck = c.group + '.' + c.num;
      if (c.dir < 1 || c.dir > 4 || !want.has(ck) || pos.has(ck)) continue;
      const [cw, ch] = dim(ck);
      pos.set(ck, c.dir === 1 ? { x: p.x + c.offset, y: p.y + h } : c.dir === 2 ? { x: p.x + c.offset, y: p.y - ch } : c.dir === 3 ? { x: p.x - cw, y: p.y + c.offset } : { x: p.x + w, y: p.y + c.offset });
      q.push(ck);
    }
  }
  for (const k of want) if (!pos.has(k)) throw new WorldError('stitched picture: map ' + k + ' is not joined to the root by the ROM connections', 'picture');
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [k, p] of pos) { const [w, h] = dim(k); x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + w); y1 = Math.max(y1, p.y + h); }
  const top = STITCH_TOP, s = Math.min(SCREEN.w / (x1 - x0), (SCREEN.h - top) / (y1 - y0));          // picture pixels per map cell
  const ox = Math.floor((SCREEN.w - (x1 - x0) * s) / 2), oy = top + Math.floor((SCREEN.h - top - (y1 - y0) * s) / 2);
  const n = SCREEN.w * SCREEN.h, sum = new Float64Array(n * 3), cnt = new Uint32Array(n);
  const rects = new Map();
  for (const [k, p] of pos) {
    const [g, nm] = k.split('.').map(Number), m = world.map(g, nm), r = world.renderMap(m), W = r.width, H = r.height;
    const bx = (p.x - x0) * 16, by = (p.y - y0) * 16;
    for (let py = 0; py < H; py++) {
      const Y = oy + Math.floor(((by + py) * s) / 16);
      if (Y < 0 || Y >= SCREEN.h) continue;
      for (let px = 0; px < W; px++) {
        const X = ox + Math.floor(((bx + px) * s) / 16);
        if (X < 0 || X >= SCREEN.w) continue;
        const si = (py * W + px) * 4, src = r.over[si + 3] ? r.over : r.under, o = Y * SCREEN.w + X;
        sum[o * 3] += src[si]; sum[o * 3 + 1] += src[si + 1]; sum[o * 3 + 2] += src[si + 2]; cnt[o]++;
      }
    }
    const rx = ox + Math.floor((p.x - x0) * s), ry = oy + Math.floor((p.y - y0) * s);      // the pixels the map's cells fall in (as drawn above)
    const rx2 = ox + Math.floor((p.x - x0 + m.width) * s), ry2 = oy + Math.floor((p.y - y0 + m.height) * s);
    rects.set(k, { x: rx, y: ry, w: Math.max(1, rx2 - rx), h: Math.max(1, ry2 - ry), cell: s, mx: p.x - x0, my: p.y - y0 });
  }
  const rgba = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const c = cnt[i];
    if (c) { rgba[i * 4] = Math.round(sum[i * 3] / c); rgba[i * 4 + 1] = Math.round(sum[i * 3 + 1] / c); rgba[i * 4 + 2] = Math.round(sum[i * 3 + 2] / c); }
    rgba[i * 4 + 3] = 255;
  }
  const out = { picture: { width: SCREEN.w, height: SCREEN.h, rgba }, rects, scale: s, origin: { x: ox, y: oy } };
  per.set(key, out);
  return out;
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

export function loadRegion(rom, world, sm0, story) {
  const sm = sm0 && sm0.schema === 2 ? regionManifest(sm0, (story && story.region) || 'johto') : sm0;
  const W = sm && sm.world;
  if (!W) throw new WorldError('story manifest: no world section', 'schema');
  const stitched = W.picture && W.picture.kind === 'stitched' ? stitchedPicture(rom, world, W.picture) : null;
  if (!stitched && !W.regionMap) throw new WorldError('story manifest: the world has no picture', 'picture');
  const frlg = !stitched && W.regionMap.codec === 'frlg';
  const picture = stitched ? stitched.picture : frlg ? frlgRegionPicture(rom, W.regionMap) : regionPicture(rom, W.regionMap);
  const frBoxes = frlg ? frlgSectionBoxes(rom, W.sections) : null;
  const connections = world.connections ? (g, n) => world.connections(g, n) : (g, n) => connectionsOf(rom, g, n);
  /** (stitched) a node's box: its first picture map's rectangle, else an 8x8 box at the mean place of the warps into its maps (see stitchedPicture) */
  const stitchedBox = (e) => {
    for (const [g, n] of e.maps) { const r = stitched.rects.get(g + '.' + n); if (r) return { x: r.x, y: r.y, w: r.w, h: r.h }; }
    const mine = new Set(e.maps.map(([g, n]) => g + '.' + n)), into = new Set(mine);
    for (const mi of maps) {
      if (mine.has(mi.group + '.' + mi.num)) continue;
      let m; try { m = world.map(mi.group, mi.num); } catch (_e) { continue; }
      if (m.events.warps.some((wp) => mine.has(wp.destGroup + '.' + wp.destNum)) && m.width * m.height <= 400) into.add(mi.group + '.' + mi.num);    // a gate (a small map) into it
    }
    const pts = [];
    for (const [k, r] of stitched.rects) {
      const [g, n] = k.split('.').map(Number);
      for (const wp of world.map(g, n).events.warps) if (into.has(wp.destGroup + '.' + wp.destNum)) pts.push([r.x + (wp.x + 0.5) * r.cell, r.y + (wp.y + 0.5) * r.cell]);
    }
    if (!pts.length) throw new WorldError('node ' + e.id + ': no map on the picture and no warp into it from one', 'section');
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    return { x: Math.round(cx - 4), y: Math.round(cy - 4), w: 8, h: 8, pin: true };
  };
  const maps = world.maps();
  const info = (g, n) => { const mi = maps.find((x) => x.group === g && x.num === n); if (!mi) throw new WorldError('no map ' + g + '.' + n, 'no-map'); return mi; };
  const centers = world.centers;
  const isCenter = (g, n) => centers.some((c) => c.group === g && c.num === n);
  const stageIndex = new Map(story.stages.map((s, i) => [s.id, i]));
  const nodes = W.nodes.map((e) => {
    const mi = info(e.maps[0][0], e.maps[0][1]);
    for (const [g, n] of e.maps) info(g, n);
    const section = mi.regionSection;
    let box;
    let pin = false;
    if (stitched) { box = stitchedBox(e); pin = !!box.pin; delete box.pin; }
    else if (frlg) {
      // SITE CHOICE (RULES.md "Zones"): a node may name its box in section-grid cells, `gridBox: [x, y, w, h]`, where the ROM's section box would
      // share its centre with another node's (Route 2's three cells around the Viridian Forest cell: the forest is drawn over its middle one)
      const S = W.sections, b = Array.isArray(e.gridBox) ? { x: (e.gridBox[0] + S.ox) * 8, y: (e.gridBox[1] + S.oy) * 8, w: e.gridBox[2] * 8, h: e.gridBox[3] * 8 } : frBoxes.get(section);
      if (!b || !(b.w >= 8 && b.h >= 8 && b.x >= 0 && b.y >= 0 && b.x + b.w <= SCREEN.w && b.y + b.h <= SCREEN.h)) throw new WorldError('node ' + e.id + ': section ' + section + ' is not on the visible map', 'section');
      box = { x: b.x, y: b.y, w: b.w, h: b.h };
    } else {
      const o = W.sections.offset + section * W.sections.stride;
      const x = rom[o], y = rom[o + 1], w = rom[o + 2], h = rom[o + 3];
      if (!(w >= 1 && h >= 1 && (x + 1 + w) * 8 <= SCREEN.w && (y + 1 + h) * 8 <= SCREEN.h)) throw new WorldError('node ' + e.id + ': section ' + section + ' is not on the visible map', 'section');
      box = { x: (x + 1) * 8, y: (y + 1) * 8, w: w * 8, h: h * 8 };
    }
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
      name: sectionName(rom, sm.sectionNames, section), stages, wild, field: e.field ? { id: 'wild-' + e.id, ...e.field } : null, center, ...(pin ? { pin: true } : {}) };
  });
  // the roads: two nodes are joined when one of A's maps has a ROM connection or a warp into one of B's maps (either way round)
  const owner = new Map();
  nodes.forEach((nd, i) => { for (const [g, n] of nd.maps) owner.set(g + '.' + n, i); });
  const adj = nodes.map(() => new Set());
  nodes.forEach((nd, i) => {
    for (const [g, n] of nd.maps) {
      const dests = [...connections(g, n).filter((c) => c.dir >= 1 && c.dir <= 4).map((c) => c.group + '.' + c.num), ...world.map(g, n).events.warps.map((wp) => wp.destGroup + '.' + wp.destNum)];
      for (const d of dests) { const j = owner.get(d); if (j !== undefined && j !== i) { adj[i].add(j); adj[j].add(i); } }
    }
  });
  const start = nodes.findIndex((n) => n.id === W.start);
  if (start < 0) throw new WorldError('no start node ' + W.start, 'start');
  // (gear) the Pokégear map's places: every ROM map section of the region with a box on the visible map and a name (the Emerald engine's picture; one per box),
  // else the nodes
  let places = nodes.map((n) => ({ section: n.section, box: n.box, cx: n.cx, cy: n.cy, name: n.name }));
  if (!stitched && !frlg && W.sections) {
    const seen = new Set(), out = [];
    for (let sec = Math.max(0, (sm.sectionNames && sm.sectionNames.first) | 0); sec < 256; sec++) {   // the region's own sections (the table's names start there)
      const o = W.sections.offset + sec * W.sections.stride; if (o + 4 > rom.length) break;
      const x = rom[o], y = rom[o + 1], w = rom[o + 2], h = rom[o + 3], name = sectionName(rom, sm.sectionNames, sec), k = x + ',' + y + ',' + w + ',' + h;
      if (!(w >= 1 && h >= 1 && (x + 1 + w) * 8 <= SCREEN.w && (y + 1 + h) * 8 <= SCREEN.h) || !name || seen.has(k)) continue;
      seen.add(k); const box = { x: (x + 1) * 8, y: (y + 1) * 8, w: w * 8, h: h * 8 };
      out.push({ section: sec, box, cx: box.x + box.w / 2, cy: box.y + box.h / 2, name });
    }
    if (out.length) places = out;
  }
  return { picture, nodes, places, adj: adj.map((s) => [...s].sort((a, b) => a - b)), start, ...(stitched ? { stitched: { rects: stitched.rects, scale: stitched.scale } } : {}) };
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
