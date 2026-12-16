// pokemonTactics/js/campaign_game.js -- wires the whole single-player game from the ROM: the shared ROM kit, the story (story.js), the quick battle
// (game.js buildGame, stage.manifest.json), every campaign stage on demand (game.js buildCampaignStage), the campaign state machine (campaign.js)
// and its renderer (campaign_screen.js). Used by boot.js (the page) and by the tests (Node), so both run the SAME game.
//
//   const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest });
//   G.C (campaign.js), G.render(c) -> { width, height, rgba }, G.stage(c) -> { game, model } | null, G.story, G.kit, G.quick, G.region (world.js),
//   G.saveWorld (progress.js decodeSave's world argument), G.looks (trainer.js trainerOptions)
//   G.press(c, a) / G.pointer(c, ev) / G.type(c, input) / G.tick(c) -> { model, effects }: C's, with THE TEXT ENTRY in front of it: a nameEntry effect
//   opens the Arena's own text entry (textentry.js, charset 'name', at most NAME_MAX letters); while it is open every input goes to it, and its OK hands
//   the name to C.setName. G.entry() is its view (null when closed). G.render(c) draws it over the picture.
//
// Pure ES module: no DOM, no clock, no storage. NOTHING ROM-DERIVED IS WRITTEN HERE.

import { buildKit, buildGame, buildCampaignStage, buildWildStage } from './game.js';
import { loadStory } from './story.js';
import { loadRegion } from './world.js';
import { memberUnits } from './units.js';
import { createCampaign } from './campaign.js';
import { createCampaignScreen } from './campaign_screen.js';
import { trainerOptions, NAME_MAX } from './trainer.js';
import { word } from './words.js';
import { createEntrySlot } from '../../pokemonarena/js/textentry.js';
// [genre:stage] begin
import { extraFoes } from './genre_stage.js';
// [genre:stage] end

export function buildCampaignGame({ rom, manifest, storyManifest, textManifest = null, kit: kit0 = null }) {
  const kit = kit0 || buildKit({ rom, textManifest });
  const quick = buildGame({ rom, manifest, kit });
  const story = loadStory(rom, kit.pack, kit.world, storyManifest);
  const region = loadRegion(rom, kit.world, storyManifest, story);
  const stageGame = (i, starter, members, bag = null, plain = false) => buildCampaignStage(kit, { entry: story.stages[i].entry, trainers: story.stages[i].trainers(starter), members, bag, extra: plain ? [] : extraFoes(story.stages[i].entry, region, i), plain /* [genre:stage] */ });
  const wildGame = (nodeIdx, foes, members, bag = null) => buildWildStage(kit, { field: region.nodes[nodeIdx].field, foes, members, bag });
  const statsMemo = new Map();
  const stats = (m) => {
    const k = m.species + ':' + m.level;
    let u = statsMemo.get(k);
    if (!u) { const x = memberUnits(kit.pack, [{ species: m.species, level: m.level, exp: 0 }])[0]; u = { maxHp: x.maxHp, stats: x.stats, moves: x.moves.map((mv) => ({ id: mv.id, pp: mv.pp, maxPp: mv.maxPp })) }; statsMemo.set(k, u); }
    return u;
  };
  const looks = trainerOptions(rom || kit.rom, kit.world);
  const C = createCampaign({ story, pack: kit.pack, quick, stageGame, region, wildGame, stats, looks, items: kit.items, measure: (font, s) => kit.ui.measure(font, s), msgPx: kit.ui.R.msg.w - 4, msg: (k, r) => kit.text.compose(k, r) });
  const screen = createCampaignScreen({ ui: kit.ui, titleScreen: quick.screen, world: kit.world, region, items: kit.items });
  const slot = createEntrySlot();
  let done = null;
  function opened(r) {
    for (const e of r.effects || []) if (e.type === 'nameEntry') {
      slot.open({ id: 'name', title: word('yourName'), value: e.value || '', max: NAME_MAX, charset: 'name' }, (res) => { done = { res, thenSave: !!e.thenSave }; return []; });
    }
    return r;
  }
  function viaEntry(c, fn) {
    fn();
    if (!done) return { model: c, effects: [] };
    const d = done; done = null;
    if (!d.res.ok) return { model: c, effects: [{ type: 'nameCancel' }] };
    const r = C.setName(c, d.res.value, d.thenSave);
    return { model: r.model, effects: [{ type: 'nameDone', value: d.res.value }, ...r.effects] };
  }
  const press = (c, a) => (slot.isOpen() ? viaEntry(c, () => slot.press(a)) : opened(C.press(c, a)));
  const pointer = (c, ev) => (slot.isOpen() ? viaEntry(c, () => slot.pointer(ev)) : opened(C.pointer(c, ev)));
  const type = (c, input) => (slot.isOpen() ? viaEntry(c, () => slot.type(input)) : { model: c, effects: [] });
  const tick = (c, held = null) => C.tick(c, held);   // [genre:core] the held keys (boot.js)
  const render = (c) => { const s = C.stage(c); return screen.render(C.view(c), s ? s.game.screen : null, slot.view()); };
  /** Every string drawn by the campaign's own screens and the stage screens used so far. */
  const said = (c) => { const s = C.stage(c); return [...screen.said(), ...quick.screen.said(), ...(s && s.game !== quick ? s.game.screen.said() : [])]; };
  /** progress.js decodeSave's world argument: the node ids, the start, each stage's node, which nodes hold wild battles. */
  const saveWorld = { ids: region.nodes.map((n) => n.id), start: region.nodes[region.start].id, nodeOfStage: (i) => region.nodes[C.nodeOfStage(i)].id, wild: (id) => region.nodes.some((n) => n.id === id && !!n.wild && !!n.field) };
  return { kit, quick, story, region, stageGame, wildGame, stats, saveWorld, C, screen, render, said, looks, press, pointer, type, tick, entry: () => slot.view(), closeEntry: () => slot.close() };
}
