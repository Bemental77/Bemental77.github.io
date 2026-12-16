// pokemonTactics/js/campaign_game.js -- wires the whole single-player game from the ROM: the shared ROM kit, the story (story.js), the quick battle
// (game.js buildGame, stage.manifest.json), every campaign stage on demand (game.js buildCampaignStage), the campaign state machine (campaign.js)
// and its renderer (campaign_screen.js). Used by boot.js (the page) and by the tests (Node), so both run the SAME game.
//
//   const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest });
//   G.C (campaign.js), G.render(c) -> { width, height, rgba }, G.stage(c) -> { game, model } | null, G.story, G.kit, G.quick, G.region (world.js),
//   G.saveWorld (progress.js decodeSave's world argument), G.looks (trainer.js trainerOptions)
//   G.regions[id] = { id, story, region, stageGame, wildGame } for every zone that loads, G.order (their ids), G.regionErrors (the ones that did not);
//   G.story / G.region / G.stageGame / G.wildGame are the first zone's (Johto)
//   G.press(c, a) / G.pointer(c, ev) / G.type(c, input) / G.tick(c) -> { model, effects }: C's, with THE TEXT ENTRY in front of it: a nameEntry effect
//   opens the Arena's own text entry (textentry.js, charset 'name', at most NAME_MAX letters); while it is open every input goes to it, and its OK hands
//   the name to C.setName. G.entry() is its view (null when closed). G.render(c) draws it over the picture.
//
// Pure ES module: no DOM, no clock, no storage. NOTHING ROM-DERIVED IS WRITTEN HERE.

import { buildKit, buildGame, buildCampaignStage, buildWildStage } from './game.js';
import { loadStory, regionIds } from './story.js';
import { loadRegion } from './world.js';
import { memberUnits } from './units.js';
import { createCampaign } from './campaign.js';
import { createCampaignScreen } from './campaign_screen.js';
import { trainerOptions, NAME_MAX } from './trainer.js';
import { word } from './words.js';
import { createEntrySlot } from '../../pokemonarena/js/textentry.js';

export function buildCampaignGame({ rom, manifest, storyManifest, textManifest = null, kit: kit0 = null }) {
  const kit = kit0 || buildKit({ rom, textManifest });
  const quick = buildGame({ rom, manifest, kit });
  // THE ZONES: every region of the story manifest that LOADS (its story and its world from the ROM); one that throws is left out (regionErrors), never
  // offered. The first region of the manifest's order must load (it is the game as it was before the zones: G.story / G.region are its).
  const regions = {}, order = [], regionErrors = {};
  for (const id of regionIds(storyManifest)) {
    try {
      const st = loadStory(rom, kit.pack, kit.world, storyManifest, id);
      for (const stg of st.stages) for (const s0 of st.starters) stg.trainers(s0.species);     // every stage's ROM trainers and lines read now: a zone that does not load is not offered
      const rg = loadRegion(rom, kit.world, storyManifest, st);
      regions[id] = {
        id, story: st, region: rg,
        stageGame: (i, starter, members, bag = null) => buildCampaignStage(kit, { entry: st.stages[i].entry, trainers: st.stages[i].trainers(starter), members, bag }),
        wildGame: (nodeIdx, foes, members, bag = null) => buildWildStage(kit, { field: rg.nodes[nodeIdx].field, foes, members, bag }),
      };
      order.push(id);
    } catch (e) { if (!order.length) throw e; regionErrors[id] = String((e && e.message) || e); }
  }
  const story = regions[order[0]].story, region = regions[order[0]].region;
  const stageGame = regions[order[0]].stageGame, wildGame = regions[order[0]].wildGame;
  const statsMemo = new Map();
  const stats = (m) => {
    const k = m.species + ':' + m.level;
    let u = statsMemo.get(k);
    if (!u) { const x = memberUnits(kit.pack, [{ species: m.species, level: m.level, exp: 0 }])[0]; u = { maxHp: x.maxHp, stats: x.stats, moves: x.moves.map((mv) => ({ id: mv.id, pp: mv.pp, maxPp: mv.maxPp })) }; statsMemo.set(k, u); }
    return u;
  };
  const looks = trainerOptions(rom || kit.rom, kit.world);
  const C = createCampaign({ story, pack: kit.pack, quick, stageGame, region, wildGame, regions, order, stats, looks, items: kit.items, measure: (font, s) => kit.ui.measure(font, s), msgPx: kit.ui.R.msg.w - 4, msg: (k, r) => kit.text.compose(k, r) });
  const screen = createCampaignScreen({ ui: kit.ui, titleScreen: quick.screen, world: kit.world, region, regions, items: kit.items });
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
  const tick = (c) => C.tick(c);
  const render = (c) => { const s = C.stage(c); return screen.render(C.view(c), s ? s.game.screen : null, slot.view()); };
  /** Every string drawn by the campaign's own screens and the stage screens used so far. */
  const said = (c) => { const s = C.stage(c); return [...screen.said(), ...quick.screen.said(), ...(s && s.game !== quick ? s.game.screen.said() : [])]; };
  /** progress.js decodeSave's world argument: the node ids, the start, each stage's node, which nodes hold wild battles. */
  //  (zones) saveWorld.regions[id] is the same for each region, with its story length; saveWorld itself is the first region's (older callers)
  const worldOf = (id) => { const rg = regions[id].region; return { ids: rg.nodes.map((n) => n.id), start: rg.nodes[rg.start].id, nodeOfStage: (i) => rg.nodes[C.nodeOfStage(i, id)].id, wild: (nid) => rg.nodes.some((n) => n.id === nid && !!n.wild && !!n.field), storyLen: regions[id].story.stages.length }; };
  const saveWorld = { ...worldOf(order[0]), order: order.slice(), regions: Object.fromEntries(order.map((id) => [id, worldOf(id)])) };
  return { kit, quick, story, region, regions, order, regionErrors, stageGame, wildGame, stats, saveWorld, C, screen, render, said, looks, press, pointer, type, tick, entry: () => slot.view(), closeEntry: () => slot.close() };
}
