// pokemonTactics/js/story_parts.js -- STORY PARTS: a zone's campaign written in more than one file, so the chapter builders of one region each own
// their own file and merge without editing the same lines. story.manifest.json names them, in order, under regions[z].parts (file names
// story.part.<zone>.<part>.json); boot.js fetches them and the tests read them; mergeStoryParts folds them into the story manifest and the zone's
// beat file before buildCampaignGame sees either, so everything downstream (story.js, world.js, campaign.js, story_mode.js) reads ONE region.
//
//   mergeStoryParts(storyManifest, beatFiles, parts) -> { storyManifest, beatFiles }      (new objects; the inputs are not changed)
//
// A part = { schema: 1, zone, part: '<id>', order: n, rom, engine,
//            stages: [stage ...]            appended to regions[zone].stages (story.manifest.json stage entries: ids must be new)
//            rivals: { key: rival }         added to regions[zone].rivals (keys must be new)
//            nodes: [node ...]              appended to regions[zone].world.nodes; `need` may be a STAGE ID (string): the index that stage gets once
//                                           every part is merged, so a part never counts the stages of the files before it. A node with
//                                           `extend: true` adds its `stages` (and any new `maps`) to the node of that id when the region has one,
//                                           else it is added as a new node (it then needs `maps` and `kind`)
//            chapters: [chapter ...] }      appended to beatFiles[zone].chapters (story_contract.js Chapter); only when the zone has a beat file
// Parts merge in `order` (then file order). Stage order is the campaign's order (campaign.js `cleared`), so a part's stages come after every stage
// of the parts before it.
//
// Two chapter fields the parts use (beats.js reads them; a chapter without them is as before):
//   when: Cond        the chapter is not played until this ROM condition holds as well as its `requires` (a part's first chapter names the ROM's own
//                     gate, e.g. the badge flag of the leader before it, rather than a chapter id another part owns)
//   optional: true    a SIDE CHAPTER (Fire Emblem's side chapters): never the chapter the story waits on; offered on its node's menu (STORY) while
//                     its `requires` / `when` hold and it is not done; walked, then the world map again when its `until` holds
// NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module.

const clone = (v) => JSON.parse(JSON.stringify(v));
export const PART_FILE = /^story\.part\.[a-z0-9-]+\.[a-z0-9-]+\.json$/;

export class PartError extends Error { constructor(msg) { super(msg); this.name = 'PartError'; } }

/** The problems of one part (an empty list = it is well formed). */
export function checkPart(p) {
  const bad = [];
  if (!p || p.schema !== 1 || typeof p.zone !== 'string' || typeof p.part !== 'string') return ['not a schema-1 story part'];
  if (!Number.isInteger(p.order)) bad.push('order');
  for (const k of ['stages', 'nodes', 'chapters']) if (p[k] !== undefined && !Array.isArray(p[k])) bad.push(k);
  if (p.rivals !== undefined && (typeof p.rivals !== 'object' || Array.isArray(p.rivals))) bad.push('rivals');
  return bad;
}

export function mergeStoryParts(storyManifest, beatFiles, parts) {
  const sm = clone(storyManifest), bfs = beatFiles ? clone(beatFiles) : {};
  const list = (parts || []).filter(Boolean).map((p, i) => ({ p, i })).sort((a, b) => (a.p.order - b.p.order) || (a.i - b.i)).map((x) => x.p);
  for (const p of list) {
    const bad = checkPart(p);
    if (bad.length) throw new PartError('story part ' + (p && p.part) + ': ' + bad.join('; '));
    const R = sm.regions && sm.regions[p.zone];
    if (!R) throw new PartError('story part ' + p.part + ': no region ' + p.zone);
    if (p.rom && (R.rom || 'sg') !== p.rom) throw new PartError('story part ' + p.part + ': rom ' + p.rom + ' is not region ' + p.zone + "'s");
    const ids = new Set(R.stages.map((s) => s.id));
    for (const s of p.stages || []) { if (ids.has(s.id)) throw new PartError('story part ' + p.part + ': stage ' + s.id + ' already exists'); ids.add(s.id); R.stages.push(clone(s)); }
    if (p.rivals) {
      R.rivals = R.rivals || {};
      for (const [k, v] of Object.entries(p.rivals)) { if (k in R.rivals) throw new PartError('story part ' + p.part + ': rival ' + k + ' already exists'); R.rivals[k] = clone(v); }
    }
    for (const n0 of p.nodes || []) {
      const n = clone(n0);
      const nodes = R.world.nodes, old = nodes.find((x) => x.id === n.id);
      if (old && !n.extend) throw new PartError('story part ' + p.part + ': node ' + n.id + ' already exists');
      if (old) {
        old.stages = [...(old.stages || []), ...(n.stages || []).filter((s) => !(old.stages || []).includes(s))];
        for (const m of n.maps || []) if (!old.maps.some((x) => x[0] === m[0] && x[1] === m[1])) old.maps.push(m);
        continue;
      }
      delete n.extend;
      nodes.push(n);
    }
    if (p.chapters && bfs[p.zone]) bfs[p.zone].chapters.push(...clone(p.chapters));
  }
  // `need` as a stage id: that stage's index in the merged order
  for (const R of Object.values(sm.regions || {})) {
    if (!R || !R.world || !Array.isArray(R.world.nodes)) continue;
    for (const n of R.world.nodes) if (typeof n.need === 'string') {
      const k = R.stages.findIndex((s) => s.id === n.need);
      if (k < 0) throw new PartError('node ' + n.id + ': need names no stage ' + n.need);
      n.need = k;
    }
  }
  return { storyManifest: sm, beatFiles: bfs };
}
