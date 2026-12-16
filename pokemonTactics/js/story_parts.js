// pokemonTactics/js/story_parts.js -- A ZONE'S STORY IN PARTS: the chapters past a zone's beat file, each span in a file of its own
// (story.part.<zone>-<span>.json, named in story.manifest.json regions[z].parts), merged onto the zone's beat file and its manifest block before the
// game is built. Several builders add spans side by side without editing the same file: a part carries its own stages, world nodes, rival meetings
// and chapters, and is placed by its `order` number, not by where its name sits in the manifest's list.
//
//   mergeStoryParts(storyManifest, beatFiles, parts) -> { storyManifest, beatFiles, merged: { [zone]: [part names] } }   (new objects; inputs untouched)
//     parts = { [zone]: [PartFile ...] }
//
//   PartFile = { schema: 1, zone, part: id, order: number,
//                stages: [manifest stage ...],             appended to regions[zone].stages, in part order (a stage's index is its story order)
//                rivals?: { [meeting id]: { trainer: [3], script: [3], introAt } },   added to regions[zone].rivals (a rival battle whose trainer the ROM
//                                                          picks by the starter: the region's `rival.forStarter` order)
//                nodes?: [world node ...],                 appended to regions[zone].world.nodes; a node whose id is already there is EXTENDED (its maps
//                                                          and stages gain the part's; nothing is removed): a part adds a Radio Tower stage to Goldenrod
//                                                          whether or not the span that made Goldenrod is merged; `needStage: stage id` -> need = that
//                                                          stage's index (a node opens when its first stage is the next to win)
//                noStage?: [trainer ids], wildJoin?: [species] (beat file keys, unioned),
//                chapters: [Chapter ...] }                 appended to the beat file's chapters; a chapter `requires` entry '@prev' is the chapter
//                                                          before the part's first (the last chapter merged so far), so a span does not need to know the
//                                                          id of the span before it
//
// A part whose zone has no beat file, or whose stage / chapter / beat id is already taken, is left out (merged lists what went in). The result is
// checked by story_contract.js checkBeatFile when beats.js loads it. NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module.

const clone = (v) => JSON.parse(JSON.stringify(v));

export function mergeStoryParts(storyManifest, beatFiles, parts) {
  const sm = clone(storyManifest), bfs = clone(beatFiles || {}), merged = {};
  for (const [zone, list] of Object.entries(parts || {})) {
    const bf = bfs[zone], R = sm && sm.regions && sm.regions[zone];
    if (!bf || !R || !Array.isArray(list)) continue;
    const ordered = list.filter((p) => p && p.schema === 1 && p.zone === zone && Array.isArray(p.chapters)).slice().sort((a, b) => (a.order || 0) - (b.order || 0));
    for (const p of ordered) {
      const stageIds = new Set(R.stages.map((s) => s.id)), chIds = new Set(bf.chapters.map((c) => c.id));
      const beatIds = new Set(bf.chapters.flatMap((c) => (c.beats || []).map((b) => b.id)));
      if ((p.stages || []).some((s) => stageIds.has(s.id)) || p.chapters.some((c) => chIds.has(c.id) || (c.beats || []).some((b) => beatIds.has(b.id)))) continue;
      R.stages.push(...clone(p.stages || []));
      if (p.rivals) R.rivals = { ...(R.rivals || {}), ...clone(p.rivals) };
      const idx = (sid) => R.stages.findIndex((s) => s.id === sid);
      for (const n0 of p.nodes || []) {
        const n = clone(n0);
        if (typeof n.needStage === 'string') { const i = idx(n.needStage); n.need = i < 0 ? 0 : i; }
        delete n.needStage;
        const old = R.world.nodes.find((x) => x.id === n.id);
        if (old) {
          for (const m of n.maps || []) if (!old.maps.some((q) => q[0] === m[0] && q[1] === m[1])) old.maps.push(m);
          if (n.stages && n.stages.length) old.stages = [...(old.stages || []), ...n.stages.filter((s) => !(old.stages || []).includes(s))];
        } else R.world.nodes.push(n);
      }
      for (const k of ['noStage', 'wildJoin']) if (Array.isArray(p[k])) bf[k] = [...new Set([...(bf[k] || []), ...p[k]])];
      const prev = bf.chapters.length ? bf.chapters[bf.chapters.length - 1].id : null;
      for (const ch0 of p.chapters) {
        const ch = clone(ch0);
        ch.requires = (ch.requires || []).map((r) => (r === '@prev' ? prev : r)).filter((r) => r !== null);
        bf.chapters.push(ch);
      }
      (merged[zone] = merged[zone] || []).push(p.part);
    }
  }
  return { storyManifest: sm, beatFiles: bfs, merged };
}

// [story:parts] the same merge under the names a sibling builder's code calls (story.part.johto-2.json's track: boot.js / the story lib call
// applyStoryParts and checkPart). A part placed by `after: { stage, chapter }` rather than `order` merges here too: one without `order` goes first,
// in the order given (Array.prototype.sort is stable), and its `after` is the seam it was written for (not enforced: '@prev' and `order` place parts).
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** checkPart(part) -> [problem]: the shape of one part file (an empty list: it conforms) */
export function checkPart(p) {
  const bad = [];
  if (!isObj(p)) return ['a part is an object'];
  if (p.schema !== 1) bad.push('schema 1 expected');
  for (const k of ['zone', 'part']) if (typeof p[k] !== 'string' || !/^[a-z0-9-]+$/.test(p[k])) bad.push(k + ' must be a lower-case id');
  if (p.order !== undefined && !Number.isFinite(p.order)) bad.push('order must be a number');
  if (p.after !== undefined && !(isObj(p.after) && typeof p.after.stage === 'string' && typeof p.after.chapter === 'string')) bad.push('after: { stage, chapter } expected');
  if (p.order === undefined && p.after === undefined) bad.push('order or after expected');
  for (const k of ['stages', 'chapters']) if (!Array.isArray(p[k])) bad.push(k + ' must be a list');
  if (p.nodes !== undefined && !Array.isArray(p.nodes)) bad.push('nodes must be a list');
  if (p.rivals !== undefined && !isObj(p.rivals)) bad.push('rivals must be an object');
  for (const k of ['noStage', 'wildJoin']) if (p[k] !== undefined && !(Array.isArray(p[k]) && p[k].every(Number.isInteger))) bad.push(k + ' must be a list of numbers');
  return bad;
}
/** applyStoryParts(storyManifest, beatFiles, parts) -> { storyManifest, beatFiles, errors: [{ zone, part, problems }] } (mergeStoryParts; a part left
 *  out is named in errors) */
export function applyStoryParts(storyManifest, beatFiles, parts) {
  const errors = [], ok = {};
  for (const [zone, list] of Object.entries(parts || {})) for (const p of list || []) { const bad = checkPart(p); if (p && p.zone !== zone) bad.push('part ' + (p && p.part) + ' is for zone ' + (p && p.zone)); if (bad.length) errors.push({ zone, part: p && p.part, problems: bad }); else (ok[zone] = ok[zone] || []).push({ ...p, order: Number.isFinite(p.order) ? p.order : 0 }); }
  const r = mergeStoryParts(storyManifest, beatFiles, ok);
  for (const [zone, list] of Object.entries(ok)) for (const p of list) if (!(r.merged[zone] || []).includes(p.part)) errors.push({ zone, part: p.part, problems: ['left out: no beat file for the zone, or a stage / chapter / beat id already taken'] });
  return { storyManifest: r.storyManifest, beatFiles: r.beatFiles, merged: r.merged, errors };
}
