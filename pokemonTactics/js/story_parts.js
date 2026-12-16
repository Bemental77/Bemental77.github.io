// pokemonTactics/js/story_parts.js -- STORY PARTS: a zone's campaign written in more than one file, so the chapter builders of one region each own
// their own file and merge without editing the same lines. story.manifest.json names them, in order, under regions[z].parts (file names
// story.part.<zone>.<part>.json); boot.js fetches them and the tests read them; mergeStoryParts folds them into the story manifest and the zone's
// beat file before buildCampaignGame sees either, so everything downstream (story.js, world.js, campaign.js, story_mode.js) reads ONE region.
//
//   mergeStoryParts(storyManifest, beatFiles, parts) -> { storyManifest, beatFiles }      (new objects; the inputs are not changed)
//
//   applyStoryParts(storyManifest, beatFiles, { [zone]: [part ...] }) -> { storyManifest, beatFiles, errors }   the same fold, never throws: a part
//                                           that does not fit is left out and named in `errors` (the zone keeps the story it has)
//
// A part = { schema: 1, zone, part: '<id>', order: n | after: { stage, chapter }, rom, engine,
//            stages: [stage ...]            appended to regions[zone].stages (story.manifest.json stage entries: ids must be new)
//            rivals: { key: rival }         added to regions[zone].rivals (keys must be new)
//            nodes: [node ...]              appended to regions[zone].world.nodes; `need` may be a STAGE ID (string): the index that stage gets once
//                                           every part is merged, so a part never counts the stages of the files before it. A node with
//                                           `extend: true` adds its `stages` (and any new `maps`) to the node of that id when the region has one,
//                                           else it is added as a new node (it then needs `maps` and `kind`)
//            chapters: [chapter ...]        appended to beatFiles[zone].chapters (story_contract.js Chapter); only when the zone has a beat file
//            noStage?: [trainer id] }       appended to beatFiles[zone].noStage (when the zone has a beat file)
// A part places itself by `order` (a number) or by `after` (or both): `after` PINS THE SEAM -- the part folds in only on top of a story whose last
// stage is after.stage (and, when the zone has a beat file, whose last chapter is after.chapter). Parts merge in `order` (then file order); a part
// with only `after` folds in as soon as its seam is the zone's end, so a chain of seam-pinned parts may be listed in any order. Stage order is the campaign's order (campaign.js `cleared`), so a part's stages come after every stage
// of the parts before it.
//
// Two chapter fields the parts use (beats.js reads them; a chapter without them is as before):
//   when: Cond        the chapter is not played until this ROM condition holds as well as its `requires` (a part's first chapter names the ROM's own
//                     gate, e.g. the badge flag of the leader before it, rather than a chapter id another part owns)
//   optional: true    a SIDE CHAPTER (Fire Emblem's side chapters): never the chapter the story waits on; offered on its node's menu (STORY) while
//                     its `requires` / `when` hold and it is not done; walked, then the world map again when its `until` holds
// NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module.

const clone = (v) => JSON.parse(JSON.stringify(v));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
export const PART_FILE = /^story\.part\.[a-z0-9-]+(\.[a-z0-9-]+)?\.json$/;   // story.part.<zone>.<part>.json or story.part.<name>.json

export class PartError extends Error { constructor(msg) { super(msg); this.name = 'PartError'; } }

/** The problems of one part (an empty list = it is well formed). */
export function checkPart(p) {
  const bad = [];
  if (!isObj(p) || p.schema !== 1 || typeof p.zone !== 'string' || typeof p.part !== 'string') return ['not a schema-1 story part'];
  for (const k of ['zone', 'part']) if (!/^[a-z0-9-]+$/.test(p[k])) bad.push(k + ' must be a lower-case id');
  const hasAfter = p.after !== undefined;
  if (p.order === undefined && !hasAfter) bad.push('order or after');
  if (p.order !== undefined && !Number.isInteger(p.order)) bad.push('order');
  if (hasAfter && !(isObj(p.after) && typeof p.after.stage === 'string' && typeof p.after.chapter === 'string')) bad.push('after: { stage, chapter } expected');
  for (const k of ['stages', 'nodes', 'chapters']) if (p[k] !== undefined && !Array.isArray(p[k])) bad.push(k);
  if (p.rivals !== undefined && !isObj(p.rivals)) bad.push('rivals');
  if (p.noStage !== undefined && !(Array.isArray(p.noStage) && p.noStage.every(Number.isInteger))) bad.push('noStage must be trainer ids');
  return bad;
}

// the problems that keep part p off the story as it stands (R the region, bf its beat file or undefined)
function seamProblems(p, R, bf) {
  const bad = [];
  if (!p.after) return bad;
  const lastStage = R.stages[R.stages.length - 1];
  if (!lastStage || lastStage.id !== p.after.stage) bad.push('part ' + p.part + ' follows stage ' + p.after.stage + ', the story ends at ' + (lastStage && lastStage.id));
  if (bf) {
    const lastCh = bf.chapters[bf.chapters.length - 1];
    if (!lastCh || lastCh.id !== p.after.chapter) bad.push('part ' + p.part + ' follows chapter ' + p.after.chapter + ', the story ends at ' + (lastCh && lastCh.id));
  }
  return bad;
}

function foldOne(p, R, bf) {
  const bad = [];
  const ids = new Set(R.stages.map((s) => s.id));
  for (const s of p.stages || []) { if (ids.has(s.id)) bad.push('stage ' + s.id + ' already exists'); ids.add(s.id); }
  if (p.rivals) for (const k of Object.keys(p.rivals)) if (R.rivals && k in R.rivals) bad.push('rival ' + k + ' already exists');
  for (const n of p.nodes || []) if (!n.extend && R.world.nodes.some((x) => x.id === n.id)) bad.push('node ' + n.id + ' already exists');
  if (bf) { const cids = new Set(bf.chapters.map((c) => c.id)); for (const c of p.chapters || []) if (cids.has(c.id)) bad.push('chapter ' + c.id + ' already exists'); }
  if (bad.length) return bad;
  for (const s of p.stages || []) R.stages.push(clone(s));
  if (p.rivals) { R.rivals = R.rivals || {}; for (const [k, v] of Object.entries(p.rivals)) R.rivals[k] = clone(v); }
  for (const n0 of p.nodes || []) {
    const n = clone(n0);
    const nodes = R.world.nodes, old = nodes.find((x) => x.id === n.id);
    if (old) {
      old.stages = [...(old.stages || []), ...(n.stages || []).filter((s) => !(old.stages || []).includes(s))];
      for (const m of n.maps || []) if (!old.maps.some((x) => x[0] === m[0] && x[1] === m[1])) old.maps.push(m);
      continue;
    }
    delete n.extend;
    nodes.push(n);
  }
  if (bf) {
    if (p.chapters) bf.chapters.push(...clone(p.chapters));
    if (p.noStage) bf.noStage = [...(bf.noStage || []), ...p.noStage];
  }
  return [];
}

// the fold: { storyManifest, beatFiles, errors } (errors: [{ zone, part, problems }])
function fold(storyManifest, beatFiles, parts) {
  const sm = clone(storyManifest), bfs = beatFiles ? clone(beatFiles) : {}, errors = [];
  const pending = (parts || []).filter(Boolean).map((p, i) => ({ p, i }))
    .sort((a, b) => ((a.p.order ?? Infinity) - (b.p.order ?? Infinity)) || (a.i - b.i)).map((x) => x.p);
  const refuse = (p, problems) => errors.push({ zone: p && p.zone, part: p && p.part, problems });
  for (let k = pending.length - 1; k >= 0; k--) {
    const p = pending[k], bad = checkPart(p);
    const R = !bad.length && sm.regions && sm.regions[p.zone];
    if (!bad.length && !R) bad.push('no region ' + p.zone);
    if (!bad.length && p.rom && (R.rom || 'sg') !== p.rom) bad.push('rom ' + p.rom + ' is not region ' + p.zone + "'s");
    if (bad.length) { refuse(p, bad); pending.splice(k, 1); }
  }
  // a numbered part waits for the numbered parts of its zone before it; a seam-pinned part waits until its seam is the zone's end
  const ready = (p) => {
    if (p.order !== undefined && pending.some((q) => q !== p && q.zone === p.zone && q.order !== undefined && q.order < p.order)) return false;
    return !seamProblems(p, sm.regions[p.zone], bfs[p.zone]).length;
  };
  for (;;) {
    const p = pending.find(ready);
    if (!p) break;
    pending.splice(pending.indexOf(p), 1);
    const bad = foldOne(p, sm.regions[p.zone], bfs[p.zone]);
    if (bad.length) refuse(p, bad);
  }
  for (const p of pending) refuse(p, seamProblems(p, sm.regions[p.zone], bfs[p.zone]));
  // `need` as a stage id: that stage's index in the merged order
  for (const R of Object.values(sm.regions || {})) {
    if (!R || !R.world || !Array.isArray(R.world.nodes)) continue;
    for (const n of R.world.nodes) if (typeof n.need === 'string') {
      const k = R.stages.findIndex((s) => s.id === n.need);
      if (k < 0) { errors.push({ zone: null, part: null, problems: ['node ' + n.id + ': need names no stage ' + n.need] }); continue; }
      n.need = k;
    }
  }
  return { storyManifest: sm, beatFiles: bfs, errors };
}

/** Every part folded in; a part that does not fit throws (PartError). */
export function mergeStoryParts(storyManifest, beatFiles, parts) {
  const r = fold(storyManifest, beatFiles, parts);
  if (r.errors.length) throw new PartError(r.errors.map((e) => 'story part ' + e.part + ': ' + e.problems.join('; ')).join(' | '));
  return { storyManifest: r.storyManifest, beatFiles: r.beatFiles };
}

/** Every part folded in (parts by zone, or a flat list); a part that does not fit is left out and named in `errors`. Never throws. */
export function applyStoryParts(storyManifest, beatFiles, parts) {
  const list = Array.isArray(parts) ? parts : Object.values(parts || {}).flat();
  return fold(storyManifest, beatFiles, list);
}
