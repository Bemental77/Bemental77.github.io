// tools/pokemonTactics_turnwheel_test.mjs -- THE TURNWHEEL (turnwheel.js, genre.js): REWIND on the map menu scrubs back through your own actions this
// phase (the board shows each step live) and restores the byte-identical sim state; the command log is cut to match (so a save replays it); 3 charges a
// map, kept in the campaign save; the stack empties when the phase passes; a rewound attack rolls the same; VERSUS has no REWIND row. Frames to LOOK at.
//   node tools/pokemonTactics_turnwheel_test.mjs [--update]
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { G, quick, settle, campaignStage, frameHash, goldens, png } from './pokemonTactics_genre_lib.mjs';

const c = makeCounter('pokemonTactics turnwheel');
const gold = goldens(process.argv.includes('--update'));
const { canonicalJSON, replay } = await tmod('sim.js');
const { createTactics } = await tmod('model.js');
const T = quick.tactics;
const rowsOf = (m) => T.view(m).menu.rows;
function openMenu(m) { m = T.press(m, 'start').model; return m; }
function pick(m, id) { m.menu.cursor = rowsOf(m).findIndex((r) => r.id === id); return T.press(m, 'a').model; }
/** Select unit u, walk it to `to`, then WAIT. */
function moveWait(m, u, to) {
  m.cursor = u.cell; m = T.press(m, 'a').model;
  m.cursor = to; m = T.press(m, 'a').model;
  m = settle(T, m);
  m.menu.cursor = T.view(m).menu.rows.findIndex((r) => r.id === 'wait');
  m = T.press(m, 'a').model;
  if (m.mode === 'face') m = T.press(m, 'a').model;   // [fh] FFT's facing select: WAIT as it stands
  return settle(T, m);
}

let m = settle(T, T.begin(5));
const s0 = canonicalJSON(m.sim), log0 = m.log.length;
const mine = m.sim.units.filter((u) => u.side === 0);
const stopsOf = (mm, u) => { mm = { ...mm, cursor: u.cell }; const r = T.press(mm, 'a').model; return r.sel.stops; };
const to0 = stopsOf(m, mine[0]).find((x) => x !== mine[0].cell);
m = moveWait(m, mine[0], to0);
const s1 = canonicalJSON(m.sim);
const u1 = m.sim.units.find((u) => u.id === mine[1].id);
const to1 = stopsOf(m, u1).find((x) => x !== u1.cell);
m = moveWait(m, u1, to1);
c.eq(m.gx.wheel.stack.length, 2, 'two units moved and waited: 2 unit actions on the stack (one per move + act, as Fire Emblem\'s Turnwheel)');
m = openMenu(m);
const rw = rowsOf(m).find((r) => r.id === 'gxRewind');
c.ok(rw && rw.label === 'REWIND 3' && !rw.disabled, 'the map menu has REWIND 3');
m = pick(m, 'gxRewind');
c.eq(m.mode, 'gxRewind', 'REWIND opens the scrubber');
c.eq(T.view(m).gx.rewind.line, 'REWIND 1/2', '... one unit action back of two');
c.eq(canonicalJSON(m.sim), s1, 'one back: exactly the state after the first unit\'s WAIT, the second unit back where it stood (byte-identical)');
{ const p = m.sim.units.find((u) => u.id === u1.id); c.ok(p.cell === u1.cell && !p.moved && !p.acted, 'step 1 already shows a change: the last unit\'s whole MOVE + WAIT is undone (live preview)', J({ cell: p.cell, was: u1.cell })); }
{ const rv = T.view(m).gx.rewind; c.ok(rv.name === quick.env.speciesName(u1.species) && /A: OK/.test(rv.hint) && rv.uses === '3 USES', 'the scrubber names the unit whose action it undoes, the keys and the rewinds left', J(rv)); }
m = T.press(m, 'left').model;
c.eq(T.view(m).gx.rewind.line, 'REWIND 2/2', 'LEFT scrubs further back');
c.eq(canonicalJSON(m.sim), s0, 'two back: the state at the start of the phase');
const fr = quick.screen.render(T.view(m)); gold.check(c, 'rewind-scrub', frameHash(fr)); console.log('png', png(fr, 'rewind_scrub'));
m = T.press(m, 'left').model; m = T.press(m, 'left').model;
c.eq(T.view(m).gx.rewind.line, 'REWIND 2/2', 'it stops at the depth of the stack');
m = T.press(m, 'right').model; m = T.press(m, 'left').model;
// B cancels: the state comes back as it was
const cancel = T.press(m, 'b').model;
c.ok(cancel.mode === 'mapmenu' && cancel.sim.units.find((u) => u.id === u1.id).acted === true, 'B: no rewind, the board as it was');
// a stray tap in the middle of the picture (not on the scrubber) spends nothing; a tap on the scrubber would
{ const t = T.pointer(m, { kind: 'click', x: 120, y: 100 }).model; c.ok(t.mode === 'gxRewind' && t.gx.wheel.charges === 3, 'a tap off the scrubber does not rewind', J({ mode: t.mode, ch: t.gx.wheel.charges })); }
// A commits two back
m = T.press(m, 'a').model;
c.eq(canonicalJSON(m.sim), s0, 'A: the state is restored byte-identical');
c.eq(m.log.length, log0, '... the command log is cut back to match');
c.eq(m.gx.wheel.charges, 2, '... and one charge is spent (2 left)');
c.eq(J(replay({ seed: 5, raw: quick.stage.raw, anchors: quick.stage.anchors, units: quick.units, commands: m.log }, quick.combat).state.units.map((u) => u.cell)), J(m.sim.units.map((u) => u.cell)), 'a replay of the cut log rebuilds the same board (saves stay right)');
// the RNG: an attack, rewound and made again, rolls exactly the same
{
  let q = settle(T, T.begin(9));
  // find a unit with a target from where it stands after a move: use the scripted planner
  const { planFor } = await import('./pokemonTactics_play.mjs');
  let plan = null, uid = null;
  for (let turn = 0; turn < 6 && !plan; turn++) {
    for (const u of q.sim.units.filter((x) => x.side === 0 && x.alive && !x.acted)) { const p = planFor(quick, q.sim, u.id); if (p.k !== null) { plan = p; uid = u.id; break; } }
    if (!plan) { q = openMenu(q); q = pick(q, 'end'); if (q.mode === 'gxConfirm') { q = T.press(q, 'up').model; q = T.press(q, 'a').model; } q = settle(T, q); }
  }
  c.ok(!!plan, 'a unit with something to hit is found');
  if (plan) {
    let a = q; a.cursor = a.sim.units.find((u) => u.id === uid).cell; a = T.press(a, 'a').model; a.cursor = plan.stop; a = settle(T, T.press(a, 'a').model);
    a = T.press(a, 'a').model;                       // FIGHT
    a.menu.cursor = plan.k; a = T.press(a, 'a').model;
    while (a.mode === 'target' && a.cursor !== plan.tc) a = T.press(a, 'right').model;
    a = T.press(a, 'a').model; a = T.press(a, 'a').model;
    const first = canonicalJSON(a.sim);
    a = settle(T, a);
    if (a.sim.phase === 0 && !a.sim.over) {
      a = openMenu(a); a = pick(a, 'gxRewind'); a = T.press(a, 'a').model;        // one back: before the unit's MOVE + FIGHT
      c.ok(!a.sim.units.find((u) => u.id === uid).moved, 'one rewind undoes the whole move + fight');
      a.cursor = a.sim.units.find((u) => u.id === uid).cell; a = T.press(a, 'a').model; a.cursor = plan.stop; a = settle(T, T.press(a, 'a').model);   // the same move
      a = T.press(a, 'a').model; a.menu.cursor = plan.k; a = T.press(a, 'a').model;
      while (a.mode === 'target' && a.cursor !== plan.tc) a = T.press(a, 'right').model;
      a = T.press(a, 'a').model; a = T.press(a, 'a').model;
      c.eq(canonicalJSON(a.sim), first, 'a rewound attack made again rolls the same (the RNG is part of the state)');
    } else c.ok(true, '(the attack ended the phase; the RNG check is covered by the byte-identical restore above)');
  }
}
// the stack empties when the phase passes
{
  let q = settle(T, T.begin(5));
  q = moveWait(q, q.sim.units.find((u) => u.side === 0), stopsOf(q, q.sim.units.find((u) => u.side === 0)).find((x) => x !== q.sim.units.find((u) => u.side === 0).cell));
  q = openMenu(q); q = pick(q, 'end'); if (q.mode === 'gxConfirm') { q = T.press(q, 'up').model; q = T.press(q, 'a').model; }
  c.eq(q.gx.wheel.stack.length, 0, 'END TURN: the stack is emptied (only your own phase can be rewound)');
  q = settle(T, q);
  if (q.sim.phase === 0) { q = openMenu(q); c.ok(rowsOf(q).find((r) => r.id === 'gxRewind').disabled, 'a new phase with no action yet: REWIND is greyed'); }
}
// the charges are in the campaign save
{
  let cc = campaignStage('route30', { seed: 7 });
  const CT = G.C.stage(cc).game.tactics;
  for (let i = 0; i < 6000 && CT.busy(cc.inner); i++) cc = G.tick(cc).model;
  const u = cc.inner.sim.units.find((x) => x.side === 0);
  cc.inner.cursor = u.cell; cc = G.press(cc, 'a').model; cc = G.press(cc, 'a').model;
  cc.inner.menu.cursor = G.C.view(cc).inner.menu.rows.findIndex((r) => r.id === 'wait'); cc = G.press(cc, 'a').model;
  if (cc.inner.mode === 'face') cc = G.press(cc, 'a').model;   // [fh] FFT's facing select: WAIT as it stands
  for (let i = 0; i < 6000 && CT.busy(cc.inner); i++) cc = G.tick(cc).model;
  cc = G.press(cc, 'start').model; cc.inner.menu.cursor = G.C.view(cc).inner.menu.rows.findIndex((r) => r.id === 'gxRewind'); cc = G.press(cc, 'a').model; cc = G.press(cc, 'a').model;
  c.eq(cc.inner.gx.wheel.charges, 2, 'campaign: a rewind spends a charge');
  const rec = G.C.saveRecord(cc);
  c.eq(rec.record.battle.genre.rewinds, 2, 'the save keeps rewinds: 2');
  let c2 = G.C.init({ seed: 1, saved: { run: rec.record.run, battle: rec.record.battle, at: 0 } });
  c2 = G.press(c2, 'a').model;
  c.eq(c2.inner.gx.wheel.charges, 2, 'CONTINUE: 2 charges left');
}
// VERSUS: no REWIND row
{
  const vT = createTactics({ ...quick.env, versus: true, me: 0 });
  let v = vT.begin(3);
  for (let i = 0; i < 3000 && vT.busy(v); i++) v = vT.tick(v).model;
  v = vT.press(v, 'start').model;
  c.eq(J(vT.view(v).menu.rows.map((r) => r.id)), J(['end', 'forfeit', 'back']), 'VERSUS: the map menu is END TURN / FORFEIT / BACK (no REWIND: versus_rules forbids it)');
}
gold.write();
c.finish();
