// pokemonTactics/js/romlines.js -- ROM LINES THE BATTLE TEXT TABLE (pokemonarena/js/battle_text.js) DOES NOT CARRY: the level-up lines, the learned /
// forgot lines, the catch line, the white-out line, and the rival's name. Each is read from the visitor's ROM at runtime and composed like a ROM
// message (its 0xFD placeholders filled in).
//
//   const L = romLines(rom);         // rom: the SoulGold v1.1.1 bytes
//   L.grew(name, level)              "<name> grew to Lv. <level>!"            (battle message table, 0x44382e)
//   L.learned(name, move)            "<name> learned <move>!"                 (battle message table, 0x443819)
//   L.forgot(name, move)             "<name> forgot <move>..."                (battle message table, 0x443761)
//   L.caught(name)                   "Gotcha! <name> was caught!"             (battle message table, 0x441d14)
//   L.whiteout(player)               "<player> is out of usable Pokemon! / <player> whited out!"   (field text, 0x31b26e)
//   [t5] THE LEARN PROMPT (a fifth level-up move: RULES.md "Moves"), the battle message table's own lines:
//   L.wantLearn(name, move)          "<name> wants to learn the move <move>."  (0x4437d3)
//   L.fourMoves(name)                "However, <name> already knows four moves."  (0x4437ab)
//   L.replaceAsk(move)               "Should another move be forgotten and replaced with <move>?"  (0x443773)
//   L.notLearn(name, move)           "<name> did not learn <move>."           (0x443717)
//   L.whichForget()                  "Which move should be forgotten?"         (0x3bf4dc)
//   L.rival                          the rival's name as the ROM's own dialogue spells it ("<name>: ..." at 0x378451), or null
//   L.report()                       { key: 'pinned' | 'found' | 'missing' }
//
// HOW A LINE IS FOUND. Each line has a PINNED offset (found by searching the ROM for the line's words, tools probe notes in RULES.md "ROM lines") and a
// search key: the words the decoded string must contain. At the pinned offset the string is decoded and checked against the key; if it does not match
// (another build of the ROM) the whole ROM is searched for the key's first words and the string around them is used; if THAT fails the line is
// 'missing' and the caller's own fallback is used (the function returns null). NOTHING ROM-DERIVED IS WRITTEN HERE: offsets and search words only.
//
// Pure ES module (browser + Node): no DOM, no clock, no storage.

import { decodeText, encodeText } from '../../pokemonarena/js/charset.js';

/** key -> { at: pinned file offset, has: words the decoded string must contain, roles: placeholder id -> argument index } */
export const LINES = Object.freeze({
  grew: Object.freeze({ at: 0x44382e, has: 'grew to Lv.', roles: Object.freeze({ 0: 0, 1: 1 }) }),
  learned: Object.freeze({ at: 0x443819, has: 'learned', roles: Object.freeze({ 0: 0, 1: 1 }) }),
  forgot: Object.freeze({ at: 0x443761, has: 'forgot', roles: Object.freeze({ 0: 0, 1: 1 }) }),
  caught: Object.freeze({ at: 0x441d14, has: 'was caught!', roles: Object.freeze({ 0x39: 0 }) }),
  whiteout: Object.freeze({ at: 0x31b26e, has: 'whited out!', roles: Object.freeze({ 1: 0 }) }),
  // [t5] the learn prompt
  wantLearn: Object.freeze({ at: 0x4437d3, has: 'wants to learn the move', roles: Object.freeze({ 0: 0, 1: 1 }) }),
  fourMoves: Object.freeze({ at: 0x4437ab, has: 'already knows four moves', roles: Object.freeze({ 0: 0 }) }),
  replaceAsk: Object.freeze({ at: 0x443773, has: 'Should another move be forgotten', roles: Object.freeze({ 1: 0 }) }),
  notLearn: Object.freeze({ at: 0x443717, has: 'did not learn', roles: Object.freeze({ 0: 0, 1: 1 }) }),
  whichForget: Object.freeze({ at: 0x3bf4dc, has: 'Which move should be forgotten?', roles: Object.freeze({}) }),
});
/** The rival speaks in the ROM's own scripts as "<name>: ..." (the SoulGold hack's rival dialogue); pinned at RIVAL_AT, checked to be letters + ':'. */
export const RIVAL_AT = 0x378451;

const SEARCH_MAX = 1 << 25;
/** The raw string at `o` (up to its 0xFF, at most 400 bytes) -> parts: { text } runs and { ph: id } placeholders; '\\p' = a new page, '\n' = a new line. */
function parse(rom, o) {
  const parts = []; let run = [];
  const flush = () => { if (run.length) { parts.push({ text: decodeText(Uint8Array.from(run)) }); run = []; } };
  for (let i = o, n = 0; i < rom.length && n < 400; i++, n++) {
    const b = rom[i];
    if (b === 0xff) break;
    if (b === 0xfd) { flush(); parts.push({ ph: rom[i + 1] }); i++; continue; }
    if (b === 0xfb) { flush(); parts.push({ text: '\\p' }); continue; }
    if (b === 0xfe || b === 0xfa) { flush(); parts.push({ text: '\n' }); continue; }
    if (b === 0xfc) {           // an extended control code: its argument bytes are skipped (0x0b PLAY_BGM / 0x10: 2, 0x08 PAUSE / 0x0c ESCAPE / ..: 1, the rest: 0)
      flush(); const c = rom[i + 1]; i += 1 + (c === 0x0b || c === 0x10 ? 2 : c === 0x01 || c === 0x02 || c === 0x03 || c === 0x08 || c === 0x0c || c === 0x0d || c === 0x0e ? 1 : 0); continue;
    }
    if (b === 0x00 && !run.length && !parts.length) continue;              // leading padding before the string
    run.push(b);
  }
  flush();
  return parts;
}
const plain = (parts) => parts.map((p) => (p.text !== undefined ? p.text : '{}')).join('');
/** The start of the 0xFF-terminated string that holds byte `h` (back to the previous 0xFF, at most 200 bytes). */
function startOf(rom, h) { let s = h; while (s > 0 && rom[s - 1] !== 0xff && h - s < 200) s--; return s; }

export function romLines(rom) {
  const report = {}, found = {};
  for (const [key, L] of Object.entries(LINES)) {
    let parts = null;
    try { const p = parse(rom, L.at); if (plain(p).includes(L.has)) { parts = p; report[key] = 'pinned'; } } catch (_e) { parts = null; }
    if (!parts) {
      try {
        const needle = encodeText(L.has).slice(0, -1);
        outer: for (let i = 0; i < Math.min(rom.length, SEARCH_MAX) - needle.length; i++) {
          for (let k = 0; k < needle.length; k++) if (rom[i + k] !== needle[k]) continue outer;
          const p = parse(rom, startOf(rom, i));
          if (plain(p).includes(L.has)) { parts = p; report[key] = 'found'; break; }
        }
      } catch (_e) { parts = null; }
    }
    if (!parts) report[key] = 'missing';
    found[key] = parts;
  }
  const compose = (key, args) => {
    const parts = found[key], L = LINES[key];
    if (!parts) return null;
    let s = parts.map((p) => (p.text !== undefined ? p.text : L.roles[p.ph] !== undefined ? String(args[L.roles[p.ph]]) : '')).join('');
    s = s.replace(/[ ]+\n/g, '\n').replace(/^\s+/, '').replace(/(\\p|\s)+$/, '');
    return s;
  };
  let rival = null;
  try {
    const p = parse(rom, RIVAL_AT), t = plain(p), m = /^([A-Za-z][A-Za-z .'-]{1,11}): /.exec(t);
    rival = m ? m[1] : null;
  } catch (_e) { rival = null; }
  return {
    grew: (name, level) => compose('grew', [name, level]),
    learned: (name, move) => compose('learned', [name, move]),
    forgot: (name, move) => compose('forgot', [name, move]),
    caught: (name) => compose('caught', [name]),
    whiteout: (player) => compose('whiteout', [player]),
    wantLearn: (name, move) => compose('wantLearn', [name, move]),   // [t5]
    fourMoves: (name) => compose('fourMoves', [name]),
    replaceAsk: (move) => compose('replaceAsk', [move]),
    notLearn: (name, move) => compose('notLearn', [name, move]),
    whichForget: () => compose('whichForget', []),
    rival,
    report: () => ({ ...report, rival: rival ? 'pinned' : 'missing' }),
  };
}
