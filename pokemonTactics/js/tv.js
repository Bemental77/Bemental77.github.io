// pokemonTactics/js/tv.js -- THE TEACHY TV / HOW TO PLAY screen's rules (RULES.md "The Teachy TV and HOW TO PLAY"): a list of programs, each a run of
// pages, A / B / taps. Pure, JSON model: campaign.js keeps `c.tv` and calls these; campaign_screen.js draws the view through tv_screen.js.
//
//   tvRows(rom)                       -> the list's rows: the ROM's programs (rom.titles, the TEACHY TV's own short list), a SITE GUIDE heading, the
//                                        site's programs (words.js GUIDE), then the ROM's CANCEL (or BACK on HOW TO PLAY: rom = null)
//   newTv(kind, from)                 -> the state: kind 'teachy' | 'howto', from 'bag' | 'world' | 'ow' (where B returns to)
//   tvPress(tv, action, rom)          -> { tv, close: bool, sound: null | 'move' | 'select' | 'back' }   (tv unchanged in place: a new object)
//   tvPointer(tv, hit, rom)           -> the same, for a tap on a list row (hit.i) or on a page (hit.page)
//   tvView(tv, rom)                   -> what tv_screen.js draws (strings: the ROM's titles / words, words.js keys resolved)
//   pagesOf(tv, prog, rom)            -> how many pages a program has
// rom = null (HOW TO PLAY) or { titles: [ROM title], cancel: ROM text, screens: [[{ lines: [two ROM lines] }] per ROM program] }.

import { GUIDE, word } from './words.js';

export const TV_GEOM = Object.freeze({
  list: Object.freeze({ x: 20, y: 12, w: 200, h: 80, pitch: 16, rows: 5 }),      // inside the TV's screen (the ROM picture's screen area)
  page: Object.freeze({ x: 24, y: 12, w: 192, pitch: 16, lines: 5 }),             // a site page's lines
  box: Object.freeze({ x: 20, y: 120, w: 200, pitch: 16 }),                       // the TV's message box: two lines
  caption: Object.freeze({ x: 6, y: 4, w: 228, pitch: 14 }),                      // a demo page's caption window (over the battle frame)
});
const clone = (v) => JSON.parse(JSON.stringify(v));

export function tvRows(rom) {
  const rows = [];
  if (rom) { rom.titles.forEach((t, i) => rows.push({ kind: 'rom', i, label: t })); rows.push({ kind: 'head', label: word('tvSite') }); }
  GUIDE.forEach((g, i) => rows.push({ kind: 'site', i, label: word(g.title) }));
  rows.push({ kind: 'cancel', label: rom ? rom.cancel : word('back') });
  return rows;
}
export function newTv(kind, from) {
  const tv = { kind, from, cur: 0, top: 0, prog: null, page: 0 };
  return tv;
}
export function pagesOf(prog, rom) {
  if (!prog) return 0;
  if (prog.kind === 'rom') return rom && rom.screens[prog.i] ? rom.screens[prog.i].length : 0;
  return GUIDE[prog.i] ? GUIDE[prog.i].pages.length : 0;
}
function scroll(tv, n) {
  const R = TV_GEOM.list.rows;
  tv.top = Math.max(0, Math.min(tv.top | 0, n - R));
  if (tv.cur < tv.top) tv.top = tv.cur;
  if (tv.cur >= tv.top + R) tv.top = tv.cur - R + 1;
}
function open(tv, row) {
  if (row.kind === 'rom' || row.kind === 'site') { tv.prog = { kind: row.kind, i: row.i }; tv.page = 0; return 'select'; }
  return null;
}
export function tvPress(tv0, action, rom) {
  const tv = clone(tv0), rows = tvRows(rom);
  if (!tv.prog) {
    const ud = action === 'up' ? -1 : action === 'down' ? 1 : 0;
    if (ud) {
      let k = tv.cur;
      for (let n = 0; n < rows.length; n++) { k = (k + rows.length + ud) % rows.length; if (rows[k].kind !== 'head') break; }   // the heading is skipped
      tv.cur = k; scroll(tv, rows.length);
      return { tv, close: false, sound: 'move' };
    }
    if (action === 'b') return { tv, close: true, sound: 'back' };
    if (action !== 'a' && action !== 'start') return { tv, close: false, sound: null };
    const row = rows[tv.cur];
    if (!row || row.kind === 'cancel') return { tv, close: true, sound: 'back' };
    return { tv, close: false, sound: open(tv, row) };
  }
  const n = pagesOf(tv.prog, rom);
  if (action === 'b') { tv.prog = null; tv.page = 0; return { tv, close: false, sound: 'back' }; }
  if (action === 'left' || action === 'up') { if (tv.page > 0) { tv.page--; return { tv, close: false, sound: 'move' }; } return { tv, close: false, sound: null }; }
  if (action === 'a' || action === 'start' || action === 'right' || action === 'down') {
    tv.page++;
    if (tv.page >= n) { tv.prog = null; tv.page = 0; }                       // after the last page: back to the list, on the same row
    return { tv, close: false, sound: 'select' };
  }
  return { tv, close: false, sound: null };
}
/** a tap: on a list row (hit.i, the row index) it chooses that row; on a page (hit.page) it is A */
export function tvPointer(tv0, hit, rom) {
  if (hit && hit.page) return tvPress(tv0, 'a', rom);
  if (!hit || !Number.isInteger(hit.i) || tv0.prog) return { tv: clone(tv0), close: false, sound: null };
  const rows = tvRows(rom), row = rows[hit.i];
  if (!row || row.kind === 'head') return { tv: clone(tv0), close: false, sound: null };
  const tv = clone(tv0); tv.cur = hit.i; scroll(tv, rows.length);
  return tvPress(tv, 'a', rom);
}
export function tvView(tv, rom) {
  const rows = tvRows(rom), L = TV_GEOM.list;
  const v = { kind: tv.kind, mode: tv.prog ? 'page' : 'list' };
  if (!tv.prog) {
    const top = Math.max(0, Math.min(tv.top | 0, Math.max(0, rows.length - L.rows)));
    v.list = { ...L, top, total: rows.length, cursor: tv.cur - top, rows: rows.slice(top, top + L.rows).map((r, k) => ({ label: r.label, head: r.kind === 'head', rom: r.kind === 'rom' || (r.kind === 'cancel' && !!rom), on: top + k === tv.cur })) };
    const cur = rows[tv.cur];
    v.box = [cur && cur.kind === 'site' ? word('tvSiteNote') : '', word('tvKeys')];
    v.hits = v.list.rows.map((r, k) => ({ i: top + k, x: L.x, y: L.y + k * L.pitch, w: L.w, h: L.pitch })).filter((h, k) => !v.list.rows[k].head);
    return v;
  }
  const n = pagesOf(tv.prog, rom);
  v.hits = [{ page: true, x: 0, y: 0, w: 240, h: 160 }];
  if (tv.prog.kind === 'rom') {
    const s = rom.screens[tv.prog.i][Math.min(tv.page, n - 1)];
    v.rom = { title: rom.titles[tv.prog.i], lines: s ? s.lines.slice(0, 2) : ['', ''], page: tv.page, pages: n };
    return v;
  }
  const g = GUIDE[tv.prog.i], p = g.pages[Math.min(tv.page, n - 1)];
  v.site = { id: g.id, title: word(g.title), lines: p.lines.map((k) => word(k)), demo: p.demo, page: tv.page, pages: n, num: word('tvPage', { a: tv.page + 1, b: n }) };
  return v;
}
