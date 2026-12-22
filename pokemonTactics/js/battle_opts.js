// pokemonTactics/js/battle_opts.js -- [battleopts] SoulGold's battle OPTIONS, as the game's own code applies them (OPTIONS > LEVEL CAPS, TRAINER
// SCALING, WILD SCALING, DIFFICULTY; RULES.md "SoulGold's battle options"). Read from the ROM's code (SoulGold v1.1.1, an Emerald-engine hack):
//
//   LEVEL CAPS   GetCurrentLevelCap (0x8100174) walks the table at 0x47F530: 11 x { u32 flag, u32 cap }; the cap is the first entry whose flag is
//                not set (all set: 100). The EXP rule (0x81001C4, option = SaveBlock2 byte 0x17 bits 1..3): NONE gives the EXP as it is; HARD gives
//                none at or past the cap; SOFT gives it as it is below the cap, and at the cap or past it the EXP divided by the table at 0x47F588
//                ([4, 8, 16, 32, 64]), indexed by levels past the cap (4 or more: the last).
//   PARTY LEVEL  (0x8192284, kind 2) the average level of the party's Pokemon within 6 levels of its highest (whole-number division).
//   TRAINER      (0x8192440 / 0x819252C / the party builder at 0x808CBEC; SaveBlock2 byte 0x16 bit 1) the trainer's target is that average + 1 less
//   SCALING      0 or 1 (a draw seeded by the battle); each of its Pokemon at the target less how far it stood below the party's highest (at most
//                2), at least 1, at most 100: up or down (the setup leaves the "not below its own level" switch off for every trainer but
//                the one special id 0x3E, which no stage here fights). Moves and species stay the trainer's.
//   WILD SCALING (0x8192610; byte 0x16 bit 2) a wild Pokemon at that average less 8, less 0..2 more (a draw), never below its own encounter
//                level (3 for an encounter of level 2 or less), at most 100.
//   DIFFICULTY   (0x8125FF4 / 0x8126038; byte 0x16 bit 3) HARD: a trainer with a party in the hard table (the trainer table's second copy, right
//                after the first: trainers_rom.js readTrainer { hard }) fights with that party. Its Doubles have no meaning on a tactics map.
//
// WHICH STORY STEP EACH CAP FLAG IS (read from the scripts that set them): 0x993..0x996 the first four badges (Falkner, Bugsy, Whitney, Morty);
// 0xA1D / 0xA1E / 0xA1F the fifth, sixth and seventh badge in any order; 0x948 the Radio Tower freed (Archer, 5F); 0x99A Clair's badge; 0x2AF
// Ho-Oh met at the Bell Tower, or the Hall of Fame; 0xA19 the Hall of Fame. A run's story state keeps the ROM flags its scripts set; a flag it
// lacks is read from this run's own progress (FLAG_STEP).
// NOTHING ROM-DERIVED IS WRITTEN HERE: offsets, flag numbers and stage ids only. Pure ES module: no DOM, no clock, no storage.

export const CAP_ROM = Object.freeze({ table: 0x47f530, count: 11, divisors: 0x47f588, divCount: 5 });
export const LVCAPS = Object.freeze(['none', 'soft', 'hard']);

const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/** -> { caps: [{ flag, cap }], div: number[] } or null (not the ROM read: a flag outside the flag range, caps not rising, a divisor of 0). */
export function readLevelCaps(rom, at = CAP_ROM) {
  if (!rom || rom.length < at.divisors + at.divCount * 4) return null;
  const caps = [];
  for (let i = 0; i < at.count; i++) {
    const flag = u32(rom, at.table + i * 8), cap = u32(rom, at.table + i * 8 + 4);
    if (!(flag > 0 && flag < 0x1000) || !(cap >= 1 && cap <= 100) || (caps.length && cap <= caps[caps.length - 1].cap)) return null;
    caps.push({ flag, cap });
  }
  const div = [];
  for (let i = 0; i < at.divCount; i++) { const d = u32(rom, at.divisors + i * 4); if (!(d >= 1 && d <= 1024)) return null; div.push(d); }
  return { caps, div };
}

/** The story step each cap flag stands for, in this site's story: a badge (its place in the zone's badge order), a count of badges, a cleared
 *  stage, a story beat seen. */
export const FLAG_STEP = Object.freeze({
  0x993: { badge: 0 }, 0x994: { badge: 1 }, 0x995: { badge: 2 }, 0x996: { badge: 3 },
  0xa1d: { badges: 5 }, 0xa1e: { badges: 6 }, 0xa1f: { badges: 7 },
  0x948: { stage: 'radio-5f' }, 0x99a: { badge: 7 }, 0x2af: { beat: 'ho-oh', stage: 'lance' }, 0xa19: { stage: 'lance' },
});

/** The cap now. done(flag) -> whether that step is behind the run. */
export function capNow(L, done) {
  if (!L) return 100;
  for (const e of L.caps) if (!done(e.flag)) return e.cap;
  return 100;
}
/** `run` progress: { flags (the ROM flags its story state set), badges: boolean[] (the zone's badge order), cleared: stage ids, seen: beat ids } */
export function stepDone(flag, p) {
  if (p.flags && p.flags[flag]) return true;
  const s = FLAG_STEP[flag];
  if (!s) return false;
  const badges = p.badges || [], n = badges.filter(Boolean).length;
  if (s.badge !== undefined && badges[s.badge]) return true;
  if (s.badges !== undefined && n >= s.badges) return true;
  if (s.stage && (p.cleared || []).includes(s.stage)) return true;
  if (s.beat && (p.seen || []).includes(s.beat)) return true;
  return false;
}
/** The EXP a Pokemon at `level` keeps of `exp` under `mode` with `cap` (0x81001C4). */
export function capExp(mode, level, cap, exp, div) {
  if (mode === 'hard') return level >= cap ? 0 : exp;
  if (mode !== 'soft' || level < cap || !div || !div.length) return exp;
  return Math.floor(exp / div[Math.min(level - cap, div.length - 1)]);
}

/** The party's level the scaling goes by (0x8192284 kind 2): the average of the levels within 6 of the highest; 0 for no party. */
export function partyLevel(levels) {
  const ls = (levels || []).filter((l) => Number.isInteger(l) && l >= 1);
  if (!ls.length) return 0;
  const top = Math.max(...ls), near = ls.filter((l) => top - l <= 6);
  return Math.floor(near.reduce((a, l) => a + l, 0) / near.length);
}
/** A small seeded draw in [0, n): the battle's seed and a salt (the trainer, the wild slot). */
export function draw(seed, salt, n) {
  let t = ((seed >>> 0) ^ Math.imul((salt | 0) + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  t = Math.imul(t ^ (t >>> 16), 0x7feb352d) >>> 0; t = Math.imul(t ^ (t >>> 15), 0x846ca68b) >>> 0; t = (t ^ (t >>> 16)) >>> 0;
  return t % n;
}
/** TRAINER SCALING of one trainer's party (members { level, ... }): -> the party with its levels set (the same objects' other fields). */
export function scaleTrainerParty(party, stat, r) {
  if (!(stat > 0) || !Array.isArray(party) || !party.length) return party;
  const target = stat + 1 - r, top = Math.max(...party.map((m) => m.level | 0));
  return party.map((m) => {
    const own = m.level | 0, gap = Math.min(2, top - own), lv = Math.min(100, target > gap ? target - gap : 1);
    return lv === own ? m : { ...m, level: lv };
  });
}
/** WILD SCALING of one wild Pokemon's level. */
export function scaleWildLevel(level, stat, r) {
  if (!(stat > 0)) return level;
  const floor = level > 2 ? level : 3, lv = stat - 8 > r ? stat - 8 - r : 1;
  return Math.min(100, Math.max(floor, lv));
}
