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
import { loadStage } from './field.js';
import { readTrainer } from './trainers_rom.js';
import { squadUnits, foeUnits } from './units.js';
import { createCombat } from './combat.js';
import { createTactics } from './model.js';
import { createScreen } from './screen.js';
import { replay } from './sim.js';

export function buildGame({ rom, manifest, textManifest = null, stageIndex = 0, pack: pack0 = null, ui: ui0 = null }) {
  const pack = pack0 || loadPack(rom, { verify: 'header', dexText: false });
  const world = loadWorld(rom);
  const ui = ui0 || createBattleUi(rom);
  const art = createArtKit(rom);
  const text = loadBattleText(rom, textManifest);
  const entry = manifest.stages[stageIndex];
  const stage = loadStage(world, entry);
  const trainer = readTrainer(rom, pack, stage.trainer);
  if (!trainer) throw new Error('stage ' + entry.id + ': trainer ' + stage.trainer + ' is not in the ROM');
  const units = [...squadUnits(pack, stage.squad), ...foeUnits(pack, trainer)];
  const combat = createCombat(pack);
  const uniq = (xs) => [...new Set(xs)];
  const env = {
    stage: { w: stage.raw.w, h: stage.raw.h, raw: stage.raw, anchors: stage.anchors },
    units, combat,
    speciesName: (id) => pack.species[id].name,
    moveName: (id) => pack.moves[id].name,
    moveType: (id) => pack.moves[id].type,
    speciesTypes: (id) => uniq(pack.species[id].types),
    eff: (moveId, unit) => {
      const t = pack.moves[moveId].type;
      let m = 0x1000;
      for (const d of uniq(pack.species[unit.species].types)) m = Math.floor((m * typeEffectiveness(pack, t, d)) / 0x1000);
      return m;
    },
    msg: (key, roles) => text.compose(key, roles),
    foeName: trainer.className + ' ' + trainer.name,
    measure: (font, s) => ui.measure(font, s),
    msgPx: ui.R.msg.w - 4,
  };
  const tactics = createTactics(env);
  const screen = createScreen({ ui, world, art, stage });
  return {
    pack, world, ui, art, text, entry, stage, trainer, units, combat, env, tactics, screen,
    /** sim.replay of this stage: the same seed and commands give the same hash in Node and in the browser. */
    replay: (seed, commands) => replay({ seed, raw: stage.raw, anchors: stage.anchors, units, commands }, combat),
  };
}
