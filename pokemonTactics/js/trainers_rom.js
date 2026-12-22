// pokemonTactics/js/trainers_rom.js -- a ROM trainer and its party, read from the ROM's own trainer table (CONTRACT.md §7).
//
// The table is the one trainer_figures.js pins (TRAINER_TABLE: class +28, name +31; CLASS_TABLE: 16-byte class names). The party layout
// (PARTY) is copied, numbers only, from tower_sets.js:37, because tower_sets.js keeps its reader private and filters parties by the Arena's
// legality rules; Tactics wants the party exactly as the ROM has it.
//
//   readTrainer(rom, pack, tid) -> Trainer | null
//   Trainer = { id, classId, className, name, party: [{ species, level, moves (zeros dropped), heldItem, abilitySlot, nature, shiny, iv, ev }] }
//   nameBytes(rom, tid) / classNameBytes(rom, classId) -> number[]   the raw name field up to (not including) the first 0xFF (for the manifest's SHA-1 checks)
//   trainerHashes(rom, tid) -> Promise<{ nameSha1, classNameSha1 }>   SHA-1 (hex) of those bytes, through crypto.subtle (browser and Node)
//
// NOTHING ROM-DERIVED IS WRITTEN HERE: offsets, strides and field positions only. Pure ES module: no DOM, no clock, no storage, no node: imports.

import { TRAINER_TABLE, CLASS_TABLE } from '../../pokemonarena/js/trainer_figures.js';
import { decodeText } from '../../pokemonarena/js/charset.js';
import { STAT_KEYS } from '../../pokemonarena/js/tables.js';

/** A party member is 40 bytes; copied from tower_sets.js:37 (EV pointer +4, IVs +8 (5 bits a stat), moves +12, species +20, item +22, ability +26, level +28, nature +31 low 5 bits, shiny bit 7). */
export const PARTY = Object.freeze({ ptrAt: 8, sizeAt: 43, stride: 40, evPtr: 4, ivs: 8, moves: 12, species: 20, item: 22, ability: 26, level: 28, nature: 31 });
export const NAME_MAX = 12;
export const CLASS_NAME_MAX = 13;

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ptrOf = (b, o) => { const p = u32(b, o); return p >= 0x08000000 && p - 0x08000000 < b.length ? p - 0x08000000 : -1; };
function field(b, o, n) { const out = []; for (let i = 0; i < n && o + i < b.length && b[o + i] !== 0xff; i++) out.push(b[o + i]); return out; }
const text = (bytes) => decodeText(Uint8Array.from(bytes)).trim();
const okTid = (tid) => Number.isInteger(tid) && tid >= 1 && tid < TRAINER_TABLE.count;
const rowOf = (tid) => TRAINER_TABLE.offset + tid * TRAINER_TABLE.stride;

/** The trainer's name field: raw bytes up to the first 0xFF (at most NAME_MAX). [] for an id outside the table. */
export function nameBytes(rom, tid) { return okTid(tid) ? field(rom, rowOf(tid) + TRAINER_TABLE.nameAt, NAME_MAX) : []; }
/** A trainer class's name field: raw bytes up to the first 0xFF (at most CLASS_NAME_MAX). [] for a class outside the table. */
export function classNameBytes(rom, classId) { return Number.isInteger(classId) && classId >= 0 && classId < CLASS_TABLE.count ? field(rom, CLASS_TABLE.offset + classId * CLASS_TABLE.stride, CLASS_NAME_MAX) : []; }

/** One ROM trainer and its party as the ROM has it, or null (id outside the table, no name, bad party pointer or size, unknown species).
 *  [battleopts] { hard: true }: the trainer's row in the HARD table, the table's second copy right after the first (SoulGold's difficulty code,
 *  0x8126038, reads it there); null when that row has no party (the trainer has no hard team). */
export function readTrainer(rom, pack, tid, { hard = false } = {}) {
  if (!rom || !pack || !Array.isArray(pack.species) || !okTid(tid)) return null;
  const tableEnd = TRAINER_TABLE.offset + TRAINER_TABLE.stride * TRAINER_TABLE.count * (hard ? 2 : 1);
  if (rom.length < tableEnd) return null;
  const o = rowOf(tid) + (hard ? TRAINER_TABLE.stride * TRAINER_TABLE.count : 0);
  const classId = rom[o + TRAINER_TABLE.classAt];
  const name = text(field(rom, o + TRAINER_TABLE.nameAt, NAME_MAX));
  if (!name) return null;
  const n = rom[o + PARTY.sizeAt], at = ptrOf(rom, o + PARTY.ptrAt);
  if (n < 1 || n > 6 || at < 0 || at + n * PARTY.stride > rom.length) return null;
  const party = [];
  for (let i = 0; i < n; i++) {
    const m = at + i * PARTY.stride, species = u16(rom, m + PARTY.species), sp = pack.species[species];
    if (!sp) return null;
    const abId = u16(rom, m + PARTY.ability);
    let abilitySlot = abId ? sp.abilities.indexOf(abId) : 0;          // (the field holds an ability id, 0 = the first slot; read as tower_sets.js readGym does)
    if (abilitySlot < 0) abilitySlot = 0;
    const nb = rom[m + PARTY.nature];
    let nature = nb & 31;
    if (nature > 24) nature = 0;
    const iv = {}, ev = {}, evAt = ptrOf(rom, m + PARTY.evPtr), ivw = u32(rom, m + PARTY.ivs);
    STAT_KEYS.forEach((k, j) => { iv[k] = (ivw >>> (5 * j)) & 31; ev[k] = evAt >= 0 ? rom[evAt + j] : 0; });
    party.push({
      species, level: Math.max(1, Math.min(100, rom[m + PARTY.level])),
      moves: [0, 1, 2, 3].map((k) => u16(rom, m + PARTY.moves + 2 * k)).filter(Boolean),
      heldItem: u16(rom, m + PARTY.item), abilitySlot, nature, shiny: (nb & 0x80) !== 0, iv, ev,
    });
  }
  return { id: tid, classId, className: text(classNameBytes(rom, classId)), name, party };
}

const hex = (buf) => Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('');
/** SHA-1 (40 hex) of a byte list, through WebCrypto (globalThis.crypto.subtle: every browser in a secure context, Node 19+). */
export async function sha1Hex(bytes) { return hex(await globalThis.crypto.subtle.digest('SHA-1', Uint8Array.from(bytes))); }
/** The manifest's two name checks for a trainer: { nameSha1, classNameSha1 }. */
export async function trainerHashes(rom, tid) {
  const classId = okTid(tid) ? rom[rowOf(tid) + TRAINER_TABLE.classAt] : -1;
  return { nameSha1: await sha1Hex(nameBytes(rom, tid)), classNameSha1: await sha1Hex(classNameBytes(rom, classId)) };
}
