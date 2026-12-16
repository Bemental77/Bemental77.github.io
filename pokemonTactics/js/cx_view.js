// pokemonTactics/js/cx_view.js -- HOW CHARGE TIME AND RESCUE ARE ASKED FOR AND SHOWN (rule features 'charge' and 'rescue'). model.js calls in
// through hooks fenced `// [cx:model]`; the rules are sim.js's (charge_sim.js, rescue.js). Pure: reads and writes the model (plain JSON), no DOM, no
// clock, no randomness.
//
//   const CXV = createCx(env, api)    api: { ME, VS, xy, CELL, msgSteps, subjOf, apply, afterAct, back, combat }
//   CXV.rows(m, u, rows)        the action menu: RESCUE (an adjacent lighter ally) and DROP (the carried unit onto a free cell beside you) after FIGHT
//   CXV.choose(m, id)           RESCUE / DROP chosen -> the cell pick (mode 'cxPick'); true = handled
//   CXV.press(m, action) / CXV.pointer(m, ev)   the cell pick: arrows / a tap move through the cells, A / a tap on the cell confirms, B returns
//   CXV.back(m)                 B in the pick: back to the action menu (true = handled)
//   CXV.events(m, e)            one sim event -> its animation steps (true = handled): 'charge' (the ROM's first-turn line: "flew up high!",
//                               "burrowed its way under the ground!", "absorbed light!" ...), 'release' (the camera on the unit; an empty area:
//                               "used MOVE!" and the ROM's miss line), 'recharge' (the ROM's "must recharge!"), 'chargeLost', 'rescue' (the
//                               ally is lifted off the map), 'unload' (it is set down)
//   CXV.anim(m, a)              the steps 'cxHide' / 'cxShow' (true = handled)
//   CXV.shown(m)                after model.js syncShown: a carried unit is not on the map
//   CXV.view(m, v)              v.moves.note (the move list: STRIKES NEXT TURN / THEN RECHARGES for a charging move); v.cx: the telegraphed charge areas (every pending charge: its cells, its side), the charge strip (FFT's turn list:
//                               who releases what next), the carried units (a half-size ROM icon over the carrier), the cell pick; v.units: a unit
//                               in the air drawn high, one underground / underwater not drawn (its cell marked); the forecast's reach line
//                               (CAN HIT + the ROM name of the target's move + xN, or OUT OF REACH); the danger zone (genre.js) with the charges'
//                               areas added and a semi-invulnerable unit of yours left out unless a foe can reach it (then its xN)
// Every word is words.js' (cx*) or the ROM's (move and species names, battle lines).

import { word } from './words.js';
import { targetsOf, unitById, unitAt, reach, shapeCells } from './reach.js';
import { pending, areaOf } from './charge_sim.js';
import { rescueTargets, dropCells } from './rescue.js';
import { DIRS, neighbor } from './terrain.js';

export const CXG = Object.freeze({ strip: Object.freeze({ x: 6, pitch: 18, h: 16 }), reachWin: Object.freeze({ x: 44, w: 152, h: 16 }) });
const featOn = (s, f) => !!(s && Array.isArray(s.feat) && s.feat.indexOf(f) >= 0);

export function createCx(env, api) {
  const { ME, VS, xy, CELL } = api;
  const W = env.stage.w;
  const combat = env.combat;
  const weightOf = combat && combat.weightOf ? combat.weightOf : null;
  const lift = 6;                                                   // a unit in the air is drawn this many pixels up (Fly / Bounce)

  /* ---- the action menu ---- */
  function rows(m, u, list) {
    const s = m.sim;
    if (!featOn(s, 'rescue') || !u) return list;
    const at = list.findIndex((r) => r.id === 'fight') + 1;
    const add = u.held ? [{ id: 'cxDrop', label: word('cxDrop'), disabled: !dropCells(s, u.id).length }]
      : rescueTargets(s, u.id, weightOf).length ? [{ id: 'cxRescue', label: word('cxRescue'), disabled: false }] : [];
    if (!add.length) return list;
    const out = list.slice(); out.splice(at, 0, ...add);
    return out;
  }
  function pickCells(m, what) {
    const s = m.sim, u = unitById(s, m.sel.unit);
    return what === 'cxRescue' ? rescueTargets(s, u.id, weightOf).map((id) => unitById(s, id).cell).sort((a, b) => a - b) : dropCells(s, u.id);
  }
  function choose(m, id) {
    if (id !== 'cxRescue' && id !== 'cxDrop') return false;
    const cells = pickCells(m, id);
    if (!cells.length) return true;
    m.cx = { what: id, cells, i: 0 };
    m.cursor = cells[0];
    m.mode = 'cxPick'; m.menu = null;
    return true;
  }
  function confirm(m, cell) {
    const P = m.cx;
    if (!P || P.cells.indexOf(cell) < 0) return false;
    const u = unitById(m.sim, m.sel.unit);
    m.cx = null;
    const cmd = { t: P.what === 'cxRescue' ? 'rescue' : 'drop', unit: u.id, to: cell };
    if (api.face && api.face(m, u, cmd)) return true;               // [fh] FFT: the turn ends with the facing select (A there sends cmd + face)
    api.apply(m, cmd);
    api.afterAct(m);
    return true;
  }
  function back(m) {
    if (m.mode !== 'cxPick') return false;
    const what = m.cx ? m.cx.what : 'cxRescue';
    const u = unitById(m.sim, m.sel.unit);
    m.cx = null; m.cursor = u.cell; m.mode = 'action';
    m.menu = { cursor: Math.max(0, api.actionRows(m).findIndex((r) => r.id === what)) };
    return true;
  }
  function press(m, action) {
    if (m.mode !== 'cxPick' || !m.cx) return false;
    const P = m.cx, n = P.cells.length;
    if (action === 'right' || action === 'down') { P.i = (P.i + 1) % n; m.cursor = P.cells[P.i]; }
    else if (action === 'left' || action === 'up') { P.i = (P.i + n - 1) % n; m.cursor = P.cells[P.i]; }
    else if (action === 'a') confirm(m, P.cells[P.i]);
    else if (action === 'b') back(m);
    return true;
  }
  function pointer(m, ev, cell) {
    if (m.mode !== 'cxPick' || !m.cx) return false;
    if (cell >= 0 && m.cx.cells.indexOf(cell) >= 0) { m.cx.i = m.cx.cells.indexOf(cell); m.cursor = cell; if (ev.kind === 'click') confirm(m, cell); }
    return true;
  }

  /* ---- events -> animation steps ---- */
  const chargeKey = (id, sinv) => {
    const nm = env.moveKey ? env.moveKey(id) : '';
    if (sinv === 'ground') return 'charge.ground';
    if (sinv === 'water') return 'charge.water';
    if (sinv === 'air') return nm === 'Bounce' ? 'charge.bounce' : 'charge.air';
    if (/Solar/.test(nm)) return 'charge.light';
    if (/Skull Bash/.test(nm)) return 'charge.head';
    if (/Razor Wind/.test(nm)) return 'charge.wind';
    if (/Sky Attack/.test(nm)) return 'charge.sky';
    return 'charge.generic';
  };
  function events(m, e) {
    const s = m.sim, u = e.unit ? s.units.find((x) => x.id === e.unit) : null;
    if (e.t === 'charge') {
      m.queue.push({ k: 'endDuel' }, { k: 'look', cell: u ? u.cell : -1 }, { k: 'bump', unit: e.unit, target: e.unit, t: 0 });
      m.queue.push(...api.msgSteps(env.msg(chargeKey(e.move, e.sinv), { subj: api.subjOf(u) })));
      if (e.sinv && e.sinv !== 'air') m.queue.push({ k: 'cxHide', unit: e.unit });
      m.queue.push({ k: 'look', cell: -1 });
      return true;
    }
    if (e.t === 'release') {
      m.queue.push({ k: 'endDuel' }, { k: 'cxShow', unit: e.unit, cell: u ? u.cell : -1 }, { k: 'look', cell: e.cell });
      if (e.none) m.queue.push(...api.msgSteps(env.msg('used', { subj: api.subjOf(u), b3: env.moveName(e.move) })), ...api.msgSteps(env.msg('miss', { subj: api.subjOf(u) })));
      m.queue.push({ k: 'look', cell: -1 });
      return true;
    }
    if (e.t === 'recharge') {
      m.queue.push({ k: 'endDuel' }, { k: 'look', cell: u ? u.cell : -1 }, ...api.msgSteps(env.msg('cant.recharge', { subj: api.subjOf(u) })), { k: 'look', cell: -1 });
      return true;
    }
    if (e.t === 'chargeLost') { m.queue.push({ k: 'cxShow', unit: e.unit, cell: u ? u.cell : -1 }); return true; }
    if (e.t === 'rescue') { m.queue.push({ k: 'endDuel' }, { k: 'bump', unit: e.unit, target: e.target, t: 0 }, { k: 'cxHide', unit: e.target }); return true; }
    if (e.t === 'unload') { m.queue.push({ k: 'look', cell: e.cell }, { k: 'cxShow', unit: e.target, cell: e.cell }, { k: 'look', cell: -1 }); return true; }
    return false;
  }
  function anim(m, a) {
    if (a.k !== 'cxHide' && a.k !== 'cxShow') return false;
    const sh = m.shown && m.shown[a.unit];
    if (sh && a.k === 'cxHide') sh.visible = false;
    if (sh && a.k === 'cxShow' && a.cell >= 0) { const p = xy(a.cell); Object.assign(sh, { cell: a.cell, x: p.x * CELL, y: p.y * CELL, ox: 0, oy: 0, visible: true }); }
    m.cur = null;
    return true;
  }
  function shown(m) {
    if (!m.shown || !m.sim) return;
    for (const u of m.sim.units) if (u.alive && u.cell < 0 && m.shown[u.id]) m.shown[u.id].visible = false;
  }

  /* ---- what can reach a semi-invulnerable unit (the forecast, the danger zone) ---- */
  /** The best factor any of `side`'s units could hit unit `t` (semi-invulnerable) with this phase from a stop of theirs (0: none can). */
  function reachThreat(s, side, t) {
    let best = 0;
    for (const f of s.units) {
      if (f.side !== side || !f.alive || f.cell < 0) continue;
      const stops = reach(s, f.id).stops;
      f.moves.forEach((mv, k) => {
        if ((mv.kind !== 'damage' && mv.kind !== 'status') || !(mv.pp > 0) || mv.chg) return;
        const x = combat.invOf ? combat.invOf(mv.id, t.sinv) | 0 : 0;
        if (x <= best) return;
        for (const stop of stops) {
          const cells = mv.target === 11 ? DIRS.map((d) => neighbor(W, s.terrain.h, stop, d)) : shapeCells(s, f.id, k, stop);
          if (cells.indexOf(t.cell) >= 0) { best = x; break; }
        }
      });
    }
    return best;
  }

  /* ---- the view ---- */
  function view(m, v) {
    if (m.scene !== 'map' || !m.sim) return;
    const s = m.sim, out = {};
    const chg = featOn(s, 'charge'), res = featOn(s, 'rescue');
    if (!chg && !res) return;
    const hid = api.hidden ? api.hidden(m) : new Set();
    const on = ((m.tick >> 3) & 1) === 0;
    // the move list says a move charges (FFT lists charge time with the ability): STRIKES NEXT TURN / THEN RECHARGES under its range
    if (chg && v.moves && m.sel && m.menu) {
      const u = unitById(s, m.sel.unit), mv = u && u.moves[m.menu.cursor];
      if (mv && mv.chg) v.moves.note = word('cxNextTurn'); else if (mv && mv.rch) v.moves.note = word('cxRecharge');
    }
    if (chg) {
      const P = pending(s).filter((p) => !hid.has(p.unit));
      if (P.length) {
        out.zones = P.map((p) => ({ cells: p.cells, side: p.side === ME ? 0 : 1, on }));
        out.strip = P.map((p) => { const u = unitById(s, p.unit); return { species: u.species, side: p.side === ME ? 0 : 1, move: env.moveName(p.id) }; });
      }
      // the initiative strip (genre.js v.gx.strip, the enemy phase's next actors): your charges release right after them, at your phase's start --
      // FFT's turn list shows the charge as a turn of its own -- so each is added at the strip's end, marked (cx_screen.js: the orange underline)
      if (v.gx && Array.isArray(v.gx.strip) && s.phase !== ME && !s.over) {
        const mine = P.filter((p) => p.side === ME).sort((a, b) => unitById(s, a.unit).slot - unitById(s, b.unit).slot);
        if (mine.length) { v.gx.strip = v.gx.strip.concat(mine.map((p) => ({ id: p.unit, species: unitById(s, p.unit).species, cx: 1 }))); out.stripMarks = v.gx.strip.map((e, i) => (e.cx ? i : -1)).filter((i) => i >= 0); }
      }
      // a unit in the air is drawn high; underground / underwater it is not drawn (its cell is marked)
      const down = [];
      if (v.units) for (const vu of v.units) {
        const u = unitById(s, vu.id);
        if (!u || !u.alive || !u.sinv || !vu.visible) continue;
        if (u.sinv === 'air') vu.y -= lift; else { vu.visible = false; down.push({ cell: u.cell, side: u.side === ME ? 0 : 1, kind: u.sinv }); }
      }
      if (down.length) out.down = down;
      // the forecast: what the move does to a semi-invulnerable target
      if (v.forecast && m.target && m.sel) {
        const a = unitById(s, m.sel.unit), k = m.target.move, tc = m.target.cells[m.target.i];
        const d = unitById(s, targetsOf(s, a.id, k, a.cell, tc)[0]);
        if (d && d.sinv && d.chg) {
          const x = combat.invOf ? combat.invOf(a.moves[k].id, d.sinv) | 0 : 0;
          out.reach = { hit: x > 0, words: x > 0 ? [word('cxCanHit'), env.moveName(d.chg.id), word('cxTimes', { n: x })] : [word('cxNoReach'), env.moveName(d.chg.id)], top: v.forecast.y < 72 };
        } else if (a.moves[k].chg) out.reach = { hit: true, charge: true, words: [word('cxNextTurn')], top: v.forecast.y < 72 };
        else if (a.moves[k].rch) out.reach = { hit: true, charge: true, words: [word('cxRecharge')], top: v.forecast.y < 72 };
      }
      // the danger zone (genre.js v.gx.danger): the foes' telegraphed areas are in it; a semi-invulnerable unit of yours is in it only when a foe can
      // reach it (its factor marked)
      if (v.gx && v.gx.danger) {
        const keep = new Set(v.gx.danger.cells);
        for (const p of P) if (p.side !== ME) for (const c of p.cells) keep.add(c);
        const tags = [];
        for (const u of s.units) {
          if (u.side !== ME || !u.alive || !u.sinv || u.cell < 0) continue;
          const x = reachThreat(s, 1 - ME, u);
          if (x) { keep.add(u.cell); tags.push({ cell: u.cell, n: x, words: [word('cxTimes', { n: x })] }); } else keep.delete(u.cell);
        }
        v.gx.danger.cells = [...keep].sort((a, b) => a - b);
        if (tags.length) out.dangerTags = tags;
      }
    }
    if (res) {
      const carry = [];
      for (const u of s.units) if (u.alive && u.held && u.cell >= 0 && !hid.has(u.id)) { const o = unitById(s, u.held); if (o) carry.push({ id: u.id, species: o.species }); }
      if (carry.length && v.units) out.carry = carry.map((c) => { const vu = v.units.find((x) => x.id === c.id); return vu && vu.visible ? { species: c.species, x: vu.x, y: vu.y } : null; }).filter(Boolean);
      if (m.mode === 'cxPick' && m.cx) {
        out.pick = { cells: m.cx.cells.slice(), on };
        v.cursor = { cell: m.cursor, x: (m.cursor % W) * CELL, y: ((m.cursor / W) | 0) * CELL, pulse: ((m.tick >> 4) & 1) };
        const u = unitById(s, m.sel.unit);
        if (u && m.cx.what === 'cxDrop' && u.held) { const o = unitById(s, u.held); if (o) out.ghost = { species: o.species, x: (m.cursor % W) * CELL, y: ((m.cursor / W) | 0) * CELL }; }
      }
      // the unit window over a carrier says what it carries (the ROM species name); the STATUS screen too
      if (v.info) { const u = unitById(s, v.info.id); if (u && u.held) { const o = unitById(s, u.held); if (o) out.infoCarry = { words: [word('cxCarrying'), env.speciesName(o.species)], place: v.info.place, side: v.info.side }; } }
    }
    if (Object.keys(out).length) v.cx = out;
    if (m.mode === 'cxPick' && v.mode !== 'busy') v.mode = 'cxPick';
  }

  return { rows, choose, press, pointer, back, events, anim, shown, view, reachThreat };
}
