// pokemonTactics/js/gear.js -- (gear) THE POKeGEAR: SoulGold's own (RULES.md "The Pokégear"). Read from the ROM:
//
//   the START menu     the hack's table at 0x08F3C7CC ({name, callback} pairs): Pokédex, Pokémon, Bag, Pokégear (its word at 0x08F3C858), ...;
//                      the menu holds the Pokégear row once flag 0x98E is set (0x248092)
//   the apps           four screens (0x1E9820 / 0x1EA28C): the map, the Dexnav (flags 0x98D and 0x36B), the trophies, the radio; their names and the
//                      pad's buttons beside them in the table at 0x087C4CE8 (Map UP, DexNav RIGHT, Trophies DOWN, Radio LEFT): the Pokégear opens on
//                      the four and a button opens its app (SITE LAYOUT: the names around the screen's middle, each by its button); B goes back
//   THE MAP            the region map (world.js's picture) with a cursor on the place the player is; the pad moves it from place to place, the
//                      place's ROM name below (SITE CHOICE: the nearest place that way)
//   THE RADIO (0x1EA36C, 0x1EAA6C)
//     the dial         0..63 (LEFT / RIGHT); the stations sit at 13, 22, 32 and 41:
//                        13  Oak's Pokémon Talk (Team Rocket instead while VAR 0x4059 is 6..9)
//                        22  Pokémon Music: DJ Ben, then "Today's tune is Pokémon March!" (an even day) or "...Lullaby!" (an odd day)
//                        32  Buena's Password: on air from 18:00 to midnight (0x0FD038), else "Buena's Password is off air."
//                        41  the Unown's signal, heard only in map section 0xFA (the Ruins of Alph)
//                      anywhere else: "- - - -" and no music
//     the lines        each station's lines (up to 12), one at a time, the next every 90 frames, round again
//     Oak's talk       one of 8 shows (the pointers at 0x087C6118), drawn at random each time the station is found; a show's text is cut into
//                      lines at its line breaks
//     the password     today's (0x0FD0D8): a = days * 0x41C64E6D ^ K, b = a ^ 0x045D9F3B; group (a ^ a >> 16) % 10, word (b ^ b >> 16) % 3 of the
//                      30 at 0x0847F024 (K: a number the ROM keeps in the save)
//     the songs        Oak 0x36A, March 0x367, Lullaby 0x366, Buena 0x36B, the Unown 0x368, Team Rocket 0x360; noise stops the music
//
// Pure ES module: no DOM, no clock, no storage.

export const GEAR_ROM = Object.freeze({
  emer: Object.freeze({
    flag: 0x98e, name: 0xf3c858,
    apps: Object.freeze({ names: Object.freeze([0x7c4e74, 0x7c4e6c, 0x7c4e60, 0x7c4e58]), ids: Object.freeze(['map', 'dexnav', 'trophy', 'radio']), keys: Object.freeze(['up', 'right', 'down', 'left']), glyphs: Object.freeze([6, 9, 7, 8]), dexnav: Object.freeze([0x98d, 0x36b]) }),
    radio: Object.freeze({
      title: 0x7c4e58, back: 0x7c4cda, dialMax: 63, lineFrames: 90, maxLines: 12,
      stations: Object.freeze([[13, 1], [22, 2], [32, 3], [41, 4]]),
      unownSection: 0xfa, rocketVar: 0x4059, rocketFrom: 6, rocketTo: 9,
      names: Object.freeze({ 0: 0x7c60bc, 1: 0x7c6084, 2: 0x7c6098, 3: 0x7c60a8, 4: 0x7c607c, 5: 0x7c60c4 }),
      oak: 0x7c6118, oakCount: 8,
      music: Object.freeze([0x7c6138, 0x7c6154]), march: 0x7c60d0, lullaby: 0x7c60f0,
      buena: Object.freeze([0x7c616c, 0x7c6180, 0x7c619c, -1, 0x7c61b4, 0x7c61cc]), pwLine: 0x7c6168, buenaOff: Object.freeze([0x7c61e8, 0x7c6208]), onAir: Object.freeze([18, 24]),
      unown: Object.freeze([0x7c6228, 0x7c6248]), rocket: Object.freeze([0x7c6268, 0x7c6278, 0x7c6288, 0x7c62ac, 0x7c62cc]),
      passwords: 0x47f024, pwGroups: 10, pwWords: 3,
      songs: Object.freeze({ 1: 0x36a, march: 0x367, lullaby: 0x366, 3: 0x36b, 4: 0x368, 5: 0x360 }),
    }),
  }),
});
const u32 = (rom, o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0;
const ptr = (rom, o) => { const p = u32(rom, o); return p >= 0x08000000 && p - 0x08000000 < rom.length ? p - 0x08000000 : -1; };

/** the hack's START table names the Pokégear where this reads it (a ROM that differs: no Pokégear) */
export function gearOk(rom, T) {
  if (!rom || !T || rom.length < T.radio.passwords + 4 * 30) return false;
  return ptr(rom, 0xf3c7e4) === T.name && ptr(rom, T.radio.passwords) > 0 && ptr(rom, T.radio.oak) > 0;
}
/** the map's cursor: the place nearest `from` in the pad's direction (centres; the other axis counts double) -> its index, or `from` when none */
export function nodeToward(nodes, from, dir) {
  const a = nodes[from]; if (!a) return from;
  const dx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0, dy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
  let best = from, bd = Infinity;
  nodes.forEach((n, i) => {
    if (i === from || !n || !n.box) return;
    const ex = n.cx - a.cx, ey = n.cy - a.cy, along = ex * dx + ey * dy, side = Math.abs(dx ? ey : ex);
    if (along <= 0) return;
    const d = along + 2 * side;
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}
/** a ROM line with its button pictures (F8 nn) left out -> the bytes, 0xFF-ended */
export function noKeys(rom, at) { const out = []; for (let a = at; a < rom.length && out.length < 80 && rom[a] !== 0xff; a++) { if (rom[a] === 0xf8) { a++; continue; } out.push(rom[a]); } out.push(0xff); return Uint8Array.from(out); }
/** the station the dial is on: 0 noise, 1 Oak, 2 music, 3 Buena, 4 the Unown, 5 Team Rocket */
export function stationAt(R, dial, { section = -1, rocketVar = 0 } = {}) {
  const hit = R.stations.find((s) => s[0] === dial);
  if (!hit) return 0;
  const k = hit[1];
  if (k === 1 && rocketVar >= R.rocketFrom && rocketVar <= R.rocketTo) return 5;
  if (k === 4) return section === R.unownSection ? 4 : 0;
  return k;
}
/** today's password: its index in the 30 (0x0FD0D8) */
export function passwordIndex(days, key = 0) {
  const a = (Math.imul(days | 0, 0x41c64e6d) ^ (key >>> 0)) >>> 0, b = (a ^ 0x045d9f3b) >>> 0;
  const g = ((a ^ (a >>> 16)) >>> 0) % 10, w = ((b ^ (b >>> 16)) >>> 0) % 3;
  return g * 3 + w;
}
/** a show's text cut where the ROM cuts it (0xFA..0xFC, 0xFE) -> [[start, end)] byte ranges */
export function cutLines(rom, at, max = 12) {
  const out = []; let a = at, s = at;
  for (let n = 0; n < 2000 && out.length < max; n++, a++) {
    const b = rom[a];
    if (b === 0xff || b === 0xfe || (b >= 0xfa && b <= 0xfc)) { if (a > s) out.push([s, a]); s = a + 1; if (b === 0xff) break; }
  }
  return out;
}
/** the station's lines and song, as the ROM fills them (text: (addr, vals) -> string, its {STR_VAR_n} filled; slice: ([a, b]) -> string) */
export function tune(R, state, { rom, text, slice, rand, days = 0, hour = 12, key = 0 }) {
  const T = (a) => text(a);
  if (state === 1) {
    const k = ((rand() >>> 16) & 7) % R.oakCount, at = ptr(rom, R.oak + 4 * k);
    return { lines: at > 0 ? cutLines(rom, at, R.maxLines).map(slice) : [], song: R.songs[1], show: k };
  }
  if (state === 2) { const odd = (days & 1) === 1; return { lines: [...R.music.map(T), T(odd ? R.lullaby : R.march)], song: odd ? R.songs.lullaby : R.songs.march }; }
  if (state === 3) {
    if (!(hour >= R.onAir[0] && hour < R.onAir[1])) return { lines: R.buenaOff.map(T), song: 0, off: true };
    const pw = ptr(rom, R.passwords + 4 * passwordIndex(days, key));
    const word = pw > 0 ? text(pw) : '';
    return { lines: R.buena.map((a) => (a < 0 ? text(R.pwLine, [word]) : T(a))), song: R.songs[3], password: word };   // "{STR_VAR_1}!"
  }
  if (state === 4) return { lines: R.unown.map(T), song: R.songs[4] };
  if (state === 5) return { lines: R.rocket.map(T), song: R.songs[5] };
  return { lines: [], song: 0 };
}
/** the radio's state: the dial, the station, its lines (shown one at a time), the song */
export function radioStart() { return { dial: 0, state: -1, lines: [], line: 0, t: 0, song: 0 }; }
