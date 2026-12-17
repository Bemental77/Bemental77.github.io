// pokemonTactics/js/field.js -- a stage's map cells and anchors, cut from the ROM's own map (CONTRACT.md §2, §7).
//
//   loadStage(world, entry) -> Stage     entry = one stage.manifest.json stage. Throws on a map, rect, warp or object the ROM does not have.
//   Stage = { id, map: { group, num }, rect: { x, y, w, h }, raw: RawGrid, anchors: { 0: entry-warp cell, 1: trainer-object cell }, trainer, squad }
//   RawGrid = { w, h, b: number[w*h], c: number[w*h], e: number[w*h] }   behaviour byte, collision bit, elevation: copied from world.map(), nothing reclassified
//   stageHashes(world, entry) -> Promise<{ size: [w, h], layoutId, blocksSha1 }>   the manifest's map checks (blocksSha1 = SHA-1 of map.blocks as little-endian u16)
//
// Cells are rect-local: i = y * w + x (CONTRACT.md §1). NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module: no DOM, no clock, no storage, no node: imports.

export class StageError extends Error { constructor(msg, code) { super(msg); this.name = 'StageError'; this.code = code; } }

function mapOf(world, entry) {
  let m;
  try { m = world.map(entry.map.group, entry.map.num); } catch (e) { throw new StageError('stage ' + entry.id + ': map ' + entry.map.group + '.' + entry.map.num + ' is not in the ROM (' + String((e && e.message) || e) + ')', 'no-map'); }
  if (!m) throw new StageError('stage ' + entry.id + ': no map ' + entry.map.group + '.' + entry.map.num, 'no-map');
  return m;
}

function cutGrid(m, entry) {
  const r = entry.rect;
  if (!(Number.isInteger(r.x) && Number.isInteger(r.y) && r.w > 0 && r.h > 0 && r.x >= 0 && r.y >= 0 && r.x + r.w <= m.width && r.y + r.h <= m.height)) {
    throw new StageError('stage ' + entry.id + ': rect ' + JSON.stringify(r) + ' is outside the ' + m.width + 'x' + m.height + ' map', 'bad-rect');
  }
  const n = r.w * r.h, b = new Array(n), c = new Array(n), e = new Array(n);
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    const src = (r.y + y) * m.width + (r.x + x), i = y * r.w + x;
    b[i] = m.behavior[src]; c[i] = m.collision[src]; e[i] = m.elevation[src];
  }
  // [story:doors] the cells the ROM's own scripts open (story.js reads them from the stage's `doors` scripts: stage_doors.js); nothing else changes
  for (const [mx, my] of entry.openCells || []) { const x = mx - r.x, y = my - r.y; if (x >= 0 && y >= 0 && x < r.w && y < r.h) c[y * r.w + x] = 0; }
  return { w: r.w, h: r.h, b, c, e };
}

/** The stage's RawGrid and anchors. */
export function loadStage(world, entry) {
  const m = mapOf(world, entry), r = entry.rect;
  const raw = cutGrid(m, entry);
  const cellOf = (mx, my, what) => {
    const x = mx - r.x, y = my - r.y;
    if (x < 0 || y < 0 || x >= r.w || y >= r.h) throw new StageError('stage ' + entry.id + ': the ' + what + ' at (' + mx + ',' + my + ') is outside the rect', 'anchor-outside');
    return y * r.w + x;
  };
  const warp = m.events.warps[entry.entryWarp];
  if (!warp) throw new StageError('stage ' + entry.id + ': map has no warp ' + entry.entryWarp, 'no-warp');
  const obj = m.events.objects.find((o) => o.localId === entry.foeObject);
  if (!obj) throw new StageError('stage ' + entry.id + ': map has no object with localId ' + entry.foeObject, 'no-object');
  return {
    id: entry.id, map: { group: entry.map.group, num: entry.map.num }, rect: { x: r.x, y: r.y, w: r.w, h: r.h },
    raw,
    anchors: { 0: cellOf(warp.x, warp.y, 'entry warp'), 1: cellOf(obj.x, obj.y, 'trainer object') },
    trainer: entry.trainer,
    squad: { species: entry.squad.species.slice(), level: entry.squad.level },
  };
}

const hex = (buf) => Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('');
/** The manifest's map checks, computed from the ROM's map (compare with entry.checks). */
export async function stageHashes(world, entry) {
  const m = mapOf(world, entry), bytes = new Uint8Array(m.blocks.length * 2);
  for (let i = 0; i < m.blocks.length; i++) { bytes[2 * i] = m.blocks[i] & 0xff; bytes[2 * i + 1] = m.blocks[i] >> 8; }
  return { size: [m.width, m.height], layoutId: m.layoutId, blocksSha1: hex(await globalThis.crypto.subtle.digest('SHA-1', bytes)) };
}

/** A CAMPAIGN stage (story.manifest.json): the same RawGrid, the entry warp as the player's anchor, and one anchor per trainer (its ROM object event,
 *  `object: localId`, or for a trainer the ROM starts with a step trigger rather than an object, its coord event, `coord: index`).
 *  -> { id, map, rect, raw, anchors: { 0, 1 }, trainerAnchors: number[] }   (anchors[1] = the last trainer's: the stage's leader) */
export function loadCampaignStage(world, entry) {
  const m = mapOf(world, entry), r = entry.rect;
  const first = entry.trainers && entry.trainers[0];
  if (!first) throw new StageError('stage ' + entry.id + ': no trainers', 'no-trainer');
  const raw = cutGrid(m, entry);
  // [story:johto-2] SITE RULE (RULES.md "Story"): `open: [[x, y, w, h], ...]` (map cells) -- a puzzle gym whose floor the game joins with moving parts
  // (Azalea's minecart tracks laid by its switch tiles) is one open floor on the battle grid: its collision is ignored inside those rectangles
  for (const o of Array.isArray(entry.open) ? entry.open : []) {
    for (let y = Math.max(o[1], r.y); y < Math.min(o[1] + o[3], r.y + r.h); y++) for (let x = Math.max(o[0], r.x); x < Math.min(o[0] + o[2], r.x + r.w); x++) raw.c[(y - r.y) * r.w + (x - r.x)] = 0;
  }
  const cellOf = (mx, my, what) => {
    const x = mx - r.x, y = my - r.y;
    if (x < 0 || y < 0 || x >= r.w || y >= r.h) throw new StageError('stage ' + entry.id + ': the ' + what + ' at (' + mx + ',' + my + ') is outside the rect', 'anchor-outside');
    return y * r.w + x;
  };
  const trainerAnchors = entry.trainers.map((t) => {
    if (Number.isInteger(t.coord)) {
      const ce = (m.events.coords || [])[t.coord];
      if (!ce) throw new StageError('stage ' + entry.id + ': map has no coord event ' + t.coord, 'no-coord');
      return cellOf(ce.x, ce.y, 'coord event of trainer ' + t.id);
    }
    const obj = m.events.objects.find((o) => o.localId === t.object);
    if (!obj) throw new StageError('stage ' + entry.id + ': map has no object with localId ' + t.object, 'no-object');
    return cellOf(obj.x, obj.y, 'object of trainer ' + t.id);
  });
  // SITE CHOICE (RULES.md "Zones"): a route with no ROM warp (Kanto's Route 1, 3, 4) names the player's anchor as a map cell, `entryCell: [x, y]`,
  // the side the player walks in from (as a wild battle's `player` cell); every other stage's anchor is its ROM entry warp
  let p0;
  if (Array.isArray(entry.entryCell)) p0 = cellOf(entry.entryCell[0], entry.entryCell[1], 'entry cell');
  else {
    const warp = m.events.warps[entry.entryWarp];
    if (!warp) throw new StageError('stage ' + entry.id + ': map has no warp ' + entry.entryWarp, 'no-warp');
    p0 = cellOf(warp.x, warp.y, 'entry warp');
  }
  return { id: entry.id, map: { group: entry.map.group, num: entry.map.num }, rect: { x: r.x, y: r.y, w: r.w, h: r.h }, raw, anchors: { 0: p0, 1: trainerAnchors[trainerAnchors.length - 1] }, trainerAnchors };
}

/** A WILD battle's field (story.manifest.json world node `field`): the same RawGrid cut from the ROM map, the player's anchor at map cell
 *  `player` and the wild Pokemon's at `foe` (both [x, y] map cells inside the rect, chosen by this site: no ROM event marks where a wild Pokemon
 *  stands). -> { id, map, rect, raw, anchors: { 0, 1 }, trainerAnchors: [foe cell] } */
export function loadFieldStage(world, entry) {
  const m = mapOf(world, entry), r = entry.rect;
  const raw = cutGrid(m, entry);
  const cellOf = ([mx, my], what) => {
    const x = mx - r.x, y = my - r.y;
    if (!(Number.isInteger(x) && Number.isInteger(y)) || x < 0 || y < 0 || x >= r.w || y >= r.h) throw new StageError('field ' + entry.id + ': the ' + what + ' cell is outside the rect', 'anchor-outside');
    const i = y * r.w + x;
    return i;
  };
  const p = cellOf(entry.player, 'player'), f = cellOf(entry.foe, 'wild');
  return { id: entry.id, map: { group: entry.map.group, num: entry.map.num }, rect: { x: r.x, y: r.y, w: r.w, h: r.h }, raw, anchors: { 0: p, 1: f }, trainerAnchors: [f] };
}
