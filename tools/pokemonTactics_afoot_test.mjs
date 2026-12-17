// tools/pokemonTactics_afoot_test.mjs -- [afoot] the rule feature 'afoot' (pokemonTactics/js/meet.js, RULES.md "Every foe can be met"):
// in every story stage of every zone, the parts included (Johto's Rockets and League, Kanto's later stages), a battle that is won by beating foes
// (ROUT, DEFEAT, SEIZE: not SURVIVE or HOLD THE MARK, which end by lasting the turns) opens so that every foe can be MET: a plain ground walker from
// your first tile can walk to a cell next to it, or the foe comes to you (a CHARGE or ZONE party that can walk to such a cell). Before the feature
// Lake of Rage (the far shores: a ground walker faces a Venusaur across the lake), Dragon's Den (the far islands) and the Victory Road rival (a cliff
// with no slope between you and a BOSS party that holds) had foes nobody could ever reach: the battle could not end until TIME UP.
// A battle saved before the feature (its features have no 'afoot') opens exactly as it did: only the stages that had such a foe open differently.
//
//   node tools/pokemonTactics_afoot_test.mjs
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('pokemonTactics afoot');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const P = await tmod('progress.js');
const { RULE_FEATURES } = await tmod('sim.js');
const { RULES_FEATURES } = await tmod('rules_features.js');
const { walkable } = await tmod('reach.js');
const TR = await tmod('terrain.js');
const NOA = RULE_FEATURES.filter((f) => f !== 'afoot');

c.ok(RULE_FEATURES.includes('afoot') && RULES_FEATURES.includes('afoot'), "'afoot' is a rule feature (sim.js and rules_features.js)");

// the stages that had a foe nobody could meet (before the feature): they, and only they, open differently
const FIXED = ['johto:lake-of-rage', 'johto:dragons-den', 'johto:victory-rival'];

const GROUND = { traits: {} };
function unmet(s, tags) {
  const t = s.terrain, W = t.w, H = t.h, mine = s.units.filter((u) => u.side === 0).sort((a, b) => a.slot - b.slot);
  const S = walkable(t, GROUND, mine[0].cell);
  const near = (cell) => { if (S[cell]) return true; for (const d of TR.DIRS) { const n = TR.neighbor(W, H, cell, d); if (n >= 0 && S[n]) return true; } return false; };
  return s.units.filter((f) => f.side === 1).filter((f) => {
    if (near(f.cell)) return false;
    const tag = !tags || f.extra || f.wild ? 'charge' : (tags.trainers && tags.trainers[f.trainer | 0]) || 'charge';
    if (tag !== 'charge' && tag !== 'zone') return true;
    const R = walkable(t, f, f.cell);
    for (let k = 0; k < R.length; k++) if (R[k] && near(k)) return false;
    return true;
  }).map((f) => f.id);
}

const moved = new Set(), rows = [];
for (const zone of ['johto', ZONE]) {
  const Z = G.regions[zone], pack = Z.pack || G.kit.pack, starter = Z.story.starters[0].species;
  const ground = [starter, 19, 27, 19, 27].filter((s) => pack.species[s]);
  Z.story.stages.forEach((st, i) => {
    const name = zone + ':' + st.id;
    for (const n of [1, 3, 5]) {
      const mem = ground.slice(0, n).map((s) => P.newMember(pack, s, 30));
      const gA = Z.stageGame(i, starter, mem, {}, false, RULE_FEATURES), gB = Z.stageGame(i, starter, mem, {}, false, NOA);
      const a = gA.replay(1, [], RULE_FEATURES).state, b = gB.replay(1, [], NOA).state;
      if (J(a.units.map((u) => [u.id, u.cell])) !== J(b.units.map((u) => [u.id, u.cell]))) moved.add(name);
      const kind = a.objective && a.objective.kind;
      if (kind === 'survive' || kind === 'defend') continue;
      const ua = unmet(a, gA.env.aiTags);
      if (ua.length) rows.push([name, n, ua]);
      if (FIXED.includes(name) && n === 5) c.ok(unmet(b, gB.env.aiTags).length > 0, name + ': before the feature a foe could not be met (the bug this fixes)');
    }
  });
}
c.eq(rows, [], 'every foe of every story stage won by beating foes can be met, with 1, 3 or 5 deployed (' + rows.length + ' not)');
c.eq([...moved].sort(), [...FIXED].sort(), "without 'afoot' (a battle saved before it) every stage opens as before; with it only the stages that had a foe nobody could meet open differently");
c.finish();
