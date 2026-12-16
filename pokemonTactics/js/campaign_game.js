// pokemonTactics/js/campaign_game.js -- wires the whole single-player game from the ROM: the shared ROM kit, the story (story.js), the quick battle
// (game.js buildGame, stage.manifest.json), every campaign stage on demand (game.js buildCampaignStage), the campaign state machine (campaign.js)
// and its renderer (campaign_screen.js). Used by boot.js (the page) and by the tests (Node), so both run the SAME game.
//
//   const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest });
//   G.C (campaign.js), G.render(c) -> { width, height, rgba }, G.stage(c) -> { game, model } | null, G.story, G.kit, G.quick, G.region (world.js),
//   G.saveWorld (progress.js decodeSave's world argument)
//
// Pure ES module: no DOM, no clock, no storage. NOTHING ROM-DERIVED IS WRITTEN HERE.

import { buildKit, buildGame, buildCampaignStage, buildWildStage } from './game.js';
import { loadStory } from './story.js';
import { loadRegion } from './world.js';
import { memberUnits } from './units.js';
import { createCampaign } from './campaign.js';
import { createCampaignScreen } from './campaign_screen.js';

export function buildCampaignGame({ rom, manifest, storyManifest, textManifest = null, kit: kit0 = null }) {
  const kit = kit0 || buildKit({ rom, textManifest });
  const quick = buildGame({ rom, manifest, kit });
  const story = loadStory(rom, kit.pack, kit.world, storyManifest);
  const region = loadRegion(rom, kit.world, storyManifest, story);
  const stageGame = (i, starter, members, bag = null) => buildCampaignStage(kit, { entry: story.stages[i].entry, trainers: story.stages[i].trainers(starter), members, bag });
  const wildGame = (nodeIdx, foes, members, bag = null) => buildWildStage(kit, { field: region.nodes[nodeIdx].field, foes, members, bag });
  const statsMemo = new Map();
  const stats = (m) => {
    const k = m.species + ':' + m.level;
    let u = statsMemo.get(k);
    if (!u) { const x = memberUnits(kit.pack, [{ species: m.species, level: m.level, exp: 0 }])[0]; u = { maxHp: x.maxHp, stats: x.stats, moves: x.moves.map((mv) => ({ id: mv.id, pp: mv.pp, maxPp: mv.maxPp })) }; statsMemo.set(k, u); }
    return u;
  };
  const C = createCampaign({ story, pack: kit.pack, quick, stageGame, region, wildGame, stats, items: kit.items, measure: (font, s) => kit.ui.measure(font, s), msgPx: kit.ui.R.msg.w - 4, msg: (k, r) => kit.text.compose(k, r) });
  const screen = createCampaignScreen({ ui: kit.ui, titleScreen: quick.screen, world: kit.world, region, items: kit.items });
  const render = (c) => { const s = C.stage(c); return screen.render(C.view(c), s ? s.game.screen : null); };
  /** Every string drawn by the campaign's own screens and the stage screens used so far. */
  const said = (c) => { const s = C.stage(c); return [...screen.said(), ...quick.screen.said(), ...(s && s.game !== quick ? s.game.screen.said() : [])]; };
  /** progress.js decodeSave's world argument: the node ids, the start, each stage's node, which nodes hold wild battles. */
  const saveWorld = { ids: region.nodes.map((n) => n.id), start: region.nodes[region.start].id, nodeOfStage: (i) => region.nodes[C.nodeOfStage(i)].id, wild: (id) => region.nodes.some((n) => n.id === id && !!n.wild && !!n.field) };
  return { kit, quick, story, region, stageGame, wildGame, stats, saveWorld, C, screen, render, said };
}
