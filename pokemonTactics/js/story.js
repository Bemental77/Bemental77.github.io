// pokemonTactics/js/story.js -- THE CAMPAIGN'S STORY, READ FROM THE ROM (story.manifest.json holds only ids and offsets).
//
//   const story = loadStory(rom, pack, world, storyManifest, regionId = 'johto');   // schema 2: one story per region (the zones: Johto, Kanto)
//   regionIds(storyManifest) / regionManifest(storyManifest, id)   the zones in order / one zone as a schema-1 manifest
//   scaleTrainers(trainers, [lo, hi])   a stage's ROM trainers at scaled levels (site choice: Kanto's ROM trainers are lv 54-69)
//   story.starters                  [{ species, level }] the three Pokemon Elm's lab script shows (each checked: a showmonpic command at its offset)
//   story.rivalFor(starter)         the rival's trainer id for the starter the player chose (the ROM's three Cherrygrove trainerbattle commands)
//   story.stages[i]                 { id, entry, name (the ROM's map-section name), trainers(starter) -> [{ id, trainer, rival, intro, defeat }] }
//                                   (rival: true for the rival's battle -- his Pokemon never join the player)
//   story.trainerAt(tid, script)    (ow-sight) a ROM trainer outside the stages: { id, trainer, intro, defeat } from its trainerbattle at `script`
//   story.deploy                    how many units may be deployed (site choice)
//   romText(rom, addr)              a ROM script string -> the battle_text.js shape ('\n' a new line, '\\p' a new page)
//
// Kanto's stage order follows the FireRed / LeafGreen walkthrough (Pallet Town -> Route 1 -> Viridian City -> Route 2 -> Viridian Forest -> Pewter Gym
// -> Route 3 -> Mt. Moon -> Route 4 -> Cerulean Gym), with the trainers this ROM has on those maps.
// The Johto stage order follows the well-known walkthrough of the original game (New Bark Town -> Cherrygrove -> Route 30 -> Route 31 -> Violet City ->
// Sprout Tower -> Violet Gym). Each stage's map, trainers and lines are the ROM's: the trainers' intro / defeat lines are the pointers of the ROM's own
// trainerbattle command (opcode 0x5C: opponent u16 at +3, intro pointer at +5, defeat pointer at +9); a trainer whose battle has no intro pointer (the
// rival, the Elder, the leader) takes the message its script shows just before the battle (a loadword 0 command, opcode 0x0F 0x00, at `introAt`).
// A ZONE ON THE SECOND ROM (region.rom 'uv': Pokemon Ultra Violet, FireRed's layouts, rom_frlg.js) is read the same way through FireRed's formats:
// its starters are the three species Oak's lab script sets (a setvar 0x4002 command, opcode 0x16, at each `setvarAt`); its trainers and lines are
// FireRed's (readFrlgTrainer / frlgTrainerLines: the rival's name, {FD}{06}, is the rival trainer's ROM name; the player's, {FD}{01}, stays the
// token '{PLAYER}' for game.js to fill in); a trainer `{ id: 0, rival: key }` is the rival of region.rivals[key] for the run's starter (FireRed has
// one rival battle per meeting, each with three trainer ids).
// NOTHING ROM-DERIVED IS WRITTEN HERE: offsets and opcodes only. Pure ES module: no DOM, no clock, no storage.

import { decodeText } from '../../pokemonarena/js/charset.js';
import { readTrainer } from './trainers_rom.js';
import { readFrlgTrainer, frlgTrainerLines, OP as FROP } from './rom_frlg.js';
import { OPS_FRLG } from './script_ops_frlg.js';     // [story:doors]
import { doorCells } from './stage_doors.js';       // [story:doors]

export class StoryError extends Error { constructor(msg, code) { super(msg); this.name = 'StoryError'; this.code = code; } }

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ptrOf = (b, o) => { const p = u32(b, o); return p >= 0x08000000 && p - 0x08000000 < b.length ? p - 0x08000000 : -1; };
export const OP = Object.freeze({ trainerbattle: 0x5c, loadword: 0x0f, showmonpic: 0x75 });

/** The raw ROM string at `addr` (up to 0xFF, at most 1000 bytes), decoded. */
export function romString(rom, addr) {
  if (!(addr >= 0 && addr < rom.length)) return '';
  let e = addr; while (e < rom.length && rom[e] !== 0xff && e - addr < 1000) e++;
  return decodeText(rom.subarray(addr, e + 1));
}
/** A ROM script string in the battle-message shape: {FB} (wait for a button, new box) -> a new page, {FA} (scroll) -> a new line; a buffer reference
 *  ({FD} and its one-byte argument: a name the game fills in at run time) is left out; the ROM's glyph tokens ({PK}{MN} ...) stay. */
export function romText(rom, addr) {
  return romString(rom, addr).replace(/\{FB\}/g, '\\p').replace(/\{FA\}/g, '\n').replace(/\{F[CD]\}./g, '').replace(/\{F[0-9A-F]\}/g, '').trim();
}

/** The intro / defeat lines of trainer `tid`, from its trainerbattle command at `script` (and a loadword at `introAt` when the battle has no intro). */
export function trainerLines(rom, tid, script, introAt) {
  if (!(script > 0) || rom[script] !== OP.trainerbattle || u16(rom, script + 3) !== tid) throw new StoryError('no trainerbattle for trainer ' + tid + ' at ' + script, 'no-battle');
  const ip = ptrOf(rom, script + 5), dp = ptrOf(rom, script + 9);
  let intro = ip > 0 ? romText(rom, ip) : '';
  if (!intro && introAt > 0) {
    if (rom[introAt] !== OP.loadword || rom[introAt + 1] !== 0) throw new StoryError('no loadword at ' + introAt + ' (trainer ' + tid + ')', 'no-intro');
    const p = ptrOf(rom, introAt + 2);
    if (p > 0) intro = romText(rom, p);
  }
  return { intro, defeat: dp > 0 ? romText(rom, dp) : '' };
}

/** The ROM's map-section name (the town / route name the game shows on entering a map). */
export function sectionName(rom, sn, sec) {
  const k = sec - sn.first;           // the table is the region-map section table's name column, from section sn.first on; Kanto's sections (74-126)
  if (!(k >= -sn.first && k < 256)) return '';  // sit before it in the same table (the name pointer at +4 of each 8-byte entry)
  const p = ptrOf(rom, sn.offset + k * sn.stride);
  return p > 0 ? decodeText(rom.subarray(p, Math.min(rom.length, p + 40))).split('\n')[0].trim() : '';
}

/* ---- THE ZONES (story manifest schema 2): { schema: 2, version, deploy, sectionNames, order: [region ids], regions: { [id]: { starters, rival?,
 * stages, world } } }. A region's block with the shared keys is exactly a schema-1 manifest (regionManifest), so loadStory / loadRegion read every
 * region the way they read the one-region manifest. Schema 1 is still read: it is the one region 'johto'. */
export const DEFAULT_REGION = 'johto';
/** The region ids of a story manifest, in the manifest's order (schema 1: ['johto']). */
export function regionIds(sm) {
  if (sm && sm.schema === 1) return [DEFAULT_REGION];
  if (!sm || sm.schema !== 2 || !Array.isArray(sm.order) || !sm.regions) throw new StoryError('story manifest: schema 1 or 2 expected', 'schema');
  return sm.order.slice();
}
/** One region of a story manifest as a schema-1 manifest (the shared keys + that region's block). Throws StoryError 'region' for an unknown id. */
export function regionManifest(sm, id = DEFAULT_REGION) {
  if (sm && sm.schema === 1) { if (id !== DEFAULT_REGION) throw new StoryError('no region ' + id, 'region'); return sm; }
  if (!regionIds(sm).includes(id) || !sm.regions[id]) throw new StoryError('no region ' + id, 'region');
  return { schema: 1, version: sm.version, deploy: sm.deploy, sectionNames: sm.sectionNames, ...sm.regions[id] };
}

/** SITE CHOICE (RULES.md "Zones"): a stage with `levels: [lo, hi]` plays its ROM trainers at scaled levels: the stage's ROM levels (min..max over every
 *  party member of its trainers) are mapped linearly onto lo..hi (all equal -> hi), rounded. Each member then takes the form of its ROM evolution line
 *  that a Pokemon of the scaled level can be (preForm: back down the line while the evolution into it is not a plain level-up evolution at or below
 *  that level), so a level-4 Golem is a Geodude. Party order, item, ability slot, nature, IVs and EVs stay the ROM's; the moves are re-derived
 *  (moves: [] -> units.js levelUpMoves of that form at the scaled level), because a ROM move set of level 60 is not one a Pokemon of level 8 knows.
 *  `romLevel` / `romSpecies` keep the ROM's. Without `pack` the species are left as they are. */
export function scaleTrainers(trainers, levels, pack = null) {
  if (!levels) return trainers;
  const [lo, hi] = levels, all = trainers.flatMap((t) => t.party.map((p) => p.level));
  const a = Math.min(...all), b = Math.max(...all);
  const at = (L) => (b === a ? hi : Math.round(lo + ((L - a) * (hi - lo)) / (b - a)));
  return trainers.map((t) => ({ ...t, party: t.party.map((p) => {
    const level = Math.max(1, Math.min(100, at(p.level)));
    return { ...p, romLevel: p.level, romSpecies: p.species, species: pack ? preForm(pack, p.species, level) : p.species, level, moves: [] };
  }) }));
}
/** The ROM pre-evolution of each species: { [target]: { from, method, param, conditions } } (the first species whose evolutions name it). */
const preMemo = new WeakMap();
function preEvolutions(pack) {
  if (!preMemo.has(pack)) {
    const pre = {};
    pack.species.forEach((sp, from) => { for (const e of (sp && sp.evolutions) || []) if (pack.species[e.target] && !(e.target in pre) && e.target !== from) pre[e.target] = { from, ...e }; });
    preMemo.set(pack, pre);
  }
  return preMemo.get(pack);
}
/** The form of `species`'s ROM evolution line a Pokemon of `level` can be: step back while the evolution into the current form is not a plain
 *  level-up evolution (method 1, no condition) at or below `level` (progress.js evolutionAt's rule). */
export function preForm(pack, species, level) {
  const pre = preEvolutions(pack), seen = new Set();
  let s = species;
  while (pre[s] && !seen.has(s)) {
    seen.add(s);
    const e = pre[s];
    if (e.method === 1 && e.param > 0 && (!e.conditions || e.conditions.length === 0) && level >= e.param) break;
    s = e.from;
  }
  return s;
}

export function loadStory(rom, pack, world, sm0, regionId = DEFAULT_REGION) {
  if (!sm0 || (sm0.schema !== 1 && sm0.schema !== 2)) throw new StoryError('story manifest: schema 1 or 2 expected', 'schema');
  const sm = regionManifest(sm0, regionId);
  const st = sm.starters;
  if (!st || !Array.isArray(st.species) || !st.species.length) throw new StoryError('region ' + regionId + ': no starters', 'starter');
  const frlg = sm.rom === 'uv';
  const starters = st.species.map((species, i) => {
    // SITE CHOICE (RULES.md "Zones"): a region whose ROM has no starter event names its starters with source "site"; the species are still the ROM's
    if (Array.isArray(st.setvarAt)) {
      const o = st.setvarAt[i];
      if (rom[o] !== FROP.setvar || u16(rom, o + 1) !== 0x4002 || u16(rom, o + 3) !== species) throw new StoryError('the lab script does not set species ' + species + ' at ' + o, 'starter');
    } else if (st.source !== 'site') {
      const o = st.showAt[i];
      if (rom[o] !== OP.showmonpic || u16(rom, o + 1) !== species) throw new StoryError('the lab script does not show species ' + species + ' at ' + o, 'starter');
    }
    if (!pack.species[species]) throw new StoryError('unknown starter species ' + species, 'starter');
    return { species, level: st.level };
  });
  const R = sm.rival || { forStarter: [], trainer: [], script: [], introAt: 0 };
  const rivalFor = (starter, key = null) => {
    const k = R.forStarter.indexOf(starter);
    if (k < 0) throw new StoryError('no rival for starter ' + starter, 'rival');
    if (key === null) return { id: R.trainer[k], script: R.script[k], introAt: R.introAt };
    const M = sm.rivals && sm.rivals[key];
    if (!M) throw new StoryError('no rival meeting ' + key, 'rival');
    return { id: M.trainer[k], script: M.script[k], introAt: M.introAt || 0 };
  };
  const read = frlg ? (tid) => readFrlgTrainer(rom, pack, tid) : (tid) => readTrainer(rom, pack, tid);
  let rivalName = '';
  if (frlg && sm.rivals) { const first = Object.values(sm.rivals)[0], t = first && read(first.trainer[0]); rivalName = t ? t.name : ''; }
  const lines = frlg ? (tid, script, introAt) => frlgTrainerLines(rom, tid, script, introAt, rivalName) : (tid, script, introAt) => trainerLines(rom, tid, script, introAt);
  const maps = world.maps();
  const memo = new Map();
  const trainerOf = (tid, script, introAt, rival = false) => {
    const key = tid + ':' + script + ':' + (rival ? 'r' : '');
    if (!memo.has(key)) {
      const trainer = read(tid);
      if (!trainer) throw new StoryError('trainer ' + tid + ' is not in the ROM', 'no-trainer');
      memo.set(key, { id: tid, trainer, rival: rival === true, ...lines(tid, script, introAt) });
    }
    return memo.get(key);
  };
  const stages = sm.stages.map((entry0) => {
    // [story:doors] a stage whose rooms the ROM opens with scripts (`doors`): the cells those scripts open, read now (stage_doors.js, field.js)
    const entry = Array.isArray(entry0.doors) && frlg ? { ...entry0, openCells: doorCells(rom, OPS_FRLG, entry0.doors) } : entry0;
    const scaled = new Map();
    if (entry.levels && !(Array.isArray(entry.levels) && entry.levels.length === 2 && entry.levels.every((x) => Number.isInteger(x) && x >= 1 && x <= 100) && entry.levels[0] <= entry.levels[1])) throw new StoryError('stage ' + entry.id + ': bad levels', 'levels');
    const mi = maps.find((x) => x.group === entry.map.group && x.num === entry.map.num);
    if (!mi) throw new StoryError('stage ' + entry.id + ': no map ' + entry.map.group + '.' + entry.map.num, 'no-map');
    return {
      id: entry.id, entry,
      name: sectionName(rom, sm.sectionNames, mi.regionSection),
      /** The stage's trainers for a run that chose `starter` (trainer id 0 in the manifest = the rival for that starter). */
      trainers: (starter) => {
        const list = entry.trainers.map((t) => {
          if (t.id === 0) { const r = rivalFor(starter, t.rival || null); return trainerOf(r.id, r.script, t.introAt || r.introAt, true); }
          return trainerOf(t.id, t.script, t.introAt || 0);
        });
        if (!entry.levels) return list;
        const k = 'scaled:' + starter;
        if (!scaled.has(k)) { const tr = scaleTrainers(list.map((x) => x.trainer), entry.levels, pack); scaled.set(k, list.map((x, i) => ({ ...x, trainer: tr[i] }))); }
        return scaled.get(k);
      },
    };
  });
  /** (ow-sight) any ROM trainer of this zone fought where it stands in the overworld: its party and lines, read from its own trainerbattle command at
   *  `script` (the command's file offset) -> { id, trainer, rival: false, intro, defeat } (throws StoryError when the command is not that trainer's) */
  const trainerAt = (tid, script) => trainerOf(tid, script, 0);
  return { region: regionId, rom: sm.rom || null, starters, rivalFor: (s) => rivalFor(s).id, stages, trainerAt, deploy: sm.deploy | 0 || 4, version: sm.version | 0 };
}
