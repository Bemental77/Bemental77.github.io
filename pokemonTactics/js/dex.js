// pokemonTactics/js/dex.js -- THE POKeDEX (RULES.md "The Pokedex"): the run's seen / caught record (pc.js run.dex) as the originals show it: a list
// in National Pokedex order (FireRed's NUMERICAL MODE, up to the highest number seen; an unseen number reads -----), the other orders FireRed's
// Pokedex offers (A TO Z and TYPE over what was seen; HEAVIEST, LIGHTEST, TALLEST, SMALLEST over what was caught), and each entry's pages: INFO
// (the ROM picture, number, name, category, height, weight, types, the ROM's Pokedex text once caught) and AREA (the region map with every place
// whose ROM wild table holds it). A on INFO plays the cry. Pure, JSON model: campaign.js keeps `c.dexUi` and calls these; campaign_screen.js draws
// the view through dex_screen.js.
//
//   dexBook(pack, dex)                 -> { byNo: { [no]: { no, sp, seen, caught } }, maxSeen, seen, caught }: one row per National number (the
//                                         lowest species id of that number, or the one seen / caught), a number counted once however many forms
//   dexRows(book, mode, type, pack, measure) -> the list's rows [{ no, sp, seen, caught }] for that order (measure(sp) -> { height, weight })
//   newDex(from)                       -> the state: { from: 'world' | 'ow', mode, type, cur, top, page: null | 'info' | 'area', sp }
//   dexPress(d, action, ctx)           -> { dex, close, sound: null | 'move' | 'select' | 'back', cry: species | 0 }
//   dexPointer(d, hit, ctx)            -> the same, for a tap on a row (hit.i), the order tab (hit.mode), a page (hit.page) or the picture (hit.cry)
//   dexView(d, ctx)                    -> what dex_screen.js draws
// ctx = { pack, dex: run.dex, measure(sp), entry(sp) -> { category, height, weight, text }, areas(sp) -> [node index], types: [{ id, name }] }
// Pure ES module: no DOM, no clock, no randomness. NOTHING ROM-DERIVED IS WRITTEN HERE.

import { word } from './words.js';

/** FireRed's Pokedex orders (pokefirered src/pokedex_screen.c: NUMERICAL, A TO Z, TYPE, LIGHTEST, SMALLEST); HEAVIEST and TALLEST are Ruby /
 *  Sapphire's. The size orders list only what was caught, as FireRed's do. */
export const DEX_MODES = Object.freeze(['num', 'az', 'type', 'heavy', 'light', 'tall', 'small']);
export const DEX_GEOM = Object.freeze({
  list: Object.freeze({ x: 4, y: 36, w: 132, pitch: 16, rows: 7 }),
  pic: Object.freeze({ x: 148, y: 40, w: 80, h: 80 }),
  head: Object.freeze({ x: 4, y: 2, w: 232, h: 30 }),
});
const clone = (v) => JSON.parse(JSON.stringify(v));

/** One row per National number seen (or the lowest legal species of that number): pc.js run.dex holds species ids of the zone's pack. */
export function dexBook(pack, dex) {
  const seenSet = new Set((dex && dex.seen) || []), caughtSet = new Set((dex && dex.caught) || []), byNo = {};
  let maxSeen = 0, seen = 0, caught = 0;
  const species = (pack && pack.species) || [];
  for (const s of species) {
    if (!s || !s.legal || !(s.natDex > 0)) continue;
    const no = s.natDex | 0, r = byNo[no] || (byNo[no] = { no, sp: s.id, seen: false, caught: false });
    const isC = caughtSet.has(s.id), isS = isC || seenSet.has(s.id);
    if (isC && !r.caught) { r.sp = s.id; r.caught = true; r.seen = true; }
    else if (isS && !r.seen) { r.sp = s.id; r.seen = true; }
  }
  for (const k of Object.keys(byNo)) { const r = byNo[k]; if (r.seen) { seen++; maxSeen = Math.max(maxSeen, r.no); } if (r.caught) caught++; }
  return { byNo, maxSeen, seen, caught };
}
const nameOf = (pack, sp) => String((pack.species[sp] && pack.species[sp].name) || '');
export function dexRows(book, mode, type, pack, measure) {
  const all = Object.values(book.byNo).sort((a, b) => a.no - b.no);
  if (mode === 'num') { const out = []; for (let n = 1; n <= book.maxSeen; n++) out.push(book.byNo[n] || { no: n, sp: 0, seen: false, caught: false }); return out; }
  if (mode === 'az') return all.filter((r) => r.seen).sort((a, b) => nameOf(pack, a.sp).localeCompare(nameOf(pack, b.sp)) || a.no - b.no);
  if (mode === 'type') return all.filter((r) => r.seen && (pack.species[r.sp].types || []).includes(type));
  const m = (r) => (measure ? measure(r.sp) : { height: 0, weight: 0 }) || { height: 0, weight: 0 };
  const own = all.filter((r) => r.caught);
  if (mode === 'heavy') return own.sort((a, b) => m(b).weight - m(a).weight || a.no - b.no);
  if (mode === 'light') return own.sort((a, b) => m(a).weight - m(b).weight || a.no - b.no);
  if (mode === 'tall') return own.sort((a, b) => m(b).height - m(a).height || a.no - b.no);
  return own.sort((a, b) => m(a).height - m(b).height || a.no - b.no);
}
export function newDex(from) { return { from, mode: 0, type: 0, cur: 0, top: 0, page: null, sp: 0 }; }
/** newDex with ctx: the list opens on the first Pokemon seen (NUMERICAL), not on a run of dashes from 001. */
export function openDexAt(from, ctx) {
  const d = newDex(from), rows = rowsOf(d, ctx).rows, i = rows.findIndex((r) => r.seen);
  d.cur = Math.max(0, i); scroll(d, rows.length); d.top = d.cur; scroll(d, rows.length);
  return d;
}
/** [party-more] the party menu's POKeDEX: the dex opened straight on member species `sp`'s INFO page (on its row of the list, as the running game
 *  does: B goes to that row, B again back to the party); a species the book has not seen opens the list as usual. */
export function openDexEntryAt(from, ctx, sp) {
  const d = openDexAt(from, ctx), rows = rowsOf(d, ctx).rows, no = ctx.pack.species[sp] ? ctx.pack.species[sp].natDex | 0 : 0;
  const i = rows.findIndex((r) => r.seen && r.no === no);
  if (i < 0) return d;
  d.cur = i; d.top = i; scroll(d, rows.length); d.page = 'info'; d.sp = rows[i].sp;
  return d;
}

/** The types the TYPE order steps through: the ones some seen Pokemon has, in the ROM's type order. */
function typesSeen(book, pack) {
  const s = new Set();
  for (const r of Object.values(book.byNo)) if (r.seen) for (const t of pack.species[r.sp].types || []) s.add(t);
  return [...s].sort((a, b) => a - b);
}
function rowsOf(d, ctx) {
  const book = dexBook(ctx.pack, ctx.dex), mode = DEX_MODES[d.mode] || 'num', ts = typesSeen(book, ctx.pack);
  const type = ts.length ? ts[((d.type | 0) % ts.length + ts.length) % ts.length] : -1;
  return { book, mode, type, types: ts, rows: dexRows(book, mode, type, ctx.pack, ctx.measure) };
}
function scroll(d, n) {
  const R = DEX_GEOM.list.rows;
  d.cur = Math.max(0, Math.min(d.cur | 0, Math.max(0, n - 1)));
  d.top = Math.max(0, Math.min(d.top | 0, Math.max(0, n - R)));
  if (d.cur < d.top) d.top = d.cur;
  if (d.cur >= d.top + R) d.top = d.cur - R + 1;
}
const res = (dex, close = false, sound = null, cry = 0) => ({ dex, close, sound, cry });

export function dexPress(d0, action, ctx) {
  const d = clone(d0), L = rowsOf(d, ctx), rows = L.rows, n = rows.length;
  if (d.page) {
    // an entry: B back to the list (on that row), LEFT / RIGHT the other page, UP / DOWN the previous / next seen row of the list, A the cry
    if (action === 'b') { d.page = null; return res(d, false, 'back'); }
    if (action === 'left' || action === 'right' || action === 'l' || action === 'r') { d.page = d.page === 'info' ? 'area' : 'info'; return res(d, false, 'move'); }
    if (action === 'up' || action === 'down') {
      const st = action === 'up' ? -1 : 1;
      for (let k = d.cur + st; k >= 0 && k < n; k += st) if (rows[k].seen) { d.cur = k; d.sp = rows[k].sp; scroll(d, n); return res(d, false, 'move', d.page === 'info' ? d.sp : 0); }
      return res(d);
    }
    if (action === 'a' || action === 'start') return res(d, false, null, d.sp);
    return res(d);
  }
  const ud = action === 'up' ? -1 : action === 'down' ? 1 : 0, page = action === 'left' ? -DEX_GEOM.list.rows : action === 'right' ? DEX_GEOM.list.rows : 0;
  if ((ud || page) && n) { d.cur = Math.max(0, Math.min(n - 1, d.cur + (ud || page))); scroll(d, n); return res(d, false, 'move'); }
  if (action === 'b') return res(d, true, 'back');
  if (action === 'select' || action === 'x') { d.mode = (d.mode + 1) % DEX_MODES.length; d.cur = 0; d.top = 0; return res(d, false, 'select'); }   // the next order
  if ((action === 'l' || action === 'r') && L.mode === 'type' && L.types.length) { d.type = ((d.type | 0) + (action === 'l' ? -1 : 1) + L.types.length) % L.types.length; d.cur = 0; d.top = 0; return res(d, false, 'move'); }
  if (action === 'a' || action === 'start') {
    const r = rows[d.cur];
    if (!r || !r.seen) return res(d);
    d.page = 'info'; d.sp = r.sp;
    return res(d, false, 'select', r.sp);                                // the ROM's Pokedex plays the cry as the entry opens
  }
  return res(d);
}
export function dexPointer(d0, hit, ctx) {
  if (!hit) return res(clone(d0));
  if (hit.cry) return dexPress(d0, 'a', ctx);
  if (hit.page) return dexPress(d0, 'right', ctx);
  if (hit.back) return dexPress(d0, 'b', ctx);
  if (hit.mode) return dexPress(d0, 'select', ctx);
  if (hit.type) return dexPress(d0, hit.type < 0 ? 'l' : 'r', ctx);
  if (!Number.isInteger(hit.i) || d0.page) return res(clone(d0));
  const d = clone(d0);
  if (d.cur === hit.i) return dexPress(d, 'a', ctx);                     // a tap on the chosen row opens it; on another row, chooses it
  d.cur = hit.i; scroll(d, rowsOf(d, ctx).rows.length);
  return res(d, false, 'move');
}

const pad3 = (n) => String(n).padStart(3, '0');
/** Height in decimetres / weight in hectograms as the US games print them (pokefirered: feet and inches, pounds to a tenth). */
export function feetInches(dm) { const inch = Math.round((dm | 0) * 3.937); return Math.floor(inch / 12) + '\'' + String(inch % 12).padStart(2, '0') + '"'; }
export function pounds(hg) { const t = Math.round((hg | 0) * 2.2046); return Math.floor(t / 10) + '.' + (t % 10); }
/** A ROM category as the dex prints it: "Mouse" -> "Mouse Pokemon"; FireRed's capitals keep the ROM's own POKeMON spelling. */
export function categoryLine(cat) {
  const s = String(cat || '').trim();
  if (!s) return '';
  return s === s.toUpperCase() ? s + ' POK{E}MON' : s + ' Pok{e}mon';
}

export function dexView(d, ctx) {
  const L = rowsOf(d, ctx), G = DEX_GEOM.list, mode = L.mode;
  const v = { mode: d.page ? d.page : 'list', seen: L.book.seen, caught: L.book.caught };
  v.counts = word('dexSeen', { n: L.book.seen }) + '  ' + word('dexOwn', { n: L.book.caught });
  if (!d.page) {
    const n = L.rows.length, top = Math.max(0, Math.min(d.top | 0, Math.max(0, n - G.rows)));
    v.order = word('dexMode_' + mode);                                // (TYPE MODE: the type is its ROM badge beside)
    v.typeBadge = mode === 'type' && L.type >= 0 ? L.type : -1;
    v.list = { ...G, top, total: n, cursor: d.cur - top, rows: L.rows.slice(top, top + G.rows).map((r, k) => ({ no: pad3(r.no), name: r.seen ? nameOf(ctx.pack, r.sp) : '----------', seen: r.seen, caught: r.caught, on: top + k === d.cur, sp: r.sp })) };
    const cur = L.rows[d.cur];
    v.pic = cur && cur.seen ? cur.sp : 0;
    v.empty = n === 0 ? word(mode === 'heavy' || mode === 'light' || mode === 'tall' || mode === 'small' ? 'dexNoneOwn' : 'dexNoneSeen') : '';
    v.hint = [word('dexKeys'), word('dexKeys2')];
    v.hits = v.list.rows.map((r, k) => ({ i: top + k, x: G.x, y: G.y + k * G.pitch, w: G.w, h: G.pitch }));
    v.hits.push({ mode: true, x: DEX_GEOM.head.x, y: DEX_GEOM.head.y, w: 150, h: 16 });
    if (mode === 'type') v.hits.push({ type: -1, x: 140, y: 18, w: 48, h: 14 }, { type: 1, x: 188, y: 18, w: 48, h: 14 });
    return v;
  }
  const row = L.rows[d.cur], sp = d.sp || (row && row.sp), S = ctx.pack.species[sp] || {}, caught = !!(row && row.caught && row.sp === sp) || ((ctx.dex && ctx.dex.caught) || []).includes(sp);
  const E = (ctx.entry && ctx.entry(sp)) || {};
  v.sp = sp; v.no = word('dexNo') + pad3(S.natDex | 0); v.name = String(S.name || '');
  v.caught = caught;
  v.keys = word(d.page === 'info' ? 'dexKeysInfo' : 'dexKeysArea');
  v.hits = [{ back: true, x: 0, y: 0, w: 32, h: 20 }];
  if (d.page === 'info') {
    v.types = (S.types || []).filter((t, k, a) => a.indexOf(t) === k);
    v.category = categoryLine(E.category);
    v.height = word('dexHt') + ' ' + (caught ? feetInches(E.height) : '??\'??"');
    v.weight = word('dexWt') + ' ' + (caught ? pounds(E.weight) : '????.?') + ' ' + word('dexLbs');
    v.text = caught ? String(E.text || '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 4) : [];
    v.hits.push({ cry: true, x: 8, y: 22, w: 72, h: 72 }, { page: true, x: 160, y: 0, w: 80, h: 20 });
    return v;
  }
  const areas = (ctx.areas && ctx.areas(sp)) || [];
  v.areas = areas;
  v.areaLine = areas.length ? word('dexArea', { n: areas.length }) : word('dexAreaUnknown');
  v.hits.push({ page: true, x: 160, y: 0, w: 80, h: 20 });
  return v;
}
