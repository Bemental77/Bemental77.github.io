// pokemonTactics/js/world_frlg.js -- THE OVERWORLD OF THE SECOND ROM (Pokemon Ultra Violet, a FireRed US 1.0 hack), decoded at run time through
// FireRed's own layouts and handed out in the SAME shape world_rom.js gives for SoulGold (field.js, screen.js, world.js and campaign_screen.js read
// it unchanged): maps(), map(g, n), renderMap / renderView / renderBorder, mapSprites, ow.walker, emotes, centers, connections, region picture.
//
//   const W = loadFrlgWorld(uv, sgWorld);       // sgWorld: SoulGold's world_rom.js world (the "!" emote and the player's look are the site's chrome)
//   W.map(3, 19)                                // Route 1: { width, height, blocks, metatiles, collision, elevation, behavior, attributes, events, ... }
//   W.ow.walker(GFX.MON | species, dir, step)   // a unit on a stage: this ROM has no follower Pokemon, so a unit is its ROM PARTY ICON (32x32, its
//                                               // two frames as the walk; 'right' is the left picture mirrored). A site choice (RULES.md "Zones").
//   frlgRegionPicture(uv, R) / frlgSectionBoxes(uv, S) / frlgConnections(uv, groups, group, num)   (the region map and the roads; the wild tables
//                                               are world.js wildLand with FireRed's 20-byte header stride)
//
// FireRed's layouts, each MEASURED on this ROM (tools/pokemonTactics_uv_test.mjs checks them):
//   gMapGroups   0x72af04 (the hack moved it; FireRed's code slot 0x5524c points there), 45 groups. A group's map count: its pointers up to the
//                next group's array (or the first pointer that does not lead to a MapHeader whose layout is a plausible map).
//   MapHeader (28 B)  +0 layout* +4 events* +8 scripts* +12 connections* +16 u16 music +18 u16 layoutId +20 u8 regionMapSectionId +21 u8 cave
//                +22 u8 weather +23 u8 mapType +25 u8 flags +27 u8 battleType          (SoulGold's section is a u16 at +20: this is the difference)
//   MapLayout (28 B)  +0 s32 width +4 s32 height +8 border* +12 map* +16 primary* +20 secondary* +24 u8 borderWidth +25 u8 borderHeight
//   Tileset (24 B)    +0 isCompressed +1 isSecondary +4 tiles* +8 palettes* +12 metatiles* +16 callback +20 attributes*    (callback / attributes
//                swapped against SoulGold's). 640 primary metatiles, 640 primary tiles, palettes 0-6 primary and 7-12 secondary.
//   METATILE     two layers of four tile entries (16 bytes); the attribute is a u32: bits 0-8 the behaviour, bits 29-30 the layer type
//                (pokefirered METATILE_ATTRIBUTE_LAYER_TYPE): 0 NORMAL (the top layer is drawn over the sprites), 1 COVERED (both layers under them),
//                2 SPLIT (the top layer over them).
//   MAP BLOCK    bits 0-9 metatile, 10-11 collision, 12-15 elevation.
//   ObjectEventTemplate (24 B)  +0 localId +1 u8 graphicsId +2 u8 kind +4 s16 x +6 s16 y +8 elevation +9 movementType +10 range +12 trainerType
//                +14 trainerRange +16 script* +20 flag            (SoulGold: graphicsId u16 at +1, kind at +3)
//   Warps, coord and bg events: the same as SoulGold's.
//   Overworld graphics: the hack's table 0x741100 (158 infos, code ref 0x5f2f4) and palettes 0x7457e0 (code ref 0x5f4d8); a graphics info is
//                FireRed's 36 bytes (width +8, height +10, anims +24, images +28), as SoulGold's.
//   Behaviours keep Emerald's numbers for every class terrain.js reads (tall grass 0x02, water 0x10-0x17, sand 0x21, the four ledges 0x38-0x3b):
//                FireRed and Emerald share that part of the list (pokefirered / pokeemerald metatile_behaviors.h; checked on this ROM's Route 1 and 22
//                ledges and grass by the uv test).
//
// NOTHING ROM-DERIVED IS WRITTEN HERE: offsets, strides, field positions and rules only. Pure ES module: no DOM, no clock, no storage.

import { decompressAny, readPalette, paletteToRGBA } from '../../pokemonarena/js/gfxcodec.js';
import { GFX } from '../../pokemonarena/js/world_rom.js';
import { frlgIcon } from './rom_frlg.js';

export const FW = Object.freeze({
  mapGroups: 0x72af04, groupCount: 45, headerSize: 28,
  owInfoPointers: 0x741100, owInfoCount: 158, owPalettes: 0x7457e0, owPaletteMax: 40,
  nurseGfx: 64,
  metatilesPrimary: 640, tilesPrimary: 640, palsPrimary: 7, palsTotal: 13,
  blockMask: 0x3ff, collisionMask: 0xc00, collisionShift: 10, elevationShift: 12,
});
const CELL = 16;
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const s16 = (b, o) => (u16(b, o) << 16) >> 16;
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ptrOf = (b, o) => { const p = u32(b, o); return p >= 0x08000000 && p - 0x08000000 < b.length ? p - 0x08000000 : -1; };
const s32 = (b, o) => u32(b, o) | 0;
function mirrorRGBA(src, w, h) {
  const o = new Uint8Array(src.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = (y * w + x) * 4, b = (y * w + w - 1 - x) * 4; o[b] = src[a]; o[b + 1] = src[a + 1]; o[b + 2] = src[a + 2]; o[b + 3] = src[a + 3]; }
  return o;
}
function putColour(out, o, c) { const r = c & 31, g = (c >> 5) & 31, b = (c >> 10) & 31; out[o] = (r << 3) | (r >> 2); out[o + 1] = (g << 3) | (g >> 2); out[o + 2] = (b << 3) | (b >> 2); out[o + 3] = 255; }
export class FrlgWorldError extends Error { constructor(msg) { super(msg); this.name = 'FrlgWorldError'; } }
/** FireRed movement types -> the first facing (pokefirered gInitialMovementTypeFacingDirections, the first 11: none, look around, wander x3, wander
 *  left-right x2, face up / down / left / right); any other type faces down. A rule from the decomp, not read from this ROM. */
const FACING_BY_TYPE = ['down', 'down', 'down', 'up', 'down', 'left', 'right', 'up', 'down', 'left', 'right'];

/* ---- the map tables ---- */
export function frlgGroups(uv) {
  const arrays = [];
  for (let g = 0; g < FW.groupCount; g++) { const a = ptrOf(uv, FW.mapGroups + 4 * g); if (a < 0) throw new FrlgWorldError('map group ' + g + ' has no array'); arrays.push(a); }
  const starts = new Set(arrays);
  const plausible = (h) => { if (h < 0) return false; const L = ptrOf(uv, h); if (L < 0) return false; const w = s32(uv, L), hh = s32(uv, L + 4); return w > 0 && w < 512 && hh > 0 && hh < 512 && ptrOf(uv, L + 12) >= 0 && ptrOf(uv, L + 16) >= 0; };
  return arrays.map((a) => { let n = 0; while (n < 256 && !(n > 0 && starts.has(a + 4 * n)) && a + 4 * n !== FW.mapGroups && plausible(ptrOf(uv, a + 4 * n))) n++; return { array: a, size: n }; });
}
export function frlgHeaderAt(uv, groups, group, num) {
  const G = groups[group];
  if (!G || !(num >= 0 && num < G.size)) return -1;
  return ptrOf(uv, G.array + 4 * num);
}
/** The ROM's map connections of a map: [{ dir: 1 down | 2 up | 3 left | 4 right | 5 dive | 6 emerge, offset, group, num }] (FireRed's 12-byte entries). */
export function frlgConnections(uv, groups, group, num) {
  const h = frlgHeaderAt(uv, groups, group, num);
  if (h < 0) return [];
  const c = ptrOf(uv, h + 12);
  if (c < 0) return [];
  const n = s32(uv, c), list = ptrOf(uv, c + 4);
  if (!(n >= 0 && n <= 16) || list < 0) return [];
  const out = [];
  for (let i = 0; i < n; i++) { const o = list + 12 * i; out.push({ dir: uv[o], offset: s32(uv, o + 4), group: uv[o + 8], num: uv[o + 9] }); }
  return out;
}

export function loadFrlgWorld(uv, sgWorld = null) {
  const groups = frlgGroups(uv);
  const header = (group, num) => {
    const h = frlgHeaderAt(uv, groups, group, num);
    if (h < 0) throw new FrlgWorldError('no map ' + group + '.' + num);
    const layout = ptrOf(uv, h);
    if (layout < 0) throw new FrlgWorldError('map ' + group + '.' + num + ' has no layout');
    return { offset: h, layout, events: ptrOf(uv, h + 4), connections: ptrOf(uv, h + 12), music: u16(uv, h + 16), layoutId: u16(uv, h + 18),
      regionSection: uv[h + 20], cave: uv[h + 21], weather: uv[h + 22], mapType: uv[h + 23], flags: uv[h + 25], battleType: uv[h + 27] };
  };
  const layoutOf = (L) => {
    const width = s32(uv, L), height = s32(uv, L + 4);
    if (!(width >= 1 && width <= 512 && height >= 1 && height <= 512)) throw new FrlgWorldError('layout at 0x' + L.toString(16) + ' has size ' + width + 'x' + height);
    return { width, height, border: ptrOf(uv, L + 8), map: ptrOf(uv, L + 12), primary: ptrOf(uv, L + 16), secondary: ptrOf(uv, L + 20), borderW: uv[L + 24] || 2, borderH: uv[L + 25] || 2 };
  };
  const tsCache = new Map();
  function tileset(off) {
    if (off < 0) return null;
    let t = tsCache.get(off);
    if (t) return t;
    const tilesOff = ptrOf(uv, off + 4);
    let tiles;
    if (uv[off]) { const r = decompressAny(uv, tilesOff); if (!r) throw new FrlgWorldError('tileset 0x' + off.toString(16) + ': tiles do not decode'); tiles = r.data; }
    else tiles = uv.subarray(tilesOff, Math.min(uv.length, tilesOff + 1024 * 32));
    t = { offset: off, tiles, palettes: ptrOf(uv, off + 8), metatiles: ptrOf(uv, off + 12), callback: u32(uv, off + 16), attributes: ptrOf(uv, off + 20) };
    tsCache.set(off, t);
    return t;
  }
  const metaRef = (p, s, id) => (id < FW.metatilesPrimary ? { set: p, index: id } : s ? { set: s, index: id - FW.metatilesPrimary } : null);
  const attrOf = (p, s, id) => { const r = metaRef(p, s, id); return r && r.set.attributes >= 0 ? u32(uv, r.set.attributes + 4 * r.index) : 0; };
  function eventsOf(off) {
    const out = { objects: [], warps: [], coords: [], bgs: [] };
    if (off < 0) return out;
    const nO = uv[off], nW = uv[off + 1], nC = uv[off + 2], nB = uv[off + 3];
    const pO = ptrOf(uv, off + 4), pW = ptrOf(uv, off + 8), pC = ptrOf(uv, off + 12), pB = ptrOf(uv, off + 16);
    for (let i = 0; i < nO && pO >= 0; i++) {
      const o = pO + 24 * i, mt = uv[o + 9];
      out.objects.push({ localId: uv[o], gfx: uv[o + 1], kind: uv[o + 2], x: s16(uv, o + 4), y: s16(uv, o + 6), elevation: uv[o + 8], movementType: mt, facing: FACING_BY_TYPE[mt] || 'down',
        rangeX: uv[o + 10] & 15, rangeY: uv[o + 10] >> 4, trainerType: u16(uv, o + 12), trainerRange: u16(uv, o + 14), script: u32(uv, o + 16), flag: u16(uv, o + 20) });
    }
    for (let i = 0; i < nW && pW >= 0; i++) { const o = pW + 8 * i; out.warps.push({ x: s16(uv, o), y: s16(uv, o + 2), elevation: uv[o + 4], warpId: uv[o + 5], destNum: uv[o + 6], destGroup: uv[o + 7] }); }
    for (let i = 0; i < nC && pC >= 0; i++) { const o = pC + 16 * i; out.coords.push({ x: u16(uv, o), y: u16(uv, o + 2), elevation: uv[o + 4], trigger: u16(uv, o + 6), index: u16(uv, o + 8), script: u32(uv, o + 12) }); }
    for (let i = 0; i < nB && pB >= 0; i++) { const o = pB + 12 * i; out.bgs.push({ x: u16(uv, o), y: u16(uv, o + 2), elevation: uv[o + 4], kind: uv[o + 5], data: u32(uv, o + 8) }); }
    return out;
  }
  let list = null;
  function maps() {
    if (list) return list;
    list = [];
    groups.forEach((G, g) => { for (let n = 0; n < G.size; n++) { const h = header(g, n), L = layoutOf(h.layout); list.push({ group: g, num: n, layoutId: h.layoutId, width: L.width, height: L.height, music: h.music, objectCount: h.events >= 0 ? uv[h.events] : 0, warpCount: h.events >= 0 ? uv[h.events + 1] : 0, mapType: h.mapType, regionSection: h.regionSection }); } });
    return list;
  }
  const mapCache = new Map();
  function map(group, num) {
    const key = group + '.' + num;
    if (mapCache.has(key)) return mapCache.get(key);
    const h = header(group, num), L = layoutOf(h.layout), P = tileset(L.primary), S = tileset(L.secondary), n = L.width * L.height;
    const blocks = new Uint16Array(n), metatiles = new Uint16Array(n), attributes = new Uint32Array(n), collision = new Uint8Array(n), elevation = new Uint8Array(n), behavior = new Uint16Array(n);
    for (let i = 0; i < n; i++) {
      const b = u16(uv, L.map + 2 * i);
      blocks[i] = b; metatiles[i] = b & FW.blockMask; collision[i] = (b & FW.collisionMask) ? 1 : 0; elevation[i] = b >> FW.elevationShift;
      attributes[i] = attrOf(P, S, metatiles[i]); behavior[i] = attributes[i] & 0x1ff;
    }
    const border = []; for (let i = 0; i < L.borderW * L.borderH; i++) border.push(u16(uv, L.border + 2 * i));
    const inside = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < L.width && y < L.height;
    const m = { group, num, layoutId: h.layoutId, width: L.width, height: L.height, music: h.music, regionSection: h.regionSection, mapType: h.mapType, weather: h.weather, cave: h.cave,
      blocks, metatiles, collision, elevation, behavior, attributes, border, borderW: L.borderW, borderH: L.borderH,
      tilesets: { primary: L.primary, secondary: L.secondary, animated: !!((P && P.callback) || (S && S.callback)) }, events: eventsOf(h.events), inside,
      walkable(x, y) { return inside(x, y) && collision[y * L.width + x] === 0; },
      behaviorAt(x, y) { return inside(x, y) ? behavior[y * L.width + x] : 0; } };
    mapCache.set(key, m);
    return m;
  }

  /* ---- pictures ---- */
  const palCache = new Map();
  function mapPalette(m) {
    const key = m.tilesets.primary + ':' + m.tilesets.secondary;
    if (palCache.has(key)) return palCache.get(key);
    const P = tileset(m.tilesets.primary), S = tileset(m.tilesets.secondary), p = new Uint16Array(256);
    for (let slot = 0; slot < FW.palsTotal; slot++) { const src = slot < FW.palsPrimary ? P : S; if (!src || src.palettes < 0) continue; for (let i = 0; i < 16; i++) p[slot * 16 + i] = u16(uv, src.palettes + slot * 32 + 2 * i); }
    palCache.set(key, p);
    return p;
  }
  function drawMetatile(P, S, pal, id, under, over, stride, px, py) {
    const ref = metaRef(P, S, id);
    if (!ref || ref.set.metatiles < 0) return;
    const mo = ref.set.metatiles + ref.index * 16, layerType = (attrOf(P, S, id) >>> 29) & 3;
    for (let layer = 0; layer < 2; layer++) {
      const dst = layer === 1 && layerType !== 1 ? over : under;
      for (let k = 0; k < 4; k++) {
        const e = u16(uv, mo + (layer * 4 + k) * 2), tile = e & 0x3ff, hf = e & 0x400, vf = e & 0x800, bank = e >> 12;
        let data, t;
        if (tile < FW.tilesPrimary) { data = P.tiles; t = tile; } else { if (!S) continue; data = S.tiles; t = tile - FW.tilesPrimary; }
        const base = t * 32;
        if (base + 32 > data.length) continue;
        const ox = px + (k & 1) * 8, oy = py + (k >> 1) * 8;
        for (let y = 0; y < 8; y++) { const sy = vf ? 7 - y : y; for (let x = 0; x < 8; x++) { const sx = hf ? 7 - x : x, b = data[base + sy * 4 + (sx >> 1)], idx = (sx & 1) ? b >> 4 : b & 15; if (idx) putColour(dst, ((oy + y) * stride + ox + x) * 4, pal[bank * 16 + idx]); } }
      }
    }
  }
  const black = (n) => { const a = new Uint8Array(n * 4); for (let i = 0; i < n; i++) a[4 * i + 3] = 255; return a; };
  const renderCache = new Map();
  function renderMap(m) {
    const key = m.group + '.' + m.num;
    if (renderCache.has(key)) return renderCache.get(key);
    const P = tileset(m.tilesets.primary), S = tileset(m.tilesets.secondary), pal = mapPalette(m), W = m.width * CELL, H = m.height * CELL;
    const under = black(W * H), over = new Uint8Array(W * H * 4);
    for (let cy = 0; cy < m.height; cy++) for (let cx = 0; cx < m.width; cx++) drawMetatile(P, S, pal, m.metatiles[cy * m.width + cx], under, over, W, cx * CELL, cy * CELL);
    const r = { width: W, height: H, under, over };
    if (renderCache.size > 24) renderCache.delete(renderCache.keys().next().value);
    renderCache.set(key, r);
    return r;
  }
  const borderCache = new Map();
  function renderBorder(m) {
    const key = m.group + '.' + m.num;
    if (borderCache.has(key)) return borderCache.get(key);
    const P = tileset(m.tilesets.primary), S = tileset(m.tilesets.secondary), pal = mapPalette(m), W = m.borderW * CELL, H = m.borderH * CELL;
    const under = black(W * H), over = new Uint8Array(W * H * 4);
    for (let i = 0; i < m.border.length; i++) drawMetatile(P, S, pal, m.border[i] & FW.blockMask, under, over, W, (i % m.borderW) * CELL, Math.floor(i / m.borderW) * CELL);
    const r = { width: W, height: H, under, over };
    borderCache.set(key, r);
    return r;
  }
  /** world_rom.js renderView: any pixel rectangle of the map's plane, the border block wherever the map is not; `into` is filled in place. */
  function renderView(m, x0, y0, width, height, into) {
    const n = width * height * 4, full = renderMap(m), bord = renderBorder(m);
    const under = into ? into.under : new Uint8Array(n), over = into ? into.over : new Uint8Array(n);
    const BW = bord.width, BH = bord.height;
    for (let y = 0; y < height; y++) {
      const my = y0 + y, row = y * width * 4;
      for (let x = 0; x < width; x++) {
        const mx = x0 + x, d = row + x * 4;
        let src, s;
        if (my >= 0 && my < full.height && mx >= 0 && mx < full.width) { src = full; s = (my * full.width + mx) * 4; }
        else { src = bord; s = ((((my % BH) + BH) % BH) * BW + (((mx % BW) + BW) % BW)) * 4; }
        under[d] = src.under[s]; under[d + 1] = src.under[s + 1]; under[d + 2] = src.under[s + 2]; under[d + 3] = src.under[s + 3];
        over[d] = src.over[s]; over[d + 1] = src.over[s + 1]; over[d + 2] = src.over[s + 2]; over[d + 3] = src.over[s + 3];
      }
    }
    return { width, height, under, over };
  }

  /* ---- overworld sprites: the people on a map (the Center's nurse), and the units (party icons) ---- */
  const palByTag = new Map();
  for (let i = 0; i < FW.owPaletteMax; i++) { const o = FW.owPalettes + 8 * i, p = ptrOf(uv, o); if (p < 0) break; const tag = u16(uv, o + 4); if (!palByTag.has(tag)) palByTag.set(tag, p); }
  function info(id) {
    if (!(id >= 0 && id < FW.owInfoCount)) return null;
    const o = ptrOf(uv, FW.owInfoPointers + 4 * id);
    if (o < 0) return null;
    const width = s16(uv, o + 8), height = s16(uv, o + 10);
    if (!(width >= 8 && width <= 128 && height >= 8 && height <= 128)) return null;
    return { id, width, height, paletteTag: u16(uv, o + 2), anims: ptrOf(uv, o + 24), images: ptrOf(uv, o + 28) };
  }
  const DIR_ANIM = { down: 0, up: 1, left: 2, right: 3 };
  const spCache = new Map();
  /** A person's standing picture facing `dir` (its ROM face animation's first frame; east = the frame as the anim flips it). */
  function personFrame(id, dir) {
    const key = id + ':' + dir;
    if (spCache.has(key)) return spCache.get(key);
    const inf = info(id), pal = inf && palByTag.has(inf.paletteTag) ? readPalette(uv, palByTag.get(inf.paletteTag), 16) : null;
    let out = null;
    if (inf && pal && inf.images >= 0) {
      let frame = 0, flipX = false;
      if (inf.anims >= 0) { const a = ptrOf(uv, inf.anims + 4 * (DIR_ANIM[dir] || 0)); if (a >= 0) { const c = u32(uv, a); frame = (c << 16) >> 16; flipX = !!(c & 0x400000); if (frame < 0) frame = 0; } }
      const data = ptrOf(uv, inf.images + 8 * frame);
      if (data >= 0) {
        const W = inf.width, H = inf.height, tw = W >> 3, rgba = new Uint8Array(W * H * 4);
        for (let t = 0; t < tw * (H >> 3); t++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
          const b = uv[data + t * 32 + y * 4 + (x >> 1)], idx = (x & 1) ? b >> 4 : b & 15;
          if (!idx) continue;
          const px = (t % tw) * 8 + x, py = Math.floor(t / tw) * 8 + y;
          putColour(rgba, (py * W + (flipX ? W - 1 - px : px)) * 4, pal[idx]);
        }
        out = { width: W, height: H, rgba, flipX: false, frame };
      }
    }
    spCache.set(key, out);
    return out;
  }
  const iconCache = new Map();
  const ow = {
    /** world_rom.js ow.walker's shape. GFX.MON | species: the species' ROM party icon (step 0 / 2 -> frame 0, step 1 -> frame 1; 'right' mirrored).
     *  The rgba is READY TO DRAW, as personFrame's above: 'right' comes back already mirrored, flipX false. (It used to hand out the unmirrored
     *  picture with flipX true, and screen.js draws rgba as it is, so a Kanto unit never turned: the owner's "pokemon doesn't change which way they
     *  are facing".) A party icon has one look; it faces left, so 'down' / 'up' / 'left' are that picture: there is no ROM picture of its back. */
    walker(gfx, dir, step) {
      if (gfx & GFX.MON) {
        const sp = gfx & GFX.MON_SPECIES_MASK, fr = step === 1 ? 1 : 0, mir = dir === 'right', key = sp + ':' + fr + (mir ? ':m' : '');
        if (!iconCache.has(key)) {
          const k0 = sp + ':' + fr;
          if (!iconCache.has(k0)) iconCache.set(k0, frlgIcon(uv, sp, fr));
          const ic0 = iconCache.get(k0);
          if (mir) iconCache.set(key, ic0 ? { ...ic0, rgba: mirrorRGBA(ic0.rgba, 32, 32) } : ic0);
        }
        const ic = iconCache.get(key);
        if (!ic) throw new FrlgWorldError('species ' + sp + ' has no party icon');
        return { width: 32, height: 32, rgba: ic.rgba, flipX: false, frame: fr };
      }
      const f = personFrame(gfx, dir);
      if (!f) throw new FrlgWorldError('no overworld graphics ' + gfx);
      return f;
    },
    get avatars() { return sgWorld ? sgWorld.ow.avatars : []; },
    has(id) { return !!info(id); },
  };
  function mapSprites(m) {
    const out = [];
    for (const o of m.events.objects) {
      const sprite = personFrame(o.gfx, o.facing), w = sprite ? sprite.width : CELL, h = sprite ? sprite.height : CELL;
      out.push({ ...o, sprite, px: o.x * CELL + ((CELL - w) >> 1), py: (o.y + 1) * CELL - h });
    }
    out.sort((a, b) => a.y - b.y || a.x - b.x || a.localId - b.localId);
    return out;
  }
  let centerList = null;
  /** Every Pokemon Center 1F: a map with the nurse (graphics id FW.nurseGfx, the one person every FireRed Center places behind its counter). */
  function centers() {
    if (centerList) return centerList;
    centerList = maps().filter((e) => { const h = header(e.group, e.num); if (h.events < 0) return false; const n = uv[h.events], p = ptrOf(uv, h.events + 4); for (let i = 0; i < n && p >= 0; i++) if (uv[p + 24 * i + 1] === FW.nurseGfx) return true; return false; })
      .map((e) => ({ group: e.group, num: e.num, width: e.width, height: e.height, music: e.music }));
    return centerList;
  }
  return {
    rom: 'uv', groups, maps, map, renderMap, renderBorder, renderView, mapPalette, mapSprites, ow,
    connections: (g, n) => frlgConnections(uv, groups, g, n),
    headerAt: (g, n) => frlgHeaderAt(uv, groups, g, n),
    get centers() { return centers(); },
    get emotes() { return sgWorld ? sgWorld.emotes : []; },
    groupSizes: groups.map((G) => G.size),
  };
}

/* ---- the region map (the FRLG town map) ---- */
/** The Kanto region map picture, 240x160: LZ77 4bpp tiles + an LZ77 30x20 text tilemap (u16 entries: tile, flips, palette bank) + the palette the
 *  map code loads (R.palette, R.banks x 16 colours). Colour 0 of a bank is the backdrop: drawn as colour 0 of bank 0. */
export function frlgRegionPicture(uv, R) {
  const tiles = decompressAny(uv, R.tiles), tm = decompressAny(uv, R.tilemap);
  if (!tiles || !tm) throw new FrlgWorldError('the region map does not decode');
  const pal = paletteToRGBA(readPalette(uv, R.palette, 16 * R.banks)), W = 240, H = 160, out = new Uint8Array(W * H * 4), tw = R.mapTiles;
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const e = u16(tm.data, 2 * ((py >> 3) * tw + (px >> 3))), t = e & 0x3ff, hf = e & 0x400, vf = e & 0x800, bank = e >> 12;
    const x = hf ? 7 - (px & 7) : px & 7, y = vf ? 7 - (py & 7) : py & 7, b = tiles.data[t * 32 + y * 4 + (x >> 1)] | 0, v = (x & 1) ? b >> 4 : b & 15;
    const c = (v ? (bank < R.banks ? bank : 0) * 16 + v : 0) * 4, o = (py * W + px) * 4;
    out[o] = pal[c]; out[o + 1] = pal[c + 1]; out[o + 2] = pal[c + 2]; out[o + 3] = 255;
  }
  return { width: W, height: H, rgba: fillFrame(out, W, H) };
}
/** SITE CHOICE (RULES.md "Zones", F63): the FRLG town map draws its map inside a black backdrop and a white rule (the game puts its own frame and
 *  name boxes there); this game's world map is the whole 240x160 picture, so each edge band is filled with the map's own edge tiles repeated
 *  (clamp to edge, in whole 8-px tiles: every pixel stays a ROM pixel of this picture). A band is a run of edge columns / rows with at most two
 *  colours (the black and the white of the frame); the map's columns and rows have more. The tile repeated is the edge tile of that tile row
 *  (column), or the first plain one (at most 3 colours: sea, land) within 4 tiles inward, so a button drawn at the map's edge is never repeated. */
export function fillFrame(rgba, W = 240, H = 160) {
  const key = (x, y) => { const o = (y * W + x) * 4; return (rgba[o] << 16) | (rgba[o + 1] << 8) | rgba[o + 2]; };
  const colours = (n, at, cap = 3) => { const s = new Set(); for (let i = 0; i < n && s.size <= cap; i++) s.add(at(i)); return s.size; };
  const bandCol = (x) => colours(H, (y) => key(x, y), 2) <= 2, bandRow = (y) => colours(W, (x) => key(x, y), 2) <= 2;
  let x0 = 0, x1 = W - 1, y0 = 0, y1 = H - 1;
  while (x0 < W / 2 && bandCol(x0)) x0++;
  while (x1 > W / 2 && bandCol(x1)) x1--;
  while (y0 < H / 2 && bandRow(y0)) y0++;
  while (y1 > H / 2 && bandRow(y1)) y1--;
  if (x0 === 0 && x1 === W - 1 && y0 === 0 && y1 === H - 1) return rgba;
  const L = x0 + ((8 - (x0 & 7)) & 7), R = ((x1 + 1) & ~7) - 8, T = y0 + ((8 - (y0 & 7)) & 7), B = ((y1 + 1) & ~7) - 8;   // whole tiles inside the map
  const plain = (tx, ty) => colours(64, (i) => key(tx + (i & 7), ty + (i >> 3))) <= 3;
  const pick = (edge, step, isPlain) => { for (let k = 0; k < 5; k++) if (isPlain(edge + k * step)) return edge + k * step; return edge; };
  const ty0 = (y) => (y < T ? T : y >= B + 8 ? B : y & ~7), tx0 = (x) => (x < L ? L : x >= R + 8 ? R : x & ~7);
  const out = new Uint8Array(rgba);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const inX = x >= L && x < R + 8, inY = y >= T && y < B + 8;
    if (inX && inY) continue;
    let X, Y;
    if (!inX) { const ty = ty0(y); X = (x < L ? pick(L, 8, (tx) => plain(tx, ty)) : pick(R, -8, (tx) => plain(tx, ty))) + (x & 7); Y = ty + (y & 7); }
    else { const tx = tx0(x); Y = (y < T ? pick(T, 8, (ty) => plain(tx, ty)) : pick(B, -8, (ty) => plain(tx, ty))) + (y & 7); X = tx + (x & 7); }
    const o = (y * W + x) * 4, q = (Y * W + X) * 4;
    out[o] = rgba[q]; out[o + 1] = rgba[q + 1]; out[o + 2] = rgba[q + 2]; out[o + 3] = 255;
  }
  return out;
}
/** The box of each map section on the region map: the bounding cells of the section in the ROM's section grid (S.grid: S.layers layers of S.w x S.h
 *  bytes, FireRed's sRegionMapSections: layer 0 the towns and routes, layer 1 the dungeons drawn over them; S.none = no section), drawn at
 *  ((x + S.ox) * 8, (y + S.oy) * 8) (measured by overlay on this ROM's picture: the town dots sit in their sections' cells).
 *  -> Map(section -> { x, y, w, h, layer }) in picture pixels (a section in two layers: its first). */
export function frlgSectionBoxes(uv, S) {
  const out = new Map();
  for (let L = 0; L < (S.layers || 1); L++) for (let y = 0; y < S.h; y++) for (let x = 0; x < S.w; x++) {
    const s = uv[S.grid + L * S.w * S.h + y * S.w + x];
    if (s === S.none) continue;
    const b = out.get(s);
    if (!b) out.set(s, { x0: x, y0: y, x1: x, y1: y, layer: L });
    else if (b.layer === L) { b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y); }
  }
  const boxes = new Map();
  for (const [s, b] of out) boxes.set(s, { x: (b.x0 + S.ox) * 8, y: (b.y0 + S.oy) * 8, w: (b.x1 - b.x0 + 1) * 8, h: (b.y1 - b.y0 + 1) * 8, layer: b.layer });
  return boxes;
}
