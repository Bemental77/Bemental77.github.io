// pokemonTactics/js/genre_stage.js -- what a STORY stage's manifest entry adds for the tactics-genre layer (story.manifest.json, all optional):
//   objective   { kind: 'boss', trainer: k } | { kind: 'survive', turns } | { kind: 'seize' | 'defend', cell: [x, y] (MAP cells, as the nodes' field coords), turns? }   (objective.js)
//   turnLimit   whole turns before TIME UP (default objective.js TURN_LIMIT)
//   foeCap      at most this many foe units (the first ones, in trainer then party order)
//   extraWild   this many WILD Pokemon added from the ROM's land table of the stage's node (world.js drawWild, on a fixed seed of the stage id, so the
//               same stage always holds the same ones and a saved battle replays exactly); they CHARGE (ai_tags.js)
//   trainers[i].ai   'charge' | 'hold' | 'zone' | 'guard' | 'boss' (ai_tags.js); default 'zone' for a story trainer
//
//   extraFoes(entry, region, stageIdx)                                   -> [{ species, level }] (world.js drawWild) or []
//   applyStage(pack, { entry, trainers, units, stage, extra, feat })         -> { units, objective, aiTags, turnLimit, bossName }
// Pure ES module. NOTHING ROM-DERIVED IS WRITTEN HERE.

import { drawWild, nodeOfStage } from './world.js';
import { wildUnits } from './units.js';
import { resolve, specOf } from './objective.js';
import { fnv1a } from './sim.js';

export function extraFoes(entry, region, stageIdx) {
  const n = entry.extraWild | 0;
  if (!(n > 0) || !region) return [];
  const node = region.nodes[nodeOfStage(region, stageIdx)];
  if (!node || !node.wild) return [];
  return drawWild(node.wild, parseInt(fnv1a('extraWild:' + entry.id), 16) >>> 0, n).foes.map((f) => ({ species: f.species, level: f.level }));
}

export function applyStage(pack, { entry, trainers, units, stage, extra = [], feat = null }) {   // [blockers:rout] feat: the battle's rule features
  let out = units.slice();
  if (Number.isInteger(entry.foeCap) && entry.foeCap > 0) {
    let k = 0;
    out = out.filter((u) => u.side !== 1 || k++ < entry.foeCap);
  }
  if (extra.length) {
    const first = out.filter((u) => u.side === 1).length;
    const anchor = stage.trainerAnchors[0];
    for (const u of wildUnits(pack, extra, anchor)) { u.slot = first + (u.slot | 0); u.id = 'F' + u.slot; u.trainer = trainers.length; u.extra = true; out.push(u); }
  }
  const W = stage.raw.w;
  const spec = specOf(entry.objective || null, feat);   // [blockers:rout] a DEFEAT stage is a ROUT under the rule feature 'rout'
  const objective = resolve(spec, out, (x, y) => (y - stage.rect.y) * W + (x - stage.rect.x));
  const aiTags = { trainers: (entry.trainers || []).map((t) => t.ai || 'zone') };
  const bossTrainer = objective && objective.kind === 'boss' ? trainers[spec.trainer | 0] : null;
  return { units: out, objective, aiTags, turnLimit: Number.isInteger(entry.turnLimit) && entry.turnLimit > 0 ? entry.turnLimit : null, bossName: bossTrainer ? bossTrainer.trainer.name : null };
}
