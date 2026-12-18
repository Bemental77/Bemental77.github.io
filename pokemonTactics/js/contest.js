// pokemonTactics/js/contest.js -- THE BUG-CATCHING CONTEST (RULES.md "The Bug-Catching Contest"): SoulGold's contest in the National Park as the
// ROM runs it. The gate attendant's own script keeps the party but its first Pokemon, gives 30 SAFARI BALLS and starts the clock; the park's wild
// Pokemon are caught with them in the usual battles; when the time is up (or the balls run out after a battle) the ROM's PA script asks which
// catch to keep and be judged, the judges place it, the prize is the ROM's, the kept Pokemon goes to the PC and the party comes back.
// CORE module: pure, no DOM, no clock, no storage, no randomness of its own (the draws are handed in). NOTHING ROM-DERIVED IS WRITTEN HERE but
// addresses and the rules read from the ROM's code (each below with where it was read).
//
//   CONTEST_ROM.emer                     the addresses (Pokemon SoulGold, a pokeemerald-expansion hack)
//   contestOk(rom, T)                    -> true when gSpecials holds the routines read below at their indexes
//   judge({ level, shiny }, r1, r2)      -> { place 1..3, prize (3rd: the ROM's berry, else 0) }  (r1, r2: two Random32() draws)
//   showId(species)                      -> the local id of the park's object that shows the kept Pokemon at the judging (special 0x25C)
//   prizeTable(rom, T)                   -> the eight items third place draws from
//
// THE RULES, read from the ROM's code (Thumb, file offsets; gSpecials at 0x2CFAB4):
//   - special 0x30 (0x19F508) and 0x31: SavePlayerParty / LoadPlayerParty (the gate saves the party; the end puts it back, so the contest's Exp goes:
//     the attendant's own line "Any Exp your Pokemon gains during the contest will be reverted when you leave.")
//   - the hack's command 0xE9 (1 byte, no argument; MEASURED: the next byte decodes as compare_var_to_value 0x800D 2) right after special 0x30,
//     then "...'s Pokemon were left with the Contest Helper." -- INFERRED to keep the first Pokemon only, VAR_RESULT 2 when it cannot battle.
//   - special 0x256 (0x0FD19C): sets flag 0x29D (the contest is on), keeps the frame counter and the first party Pokemon's personality and trainer
//     id. Special 0x257 (0x0FD1DC): clears the flag and that record.
//   - the clock (0x0FD1FC, the field's check): with the flag on, once 28800 frames (0xE1 << 7: 8 minutes at 60 a second) have gone by since the
//     start, the record is cleared and the PA's "Ding-dong! Time's up!" script (0x3D7D87) runs.
//   - after a battle (0x2483C8 -> 0x0FD17C): with the flag on, the same script runs (the balls ran out: the attendant's "If you run out of Safari
//     Balls, you're done").
//   - special 0x25B (0x0FD400): VAR_RESULT 1 when the Pokemon in party slot VAR 0x8004 is not the one that entered (its personality or trainer id
//     differs), 0 when it is (or 0x8004 > 5): the PA's script asks again.
//   - special 0x25C (0x0FD45C): the kept Pokemon's species name into STR_VAR_1, and VAR_RESULT the local id of the park object that shows it
//     (showId below).
//   - special 0x259 (0x0FD294): the judging of party slot VAR 0x8004 (VAR_RESULT the place; VAR 0x8005 third place's prize):
//       shiny: 1st; else level <= 40: 3rd; level 41-46: (Random32() >> 16) % 100 > 49 -> 3rd, else 2nd; level 47: that draw <= 74 -> 1st, else
//       2nd; level 48 and up: 1st. Third place's prize: the u16 item table at 0x47F2C4, index (Random32() >> 16) & 7 (a fresh draw).
//     The first and second prizes are the scripts' own lists (0x3D7EEE: seven, 0x3D7FA1: three stones), each a dynmultichoice.
//   - special 0x258 (0x0FD244): the Pokemon in slot VAR 0x8004 goes to the PC (the script then: "Your chosen Bug Pokemon will now be sent to the PC
//     and your party will be returned to you.").
//   - special 0x25A (0x0FD3E4): every SAFARI BALL (item 0x17) left is taken from the bag.

export const CONTEST_ROM = Object.freeze({
  emer: Object.freeze({
    specials: Object.freeze({ 0x30: 'partySave', 0x31: 'partyLoad', 0x256: 'contestStart', 0x257: 'contestStop', 0x258: 'contestKeep', 0x259: 'contestJudge',
      0x25a: 'contestBalls', 0x25b: 'contestPickOk', 0x25c: 'contestShow', 0xaa: 'choosePartyMon' }),
    gSpecials: 0x2cfab4,
    code: Object.freeze({ 0x256: 0xfd19c, 0x257: 0xfd1dc, 0x258: 0xfd244, 0x259: 0xfd294, 0x25a: 0xfd3e4, 0x25b: 0xfd400, 0x25c: 0xfd45c }),
    hold: 0xe9,                                     // the hack's command (see above)
    frames: 0xe1 << 7,                              // 28800: the clock's compare at 0x0FD218
    ballItem: 0x17,                                 // SAFARI BALL (the gate's giveitem; 0x25A's item)
    prizes: 0x47f2c4, prizeCount: 8,                // third place's items (0x259's literal pool)
    timeUp: 0x3d7d87,                               // the PA's script (0x0FD18C / 0x0FD228)
    vars: Object.freeze({ slot: 0x8004, prize: 0x8005 }),
  }),
});

const u16 = (rom, o) => rom[o] | (rom[o + 1] << 8);
const u32 = (rom, o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0;

/** gSpecials holds the routines read here at their indexes (a ROM that differs runs none of this: the specials stay as before) */
export function contestOk(rom, T) {
  if (!rom || !T || rom.length < T.prizes + 2 * T.prizeCount) return false;
  return Object.entries(T.code).every(([k, at]) => u32(rom, T.gSpecials + 4 * Number(k)) === (0x08000000 | at | 1) >>> 0);
}

/** third place's eight items (u16 ROM item ids) */
export function prizeTable(rom, T) { return Array.from({ length: T.prizeCount }, (_v, i) => u16(rom, T.prizes + 2 * i)); }

/** the judging (special 0x259). r1, r2: Random32() draws (r1 the place's when the level calls for one, r2 the third prize's) */
export function judge({ level, shiny = false }, r1, r2, table = null) {
  const pct = ((r1 >>> 16) % 100);
  let place;
  if (shiny) place = 1;
  else if (level <= 40) place = 3;
  else if (level <= 46) place = pct > 49 ? 3 : 2;
  else if (level === 47) place = pct <= 74 ? 1 : 2;
  else place = 1;
  const prize = place === 3 && table ? table[(r2 >>> 16) & 7] | 0 : 0;
  return { place, prize };
}

/** the park's object that shows the kept Pokemon (special 0x25C, read at 0x0FD48A..0x0FD4FC; species are this ROM's national numbers) */
export function showId(sp) {
  if (sp & 0xfff0) {
    if (sp === 540) return 0x19;                    // Sewaddle
    if (sp > 540) return sp === 543 ? 0x1a : 0x15;  // Venipede
    if (sp === 123) return 0x1d;                    // Scyther
    return sp === 127 ? 0x1e : 0x15;                // Pinsir
  }
  if (sp <= 10) return 0x15;                        // Caterpie (and below)
  return ({ 11: 0x17, 12: 0x1b, 13: 0x16, 14: 0x18, 15: 0x1c })[sp];   // Metapod, Butterfree, Weedle, Kakuna, Beedrill
}
