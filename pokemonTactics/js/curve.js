// pokemonTactics/js/curve.js -- [curve] THE EARLY-STAGE DIFFICULTY CURVE (rules feature 'curve', sim.js RULE_FEATURES; RULES.md "Difficulty curve").
//
//   CURVE                                   { [zone]: { [stageId]: { foeCap?, levels?, extraWild?, turnLimit?, ai?: string[] } } }   site choices
//   curveEntry(zone, entry, feat)           -> the story.manifest.json entry this battle plays: the entry with its CURVE patch when `feat` holds 'curve'
//                                              (a battle saved before the curve keeps the entry it was played with, so its command log replays)
//   curveTrainers(zone, entry, list, feat, scale)  -> the stage's trainers, at the CURVE's `levels` when it sets them (scale = story.js scaleTrainers)
//
// Measured with the scripted player (tools/pokemonTactics_difficulty_test.mjs) through the whole Johto campaign, three starters x run seeds. Every
// number here is a site choice, documented with the measurement in RULES.md. Pure ES module; NOTHING ROM-DERIVED IS WRITTEN HERE (stage ids and
// level numbers only).

export const CURVE = Object.freeze({
  johto: Object.freeze({
    cherrygrove: Object.freeze({ levels: [4, 4] }),     // the rival's starter at L4 (ROM: L5) against yours at L5: the prologue is won by any starter
    route30: Object.freeze({ foeCap: 3, levels: [4, 4], ai: [null, 'hold'],   // 3 foes (was 4) at L4 (ROM L2-5), the second trainer HOLDS: a lone starter (all a run has here) takes them as the ROM does, a few at a time
      act: { levels: [2, 3] } }),   // under 'act' (counters + follow-ups): L2-3, the ROM's own low end -- at L3-4 a lone Chikorita / Totodile lost 4 of 4 (difficulty test, v1 merge)
    route31: Object.freeze({ act: { levels: [2, 3] } }),  // under 'act': the trainer at L2-3 (its two wild Pokemon stay) -- at ROM levels Totodile L6 + its L3 recruit fell on turn 6 of SURVIVE 6, 4 of 4
    sprout2: Object.freeze({ levels: [5, 6] }),         // ROM L5-7 -> L5-6
    sprout3: Object.freeze({ levels: [7, 9] }),         // ROM L8-10 -> L7-9 (Li's at L9): recruits join at their trainers' levels, below the starter
  }),
  'kanto-uv': Object.freeze({
    'route22-rival': Object.freeze({ since: 'curve2', levels: [4, 4], act: { levels: [1, 1] } }),   // (v2 + v1 merge) under 'act' L2: at L4 4/12 first tries, at L3 6/12 (Bulbasaur and Charmander lose to the CHARGING rival's counters), at L2 10/12, same driver, same 12 runs. [v2] the rival's Pidgey and starter at L4 (ROM: L9) against a lone starter at ~L6 -- the stage now comes right after the lab (Route 22, before the forest), and at L5 Pidgey's Sand-Attack walls a lone starter (measured: L9 0/12, L5 0/12, L4 11/12 first tries, 3 starters x seeds 1-4)
    // (the full merge) under the full merge's rules (+ ballblock, carry, genes, held, meet, rout, sexp, struggle, win) L2 measured 9/12 first tries (Bulbasaur won
    // 1 of 4: a 1-HP foe retreats out of reach until TIME UP); at L1 12/12, same driver (tools/pokemonTactics_difficulty_test.mjs). New with the full merge ('curve2'): no saved battle has it.
  }),
});

const on = (feat) => Array.isArray(feat) && feat.indexOf('curve') >= 0;
// (integrated v1) a patch may carry `act`: its overrides under the rules feature 'act' (act-then-move, rules_features.js). The curve was measured under
// the rules before 'act'; a battle whose feat list lacks 'act' (every save from before) keeps the patch it was played with, so its command log replays.
// (the full merge) a patch may carry `since`: the rule feature it came with. A battle whose feat list lacks it (saved before the patch existed) is
// built without the patch, so its command log replays (v1.0.6 saved the Route 22 rival at the ROM's levels).
const patchOf = (zone, entry, feat) => {
  const p0 = (CURVE[zone] && entry && CURVE[zone][entry.id]) || null;
  const p = p0 && p0.since && !(Array.isArray(feat) && feat.indexOf(p0.since) >= 0) ? null : p0;
  return p && p.act && Array.isArray(feat) && feat.indexOf('act') >= 0 ? { ...p, ...p.act } : p;
};

export function curveEntry(zone, entry, feat) {
  const p = on(feat) ? patchOf(zone, entry, feat) : null;
  if (!p) return entry;
  const out = { ...entry };
  for (const k of ['foeCap', 'extraWild', 'turnLimit', 'levels']) if (p[k] !== undefined) out[k] = Array.isArray(p[k]) ? p[k].slice() : p[k];
  if (Array.isArray(p.ai)) out.trainers = entry.trainers.map((t, i) => (p.ai[i] ? { ...t, ai: p.ai[i] } : t));
  return out;
}

/** `list` = story.js stages[i].trainers(starter) (already at the manifest's own `levels`, if any). With the curve's `levels`, the ROM trainers are
 *  scaled from their ROM levels (romLevel / romSpecies when the manifest scaled them first). */
export function curveTrainers(zone, entry, list, feat, scale) {
  const p = on(feat) ? patchOf(zone, entry, feat) : null;
  if (!p || !p.levels) return list;
  const rom = list.map((x) => ({ ...x.trainer, party: x.trainer.party.map((m) => (m.romLevel ? { ...m, level: m.romLevel, species: m.romSpecies } : m)) }));
  const tr = scale(rom, p.levels);
  return list.map((x, i) => ({ ...x, trainer: tr[i] }));
}
