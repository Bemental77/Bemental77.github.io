// pokemonTactics/js/friend_rom.js -- THE FRIENDSHIP RATERS (RULES.md "Friendship"): who tells the player how much their first Pokemon likes
// them, in each zone's ROM words, and where.
//   Johto: the friendship checker's seven lines in SoulGold (Emerald's rater script, 0x2DCF6B ..), at Goldenrod City (HGSS's checker lives there).
//   Kanto: DAISY in Pallet Town (FireRed: "Your POKeMON grow to love you ... may I see your first POKeMON?", then her seven lines, 0x18DA16 ..).
// The seven lines go from worst to best by the games' scale (pokeemerald / pokefirered: 0; 1-49; 50-99; 100-149; 150-199; 200-254; 255).
import { romFill } from './mart.js';

export const RATER = Object.freeze({
  johto: Object.freeze({ node: 'goldenrod', rom: 'sg', intro: 0, lines: Object.freeze([0x2dd109, 0x2dd0b2, 0x2dd073, 0x2dd03d, 0x2dcffb, 0x2dcfbc, 0x2dcf6b]) }),
  'kanto-uv': Object.freeze({ node: 'pallet', rom: 'uv', intro: 0x18d9a5, lines: Object.freeze([0x18dbdd, 0x18db88, 0x18db2e, 0x18daf3, 0x18dabe, 0x18da73, 0x18da16]) }),
});
export const raterAt = (zone, nodeId) => { const r = RATER[zone]; return r && r.node === nodeId ? r : null; };
/** the scale: 0 .. 6 (worst .. best) */
export function rateOf(f) { return f <= 0 ? 0 : f < 50 ? 1 : f < 100 ? 2 : f < 150 ? 3 : f < 200 ? 4 : f < 255 ? 5 : 6; }
/** the rater's talk for friendship f: the ROM lines ({FD}01 the player, 06 the rival) */
export function raterTalk(rom, R, f, player = '', rival = '') {
  if (!rom || !R) return [];
  const codes = { 1: player, 6: rival }, out = [];
  if (R.intro) out.push(romFill(rom, R.intro, [], codes));
  out.push(romFill(rom, R.lines[rateOf(f)], [], codes));
  return out.filter(Boolean);
}
