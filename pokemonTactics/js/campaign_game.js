// pokemonTactics/js/campaign_game.js -- wires the whole single-player game from the ROM: the shared ROM kit, the story (story.js), the quick battle
// (game.js buildGame, stage.manifest.json), every campaign stage on demand (game.js buildCampaignStage), the campaign state machine (campaign.js)
// and its renderer (campaign_screen.js). Used by boot.js (the page) and by the tests (Node), so both run the SAME game.
//
//   const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest });
//   G.C (campaign.js), G.render(c) -> { width, height, rgba }, G.stage(c) -> { game, model } | null, G.story, G.kit, G.quick
//
// Pure ES module: no DOM, no clock, no storage. NOTHING ROM-DERIVED IS WRITTEN HERE.

import { buildKit, buildGame, buildCampaignStage } from './game.js';
import { loadStory } from './story.js';
import { createCampaign } from './campaign.js';
import { createCampaignScreen } from './campaign_screen.js';

export function buildCampaignGame({ rom, manifest, storyManifest, textManifest = null, kit: kit0 = null }) {
  const kit = kit0 || buildKit({ rom, textManifest });
  const quick = buildGame({ rom, manifest, kit });
  const story = loadStory(rom, kit.pack, kit.world, storyManifest);
  const stageGame = (i, starter, members, bag = null) => buildCampaignStage(kit, { entry: story.stages[i].entry, trainers: story.stages[i].trainers(starter), members, bag });
  const C = createCampaign({ story, pack: kit.pack, quick, stageGame, items: kit.items, measure: (font, s) => kit.ui.measure(font, s), msgPx: kit.ui.R.msg.w - 4, msg: (k, r) => kit.text.compose(k, r) });
  const screen = createCampaignScreen({ ui: kit.ui, titleScreen: quick.screen, items: kit.items });
  const render = (c) => { const s = C.stage(c); return screen.render(C.view(c), s ? s.game.screen : null); };
  /** Every string drawn by the campaign's own screens and the stage screens used so far. */
  const said = (c) => { const s = C.stage(c); return [...screen.said(), ...quick.screen.said(), ...(s && s.game !== quick ? s.game.screen.said() : [])]; };
  return { kit, quick, story, stageGame, C, screen, render, said };
}
