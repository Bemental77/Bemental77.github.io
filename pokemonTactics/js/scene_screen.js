// pokemonTactics/js/scene_screen.js -- THE MESSAGE BOX OF A STORY SCENE: a ROM script string laid out the way the game prints it, box by box, and the
// controls of a scene (site choices, the labels in words.js).
//
//   textScreens(rom, ops, addr, names) -> [{ lines: [l1, l2], from }]   the ROM string at `addr` cut into the screens the game shows: {FE} the next line,
//                                        {FA} scroll (the second line moves up), {FB} a new box; {FD}{nn} the name buffers (names.player / rival /
//                                        str[0..2]); {FC}{nn} control codes (colour, pause, sound: not letters) dropped whole. `from` = the first line of
//                                        the screen that is new (a scrolled screen keeps the line it scrolled up). Cached per (addr, names).
//   glyphs(s) -> [unit]                  a line split into printed units ({TOKEN} glyphs of the ROM font count as one)
//   SCENE_KEYS                           A: next box; B held: fast-forward (text at once, movement 4x); START: skip the scene; SELECT: the Chronicle
//
// NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module.

import { decodeText } from '../../pokemonarena/js/charset.js';

export const SCENE_KEYS = Object.freeze({ next: 'a', fast: 'b', skip: 'start', chronicle: 'select' });
export const FAST = 4;                         // site choice: B held runs movement 4x and prints a box at once
export const TEXT_RATE = 1;                    // site choice: letters printed per frame (FireRed's MID text speed prints about one per frame)

const cache = new Map();
/** The screens of the ROM string at `addr` (see above). */
export function textScreens(rom, ops, addr, names = {}) {
  if (!(addr >= 0 && addr < rom.length)) return [{ lines: ['', ''], from: 0 }];
  const key = addr + '|' + (names.player || '') + '|' + (names.rival || '') + '|' + (names.str || []).join('\u0001') + '|' + JSON.stringify(names.buf || null);
  if (cache.has(key)) return cache.get(key);
  const T = ops.textCodes, screens = [];
  let cur = ['', ''], line = 0, from = 0, run = [];
  const flush = () => { if (run.length) { cur[line] += decodeText(Uint8Array.from([...run, 0xff])).replace(/\n/g, ''); run = []; } };
  const push = () => { screens.push({ lines: cur, from }); };
  let e = addr;
  for (let n = 0; n < 2000 && e < rom.length; n++, e++) {
    const b = rom[e];
    if (b === T.end) break;
    if (b === T.ext) { flush(); e += (T.extLen[rom[e + 1]] || 1); continue; }
    if (b === T.buf) {
      flush(); const k = rom[e + 1]; e++;
      // [teach] names.buf: a battle string's own buffer codes (the catching demonstration: {B_DEF_NAME}, {B_LAST_ITEM}) read before the field codes
      if (names.buf && names.buf[k] !== undefined) { cur[line] += names.buf[k]; continue; }
      cur[line] += k === T.player ? (names.player || '') : k === T.rival ? (names.rival || '') : k === T.str1 ? ((names.str || [])[0] || '') : k === T.str2 ? ((names.str || [])[1] || '') : k === T.str3 ? ((names.str || [])[2] || '') : '';
      continue;
    }
    if (b === T.line) { flush(); if (line === 0) line = 1; else { push(); cur = [cur[1], '']; from = 1; line = 1; } continue; }
    if (b === T.scroll) { flush(); push(); cur = [cur[1], '']; from = 1; line = 1; continue; }
    if (b === T.box) { flush(); push(); cur = ['', '']; from = 0; line = 0; continue; }
    run.push(b);
  }
  flush(); push();
  const out = screens.map((s) => ({ lines: s.lines.map((l) => l.replace(/\s+$/, '')), from: s.from }));
  // [teach] a battle line (names.buf) ends on its own prompt ({PAUSE_UNTIL_PRESS} / \p): the empty box after it is not a screen of its own
  if (names.buf && out.length > 1 && !out[out.length - 1].lines.some(Boolean)) out.pop();
  if (cache.size > 400) cache.delete(cache.keys().next().value);
  cache.set(key, out);
  return out;
}
/** A line split into printed units: a {TOKEN} (a glyph of the ROM font) is one unit. */
export function glyphs(s) { return String(s).match(/\{[^}]*\}|[\s\S]/g) || []; }
/** The letters of a screen that print (the new lines only). */
export function screenLen(sc) { let n = 0; for (let i = sc.from; i < 2; i++) n += glyphs(sc.lines[i]).length; return n; }
/** The lines of a screen with `shown` letters printed. */
export function screenAt(sc, shown) {
  const out = sc.lines.slice();
  let left = shown;
  for (let i = sc.from; i < 2; i++) { const g = glyphs(sc.lines[i]); out[i] = g.slice(0, Math.max(0, left)).join(''); left -= g.length; }
  return out;
}
