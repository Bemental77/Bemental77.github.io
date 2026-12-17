// pokemonTactics/js/mapx_stage.js -- what a STORY stage's manifest entry adds for the map systems (Track C, rule feature 'mapx'), all optional:
//   fog         { sight }   FOG OF WAR on this stage (fog.js); sight = how many steps a unit sees (default fog.js SIGHT = 3). Each unit's own bonus,
//                           unit.eye: +1 for a Dark or Ghost type (they see in the dark), +1 for base Speed >= 100 (a quick scout) -- site choices
//   reinforce   [{ turn, warp | at, wild | trainer }]   REINFORCEMENT WAVES (waves.js): on the ENEMY phase of `turn` the wave appears at the
//               ROM warp `warp` of the stage's map (its index in the map's warp events) or at map cell `at: [x, y]` (the map's edge where a route
//               runs on); `wild: n` = n wild Pokemon drawn from the ROM's land table of the stage's node (world.js drawWild, on a fixed seed of
//               the stage id and the wave index, so the same stage always sends the same ones); `trainer: k` = the stage's own ROM trainer k
//               (its ROM party) does not stand on the map at the start: it walks in with that wave. Reinforcements CHARGE (ai_tags.js extra).
//
//   waveWild(entry, region, stageIdx)                         -> [[{ species, level }] per wave] (empty lists for trainer waves)
//   eyeOf(pack, species)                                      -> the sight bonus (0, 1 or 2)
//   applyMapx(pack, world, { entry, stage, units, trainers, wild })  -> { units, fog, waves, late: [trainer k ...] }
//                                                              (units: the starting ones, a wave trainer's taken out; waves: [{ turn, cell, units }])
// Pure ES module. NOTHING ROM-DERIVED IS WRITTEN HERE: species, levels, parties and warp cells are decoded from the ROM when called.

import { wildUnits } from './units.js';
import { drawWild, nodeOfStage } from './world.js';
import { fnv1a } from './sim.js';
import { nearCell } from './win.js';   // [win:stage]

const typeIdOf = (pack, name) => { const t = pack.types.find((x) => x && x.name === name); return t ? t.id : -1; };
export function eyeOf(pack, species) {
  const sp = pack.species[species];
  if (!sp) return 0;
  const dark = typeIdOf(pack, 'Dark'), ghost = typeIdOf(pack, 'Ghost');
  return (sp.types.includes(dark) || sp.types.includes(ghost) ? 1 : 0) + (sp.baseStats && sp.baseStats.spe >= 100 ? 1 : 0);
}

export function waveWild(entry, region, stageIdx) {
  const list = Array.isArray(entry.reinforce) ? entry.reinforce : [];
  if (!list.length || !region) return [];
  const node = region.nodes[nodeOfStage(region, stageIdx)];
  return list.map((w, i) => {
    const n = w.wild | 0;
    if (!(n > 0)) return [];
    if (!node || !node.wild) throw new Error('stage ' + entry.id + ': wave ' + i + ' wants wild Pokemon but its node has no ROM land table');
    return drawWild(node.wild, parseInt(fnv1a('wave:' + entry.id + ':' + i), 16) >>> 0, n).foes.map((f) => ({ species: f.species, level: f.level }));
  });
}

export function applyMapx(pack, world, { entry, stage, units, trainers = [], wild = [] }) {
  const out = { units: units.slice(), fog: null, waves: null, late: [] };
  const R = stage.rect, W = R.w;
  const cellOf = (mx, my, what) => {
    const x = mx - R.x, y = my - R.y;
    if (stage.win && Number.isInteger(x) && Number.isInteger(y)) return nearCell(stage, x, y);   // [win:stage] a cut stage: a door outside the window -> its edge
    if (!(Number.isInteger(x) && Number.isInteger(y)) || x < 0 || y < 0 || x >= R.w || y >= R.h) throw new Error('stage ' + entry.id + ': ' + what + ' (' + mx + ',' + my + ') is outside the rect');
    return y * W + x;
  };
  const list = Array.isArray(entry.reinforce) ? entry.reinforce : [];
  if (list.length) {
    const map = world.map(entry.map.group, entry.map.num);
    let next = Math.max(-1, ...out.units.filter((u) => u.side === 1).map((u) => u.slot | 0)) + 1;
    out.waves = list.map((w, i) => {
      let cell;
      if (Number.isInteger(w.warp)) { const wp = map.events.warps[w.warp]; if (!wp) throw new Error('stage ' + entry.id + ': wave ' + i + ': no warp ' + w.warp); cell = cellOf(wp.x, wp.y, 'warp ' + w.warp); }
      else if (Array.isArray(w.at)) cell = cellOf(w.at[0], w.at[1], 'wave cell');
      else throw new Error('stage ' + entry.id + ': wave ' + i + ' has no warp or at');
      let us = [];
      if (Number.isInteger(w.trainer)) {
        const k = w.trainer;
        if (entry.objective && entry.objective.kind === 'boss' && (entry.objective.trainer | 0) === k) throw new Error('stage ' + entry.id + ': the boss trainer cannot come as a wave');
        us = out.units.filter((u) => u.side === 1 && (u.trainer | 0) === k && !u.extra);
        if (!us.length) throw new Error('stage ' + entry.id + ': wave ' + i + ': trainer ' + k + ' has no units');
        out.units = out.units.filter((u) => !us.includes(u));
        us = us.map((u) => ({ ...u, extra: true, anchor: cell }));
        out.late.push(k);
      } else {
        us = wildUnits(pack, wild[i] || [], cell).map((u) => { const s = next++; return { ...u, slot: s, id: 'F' + s, trainer: trainers.length, extra: true }; });
      }
      return { turn: Math.max(1, w.turn | 0), cell, units: us };
    });
  }
  if (entry.fog) {
    out.fog = { sight: Number.isInteger(entry.fog.sight) && entry.fog.sight > 0 ? entry.fog.sight : 3 };
    const eye = (u) => { const e = eyeOf(pack, u.species); return e > 0 ? { ...u, eye: e } : u; };
    out.units = out.units.map(eye);
    if (out.waves) out.waves = out.waves.map((w) => ({ ...w, units: w.units.map(eye) }));
  }
  return out;
}
