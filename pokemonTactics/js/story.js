// pokemonTactics/js/story.js -- THE CAMPAIGN'S STORY, READ FROM THE ROM (story.manifest.json holds only ids and offsets).
//
//   const story = loadStory(rom, pack, world, storyManifest);
//   story.starters                  [{ species, level }] the three Pokemon Elm's lab script shows (each checked: a showmonpic command at its offset)
//   story.rivalFor(starter)         the rival's trainer id for the starter the player chose (the ROM's three Cherrygrove trainerbattle commands)
//   story.stages[i]                 { id, entry, name (the ROM's map-section name), trainers(starter) -> [{ id, trainer, rival, intro, defeat }] }
//                                   (rival: true for the rival's battle -- his Pokemon never join the player)
//   story.deploy                    how many units may be deployed (site choice)
//   romText(rom, addr)              a ROM script string -> the battle_text.js shape ('\n' a new line, '\\p' a new page)
//
// The stage order follows the well-known walkthrough of the original game (New Bark Town -> Cherrygrove -> Route 30 -> Route 31 -> Violet City ->
// Sprout Tower -> Violet Gym). Each stage's map, trainers and lines are the ROM's: the trainers' intro / defeat lines are the pointers of the ROM's own
// trainerbattle command (opcode 0x5C: opponent u16 at +3, intro pointer at +5, defeat pointer at +9); a trainer whose battle has no intro pointer (the
// rival, the Elder, the leader) takes the message its script shows just before the battle (a loadword 0 command, opcode 0x0F 0x00, at `introAt`).
// NOTHING ROM-DERIVED IS WRITTEN HERE: offsets and opcodes only. Pure ES module: no DOM, no clock, no storage.

import { decodeText } from '../../pokemonarena/js/charset.js';
import { readTrainer } from './trainers_rom.js';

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
  const k = sec - sn.first;
  if (!(k >= 0 && k < 256)) return '';
  const p = ptrOf(rom, sn.offset + k * sn.stride);
  return p > 0 ? decodeText(rom.subarray(p, Math.min(rom.length, p + 40))).split('\n')[0].trim() : '';
}

export function loadStory(rom, pack, world, sm) {
  if (!sm || sm.schema !== 1) throw new StoryError('story manifest: schema 1 expected', 'schema');
  const st = sm.starters;
  const starters = st.species.map((species, i) => {
    const o = st.showAt[i];
    if (rom[o] !== OP.showmonpic || u16(rom, o + 1) !== species) throw new StoryError('the lab script does not show species ' + species + ' at ' + o, 'starter');
    if (!pack.species[species]) throw new StoryError('unknown starter species ' + species, 'starter');
    return { species, level: st.level };
  });
  const R = sm.rival;
  const rivalFor = (starter) => { const k = R.forStarter.indexOf(starter); if (k < 0) throw new StoryError('no rival for starter ' + starter, 'rival'); return { id: R.trainer[k], script: R.script[k] }; };
  const maps = world.maps();
  const memo = new Map();
  const trainerOf = (tid, script, introAt, rival = false) => {
    const key = tid + ':' + script + ':' + (rival ? 'r' : '');
    if (!memo.has(key)) {
      const trainer = readTrainer(rom, pack, tid);
      if (!trainer) throw new StoryError('trainer ' + tid + ' is not in the ROM', 'no-trainer');
      memo.set(key, { id: tid, trainer, rival: rival === true, ...trainerLines(rom, tid, script, introAt) });
    }
    return memo.get(key);
  };
  const stages = sm.stages.map((entry) => {
    const mi = maps.find((x) => x.group === entry.map.group && x.num === entry.map.num);
    if (!mi) throw new StoryError('stage ' + entry.id + ': no map ' + entry.map.group + '.' + entry.map.num, 'no-map');
    return {
      id: entry.id, entry,
      name: sectionName(rom, sm.sectionNames, mi.regionSection),
      /** The stage's trainers for a run that chose `starter` (trainer id 0 in the manifest = the rival for that starter). */
      trainers: (starter) => entry.trainers.map((t) => {
        if (t.id === 0) { const r = rivalFor(starter); return trainerOf(r.id, r.script, t.introAt || R.introAt, true); }
        return trainerOf(t.id, t.script, t.introAt || 0);
      }),
    };
  });
  return { starters, rivalFor: (s) => rivalFor(s).id, stages, deploy: sm.deploy | 0 || 4, version: sm.version | 0 };
}
