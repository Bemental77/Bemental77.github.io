// pokemonTactics/js/game.js -- wires one stage together from the ROM: the pack, the world, the ROM art, the battle messages, the stage, the two
// sides, the combat, the state machine and the renderer. Used by boot.js (the page) and by the tests (Node), so both run the SAME game.
//
//   const g = buildGame({ rom, manifest, textManifest });     // rom: the verified SoulGold v1.1.1 bytes; manifest: stage.manifest.json;
//                                                             // textManifest: pokemonarena/text_manifest.json (or null: battle_text.js scans)
//   g.tactics (model.js), g.screen (screen.js), g.env, g.stage, g.trainer, g.units, g.combat, g.replay(seed, commands) -> { hash, state }
//
// Pure ES module: no DOM, no clock, no storage. NOTHING ROM-DERIVED IS WRITTEN HERE: everything below is decoded from `rom` when called.

import { loadPack, typeEffectiveness } from '../../pokemonarena/js/tables.js';
import { loadWorld } from '../../pokemonarena/js/world_rom.js';
import { createBattleUi } from '../../pokemonarena/js/battle_ui.js';
import { createArtKit } from '../../pokemonarena/js/editor_art.js';
import { loadBattleText } from '../../pokemonarena/js/battle_text.js';
import { loadStage, loadCampaignStage, loadFieldStage } from './field.js';
import { readTrainer } from './trainers_rom.js';
import { squadUnits, foeUnits, memberUnits, armyUnits } from './units.js';
import { WILD_IV } from './world.js';
import { createCombat } from './combat.js';
import { createTactics } from './model.js';
import { createScreen } from './screen.js';
import { replay } from './sim.js';
import { createItemKit } from './items.js';
// [genre:stage] begin
import { applyStage } from './genre_stage.js';
// [genre:stage] end
import { loadFrlgPack, createFrlgUi } from './rom_frlg.js';
import { loadFrlgWorld } from './world_frlg.js';
// [catch] begin
import { RULES_VERSION } from './sim.js';
import { ballIdOf, createBallArt, catchLines } from './catch_art.js';
/** A map the Dusk Ball counts as dark: the ROM map type UNDERGROUND (4: Mt. Moon), or INDOOR (8) on a dungeon node (Sprout Tower) -- RULES.md "Catching". */
export const darkMap = (mapType, dungeon) => mapType === 4 || (mapType === 8 && !!dungeon);
const mapTypeOf = (world, stage) => { try { return world.map(stage.map.group, stage.map.num).mapType | 0; } catch (_e) { return 0; } };
// [catch] end

/** The ROM pieces every stage shares (decoded once). */
export function buildKit({ rom, textManifest = null, pack = null, ui = null }) {
  const p = pack || loadPack(rom, { verify: 'header', dexText: false });
  const items = createItemKit(rom, p);           // (items track) ROM item names, descriptions, pockets, icons
  return { rom, pack: p, world: loadWorld(rom), ui: ui || createBattleUi(rom), art: createArtKit(rom), text: loadBattleText(rom, textManifest), items, combat: createCombat(p, { pocketOf: (id) => items.pocketOf(id), ballOf: (id) => ballIdOf(rom, id) /* [catch] */ }),
    balls: createBallArt(rom), catchText: catchLines(rom) /* [catch] SoulGold's in every zone */ };
}

/**
 * The kit of a zone on the SECOND ROM (Pokemon Ultra Violet, FireRed's layouts): its pack (rom_frlg.js loadFrlgPack: this ROM's species, moves,
 * learnsets, type chart, numbered as this ROM numbers them), its world (world_frlg.js), its Pokemon pictures (createFrlgUi over SoulGold's battle UI)
 * and a combat over that pack. The battle engine, the window art, the fonts, the battle messages and the items stay SoulGold's (kit.text / art /
 * items): RULES.md "Zones". One zone is one ROM: no unit of this kit is ever a SoulGold species.
 */
export function buildUvKit(kit, uv) {
  const pack = loadFrlgPack(uv, kit.pack);
  return { ...kit, rom: uv, sgRom: kit.rom, pack, world: loadFrlgWorld(uv, kit.world), ui: createFrlgUi(uv, kit.ui, pack), zoneRom: 'uv',
    combat: createCombat(pack, { pocketOf: (id) => kit.items.pocketOf(id), ballOf: (id) => ballIdOf(kit.rom, id) /* [catch] the bag is SoulGold's */ }) };
}
/** A ROM line with the player's name where FireRed's script names the player ({FD}{01}, rom_frlg.js frlgText's '{PLAYER}'). */
export const fillPlayer = (s, name) => (typeof s === 'string' ? s.split('{PLAYER}').join(name) : s);

function envFor(kit, stage, units, foeName, extra = {}) {
  const pack = kit.pack, text = kit.text, ui = kit.ui;
  const uniq = (xs) => [...new Set(xs)];
  return {
    stage: { w: stage.raw.w, h: stage.raw.h, raw: stage.raw, anchors: stage.anchors },
    units, combat: kit.combat,
    // (zones) a zone on the second ROM names its Pokemon and moves as that ROM does (label); `name` is the engine's key (SoulGold's spelling)
    speciesName: (id) => pack.species[id].label || pack.species[id].name,
    moveName: (id) => pack.moves[id].label || pack.moves[id].name,
    itemName: (id) => (pack.items[id] ? pack.items[id].name : ''),
    moveType: (id) => pack.moves[id].type,
    speciesTypes: (id) => uniq(pack.species[id].types),
    eff: (moveId, unit) => {
      const t = pack.moves[moveId].type;
      let m = 0x1000;
      for (const d of uniq(pack.species[unit.species].types)) m = Math.floor((m * typeEffectiveness(pack, t, d)) / 0x1000);
      return m;
    },
    msg: (key, roles) => text.compose(key, roles),
    itemName: (id) => (pack.items[id] ? pack.items[id].name : ''),       // (items track) ROM item names
    items: kit.items,
    catchText: kit.catchText,                                            // [catch] the ROM's catch lines
    rules: RULES_VERSION,                                                // [catch] the rules a new game is played under (a campaign battle passes its own)
    foeName,
    measure: (font, s) => ui.measure(font, s),
    msgPx: ui.R.msg.w - 4,
    ...extra,
  };
}

export function buildGame({ rom, manifest, textManifest = null, stageIndex = 0, pack: pack0 = null, ui: ui0 = null, kit: kit0 = null }) {
  const kit = kit0 || buildKit({ rom, textManifest, pack: pack0, ui: ui0 });
  const { pack, world, ui, art, text, combat } = kit;
  const entry = manifest.stages[stageIndex];
  const stage = loadStage(world, entry);
  const trainer = readTrainer(kit.rom, pack, stage.trainer);
  if (!trainer) throw new Error('stage ' + entry.id + ': trainer ' + stage.trainer + ' is not in the ROM');
  const units = [...squadUnits(pack, stage.squad), ...foeUnits(pack, trainer)];
  const env = envFor(kit, stage, units, trainer.className + ' ' + trainer.name);
  const tactics = createTactics(env);
  const screen = createScreen({ ui, world, art, stage, items: kit.items, balls: kit.balls /* [catch] */ });
  return {
    kit, pack, world, ui, art, text, entry, stage, trainer, units, combat, env, tactics, screen,
    /** sim.replay of this stage: the same seed and commands give the same hash in Node and in the browser. */
    replay: (seed, commands, rules = env.rules) => replay({ seed, raw: stage.raw, anchors: stage.anchors, units, commands, rules /* [catch] */ }, combat),
  };
}

/**
 * One CAMPAIGN stage: a story.js stage, its trainers for this run (story.stages[i].trainers(starter)) and the deployed members (progress.js).
 * The trainers' ROM intro lines are read at the start (the camera on each trainer in turn); the leader (the last trainer) is the one named in the
 * ROM's challenge and result lines.
 */
export function buildCampaignStage(kit, { entry, trainers, members, bag = null, extra = [], plain = false, rules = RULES_VERSION, dex = null, barred = null, dungeon = false }) {   // [genre:stage] plain: a battle saved before the genre rules [catch] (rules, dex, barred, dungeon)
  const { pack, world, ui, art, combat } = kit;
  const stage = loadCampaignStage(world, entry);
  // [genre:stage] begin -- the manifest's objective, AI tags, turn limit, foe cap and extra wild Pokemon (genre_stage.js)
  const raw0 = [...memberUnits(pack, members), ...armyUnits(pack, trainers.map((t) => t.trainer), stage.trainerAnchors)];
  const gx = plain ? { units: raw0, objective: null, aiTags: null, turnLimit: null, bossName: null, plain: true } : applyStage(pack, { entry, trainers, stage, extra, units: raw0 });   // (plain: the old unit list, so its command log replays)
  const units = gx.units;
  // [genre:stage] end
  const lead = trainers[trainers.length - 1].trainer;
  const intro = trainers.map((t, i) => ({ cell: stage.trainerAnchors[i], text: t.intro })).filter((x) => x.text);
  const env = envFor(kit, stage, units, lead.className + ' ' + lead.name, { intro, campaign: true, bag: bag ? { ...bag } : null, objective: gx.objective, aiTags: gx.aiTags, turnLimit: gx.turnLimit, bossName: gx.bossName, plain: !!gx.plain /* [genre:stage] */,
    rules: gx.plain ? 1 : rules, dex: dex ? dex.slice() : null, barred: barred ? barred.slice() : null, dark: darkMap(mapTypeOf(world, stage), dungeon) /* [catch] */ });
  const tactics = createTactics(env);
  const screen = createScreen({ ui, world, art, stage, items: kit.items, balls: kit.balls /* [catch] */ });
  return {
    kit, entry, stage, trainers, units, combat, env, tactics, screen, bag: env.bag,
    replay: (seed, commands) => replay({ seed, raw: stage.raw, anchors: stage.anchors, units, bag: env.bag, commands, objective: env.objective, plain: env.plain /* [genre:objective] */, rules: env.rules, dex: env.dex, barred: env.barred, dark: env.dark /* [catch] */ }, combat),
  };
}

/**
 * One WILD battle on the world map: a route node's field (world.js node.field), the wild Pokemon drawn from the ROM's land table (species + level;
 * IVs WILD_IV, nature 0, no item, the last four ROM level-up moves) and the deployed members. No trainer: no challenge line and no defeat line; the
 * ROM's result lines name the first wild Pokemon.
 */
export function buildWildStage(kit, { field, foes, members, bag = null, plain = false, rules = RULES_VERSION, dex = null, barred = null, dungeon = false }) {   // [genre:stage] plain: a battle saved before the genre rules [catch] (rules, dex, barred, dungeon)
  const { pack, world, ui, art, combat } = kit;
  const stage = loadFieldStage(world, field);
  const six = (v) => ({ hp: v, atk: v, def: v, spa: v, spd: v, spe: v });
  const wild = { party: foes.map((f) => ({ species: f.species, level: f.level, nature: 0, abilitySlot: 0, heldItem: 0, ev: six(0), iv: six(WILD_IV), moves: [] })) };
  const foeUnits = armyUnits(pack, [wild], stage.trainerAnchors);
  // (items track) a wild Pokemon may carry its species' ROM held item (common 50 % / rare 5 %), rolled by sim.createState on the stage seed
  for (const u of foeUnits) { const sp = pack.species[u.species]; u.wild = { common: sp && sp.heldItems ? sp.heldItems.common | 0 : 0, rare: sp && sp.heldItems ? sp.heldItems.rare | 0 : 0 }; }
  const units = [...memberUnits(pack, members), ...foeUnits];
  const env = envFor(kit, stage, units, (pack.species[foes[0].species].label || pack.species[foes[0].species].name), { intro: [], campaign: true, noChallenge: true, bag: bag ? { ...bag } : null, plain: !!plain /* [genre:stage] */,
    rules: plain ? 1 : rules, dex: dex ? dex.slice() : null, barred: barred ? barred.slice() : null, dark: darkMap(mapTypeOf(world, stage), dungeon) /* [catch] */ });
  const tactics = createTactics(env);
  const screen = createScreen({ ui, world, art, stage, items: kit.items, balls: kit.balls /* [catch] */ });
  return {
    kit, entry: { id: field.id }, stage, trainers: [], wild: foes.map((f) => ({ ...f })), units, combat, env, tactics, screen, bag: env.bag,
    replay: (seed, commands) => replay({ seed, raw: stage.raw, anchors: stage.anchors, units, bag: env.bag, commands, plain: env.plain /* [genre:stage] */, rules: env.rules, dex: env.dex, barred: env.barred, dark: env.dark /* [catch] */ }, combat),
  };
}
