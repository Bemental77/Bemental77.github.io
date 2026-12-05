// pokemonarena/js/trainer_figures.js -- THE BATTLE FIGURES a trainer can choose (trainer_card.js `front` / `back`), found in the ROM's own tables.
//
// A battle shows trainers through the ROM's own battle code (anim_sys.js): the FOE's picture comes from a ROM trainer id (gTrainers[id].trainerPic), the player's back picture from the
// save block's gender byte. So a FRONT picture is only a battle figure when some ROM trainer uses it: that trainer's id is what a battle is handed to draw it (trainerForFront). This
// hack's gTrainers is at 0x497FBC, 52 bytes each (class +28, picture +30, name +31): the SAME table anim_sys.js reads for the CPU levels (its TRAINERS constant; a test compares the two),
// recognised by the class-name table at 0x43b03c (16 bytes each), so a different ROM gives empty lists instead of wrong pictures.
//
//   frontChoices(rom) -> [{ pic, trainerId, cls }]   every distinct front picture a ROM trainer uses, by picture index, with the FIRST trainer id that uses it and that trainer's class name
//   trainerForFront(rom, pic) -> trainer id | 0     the id a battle is handed to show `pic` (0: none; the battle keeps its own choice)
//   backChoices(rom) -> [index]                    the back figures the player's own battles can show, in picker order: each of the ROM's 8 back pictures followed by its palette
//                                                  variants (BACK_VARIANTS) on this ROM (59 figures); [0, 1] on a ROM this was not measured on
//   backFigure(rom, index) -> figure | null        what a back figure IS: { index, picture, kind: 'table' | 'variant', palette (the GBA address of its ROM palette), source, sourceIndex, patch }
//   backFigurePicture(rom, index) -> { index, picture, frames, palette } | null      its frames decoded (speciesgfx.js trainerBack) with ITS palette (the picker draws frame 0)
//   backLabel(index) -> '1' | '1B' ...             the picker's label: the picture's number, then a letter for each of its palette variants
//   FIGURE_DEFAULT = { front, back }               what an unchosen card shows
//
// Nothing ROM-derived is written here: offsets, strides, names of classes and indexes into the ROM's own tables only. Pure ES module (browser + Node): no DOM, no clock, no storage. The ROM bytes
// are handed in; the lists are remembered per ROM buffer (a WeakMap), so the pickers can ask every frame.

import { decodeText } from './charset.js';
import { readPalette } from './gfxcodec.js';
import { trainerBack, TRAINER_BACK_TABLE, TRAINER_BACK_STRIDE, TRAINER_BACK_COUNT, TRAINER_FRONT_TABLE, TRAINER_FRONT_STRIDE, TRAINER_FRONT_COUNT, TRAINER_HEAD_TABLE, TRAINER_HEAD_STRIDE, TRAINER_HEAD_COUNT } from './speciesgfx.js';

export const TRAINER_TABLE = Object.freeze({ offset: 0x497FBC, stride: 52, count: 1164, classAt: 28, picAt: 30, nameAt: 31 });
export const CLASS_TABLE = Object.freeze({ offset: 0x43b03c, stride: 16, count: 83 });
/** Front pictures a player cannot stand as. From the contact sheet of every front choice (2026-11-18, TRAINER app track): 67 (Twins) and 78 (Young Couple) are two people; 137, 138 ('Spirit')
 *  and 139 lie beyond speciesgfx.js TRAINER_FRONT_COUNT (134), so trainerFront cannot draw them (it throws). */
export const FRONT_EXCLUDE = Object.freeze([67, 78, 137, 138, 139]);
export const FIGURE_DEFAULT = Object.freeze({ front: null, back: 0 });

const cache = new WeakMap(), backCache = new WeakMap();
function scan(rom) {
  const out = [];
  try {
    if (!rom || rom.length < TRAINER_TABLE.offset + TRAINER_TABLE.stride * TRAINER_TABLE.count) return out;
    const text = (o, n) => { const b = []; for (let i = 0; i < n && rom[o + i] !== 0xff; i++) b.push(rom[o + i]); return decodeText(Uint8Array.from(b)); };
    const cname = (c) => (c < CLASS_TABLE.count ? text(CLASS_TABLE.offset + c * CLASS_TABLE.stride, 13) : '');
    if (cname(38) !== 'Champion' || cname(37) !== 'Youngster' || cname(31) !== 'Elite Four') return out;     // not the table this was written for
    const seen = new Set();
    for (let id = 1; id < TRAINER_TABLE.count; id++) {
      const o = TRAINER_TABLE.offset + id * TRAINER_TABLE.stride;
      if (!text(o + TRAINER_TABLE.nameAt, 12).trim()) continue;
      const pic = rom[o + TRAINER_TABLE.picAt];
      if (seen.has(pic) || FRONT_EXCLUDE.includes(pic)) continue;
      seen.add(pic);
      out.push(Object.freeze({ pic, trainerId: id, cls: cname(rom[o + TRAINER_TABLE.classAt]) }));
    }
    out.sort((a, b) => a.pic - b.pic);
  } catch (_e) { return []; }
  return out;
}
/** Every front picture a battle can show (see the header). Never throws; [] for a ROM this was not written for. */
export function frontChoices(rom) {
  if (!rom || typeof rom !== 'object') return [];
  let v = cache.get(rom);
  if (!v) { v = Object.freeze(scan(rom)); cache.set(rom, v); }
  return v;
}
/** The ROM trainer id that shows front picture `pic` in a battle, or 0 when no ROM trainer uses it. */
export function trainerForFront(rom, pic) {
  if (!Number.isInteger(pic)) return 0;
  const hit = frontChoices(rom).find((c) => c.pic === pic);
  return hit ? hit.trainerId : 0;
}
/* ------------------------------------------------------------------------------------------------ THE BACK FIGURES (INAPP.md "BACKS: as built")
 * A back figure is what `card.back` names: a picture of the ROM's trainer BACK table (speciesgfx.js trainerBack: 8 on this ROM, raw 64x64 frames, 4 or 5 of them) drawn in a 16-colour palette
 * of the ROM. 0..7 are the table's own entries (each picture in its own palette, exactly as before). TRAINER_BACK_COUNT + k is BACK_VARIANTS[k]: picture `p` of the table drawn in the palette of
 * entry `i` of the ROM's trainer FRONT table (+12, the palette pointer speciesgfx.js trainerFront reads) or HEAD table (+4, trainerHead's).
 *
 * WHY PALETTE VARIANTS (the owner, 2026-12-05: "we need significantly more back portraits for characgters also"). The ROM was searched for every trainer back picture it holds (scratch scans,
 * 2026-12-05): the 24-byte back-table entry shape anywhere in the ROM (8 found: the table's own entries, 0x6e1b28..0x6e1bd0); every { pointer, 0x800, relativeFrames } frame image (the table's
 * and unrelated { pointer, 0x10800 } tables); every { pointer, 0x800 } frame array of 3 or more frames (55: overworld-object graphics); every LZ77 / smol picture whose output is 1 to 6 64x64
 * frames (2690; the 183 of 3 to 6 frames and the 212 of 1 or 2 that the species, front and head tables do not point at were drawn and looked at: no trainer back); horizontal 64x64 frame
 * sheets (69 groups: no trainer back); and a back-shape detector calibrated on the table's 34 frames (an empty top tile row, a filled bottom one, the share of zero bytes, consecutive frames whose zero masks
 * overlap), whose 1913 hit groups were drawn and looked at: the table's 8 pictures and no other person. So this ROM holds exactly the 8 tabled back pictures and NO untabled one; what else
 * can be a distinct figure built only from ROM data is one of them in another 16-colour palette of the ROM.
 *
 * WHICH PALETTES (the rule; tools/pokemonarena_battle_trainer_test.mjs V re-derives the whole list from the ROM): for back picture p, every palette of the front table's 134 drawable entries
 * and the head table's 52, ranked by FIT = the pixel-weighted Pearson correlation between the brightness ranks of p's own colours and of the candidate's, over the colour indexes p's frames
 * use (the candidate keeps p's shading: the outline stays darkest, the highlights lightest). Candidates: FIT >= BACK_VARIANT_RULE.fit. BACK_VARIANT_DROPPED lists
 * the nine left out by eye (2x / 4x renders) and why. The rest are kept greedily in order of FIT (ties: front before head, the lower index first) when they are at least BACK_VARIANT_RULE.distance away
 * (the pixel-weighted mean RGB distance over those indexes) from p's own palette and from every variant of p kept before. Lyra (1) and Lance (7) have no variant: no palette of the two tables
 * fits them (best FIT 0.689 and 0.604); Red (2) has none because the only one that fits (front 124, 0.886) was dropped. Every frame of every kept variant was drawn and looked at (2x), and every
 * variant was checked in a real battle: the ROM's own trainer intro draws every frame of its picture in its palette, standing and throwing (the battle test, B).
 *
 * APPEND ONLY: card.back stores TRAINER_BACK_COUNT + k, so an entry never moves and is never removed; a new one goes at the end. backChoices orders them for the picker (each picture, then its
 * variants), which never changes what an index means. Nothing here is ROM data: a picture index, a table name and an index into that table. */
export const BACK_VARIANTS = Object.freeze([
  [0, 'head', 22], [0, 'head', 37], [0, 'front', 102], [0, 'front', 49], [0, 'front', 18], [0, 'front', 67], [0, 'front', 28], [0, 'head', 10], [0, 'head', 12], [0, 'front', 101], [0, 'head', 20],
  [3, 'front', 17], [3, 'front', 92], [3, 'front', 84], [3, 'front', 12], [3, 'front', 2], [3, 'front', 36], [3, 'front', 104],
  [4, 'front', 36], [4, 'front', 17], [4, 'front', 1], [4, 'front', 42], [4, 'front', 75], [4, 'front', 86], [4, 'front', 82], [4, 'front', 38], [4, 'front', 87], [4, 'front', 104], [4, 'front', 88],
  [4, 'front', 46], [4, 'front', 45], [4, 'front', 63], [4, 'front', 37],
  [5, 'front', 23], [5, 'front', 1], [5, 'front', 39], [5, 'front', 41], [5, 'front', 37], [5, 'front', 86], [5, 'front', 13], [5, 'front', 32], [5, 'front', 74], [5, 'front', 42], [5, 'front', 82],
  [5, 'front', 46], [5, 'front', 88],
  [6, 'front', 115], [6, 'front', 0], [6, 'front', 8], [6, 'front', 76], [6, 'front', 131],
].map((v) => Object.freeze(v)));
/** The rule the variants were chosen by (the header); the battle test checks every entry against it. */
export const BACK_VARIANT_RULE = Object.freeze({ fit: 0.85, distance: 28 });
/** Candidates that passed the rule and were left out after looking at them (picture, table, index, why). */
export const BACK_VARIANT_DROPPED = Object.freeze([
  [0, 'front', 81, 'the face turns red'], [0, 'head', 1, 'the face and the hand turn blue-grey'], [0, 'front', 16, 'the face and the hand turn green'],
  [0, 'head', 7, 'the face turns grey'], [0, 'head', 29, 'the skin turns green'], [0, 'head', 43, 'a green outline and yellow hair'],
  [2, 'front', 124, 'the face and the neck turn green'], [6, 'front', 132, 'a green outline'], [6, 'front', 119, 'purple hair, a white face'],
].map((v) => Object.freeze(v)));
/** How many back figures there are on a measured ROM (the table's pictures and the variants): card.back is below it. */
export const BACK_FIGURE_COUNT = TRAINER_BACK_COUNT + BACK_VARIANTS.length;
const BACK_PALETTE_AT = 12;                          // the palette pointer's place in a back-table entry (speciesgfx.js trainerBack reads it there; the ROM's sprite code reads it there: the battle test)
const SOURCE = Object.freeze({ front: { table: TRAINER_FRONT_TABLE, stride: TRAINER_FRONT_STRIDE, count: TRAINER_FRONT_COUNT, at: 12 }, head: { table: TRAINER_HEAD_TABLE, stride: TRAINER_HEAD_STRIDE, count: TRAINER_HEAD_COUNT, at: 4 } });
const u32 = (rom, o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0;
const palOk = (rom, p) => p >= 0x08000000 && p + 32 <= 0x08000000 + rom.length;

/** What back figure `index` is on this ROM, or null (not an integer, out of range, a variant on a ROM this was not measured on, or a palette pointer that leaves the ROM). Never throws.
 *  `palette` is a GBA address (0x08......): the ROM's own pointer. `patch` (variants only): { at, value }: the ROM offset of the back-table entry's palette pointer and the pointer the battle reads
 *  there instead (battle_sys.js), so the ROM's own code draws the picture in this palette; null for a table entry (the ROM's own palette, nothing to change). */
export function backFigure(rom, index) {
  try {
    if (!rom || !Number.isInteger(index) || index < 0 || index >= BACK_FIGURE_COUNT || rom.length < TRAINER_BACK_TABLE + TRAINER_BACK_STRIDE * TRAINER_BACK_COUNT) return null;
    if (index < TRAINER_BACK_COUNT) {
      const palette = u32(rom, TRAINER_BACK_TABLE + index * TRAINER_BACK_STRIDE + BACK_PALETTE_AT);
      return palOk(rom, palette) ? { index, picture: index, kind: 'table', palette, source: 'back', sourceIndex: index, patch: null } : null;
    }
    if (!frontChoices(rom).length) return null;     // the variants were chosen on THIS ROM (its trainer table is what frontChoices recognises)
    const [picture, source, sourceIndex] = BACK_VARIANTS[index - TRAINER_BACK_COUNT], S = SOURCE[source];
    if (!S || sourceIndex >= S.count) return null;
    const palette = u32(rom, S.table + sourceIndex * S.stride + S.at);
    if (!palOk(rom, palette)) return null;
    return { index, picture, kind: 'variant', palette, source, sourceIndex, patch: { at: TRAINER_BACK_TABLE + picture * TRAINER_BACK_STRIDE + BACK_PALETTE_AT, value: palette } };
  } catch (_e) { return null; }
}
/** Back figure `index` decoded: every frame of its picture (speciesgfx.js trainerBack) and ITS palette (16 BGR555 colours). null when backFigure is null or the picture does not decode. */
export function backFigurePicture(rom, index) {
  const f = backFigure(rom, index);
  if (!f) return null;
  try { const t = trainerBack(rom, f.picture); return { index, picture: f.picture, frames: t.frames, palette: f.kind === 'table' ? t.palette : readPalette(rom, f.palette - 0x08000000, 16) }; } catch (_e) { return null; }
}
/** The picker's label of back figure `index`: the picture's number ('1' .. '8', as before), then a letter for each of its variants in BACK_VARIANTS order ('1B', '1C' ...). '' for no figure. */
export function backLabel(index) {
  if (!Number.isInteger(index) || index < 0 || index >= BACK_FIGURE_COUNT) return '';
  if (index < TRAINER_BACK_COUNT) return String(index + 1);
  const k = index - TRAINER_BACK_COUNT, picture = BACK_VARIANTS[k][0];
  let n = 0; for (let j = 0; j < k; j++) if (BACK_VARIANTS[j][0] === picture) n++;
  return String(picture + 1) + String.fromCharCode(66 + n);         // 66 = 'B': the picture in its own palette is the first
}
/** The back figures the player's own battle can show, in the picker's order (see the header). The ROM's battle code draws the player's back picture from the save block's gender byte, and it draws
 *  ANY index of its back table from it, not only the two genders: measured on this ROM (INAPP.md "BATTLE: as built" of the TRAINER section) by running the ROM's own trainer intro with the byte at
 *  0..7: each index drew exactly the frames of speciesgfx.js trainerBack(rom, i) with its own palette (standing, the throw, sliding out), at the positions 0 and 1 use, and nothing else of the
 *  picture changed. A variant is drawn by the same code with the variant's palette pointer read in place of the table's (battle_sys.js; INAPP.md "BACKS: as built"). tools/pokemonarena_battle_trainer_test.mjs
 *  B and V pin both. A ROM this was not measured on (no trainer table found: frontChoices is empty) keeps the two genders. */
export function backChoices(rom) {
  if (!frontChoices(rom).length) return [0, 1];
  let v = backCache.get(rom);
  if (!v) {
    const out = [];
    for (let p = 0; p < TRAINER_BACK_COUNT; p++) {
      if (backFigure(rom, p)) out.push(p);
      BACK_VARIANTS.forEach((e, k) => { if (e[0] === p && backFigure(rom, TRAINER_BACK_COUNT + k)) out.push(TRAINER_BACK_COUNT + k); });
    }
    v = Object.freeze(out); backCache.set(rom, v);
  }
  return v.slice();
}
