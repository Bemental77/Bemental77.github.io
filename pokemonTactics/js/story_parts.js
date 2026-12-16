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
