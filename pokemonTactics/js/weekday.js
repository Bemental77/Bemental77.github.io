// pokemonTactics/js/weekday.js -- THE WEEKDAY FAMILY (RULES.md "The Weekday family"): SoulGold's seven brothers and sisters, each on the road the
// ROM's notice names ("Monday, Monica / Route 40 ..."), each asking the player to guess their favorite day from the ROM's day list and giving
// their ROM item for the right one, once. Every line and every name is the ROM's own: this file holds only offsets, the day each one's script
// takes (its compare of the choice) and the item its script gives (its setvar before the give).
//
//   WEEKDAY.johto.list       [{ node, day, item, intro, right, about, after, wrong }]
//   weekdayAt(zone, nodeId)  -> the one standing there, or null
//   dayNames(rom)            -> the ROM's seven day names (Sunday .. Saturday)
//   sibName(rom, s)          -> the name the ROM gives them (their intro line, up to its colon)
//   wkLine(rom, at, vals, player) -> one of their lines (romFill; {FA} a new line)
//   gotGift(run, s) / giveGift(run, s) -> the run with their item in the bag and their bit set in run.wk (pure)
//   openWeekday(run, s, ctx) -> P;  wkPress(P, run, action, ctx) / wkPointer(P, run, hit, ctx) -> { ui, run, close, effects };  wkView(P, run, ctx)
//   ctx: { rom, player, say(offset, vals) -> pages (string[][]), itemName(id), words { cancel } }
//
// Read from SoulGold v1.1.1's scripts (lock; faceplayer; checkflag; msgbox intro; multichoice 0x73; compare 0x8000 with 0..6; giveitem): the
// script checks no clock (the notice's days are the answer, not when they stand there), B or CANCEL ends the talk, a wrong day is its own line.
import { bagAdd } from './bag.js';
import { romFill } from './mart.js';

const S = (node, day, item, intro, right, about, after, wrong) => Object.freeze({ node, day, item, intro, right, about, after, wrong });
export const WEEKDAY = Object.freeze({
  johto: Object.freeze({
    rom: 'sg',
    days: 0x4ca708,              // seven pointers: Sunday .. Saturday (the multichoice list's names)
    obtained: 0x31bb26,          // "{PLAYER} obtained\nthe {STR}!"
    list: Object.freeze([
      S('route40', 1, 434, 0x380484, 0x3804f3, 0x380536, 0x3805a7, 0x38062f),       // Monica, Sharp Beak
      S('route29', 2, 425, 0x37267e, 0x372723, 0x372767, 0x3727df, 0x372718),       // Tuscany, Silk Scarf
      S('lake-of-rage', 3, 431, 0x393b92, 0x393bf2, 0x393c1f, 0x393c57, 0x393cb9),  // Wesley, Black Belt
      S('route36', 4, 437, 0x37e659, 0x37e6d5, 0x37e6ee, 0x37e752, 0x37e6ca),       // Arthur, Hard Stone
      S('route32', 5, 432, 0x37c33c, 0x37c3b9, 0x37c3d7, 0x37c453, 0x37c4b9),       // Frieda, Poison Barb
      S('blackthorn', 6, 438, 0x3889df, 0x388a19, 0x388a2c, 0x388a76, 0x388ac0),    // Santos, Spell Tag
      S('route37', 0, 428, 0x37ee24, 0x37eeb4, 0x37eede, 0x37ef82, 0x372718),       // Sunny, Magnet (her wrong line is Tuscany's "Not quite!")
    ]),
  }),
});

export function weekdayAt(zone, nodeId) {
  const W = WEEKDAY[zone];
  return W ? W.list.find((s) => s.node === nodeId) || null : null;
}
const indexOf = (s) => WEEKDAY.johto.list.indexOf(s);

/** the ROM's seven day names */
export function dayNames(rom) {
  const out = [];
  for (let k = 0; k < 7; k++) {
    const at = WEEKDAY.johto.days + 4 * k, p = (rom[at] | (rom[at + 1] << 8) | (rom[at + 2] << 16) | (rom[at + 3] << 24)) >>> 0;
    out.push(romFill(rom, p - 0x08000000, [], {}).trim());
  }
  return out;
}
/** their name: the ROM's intro line up to its colon ("Monica: Glad to meet you ...") */
export function sibName(rom, s) { const t = romFill(rom, s.intro, [], {}); const i = t.indexOf(':'); return i > 0 ? t.slice(0, i).trim() : t.trim(); }

/** one of their lines, as the game prints it ({FA} scrolls a line: a new line here) */
export function wkLine(rom, at, vals = [], player = '') { return rom ? romFill(rom, at, vals, { 1: player }).replace(/\{FA\}/g, '\n').replace(/^\s+/, '') : ''; }

export const gotGift = (run, s) => !!(((run && run.wk) | 0) & (1 << indexOf(s)));
export function giveGift(run, s) {
  if (gotGift(run, s)) return { ok: false, run };
  return { ok: true, run: { ...run, bag: bagAdd({ ...(run.bag || {}) }, s.item, 1), wk: ((run.wk | 0) | (1 << indexOf(s))) } };
}

/* ---- the talk (the same window and message box as the DAY-CARE's: daycare_screen.js draws it) ---- */
export const WK_GEOM = Object.freeze({
  msg: Object.freeze({ x: 0, y: 112, w: 240, h: 48 }),
  list: Object.freeze({ x: 4, y: 3, w: 100, pitch: 12, shown: 8 }),
});
const sayAll = (P, ctx, items) => { P.pages = []; for (const [at, vals] of items) P.pages.push(...ctx.say(at, vals)); P.page = 0; };
function go(P, run, step, ctx, out) {
  const s = WEEKDAY.johto.list[P.who];
  P.list = null; P.then = null;
  if (step === 'start') {
    if (gotGift(run, s)) { sayAll(P, ctx, [[s.after, []]]); P.then = 'close'; return run; }
    sayAll(P, ctx, [[s.intro, []]]); P.list = { cur: 0, n: 7 }; return run;   // the day list comes up under the intro's last page
  }
  if (step === 'close') { out.close = true; return run; }
  if (step.startsWith('day:')) {
    const d = +step.slice(4);
    if (d !== s.day) { sayAll(P, ctx, [[s.wrong, []]]); P.then = 'close'; return run; }
    const r = giveGift(run, s);
    if (!r.ok) { sayAll(P, ctx, [[s.after, []]]); P.then = 'close'; return run; }
    out.effects.push({ type: 'wkGift', item: s.item });
    sayAll(P, ctx, [[s.right, []], [WEEKDAY.johto.obtained, [ctx.itemName(s.item)]], [s.about, []]]); P.then = 'close';
    return r.run;
  }
  out.close = true; return run;
}
export function openWeekday(run, s, ctx) {
  const P = { who: indexOf(s), pages: [], page: 0, list: null, then: null };
  const out = { effects: [], close: false };
  const r = go(P, run, 'start', ctx, out);
  return { ui: P, run: r, effects: out.effects };
}
const copy = (P) => JSON.parse(JSON.stringify(P));
const lastPage = (P) => P.page >= P.pages.length - 1;
export function wkPress(P0, run, action, ctx) {
  const P = copy(P0), out = { effects: [], close: false };
  let r = run;
  const next = (step) => { r = go(P, r, step, ctx, out); };
  if (!lastPage(P)) { if (action === 'a' || action === 'b') P.page++; }
  else if (P.list) {
    const L = P.list, rows = L.n + 1;
    if (action === 'up') L.cur = (L.cur + rows - 1) % rows;
    else if (action === 'down') L.cur = (L.cur + 1) % rows;
    else if (action === 'a') next(L.cur >= L.n ? 'close' : 'day:' + L.cur);
    else if (action === 'b') next('close');
  } else if (action === 'a' || action === 'b') next(P.then || 'close');
  return { ui: P, run: r, close: out.close, effects: out.effects };
}
export function wkPointer(P0, run, hit, ctx) {
  if (!hit) return { ui: P0, run, close: false, effects: [] };
  if (hit.kind === 'row' && P0.list && lastPage(P0)) { const P = copy(P0); P.list.cur = hit.i; return wkPress(P, run, 'a', ctx); }
  if (hit.kind === 'msg') return wkPress(P0, run, 'a', ctx);
  return { ui: P0, run, close: false, effects: [] };
}
/** the view in the DAY-CARE screen's shape (lines, more, list, care: [], geom, hits) */
export function wkView(P, run, ctx) {
  const G = WK_GEOM, hits = [{ kind: 'msg', x: G.msg.x, y: G.msg.y, w: G.msg.w, h: G.msg.h }];
  const last = lastPage(P), asking = !!P.list && last;
  const v = { lines: P.pages[P.page] || [], last, more: !asking, ask: null, list: null, care: [], geom: G, hits };
  if (asking) {
    const rows = dayNames(ctx.rom).map((name) => ({ species: 0, name, level: '' })).concat([{ species: 0, name: ctx.words.cancel, level: '' }]);
    v.list = { cur: P.list.cur, top: 0, rows, x: G.list.x, y: G.list.y, w: G.list.w, pitch: G.list.pitch, shown: G.list.shown };
    rows.forEach((_, i) => hits.push({ kind: 'row', i, x: G.list.x, y: G.list.y + 3 + i * G.list.pitch, w: G.list.w, h: G.list.pitch }));
  }
  return v;
}
