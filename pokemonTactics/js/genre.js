// pokemonTactics/js/genre.js -- THE TACTICS-GENRE LAYER OVER model.js: the danger zone, battle speed, the Turnwheel, RETREAT and TIME UP, the
// objective banner and STATUS panel, the end-turn prompt, the terrain window and the initiative strip. model.js calls in through small hooks fenced
// `// [genre:...]`; everything here is plain JSON on the model (m.gx), so model.js stays pure (no DOM, no clock, no storage, no randomness).
//
//   const G = createGenre(env, api);    api: model.js's own helpers (see the hook in model.js)
//   m.gx = { speed, danger, dk, dc, wheel, confirm, rw, fastUntil, timeUp, log, hold }
//
// Every word comes from words.js (keys tx*). Every sim change goes through a sim command (sim.js) or is a rewind to a state the sim itself produced.

import { word } from './words.js';
import { scaledTiming, speedOf, nextSpeed, DEFAULT_SPEED, SKIP_HOLD, FAST_HOLD } from './tempo.js';
import { dangerCells, edges } from './danger.js';
import * as TW from './turnwheel.js';
import { kindOf, label as objLabel, LIMITED, TURN_LIMIT, check as objectiveCheck } from './objective.js';
import { cellFx } from './terrain_fx.js';
import { nextActors, bySpeed } from './initiative.js';
import { tagOf } from './ai_tags.js';
import { canonicalJSON, RULES_VERSION } from './sim.js';
// [mapx:genre] begin
import { hiddenIds } from './fog.js';
import { nextWave, pending as foesToCome } from './waves.js';
// [mapx:genre] end

export const GX = Object.freeze({
  terrainWin: Object.freeze({ w: 64, h: 24 }),          // (the spec's 56 px did not hold "DEF 10  AVO 15" in the ROM font: measured, 64)
  confirm: Object.freeze({ x: 172, y: 118, w: 52, pitch: 16 }),
  panel: Object.freeze({ x: 8, y: 8, w: 224, h: 144 }),
  rewind: Object.freeze({ x: 32, y: 8, w: 176, h: 30 }),
  objBanner: Object.freeze({ x: 24, y: 52, w: 192, h: 34 }),
  strip: Object.freeze({ x: 4, y: 2, pitch: 18 }),
  units: Object.freeze({ x: 8, y: 8, w: 224, h: 144, top: 14, pitch: 14, rows: 9 }),   // the UNITS list (Fire Emblem's Unit menu)
});
// START held this many frames ON THE END TURN PROMPT (the press itself made while the prompt was already up) answers YES. It used to end the turn from the
// map menu too, counting from the very press that OPENED the menu: a thumb resting on MENU for half a second ended turn 1 with every unit unmoved and
// skipped the "N READY. END TURN?" question (README rule G2). Never with SELECT also held (the controller-reset chord, Start + Select 2 s).
const HOLD_START = 30;

/** (tfix-4) The battle-animation setting (Fire Emblem's): 'on' = the ROM move animation as a cut-in, 'map' = on the map with the move's ROM sounds,
 *  'off' = on the map, no move sounds. The model never reads it (anim.js does); it is kept in m.gx so the map menu shows and changes it. */
export const ANIMS = Object.freeze(['on', 'map', 'off']);
export const animOf = (v) => (ANIMS.includes(v) ? v : 'on');
export const nextAnim = (v, dir = 1) => ANIMS[(ANIMS.indexOf(animOf(v)) + ANIMS.length + (dir < 0 ? -1 : 1)) % ANIMS.length];
const ANIM_WORD = Object.freeze({ on: 'txAnimOn', map: 'txAnimMap', off: 'txAnimOff' });

export function createGenre(env, api) {
  const { ME, VS } = api;
  const W = env.stage.w;
  const limitOn = !VS && !!env.campaign;
  const limit = limitOn ? (Number.isInteger(env.turnLimit) && env.turnLimit > 0 ? env.turnLimit : TURN_LIMIT) : 0;
  const typesOf = env.combat && env.combat.typesOf ? env.combat.typesOf : () => [];

  function fresh(m) {
    m.gx = { speed: speedOf(env.speed || DEFAULT_SPEED), anim: animOf(env.anim), tick: env.tick === true, danger: false, dk: null, dc: null, wheel: TW.fresh(), confirm: null, rw: null, fastUntil: 0, timeUp: 0, log: null, hold: 0, holdOk: false, list: 0 };
  }
  const gx = (m) => { if (!m.gx) fresh(m); return m.gx; };
  /** The timing table at this moment: the setting, or 4x while B is held in the enemy phase (SKIP stays SKIP). */
  function T(m) {
    const g = gx(m), foe = m.sim && m.sim.phase !== ME;
    const sp = foe && g.speed !== 'skip' && g.fastUntil > m.tick ? '4x' : g.speed;
    return scaledTiming(api.TIMING, sp);
  }
  const skipping = (m) => gx(m).speed === 'skip' && m.sim && m.sim.phase !== ME && !VS;

  /* ---- the danger zone (danger.js): cached by the command count, recomputed after every command (move, faint, phase) ---- */
  function dangerKey(m) { return (m.log ? m.log.length : 0) + ':' + gx(m).wheel.charges + ':' + (m.sim ? m.sim.phase + '/' + m.sim.turn : ''); }
  function refreshDanger(m) {
    const g = gx(m);
    if (!g.danger || !m.sim) { g.dk = null; g.dc = null; return; }
    const k = dangerKey(m);
    if (g.dk === k) return;
    g.dk = k; g.dc = dangerCells(m.sim, 1 - ME);
  }

  /* ---- the map menu ---- */
  function mapRows(m, base) {
    if (VS) return base;
    const g = gx(m);
    // (integration, tfix-all) OPTIONS: SPEED, ANIM and CLICK on a page of their own (Fire Emblem's Options), so the map menu keeps nine rows at the 16 px pitch
    if (g.sub === 'opt') return [{ id: 'gxSpeed', label: speedLabel(g.speed), disabled: false }, { id: 'gxAnim', label: word(ANIM_WORD[animOf(g.anim)]), disabled: false },
      { id: 'gxTick', label: word(g.tick === true ? 'txTickOn' : 'txTickOff'), disabled: false }, base.find((r) => r.id === 'back')];
    const rows = [base.find((r) => r.id === 'end'), { id: 'gxUnits', label: word('txUnits'), disabled: false }, { id: 'gxStatus', label: word('status'), disabled: false }];
    rows.push({ id: 'gxMap', label: word('txMap'), disabled: false });                                     // the whole stage at a glance
    rows.push({ id: 'gxDanger', label: word(g.danger ? 'txDangerHide' : 'txDangerShow'), disabled: false });   // what choosing it DOES (touch has no SELECT: the same toggle)
    rows.push({ id: 'gxRewind', label: word('txRewind', { n: g.wheel.charges }), disabled: !(g.wheel.charges > 0 && TW.depth(g.wheel) > 0) });
    rows.push({ id: 'gxOptions', label: word('options'), disabled: false });     // SPEED, (tfix-4) ANIM ON / MAP / OFF and the map cursor's CLICK
    rows.push({ id: 'gxRetreat', label: word('txRetreat'), disabled: false });     // the campaign: back to the map; the quick battle: back to the title, its suspend erased (F95)
    rows.push(base.find((r) => r.id === 'back'));
    return rows;
  }
  const speedLabel = (sp) => (sp === 'skip' ? word('txSpeedSkip') : word('txSpeedRow', { n: { '1x': 1, '2x': 2, '4x': 4 }[sp] }));
  /** A map-menu row chosen. -> true when it was one of ours (END TURN included: it may ask first). */
  function mapPick(m, id, fx) {
    const g = gx(m);
    if (id === 'gxOptions' && !VS) { g.sub = 'opt'; m.menu = { cursor: 0 }; return true; }
    if (id === 'back' && g.sub) { closeSub(m); return true; }
    if (id === 'end' && !VS) {
      const n = api.readyUnits(m).length;
      if (n > 0) { g.confirm = { what: 'end', n, cur: 1 }; m.mode = 'gxConfirm'; m.menu = null; return true; }
      return false;
    }
    if (id === 'gxStatus') { m.mode = 'gxPanel'; m.menu = null; return true; }
    if (id === 'gxUnits') { g.list = 0; m.mode = 'gxUnits'; m.menu = null; return true; }
    if (id === 'gxMap') { m.mode = 'gxMap'; m.menu = null; return true; }
    if (id === 'gxDanger') { g.danger = !g.danger; g.dk = null; refreshDanger(m); fx.push({ type: 'danger', on: g.danger }); m.mode = 'free'; m.menu = null; return true; }
    if (id === 'gxSpeed') { g.speed = nextSpeed(g.speed, 1); fx.push({ type: 'speed', value: g.speed }); return true; }
    if (id === 'gxAnim') { g.anim = nextAnim(g.anim, 1); fx.push({ type: 'anim', value: g.anim }); return true; }
    if (id === 'gxTick') { g.tick = g.tick !== true; fx.push({ type: 'tick', value: g.tick }); return true; }
    if (id === 'gxRetreat') { g.confirm = { what: 'retreat', cur: 1 }; m.mode = 'gxConfirm'; m.menu = null; return true; }
    if (id === 'gxRewind') {
      if (!(g.wheel.charges > 0 && TW.depth(g.wheel) > 0)) return true;
      g.rw = { k: 1, base: canonicalJSON(m.sim) };
      preview(m);
      m.mode = 'gxRewind'; m.menu = null; return true;
    }
    return false;
  }
  function preview(m) { const g = gx(m), t = TW.target(g.wheel, g.rw.k); m.sim = t.sim; api.syncShown(m, true); }
  function commitRewind(m) {
    const g = gx(m), t = TW.target(g.wheel, g.rw.k);
    m.sim = t.sim; m.log = m.log.slice(0, t.logLen);
    g.wheel = { ...g.wheel, charges: g.wheel.charges - 1, stack: g.wheel.stack.slice(0, g.wheel.stack.length - t.k) };
    g.rw = null; m.mode = 'free'; m.menu = null; m.sel = null; m.target = null; m.peek = null;
    api.syncShown(m, true);
    refreshDanger(m);
  }
  /** Why REWIND is greyed (beside the row, after it was chosen): no action of yours yet this phase, or no rewinds left. */
  function rewindWhy(m) { const g = gx(m); return [word('txRewind', { n: g.wheel.charges }), word(g.wheel.charges > 0 ? 'txRewindNone' : 'txRewindEmpty')]; }
  /** The UNITS list's rows: yours, then the foes, each alive one with its HP, status, held item and whether it has acted. */
  const listUnits = (m) => m.sim.units.filter((u) => u.alive).sort((a, b) => (a.side === ME ? 0 : 1) - (b.side === ME ? 0 : 1));
  /** Close the UNITS list / the MAP onto a unit or cell: the cursor there, the camera centred on it (cell < 0: back to the map menu). */
  function closeOnto(m, cell, backTo) {
    if (cell >= 0) { m.cursor = cell; m.camFree = false; const p = { x: cell % W, y: (cell / W) | 0 }; m.cam = api.centre(p.x, p.y); m.camGoal = m.cam; m.mode = 'free'; m.menu = null; return; }
    m.mode = 'mapmenu'; m.menu = { cursor: api.mapRows(m).findIndex((r) => r.id === backTo) };
  }
  function cancelRewind(m) { const g = gx(m); m.sim = JSON.parse(g.rw.base); g.rw = null; api.syncShown(m, true); m.mode = 'mapmenu'; m.menu = { cursor: api.mapRows(m).findIndex((r) => r.id === 'gxRewind') }; }

  /** Input before model.js's own (true = taken). `early` runs before the busy / phase checks: a B tap in the enemy phase gives FAST_HOLD frames of 4x
   *  (HOLDING B is read from the held keys each frame, in tick). */
  function pressEarly(m, action) {
    if (action === 'b' && m.sim && m.sim.phase !== ME && !VS) gx(m).fastUntil = m.tick + FAST_HOLD;
    return false;
  }
  /** The OPTIONS page closed: back on the map menu, its cursor on OPTIONS. */
  function closeSub(m) { const g = gx(m); g.sub = null; m.menu = { cursor: Math.max(0, api.mapRows(m).findIndex((r) => r.id === 'gxOptions')) }; }
  function press(m, action, fx) {
    const g = gx(m);
    if (g.sub && m.mode !== 'mapmenu') g.sub = null;                        // the OPTIONS page belongs to an open map menu only
    if (g.sub && m.mode === 'mapmenu' && action === 'b') { closeSub(m); return true; }
    if (action === 'start') g.holdOk = m.mode === 'gxConfirm' && !!g.confirm && g.confirm.what === 'end';   // only a press made ON the END TURN prompt may be held to answer it
    if (m.mode === 'gxUnits') {
      const L = listUnits(m), n = L.length;
      if (action === 'up' || action === 'down') { g.list = (g.list + n + (action === 'up' ? -1 : 1)) % n; return true; }
      if (action === 'a') { const u = L[g.list]; closeOnto(m, u ? u.cell : -1, 'gxUnits'); return true; }
      if (action === 'x' || action === 'r') { const u = L[g.list]; if (u) { m.status = { unit: u.id, back: 'gxUnits', menu: null }; m.mode = 'status'; } return true; }
      if (action === 'b' || action === 'start') { closeOnto(m, -1, 'gxUnits'); return true; }
      return true;
    }
    if (m.mode === 'gxMap') {
      const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[action];
      if (d) { const x = (m.cursor % W) + d[0], y = ((m.cursor / W) | 0) + d[1]; if (x >= 0 && y >= 0 && x < W && y < api.H) m.cursor = y * W + x; return true; }
      if (action === 'a') { closeOnto(m, m.cursor, 'gxMap'); return true; }
      if (action === 'b' || action === 'start' || action === 'select') { closeOnto(m, -1, 'gxMap'); return true; }
      return true;
    }
    if (m.mode === 'gxPanel') { if (action === 'a' || action === 'b' || action === 'start' || action === 'x') { m.mode = 'mapmenu'; m.menu = { cursor: api.mapRows(m).findIndex((r) => r.id === 'gxStatus') }; } return true; }
    if (m.mode === 'gxConfirm') {
      const C = g.confirm;
      if (action === 'up' || action === 'down') { C.cur = 1 - C.cur; return true; }
      if (action === 'b' || (action === 'a' && C.cur === 1)) { g.confirm = null; m.mode = 'mapmenu'; m.menu = { cursor: api.mapRows(m).findIndex((r) => r.id === (C.what === 'end' ? 'end' : 'gxRetreat')) }; return true; }
      if (action === 'a') { g.confirm = null; if (C.what === 'end') api.endTurn(m); else { m.mode = 'free'; m.menu = null; fx.push({ type: 'retreat', why: 'menu' }); } }
      return true;
    }
    if (m.mode === 'gxRewind') {
      const d = TW.depth(g.wheel);
      if (action === 'left') { g.rw.k = Math.min(d, g.rw.k + 1); preview(m); return true; }
      if (action === 'right') { g.rw.k = Math.max(1, g.rw.k - 1); preview(m); return true; }
      if (action === 'a') { commitRewind(m); fx.push({ type: 'rewind' }); return true; }
      if (action === 'b') { cancelRewind(m); return true; }
      return true;
    }
    if (action === 'select' && (m.mode === 'free' || m.mode === 'select' || m.mode === 'peek')) { g.danger = !g.danger; g.dk = null; refreshDanger(m); fx.push({ type: 'danger', on: g.danger }); return true; }
    if (m.mode === 'mapmenu' && (action === 'left' || action === 'right')) {
      const rows = api.mapRows(m), r = rows[m.menu.cursor];
      if (r && r.id === 'gxSpeed') { g.speed = nextSpeed(g.speed, action === 'left' ? -1 : 1); fx.push({ type: 'speed', value: g.speed }); return true; }
      if (r && r.id === 'gxAnim') { g.anim = nextAnim(g.anim, action === 'left' ? -1 : 1); fx.push({ type: 'anim', value: g.anim }); return true; }
      if (r && r.id === 'gxTick') { g.tick = g.tick !== true; fx.push({ type: 'tick', value: g.tick }); return true; }
    }
    return false;
  }
  function pointer(m, ev, fx) {
    const g = gx(m), click = ev.kind === 'click';
    if (g.sub && m.mode !== 'mapmenu') g.sub = null;
    if (m.mode === 'gxPanel') { if (click) press(m, 'b', fx); return true; }
    if (m.mode === 'gxUnits') {                    // a row: that unit (the cursor and camera go to it); off the list: back to the map menu
      const U = GX.units, L = listUnits(m), first = Math.max(0, Math.min(g.list - U.rows + 1, L.length - U.rows));
      const i = ev.x >= U.x && ev.x < U.x + U.w && ev.y >= U.y + U.top && ev.y < U.y + U.top + U.rows * U.pitch ? first + Math.floor((ev.y - U.y - U.top) / U.pitch) : -1;
      if (i >= 0 && i < L.length) { g.list = i; if (click) closeOnto(m, L[i].cell, 'gxUnits'); }
      else if (click && !(ev.x >= U.x - 6 && ev.x < U.x + U.w + 6 && ev.y >= U.y - 6 && ev.y < U.y + U.h + 6)) closeOnto(m, -1, 'gxUnits');
      return true;
    }
    if (m.mode === 'gxMap') {                      // a tap on the overview: that cell (the cursor and camera go there); off the map: back
      const o = overviewGeom(m), cx = Math.floor((ev.x - o.x) / o.cell), cy = Math.floor((ev.y - o.y) / o.cell);
      const on = cx >= 0 && cy >= 0 && cx < W && cy < api.H;
      if (on) m.cursor = cy * W + cx;
      if (click) closeOnto(m, on ? cy * W + cx : -1, 'gxMap');
      return true;
    }
    if (m.mode === 'gxRewind') {                   // a tap ON the scrubber rewinds; a tap to its left / right steps (a stray tap spends nothing)
      if (!click) return true;
      const R = GX.rewind, on = ev.x >= R.x && ev.x < R.x + R.w && ev.y >= R.y && ev.y < R.y + R.h;
      press(m, on ? 'a' : ev.x < 120 ? 'left' : 'right', fx);
      return true;
    }
    if (m.mode === 'gxConfirm') {
      const Y = GX.confirm, i = ev.x >= Y.x - 6 && ev.x < Y.x + Y.w + 6 && ev.y >= Y.y && ev.y < Y.y + 2 * Y.pitch ? Math.floor((ev.y - Y.y) / Y.pitch) : -1;
      if (i < 0) return true;
      g.confirm.cur = i;
      if (click) press(m, 'a', fx);
      return true;
    }
    return false;
  }

  /* ---- the sim commands: the Turnwheel's stack ---- */
  function beforeCmd(m, cmd) {
    if (VS || !m.sim || m.sim.phase !== ME || m.sim.over) return;
    const g = gx(m);
    if (cmd.t === 'cancel') { g.wheel = TW.pop(g.wheel); return; }
    // one entry per UNIT ACTION (Fire Emblem's Turnwheel): at its first command only (a move, or an act where it stands), so one step back undoes
    // the whole move + act
    const u = m.sim.units.find((x) => x.id === cmd.unit);
    if ((cmd.t === 'move' || cmd.t === 'fight' || cmd.t === 'wait' || cmd.t === 'item' || cmd.t === 'rescue' || cmd.t === 'drop' /* [cx:genre] */) && u && !u.moved && !u.acted) g.wheel = TW.push(g.wheel, m.sim, m.log.length, u.id);
  }
  function afterEvents(m, events) {
    const g = gx(m);
    if (events.some((e) => e.t === 'phase')) { g.wheel = TW.clear(g.wheel); g.log = null; }
  }

  /* ---- the animation steps: SKIP in the enemy phase, the objective banner, TIME UP ---- */
  function anim(m, a) {
    if (a.k === 'gxObjective' || a.k === 'gxTimeUp') {
      a.t++;
      if (a.t >= T(m).banner) { m.cur = null; if (a.k === 'gxTimeUp') gx(m).timeUp = 2; }
      return true;
    }
    if (!skipping(m)) return false;
    const S = m.shown, done = () => { m.cur = null; };
    switch (a.k) {
      case 'walk': { const end = a.path[a.path.length - 1], p = { x: end % W, y: (end / W) | 0 }; Object.assign(S[a.unit], { cell: end, x: p.x * 16, y: p.y * 16, ox: 0, oy: 0, step: 0, walking: false }); done(); return true; }
      case 'msg': { gx(m).log = a.lines.slice(-1); done(); return true; }
      case 'bump': case 'strike': case 'statfx': case 'useItem': done(); return true;
      case 'sendout': for (const id of a.units) if (S[id]) S[id].visible = true; done(); return true;
      case 'drain': S[a.unit].hp = a.to; done(); return true;
      case 'faint': S[a.unit].visible = false; done(); return true;
      case 'hold': done(); return true;
      case 'endDuel': if (m.duel && (a.t | 0) < SKIP_HOLD) { a.t = (a.t | 0) + 1; return true; } m.duel = null; done(); return true;
      default: return false;
    }
  }

  /** Per frame: the held keys (B held in the enemy phase: 4x while it is down; START pressed ON the END TURN prompt and held HOLD_START frames: YES),
   *  the danger cache, TIME UP (a campaign stage past its turn limit ends as a retreat).
   *  held: { b, start } from the input layer's isDown (boot.js), or null. */
  function tick(m, fx, held) {
    const g = gx(m);
    if (m.scene !== 'map' || !m.sim) return;
    const hb = !!(held && held.b), hs = !!(held && held.start) && !(held && held.select);
    if (hb && m.sim.phase !== ME && !VS) g.fastUntil = Math.max(g.fastUntil, m.tick + 2);
    g.hold = hs ? (g.hold | 0) + 1 : 0;
    if (!hs) g.holdOk = false;
    if (g.hold === HOLD_START && g.holdOk && !VS && !api.busy(m) && m.sim.phase === ME && !m.sim.over && m.mode === 'gxConfirm' && g.confirm && g.confirm.what === 'end') {
      g.confirm = null; g.holdOk = false; api.endTurn(m);
    }
    refreshDanger(m);
    if (limit && !g.timeUp && !api.busy(m) && m.sim.phase === ME && !m.sim.over && m.sim.turn > limit && LIMITED.includes(kindOf(m.sim.objective))) {
      g.timeUp = 1; m.mode = 'free'; m.menu = null; m.sel = null; m.target = null; m.peek = null;
      m.queue.push({ k: 'gxTimeUp', t: 0 });
    }
    if (g.timeUp === 2 && !api.busy(m)) { g.timeUp = 3; fx.push({ type: 'retreat', why: 'timeUp' }); }
  }
  /** model.js newGame: the objective banner after the first PLAYER PHASE banner. */
  function onNewGame(m) { fresh(m); if (!VS || (m.sim && m.sim.objective) /* [vsmodes] a VERSUS mode's goal opens the match too */) m.queue.push({ k: 'gxObjective', t: 0 }); }
  /** A save's genre part ({ danger, rewinds }) back on a resumed model. */
  function restore(m, save) {
    const g = gx(m), s = save && save.genre;
    if (!s) return;
    g.danger = !!s.danger;
    if (Number.isInteger(s.rewinds)) g.wheel = TW.fresh(s.rewinds);
    refreshDanger(m);
  }
  const saveOf = (m) => (m && m.gx ? { danger: !!m.gx.danger, rewinds: m.gx.wheel.charges, gr: m.sim && m.sim.plain ? 1 : RULES_VERSION, ft: m.sim && Array.isArray(m.sim.feat) ? m.sim.feat.slice() : [] /* [rules:features] */ } : null);   // gr: the rules it is played under (model.js resume)

  /** The MAP overview: the whole stage at 8 px a cell (4 when it would not fit), centred on the picture. */
  function overviewGeom(m) {
    const H = api.H, cell = W * 8 <= 240 && H * 8 <= 160 ? 8 : 4;
    return { cell, x: Math.floor((240 - W * cell) / 2), y: Math.floor((160 - H * cell) / 2), w: W * cell, h: H * cell };
  }
  /* ---- the view ---- */
  /** The turn count shown: of a survive / defend objective's own turns, else of the stage's limit (none: the plain TURN n). */
  function turnWord(s, t) { const ob = s.objective, k = kindOf(ob); const b = k === 'survive' || k === 'defend' || k === 'timed' /* [vsmodes] */ ? ob.turns | 0 : limit; return b ? word('txTurn', { a: t, b }) : word('turn', { n: t }); }
  function objectiveWords(s) {
    const ob = s.objective, L = objLabel(ob), out = { line: word(L.key, L.vars), boss: null };
    if (kindOf(ob) === 'boss') { const b = s.units.find((u) => u.id === ob.unit); if (b) out.boss = { name: env.bossName || env.foeName, species: b.species, mon: env.speciesName(b.species) }; }
    if (kindOf(ob) === 'captain') { const b = s.units.find((u) => u.id === (ob.units || [])[ME === 0 ? 1 : 0]); if (b) out.boss = { name: env.speciesName(b.species), species: b.species, mon: env.speciesName(b.species) }; }   // [vsmodes] the OTHER side's captain, by its ROM name
    return out;
  }
  // [tracker] begin -- THE QUEST TRACKER: the objective and its live progress on the turn tag (model.js), in every phase of a campaign battle (never
  // VERSUS). -> { goal, turn } (goal: the row over TURN / FOES; turn: the tag's TURN line, TURN a/b of a defend / survive objective's own turns) or null.
  const TRK = Object.freeze({ rout: 'trkRout', boss: 'trkBoss', seize: 'trkSeize', defend: 'trkDefend', survive: 'trkSurvive' });
  const WHY = Object.freeze({ rout: 'whyRout', boss: 'whyBoss', seize: 'whySeize', defend: 'whyDefend', survive: 'whySurvive' });
  const bossMon = (s) => { const ob = s.objective, b = ob && ob.kind === 'boss' ? s.units.find((u) => u.id === ob.unit) : null; return b ? env.speciesName(b.species) : ''; };
  function tracker(m) {
    if (VS || !env.campaign || !m.sim) return null;
    const s = m.sim, k = kindOf(s.objective), timed = k === 'defend' || k === 'survive';
    // the TURN line is the objective banner's (turnWord): TURN a/b of a defend / survive objective's own turns, else of the stage's turn limit (TIME UP)
    return { goal: k === 'boss' ? word(TRK[k]) + ' ' + bossMon(s) : word(TRK[k]), turn: turnWord(s, timed ? Math.min(s.turn, s.objective.turns | 0) : s.turn) };
  }
  /** HOW a won battle was won, in sim.js's order: boss / seize decide before the rout after a command; when a phase passes the rout (every foe down,
   *  none still to come) decides before defend / survive. So any kind can end in a rout: every foe down before its own rule was met. */
  function wonBy(s) {
    const k = kindOf(s.objective);
    if (k === 'boss' || k === 'seize') return objectiveCheck(s, 'cmd') ? k : 'rout';
    if (k === 'defend' || k === 'survive') return s.units.some((u) => u.side === 1 && u.alive) || foesToCome(s) > 0 ? k : 'rout';
    return 'rout';
  }
  /** WHY a campaign battle was won (the VICTORY banner's second line), by how it was really won (wonBy); null in VERSUS / a quick battle. */
  function why(m) {
    if (VS || !env.campaign || !m.sim) return null;
    const s = m.sim, k = wonBy(s);
    return k === 'boss' ? bossMon(s) + ' ' + word(WHY[k]) : word(WHY[k], k === 'defend' || k === 'survive' ? { n: s.objective.turns | 0 } : {});
  }
  // [tracker] end
  function terrainWin(m, v) {
    const s = m.sim, c = m.cursor, u = s.units.find((x) => x.alive && x.cell === c) || null;
    const fx = cellFx(s, c, u, typesOf);
    const sx = (c % W) * 16 - m.cam.x, sy = ((c / W) | 0) * 16 - m.cam.y, G = GX.terrainWin;
    // the unit window (120 wide) and its type badges (34 apart, on its inner side) span x0..x1 (screen.js drawInfo); the turn box sits on the right
    // RING: the ROM window frame (battle_ui.js drawWindow) is painted 6 px OUTSIDE every window's interior, so two windows clash when their RINGS
    // touch, not their interiors (the old test let the terrain window's frame cover the first type badge: "FIRE" read "FI")
    const RING = 6;
    const nb = v.info && v.info.types ? v.info.types.length : 0, fo = v.info && v.info.side === 1;
    const IW = v.info && Number.isFinite(v.info.w) ? v.info.w : 120;   // (the full merge) model.js infoWidth: the 3-digit HP widening
    const x0 = (fo ? 240 - 8 - IW - 8 - nb * 34 + 2 : 8) - RING, x1 = (fo ? 232 : 8 + IW + 8 + nb * 34 - 2) + RING;
    const tagAt = (l, t) => !!v.turnTag && ((v.turnTag.place === 'top') === t) && !!v.turnTag.left === l;     // the turn tag may sit on either side (model.js)
    const clash = (l, t) => { const tx = l ? 8 : 240 - 8 - G.w; return (v.info && ((v.info.place === 'top') === t) && tx - RING < x1 && tx + G.w + RING > x0) || tagAt(l, t); };
    const L = sx >= 120, T0 = sy >= 80;                                  // first choice: the corner away from the cursor
    const at = [[L, T0], [L, !T0], [!L, T0], [!L, !T0]].find(([l, t]) => !clash(l, t) && !(l === !L && t === !T0 && Math.abs(sx + 8 - (l ? 40 : 200)) < 40));
    if (!at) return null;
    return { x: at[0] ? 8 : 240 - 8 - G.w, y: at[1] ? 10 : 160 - 10 - G.h, w: G.w, h: G.h, name: word(fx.key), def: word('txDef', { n: fx.def }), avo: word('txAvo', { n: fx.avo }) };
  }
  function view(m, v) {
    if (m.scene !== 'map' || !m.sim) return;
    const g = gx(m), s = m.sim, out = {}, idle = !api.busy(m) && s.phase === ME && !s.over;
    if (g.danger && g.dc) {
      const skip = new Set();
      if (v.overlay && v.overlay.kind === 'reach') for (const L of v.overlay.layers) if (L.shade === 'reach') for (const c of L.cells) skip.add(c);
      out.danger = { cells: g.dc.filter((c) => !skip.has(c)), edges: edges(g.dc, W, env.stage.h) };
    }
    const ob = s.objective;
    if (ob && (ob.kind === 'seize' || ob.kind === 'defend' || ob.kind === 'hill' /* [vsmodes] */)) out.mark = { cell: ob.cell, on: ((m.tick >> 4) & 1) === 0 };
    if (idle && m.mode === 'free' && !v.status && !s.plain) { const t = terrainWin(m, v); if (t) out.terrain = t; }
    const hid = hiddenIds(s);                                                                  // [mapx:genre] fog: the foes you cannot see are in no list
    if (!VS && s.phase !== ME && !s.over) out.strip = nextActors(s, 1 - ME).filter((id) => !hid.has(id)).map((id) => { const u = s.units.find((x) => x.id === id); return { id, species: u.species, name: env.speciesName(u.species) }; });
    const a = m.cur;
    if (a && (a.k === 'gxObjective' || a.k === 'gxTimeUp')) {
      const o = objectiveWords(s);
      out.banner = a.k === 'gxTimeUp' ? { lines: [word('txTimeUp'), word('txRetreat')], red: true } : { lines: [o.line, turnWord(s, s.turn)], boss: o.boss };
      delete v.turnTag;
    }
    if (skipping(m) && g.log && !v.msg && !v.banner) v.msg = g.log.slice();
    if (m.mode === 'gxConfirm' && g.confirm) {
      out.confirm = { lines: [g.confirm.what === 'end' ? word('txEndReady', { n: g.confirm.n }) : word('txRetreatAsk')], menu: { rows: [{ id: 'yes', label: word('yes') }, { id: 'no', label: word('no') }], cursor: g.confirm.cur, ...GX.confirm } };
      delete v.turnTag; v.cursor = null;
    }
    if (m.mode === 'gxRewind' && g.rw) {
      const t = TW.target(g.wheel, g.rw.k), u = t.unit ? s.units.find((x) => x.id === t.unit) : null;   // the unit whose action this step undoes
      out.rewind = { ...GX.rewind, line: word('txRewindAt', { a: g.rw.k, b: TW.depth(g.wheel) }), name: u ? env.speciesName(u.species) : '', hint: word('txRewindHint'), uses: word('txRewindUses', { n: g.wheel.charges }), species: u ? u.species : null, charges: g.wheel.charges };
      v.cursor = null; delete v.info; delete v.turnTag;
    }
    if (m.mode === 'gxPanel') {
      const o = objectiveWords(s), al = s.units.filter((u) => u.side === ME && u.alive).length, fo = s.units.filter((u) => u.side !== ME && u.alive && !hid.has(u.id)).length;   // [mapx:genre] (hid)
      out.panel = { ...GX.panel, line: o.line, boss: o.boss, turn: turnWord(s, s.turn), ally: word('txAlly', { n: al }), foe: word('txFoe', { n: fo }),
        speed: bySpeed(s).filter((r) => !hid.has(r.id)).map((r) => {   /* [mapx:genre] (hid) */ const u = s.units.find((x) => x.id === r.id); return { species: u.species, name: env.speciesName(u.species), side: r.side === ME ? 0 : 1, spe: r.spe, level: u.level, hp: u.hp, maxHp: u.maxHp }; }), speLabel: env.msg('stat.spe', {}),
        mx: [s.fog ? word('mxFog') : '', nextWave(s) ? word('mxWaveAt', { n: nextWave(s).turn }) : ''].filter(Boolean) /* [mapx:genre] the fog and the next wave */ };
      delete v.turnTag; v.cursor = null; delete v.info;
    }
    if (m.mode === 'gxUnits') {
      const U = GX.units, L = listUnits(m), first = Math.max(0, Math.min(g.list - U.rows + 1, L.length - U.rows));
      out.units = { ...U, head: [word('txUnits'), word('txAlly', { n: L.filter((u) => u.side === ME).length }), word('txFoe', { n: L.filter((u) => u.side !== ME).length })],
        rows: L.slice(first, first + U.rows).map((u) => ({ species: u.species, name: env.speciesName(u.species), level: u.level, hp: u.hp, maxHp: u.maxHp, st: u.st | 0, item: u.item > 0 ? u.item : 0, side: u.side === ME ? 0 : 1, done: u.side === s.phase && !!u.acted })),
        cursor: g.list - first };
      delete v.turnTag; v.cursor = null; delete v.info;
    }
    if (m.mode === 'gxMap') {
      out.overview = { ...overviewGeom(m), w0: W, h0: api.H, cursor: m.cursor, cam: { x: m.cam.x, y: m.cam.y }, units: s.units.filter((u) => u.alive).map((u) => ({ cell: u.cell, species: u.species, side: u.side === ME ? 0 : 1, done: u.side === s.phase && !!u.acted })), on: ((m.tick >> 4) & 1) === 0 };
      delete v.turnTag; v.cursor = null; delete v.info; delete v.overlay;
    }
    // the enemy phase teaches its own shortcut: the turn box says HOLD B: FAST half the time (B held plays it at 4x; tempo.js)
    if (!VS && s.phase !== ME && !s.over && v.turnTag && g.speed !== 'skip' && ((m.tick >> 6) & 1) === 1) v.turnTag.lines = [v.turnTag.lines[0], word('txHoldB')];
    if (v.status && m.status) { const u = s.units.find((x) => x.id === m.status.unit); if (u && u.side !== ME && !VS) out.ai = word({ charge: 'txAiCharge', hold: 'txAiHold', zone: 'txAiZone', guard: 'txAiGuard', boss: 'txAiBoss' }[tagOf(u, env.aiTags)]); }
    // a 7-row map menu (the campaign's) on the right runs into the turn box below it: the box steps aside (STATUS shows the turn)
    if (!VS && m.mode === 'mapmenu' && v.menu && v.menu.rows.length > 6 && v.menu.x >= 120 && v.turnTag) delete v.turnTag;
    v.gx = out;
    if (v.mode === 'busy' || !m.mode.startsWith('gx')) return;
    v.mode = m.mode;
  }

  return { fresh, T, mapRows, mapPick, pressEarly, press, pointer, beforeCmd, afterEvents, anim, tick, onNewGame, restore, saveOf, view, refreshDanger, limit, rewindWhy, tracker /* [tracker] */, why /* [tracker] */, turnWord /* [vsmodes] */ };
}
