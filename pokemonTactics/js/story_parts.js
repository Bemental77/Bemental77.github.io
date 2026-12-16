// pokemonTactics/js/story_parts.js -- A ZONE'S STORY IN PARTS: story.manifest.json regions[z].parts names, in order, part files
// (story.part.<name>.json) that each continue the zone's story where the one before ends. Several builders can then each add a stretch of the road
// in a file of their own (no two of them editing the same array of story.manifest.json or story.beats.<zone>.json).
//
//   applyStoryParts(storyManifest, beatFiles, parts) -> { storyManifest, beatFiles }     new objects (the inputs are not changed)
//      parts = { [zone]: [partFile, ...] } in the order regions[zone].parts names them (boot.js fetches them; the Node suites read them from disk)
//   checkPart(part) -> [problem]                                                         the shape of one part file (an empty list: it conforms)
//
// A PART FILE = { schema: 1, zone, part, after: { stage, chapter }, stages: [stage], rivals?: { key: rival }, nodes: [world node], chapters: [chapter],
//   noStage?: [trainer id] }. Its stages are appended to regions[zone].stages (a stage's index is its place in the story: run.cleared counts them),
//   its rivals into regions[zone].rivals, its nodes to regions[zone].world.nodes, its chapters to the zone's beat file (story_contract.js Chapter),
//   its noStage to the beat file's. A part's world node gives `need` as a STAGE ID: the node opens once the stages before that one are won, and the
//   count is worked out when the part is applied (so a stage added earlier in the story, e.g. Johto's schema-6 friend battle, moves it along).
//   `after` pins the seam: the part applies only on top of a story whose last stage and last chapter are those ids
//   (a part fetched with a story that has moved on is refused: the zone keeps the story it has, and the problem is reported).
// The same rules as the files it extends hold: ids, numbers and var / flag numbers only (tools/pokemonTactics_rule_audit_test.mjs).
// NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module.

const clone = (v) => JSON.parse(JSON.stringify(v));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export function checkPart(p) {
  const bad = [];
  if (!isObj(p)) return ['a part is an object'];
  if (p.schema !== 1) bad.push('schema 1 expected');
  for (const k of ['zone', 'part']) if (typeof p[k] !== 'string' || !/^[a-z0-9-]+$/.test(p[k])) bad.push(k + ' must be a lower-case id');
  if (!isObj(p.after) || typeof p.after.stage !== 'string' || typeof p.after.chapter !== 'string') bad.push('after: { stage, chapter } expected');
  for (const k of ['stages', 'nodes', 'chapters']) if (!Array.isArray(p[k])) bad.push(k + ' must be a list');
  if (p.rivals !== undefined && !isObj(p.rivals)) bad.push('rivals must be an object');
  if (Array.isArray(p.nodes)) for (const n of p.nodes) if (!(isObj(n) && typeof n.need === 'string' && Array.isArray(p.stages) && p.stages.some((st) => st && st.id === n.need))) bad.push('node ' + (n && n.id) + ': need must be the id of one of the part\'s stages');
  if (p.noStage !== undefined && !(Array.isArray(p.noStage) && p.noStage.every(Number.isInteger))) bad.push('noStage must be trainer ids');
  return bad;
}

/** The manifest and beat files with every part applied (in order); a part that does not fit is left out and named in `errors`. */
export function applyStoryParts(storyManifest, beatFiles, parts) {
  const sm = clone(storyManifest), bfs = clone(beatFiles || {}), errors = [];
  for (const [zone, list] of Object.entries(parts || {})) {
    const reg = sm.regions && sm.regions[zone], bf = bfs[zone];
    for (const p of list || []) {
      const bad = checkPart(p);
      if (!reg) bad.push('no region ' + zone);
      if (!bf) bad.push('no beat file for ' + zone);
      if (p && p.zone !== zone) bad.push('part ' + (p && p.part) + ' is for zone ' + (p && p.zone));
      if (!bad.length) {
        const lastStage = reg.stages[reg.stages.length - 1], lastCh = bf.chapters[bf.chapters.length - 1];
        if (!lastStage || lastStage.id !== p.after.stage) bad.push('part ' + p.part + ' follows stage ' + p.after.stage + ', the story ends at ' + (lastStage && lastStage.id));
        if (!lastCh || lastCh.id !== p.after.chapter) bad.push('part ' + p.part + ' follows chapter ' + p.after.chapter + ', the story ends at ' + (lastCh && lastCh.id));
        const ids = new Set(reg.stages.map((s) => s.id)), cids = new Set(bf.chapters.map((c) => c.id)), nids = new Set(reg.world.nodes.map((n) => n.id));
        for (const s of p.stages) if (ids.has(s.id)) bad.push('stage ' + s.id + ' already exists');
        for (const c of p.chapters) if (cids.has(c.id)) bad.push('chapter ' + c.id + ' already exists');
        for (const n of p.nodes) if (nids.has(n.id)) bad.push('node ' + n.id + ' already exists');
      }
      if (bad.length) { errors.push({ zone, part: p && p.part, problems: bad }); continue; }
      reg.stages.push(...clone(p.stages));
      if (p.rivals) reg.rivals = { ...(reg.rivals || {}), ...clone(p.rivals) };
      reg.world.nodes.push(...clone(p.nodes).map((n) => ({ ...n, need: reg.stages.findIndex((st) => st.id === n.need) })));
      bf.chapters.push(...clone(p.chapters));
      if (p.noStage) bf.noStage = [...(bf.noStage || []), ...p.noStage];
    }
  }
  return { storyManifest: sm, beatFiles: bfs, errors };
}
