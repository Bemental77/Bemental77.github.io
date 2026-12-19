// pokemonTactics/js/versus_game.js -- one VERSUS stage from the ROM: a stage map (the quick battle's Violet Gym or a campaign stage), the two squads at
// opposite anchors (the host at the map's entry warp, the guest at its trainer), the state machine (model.js with env.me / env.versus) and the renderer.
//
//   const maps = versusMaps(G)                      // [{ id, name, load() -> stage }]  G = campaign_game.js buildCampaignGame(...)
//   const g = buildVersusStage(G.kit, { stage, teams, names, me })
//   g.tactics, g.screen, g.units, g.replay(seed, commands) -> { hash, state, events }
//
// Pure ES module: no DOM, no clock, no storage. NOTHING ROM-DERIVED IS WRITTEN HERE.

import { typeEffectiveness } from '../../pokemonarena/js/tables.js';
import { loadStage, loadCampaignStage } from './field.js';
import { createTactics } from './model.js';
import { createScreen } from './screen.js';
import { replay, RULE_FEATURES } from './sim.js';   // [rules:features]
import { versusUnits, modeObjective } from './versus_rules.js';
import { word } from './words.js';

/** The maps a host can pick: the quick battle's stage (Violet Gym), then every campaign stage, in story order. */
export function versusMaps(G) {
  const out = [{ id: G.quick.entry.id, name: word('stageName'), load: () => G.quick.stage }];
  for (const s of G.story.stages) out.push({ id: s.id, name: s.name, load: () => loadCampaignStage(G.kit.world, s.entry) });
  // two stages can share a ROM map name (Sprout Tower): those rows carry their order, 'SPROUT TOWER 1' / 'SPROUT TOWER 2' (the ROM name and a number)
  const count = {}, seen = {};
  for (const m of out) count[m.name] = (count[m.name] || 0) + 1;
  for (const m of out) if (count[m.name] > 1) { seen[m.name] = (seen[m.name] || 0) + 1; m.name = m.name + ' ' + seen[m.name]; }
  return out;
}
export { loadStage };

export function buildVersusStage(kit, { stage, teams, names, me, mode = 'rout', cpu = false }) {   // [vsmodes] mode: versus_rules.js VS_MODES; cpu: PRACTICE (side 1 is the game's AI, no link)
  const { pack, ui, world, art, combat, text } = kit;
  const units = versusUnits(pack, teams);
  const objective = modeObjective(mode, stage, units);   // [vsmodes] null for BATTLE (rout)
  const uniq = (xs) => [...new Set(xs)];
  const env = {
    stage: { w: stage.raw.w, h: stage.raw.h, raw: stage.raw, anchors: { 0: stage.anchors[0], 1: stage.anchors[1] } },
    units, combat,
    speciesName: (id) => pack.species[id].name,
    moveName: (id) => pack.moves[id].name, moveKey: (id) => pack.moves[id].name,   // [cx:env] (moveKey: charge.js' first-turn line)
    moveType: (id) => pack.moves[id].type,
    speciesTypes: (id) => uniq(pack.species[id].types),
    eff: (moveId, unit) => {
      const t = pack.moves[moveId].type;
      let m = 0x1000;
      for (const d of uniq(pack.species[unit.species].types)) m = Math.floor((m * typeEffectiveness(pack, t, d)) / 0x1000);
      return m;
    },
    msg: (key, roles) => text.compose(key, roles),
    foeName: names[1 - me],
    measure: (font, s) => ui.measure(font, s),
    msgPx: ui.R.msg.w - 4,
    me: cpu ? 0 : me, versus: !cpu,
    objective,                                            // [vsmodes]
  };
  const tactics = createTactics(env);
  const screen = createScreen({ ui, world, art, stage });
  return {
    stage, units, env, tactics, screen, objective, mode,
    replay: (seed, commands) => replay({ seed, raw: stage.raw, anchors: env.stage.anchors, units, commands, objective /* [vsmodes] */, feat: RULE_FEATURES /* [rules:features] both peers play this build's features (the hello refuses others) */ }, combat),
  };
}
