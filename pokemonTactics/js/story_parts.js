// pokemonTactics/js/story_parts.js -- STORY PARTS: a zone's campaign written in more than one file, so the chapter builders of one region each own
// their own file and merge without editing the same lines. story.manifest.json names them under regions[z].parts (file names
// story.part.<zone>.<part>.json or story.part.<zone>-<span>.json); boot.js fetches them and the tests read them; mergeStoryParts folds them into the
// story manifest and the zone's beat file before buildCampaignGame sees either, so everything downstream (story.js, world.js, campaign.js,
// story_mode.js) reads ONE region.
//
//   mergeStoryParts(storyManifest, beatFiles, parts) -> { storyManifest, beatFiles, merged: { [zone]: [part ids, in merge order] } }
//     (new objects; the inputs are not changed). parts = [part ...] or { [zone]: [part ...] }. A malformed part, or one whose stage / rival /
//     chapter / beat id is already taken, is REFUSED: PartError (applyStoryParts reports it instead and leaves that part out)
//   applyStoryParts(storyManifest, beatFiles, parts) -> { storyManifest, beatFiles, merged, errors: [{ zone, part, problems }] }
//   checkPart(part) -> [problem]   (an empty list = it is well formed)
//
// A part = { schema: 1, zone, part: '<id>', order: n  and / or  after: { stage, chapter }, rom?, engine?,
//            stages: [stage ...]            appended to regions[zone].stages (story.manifest.json stage entries: ids must be new)
//            rivals: { key: rival }         added to regions[zone].rivals (keys must be new)
//            nodes: [node ...]              appended to regions[zone].world.nodes. A node whose id the region already has is EXTENDED (its `stages` and
//                                           `maps` gain the part's; nothing is removed; `extend: true` says so explicitly). `need` may be a STAGE ID
//                                           (string), or `needStage: stage id`: the index that stage gets once every part is merged, so a part never
//                                           counts the stages of the files before it
//            noStage?, wildJoin?: [n ...]   beat-file keys, unioned into the zone's beat file
//            chapters: [chapter ...] }      appended to beatFiles[zone].chapters (story_contract.js Chapter); only when the zone has a beat file. A
//                                           `requires` entry '@prev' is the chapter merged just before the part's first (the last one so far), so a
//                                           span does not need to know the id of the span before it
// PLACEMENT: parts merge by `order` (ties: the order given). A part with `after: { stage, chapter }` and no `order` is pinned straight after the part
// that owns that chapter (or that stage); after the zone's own beat file (no part owns it), it goes before every ordered part. Stage order is the
// campaign's order (campaign.js `cleared`), so a part's stages come after every stage of the parts before it. Stages and world nodes always join
// the region (the campaign order); chapters join only a zone with a beat file.
//
// Two chapter fields the parts use (beats.js reads them; a chapter without them is as before):
//   when: Cond        the chapter is not played until this ROM condition holds as well as its `requires` (a part's first chapter names the ROM's own
//                     gate, e.g. the badge flag of the leader before it, rather than a chapter id another part owns)
//   optional: true    a SIDE CHAPTER (Fire Emblem's side chapters): never the chapter the story waits on; offered on its node's menu (STORY) while
//                     its `requires` / `when` hold and it is not done; walked, then the world map again when its `until` holds
// NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module.

const clone = (v) => JSON.parse(JSON.stringify(v));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** a story part's file name: story.part.<zone>.<part>.json (story.part.kanto-uv.k1k2.json) or story.part.<zone>-<span>.json (story.part.johto-rockets.json) */
export const PART_FILE = /^story\.part\.[a-z0-9-]+(\.[a-z0-9-]+)?\.json$/;

export class PartError extends Error { constructor(msg) { super(msg); this.name = 'PartError'; } }

/** The problems of one part (an empty list = it is well formed). */
export function checkPart(p) {
  const bad = [];
  if (!isObj(p) || p.schema !== 1) return ['not a schema-1 story part'];
  for (const k of ['zone', 'part']) if (typeof p[k] !== 'string' || !/^[a-z0-9-]+$/.test(p[k])) bad.push(k + ' must be a lower-case id');
  if (p.order !== undefined && !Number.isFinite(p.order)) bad.push('order must be a number');
  if (p.after !== undefined && !(isObj(p.after) && typeof p.after.stage === 'string' && typeof p.after.chapter === 'string')) bad.push('after: { stage, chapter } expected');
  if (p.order === undefined && p.after === undefined) bad.push('order or after expected');
  for (const k of ['stages', 'nodes', 'chapters']) if (p[k] !== undefined && !Array.isArray(p[k])) bad.push(k + ' must be a list');
  if (p.rivals !== undefined && !isObj(p.rivals)) bad.push('rivals must be an object');
  for (const k of ['noStage', 'wildJoin']) if (p[k] !== undefined && !(Array.isArray(p[k]) && p[k].every(Number.isInteger))) bad.push(k + ' must be a list of numbers');
  return bad;
}

/** parts as given ([part] or { zone: [part] }) -> [{ p, i, zoneKey }] in the order given */
function listOf(parts) {
  if (Array.isArray(parts)) return parts.filter(Boolean).map((p, i) => ({ p, i, zoneKey: null }));
  const out = [];
  for (const [zone, list] of Object.entries(parts || {})) for (const p of list || []) if (p) out.push({ p, i: out.length, zoneKey: zone });
  return out;
}

/** the merge order: by `order`; a part pinned by `after` goes straight after the part owning that chapter / stage (stable: ties keep the given order) */
function placed(list) {
  const owner = (x, a) => list.find((y) => y !== x && y.p.zone === x.p.zone && ((y.p.chapters || []).some((c) => c && c.id === a.chapter) || (y.p.stages || []).some((s) => s && s.id === a.stage)));
  const key = new Map(), busy = new Set();
  const keyOf = (x) => {
    if (key.has(x)) return key.get(x);
    let k;
    if (Number.isFinite(x.p.order)) k = [x.p.order];
    else {
      const o = !busy.has(x) && x.p.after ? owner(x, x.p.after) : null;
      busy.add(x);
      k = o && !busy.has(o) ? [...keyOf(o), x.i] : [-Infinity, x.i];      // after a part: right behind it; after the zone's own file: before every ordered part
      busy.delete(x);
    }
    key.set(x, k);
    return k;
  };
  const at = (k, j) => (k[j] === undefined ? -Infinity : k[j]);
  const cmp = (a, b) => { const ka = keyOf(a), kb = keyOf(b); for (let j = 0; j < Math.max(ka.length, kb.length); j++) if (at(ka, j) !== at(kb, j)) return at(ka, j) < at(kb, j) ? -1 : 1; return a.i - b.i; };
  return list.slice().sort(cmp);
}

/** one part merged onto sm / bfs (mutated); throws PartError before changing anything when the part cannot go in */
function mergeOne(sm, bfs, p, zoneKey) {
  const bad = checkPart(p);
  if (zoneKey !== null && p && p.zone !== zoneKey) bad.push('part ' + p.part + ' is for zone ' + p.zone);
  if (bad.length) throw new PartError('story part ' + (p && p.part) + ': ' + bad.join('; '));
  const R = sm.regions && sm.regions[p.zone];
  if (!R) throw new PartError('story part ' + p.part + ': no region ' + p.zone);
  if (p.rom && (R.rom || 'sg') !== p.rom) throw new PartError('story part ' + p.part + ': rom ' + p.rom + ' is not region ' + p.zone + "'s");
  const bf = bfs[p.zone];
  // every refusal first, so a refused part changes nothing
  const stageIds = new Set(R.stages.map((s) => s.id));
  for (const s of p.stages || []) { if (stageIds.has(s.id)) throw new PartError('story part ' + p.part + ': stage ' + s.id + ' already exists'); stageIds.add(s.id); }
  for (const k of Object.keys(p.rivals || {})) if (R.rivals && k in R.rivals) throw new PartError('story part ' + p.part + ': rival ' + k + ' already exists');
  if (bf) {
    const chIds = new Set(bf.chapters.map((c) => c.id)), beatIds = new Set(bf.chapters.flatMap((c) => (c.beats || []).map((b) => b.id)));
    for (const ch of p.chapters || []) {
      if (chIds.has(ch.id)) throw new PartError('story part ' + p.part + ': chapter ' + ch.id + ' already exists');
      chIds.add(ch.id);
      for (const b of ch.beats || []) { if (beatIds.has(b.id)) throw new PartError('story part ' + p.part + ': beat ' + b.id + ' already exists'); beatIds.add(b.id); }
    }
  }
  for (const s of p.stages || []) R.stages.push(clone(s));
  if (p.rivals) { R.rivals = R.rivals || {}; for (const [k, v] of Object.entries(p.rivals)) R.rivals[k] = clone(v); }
  for (const n0 of p.nodes || []) {
    const n = clone(n0);
    if (typeof n.needStage === 'string') n.need = n.needStage;     // resolved to an index once every part is in
    delete n.needStage;
    const nodes = R.world.nodes, old = nodes.find((x) => x.id === n.id);
    if (old) {
      old.stages = [...(old.stages || []), ...(n.stages || []).filter((s) => !(old.stages || []).includes(s))];
      old.maps = old.maps || [];
      for (const m of n.maps || []) if (!old.maps.some((x) => x[0] === m[0] && x[1] === m[1])) old.maps.push(m);
      continue;
    }
    delete n.extend;
    nodes.push(n);
  }
  if (bf) {
    for (const k of ['noStage', 'wildJoin']) if (Array.isArray(p[k])) bf[k] = [...new Set([...(bf[k] || []), ...p[k]])];
    const prev = bf.chapters.length ? bf.chapters[bf.chapters.length - 1].id : null;
    for (const ch0 of p.chapters || []) {
      const ch = clone(ch0);
      if (Array.isArray(ch.requires)) ch.requires = ch.requires.map((r) => (r === '@prev' ? prev : r)).filter((r) => r !== null);
      bf.chapters.push(ch);
    }
  }
}

/** `need` given as a stage id: that stage's index in the merged order */
function resolveNeeds(sm) {
  for (const R of Object.values(sm.regions || {})) {
    if (!R || !R.world || !Array.isArray(R.world.nodes)) continue;
    for (const n of R.world.nodes) if (typeof n.need === 'string') {
      const k = R.stages.findIndex((s) => s.id === n.need);
      if (k < 0) throw new PartError('node ' + n.id + ': need names no stage ' + n.need);
      n.need = k;
    }
  }
}

function merge(storyManifest, beatFiles, parts, errors) {
  let sm = clone(storyManifest), bfs = beatFiles ? clone(beatFiles) : {};
  const merged = {};
  for (const { p, zoneKey } of placed(listOf(parts))) {
    if (!errors) { mergeOne(sm, bfs, p, zoneKey); (merged[p.zone] = merged[p.zone] || []).push(p.part); continue; }
    const sm1 = clone(sm), bfs1 = clone(bfs);
    try { mergeOne(sm1, bfs1, p, zoneKey); sm = sm1; bfs = bfs1; (merged[p.zone] = merged[p.zone] || []).push(p.part); }
    catch (e) { if (!(e instanceof PartError)) throw e; errors.push({ zone: zoneKey || (p && p.zone) || null, part: (p && p.part) || null, problems: [e.message] }); }
  }
  resolveNeeds(sm);
  return { storyManifest: sm, beatFiles: bfs, merged };
}

export function mergeStoryParts(storyManifest, beatFiles, parts) { return merge(storyManifest, beatFiles, parts, null); }

/** mergeStoryParts that leaves a refused part out and names it in `errors` instead of throwing */
export function applyStoryParts(storyManifest, beatFiles, parts) {
  const errors = [];
  return { ...merge(storyManifest, beatFiles, parts, errors), errors };
}
