// pokemonTactics/js/trophy.js -- (trophy) THE POKeGEAR'S TROPHIES: SoulGold's own (RULES.md "The Pokégear"). Read from the ROM:
//
//   the table        121 entries of 32 bytes at 0x083EE264: { u32 id, name*, description*, u32 tier 0..3, u32 counter, u32 goal, u32 trainer (0xFFFF:
//                    none), check* (a function, or 0) }; ids are 0..0x7C, each a bit of the save's 128-bit field (SaveBlock2 + 0x346C)
//   the award        0x004458 sets the bit; once every other trophy is held, it gives 0x5B "Master of Johto" too
//   the counters     0x00490C adds to six u32 counters (SaveBlock2 + 0x3454): 0 critical hits, 1 Pokemon caught with a Ball, 2 shiny Pokemon caught,
//                    3 Day-Care Eggs received, 4 Eggs hatched, 5 Battle Tower wins. 0x00424C reads the others: 0xF4 VAR 0x411B (Berries planted),
//                    0xF5 VAR 0x4115 (the title defended), 0xF6 game stat 14 (Pokemon evolved), 0xF7 Battle Points, 0xF8 / 0xF9 game stats 31 / 22 (money
//                    spent / earned), 0xFA..0xFC the Battle Pyramid, Factory and Arcade, 0xFD the TMs in the bag (items 0x246..0x2A9, each once), 0xFE the
//                    Pokedex's caught count. A counter trophy is held once its counter reaches its goal (0x004534)
//   the checks       the other trophies' check functions, decoded by hand into CHECKS below (0x0037CC..0x003FEC): a flag, every flag of a group, one
//                    flag of a group, a VAR at least a value, a species caught (its National Pokedex number), a party Pokemon at Lv. 100 (0x003B04)
//   given directly   I Choose You! (0x0BCDC8: the starter), Peak of Power (a level-up to 100: 0x0B6A0E), Bug Catcher (first place in the Bug-Catching
//                    Contest: 0x0FD30A), Champion (0x004900: the Hall of Fame), a rematch trophy when its trainer is beaten (0x004AA0)
//   the screen       "Trophies" (0x087C4E60), "Locked" (0x083F0740), "{STR_VAR_1}/{STR_VAR_2}" (0x083F0748)
// This game has no Battle Tower, Pyramid, Factory, Arcade, Battle Café, Endless Challenge or Battle Points, and no shiny Pokemon: those trophies stay
// locked, as does every trophy whose condition is not decoded here (NEVER), and so "Master of Johto" with them.
// Pure ES module: no DOM, no clock, no storage.

export const TROPHY_ROM = Object.freeze({
  emer: Object.freeze({
    table: 0x3ee264, count: 121, stride: 32, all: 0x5b,
    title: 0x7c4e60, locked: 0x3f0740, frac: 0x3f0748,
    tmFirst: 0x246, tmCount: 100,
  }),
});
// the check functions, by trophy id (hex): f flag, any one flag of the group, every flag of the group, v [var, at least], sp [species ids: each caught]
const g = (a, b) => Array.from({ length: b - a + 1 }, (_x, i) => a + i);
export const CHECKS = Object.freeze({
  0x0d: { any: g(0x942, 0x946) }, 0x5d: { all: g(0x942, 0x946) },                                     // Say Cheese! / Autophotographer (0x0039B8 / 0x0038D8)
  0x21: { all: [0x993] }, 0x22: { all: [0x994] }, 0x23: { all: [0x995] }, 0x24: { all: [0x996] },       // the eight Johto badges
  0x25: { all: [0x997] }, 0x26: { all: [0x998] }, 0x27: { all: [0x999] }, 0x28: { all: [0x99a] },
  0x48: { all: [0x31e] },                                                                              // Masterpiece (0x003928)
  0x4b: { all: [0x117, 0x118] },                                                                       // Master of Moves (0x003904)
  0x32: { all: [0x2a2, 0x2a7, 0x355, 0x354, 0x356] },                                                  // Now I'm the Expert (0x0038B0, the list at 0x083EE20C)
  0x75: { all: g(0x1027, 0x102a) }, 0x7b: { all: g(0x1034, 0x1037) }, 0x72: { all: g(0x1022, 0x1024) }, 0x7c: { all: [0x1032, 0x1033] },
  0x47: { v: [0x40e1, 3] }, 0x5c: { v: [0x4073, 5] },                                                 // Buena Superfan / Travelling Healer (0x003AEC / 0x003AD4)
  0x61: { lv: 100 },                                                                                   // Peak of Power (0x003B04)
  0x44: { sp: [0x83] }, 0x4c: { sp: [0x96] }, 0x4d: { sp: [0x97] }, 0x50: { sp: [0xf3] }, 0x4f: { sp: [0xf4] }, 0x4e: { sp: [0xf5] },
  0x1f: { sp: [0xf9] }, 0x20: { sp: [0xfa] }, 0x34: { sp: [0xfb] }, 0x3b: { sp: [0x179] }, 0x39: { sp: [0x17a] }, 0x3a: { sp: [0x17b] },
  0x69: { sp: [0x17c, 0x17d] }, 0x73: { sp: [0x17e] }, 0x74: { sp: [0x17f] }, 0x3d: { sp: [0x180] }, 0x53: { sp: [0x181] },
  0x42: { sp: [0x1e0] }, 0x41: { sp: [0x1e1] }, 0x43: { sp: [0x1e2] }, 0x55: { sp: [0x1e3] }, 0x56: { sp: [0x1e4] }, 0x76: { sp: [0x1e7] },
  0x3f: { sp: [0x1e5] }, 0x3c: { sp: [0x1e6] }, 0x57: { sp: [0x1e8] }, 0x49: { sp: [0x1e9] }, 0x58: { sp: [0x1eb] }, 0x59: { sp: [0x1ec] },
  0x45: { sp: [0x1ee] }, 0x6d: { sp: [0x27e] }, 0x6e: { sp: [0x27f] }, 0x6a: { sp: [0x280] }, 0x6f: { sp: [0x288] }, 0x6c: { sp: [0x2d0] },
  0x63: { sp: [0x321] }, 0x70: { sp: [0x327] }, 0x65: { sp: [0x322] }, 0x3e: { sp: [0x573] }, 0x40: { sp: [0x588] },
  // the legendary birds' trophies have no check (their award is not found in this ROM's code): held here when the bird is caught (INFERRED from the text)
  0x35: { sp: [0x90] }, 0x37: { sp: [0x91] }, 0x36: { sp: [0x92] },
});
export const GIVEN = Object.freeze({ starter: 0x00, lv100: 0x61, contest: 0x64, champion: 0x33 });
export const NEVER_COUNTERS = Object.freeze([2, 5, 0xf7, 0xfa, 0xfb, 0xfc]);   // shiny, the Battle Tower, Battle Points, the Pyramid, Factory, Arcade
const u32 = (rom, o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0;
const ptr = (rom, o) => { const p = u32(rom, o); return p >= 0x08000000 && p - 0x08000000 < rom.length ? p - 0x08000000 : -1; };

/** the ROM's table, read where this expects it (a ROM that differs: no trophies) */
export function trophyOk(rom, T) {
  if (!rom || !T || rom.length < T.table + T.count * T.stride) return false;
  for (let i = 0; i < T.count; i++) { const o = T.table + i * T.stride; if (u32(rom, o) > 0x7f || ptr(rom, o + 4) < 0 || ptr(rom, o + 8) < 0 || u32(rom, o + 12) > 3) return false; }
  return u32(rom, T.table + (T.count - 1) * T.stride) === T.all;
}
/** the table -> [{ id, name, desc (ROM offsets), tier, counter (0xFF none), goal, trainer (-1 none) }] in the ROM's order */
export function readTrophies(rom, T) {
  const out = [];
  for (let i = 0; i < T.count; i++) {
    const o = T.table + i * T.stride, tr = u32(rom, o + 24) & 0xffff;
    out.push({ id: u32(rom, o), name: ptr(rom, o + 4), desc: ptr(rom, o + 8), tier: u32(rom, o + 12), counter: u32(rom, o + 16) & 0xff, goal: u32(rom, o + 20), trainer: tr === 0xffff ? -1 : tr });
  }
  return out;
}
/** the saved record: { got: [ids], n: { [counter]: number } } (S.trophy) */
export function trophyState(S) {
  if (!S.trophy || typeof S.trophy !== 'object') S.trophy = { got: [], n: {} };
  if (!Array.isArray(S.trophy.got)) S.trophy.got = [];
  if (!S.trophy.n || typeof S.trophy.n !== 'object') S.trophy.n = {};
  return S.trophy;
}
export function validTrophy(P) {
  if (!P || typeof P !== 'object' || !Array.isArray(P.got) || !P.n || typeof P.n !== 'object' || Array.isArray(P.n)) return false;
  return P.got.length <= 128 && P.got.every((x) => Number.isInteger(x) && x >= 0 && x <= 0x7f) && Object.entries(P.n).every(([k, v]) => /^\d+$/.test(k) && +k <= 0xff && Number.isInteger(v) && v >= 0 && v <= 0xffffffff);
}
/** a counter's ROM part (counters 0..5 and the money: the record keeps them) -> the record's counter, added to (the ROM's u32 stops at its top) */
export function trophyAdd(S, counter, amount) {
  if (!(amount > 0)) return;
  const R = trophyState(S), k = String(counter);
  R.n[k] = Math.min(0xffffffff, (R.n[k] | 0) + Math.floor(amount));
}
/** a trophy given directly (the starter, the contest, the Hall of Fame, a rematch, Lv. 100) -> true when it is new */
export function trophyGive(S, id) {
  const R = trophyState(S);
  if (R.got.includes(id)) return false;
  R.got.push(id); return true;
}
/** a counter's value. ctx: { var(id), tms(), caughtCount() } */
export function counterValue(S, counter, ctx) {
  const n = (k) => ((S.trophy && S.trophy.n && S.trophy.n[String(k)]) | 0) >>> 0;
  if (counter <= 5 || counter === 0xf6 || counter === 0xf8 || counter === 0xf9) return NEVER_COUNTERS.includes(counter) ? 0 : n(counter);
  if (counter === 0xf4) return ctx.var(0x411b);
  if (counter === 0xf5) return ctx.var(0x4115);
  if (counter === 0xfd) return ctx.tms();
  if (counter === 0xfe) return ctx.caughtCount();
  return 0;
}
/** one trophy's condition now (not the held record). ctx: { flag(f), var(v), caught(species), level100(), starter(), champion(), beaten(trainer), tms(),
 *  caughtCount() } */
export function trophyMet(t, S, ctx) {
  if (t.counter !== 0xff) return !NEVER_COUNTERS.includes(t.counter) && t.goal > 0 && counterValue(S, t.counter, ctx) >= t.goal;
  if (t.trainer >= 0) return !!ctx.beaten(t.trainer);
  if (t.id === GIVEN.starter) return !!ctx.starter();
  if (t.id === GIVEN.champion) return !!ctx.champion();
  const C = CHECKS[t.id];
  if (!C) return false;
  if (C.all) return C.all.every((f) => ctx.flag(f));
  if (C.any) return C.any.some((f) => ctx.flag(f));
  if (C.v) return ctx.var(C.v[0]) >= C.v[1];
  if (C.lv) return !!ctx.level100();
  if (C.sp) return C.sp.every((sp) => ctx.caught(sp));
  return false;
}
/** every trophy whose condition holds now and is not yet held -> given; then "Master of Johto" when every other one is held. -> the new ids */
export function trophyCheck(S, list, ctx) {
  const R = trophyState(S), fresh = [];
  for (const t of list) if (!R.got.includes(t.id) && t.id !== TROPHY_ROM.emer.all && trophyMet(t, S, ctx)) { R.got.push(t.id); fresh.push(t.id); }
  if (!R.got.includes(TROPHY_ROM.emer.all) && list.every((t) => t.id === TROPHY_ROM.emer.all || R.got.includes(t.id))) { R.got.push(TROPHY_ROM.emer.all); fresh.push(TROPHY_ROM.emer.all); }
  return fresh;
}
/** the TMs in a bag (each TM once): items tmFirst .. tmFirst + tmCount - 1 with a count above 0, over any number of bags */
export function tmsHeld(T, ...bags) {
  const seen = new Set();
  for (const b of bags) if (b && typeof b === 'object') for (const k of Object.keys(b)) { const it = +k; if (it >= T.tmFirst && it < T.tmFirst + T.tmCount && (b[k] | 0) > 0) seen.add(it); }
  return seen.size;
}
