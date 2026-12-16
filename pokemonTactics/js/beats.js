// pokemonTactics/js/beats.js -- THE CAMPAIGN AS A CHAIN OF STORY BEATS (story.beats.<zone>.json, story_contract.js BeatFile): the chapters, which of
// them is being played, which world-map stages a chapter holds back, the "!" markers, the beat a ROM trigger is, and the settle runs (a chapter's
// beats run headless: the gate test, the skip of a saved run's migration).
//
//   const B = loadBeats(beatFile)                     -> { file, chapters, beats, byId(id), match(map, trig, addr), cond(c, S), active(S), chapterOf(id),
//                                                          done(ch, S), stageGate(stageId, S) -> null | chapter id holding it back, nodeMarks(S) -> Set of node ids,
//                                                          stageScene(stageId) -> beat | null, trainerStage(trainer, stages) }
//   condHolds(cond, S)                               the beat-file condition on a story state (vars / flags / seen beats)
//
// A chapter is PLAYED (free roam on its area, the ROM's triggers firing) until its `until` condition holds -- the ROM's own vars, so a chapter ends
// exactly when the cartridge's own story moves on. `requires` keeps the order; a world-map stage named in a chapter's `gates` waits until that
// chapter is done ("nothing can skip past story"). A beat names a ROM trigger (a coord event, an object, a sign, a map-script table entry or a raw
// script address); when the town runs that trigger's script the beat is SEEN (Chronicle -> Events lists it).
// NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module.

import { varRaw, flagGet } from './script_vm.js';
import { checkBeatFile } from './story_contract.js';

export function condHolds(c, S) {
  if (!c) return true;
  if (Array.isArray(c.all)) return c.all.every((x) => condHolds(x, S));
  if (Array.isArray(c.any)) return c.any.some((x) => condHolds(x, S));          // [story:k3]
  if ('seen' in c) return (S.seen || []).includes(c.seen);
  if ('flag' in c) return flagGet(S, c.flag) === c.set;
  const v = varRaw(S, c.var);
  return c.op === '==' ? v === c.value : c.op === '>=' ? v >= c.value : c.op === '!=' ? v !== c.value : v < c.value;
}
const trigKey = (map, t) => {
  if (!t) return '';
  const k = 'coord' in t ? 'c' + t.coord : 'object' in t ? 'o' + t.object : 'bg' in t ? 'b' + t.bg : 'mapScript' in t ? 'm' + t.mapScript.type + ':' + t.mapScript.var + ':' + t.mapScript.value : 'script' in t ? 's' + t.script : '';
  return map.group + '.' + map.num + '|' + k;
};

export function loadBeats(bf) {
  const bad = checkBeatFile(bf);
  if (bad.length) throw new Error('beat file ' + (bf && bf.zone) + ': ' + bad.join('; '));
  const chapters = bf.chapters;
  const beats = chapters.flatMap((ch, ci) => (ch.beats || []).map((b) => ({ ...b, chapter: ch.id, ci })));
  const index = new Map();
  for (const b of beats) {
    for (const t of [b.trigger, ...(b.alt || [])]) if (t) { const k = 'script' in t ? 's' + t.script : trigKey(b.map, t); if (!index.has(k)) index.set(k, []); index.get(k).push(b.id); }
  }
  const byId = (id) => beats.find((b) => b.id === id) || null;
  const chapterOf = (id) => chapters.find((c) => c.id === id) || null;
  const done = (ch, S) => (S.done || []).includes(ch.id) || condHolds(ch.until, S);
  // [story:parts] a chapter's `when` (a ROM condition besides its `requires`) and the SIDE chapters (`optional: true`): story_parts.js
  const open = (ch, S) => (ch.requires || []).every((r) => done(chapterOf(r), S)) && condHolds(ch.when, S);
  /** the chapter being played: the first, in order, that is not done, not a side chapter, and whose `requires` (and `when`) hold (null: none left) */
  const active = (S) => chapters.find((ch) => !ch.optional && !done(ch, S) && open(ch, S)) || null;
  /** [story:parts] the side chapters that may be walked now (not done, open) */
  const sides = (S) => chapters.filter((ch) => ch.optional && ch.walk && !done(ch, S) && open(ch, S));
  return {
    file: bf, chapters, beats, byId, chapterOf, done, active, sides, open,
    cond: condHolds,
    /** the beat ids a running trigger is (the town calls this as a script starts) */
    match(map, trig, addr) {
      const out = [...(index.get(trigKey(map, trig)) || []), ...(index.get('s' + addr) || [])];
      return [...new Set(out)];
    },
    /** null when the stage may be fought, else the id of the chapter that holds it back */
    stageGate(stageId, S) { const ch = chapters.find((c) => (c.gates || []).includes(stageId) && !done(c, S)); return ch ? ch.id : null; },
    /** the world nodes with story waiting: the active chapter's node, and every town walk with an unseen required beat */
    nodeMarks(S) {
      const out = new Set(), a = active(S);
      if (a && a.node) out.add(a.node);
      for (const ch of chapters) if (ch.walk && done(ch, S) === false && ch !== a && open(ch, S) && ch.node) out.add(ch.node);
      return out;
    },
    /** the boss scene of a world-map stage (pre: its ROM script up to trainerbattle; post: the script after it) */
    stageScene: (stageId) => beats.find((b) => b.kind === 'battle' && b.stage === stageId && b.scene) || null,
    /** town walks: the chapters with `walk: true` at node `nodeId` that may be entered now */
    walks: (nodeId, S) => chapters.filter((ch) => ch.walk && ch.node === nodeId && open(ch, S)),
  };
}
