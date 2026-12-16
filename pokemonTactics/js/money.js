// pokemonTactics/js/money.js -- THE CAMPAIGN'S MONEY, FROM THE ROMS (the MART track): the starting money, a trainer's prize, the selling price.
//
//   startMoney(rom, zoneRom)            the money a new game starts with: the literal NewGameInitData hands to SetMoney (both ROMs: 3000)
//   classMoney(rom, zoneRom, classId)   a trainer class's money byte: SoulGold's class table (+13, 0 means 5), Ultra Violet's gTrainerMoneyTable
//   prizeOf(rom, zoneRom, trainers)     the prize for beating these trainers: per trainer 4 x the level of its LAST party Pokemon x its class money
//   sellPrice(price)                    floor(price / 2)
//   MONEY_MAX                           999999 (the bag's money cap, the Pokemon series' own)
//
// ROM FACTS USED (read from the ROM code, the decode report of 2026-12-16):
//   SoulGold NewGameInitData: `ldr r1, =<literal>` at file 0x1b74a4 just before `bl SetMoney` (0x081af5b4); Ultra Violet's at 0x54ad4 (bl 0x0809fd70).
//   SoulGold's trainer-class table (16-byte records at 0x43b03c: name[13], u8 money, u16 ball): the code at 0x080ab8f4 reads `ldrb [class + 13]` and
//   uses 5 when it is 0, then multiplies by the level and by 4 (8 in a double battle). The three factors are multiplied with no division, so their
//   order cannot change the value.
//   Ultra Violet's gTrainerMoneyTable at 0x24f220: 4-byte records { u8 class, u8 value }, ended by class 0xFF; a class not in the table takes the
//   terminator's value (pokefirered GetTrainerMoneyToGive walks to the terminator and reads it).
//   Selling for half the price is the series' convention; it was NOT traced in this ROM's shop code (RULES.md says so).
// NOTHING ROM-DERIVED IS WRITTEN HERE: offsets and field positions only. Pure ES module: no DOM, no clock, no storage.

import { CLASS_TABLE } from '../../pokemonarena/js/trainer_figures.js';

export const MONEY_MAX = 999999;
export const MONEY_ROM = Object.freeze({
  sg: Object.freeze({ startLdr: 0x1b74a4, classMoneyAt: 13 }),
  uv: Object.freeze({ startLdr: 0x54ad4, moneyTable: 0x24f220, moneyStride: 4, moneyCount: 128 }),
});

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/** The value a Thumb `ldr rN, [pc, #imm]` at file offset `at` loads (null when the halfword there is not one). */
export function thumbLiteral(rom, at) {
  if (!rom || !(at >= 0) || at + 2 > rom.length) return null;
  const h = u16(rom, at);
  if ((h & 0xf800) !== 0x4800) return null;
  const lit = ((at + 4) & ~3) + (h & 0xff) * 4;
  return lit + 4 <= rom.length ? u32(rom, lit) : null;
}
/** The money a new game starts with, from the zone ROM's own NewGameInitData ('sg' or 'uv'); 0 when the literal is not there. */
export function startMoney(rom, zoneRom = 'sg') {
  const v = thumbLiteral(rom, (MONEY_ROM[zoneRom] || MONEY_ROM.sg).startLdr);
  return Number.isInteger(v) && v > 0 && v <= MONEY_MAX ? v : 0;
}
/** A trainer class's money byte in the zone ROM. */
export function classMoney(rom, zoneRom, classId) {
  if (!rom || !Number.isInteger(classId) || classId < 0) return 0;
  if (zoneRom === 'uv') {
    const T = MONEY_ROM.uv;
    for (let i = 0; i < T.moneyCount; i++) {
      const o = T.moneyTable + i * T.moneyStride;
      if (rom[o] === 0xff || rom[o] === classId) return rom[o + 1];
    }
    return 0;
  }
  if (classId >= CLASS_TABLE.count) return 0;
  const v = rom[CLASS_TABLE.offset + classId * CLASS_TABLE.stride + MONEY_ROM.sg.classMoneyAt];
  return v === 0 ? 5 : v;
}
/** The prize for one ROM trainer (trainers_rom.js / rom_frlg.js Trainer): 4 x its last party Pokemon's level x its class money. */
export function trainerPrize(rom, zoneRom, trainer) {
  if (!trainer || !Array.isArray(trainer.party) || !trainer.party.length) return 0;
  const last = trainer.party[trainer.party.length - 1];
  return 4 * (last.level | 0) * classMoney(rom, zoneRom, trainer.classId);
}
/** The prize for a stage's trainers (story.js stage.trainers(starter): [{ trainer }] or bare Trainers), summed. */
export function prizeOf(rom, zoneRom, trainers) {
  let sum = 0;
  for (const t of trainers || []) sum += trainerPrize(rom, zoneRom, t && t.trainer ? t.trainer : t);
  return Math.min(MONEY_MAX, sum);
}
export const sellPrice = (price) => Math.floor(Math.max(0, price | 0) / 2);
export const addMoney = (money, n) => Math.max(0, Math.min(MONEY_MAX, (money | 0) + (n | 0)));
