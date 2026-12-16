// pokemonTactics/js/model.js -- THE GAME'S STATE MACHINE AROUND THE STAGE: title -> map -> result, the cursor, the menus, the forecast and the
// animations that show what sim.js decided (plan.md §2 "Screens"; CONTRACT.md §10).
//
//   const t = createTactics(env);                  // env: see below (built by boot.js, or by a test, from the ROM)
//   let m = t.init(seed);                          // a plain JSON object: the whole game
//   ({ model: m, effects } = t.press(m, 'a'));     // the twelve actions of input.js (up down left right a b start select ...)
//   ({ model: m, effects } = t.pointer(m, { kind: 'move' | 'click', x, y }));      // logical 240x160 picture coordinates
//   ({ model: m, effects } = t.tick(m));           // one 59.7275 Hz frame
//   const view = t.view(m);                        // what screen.js draws (JSON)
//
// PURE: no DOM, no clock, no storage, no randomness of its own. Every call takes a model and returns a NEW one (the input is never changed). The game's
// rules are sim.js's: every decision becomes a sim command (`log` keeps them, so sim.replay of { seed, raw, anchors, units, commands } rebuilds the state
// exactly); the enemy phase is foe_ai.js's commands. What this file adds is only how a decision is asked for and how its events are SHOWN: the walk
// along the path with the ROM's walk frames, the bump and the ROM "!" emote, the ROM battle messages, the HP bar drained by the ROM's own bar rule
// (battle_ui.js hpBarStep), the faint, the phase banner, the result.
//
// env = {
//   stage: { w, h, raw, anchors },     // field.js loadStage
//   units: Unit[],                     // units.js squadUnits + foeUnits (P0.. then F0..)
//   combat,                            // combat.js createCombat(pack)
//   speciesName(id), moveName(id),     // ROM names (pack)
//   moveType(id) -> typeId,  speciesTypes(id) -> typeId[],  eff(moveId, unit) -> UQ4.12 multiplier (0x1000 = 1x)
//   msg(key, roles) -> string          // pokemonarena/js/battle_text.js compose: the ROM's battle messages
//   foeName                            // "<class> <name>" of the stage's trainer, from the ROM
//   itemName(id)                       // ROM item names (a berry's lines)
//   measure(font, s) -> px             // ROM font widths (message wrapping)
// }

import { reach, pathTo, shapeCells, targetsOf, strikes, unitById, unitAt, movOf } from './reach.js';
import { createState, step as simStep, hash as simHash, featOn } from './sim.js';   // [rules:break] (featOn)
import { createFoeAi } from './foe_ai.js';
import { turnOrder } from './turn.js';
import { follow, centre, glide, CELL, VIEW_W, VIEW_H } from './camera.js';
import { word } from './words.js';
import { hpBarInit, hpBarStep } from '../../pokemonarena/js/battle_ui.js';
// [genre:core] begin
import { createGenre } from './genre.js';
import { RULES_VERSION, GENRE_RULES, RULE_FEATURES } from './sim.js';   // [rules:features] (GENRE_RULES, RULE_FEATURES)
import { supportOf } from './support.js';   // [track-b:support]
// [genre:core] end
import { createMapx } from './mapx_view.js';   // [mapx:model] fog of war, reinforcements (Track C)
// [catch] begin
import { forecast as catchForecast, inThrowRange, isWild } from './catch.js';
// [catch] end
import { itemTargets, gridEffect } from './item_use.js';          // [items3] the ITEM action under the rule feature 'items3'

export const MODEL_VERSION = 1;

/** Where the windows go (logical pixels: a window's INTERIOR; the ROM ring is drawn 6 px around it). Shared with screen.js and the tests. */
export const GEOM = Object.freeze({
  title: Object.freeze({ x: 40, y: 14, w: 160, h: 16 }),
  titleMenu: Object.freeze({ x: 84, y: 76, w: 72, pitch: 16 }),
  actionL: Object.freeze({ x: 10, y: 10, w: 64, pitch: 16 }),
  actionR: Object.freeze({ x: 166, y: 10, w: 64, pitch: 16 }),
  moves: Object.freeze({ x: 8, y: 108, w: 128, h: 46, pitch: 11 }),
  movesTop: Object.freeze({ x: 8, y: 8, w: 128, h: 46, pitch: 11 }),
  moveInfo: Object.freeze({ dx: 142, w: 90 }),
  info: Object.freeze({ w: 100, h: 26 }),
  forecastTop: Object.freeze({ x: 8, y: 8, w: 224, h: 62 }),
  forecastBottom: Object.freeze({ x: 8, y: 90, w: 224, h: 62 }),
  chipW: 64, chipH: 16,
  banner: Object.freeze({ x: 60, y: 52, w: 120, h: 34 }),
  duel: Object.freeze({ y: 6, w: 108, h: 26 }),
  resultMenu: Object.freeze({ x: 160, y: 66, w: 64, pitch: 16 }),
});
export const TIMING = Object.freeze({ walkPerCell: 8, bump: 12, emote: 18, msgHold: 80, hold: 48, faint: 30, banner: 72, blink: 16, idle: 16 });
/** [catch] the throw's frames: the flight, the drop into place, each wobble, the hold after the last one; a wild Pokemon's flight off the map. */
export const CATCH_T = Object.freeze({ fly: 20, drop: 8, wobble: 24, settle: 20, flee: 30 });
const EMOTE_EXCLAIM = 0;          // world_rom.js emotes[0] is the ROM's "!" icon

const clone = (v) => JSON.parse(JSON.stringify(v));
const DIR_OF = (dx, dy) => (dx > 0 ? 'right' : dx < 0 ? 'left' : dy < 0 ? 'up' : 'down');

// status.js events -> the ROM's battle_text.js keys (engine ST codes: 1 sleep, 2 poison, 3 burn, 4 freeze, 5 paralysis, 6 toxic, 7 frostbite)
const ST_KEY = Object.freeze({ 1: 'slp', 2: 'psn', 3: 'brn', 4: 'frz', 5: 'par', 6: 'tox', 7: 'frb' });
const HURT_KEY = Object.freeze({ 2: 'psn', 3: 'brn', 6: 'psn', 7: 'frb' });
const CURE_KEY = Object.freeze({ 1: 'slp', 2: 'psn', 3: 'brn', 4: 'frz', 5: 'par', 6: 'psn', 7: 'frb' });
const ALREADY_KEY = Object.freeze({ 1: 'slp', 2: 'psn', 3: 'brn', 5: 'par', 6: 'psn', [-1]: 'conf' });
const FNT = 8;                                    // (not an engine status: the ROM icon strip's FNT row, shown for a fainted unit)
const STATUS_EVENTS = new Set(['status', 'confuse', 'fail', 'miss', 'heal', 'recoil', 'cure', 'hurt', 'cant', 'wake', 'thaw', 'confend', 'confhit']);
const UPKEEP_EVENTS = new Set(['hurt', 'cant', 'wake', 'thaw', 'confend', 'confhit']);

export function nextSeed(seed) { return (Math.imul(seed >>> 0, 0x41C64E6D) + 0x6073) >>> 0; }

export function createTactics(env) {
  const W = env.stage.w;
  // VH: the rows the camera and the cursor may show. Rows below the last row holding an open (collision 0) cell are the map's own border (on the
  // Violet Gym, row 20 is black wall under the door): no unit can ever be there, so the camera stops above them (site choice; the sim keeps every row).
  const VH = (() => { const r = env.stage.raw; let last = -1; for (let i = 0; i < r.c.length; i++) if (r.c[i] === 0) last = Math.max(last, (i / W) | 0); return Math.min(env.stage.h, last + 1); })();
  const H = VH;
  const combat = env.combat;
  const xy = (c) => ({ x: c % W, y: (c / W) | 0 });
  const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const lowerFirst = (t) => (t ? t[0].toLowerCase() + t.slice(1) : t);
  const order = turnOrder('fe');
  // VERSUS (versus.js): env.me = the side THIS machine plays (default 0: the single-player games); env.versus = true: no AI, the other side's commands
  // come in through remote(). Every 'your side' test below reads ME; a single-player game is exactly as before (ME = 0).
  const ME = env.me === 1 ? 1 : 0, VS = !!env.versus;
  const FOE_NO = 2 - ME;                                  // VERSUS: the other player's number (PLAYER 1 = the host = side 0)
  const rel = (side) => (side === ME ? 0 : 1);          // the side as the screen draws it: 0 = this player's, 1 = the other's
  // [genre:core] begin -- the tactics-genre layer (genre.js): danger zone, speed, Turnwheel, RETREAT / TIME UP, objective, prompts, panels
  const G = createGenre(env, { ME, VS, TIMING, busy: (m) => busy(m), syncShown: (m) => syncShown(m), readyUnits: (m) => readyUnits(m), endTurn: (m) => endTurn(m), mapRows: (m) => mapMenuRows(m) });
  const T = (m) => G.T(m);                                  // [genre:tempo] the accessor: TIMING scaled by the battle speed (tempo.js)
  // [genre:core] end
  const X = createMapx(env, { ME, VS, xy, CELL });          // [mapx:model]

  /* ------------------------------------------------------------------------------------------------ helpers over a sim state */
  const nameOf = (u) => env.speciesName(u.species);
  const subjOf = (u) => (u.side !== ME ? env.msg('pfx.foe.cap', {}) + nameOf(u) : nameOf(u));
  const otherOf = (u) => (u.side !== ME ? lowerFirst(env.msg('pfx.foe.cap', {})) + nameOf(u) : nameOf(u));      // (scene.js monName(side, false))
  function hasTargets(s, u, k, from) {
    const m = u.moves[k];
    if (!m || m.kind === 'off' || !(m.pp > 0)) return false;
    return shapeCells(s, u.id, k, from).some((tc) => targetsOf(s, u.id, k, from, tc).length > 0);
  }
  const canFight = (s, u) => u.moves.some((_, k) => hasTargets(s, u, k, u.cell));
  function targetCells(s, u, k) { return shapeCells(s, u.id, k, u.cell).filter((tc) => targetsOf(s, u.id, k, u.cell, tc).length > 0); }
  /** Every cell (a unit could stand on) that one of u's usable damaging moves can strike from one of `stops`, the stops themselves left out:
   *  the attack ring drawn around a reach (Fire Emblem's), for your units and for a foe's peek. Code 11 strikes the four cells around the stop. */
  function strikeArea(s, u, stops) {
    const inStops = new Set(stops), seen = new Set();
    for (const stop of stops) {
      u.moves.forEach((mv, k) => {
        if ((mv.kind !== 'damage' && mv.kind !== 'status') || !(mv.pp > 0)) return;
        const p = xy(stop);
        const cells = mv.target === 11 ? [[0, 1], [0, -1], [-1, 0], [1, 0]].filter(([dx, dy]) => inside(p.x + dx, p.y + dy)).map(([dx, dy]) => (p.y + dy) * W + p.x + dx) : shapeCells(s, u.id, k, stop);
        for (const c of cells) if (!inStops.has(c) && env.stage.raw.c[c] === 0) seen.add(c);
      });
    }
    return [...seen].sort((a, b) => a - b);
  }
  /** The FE counter the defender would answer with, as sim.js decides it (CONTRACT.md §8), or null. */
  function counterOf(s, att, def) {
    if (!def || !def.alive || def.side === att.side) return null;
    const ids = [];
    def.moves.forEach((pm, j) => { if (pm.kind === 'damage' && pm.pp > 0 && strikes(s, def.id, j, def.cell, att.cell)) ids.push(pm.id); });
    if (!ids.length) return null;
    const pick = combat.pickCounter(def, att, ids);
    return pick === null || pick === undefined ? null : pick;
  }

  /* ------------------------------------------------------------------------------------------------ the shown units */
  function syncShown(m) {
    const shown = {};
    for (const u of m.sim.units) {
      const old = m.shown && m.shown[u.id];
      const c = u.alive ? u.cell : (old ? old.cell : -1);
      const p = c >= 0 ? xy(c) : { x: 0, y: 0 };
      shown[u.id] = { cell: c, x: p.x * CELL, y: p.y * CELL, ox: 0, oy: 0, dir: 'down', step: 0, hp: u.hp, visible: u.alive, emote: null, walking: false, st: u.st | 0 };
    }
    m.shown = shown;
  }

  /* ------------------------------------------------------------------------------------------------ init */
  // [rules:features] begin -- the rules features a battle is played under: VERSUS always this build's (the hello refuses other builds); a campaign
  // stage the ones its stage game was built for (env.feat); a resumed save its own (genre.ft; none = a save from before the features); else this build's
  function featFor(save) {
    if (VS) return RULE_FEATURES.slice();
    if (Array.isArray(env.feat)) return env.feat.slice();
    if (save) return (save.genre && Array.isArray(save.genre.ft)) ? save.genre.ft.slice() : [];
    return RULE_FEATURES.slice();
  }
  // [rules:features] end
  function newGame(m, seed, plain = false, feat = featFor(null)) {   // [rules:features] (feat)
    m.scene = 'map';
    m.seed = seed >>> 0;
    m.sim = createState({ seed: m.seed, raw: env.stage.raw, anchors: env.stage.anchors, units: env.units, bag: env.bag || null, objective: env.objective || null, plain: !!(env.plain || plain), feat, fog: env.fog || null, waves: env.waves || null /* [mapx:model] */,
      dex: env.dex || null, barred: env.barred || null, dark: !!env.dark /* [catch] read only under the feature 'catch' */ });   // [rules:features] (feat)   // [genre:objective] (objective, plain: a pre-version-2 save)
    m.log = [];
    m.shown = null; syncShown(m);
    m.queue = []; m.cur = null; m.aiPending = [];
    m.mode = 'free'; m.sel = null; m.menu = null; m.target = null; m.peek = null; m.duel = null; m.solo = null; m.result = null; m.look = null;
    m.ball = null;                                                    // [catch] the ball in flight (view.ball)
    const first = m.sim.units.find((u) => u.side === ME && u.alive);
    const foes = m.sim.units.filter((u) => u.side !== ME && u.alive), lastT = Math.max(0, ...foes.map((u) => u.trainer | 0));
    const leader = env.campaign ? foes.find((u) => (u.trainer | 0) === lastT) : foes[0];
    m.cursor = first ? first.cell : 0;
    const c = xy(m.cursor);
    m.cam = centre(c.x, c.y, W, H); m.camGoal = m.cam;
    // a campaign stage first reads each trainer's own ROM intro line, the camera on that trainer (env.intro: [{ cell: its anchor, text }])
    for (const it of env.intro || []) {
      const at = m.sim.units.find((u) => u.side === 1 && u.anchor === it.cell);
      m.queue.push({ k: 'look', cell: at ? at.cell : it.cell });
      m.queue.push(...msgSteps(it.text));
    }
    if (leader) m.queue.push({ k: 'look', cell: leader.cell });           // the camera pans to the foe while the challenge is read, back at the banner
    if (!env.noChallenge) m.queue.push(...msgSteps(env.msg('foe.challenge', { foeName: env.foeName })));     // (a wild battle has no trainer to challenge)
    m.queue.push({ k: 'banner', side: 0, turn: 1, t: 0 });
    G.onNewGame(m);                                                    // [genre:core] the objective banner, m.gx
    X.onNewGame(m);                                                    // [mapx:model] FOG OF WAR / REINFORCEMENTS TURN n
    return m;
  }
  /** Resume a suspended game: the same seed and the same sim commands, replayed (sim.js is deterministic), shown from the current phase's banner. */
  function resume(m, save) {
    newGame(m, save.seed, !VS && !(save.genre && save.genre.gr >= GENRE_RULES), featFor(save));   // [rules:features] (GENRE_RULES: 2 and up play the genre rules; featFor)   // [genre:core] a save from before the genre rules replays under its own (sim.js plain)
    for (const cmd of save.commands) { m.sim = simStep(m.sim, cmd, combat).state; m.log.push(cmd); }
    G.restore(m, save);                                               // [genre:core] the danger toggle and the Turnwheel charges the save kept
    m.shown = null; syncShown(m);
    m.queue = []; m.cur = null; m.aiPending = []; m.solo = null;
    if (!m.sim.over) {
      const r = m.sim.units.find((u) => u.side === ME && order.canAct(m.sim, u.id)) || m.sim.units.find((u) => u.side === ME && u.alive);
      if (r) { m.cursor = r.cell; const c = xy(r.cell); m.cam = centre(c.x, c.y, W, H); m.camGoal = m.cam; }
      m.queue.push({ k: 'banner', side: m.sim.phase, turn: m.sim.turn, t: 0 });
    }
    return m;
  }
  function init(seed = 1, save = null) {
    return { save: save && Number.isInteger(save.seed) && Array.isArray(save.commands) ? { seed: save.seed >>> 0, commands: save.commands, genre: save.genre || null /* [genre:core] */ } : null, v: MODEL_VERSION, scene: 'title', tick: 0, seed: seed >>> 0, titleCursor: 0, sim: null, log: [], shown: null, queue: [], cur: null, aiPending: [], mode: 'free', cursor: 0, cam: { x: 0, y: 0 }, camGoal: { x: 0, y: 0 }, sel: null, menu: null, target: null, peek: null, duel: null, result: null, look: null, games: 0 };
  }

  /* ------------------------------------------------------------------------------------------------ messages */
  // a ROM message (battle_text.js compose: '\n' = new line, '\\p' = new page) -> message steps of at most two lines, each line wrapped to the box
  function wrapLine(s) {
    const max = env.msgPx || 216, out = [];
    let line = '';
    for (const wd of s.split(' ')) {
      const t = line ? line + ' ' + wd : wd;
      if (!line || env.measure('normal', t) <= max) line = t; else { out.push(line); line = wd; }
    }
    if (line) out.push(line);
    return out;
  }
  function msgSteps(text) {
    const steps = [];
    for (const page of String(text).split('\\p')) {
      const lines = [];
      for (const ln of page.split('\n')) if (ln.trim()) lines.push(...wrapLine(ln.trim()));
      for (let i = 0; i < lines.length; i += 2) steps.push({ k: 'msg', lines: lines.slice(i, i + 2), t: 0 });
    }
    return steps;
  }

  /* ------------------------------------------------------------------------------------------------ events -> animation steps */
  function enqueueEvents(m, before, events) {
    const units = {};
    for (const u of before.units) units[u.id] = u;
    let inDuel = false, pair = '', solo = false;
    for (const e of events) {
      if (X.events(m, e)) continue;                                            // [mapx:model] an arrival, an ambushed walk
      if (e.t === 'move') m.queue.push({ k: 'walk', unit: e.unit, path: e.path, t: 0 });
      else if (e.t === 'cancel') m.queue.push({ k: 'snap', unit: e.unit, to: e.to });
      else if (e.t === 'hit' || e.t === 'smove') {
        const a = m.sim.units.find((u) => u.id === e.unit), d = m.sim.units.find((u) => u.id === e.target);
        if (solo) { m.queue.push({ k: 'solo', unit: null }, { k: 'look', cell: -1 }); solo = false; }
        // the two windows stay open from an attack into its counter (the same two units); a different pair closes and reopens them
        const key = [e.unit, e.target].sort().join('|');
        const keep = inDuel && key === pair;
        if (inDuel && !keep) m.queue.push({ k: 'endDuel' });
        m.queue.push({ k: 'bump', unit: e.unit, target: e.target, t: 0 });          // (new windows come after the bump, so the ROM '!' over the attacker is not under them)
        if (!keep) m.queue.push({ k: 'duel', a: e.unit, d: e.target });
        inDuel = true; pair = key;
        m.queue.push(...msgSteps(env.msg('used', { subj: subjOf(a), b3: env.moveName(e.move) })));
        if (e.t === 'smove') continue;
        if (!e.hit) { m.queue.push(...msgSteps(env.msg('miss', { subj: subjOf(a) }))); continue; }
        if (e.status) continue;                                                 // a stat move: its 'stat' events say what happened
        const ef = env.eff(e.move, d);
        m.queue.push({ k: 'drain', unit: e.target, from: units[e.target].hp, to: e.hp, t: 0, eff: ef });     // (sound) eff: the hit sound at the drain's start (audio.js)
        units[e.target] = { ...units[e.target], hp: e.hp };
        const after = [];
        if (e.crit) after.push(...msgSteps(env.msg('crit', {})));
        if (ef > 0x1000) after.push(...msgSteps(env.msg('super', {})));
        else if (ef > 0 && ef < 0x1000) after.push(...msgSteps(env.msg('resist', {})));
        else if (ef === 0) after.push(...msgSteps(env.msg('immune', { other: otherOf(d) })));
        // with no line after it, the bar's final value is held on screen (skippable with A) before the windows move on
        m.queue.push(...(after.length ? after : [{ k: 'hold', t: 0 }]));
      } else if (e.t === 'faint') {
        const u = m.sim.units.find((x) => x.id === e.unit);
        m.queue.push({ k: 'faint', unit: e.unit, t: 0 });
        m.queue.push(...msgSteps(env.msg('fainted', { subj: subjOf(u) })));
      } else if (e.t === 'stat') {
        const u = m.sim.units.find((x) => x.id === e.unit);
        // the ROM's own lines and words (battle_text.js), chosen as scene.js does: rose / fell with the ROM adverb for 2 and 3+ stages, and when the
        // stage did not move, "won't go any higher / lower" by the sign of the move's own stage change
        const st = env.msg('stat.' + e.stat, {}), n = Math.abs(e.delta);
        const src = e.by ? m.sim.units.find((x) => x.id === e.by) : u;
        const mv = src && src.moves.find((x) => x.id === e.move), ch = mv && (e.by ? mv.foe : mv.self), want = Number.isInteger(e.want) ? e.want : ch && Number.isInteger(ch[e.stat]) ? ch[e.stat] : 0;
        let line;
        if (e.delta > 0) line = env.msg('stat.up', { subj: subjOf(u), b1: st, b2: n >= 3 ? env.msg('adv.drastically', {}) : n === 2 ? env.msg('adv.sharply', {}) : '' });
        else if (e.delta < 0) line = env.msg('stat.down', { subj: subjOf(u), b1: st, b2: n >= 3 ? env.msg('adv.severely', {}) : n === 2 ? env.msg('adv.harshly', {}) : '' });
        else line = env.msg(want < 0 ? 'stat.min' : 'stat.max', { subj: subjOf(u), b1: st });
        m.queue.push(...msgSteps(line));
      } else if (e.t === 'item' || e.t === 'use' || e.t === 'drop' || e.t === 'focus' || e.t === 'pp' || e.t === 'revive' || e.t === 'escape') {   // [items3] (focus, pp, revive, escape)
        enqueueItem(m, e, units);                                               // (items track)
      } else if (e.t === 'throw' || e.t === 'flee') {                           // [catch]
        if (solo) { m.queue.push({ k: 'solo', unit: null }, { k: 'look', cell: -1 }); solo = false; }
        if (inDuel) { m.queue.push({ k: 'endDuel' }); inDuel = false; }
        enqueueCatch(m, e, units);
      } else if (STATUS_EVENTS.has(e.t)) {
        const u = m.sim.units.find((x) => x.id === e.unit);
        // the start of a phase (upkeep): no exchange is open, so the camera goes to the unit and its own window opens while its lines are read
        if (UPKEEP_EVENTS.has(e.t) && !inDuel && solo !== e.unit) { m.queue.push({ k: 'look', cell: u.cell >= 0 ? u.cell : (m.shown[u.id] ? m.shown[u.id].cell : -1) }, { k: 'solo', unit: e.unit }); solo = e.unit; }
        statusSteps(m, e, u, units);
      } else if (e.t === 'phase') {
        if (solo) { m.queue.push({ k: 'solo', unit: null }, { k: 'look', cell: -1 }); solo = false; }
        m.queue.push({ k: 'endDuel' });
        inDuel = false;
        m.queue.push({ k: 'banner', side: e.side, turn: e.turn, t: 0 });
        X.phase(m, e);                                                          // [mapx:model] the warning the turn a wave comes
      } else if (e.t === 'over') {
        m.queue.push({ k: 'endDuel' });
        inDuel = false;
        m.queue.push({ k: 'over', winner: e.winner });
      } else if (e.t === 'wait') m.queue.push({ k: 'endDuel' });
      else if (e.t === 'break') m.queue.push(...msgSteps(word('txBreakCue')));   // [rules:break] the cue: the primary target cannot counter
    }
    if (solo) m.queue.push({ k: 'solo', unit: null }, { k: 'look', cell: -1 });
    if (inDuel) m.queue.push({ k: 'endDuel' });
  }

  // [catch] begin -- what a THROW and a wild Pokemon's flight SHOW: the ball (the ROM's ball sprite, catch_art.js) flying from the thrower in an arc
  // and wobbling once per shake (Emerald shows at most 3), the ROM's lines by the shake count, and a caught Pokemon leaving the board
  const CATCH_SAY = ['broke', 'appeared', 'almost', 'close'];
  const catchLine = (k, mon) => (env.catchText && env.catchText[k] ? env.catchText[k].replace(/\{(39|0)\}/g, mon) : '');
  function enqueueCatch(m, e, units) {
    const u = m.sim.units.find((x) => x.id === e.unit);
    if (e.t === 'flee') {
      m.queue.push({ k: 'look', cell: e.cell }, { k: 'flee', unit: e.unit, t: 0 });
      m.queue.push(...msgSteps(catchLine('fled', nameOf(u))), { k: 'look', cell: -1 });
      return;
    }
    const t = m.sim.units.find((x) => x.id === e.target);
    m.queue.push(...msgSteps(env.msg('used', { subj: subjOf(u), b3: env.itemName(e.item) })));
    m.queue.push({ k: 'ball', unit: e.unit, target: e.target, ball: e.ball, shakes: e.shakes, caught: !!e.caught, t: 0 });
    m.queue.push(...msgSteps(e.caught ? catchLine('gotcha', nameOf(t)) : catchLine(CATCH_SAY[Math.min(3, e.shakes)], nameOf(t))));
  }
  // [catch] end
  /** (items track) what a held item, a bag medicine or a drop SHOWS: the ROM's own battle lines (battle_text.js), and the HP bar moving. */
  function enqueueItem(m, e, units) {
    const u = m.sim.units.find((x) => x.id === e.unit);
    const itemName = env.itemName ? env.itemName(e.item) : '';
    if (e.t === 'drop') {
      const by = e.by ? m.sim.units.find((x) => x.id === e.by) : null;
      const taker = by && by.side === 0 ? by : m.sim.units.find((x) => x.side === 0 && x.alive) || m.sim.units.find((x) => x.side === 0);
      m.queue.push(...msgSteps(env.msg('trick.one1', { subj: nameOf(taker), b1: itemName })));
      return;
    }
    if (e.t === 'use') {
      m.queue.push(...msgSteps(env.msg('used', { subj: subjOf(u), b3: itemName })));
      // [items3] begin -- rule feature 'items3': the item may go to an ally next to the user (e.target) and may heal nothing (a cure, an X item: their own events follow)
      const tid = e.target || e.unit, t = m.sim.units.find((x) => x.id === tid) || u;
      if (!(e.hp > e.from)) return;
      m.queue.push({ k: 'drain', unit: tid, from: e.from, to: e.hp, t: 0 });
      units[tid] = { ...units[tid], hp: e.hp };
      m.queue.push(...msgSteps(env.msg('heal.move', { subj: subjOf(t) })));
      // [items3] end
      return;
    }
    // [items3] begin -- the rules-3 item events: Dire Hit (Focus Energy's ROM line), a PP item (the ROM's Leppa line), a revive, an escape item
    if (e.t === 'focus') { m.queue.push(...msgSteps(env.msg('vol.focus', { subj: subjOf(u) }))); return; }
    if (e.t === 'pp') { const t = m.sim.units.find((x) => x.id === e.unit); m.queue.push(...msgSteps(env.msg('item.leppa', { subj: subjOf(t), b1: env.moveName(t.moves[e.move].id), item: itemName }))); return; }
    if (e.t === 'revive') { const by = m.sim.units.find((x) => x.id === e.by); m.queue.push(...msgSteps(env.msg('used', { subj: subjOf(by), b3: itemName })), ...msgSteps(env.msg('revive', { b1: nameOf(u) }))); m.queue.push({ k: 'look', cell: e.cell }, { k: 'appear', unit: e.unit, cell: e.cell, hp: e.hp }); units[e.unit] = { ...units[e.unit], hp: e.hp }; return; }
    if (e.t === 'escape') { m.queue.push(...msgSteps(env.msg('used', { subj: subjOf(u), b3: itemName }))); return; }
    // [items3] end
    if (e.hp !== e.from) { m.queue.push({ k: 'drain', unit: e.unit, from: e.from, to: e.hp, t: 0 }); units[e.unit] = { ...units[e.unit], hp: e.hp }; }
    let line;
    if (e.kind === 'sash') line = env.msg('sash', { subj: subjOf(u), item: itemName });
    else if (e.hp < e.from) line = env.msg('hurt.barb', { subj: subjOf(u), item: itemName });
    else if (e.hp > e.from) line = env.msg(e.consumed ? 'heal.berry' : 'heal.leftovers', { subj: subjOf(u), item: itemName });
    if (line) m.queue.push(...msgSteps(line));
  }
  /** The ROM lines (battle_text.js) and the HP bar for one status.js event. `units` holds the HP each unit is shown at so far. */
  function statusSteps(m, e, u, units) {
    const bar = (to) => { m.queue.push({ k: 'drain', unit: e.unit, from: units[e.unit].hp, to, t: 0 }); units[e.unit] = { ...units[e.unit], hp: to }; };
    const say = (key, roles) => m.queue.push(...msgSteps(env.msg(key, roles)));
    const subj = subjOf(u);
    switch (e.t) {
      case 'status': m.queue.push({ k: 'st', unit: e.unit, st: e.st }); say('st.' + ST_KEY[e.st], { subj }); break;
      case 'confuse': say('conf.start', { subj }); break;
      case 'fail':
        if (e.why === 'immune') say('immune', { other: otherOf(u) });
        else if (ALREADY_KEY[e.st]) say('already.' + ALREADY_KEY[e.st], { subj });
        else say('failed', {});
        break;
      case 'miss': { const a = m.sim.units.find((x) => x.id === e.unit); say('miss', { subj: subjOf(a) }); break; }
      case 'heal':
        bar(e.hp);
        if (e.why === 'berry') say('heal.berry', { subj, item: env.itemName(e.item) });
        else { const from = m.sim.units.find((x) => x.id === e.from); say('drained', { subj: from ? subjOf(from) : subj }); }
        break;
      case 'recoil': bar(e.hp); say('recoil', { subj }); break;
      case 'cure':
        m.queue.push({ k: 'st', unit: e.unit, st: e.st >= 0 ? 0 : -1 });
        say(e.st < 0 ? 'cure.conf' : 'cure.' + CURE_KEY[e.st], { subj, item: env.itemName(e.item) });
        break;
      case 'hurt': bar(e.hp); say('hurt.' + HURT_KEY[e.st], { subj }); break;
      case 'cant': say('cant.' + e.why, { subj }); break;
      case 'wake': m.queue.push({ k: 'st', unit: e.unit, st: 0 }); say('clr.wake', { subj }); break;
      case 'thaw': m.queue.push({ k: 'st', unit: e.unit, st: 0 }); say('clr.thaw', { subj }); break;
      case 'confend': say('conf.end', { subj }); break;
      case 'confhit': say('confhit', {}); bar(e.hp); break;
      default: break;
    }
  }

  /** Step one command through sim.js and queue what it shows. -> the events. */
  function apply(m, cmd) {
    const before = m.sim;
    const r = simStep(m.sim, cmd, combat);
    G.beforeCmd(m, cmd);                                              // [genre:turnwheel] the state before your command (only once it was legal)
    m.sim = r.state;
    m.log.push(cmd);
    enqueueEvents(m, before, r.events);
    G.afterEvents(m, r.events);                                       // [genre:turnwheel] a new phase empties the stack
    return r.events;
  }

  /* ------------------------------------------------------------------------------------------------ one animation step per tick */
  const busy = (m) => !!(m.cur || m.queue.length);
  function runAnim(m) {
    if (!m.cur && m.queue.length) m.cur = m.queue.shift();
    const a = m.cur;
    if (!a) return;
    const S = m.shown;
    const done = () => { m.cur = null; };
    if (G.anim(m, a)) { if (!busy(m)) syncShown(m); return; }        // [genre:tempo] SKIP in the enemy phase; the objective / TIME UP banners
    const TIMING = T(m);                                              // [genre:tempo] every TIMING read below is the scaled one
    if (X.anim(m, a, TIMING)) { if (!busy(m)) syncShown(m); return; }  // [mapx:model]
    switch (a.k) {
      case 'walk': {
        const sh = S[a.unit], seg = Math.floor(a.t / TIMING.walkPerCell), path = a.path;
        if (path.length < 2 || seg >= path.length - 1) {
          const end = xy(path[path.length - 1]);
          Object.assign(sh, { cell: path[path.length - 1], x: end.x * CELL, y: end.y * CELL, ox: 0, oy: 0, step: 0, walking: false });
          done(); break;
        }
        const p0 = xy(path[seg]), p1 = xy(path[seg + 1]), f = (a.t % TIMING.walkPerCell) + 1;
        const span = Math.abs(p1.x - p0.x) + Math.abs(p1.y - p0.y);          // 2 across a ledge: the unit jumps it
        sh.dir = DIR_OF(p1.x - p0.x, p1.y - p0.y);
        sh.x = p0.x * CELL + Math.round(((p1.x - p0.x) * CELL * f) / TIMING.walkPerCell);
        sh.y = p0.y * CELL + Math.round(((p1.y - p0.y) * CELL * f) / TIMING.walkPerCell);
        sh.oy = span > 1 ? -[0, 3, 5, 6, 6, 5, 3, 0][f - 1] : 0;
        sh.step = f <= TIMING.walkPerCell / 2 ? 1 : 0;
        sh.walking = true;
        if (!X.hidden(m).has(a.unit)) m.focus = { x: sh.x, y: sh.y };     // [mapx:model] (the camera does not follow a foe you cannot see)
        a.t++;
        break;
      }
      case 'snap': {
        const p = xy(a.to);
        Object.assign(S[a.unit], { cell: a.to, x: p.x * CELL, y: p.y * CELL, ox: 0, oy: 0, step: 0 });
        S[a.unit].dir = 'down';
        done(); break;
      }
      case 'duel': m.duel = { a: a.a, d: a.d }; done(); break;
      case 'solo': m.solo = a.unit; done(); break;
      case 'st': if (a.st >= 0) S[a.unit].st = a.st; done(); break;
      case 'endDuel': m.duel = null; done(); break;
      case 'bump': {
        const sa = S[a.unit], sd = S[a.target];
        const dx = Math.sign(sd.x - sa.x), dy = Math.sign(sd.y - sa.y);
        if (a.t === 0) { sa.dir = Math.abs(sd.x - sa.x) >= Math.abs(sd.y - sa.y) ? DIR_OF(dx, 0) : DIR_OF(0, dy); }
        const off = [0, 1, 2, 3, 4, 4, 4, 3, 2, 1, 0, 0][Math.min(11, a.t)];
        const horiz = sa.dir === 'left' || sa.dir === 'right';
        sa.ox = horiz ? dx * off : 0; sa.oy = horiz ? 0 : dy * off;
        sa.emote = a.t < TIMING.emote ? { e: EMOTE_EXCLAIM, f: (a.t >> 3) & 1 } : null;
        m.focus = { x: sa.x, y: sa.y };
        a.t++;
        if (a.t >= TIMING.emote) { sa.ox = 0; sa.oy = 0; sa.emote = null; done(); }
        break;
      }
      case 'msg': {
        a.t++;
        if (a.t >= TIMING.msgHold) done();
        break;
      }
      case 'hold': {
        a.t++;
        if (a.t >= TIMING.hold) done();
        break;
      }
      case 'look': m.look = a.cell; done(); break;
      case 'appear': { const p = xy(a.cell); S[a.unit] = { ...S[a.unit], cell: a.cell, x: p.x * CELL, y: p.y * CELL, ox: 0, oy: 0, hp: a.hp, visible: true, st: 0 }; done(); break; }   // [items3] a revived unit stands up next to its reviver
      case 'drain': {
        const sh = S[a.unit];
        if (!a.st) a.st = hpBarInit(m.sim.units.find((u) => u.id === a.unit).maxHp, a.from, a.to);
        const v = hpBarStep(a.st);
        if (v === -1 || a.from === a.to) { sh.hp = a.to; done(); } else sh.hp = v;
        break;
      }
      case 'faint': {
        const sh = S[a.unit];
        if (a.t === 0) sh.st = FNT;                 // the ROM's FNT icon in the window (screen.js), as the ROM's party menu marks a fainted Pokemon
        a.t++;
        sh.visible = a.t < TIMING.faint ? ((a.t >> 2) & 1) === 0 : false;
        if (a.t >= TIMING.faint) { sh.visible = false; done(); }
        break;
      }
      case 'banner': {
        if (a.t === 0) m.look = null;
        if (a.t === 0 && a.side === ME) {
          const first = m.sim.units.find((u) => u.side === ME && u.alive);
          if (first) m.cursor = first.cell;
        }
        a.t++;
        if (a.t >= TIMING.banner) done();
        break;
      }
      // [catch] begin -- the ball: BALL_FLY ticks of flight (an arc from the thrower to the target), then per shake a wobble, then the result:
      // caught = the ball stays shut and the Pokemon is gone; else the ball opens (its half-open ROM frame) and the Pokemon is back
      case 'ball': {
        const sa = S[a.unit], sd = S[a.target], C = CATCH_T, wob = Math.min(3, a.shakes);
        const fly = C.fly, end = fly + C.drop + wob * C.wobble + C.settle;
        if (a.t === 0) sa.dir = Math.abs(sd.x - sa.x) >= Math.abs(sd.y - sa.y) ? DIR_OF(Math.sign(sd.x - sa.x), 0) : DIR_OF(0, Math.sign(sd.y - sa.y));
        const t = a.t;
        if (t < fly) {
          const f = (t + 1) / fly;
          m.ball = { ball: a.ball, frame: 0, x: Math.round(sa.x + (sd.x - sa.x) * f), y: Math.round(sa.y + (sd.y - sa.y) * f - 24 * 4 * f * (1 - f)) - 6 };
          if (t === 0) m.ball.sfx = 'se_ball_throw';
        } else {
          if (t === fly) sd.visible = false;                                    // the Pokemon is drawn into the ball
          const k = t - fly - C.drop, w = k >= 0 && k < wob * C.wobble ? (k / C.wobble) | 0 : -1, in1 = k >= 0 ? k % C.wobble : 0;
          const dx = w >= 0 && in1 < C.wobble / 2 ? [0, -1, -2, -1, 0, 1, 2, 1][(in1 >> 1) & 7] : 0;
          const settled = t >= fly + C.drop + wob * C.wobble;
          const open = settled && !a.caught;
          m.ball = { ball: a.ball, frame: open ? 1 : 0, x: sd.x + dx, y: sd.y - (t < fly + C.drop ? Math.max(0, 6 - (t - fly)) : 0) };
          if (t === fly + C.drop - 1) m.ball.sfx = 'se_ball_bounce';
          if (w >= 0 && in1 === 0) m.ball.sfx = 'se_ball_wobble';               // [catch-fix] the ROM's SE_BALL (audio.js plays it by its song-table index)
          if (open) { sd.visible = true; if (t === fly + C.drop + wob * C.wobble) m.ball.sfx = 'se_ball_open'; }
          else if (settled && a.caught && t === fly + C.drop + wob * C.wobble) m.ball.sfx = 'se_ball_click';   // [catch-fix] caught: SE_RG_BALL_CLICK, then the caught fanfare
        }
        m.focus = { x: sd.x, y: sd.y, centre: true };
        a.t++;
        if (a.t >= end) { m.ball = null; if (a.caught) sd.visible = false; else sd.visible = true; done(); }
        break;
      }
      case 'flee': {
        const sh = S[a.unit];
        if (a.t === 0) { sh.dir = 'up'; }
        a.t++;
        sh.oy = -Math.min(16, a.t);
        sh.visible = ((a.t >> 2) & 1) === 0 && a.t < CATCH_T.flee;
        if (a.t >= CATCH_T.flee) { sh.visible = false; sh.oy = 0; done(); }
        break;
      }
      // [catch] end
      case 'over': {
        m.result = { winner: a.winner, cursor: 0 };
        m.scene = 'result';
        done(); break;
      }
      default: done();
    }
    if (!busy(m)) syncShown(m);
  }

  /* ------------------------------------------------------------------------------------------------ the enemy phase */
  function enemyStep(m) {
    if (VS || !m.sim || m.sim.over || m.sim.phase !== 1 || busy(m)) return;
    if (!m.aiPending.length) m.aiPending = createFoeAi({ seed: m.seed, tags: env.aiTags || null /* [genre:ai] */ }).nextCommands(m.sim, combat);
    const cmd = m.aiPending.shift();
    if (!cmd) return;
    const u = cmd.unit ? unitById(m.sim, cmd.unit) : null;
    if (u && u.cell >= 0) { m.cursor = u.cell; }
    apply(m, cmd);
  }

  /* ------------------------------------------------------------------------------------------------ menus */
  function actionRows(m) {
    const u = unitById(m.sim, m.sel.unit);
    const rows = [{ id: 'fight', label: word('fight'), disabled: !canFight(m.sim, u) }, { id: 'status', label: word('status'), disabled: false }, { id: 'wait', label: word('wait'), disabled: false }];
    if (m.sim.bag) rows.splice(2, 0, { id: 'item', label: word('item'), disabled: !itemRows(m).some((r) => !r.disabled) });   // (items track) ITEM: a bag medicine
    // [catch] THROW (the rule feature 'catch', a stage with a bag): greyed with no ball in the bag or no wild Pokemon 1..2 cells away
    if (m.sim.bag && featOn(m.sim, 'catch')) rows.splice(rows.findIndex((r) => r.id === 'item') + 1, 0, { id: 'throw', label: word('cThrow'), disabled: !ballRows(m).length || !throwCells(m, u).some((c) => isWild(unitAt(m.sim, c))) });
    return rows;
  }
  // [catch] begin -- the bag's Poke Balls (combat.ball: the ROM ball id), and the foes a throw can reach (wild or not: a trainer's blocks the ball)
  function ballRows(m) {
    const bag = m.sim.bag || {};
    return Object.keys(bag).map(Number).filter((id) => (bag[id] | 0) > 0 && combat.ball && combat.ball(id) >= 0).sort((a, b) => a - b)
      .map((id) => ({ id, label: env.itemName(id), count: bag[id] | 0, disabled: false }));
  }
  function throwCells(m, u) { const hid = X.hidden(m); return m.sim.units.filter((x) => x.alive && x.side !== u.side && x.cell >= 0 && !hid.has(x.id) /* [mapx:model] a foe you cannot see */ && inThrowRange(u.cell, x.cell, W)).map((x) => x.cell).sort((a, b) => a - b); }
  function chooseBall(m, r) {
    if (!r) return;
    const u = unitById(m.sim, m.sel.unit), cells = throwCells(m, u);
    if (!cells.length) return;
    const first = Math.max(0, cells.findIndex((c) => isWild(unitAt(m.sim, c))));
    m.target = { ball: r.id, cells, i: first, back: m.menu ? m.menu.cursor : 0 };
    m.cursor = cells[first]; m.mode = 'throwTarget'; m.menu = null;
  }
  /** A at the aimed foe: a wild one is thrown at (the sim's THROW); a trainer's blocks the ball (the ROM's lines; nothing is spent: a site choice,
   *  canon Gen III spends it); a barred one (a starter family) cannot be thrown at. */
  function throwAt(m) {
    const u = unitById(m.sim, m.sel.unit), t = unitAt(m.sim, m.target.cells[m.target.i]);
    if (!t) return;
    if (!isWild(t)) { m.queue.push(...msgSteps(catchLine('blocked', '')), ...msgSteps(catchLine('thief', ''))); return; }
    const f = catchForecast(m.sim, u, t, m.target.ball, combat);
    if (!f.ok) return;
    apply(m, { t: 'throw', unit: u.id, item: m.target.ball, target: t.id });
    afterAct(m);
  }
  /** The catch forecast (Fire Emblem's combat forecast, for a ball): the exact chance and its parts. */
  function catchCast(m) {
    const s = m.sim, u = unitById(s, m.sel.unit), t = unitAt(s, m.target.cells[m.target.i]);
    if (!t) return null;
    const g = forecastGeom(m), ballName = env.itemName(m.target.ball);
    const base = { ...g, ball: m.target.ball, ballName, target: unitInfo(m, t, t.hp), thrower: unitInfo(m, u, u.hp) };
    if (!isWild(t)) return { ...base, grey: word('cTrainerMon'), rows: [] };
    const f = catchForecast(s, u, t, m.target.ball, combat);
    if (!f.ok) return { ...base, grey: word(f.why === 'barred' ? 'cBarred' : 'cNoCatch'), rows: [] };
    const tenth = (x) => ({ a: (x / 10) | 0, b: x % 10 });
    const stM = (t.st | 0) === 1 || (t.st | 0) === 4 ? 20 : (t.st | 0) > 0 ? 15 : 10;
    const rows = [
      { label: word('hp'), value: t.hp + '/' + t.maxHp },
      { label: word('cBall'), value: f.mul === 'master' ? word('cSure') : word('cTimes', tenth(f.mul)) },
      { label: word('cStatus'), value: word('cTimes', tenth(stM)), st: t.st | 0 },
      { label: word('cPin'), value: word('cPlus', { n: 20 * Math.min(4, f.pins) }) },
    ];
    const ch = f.chance;
    const pct = ch.certain ? word('cPct', { n: 100 }) : ch.under1 ? word('cUnder1') : word('cPct', { n: Math.min(99, ch.pct) });
    return { ...base, rows, chance: pct, chanceLabel: word('cCatch') };
  }
  // [catch] end
  /** (items track) The bag's in-battle medicines (an HP medicine the ROM gives an HP amount), each greyed while the unit's HP is full. */
  function itemRows(m) {
    if (featOn(m.sim, 'items3')) return itemRows3(m);                                   // [items3]
    const u = unitById(m.sim, m.sel.unit), bag = m.sim.bag || {};
    return Object.keys(bag).map(Number).filter((id) => (bag[id] | 0) > 0 && combat.medicine && combat.medicine(id) > 0).sort((a, b) => a - b)
      .map((id) => ({ id, label: env.itemName(id), count: bag[id] | 0, disabled: u.hp >= u.maxHp }));
  }
  // [items3] begin -- rule feature 'items3': every bag item with an effect on the grid (item_use.js), greyed when no one in reach can use it; then WHO (the user, an
  // ally next to it, a fainted ally for a revive) and, for an Ether, WHICH MOVE
  function itemRows3(m) {
    const u = unitById(m.sim, m.sel.unit), bag = m.sim.bag || {};
    return Object.keys(bag).map(Number).filter((id) => (bag[id] | 0) > 0 && gridEffect(combat, id)).sort((a, b) => a - b)
      .map((id) => ({ id, label: env.itemName(id), count: bag[id] | 0, disabled: !itemTargets(m.sim, u, id, combat).length }));
  }
  function itemTargetRows(m) {
    return m.itemSel.targets.map((id) => { const t = unitById(m.sim, id); return { id, label: nameOf(t), count: 0, countText: word('hpOf', { a: t.alive ? t.hp : 0, b: t.maxHp }), disabled: false }; });
  }
  function itemMoveRows(m) {
    const t = unitById(m.sim, m.itemSel.target);
    return t.moves.map((mv, k) => ({ id: k, label: env.moveName(mv.id), count: 0, countText: word('count', { a: mv.pp, b: mv.maxPp }), disabled: !(mv.pp < mv.maxPp) }));
  }
  function pickItem3(m, r) {
    const u = unitById(m.sim, m.sel.unit), targets = itemTargets(m.sim, u, r.id, combat), e = gridEffect(combat, r.id);
    if (!targets.length) return;
    m.itemSel = { item: r.id, targets, target: null, ppOne: !!(e && e.pp && e.ppOne) };
    if (targets.length === 1 && targets[0] === u.id && !m.itemSel.ppOne) { useItem3m(m, u.id, undefined); return; }
    if (targets.length === 1 && m.itemSel.ppOne) { m.itemSel.target = targets[0]; m.mode = 'itemMove'; m.menu = { cursor: Math.max(0, itemMoveRows(m).findIndex((x) => !x.disabled)) }; return; }
    m.mode = 'itemTarget'; m.menu = { cursor: 0 };
  }
  function pickItemTarget(m, r) {
    if (!r || r.disabled) return;
    if (m.itemSel.ppOne) { m.itemSel.target = r.id; m.mode = 'itemMove'; m.menu = { cursor: Math.max(0, itemMoveRows(m).findIndex((x) => !x.disabled)) }; return; }
    useItem3m(m, r.id, undefined);
  }
  function useItem3m(m, target, move) {
    const it = m.itemSel.item; m.itemSel = null;
    const cmd = { t: 'item', unit: m.sel.unit, item: it };
    if (target !== m.sel.unit) cmd.target = target;
    if (Number.isInteger(move)) cmd.move = move;
    apply(m, cmd); afterAct(m);
  }
  // [items3] end
  // VERSUS adds FORFEIT (versus.js asks to confirm it: the row only raises a { type: 'forfeit' } effect)
  const mapMenuRows = (m) => G.mapRows(m, [{ id: 'end', label: word('endTurn'), disabled: false }, ...(VS ? [{ id: 'forfeit', label: word('vsForfeit'), disabled: false }] : []), { id: 'back', label: word('back'), disabled: false }]);   // [genre:menu] (G.mapRows)
  function mapMenuPick(m, id, fx) { if (G.mapPick(m, id, fx)) return; /* [genre:menu] */ if (id === 'end') endTurn(m); else if (id === 'forfeit') { back(m); fx.push({ type: 'forfeit' }); } else back(m); }
  const titleRows = (m) => [...(m && m.save ? [{ id: 'continue', label: word('continue'), disabled: false }] : []), { id: 'start', label: word('start'), disabled: false }, { id: 'controls', label: word('controls'), disabled: false }];
  const resultRows = () => [{ id: 'retry', label: word('retry'), disabled: false }, { id: 'title', label: word('toTitle'), disabled: false }];
  function moveRows(m) {
    const u = unitById(m.sim, m.sel.unit);
    return u.moves.map((mv, k) => ({ id: k, label: env.moveName(mv.id), disabled: !hasTargets(m.sim, u, k, u.cell), pp: mv.pp, maxPp: mv.maxPp, kind: mv.kind }));
  }
  /** Which side of the picture a unit stands on (the action menu goes on the other). */
  const screenOf = (m, cell) => { const p = xy(cell); return { x: p.x * CELL - m.cam.x, y: p.y * CELL - m.cam.y }; };
  function actionGeom(m) { const s = screenOf(m, unitById(m.sim, m.sel.unit).cell); return s.x >= VIEW_W / 2 ? GEOM.actionL : GEOM.actionR; }
  function mapMenuGeom(m) { const s = screenOf(m, m.cursor); return s.x >= VIEW_W / 2 ? GEOM.actionL : GEOM.actionR; }
  function movesGeom(m) { const s = screenOf(m, unitById(m.sim, m.sel.unit).cell); return s.y >= VIEW_H / 2 ? GEOM.movesTop : GEOM.moves; }
  function forecastGeom(m) { const s = screenOf(m, unitById(m.sim, m.sel.unit).cell); return s.y >= 72 ? GEOM.forecastTop : GEOM.forecastBottom; }
  // FIGHT / BACK sit at the picture's far edge on the forecast's own side (bottom edge under a top forecast, top edge over a bottom one): the
  // forecast is placed away from the attacker, so the chips are too, and they never sit on the two units between them
  function forecastChips(g) {
    const y = g === GEOM.forecastTop ? VIEW_H - 4 - GEOM.chipH : 4;
    return [{ id: 'fight', x: 120 - 8 - GEOM.chipW, y, w: GEOM.chipW, h: GEOM.chipH }, { id: 'back', x: 120 + 8, y, w: GEOM.chipW, h: GEOM.chipH }];
  }
  function rowAt(g, n, x, y) {
    const p = g.pitch || 16;
    if (x < g.x - 6 || x >= g.x + g.w + 6 || y < g.y || y >= g.y + n * p) return -1;
    return Math.floor((y - g.y) / p);
  }

  /* ------------------------------------------------------------------------------------------------ the map's own controls */
  function moveCursor(m, dx, dy) {
    const p = xy(m.cursor), nx = p.x + dx, ny = p.y + dy;
    if (!inside(nx, ny)) return false;
    m.cursor = ny * W + nx;
    return true;
  }
  function selectAt(m, cell) {
    const u0 = unitAt(m.sim, cell), u = u0 && X.hidden(m).has(u0.id) ? null : u0;   // [mapx:model] a foe you cannot see is not there for you
    if (u && u.side === ME && order.canAct(m.sim, u.id) && m.sim.phase === ME) {
      if (u.moved) { m.sel = { unit: u.id, stops: [u.cell], strike: strikeArea(m.sim, u, [u.cell]), moved: true }; m.mode = 'action'; m.menu = { cursor: 0 }; return 'select'; }
      const stops = reach(m.sim, u.id).stops;
      m.sel = { unit: u.id, stops, strike: strikeArea(m.sim, u, stops), moved: false };
      m.mode = 'select';
      return 'select';
    }
    if (u) { const stops = reach(m.sim, u.id).stops; m.peek = { unit: u.id, stops, strike: strikeArea(m.sim, u, stops) }; m.mode = 'peek'; return 'peek'; }
    m.mode = 'mapmenu'; m.menu = { cursor: mapMenuRows(m).findIndex((r) => r.id === 'back') }; /* opens on BACK (versus: END TURN / FORFEIT / BACK), so MENU, A never ends or forfeits */
    return 'menu';
  }
  function confirmStop(m, cell) {
    if (m.sel.stops.indexOf(cell) < 0) return false;
    const u = unitById(m.sim, m.sel.unit);
    if (cell !== u.cell) { apply(m, { t: 'move', unit: u.id, to: cell }); m.sel.moved = true; }
    m.mode = 'action'; m.menu = { cursor: canFight(m.sim, unitById(m.sim, u.id)) ? 0 : actionRows(m).findIndex((r) => r.id === 'wait') };   // FIGHT, else WAIT
    return true;
  }
  /** FE direct attack: a foe tapped (or A on it) while a unit is selected and not yet moved -> the cheapest stop that reaches it (the unit's own cell
   *  first, then path cost, then the lower cell), the move there, and the forecast of the first damaging (else status) move, in moves-menu order,
   *  that hits that foe from it. B steps back through target, moves, action and the move itself, as the menu path does. false: nothing reaches it. */
  function directAttack(m, cell) {
    const foe = unitAt(m.sim, cell);
    if (!foe || foe.side === ME || !m.sel || m.sel.moved) return false;
    const u = unitById(m.sim, m.sel.unit), r = reach(m.sim, u.id);
    const stops = m.sel.stops.slice().sort((a, b) => (a === u.cell ? -1 : b === u.cell ? 1 : r.cost[a] - r.cost[b] || a - b));
    // passes: a damaging move aimed AT the foe, a damaging move whose spread catches it, then the same two for status moves
    for (const [kind, direct] of [['damage', true], ['damage', false], ['status', true], ['status', false]]) for (const stop of stops) for (let k = 0; k < u.moves.length; k++) {
      const mv = u.moves[k];
      if (!mv || mv.kind !== kind || !(mv.pp > 0)) continue;
      const hits = shapeCells(m.sim, u.id, k, stop).filter((c) => targetsOf(m.sim, u.id, k, stop, c).indexOf(foe.id) >= 0);
      const tc = hits.indexOf(foe.cell) >= 0 ? foe.cell : direct ? undefined : hits[0];
      if (tc === undefined) continue;
      confirmStop(m, stop);
      if (!chooseMove(m, k)) return true;
      m.target.i = Math.max(0, m.target.cells.indexOf(tc));
      confirmTarget(m, m.target.cells[m.target.i]);
      return true;
    }
    return false;
  }
  /** The unit STATUS screen (Fire Emblem / Final Fantasy Tactics): full stats, stages, MOV and moves of any unit; A or B (or a tap) returns. */
  function openStatus(m, id) { m.status = { unit: id, back: m.mode, menu: m.menu }; m.mode = 'status'; }
  function closeStatus(m) { const st = m.status; m.status = null; m.mode = st ? st.back : 'free'; m.menu = st ? st.menu : null; }
  function chooseAction(m, id) {
    const u = unitById(m.sim, m.sel.unit);
    if (id === 'wait') { apply(m, { t: 'wait', unit: u.id }); afterAct(m); return; }
    if (id === 'status') { openStatus(m, u.id); return; }
    if (id === 'item') { const rows = itemRows(m); if (!rows.some((r) => !r.disabled)) return; m.mode = 'items'; m.menu = { cursor: Math.max(0, rows.findIndex((r) => !r.disabled)) }; return; }
    if (id === 'throw') { if (!ballRows(m).length) return; m.mode = 'balls'; m.menu = { cursor: 0 }; return; }   // [catch]
    if (id === 'fight') {
      if (!canFight(m.sim, u)) return;
      const first = u.moves.findIndex((_, k) => hasTargets(m.sim, u, k, u.cell));
      m.mode = 'moves'; m.menu = { cursor: Math.max(0, first) };
    }
  }
  function chooseMove(m, k) {
    const u = unitById(m.sim, m.sel.unit);
    if (!hasTargets(m.sim, u, k, u.cell)) return false;
    const cells = targetCells(m.sim, u, k);
    if (u.moves[k].kind === 'selfStat') { apply(m, { t: 'fight', unit: u.id, move: k, target: u.cell }); afterAct(m); return true; }
    m.target = { move: k, cells, i: 0 };
    m.cursor = cells[0];
    m.mode = 'target';
    return true;
  }
  function confirmTarget(m, cell) {
    if (m.target.cells.indexOf(cell) < 0) return false;
    m.target.i = m.target.cells.indexOf(cell);
    m.cursor = cell;
    if (unitById(m.sim, m.sel.unit).moves[m.target.move].kind === 'foeStat') { fight(m); return true; }   // nothing to forecast: no damage, no counter
    m.mode = 'forecast';
    m.menu = { cursor: 0 };
    return true;
  }
  function fight(m) {
    const u = unitById(m.sim, m.sel.unit);
    apply(m, { t: 'fight', unit: u.id, move: m.target.move, target: m.target.cells[m.target.i] });
    afterAct(m);
  }
  function useRow(m, r) { if (!r || r.disabled) return; if (featOn(m.sim, 'items3')) { pickItem3(m, r); return; } /* [items3] */ apply(m, { t: 'item', unit: m.sel.unit, item: r.id }); afterAct(m); }
  function afterAct(m) {
    const id = m.sel && m.sel.unit;
    m.mode = 'free'; m.menu = null; m.target = null;
    const u = id ? unitById(m.sim, id) : null;
    if (u && u.alive) m.cursor = u.cell;
    m.sel = null;
    if (m.sim && !m.sim.over && m.sim.phase === ME) { const nx = nextReady(m, id, 1); if (nx) m.cursor = nx.cell; }
  }
  /** Your units that can still act this phase, in unit order. */
  function readyUnits(m) { return m.sim ? m.sim.units.filter((u) => u.side === ME && order.canAct(m.sim, u.id)) : []; }
  /** The ready unit after (dir 1) or before (dir -1) unit id `from` (or the one under the cursor), wrapping; null when none can act. */
  function nextReady(m, from, dir) {
    const r = readyUnits(m);
    if (!r.length) return null;
    const all = m.sim.units.filter((u) => u.side === ME);
    let at = all.findIndex((u) => u.id === from);
    if (at < 0) { const c = unitAt(m.sim, m.cursor); at = c ? all.findIndex((u) => u.id === c.id) : -1; }
    for (let k = 1; k <= all.length; k++) {
      const u = all[((at + dir * k) % all.length + all.length) % all.length];
      if (r.indexOf(u) >= 0 && (u.id !== from || r.length === 1)) return u;
    }
    return r[0];
  }
  function back(m) {
    switch (m.mode) {
      case 'select': { const u = unitById(m.sim, m.sel.unit); m.cursor = u.cell; m.sel = null; m.mode = 'free'; return true; }
      case 'peek': m.peek = null; m.mode = 'free'; return true;
      case 'mapmenu': m.menu = null; m.mode = 'free'; return true;
      case 'action': {
        const u = unitById(m.sim, m.sel.unit);
        if (u.moved && u.amb) return true;                                   // [mapx:model] an ambushed unit stays where the foe stopped it
        if (u.moved) apply(m, { t: 'cancel', unit: u.id });
        const u2 = unitById(m.sim, m.sel.unit);
        const stops = reach(m.sim, u2.id).stops;
        m.sel = { unit: u2.id, stops, strike: strikeArea(m.sim, u2, stops), moved: false };
        m.cursor = u2.cell; m.menu = null; m.mode = 'select';
        return true;
      }
      case 'moves': m.mode = 'action'; m.menu = { cursor: 0 }; return true;
      case 'items': m.mode = 'action'; m.menu = { cursor: actionRows(m).findIndex((r) => r.id === 'item') }; return true;
      case 'balls': m.mode = 'action'; m.menu = { cursor: actionRows(m).findIndex((r) => r.id === 'throw') }; return true;   // [catch]
      case 'throwTarget': { const u = unitById(m.sim, m.sel.unit); m.cursor = u.cell; m.mode = 'balls'; m.menu = { cursor: m.target.back | 0 }; m.target = null; return true; }   // [catch]
      case 'itemTarget': { const it = m.itemSel ? m.itemSel.item : 0; m.itemSel = null; m.mode = 'items'; m.menu = { cursor: Math.max(0, itemRows(m).findIndex((r) => r.id === it)) }; return true; }   // [items3]
      case 'itemMove': { if (m.itemSel.targets.length > 1) { m.mode = 'itemTarget'; m.menu = { cursor: Math.max(0, m.itemSel.targets.indexOf(m.itemSel.target)) }; m.itemSel.target = null; } else { const it = m.itemSel.item; m.itemSel = null; m.mode = 'items'; m.menu = { cursor: Math.max(0, itemRows(m).findIndex((r) => r.id === it)) }; } return true; }   // [items3]
      case 'target': { const u = unitById(m.sim, m.sel.unit); m.cursor = u.cell; m.mode = 'moves'; m.menu = { cursor: m.target.move }; m.target = null; return true; }
      case 'forecast': m.mode = 'target'; m.cursor = m.target.cells[m.target.i]; m.menu = null; return true;
      default: return false;
    }
  }
  function endTurn(m) { m.menu = null; m.mode = 'free'; apply(m, { t: 'end' }); }

  /* ------------------------------------------------------------------------------------------------ input */
  function skipAnim(m) {
    const a = m.cur || m.queue[0];
    if (!a) return false;
    if (a.k === 'msg') { if (!m.cur) m.cur = m.queue.shift(); m.cur.t = T(m).msgHold; return true; }
    if (a.k === 'banner' || a.k === 'gxObjective') { if (!m.cur) m.cur = m.queue.shift(); m.cur.t = T(m).banner; return true; }   // [genre:core] (gxObjective)
    if (a.k === 'hold') { if (!m.cur) m.cur = m.queue.shift(); m.cur.t = T(m).hold; return true; }
    return false;
  }
  function press(m0, action) {
    const m = clone(m0), fx = [];
    const out = () => ({ model: m, effects: fx });
    if (m.scene === 'title') {
      const rows = titleRows(m);
      if (action === 'up' || action === 'down') { m.titleCursor = (m.titleCursor + rows.length + (action === 'up' ? -1 : 1)) % rows.length; return out(); }
      if (action === 'a' || action === 'start') {
        if (rows[m.titleCursor].id === 'controls') { fx.push({ type: 'controls' }); return out(); }
        if (rows[m.titleCursor].id === 'continue') {
          try { resume(m, m.save); } catch (_e) { m.save = null; fx.push({ type: 'badSave' }); m.scene = 'title'; m.sim = null; m.shown = null; m.titleCursor = 0; return out(); }
          m.save = null; m.games++; fx.push({ type: 'continue', seed: m.seed }); return out();
        }
        m.save = null;
        newGame(m, m.games ? nextSeed(m.seed) : m.seed); m.games++; fx.push({ type: 'start', seed: m.seed }); return out();
      }
      return out();
    }
    if (m.scene === 'result') {
      const rows = resultRows();
      if (action === 'up' || action === 'down') { m.result.cursor = (m.result.cursor + 1) % rows.length; return out(); }
      if (action === 'a') {
        if (rows[m.result.cursor].id === 'retry') { newGame(m, nextSeed(m.seed)); m.games++; fx.push({ type: 'start', seed: m.seed }); }
        else { m.scene = 'title'; m.titleCursor = 0; m.sim = null; m.shown = null; m.result = null; fx.push({ type: 'title' }); }
      }
      return out();
    }
    // the map
    G.pressEarly(m, action);                                          // [genre:tempo] B held in the enemy phase: 4x; START held: end the turn
    if (busy(m)) { if (action === 'a' || action === 'b') skipAnim(m); return out(); }
    if (m.sim.over || m.sim.phase !== ME) return out();
    if (G.press(m, action, fx)) return out();                         // [genre:core] the danger toggle, SPEED, REWIND, the prompts, the STATUS panel
    if (m.mode === 'status') { if (action === 'a' || action === 'b' || action === 'x' || action === 'select') closeStatus(m); return out(); }
    const dirs = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    switch (m.mode) {
      case 'free': case 'select': case 'peek':
        if (dirs[action]) { moveCursor(m, ...dirs[action]); return out(); }
        if (action === 'a') {
          if (m.mode === 'free') selectAt(m, m.cursor);
          else if (m.mode === 'select') { if (!confirmStop(m, m.cursor)) directAttack(m, m.cursor); }
          else { const pu = m.peek && unitById(m.sim, m.peek.unit); if (pu && pu.cell === m.cursor) openStatus(m, pu.id); else { m.peek = null; m.mode = 'free'; } }
          return out();
        }
        if (action === 'b') { back(m); return out(); }
        if (action === 'x' || action === 'select') { const cu = unitAt(m.sim, m.cursor); if (cu) openStatus(m, cu.id); return out(); }
        if (action === 'l' || action === 'r') {
          if (m.mode === 'select') back(m); else if (m.mode === 'peek') { m.peek = null; m.mode = 'free'; }
          const c = unitAt(m.sim, m.cursor);
          const nx = nextReady(m, c && c.side === ME ? c.id : null, action === 'l' ? -1 : 1);
          if (nx) m.cursor = nx.cell;
          return out();
        }
        if (action === 'start' && m.mode === 'free') { m.mode = 'mapmenu'; m.menu = { cursor: mapMenuRows(m).findIndex((r) => r.id === 'back') }; /* opens on BACK (versus: END TURN / FORFEIT / BACK), so MENU, A never ends or forfeits */ return out(); }
        return out();
      case 'action': case 'mapmenu': {
        const rows = m.mode === 'action' ? actionRows(m) : mapMenuRows(m);
        if (action === 'up' || action === 'down') { m.menu.cursor = (m.menu.cursor + rows.length + (action === 'up' ? -1 : 1)) % rows.length; return out(); }
        if (action === 'a') {
          const r = rows[m.menu.cursor];
          if (r.disabled) return out();
          if (m.mode === 'action') chooseAction(m, r.id); else mapMenuPick(m, r.id, fx);
          return out();
        }
        if (action === 'b') back(m);
        return out();
      }
      case 'moves': {
        const rows = moveRows(m);
        if (action === 'up' || action === 'down') { m.menu.cursor = (m.menu.cursor + rows.length + (action === 'up' ? -1 : 1)) % rows.length; return out(); }
        if (action === 'a') { chooseMove(m, m.menu.cursor); return out(); }
        if (action === 'b') back(m);
        return out();
      }
      case 'items': {                                                           // (items track) the bag's medicines
        const rows = itemRows(m);
        if (action === 'up' || action === 'down') { m.menu.cursor = (m.menu.cursor + rows.length + (action === 'up' ? -1 : 1)) % rows.length; return out(); }
        if (action === 'a') { useRow(m, rows[m.menu.cursor]); return out(); }
        if (action === 'b') back(m);
        return out();
      }
      // [catch] begin
      case 'balls': {
        const rows = ballRows(m);
        if (!rows.length) { back(m); return out(); }
        if (action === 'up' || action === 'down') { m.menu.cursor = (m.menu.cursor + rows.length + (action === 'up' ? -1 : 1)) % rows.length; return out(); }
        if (action === 'a') { chooseBall(m, rows[m.menu.cursor]); return out(); }
        if (action === 'b') back(m);
        return out();
      }
      case 'throwTarget': {
        const n = m.target.cells.length;
        if (action === 'right' || action === 'down') { m.target.i = (m.target.i + 1) % n; m.cursor = m.target.cells[m.target.i]; return out(); }
        if (action === 'left' || action === 'up') { m.target.i = (m.target.i + n - 1) % n; m.cursor = m.target.cells[m.target.i]; return out(); }
        if (action === 'a') { throwAt(m); return out(); }
        if (action === 'b') back(m);
        return out();
      }
      // [catch] end
      case 'itemTarget': case 'itemMove': {                                     // [items3] who gets it; which move an Ether restores
        const rows = m.mode === 'itemTarget' ? itemTargetRows(m) : itemMoveRows(m);
        if (action === 'up' || action === 'down') { m.menu.cursor = (m.menu.cursor + rows.length + (action === 'up' ? -1 : 1)) % rows.length; return out(); }
        if (action === 'a') { const r = rows[m.menu.cursor]; if (m.mode === 'itemTarget') pickItemTarget(m, r); else if (r && !r.disabled) useItem3m(m, m.itemSel.target, r.id); return out(); }
        if (action === 'b') back(m);
        return out();
      }
      case 'target': {
        const n = m.target.cells.length;
        if (action === 'right' || action === 'down') { m.target.i = (m.target.i + 1) % n; m.cursor = m.target.cells[m.target.i]; return out(); }
        if (action === 'left' || action === 'up') { m.target.i = (m.target.i + n - 1) % n; m.cursor = m.target.cells[m.target.i]; return out(); }
        if (action === 'a') { confirmTarget(m, m.target.cells[m.target.i]); return out(); }
        if (action === 'b') back(m);
        return out();
      }
      case 'forecast':
        if (action === 'left' || action === 'right') { m.menu.cursor = m.menu.cursor ? 0 : 1; return out(); }
        if (action === 'a') { if (m.menu.cursor === 0) fight(m); else back(m); return out(); }
        if (action === 'b') back(m);
        return out();
      default: return out();
    }
  }

  /** A logical point on the picture -> the map cell under it (or -1). */
  function cellAt(m, x, y) {
    const mx = Math.floor((x + m.cam.x) / CELL), my = Math.floor((y + m.cam.y) / CELL);
    return inside(mx, my) ? my * W + mx : -1;
  }
  function pointer(m0, ev) {
    const m = clone(m0), fx = [];
    const out = () => ({ model: m, effects: fx });
    if (!ev || !Number.isFinite(ev.x) || !Number.isFinite(ev.y)) return out();
    const click = ev.kind === 'click';
    const menuPick = (g, rows, set, choose) => {
      const i = rowAt(g, rows.length, ev.x, ev.y);
      if (i < 0) return false;
      set(i);
      if (click && !rows[i].disabled) choose(rows[i], i);
      return true;
    };
    if (m.scene === 'title') {
      menuPick(GEOM.titleMenu, titleRows(m), (i) => { m.titleCursor = i; }, () => { const r = press(m, 'a'); Object.assign(m, r.model); fx.push(...r.effects); });
      return out();
    }
    if (m.scene === 'result') {
      menuPick(GEOM.resultMenu, resultRows(), (i) => { m.result.cursor = i; }, () => { const r = press(m, 'a'); Object.assign(m, r.model); fx.push(...r.effects); });
      return out();
    }
    if (busy(m)) { if (click) skipAnim(m); return out(); }
    if (m.sim.over || m.sim.phase !== ME) return out();
    if (G.pointer(m, ev, fx)) return out();                           // [genre:core]
    if (m.mode === 'status') { if (click) closeStatus(m); return out(); }
    switch (m.mode) {
      case 'free': case 'select': case 'peek': case 'target': {
        const c = cellAt(m, ev.x, ev.y);
        if (c < 0) return out();
        if (m.mode === 'target') {
          if (m.target.cells.indexOf(c) >= 0) { m.target.i = m.target.cells.indexOf(c); m.cursor = c; if (click) confirmTarget(m, c); }
          return out();
        }
        m.cursor = c;
        if (!click) return out();
        if (m.mode === 'free') selectAt(m, c);
        else if (m.mode === 'select') {
          // a click off the reach: on another of your units that can still act, select it at once; anywhere else, cancel the selection
          if (!confirmStop(m, c) && !directAttack(m, c)) { const u = unitAt(m.sim, c); back(m); if (u && u.side === ME && order.canAct(m.sim, u.id)) selectAt(m, c); }
        }
        else { const pu = m.peek && unitById(m.sim, m.peek.unit); if (pu && pu.cell === c) openStatus(m, pu.id); else { m.peek = null; m.mode = 'free'; } }
        return out();
      }
      case 'action': case 'mapmenu': {
        const rows = m.mode === 'action' ? actionRows(m) : mapMenuRows(m);
        const g = m.mode === 'action' ? actionGeom(m) : mapMenuGeom(m);
        menuPick(g, rows, (i) => { m.menu.cursor = i; }, (r) => { if (m.mode === 'action') chooseAction(m, r.id); else mapMenuPick(m, r.id, fx); });
        return out();
      }
      case 'moves': {
        const rows = moveRows(m);
        menuPick(movesGeom(m), rows, (i) => { m.menu.cursor = i; }, (r, i) => { chooseMove(m, i); });
        return out();
      }
      case 'items': {
        const rows = itemRows(m);
        menuPick(movesGeom(m), rows, (i) => { m.menu.cursor = i; }, (r) => { useRow(m, r); });
        return out();
      }
      // [catch] begin -- the ball list (the ITEM list's window) and the aim: a tap on a foe in reach aims at it, a second tap (or a click) throws
      case 'balls': {
        const rows = ballRows(m);
        menuPick(movesGeom(m), rows, (i) => { m.menu.cursor = i; }, (r) => { chooseBall(m, r); });
        return out();
      }
      case 'throwTarget': {
        const c = cellAt(m, ev.x, ev.y), at = m.target.cells.indexOf(c);
        if (at < 0) { if (click) back(m); return out(); }
        m.target.i = at; m.cursor = c;
        if (click) throwAt(m);
        return out();
      }
      // [catch] end
      case 'itemTarget': case 'itemMove': {                                     // [items3]
        const rows = m.mode === 'itemTarget' ? itemTargetRows(m) : itemMoveRows(m);
        menuPick(movesGeom(m), rows, (i) => { m.menu.cursor = i; }, (r) => { if (m.mode === 'itemTarget') pickItemTarget(m, r); else if (!r.disabled) useItem3m(m, m.itemSel.target, r.id); });
        return out();
      }
      case 'forecast': {
        const chips = forecastChips(forecastGeom(m));
        const hit = chips.findIndex((c) => ev.x >= c.x && ev.x < c.x + c.w && ev.y >= c.y && ev.y < c.y + c.h);
        if (hit < 0) return out();
        m.menu.cursor = hit;
        if (click) { if (hit === 0) fight(m); else back(m); }
        return out();
      }
      default: return out();
    }
  }

  /* ------------------------------------------------------------------------------------------------ the clock */
  function tick(m0, held = null) {                                    // [genre:core] held: { b, start } down this frame (boot.js; input.isDown)
    const m = clone(m0), fx = [];
    m.tick = (m.tick + 1) >>> 0;
    if (m.scene === 'map' || m.scene === 'result') {
      m.focus = null;
      if (busy(m)) runAnim(m);
      if (m.duel && m.shown[m.duel.a] && m.shown[m.duel.d]) { const A = m.shown[m.duel.a], D = m.shown[m.duel.d]; m.focus = { x: (A.x + D.x) >> 1, y: (A.y + D.y) >> 1, centre: true }; }
      else if (m.scene === 'map') enemyStep(m);
      if (m.scene === 'map') G.tick(m, fx, held);                     // [genre:core] the held keys, the danger cache, TIME UP
      if (!m.focus && m.look !== null && m.look !== undefined && m.look >= 0) { const p = xy(m.look); m.focus = { x: p.x * CELL, y: p.y * CELL, centre: true }; }
      // the camera: the walking / acting unit while something is shown, else the cursor
      let goal;
      if (m.focus && m.focus.centre) goal = centre(Math.floor((m.focus.x + 8) / CELL), Math.floor((m.focus.y + 8) / CELL), W, H);
      else if (m.focus) goal = follow(m.cam, Math.floor((m.focus.x + 8) / CELL), Math.floor((m.focus.y + 8) / CELL), W, H);
      else { const p = xy(m.cursor); goal = follow(m.camGoal || m.cam, p.x, p.y, W, H); }
      m.camGoal = goal;
      m.cam = glide(m.cam, goal);
      delete m.focus;
    }
    return { model: m, effects: fx };
  }

  /* ------------------------------------------------------------------------------------------------ the view */
  function unitInfo(m, u, hp) {
    const sh = m.shown && m.shown[u.id];
    return { id: u.id, side: rel(u.side), species: u.species, name: nameOf(u), level: u.level, hp, maxHp: u.maxHp, types: env.speciesTypes(u.species), st: sh ? sh.st | 0 : u.st | 0 };
  }
  function view(m) {
    const v = { scene: m.scene, tick: m.tick };
    if (m.scene === 'title') {
      v.title = { text: word('title'), sub: word('stageName'), menu: { rows: titleRows(m), cursor: m.titleCursor, ...GEOM.titleMenu } };
      return v;
    }
    const s = m.sim;
    v.map = { w: W, h: H };
    v.cam = { x: m.cam.x, y: m.cam.y };
    v.phase = s.phase; v.turn = s.turn;
    const blinkOn = ((m.tick / TIMING.blink) | 0) % 2 === 0;
    const idle0 = !busy(m) && m.scene === 'map' && s.phase === ME && !s.over;
    const topUnit = idle0 ? unitAt(s, m.cursor) : null;
    v.units = s.units.map((u) => {
      const sh = m.shown[u.id];
      const ready = u.alive && u.side === s.phase && !u.acted && !s.over;
      const idleStep = ready && !sh.walking ? (((m.tick / TIMING.idle) | 0) & 1) : sh.step;
      return { id: u.id, side: rel(u.side), species: u.species, x: sh.x + sh.ox, y: sh.y + sh.oy, dir: sh.dir, step: sh.walking ? sh.step : idleStep, visible: sh.visible, dim: u.alive && u.acted && u.side === s.phase && !busy(m), emote: sh.emote, top: !!(topUnit && topUnit.id === u.id),
        item: u.side !== ME && u.alive && u.item > 0 ? u.item : 0, st: sh.st | 0 };          // (items track) a foe that carries an item: the ROM item icon over it (a drop)
    });
    const idle = !busy(m) && m.scene === 'map' && s.phase === ME && !s.over;
    v.cursor = idle && m.mode !== 'action' && m.mode !== 'mapmenu' && m.mode !== 'moves' && m.mode !== 'items' && m.mode !== 'balls' /* [catch] */ && m.mode !== 'itemTarget' && m.mode !== 'itemMove' /* [items3] */ ? { cell: m.cursor, x: (m.cursor % W) * CELL, y: ((m.cursor / W) | 0) * CELL, pulse: ((m.tick >> 4) & 1) } : null;
    // the range overlay: LAYERS of cells, each drawn at its own depth (screen.js SHADE) on the frames where it is on. The reach (or a foe's reach)
    // is steady; the attack ring around it blinks (where the unit could strike from some stop). Aiming: the cells a move can be aimed at blink, the
    // cells of every unit the chosen aim would hit stay dark. `on` is the blinking layer's state.
    v.overlay = null;
    if (idle && (m.mode === 'select' || m.mode === 'peek')) {
      const o = m.mode === 'select' ? m.sel : m.peek;
      v.overlay = { kind: m.mode === 'select' ? 'reach' : 'peek', on: blinkOn, layers: [{ cells: o.stops.slice(), shade: m.mode === 'select' ? 'reach' : 'peek', on: true }, { cells: (o.strike || []).slice(), shade: 'strike', on: blinkOn }] };
    } else if (idle && (m.mode === 'target' || m.mode === 'forecast')) {
      const u = unitById(s, m.sel.unit), tc = m.target.cells[m.target.i];
      const hit = targetsOf(s, u.id, m.target.move, u.cell, tc).map((id) => unitById(s, id).cell);
      const on = ((m.tick >> 3) & 1) === 0;
      v.overlay = { kind: 'attack', on, layers: [{ cells: m.target.cells.filter((c) => hit.indexOf(c) < 0), shade: 'attack', on }, { cells: hit, shade: 'attack', on: true }] };
    }
    // [catch] the aim of a throw: the foes in reach blink, the aimed one stays dark
    if (idle && m.mode === 'throwTarget' && m.target) {
      const on = ((m.tick >> 3) & 1) === 0, tc = m.target.cells[m.target.i];
      v.overlay = { kind: 'attack', on, layers: [{ cells: m.target.cells.filter((c) => c !== tc), shade: 'attack', on }, { cells: [tc], shade: 'attack', on: true }] };
    }
    // the unit window: the unit under the cursor
    if (idle && (m.mode === 'free' || m.mode === 'select' || m.mode === 'peek' || m.mode === 'target')) {
      const u = unitAt(s, m.cursor);
      if (u) { const sc = screenOf(m, u.cell); v.info = { ...unitInfo(m, u, u.hp), place: sc.y >= VIEW_H / 2 ? 'top' : 'bottom', bob: (m.tick >> 4) & 1 }; }
    }
    if (idle && m.mode === 'action') v.menu = { rows: actionRows(m), cursor: m.menu.cursor, ...actionGeom(m) };
    if (idle && m.mode === 'mapmenu') v.menu = { rows: mapMenuRows(m), cursor: m.menu.cursor, ...mapMenuGeom(m) };
    if (idle && m.mode === 'moves') {
      const u = unitById(s, m.sel.unit), rows = moveRows(m), cur = rows[m.menu.cursor], mv = u.moves[m.menu.cursor];
      const range = mv.kind === 'selfStat' ? word('self') : mv.target === 11 ? word('around') : mv.contact ? word('range', { n: 1 }) : word('rangeSpan', { a: 1, b: 2 });
      const why = cur.disabled && (mv.kind === 'damage' || mv.kind === 'foeStat' || mv.kind === 'status') && mv.pp > 0 ? word('noTarget') : null;          // a greyed damaging move: nothing in range
      v.moves = { ...movesGeom(m), rows, cursor: m.menu.cursor, type: env.moveType(mv.id), pp: cur.pp, maxPp: cur.maxPp, range, why };
    }
    if (idle && m.mode === 'items') {
      const rows = itemRows(m), cur = rows[m.menu.cursor];
      v.items = { ...movesGeom(m), rows: rows.map((r) => ({ ...r, countText: word('times', { n: r.count }) })), cursor: m.menu.cursor, item: cur ? cur.id : 0, desc: cur && env.items ? env.items.info(cur.id).desc : '' };
    }
    // [catch] begin -- the ball list (drawn as the ITEM list: ROM icons, names, counts, the ROM description) and the catch forecast
    if (idle && m.mode === 'balls') {
      const rows = ballRows(m), cur = rows[m.menu.cursor];
      v.items = { ...movesGeom(m), rows: rows.map((r) => ({ ...r, countText: word('times', { n: r.count }) })), cursor: m.menu.cursor, item: cur ? cur.id : 0, desc: cur && env.items ? env.items.info(cur.id).desc : '' };
    }
    if (idle && m.mode === 'throwTarget' && m.target) { const cc = catchCast(m); if (cc) v.catchCast = cc; }
    if (m.ball) v.ball = { ...m.ball };
    // [catch] end
    if (idle && (m.mode === 'itemTarget' || m.mode === 'itemMove') && m.itemSel) {     // [items3] the same window: the targets (HP) or the moves (PP)
      const rows = m.mode === 'itemTarget' ? itemTargetRows(m) : itemMoveRows(m), it = m.itemSel.item;
      v.items = { ...movesGeom(m), rows, cursor: m.menu.cursor, item: it, desc: env.items ? env.items.info(it).desc : '' };
    }
    if (idle && m.mode === 'forecast') {
      const u = unitById(s, m.sel.unit), k = m.target.move, tc = m.target.cells[m.target.i];
      const tids = targetsOf(s, u.id, k, u.cell, tc), d = unitById(s, tids[0]), mk = u.moves[k];
      // a status move: no damage and no counter; HIT is its accuracy (0 when it would fail: the target already has it, or its type blocks it), and the
      // forecast shows the ROM status icon of what it gives
      const stat = mk.kind === 'status';
      const fails = stat && (mk.inflict ? (d.st | 0) !== 0 || (d.immune || []).indexOf(mk.inflict) >= 0 : mk.conf ? d.conf > 0 : false);
      // [genre:terrain] the defender's terrain AVO comes off a status move's HIT as off any other (terr: what it took off)
      const sAcc = stat && !fails ? combat.accuracy(u, d, mk.id, s) : 0, sTerr = stat && !fails ? Math.max(0, combat.accuracy(u, d, mk.id) - sAcc) : 0;
      const f = stat ? { min: 0, max: 0, hitPct: sAcc, critOdds: 0, terrain: sTerr ? { def: 0, avo: sTerr } : null } : combat.forecast(u, d, u.moves[k].id, s);   // [genre:terrain]
      const cid = !stat && (u.moves[k].target === 1 || u.moves[k].target === 6) ? counterOf(s, u, d) : null;
      const cf = cid !== null ? combat.forecast(d, u, cid, s) : null;         // [genre:terrain]
      const g = forecastGeom(m);
      v.forecast = {
        ...g, move: env.moveName(u.moves[k].id), count: tids.length, times: tids.length > 1 ? word('times', { n: tids.length }) : null, labels: [word('hp'), word('dmg'), word('hit'), word('crit')],
        left: { ...unitInfo(m, u, u.hp), dmg: stat ? null : [f.min, f.max], hit: f.hitPct, crit: stat ? null : Math.floor(100 / f.critOdds), terr: f.terrain ? f.terrain.avo : 0 },   // [genre:terrain] (terr)
        inflict: stat && mk.inflict ? mk.inflict : 0,
        right: { ...unitInfo(m, d, d.hp), dmg: cf ? [cf.min, cf.max] : null, hit: cf ? cf.hitPct : null, crit: cf ? Math.floor(100 / cf.critOdds) : null, counter: cid !== null ? env.moveName(cid) : null, terr: cf && cf.terrain ? cf.terrain.avo : 0 },   // [genre:terrain] (terr)
        // [rules:break] a hit that lands BREAKS the defender (sim.js breaks): its counter is shown, marked BREAK (it comes only on a miss)
        brk: cid !== null && f.max > 0 && featOn(s, 'break') && combat.typeMult && combat.typeMult(u, d, u.moves[k].id) > 0x1000 ? word('txBreak') : null,
        chips: forecastChips(g).map((c, i) => ({ ...c, label: word(i === 0 ? 'fight' : 'back'), on: m.menu.cursor === i })),
      };
      // [track-b:support] begin -- each side's support bonus now (support.js: HIT and AVO from ranked partners within range), drawn beside its HP
      v.forecast.left.sup = supportOf(s, u).hit; v.forecast.right.sup = supportOf(s, d).hit;
      // [track-b:support] end
    }
    // the exchange: both units' HP while a fight is shown
    if (m.duel) {
      const a = unitById(s, m.duel.a), d = unitById(s, m.duel.d);
      const L = a.side === ME ? a : d, R = a.side === ME ? d : a;
      v.duel = { left: unitInfo(m, L, m.shown[L.id].hp), right: unitInfo(m, R, m.shown[R.id].hp) };
    }
    if (!busy(m) && m.mode === 'status' && m.status) {
      const u = unitById(s, m.status.unit);
      if (u) v.status = { ...unitInfo(m, u, u.hp), mov: movOf(u),
        stats: ['atk', 'def', 'spa', 'spd', 'spe'].map((k) => ({ label: env.msg('stat.' + k, {}), value: u.stats[k], stage: (u.stages && u.stages[k]) | 0 })),
        extra: ['acc', 'eva'].filter((k) => u.stages && u.stages[k]).map((k) => ({ label: env.msg('stat.' + k, {}), stage: u.stages[k] })),
        moves: u.moves.map((mv) => ({ name: env.moveName(mv.id), type: env.moveType(mv.id), pp: mv.pp, maxPp: mv.maxPp, off: mv.kind === 'off',
          range: mv.kind === 'selfStat' ? word('self') : mv.target === 11 ? word('around') : mv.contact ? word('range', { n: 1 }) : word('rangeSpan', { a: 1, b: 2 }) })) };
      if (v.status) v.status.held = u.item > 0 ? { id: u.item, name: env.itemName ? env.itemName(u.item) : '' } : { id: 0, name: word('none') };   // (items track) the HELD row
    }
    // one unit's own window while the start of a phase is read about it (poison, sleep, confusion ...)
    if (m.solo && !m.duel) { const u = unitById(s, m.solo); if (u && m.shown[u.id]) v.solo = unitInfo(m, u, m.shown[u.id].hp); }
    const a = m.cur || null;
    if (m.scene === 'map' && !s.over && !v.status && !(a && a.k === 'banner') && !v.duel && !v.solo && !v.forecast && !v.moves && !v.items && !v.catchCast /* [catch] */ && !(a && a.k === 'msg')) {
      const mine = s.units.filter((u) => u.side === ME && u.alive), rdy = readyUnits(m).length;
      const up = (v.info && v.info.place === 'top') || (v.cursor && v.cursor.y - m.cam.y < 40) || (v.menu && v.menu.y < 40 && v.menu.x > 120);
      v.turnTag = { side: rel(s.phase), place: up ? 'bottom' : 'top', lines: VS
        ? (s.phase === ME ? [word('vsYourTurn'), word('squadReady', { a: rdy, b: mine.length })] : [word('turn', { n: s.turn }), word('vsTurnOf', { n: FOE_NO })])   // VERSUS: whose turn, by name
        : [word('turn', { n: s.turn }), s.phase === ME ? word('readyCount', { a: rdy, b: mine.length }) : word('enemy')] };
    }
    if (a && a.k === 'msg') v.msg = a.lines.slice();
    if (a && a.k === 'banner') v.banner = { lines: [VS ? (a.side === ME ? word('vsYourTurn') : word('vsTurnOf', { n: FOE_NO })) : word(a.side === ME ? 'playerPhase' : 'enemyPhase'), word('turn', { n: a.turn })], side: rel(a.side) };
    if (m.scene === 'result' && m.result) {
      v.result = { winner: m.result.winner, lines: msgSteps(env.msg(m.result.winner === ME ? 'result.win' : 'result.lose', { foeName: env.foeName }))[0].lines, menu: { rows: resultRows(), cursor: m.result.cursor, ...GEOM.resultMenu } };
    }
    v.mode = busy(m) ? 'busy' : m.mode;
    G.view(m, v);                                                     // [genre:core] v.gx: danger, terrain window, strip, banners, prompts, panel
    X.view(m, v);                                                     // [mapx:model] v.mx: the fog, the wave marks, its banners; hidden foes left out
    return v;
  }

  /** A game already on the map (the campaign skips this stage's own title): a new game on `seed`, or `save` ({ seed, commands }) resumed. */
  function begin(seed, save = null) {
    const m = init(seed);
    if (save && Number.isInteger(save.seed) && Array.isArray(save.commands) && save.commands.length) resume(m, save); else { newGame(m, seed); if (save) G.restore(m, save); /* [genre:core] */ }
    m.games = 1;
    return m;
  }

  return {
    init, begin, press, pointer, tick, view,
    /** The sim commands played so far (for sim.replay). */
    commands: (m) => (m.log || []).slice(),
    /** sim.hash of the live state ('' before a game). */
    hash: (m) => (m.sim ? simHash(m.sim) : ''),
    /** Is something being shown (a walk, a message, the banner, the enemy phase's own moves)? */
    busy: (m) => busy(m) || !!(m.sim && !m.sim.over && m.sim.phase !== ME),
    /** VERSUS: the other player's command, received over the link: stepped through sim.js (throws SimError when it is illegal here) and shown
     *  like a foe's. -> { model, effects }. */
    remote(m0, cmd) {
      const m = clone(m0);
      const u = cmd && cmd.unit ? unitById(m.sim, cmd.unit) : null;
      if (u && u.cell >= 0) m.cursor = u.cell;
      apply(m, cmd);
      return { model: m, effects: [] };
    },
    me: ME,
    cellAt, GEOM,
    genreSave: (m) => G.saveOf(m),                                   // [genre:core] what a campaign save keeps of m.gx
    setSpeed: (m0, sp) => { const m = clone(m0); if (!m.gx) G.fresh(m); m.gx.speed = sp; return m; },   // [genre:tempo]
    // [track-b:prep] begin -- PREPARATIONS' map (campaign.js): the stage exactly as FIGHT will begin it on `seed` (the same units on the same cells), on
    // the map with nothing queued (no intro, no banner): the cursor, the unit window and the STATUS screen of any unit, read-only
    preview: (seed) => { const m = init(seed); newGame(m, seed); m.queue = []; m.cur = null; m.games = 1; return m; },
    // [track-b:prep] end
  };
}
