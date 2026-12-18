// pokemonTactics/js/services.js -- THE NAME RATER AND THE MOVE DELETER (RULES.md "The Name Rater and the Move Deleter"): the games' two houses
// as pure talk models, every line the zone ROM's own (SoulGold: Goldenrod City's Name Rater, Blackthorn City's Move Deleter; Ultra Violet,
// FireRed's: Lavender Town's NAME RATER, Fuchsia City's MOVE DELETER). Drawn in the DAY-CARE's windows (daycare_screen.js).
//
//   SERVICES[zone]           { rater: { node, ... ROM offsets }, deleter: { node, ... } }
//   serviceAt(zone, nodeId)  -> [{ kind 'rater'|'deleter', cfg }]
//   svLine(rom, at, vals, player) -> one line (romFill; {FA} a new line)
//   forgetMove(pack, m, k)   -> the member without its move k (its own list, PP kept), or null when it knows only one (pure)
//   renamed(m, nick, speciesName) -> the member with the new nickname ('' or its species' name: none) (pure)
//   openService(run, kind, cfg, ctx) -> P;  svPress(P, run, action, ctx) / svPointer(P, run, hit, ctx) -> { ui, run, close, effects };  svView(P, run, ctx)
//   svNamed(P, run, nick, ctx) -> the host's text entry answered (the Name Rater's new nickname; null = cancelled)
//   ctx: { pack, say(at, vals) -> pages, name(m), label(m) -> { name, level }, speciesName(m), moveName(id), words { yes, no, cancel } }
//
// The talk follows the ROMs' scripts (SoulGold 0x3B26F7 / 0x3BF369; FireRed's NameRater / MoveDeleter scripts in Ultra Violet): YES / NO after the
// greeting, the party, then the rater's "suggest a better name?" (YES: the text entry; the same name back: "It looks no different ...") or the
// deleter's moves ("knows only one move", "That move should be forgotten?", "It worked to perfection!"). NO or CANCEL anywhere: the goodbye line.
import { movesOf } from './progress.js';
import { romFill } from './mart.js';

export const SERVICES = Object.freeze({
  johto: Object.freeze({
    rater: Object.freeze({ node: 'goldenrod', intro: 0x3b27c1, which: 0x3b2832, bye: 0x3b2975, offer: 0x3b285e, ask: 0x3b28d7, better: 0x3b2907, same: 0x3b2991 }),
    deleter: Object.freeze({ node: 'blackthorn', intro: 0x3bf450, which: 0x3bf4b8, whichMove: 0x3bf4dc, onlyOne: 0x3bf4fc, confirm: 0x3bf52d, done: 0x3bf559, bye: 0x3bf592 }),
  }),
  'kanto-uv': Object.freeze({
    rater: Object.freeze({ node: 'lavender', intro: 0x193a4b, which: 0x193aa6, bye: 0x193bd4, offer: 0x193ad2, ask: 0x193b36, better: 0x193b66, same: 0x193bf0 }),
    deleter: Object.freeze({ node: 'fuchsia', intro: 0x1993b9, which: 0x199421, whichMove: 0x199445, onlyOne: 0x199465, confirm: 0x199485, done: 0x1994b1, bye: 0x1994ea }),
  }),
});
export function serviceAt(zone, nodeId) {
  const Z = SERVICES[zone], out = [];
  if (!Z) return out;
  for (const kind of ['rater', 'deleter']) if (Z[kind].node === nodeId) out.push({ kind, cfg: Z[kind] });
  return out;
}
export function svLine(rom, at, vals = [], player = '') { return rom ? romFill(rom, at, vals, { 1: player }).replace(/\{FA\}/g, '\n').replace(/^\s+/, '') : ''; }

const clone = (v) => JSON.parse(JSON.stringify(v));
export function forgetMove(pack, m, k) {
  const moves = movesOf(pack, m);
  if (moves.length <= 1 || !(k >= 0 && k < moves.length)) return null;
  const pp = Array.isArray(m.pp) && Array.isArray(m.moves) && m.pp.length === m.moves.length ? m.pp.slice() : moves.map((id) => (pack.moves[id] ? pack.moves[id].pp | 0 : 0));
  moves.splice(k, 1); pp.splice(k, 1);
  return { ...clone(m), moves, pp };
}
export function renamed(m, nick, speciesName) {
  const out = clone(m), n = String(nick || '').trim();
  if (n && n !== speciesName) out.nick = n; else delete out.nick;
  return out;
}

/* ---- the talk ---- */
const sayAll = (P, ctx, items) => { P.pages = []; for (const [at, vals] of items) P.pages.push(...ctx.say(at, vals)); P.page = 0; };
function go(P, run0, step, ctx, out) {
  let run = run0;
  const C = P.cfg, rater = P.kind === 'rater';
  P.ask = null; P.list = null; P.then = null;
  const end = (items) => { sayAll(P, ctx, items); P.then = 'close'; };
  if (step === 'start') { sayAll(P, ctx, [[C.intro, []]]); P.ask = { cur: 0, yes: 'pick', no: 'bye' }; return run; }
  if (step === 'bye') { end([[C.bye, []]]); return run; }
  if (step === 'close') { out.close = true; return run; }
  if (step === 'pick') { sayAll(P, ctx, [[C.which, []]]); P.list = { cur: 0, of: 'party', n: run.roster.length }; return run; }
  if (step.startsWith('mon:')) {
    const k = +step.slice(4), m = run.roster[k]; if (!m) return go(P, run, 'bye', ctx, out);
    P.who = k;
    if (rater) { sayAll(P, ctx, [[C.offer, [ctx.name(m)]]]); P.ask = { cur: 0, yes: 'entry', no: 'bye' }; return run; }
    if (movesOf(ctx.pack, m).length <= 1) { end([[C.onlyOne, [ctx.name(m)]]]); return run; }
    sayAll(P, ctx, [[C.whichMove, []]]); P.list = { cur: 0, of: 'moves', n: movesOf(ctx.pack, m).length }; return run;
  }
  if (step === 'entry') {                                         // the rater: "what shall the new nickname be?", then the host's text entry
    const m = run.roster[P.who];
    sayAll(P, ctx, [[C.ask, []]]); P.then = 'wait';
    out.effects.push({ type: 'raterEntry', value: m.nick || '', species: m.species });
    return run;
  }
  if (step === 'wait') { P.then = 'wait'; return run; }
  if (step.startsWith('move:')) {
    const k = +step.slice(5), m = run.roster[P.who], id = movesOf(ctx.pack, m)[k];
    P.move = k;
    sayAll(P, ctx, [[C.confirm, [ctx.name(m), ctx.moveName(id)]]]); P.ask = { cur: 0, yes: 'forget', no: 'bye' }; return run;
  }
  if (step === 'forget') {
    const m = run.roster[P.who], id = movesOf(ctx.pack, m)[P.move], f = forgetMove(ctx.pack, m, P.move);
    if (!f) { end([[C.onlyOne, [ctx.name(m)]]]); return run; }
    run = { ...run, roster: run.roster.map((x, i) => (i === P.who ? f : x)) };
    out.effects.push({ type: 'moveForgot', species: m.species, move: id });
    end([[C.done, [ctx.name(m), ctx.moveName(id)]]]);
    return run;
  }
  return go(P, run, 'bye', ctx, out);
}
export function openService(run, kind, cfg, ctx) {
  const P = { kind, cfg, pages: [], page: 0, ask: null, list: null, then: null, who: -1, move: -1 };
  const out = { effects: [], close: false };
  const r = go(P, run, 'start', ctx, out);
  return { ui: P, run: r, effects: out.effects };
}
const copy = (P) => JSON.parse(JSON.stringify(P));
const lastPage = (P) => P.page >= P.pages.length - 1;
export function svPress(P0, run, action, ctx) {
  const P = copy(P0), out = { effects: [], close: false };
  let r = run;
  const next = (step) => { r = go(P, r, step, ctx, out); };
  if (!lastPage(P)) { if (action === 'a' || action === 'b') P.page++; }
  else if (P.ask) {
    if (action === 'up' || action === 'down') P.ask.cur = 1 - P.ask.cur;
    else if (action === 'a') next(P.ask.cur === 0 ? P.ask.yes : P.ask.no);
    else if (action === 'b') next(P.ask.no);
  } else if (P.list) {
    const L = P.list, rows = L.n + 1;
    if (action === 'up') L.cur = (L.cur + rows - 1) % rows;
    else if (action === 'down') L.cur = (L.cur + 1) % rows;
    else if (action === 'a') next(L.cur >= L.n ? 'bye' : (L.of === 'party' ? 'mon:' : 'move:') + L.cur);
    else if (action === 'b') next('bye');
  } else if (P.then === 'wait') {                                  // the text entry is open: A re-opens it (it may have been dismissed)
    if (action === 'a') { const m = r.roster[P.who]; out.effects.push({ type: 'raterEntry', value: m.nick || '', species: m.species }); }
    else if (action === 'b') next('bye');
  } else if (action === 'a' || action === 'b') next(P.then || 'close');
  return { ui: P, run: r, close: out.close, effects: out.effects };
}
/** the host's text entry answered: the new nickname (null: cancelled) */
export function svNamed(P0, run, nick, ctx) {
  const P = copy(P0), out = { effects: [], close: false };
  if (P.kind !== 'rater' || P.then !== 'wait' || !run.roster[P.who]) return { ui: P0, run, close: false, effects: [] };
  if (nick == null) { go(P, run, 'bye', ctx, out); return { ui: P, run, close: false, effects: [] }; }
  const m = run.roster[P.who], before = ctx.name(m), f = renamed(m, nick, ctx.speciesName(m)), after = ctx.name(f);
  const r = { ...run, roster: run.roster.map((x, i) => (i === P.who ? f : x)) };
  sayAll(P, ctx, [[after === before ? P.cfg.same : P.cfg.better, [after]]]); P.then = 'close'; P.ask = null; P.list = null;
  out.effects.push({ type: 'renamed', species: m.species, name: after });
  return { ui: P, run: r, close: false, effects: out.effects };
}
export function svPointer(P0, run, hit, ctx) {
  if (!hit) return { ui: P0, run, close: false, effects: [] };
  if (hit.kind === 'yn' && P0.ask && lastPage(P0)) { const P = copy(P0); P.ask.cur = hit.i; return svPress(P, run, 'a', ctx); }
  if (hit.kind === 'row' && P0.list && lastPage(P0)) { const P = copy(P0); P.list.cur = hit.i; return svPress(P, run, 'a', ctx); }
  if (hit.kind === 'msg') return svPress(P0, run, 'a', ctx);
  return { ui: P0, run, close: false, effects: [] };
}
export const SV_GEOM = Object.freeze({
  msg: Object.freeze({ x: 0, y: 112, w: 240, h: 48 }),
  ask: Object.freeze({ x: 184, y: 76, w: 52, h: 32, pitch: 16 }),
  list: Object.freeze({ x: 4, y: 4, w: 132, pitch: 14, shown: 7 }),
});
/** the view in the DAY-CARE screen's shape */
export function svView(P, run, ctx) {
  const G = SV_GEOM, last = lastPage(P), hits = [{ kind: 'msg', x: G.msg.x, y: G.msg.y, w: G.msg.w, h: G.msg.h }];
  const v = { lines: P.pages[P.page] || [], last, more: !last || (!P.ask && !P.list && P.then !== 'wait'), ask: null, list: null, care: [], geom: G, hits };
  if (last && P.ask) {
    v.ask = { cur: P.ask.cur, yes: ctx.words.yes, no: ctx.words.no, x: G.ask.x, y: G.ask.y };
    for (let i = 0; i < 2; i++) hits.push({ kind: 'yn', i, x: G.ask.x, y: G.ask.y + i * G.ask.pitch, w: G.ask.w, h: G.ask.pitch });
  }
  if (last && P.list) {
    const rows = P.list.of === 'party'
      ? run.roster.map((m) => ({ species: m.species, ...ctx.label(m) }))
      : movesOf(ctx.pack, run.roster[P.who]).map((id) => ({ species: 0, name: ctx.moveName(id), level: '' }));
    rows.push({ species: 0, name: ctx.words.cancel, level: '' });
    const top = Math.max(0, Math.min(P.list.cur - G.list.shown + 1, rows.length - G.list.shown));
    v.list = { cur: P.list.cur, top, rows, x: G.list.x, y: G.list.y, w: G.list.w, pitch: G.list.pitch, shown: G.list.shown };
    for (let i = top; i < Math.min(rows.length, top + G.list.shown); i++) hits.push({ kind: 'row', i, x: G.list.x, y: G.list.y + 3 + (i - top) * G.list.pitch, w: G.list.w, h: G.list.pitch });
  }
  return v;
}
