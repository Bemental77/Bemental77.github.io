// pokemonTactics/js/pcbox.js -- THE PC'S BOX SCREEN (RULES.md "The PC"): the games' storage system as a pure state machine over storage.js.
//
//   openPcBox(run)                      -> ui            the box shown last (run.boxes.cur), the cursor on its first place
//   pcBoxPress(ui, run, action, ctx)    -> { ui, run, close, effects }   action: up down left right a b l r start select
//   pcBoxPointer(ui, run, hit, ctx)     -> the same       hit: one of pcBoxView(...).hits
//   pcBoxView(ui, run, ctx)             -> what pcbox_screen.js draws
//   ctx = { text: { menu, msg, box, wallNames } (pcbox_rom.js: the zone's ROM words), wallCount, defaultWall(b), label(member) -> { name, level },
//           words: { party, close, keys, held } (words.js) }
//
// AS THE GAMES DO IT: the box (6 x 5 places on its ROM wallpaper) with its name on the banner; up from the top row is the banner (LEFT / RIGHT or
// L / R: the next box; A: JUMP / WALLPAPER / NAME / CANCEL); down from the bottom row are PARTY POKeMON (the party beside the box) and CLOSE BOX.
// A on a Pokemon: MOVE / WITHDRAW (or STORE for a party member) / RELEASE (a boxed one; asked, on NO) / CANCEL, in the ROM's words. MOVE picks it
// up; A on another place puts it down (an empty place), or changes it with the one there (SHIFT: the other one is then held) -- in any box, or in the party. B puts a held
// Pokemon back; else it closes the PC. Every message is the ROM's line ("The BOX is full.", "That's your last POKeMON!", "Bye-bye, ...!").

import { BOXES, PER_BOX, COLS, ROWS, NAME_MAX, layout, boxOf, counts, boxName, wallOf, deposit, withdraw, place, release, setWall, setCur } from './storage.js';

export const PCB_GEOM = Object.freeze({
  wall: Object.freeze({ x: 80, y: 4, w: 160, h: 144 }),
  banner: Object.freeze({ x: 104, y: 6, w: 112, h: 20 }),
  prev: Object.freeze({ x: 84, y: 6, w: 20, h: 20 }), next: Object.freeze({ x: 216, y: 6, w: 20, h: 20 }),
  cell: Object.freeze({ x0: 100, y0: 40, pitch: 24 }),             // the centre of place (col, row): x0 + 24 col, y0 + 24 row (the ROM's own spacing)
  pic: Object.freeze({ x: 4, y: 4, w: 72, h: 72 }),
  info: Object.freeze({ x: 6, y: 78 }),
  btn: Object.freeze([Object.freeze({ x: 4, y: 112, w: 72, h: 16 }), Object.freeze({ x: 4, y: 130, w: 72, h: 16 })]),
  party: Object.freeze({ x: 2, y: 4, w: 76, h: 104, cols: 3, x0: 14, y0: 16, dx: 24, pitch: 26 }),   // 3 columns x 4 rows (MAX_ROSTER 12)
  menu: Object.freeze({ x: 4, y: 4, w: 72, pitch: 14 }),
  list: Object.freeze({ x: 4, y: 4, w: 72, shown: 7, pitch: 14 }),
  keys: Object.freeze({ x: 236, y: 148 }),
});
const clone = (v) => JSON.parse(JSON.stringify(v));
const res = (ui, run, extra = {}) => ({ ui, run, close: false, effects: [], ...extra });

export function openPcBox(run) {
  const r = layout(run);
  return { b: r.boxes.cur, area: 'grid', i: 0, held: null, party: false, menu: null, list: null, msg: null, ask: null };
}

/** the place under the cursor: { box, slot } | { party } | null */
const here = (P) => (P.area === 'grid' ? { box: P.b, slot: P.i } : P.area === 'party' ? { party: P.i } : null);
const memberAt = (run, p) => (!p ? null : p.party !== undefined ? run.roster[p.party] || null : boxOf(run, p.box)[p.slot]);
const same = (a, b) => !!a && !!b && a.party === b.party && a.box === b.box && a.slot === b.slot;
const say = (P, key, name = '', then = null) => { P.msg = { key, name, then }; };

function moveCursor(P, d) {
  if (P.area === 'grid') {
    const col = P.i % COLS, row = Math.floor(P.i / COLS);
    if (d === 'left') { if (col === 0 && P.party) { P.area = 'party'; P.i = Math.min(row, 3) * PCB_GEOM.party.cols + PCB_GEOM.party.cols - 1; } else P.i = row * COLS + (col + COLS - 1) % COLS; }
    else if (d === 'right') P.i = row * COLS + (col + 1) % COLS;
    else if (d === 'up') { if (row === 0) { P.area = 'banner'; P.i = 0; } else P.i -= COLS; }
    else if (d === 'down') { if (row === ROWS - 1) { P.area = 'btn'; P.i = 0; } else P.i += COLS; }
  } else if (P.area === 'banner') {
    if (d === 'down') { P.area = 'grid'; P.i = 2; } else if (d === 'up') { P.area = 'btn'; P.i = 1; }
  } else if (P.area === 'btn') {
    if (d === 'up') { if (P.i === 1) P.i = 0; else { P.area = 'grid'; P.i = (ROWS - 1) * COLS; } }
    else if (d === 'down') { if (P.i === 0) P.i = 1; else { P.area = 'banner'; P.i = 0; } }
    else if (d === 'right') { P.area = 'grid'; P.i = (ROWS - 1) * COLS; }
    else if (d === 'left' && P.party) { P.area = 'party'; P.i = 9; }
  } else if (P.area === 'party') {
    const C = PCB_GEOM.party.cols, R = 12 / C, col = P.i % C, row = Math.floor(P.i / C);
    if (d === 'left') P.i = row * C + (col + C - 1) % C;
    else if (d === 'right') { if (col === C - 1) { P.area = 'grid'; P.i = Math.min(row, ROWS - 1) * COLS; } else P.i += 1; }
    else if (d === 'up') P.i = ((row + R - 1) % R) * C + col;
    else if (d === 'down') { if (row === R - 1) { P.area = 'btn'; P.i = 0; } else P.i += C; }
  }
}
function turnBox(P, run, d) { P.b = (P.b + BOXES + d) % BOXES; return setCur(run, P.b); }

function menuRows(P, run) {
  if (P.area === 'banner') return ['jump', 'wallpaper', 'name', 'cancel'];
  if (P.area === 'party') return ['move', 'store', 'cancel'];
  return ['move', 'withdraw', 'release', 'cancel'];
}
function doMenu(P, run0, id, ctx, fx) {
  let run = run0;
  const at = here(P), m = memberAt(run, at), name = m ? ctx.label(m).name : '';
  P.menu = null;
  if (id === 'cancel') return run;
  if (id === 'move') { P.held = { from: at }; return run; }
  if (id === 'withdraw') { const r = withdraw(run, P.b, P.i); if (!r.ok) say(P, r.why === 'party-full' ? 'partyFull' : 'full'); return r.ok ? r.run : run; }
  if (id === 'store') {
    const r = deposit(run, P.i, P.b);
    if (!r.ok) say(P, r.why === 'last-one' ? 'last' : 'full');
    else if (P.i >= r.run.roster.length) P.i = Math.max(0, r.run.roster.length - 1);
    return r.ok ? r.run : run;
  }
  if (id === 'release') { P.ask = { what: 'release', cur: 1, name }; return run; }
  if (id === 'jump') { P.list = { kind: 'jump', cur: P.b, top: 0 }; scrollList(P, BOXES); return run; }
  if (id === 'wallpaper') { const n = ctx.wallCount | 0; if (n > 0) { P.list = { kind: 'wall', cur: Math.min(n - 1, wallOf(run, P.b, ctx.defaultWall)), top: 0 }; scrollList(P, n); } return run; }
  if (id === 'name') { fx.push({ type: 'boxNameEntry', value: boxName(run, P.b, ctx.text.box), max: NAME_MAX, box: P.b }); return run; }
  return run;
}
function scrollList(P, n) {
  const L = P.list, R = PCB_GEOM.list.shown;
  if (L.cur < L.top) L.top = L.cur; else if (L.cur >= L.top + R) L.top = L.cur - R + 1;
  L.top = Math.max(0, Math.min(L.top, Math.max(0, n - R)));
}
const listLen = (P, ctx) => (P.list.kind === 'jump' ? BOXES : ctx.wallCount | 0);

/** A while holding: put it down here (an empty place), or change places with the one here (SHIFT) */
function putDown(P, run, ctx) {
  const to = here(P);
  if (!to) return run;
  if (same(P.held.from, to)) { P.held = null; return run; }
  const party = run.roster.length;
  const target = to.party !== undefined && to.party >= party ? { party: party } : to;
  const r = place(run, P.held.from, target);
  if (!r.ok) { say(P, r.why === 'party-full' ? 'partyFull' : r.why === 'last-one' ? 'last' : 'full'); return run; }
  P.held = memberAt(run, to) && !(to.party !== undefined && to.party >= party) ? { from: P.held.from } : null;   // SHIFT: now holding the other one (it sits where the first came from)
  if (P.area === 'party' && P.i >= r.run.roster.length) P.i = Math.max(0, r.run.roster.length - 1);
  return r.run;
}

export function pcBoxPress(P0, run0, action, ctx) {
  const P = clone(P0), fx = [];
  let run = layout(run0);
  if (P.msg) {
    if (action === 'a' || action === 'b') { const t = P.msg.then; P.msg = null; if (t) say(P, t.key, t.name); }
    return res(P, run, { effects: fx });
  }
  if (P.ask) {
    if (action === 'up' || action === 'down') { P.ask.cur = 1 - P.ask.cur; return res(P, run); }
    if (action === 'b' || (action === 'a' && P.ask.cur === 1)) { P.ask = null; return res(P, run); }
    if (action === 'a' && P.ask.what === 'release') {
      const name = P.ask.name; P.ask = null;
      const r = release(run, P.b, P.i);
      if (r.ok) { run = r.run; say(P, 'released', name, { key: 'byebye', name }); fx.push({ type: 'pcRelease' }); }
    }
    return res(P, run, { effects: fx });
  }
  if (P.list) {
    const n = listLen(P, ctx);
    if (action === 'up' || action === 'down') { P.list.cur = (P.list.cur + n + (action === 'up' ? -1 : 1)) % n; scrollList(P, n); return res(P, run); }
    if (action === 'b') { P.list = null; return res(P, run); }
    if (action === 'a') {
      if (P.list.kind === 'jump') { P.b = P.list.cur; run = setCur(run, P.b); } else run = setWall(run, P.b, P.list.cur);
      P.list = null;
    }
    return res(P, run);
  }
  if (P.menu) {
    const rows = menuRows(P, run);
    if (action === 'up' || action === 'down') { P.menu.cur = (P.menu.cur + rows.length + (action === 'up' ? -1 : 1)) % rows.length; return res(P, run); }
    if (action === 'b') { P.menu = null; return res(P, run); }
    if (action === 'a') run = doMenu(P, run, rows[P.menu.cur], ctx, fx);
    return res(P, run, { effects: fx });
  }
  if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
    if (P.area === 'banner' && (action === 'left' || action === 'right')) { run = turnBox(P, run, action === 'left' ? -1 : 1); return res(P, run); }
    moveCursor(P, action); return res(P, run);
  }
  if (action === 'l' || action === 'r') { run = turnBox(P, run, action === 'l' ? -1 : 1); return res(P, run); }
  if (action === 'b') {
    if (P.held) { P.held = null; return res(P, run); }
    if (P.party && P.area === 'party') { P.party = false; P.area = 'btn'; P.i = 0; return res(P, run); }
    return res(P, run, { close: true });
  }
  if (action !== 'a') return res(P, run);
  if (P.area === 'btn') {
    if (P.i === 1) { if (P.held) { say(P, 'holding'); return res(P, run); } return res(P, run, { close: true }); }
    P.party = !P.party;
    if (P.party) { P.area = 'party'; P.i = 0; }
    return res(P, run);
  }
  if (P.area === 'banner') { P.menu = { cur: 0 }; return res(P, run); }
  if (P.held) { run = putDown(P, run, ctx); return res(P, run, { effects: fx }); }
  if (memberAt(run, here(P))) P.menu = { cur: 0 };
  return res(P, run);
}

/** a tap: the place, the button, the row or the answer under it; a tap on what the cursor is on is A there */
export function pcBoxPointer(P0, run, hit, ctx) {
  if (!hit) return res(clone(P0), layout(run));
  if (hit.kind === 'msg') return pcBoxPress(P0, run, 'a', ctx);
  if (hit.kind === 'yn') { const P = clone(P0); if (P.ask) P.ask.cur = hit.i; return pcBoxPress(P, run, 'a', ctx); }
  if (hit.kind === 'menu') { const P = clone(P0); if (P.menu) P.menu.cur = hit.i; return pcBoxPress(P, run, 'a', ctx); }
  if (hit.kind === 'list') { const P = clone(P0); if (P.list) P.list.cur = hit.i; return pcBoxPress(P, run, 'a', ctx); }
  if (P0.msg || P0.ask) return res(clone(P0), layout(run));
  if (P0.menu || P0.list) return pcBoxPress(P0, run, 'b', ctx);            // a tap off an open menu closes it
  if (hit.kind === 'prev' || hit.kind === 'next') return pcBoxPress(P0, run, hit.kind === 'prev' ? 'l' : 'r', ctx);
  const P = clone(P0), area = hit.kind === 'cell' ? 'grid' : hit.kind === 'pslot' ? 'party' : hit.kind === 'btn' ? 'btn' : hit.kind === 'banner' ? 'banner' : null;
  if (!area) return res(P, layout(run));
  const on = P.area === area && P.i === (hit.i | 0);
  P.area = area; P.i = hit.i | 0;
  if (on || P.held || area === 'btn' || area === 'banner') return pcBoxPress(P, run, 'a', ctx);
  return res(P, layout(run));
}

function fill(s, name) { return String(s || '').replace('{NAME}', name || ''); }

export function pcBoxView(P, run0, ctx) {
  const run = layout(run0), G = PCB_GEOM, T = ctx.text || { menu: {}, msg: {}, box: 'BOX' }, W = ctx.words || {};
  const cells = boxOf(run, P.b), heldFrom = P.held && P.held.from;
  const lbl = (m) => (m ? ctx.label(m) : null);
  const centre = (i) => ({ x: G.cell.x0 + (i % COLS) * G.cell.pitch, y: G.cell.y0 + Math.floor(i / COLS) * G.cell.pitch });
  const pcentre = (i) => ({ x: G.party.x + G.party.x0 + (i % G.party.cols) * G.party.dx, y: G.party.y + G.party.y0 + Math.floor(i / G.party.cols) * G.party.pitch });
  const v = {
    geom: G, b: P.b, name: boxName(run, P.b, T.box), wall: P.list && P.list.kind === 'wall' ? P.list.cur : wallOf(run, P.b, ctx.defaultWall),   // (the wallpaper list shows the one under its cursor, as the games do)
    count: counts(run)[P.b], of: PER_BOX,
    cells: cells.map((m, i) => (m ? { i, species: m.species, ...centre(i), lifted: same(heldFrom, { box: P.b, slot: i }) } : null)),
    party: P.party ? Array.from({ length: 12 }, (_, i) => { const m = run.roster[i]; return { i, species: m ? m.species : 0, ...pcentre(i), lifted: same(heldFrom, { party: i }) }; }) : null,
    buttons: [W.party || 'PARTY', W.close || 'CLOSE BOX'].map((label, i) => ({ label, ...G.btn[i], on: P.area === 'btn' && P.i === i })),
    area: P.area, keys: W.keys || '',
  };
  const at = here(P);
  v.cursor = P.area === 'grid' ? centre(P.i) : P.area === 'party' ? pcentre(P.i) : P.area === 'banner' ? { x: G.banner.x + G.banner.w / 2, y: G.banner.y + 10, banner: true } : null;
  const heldM = P.held ? memberAt(run, P.held.from) : null;
  v.held = heldM ? { species: heldM.species } : null;
  const show = heldM || memberAt(run, at);
  const L = lbl(show);
  v.info = show ? { species: show.species, name: L.name, level: L.level } : null;
  if (P.held && at) v.action = T.menu[memberAt(run, at) && !same(heldFrom, at) ? 'shift' : 'place'] || '';
  if (P.menu) v.menu = { rows: menuRows(P, run).map((id) => T.menu[id] || id), cur: P.menu.cur, ...G.menu, y: P.area === 'party' ? G.menu.y + 56 : G.menu.y };
  if (P.list) {
    const n = listLen(P, ctx), rows = [];
    for (let k = P.list.top; k < Math.min(n, P.list.top + G.list.shown); k++) rows.push(P.list.kind === 'jump' ? { i: k, label: boxName(run, k, T.box), n: counts(run)[k] } : { i: k, label: (T.wallNames || [])[k] || String(k + 1) });
    v.list = { kind: P.list.kind, rows, cur: P.list.cur, top: P.list.top, total: n, ...G.list };
  }
  const msgKey = P.msg ? P.msg.key : P.ask ? 'releaseAsk' : P.list ? (P.list.kind === 'jump' ? 'jump' : 'pickWall') : P.menu ? 'what' : null;
  if (msgKey) { v.msg = fill(T.msg[msgKey], P.msg ? P.msg.name : ''); v.more = !!P.msg; }
  if (P.ask) v.ask = { cur: P.ask.cur, yes: W.yes || 'YES', no: W.no || 'NO' };
  // the taps
  const hits = [];
  if (P.msg) hits.push({ kind: 'msg', x: 0, y: 0, w: 240, h: 160 });
  else if (P.ask) [0, 1].forEach((i) => hits.push({ kind: 'yn', i, x: 184, y: 76 + i * 16, w: 52, h: 16 }));
  else {
    if (v.menu) v.menu.rows.forEach((_, i) => hits.push({ kind: 'menu', i, x: v.menu.x, y: v.menu.y + 4 + i * G.menu.pitch, w: v.menu.w, h: G.menu.pitch }));
    if (v.list) v.list.rows.forEach((r, k) => hits.push({ kind: 'list', i: r.i, x: G.list.x, y: G.list.y + 4 + k * G.list.pitch, w: G.list.w, h: G.list.pitch }));
    hits.push({ kind: 'prev', x: G.prev.x, y: G.prev.y, w: G.prev.w, h: G.prev.h }, { kind: 'next', x: G.next.x, y: G.next.y, w: G.next.w, h: G.next.h });
    hits.push({ kind: 'banner', x: G.banner.x, y: G.banner.y, w: G.banner.w, h: G.banner.h });
    for (let i = 0; i < PER_BOX; i++) { const c = centre(i); hits.push({ kind: 'cell', i, x: c.x - 12, y: c.y - 12, w: 24, h: 24 }); }
    if (P.party) for (let i = 0; i < 12; i++) { const c = pcentre(i); hits.push({ kind: 'pslot', i, x: c.x - 12, y: c.y - 13, w: 24, h: 26 }); }
    G.btn.forEach((b, i) => hits.push({ kind: 'btn', i, x: b.x, y: b.y, w: b.w, h: b.h }));
  }
  v.hits = hits;
  return v;
}
