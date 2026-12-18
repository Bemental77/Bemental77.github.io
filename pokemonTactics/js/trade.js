// pokemonTactics -- (trade) SoulGold's in-game trades: the people who offer their Pokemon for one of yours
//
// The ROM's own trade scripts run unchanged in town.js (setvar 0x8005 = the trade, GetInGameTradeSpeciesInfo, the party screen, the species
// check, CreateInGameTradePokemon, the trade scene) -- and Kanto's (Ultra Violet) the same way; this module reads the ROM's trade table they use. Pure ES module: no DOM, no clock.
//
// READ FROM THE ROM (SoulGold, the Emerald-expansion engine): sIngameTrades at 0x13B1320, 60 bytes a trade (the table GetInGameTradeSpeciesInfo,
// special 0x115 at 0x8264439, indexes by VAR 0x8005 * 60): +0x00 the nickname (13 bytes, 0xFF-ended), +0x0E the species it offers, +0x28 the
// item it holds, +0x3A the species it asks for. 15 trades (the 16th entry is not one: species 0).
//
//
// SITE CHOICES (RULES.md "In-game trades"): the party screen is a list of the roster (the ROM's party is six; the roster is the site's); the trade
// scene is not drawn; the traded Pokemon keeps the level of the one you gave (CreateInGameTradePokemon does the same) with the site's own moves
// for that level; its original trainer, IVs, nature and ribbons are not kept.

// Kanto (Ultra Violet, the FireRed engine): sIngameTrades at 0x26CF8C, 60 bytes a trade: +0x00 the nickname, +0x0C the species, +0x28 the held
// item, +0x38 the species asked for; 9 trades (MIMIEN .. SEELOR). Its scripts keep the trade in VAR 0x8004 for GetInGameTradeSpeciesInfo
// (special 0xFC) and CreateInGameTradePokemon (0xFD), the party screen (special 0x9F) answers into 0x8004 (6 or more: B) and the slot is
// 0x8005 for GetTradeSpecies (0xFF) and 0xFD; SoulGold keeps the trade in 0x8005 and the slot in 0x8004 (0xFF: B).
// vars: trade = the trade's var, pick = the party screen's answer, slot = the slot GetTradeSpecies and the trade read.
export const TRADE_ROM = Object.freeze({
  emer: Object.freeze({ table: 0x13b1320, stride: 60, count: 15, nick: 0x00, species: 0x0e, held: 0x28, wants: 0x3a, vars: Object.freeze({ trade: 0x8005, pick: 0x8004, slot: 0x8004 }) }),
  frlg: Object.freeze({ table: 0x26cf8c, stride: 60, count: 9, nick: 0x00, species: 0x0c, held: 0x28, wants: 0x38, vars: Object.freeze({ trade: 0x8004, pick: 0x8004, slot: 0x8005 }) }),
});

const u16 = (rom, o) => rom[o] | (rom[o + 1] << 8);

/** trade k: { k, nickAt (file offset of its nickname), species, held, wants } (null past the table) */
export function tradeAt(rom, T, k) {
  if (!(k >= 0 && k < T.count)) return null;
  const o = T.table + k * T.stride;
  return { k, nickAt: o + T.nick, species: u16(rom, o + T.species), held: u16(rom, o + T.held), wants: u16(rom, o + T.wants) };
}
/** every trade */
export const trades = (rom, T) => Array.from({ length: T.count }, (_v, k) => tradeAt(rom, T, k));
