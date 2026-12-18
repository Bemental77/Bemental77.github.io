// pokemonTactics/js/daycare_menu.js -- THE DAY CARE'S TALK (RULES.md "The Day Care"): the games' Day-Care conversation as a pure model, every
// line the ROM's own (daycare.js DC_TEXT), YES / NO and the party list as the games show them.
//
//   SoulGold (Emerald's Day-Care Lady and Man): an Egg waiting ("Ah, it's you! ... You do want it, yes?") first; then with none left there
//     "I'm the Day-Care Lady ... Would you like us to raise one?"; with one there "We can raise two ... raise one more?" (NO: the take-back
//     question); with two "Will you take your Pokemon back?" (which one, the levels grown, the price, "Perfect! Here's your Pokemon.").
//   Ultra Violet (FireRed's Route 5 man): one Pokemon; "I run the DAY-CARE service ..." or, with one there, the levels grown ("You're back
//     already?" when none) and "You owe me $N ...".
//
//   openDayCare(run, cfg, ctx) -> P;  dcPress(P, run, action, ctx) / dcPointer(P, run, hit, ctx) -> { ui, run, close, effects };  dcView(P, run, ctx)
//   ctx: { kind 'sg'|'uv', pack, say(key, vals) -> pages (string[][]), name(m) -> its name, label(m) -> { name, level }, words { yes, no, cancel } }

import { careOf, leave, priceOf, takeBack, takeEgg } from './daycare.js';
import { MAX_ROSTER } from './progress.js';

export const DC_GEOM = Object.freeze({
  msg: Object.freeze({ x: 0, y: 112, w: 240, h: 48 }),
  ask: Object.freeze({ x: 184, y: 76, w: 52, h: 32, pitch: 16 }),
  list: Object.freeze({ x: 4, y: 4, w: 132, pitch: 14, shown: 7 }),
  care: Object.freeze({ x: 144, y: 4, w: 92, pitch: 30 }),
});

function sayAll(P, ctx, items) { P.pages = []; for (const [k, vals] of items) P.pages.push(...ctx.say(k, vals)); P.page = 0; }
/** the next step: what it says, and what it asks */
function go(P, run0, step, ctx, out) {
  let run = run0;
  const C = careOf(run), sg = P.kind === 'sg';
  P.ask = null; P.list = null; P.then = null; P.step = step;
  const end = (items) => { sayAll(P, ctx, items); P.then = 'close'; };
  switch (step) {
    case 'start':
      if (P.eggs && C.egg) { sayAll(P, ctx, [['eggFound', []]]); P.ask = { cur: 0, yes: 'eggYes', no: 'main' }; return run; }
      return go(P, run, 'main', ctx, out);
    case 'eggYes': {
      const r = takeEgg(run, ctx.pack);
      if (!r.ok) { end([['teamFull', []]]); return run; }
      out.effects.push({ type: 'dcEgg' });
      sayAll(P, ctx, [['gotEgg', []]]); P.then = 'main'; return r.run;
    }
    case 'main': {
      const n = C.mons.length;
      if (n === 0) { sayAll(P, ctx, [['intro', []]]); P.ask = { cur: 0, yes: 'pick', no: 'bye' }; return run; }
      if (n < P.slots) { sayAll(P, ctx, [['oneMore', []]]); P.ask = { cur: 0, yes: 'pick', no: 'takeAsk' }; return run; }
      return go(P, run, sg ? 'takeAsk' : 'back:0', ctx, out);
    }
    case 'pick':
      if (run.roster.length <= 1) { end([['justOne', []]]); return run; }
      sayAll(P, ctx, [['which', []]]);
      P.list = { cur: 0, of: 'party', n: run.roster.length };
      return run;
    case 'takeAsk': {
      sayAll(P, ctx, [['takeBack', []]]);
      P.ask = { cur: 0, yes: C.mons.length > 1 ? 'pickBack' : 'back:0', no: 'bye' }; return run;
    }
    case 'pickBack':
      sayAll(P, ctx, [['whichBack', []]]);
      P.list = { cur: 0, of: 'care', n: C.mons.length };
      return run;
    case 'bye': end([['comeAgain', []]]); return run;
    case 'close': out.close = true; return run;
    default: break;
  }
  if (step.startsWith('back:')) {
    const i = +step.slice(5), cm = C.mons[i]; if (!cm) return go(P, run, 'bye', ctx, out);
    const { levels, price } = priceOf(cm), nm = ctx.name(cm.m), items = [];
    if (levels > 0) items.push(['grown', [nm, levels]]); else if (!sg) items.push(['notYet', [nm]]);
    items.push(['cost', [nm, price]]);
    sayAll(P, ctx, items); P.ask = { cur: 0, yes: 'pay:' + i, no: 'bye' };
    return run;
  }
  if (step.startsWith('pay:')) {
    const i = +step.slice(4), r = takeBack(run, i, ctx.pack);
    if (!r.ok) { end([[r.why === 'party' ? 'teamFull' : 'noMoney', []]]); return run; }
    out.effects.push({ type: 'dcTake', species: r.member.species, price: r.price });
    end([['perfect', []], ['tookBack', [ctx.name(r.member)]]]);
    return r.run;
  }
  if (step.startsWith('left:')) {
    const k = +step.slice(5), m = run.roster[k], r = leave(run, k, P.slots);
    if (!r.ok) { end([[r.why === 'one' ? 'justOne' : 'comeAgain', []]]); return run; }
    out.effects.push({ type: 'dcLeave', species: m.species });
    sayAll(P, ctx, [['fine', [ctx.name(m)]]]);
    P.then = sg && careOf(r.run).mons.length < P.slots ? 'more' : 'close';
    return r.run;
  }
  if (step === 'more') { sayAll(P, ctx, [['oneMore', []]]); P.ask = { cur: 0, yes: 'pick', no: 'bye' }; return run; }
  return go(P, run, 'bye', ctx, out);
}

export function openDayCare(run, cfg, ctx) {
  const P = { kind: ctx.kind, slots: cfg.slots, eggs: !!cfg.eggs, pages: [], page: 0, ask: null, list: null, then: null, step: '' };
  const out = { effects: [], close: false };
  const r = go(P, run, 'start', ctx, out);
  return { ui: P, run: r, effects: out.effects };
}
const copy = (P) => JSON.parse(JSON.stringify(P));
const lastPage = (P) => P.page >= P.pages.length - 1;

export function dcPress(P0, run, action, ctx) {
  const P = copy(P0), out = { effects: [], close: false };
  let r = run;
  const next = (step) => { r = go(P, r, step, ctx, out); };
  if (!lastPage(P)) { if (action === 'a' || action === 'b') P.page++; return { ui: P, run: r, close: false, effects: [] }; }
  if (P.ask) {
    if (action === 'up' || action === 'down') P.ask.cur = 1 - P.ask.cur;
    else if (action === 'a') next(P.ask.cur === 0 ? P.ask.yes : P.ask.no);
    else if (action === 'b') next(P.ask.no);
  } else if (P.list) {
    const L = P.list, rows = L.n + 1;
    if (action === 'up') L.cur = (L.cur + rows - 1) % rows;
    else if (action === 'down') L.cur = (L.cur + 1) % rows;
    else if (action === 'a') next(L.cur >= L.n ? 'bye' : (L.of === 'party' ? 'left:' : 'back:') + L.cur);
    else if (action === 'b') next('bye');
  } else if (action === 'a' || action === 'b') next(P.then || 'close');
  return { ui: P, run: r, close: out.close, effects: out.effects };
}

/** a tap: on the message (reads on), a YES / NO row, a list row */
export function dcPointer(P0, run, hit, ctx) {
  if (!hit) return { ui: P0, run, close: false, effects: [] };
  if (hit.kind === 'yn' && P0.ask && lastPage(P0)) { const P = copy(P0); P.ask.cur = hit.i; return dcPress(P, run, 'a', ctx); }
  if (hit.kind === 'row' && P0.list && lastPage(P0)) { const P = copy(P0); P.list.cur = hit.i; return dcPress(P, run, 'a', ctx); }
  if (hit.kind === 'msg') return dcPress(P0, run, 'a', ctx);
  return { ui: P0, run, close: false, effects: [] };
}

export function dcView(P, run, ctx) {
  const G = DC_GEOM, last = lastPage(P), C = careOf(run), hits = [{ kind: 'msg', x: G.msg.x, y: G.msg.y, w: G.msg.w, h: G.msg.h }];
  const v = { lines: P.pages[P.page] || [], last, more: !last || (!P.ask && !P.list), ask: null, list: null, care: C.mons.map((cm) => ({ species: cm.m.species, ...ctx.label(cm.m) })), geom: G, hits };
  if (last && P.ask) {
    v.ask = { cur: P.ask.cur, yes: ctx.words.yes, no: ctx.words.no, x: G.ask.x, y: G.ask.y };
    for (let i = 0; i < 2; i++) hits.push({ kind: 'yn', i, x: G.ask.x, y: G.ask.y + i * G.ask.pitch, w: G.ask.w, h: G.ask.pitch });
  }
  if (last && P.list) {
    const ms = P.list.of === 'party' ? run.roster : C.mons.map((cm) => cm.m);
    const rows = ms.map((m) => ({ species: m.species, ...ctx.label(m) })).concat([{ species: 0, name: ctx.words.cancel, level: '' }]);
    const top = Math.max(0, Math.min(P.list.cur - G.list.shown + 1, rows.length - G.list.shown));
    v.list = { cur: P.list.cur, top, rows, x: G.list.x, y: G.list.y, w: G.list.w, pitch: G.list.pitch, shown: G.list.shown };
    for (let i = top; i < Math.min(rows.length, top + G.list.shown); i++) hits.push({ kind: 'row', i, x: G.list.x, y: G.list.y + 3 + (i - top) * G.list.pitch, w: G.list.w, h: G.list.pitch });
  }
  return v;
}
export const PARTY_MAX = MAX_ROSTER;
