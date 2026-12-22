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

import { reach, pathTo, shapeCells, targetsOf, strikes, unitById, unitAt, movOf, rangeOf } from './reach.js';
import { createState, step as simStep, hash as simHash, featOn, counterMoves, actOn } from './sim.js';   // [rules:break] (featOn) [act] (actOn)
import { createFoeAi } from './foe_ai.js';
import { turnOrder } from './turn.js';
import { follow, centre, glide, clamp, CELL, VIEW_W, VIEW_H } from './camera.js';
import { word, versionLabel } from './words.js';
import { layout, choose, listRects, exchangeCam } from './place.js';   // [uiclear] one placement system for every box on the map
import { hpBarInit, hpBarStep } from '../../pokemonarena/js/battle_ui.js';
// [genre:core] begin
import { createGenre } from './genre.js';
import { RULES_VERSION, GENRE_RULES, RULE_FEATURES } from './sim.js';   // [rules:features] (GENRE_RULES, RULE_FEATURES)
import { supportOf } from './support.js';   // [track-b:support]
// [genre:core] end
import { createMapx } from './mapx_view.js';   // [mapx:model] fog of war, reinforcements (Track C)
// [catch] begin
import { forecast as catchForecast, inThrowRange, isWild, blockOn } from './catch.js';   // [ballblock] (blockOn)
// [catch] end
import { itemTargets, gridEffect } from './item_use.js';          // [items3] the ITEM action under the rule feature 'items3'
import { createFacingView } from './facing_view.js';   // [fh:model] FFT facing + height: the facing select at WAIT, the sprite's direction, the marks
import { createCx } from './cx_view.js';       // [cx:model] charge time and rescue (rule features 'charge', 'rescue')

export const MODEL_VERSION = 1;

/** Where the windows go (logical pixels: a window's INTERIOR; the ROM ring is drawn 6 px around it). Shared with screen.js and the tests. */
export const GEOM = Object.freeze({
  title: Object.freeze({ x: 40, y: 14, w: 160, h: 16 }),
  titleMenu: Object.freeze({ x: 84, y: 76, w: 72, pitch: 16 }),
  actionL: Object.freeze({ x: 10, y: 10, w: 64, pitch: 16 }),
  actionR: Object.freeze({ x: 166, y: 10, w: 64, pitch: 16 }),
  // the move list: pitch 16 like every other menu (it was 11: a 18 CSS px row on a 390 px phone, under half Apple's 44 pt; 16 is 26 px there)
  moves: Object.freeze({ x: 8, y: 90, w: 128, h: 64, pitch: 16 }),
  movesTop: Object.freeze({ x: 8, y: 8, w: 128, h: 64, pitch: 16 }),
  moveInfo: Object.freeze({ dx: 142, w: 90 }),
  info: Object.freeze({ w: 100, h: 26 }),
  forecastTop: Object.freeze({ x: 8, y: 8, w: 224, h: 70 }),
  forecastBottom: Object.freeze({ x: 8, y: 82, w: 224, h: 70 }),
  chipW: 64, chipH: 16,
  banner: Object.freeze({ x: 60, y: 52, w: 120, h: 34 }),
  duel: Object.freeze({ y: 6, w: 108, h: 26 }),
  resultMenu: Object.freeze({ x: 160, y: 66, w: 64, pitch: 16 }),
  why: Object.freeze({ w: 64, h: 26 }),                // under a greyed FIGHT: NO TARGET + the reach of the unit's moves
});
/** INPUT: the A that closes the last text box locks A (and a tap) for this many frames (~250 ms), so a mashed A never falls through into a menu. */
export const LOCK_AFTER_TEXT = 15;
/** A tap within this many logical px of a cell's edge counts for the neighbouring cell when only the neighbour can be chosen (a 16 px cell is 26
 *  CSS px on a 390 px phone; the slack makes it ~39). */
export const SNAP_PX = 4;
export const STATUS_PAGES = 3;
/** The turn tag's interior (screen.js drawTurnTag): TURN n + FOES k on the first line, READY a/b (or ENEMY / FOE RANGE) on the second. */
export const TURN_TAG = Object.freeze({ w: 84, h: 26, goal: 13 });   // [tracker] goal: the quest tracker's row over TURN / FOES (genre.js tracker)
/** The STATUS screen's page arrows (screen.js drawStatusScreen draws {LEFT}n/3{RIGHT} here): a tap at x >= x and y < y turns the page. */
export const STATUS_TAB = Object.freeze({ x: 176, y: 24, mid: 204 });
// strike: the attack motion on the map (out to the contact frame at STRIKE_CONTACT of it, back to the tile after it); flash: the struck unit's blink; pop: how
// long a damage number / MISS tag stays up; shake: a critical or super-effective hit's screen shake; clear: the VICTORY / defeat banner; sendout: one
// unit coming out of its ball; faint: the faint slide (tempo.js keeps it and clear from shrinking below a floor); cps: letters a frame (the ROM's FAST
// text speed is one letter a frame; tempo.js multiplies it by the battle speed)
export const TIMING = Object.freeze({ walkPerCell: 8, bump: 12, emote: 18, msgHold: 80, hold: 48, faint: 48, banner: 72, blink: 16, idle: 16, strike: 20, flash: 16, pop: 56, shake: 12, clear: 150, sendout: 16, cps: 1 });
/** The fraction of a strike at which it connects (the hit sound, the drain, the blink and the number start on that frame). */
export const STRIKE_CONTACT = 0.45;
/** The strike's frame of contact for a strike of L frames. */
export const contactFrame = (L) => Math.max(1, Math.round((L - 1) * STRIKE_CONTACT));
/** [catch] the throw's frames: the flight, the drop into place, each wobble, the hold after the last one; a wild Pokemon's flight off the map. */
export const CATCH_T = Object.freeze({ fly: 20, drop: 8, wobble: 24, settle: 20, flee: 30, block: 14 /* [ballblock] the blocked ball falls away (TrainerBallBlock2) */ });
const EMOTE_EXCLAIM = 0;          // world_rom.js emotes[0] is the ROM's "!" icon
export const FADE_MAX = 12;       // a lost stage's map fades to this BLDY coefficient (16 = black): the units stay just visible behind the result
/** A ROM string's glyphs: a {TOKEN} is one glyph. */
export function glyphs(s) { const out = []; const t = String(s); for (let i = 0; i < t.length; i++) { if (t[i] === '{') { const j = t.indexOf('}', i); if (j > i) { out.push(t.slice(i, j + 1)); i = j; continue; } } out.push(t[i]); } return out; }

const clone = (v) => JSON.parse(JSON.stringify(v));
const DIR_OF = (dx, dy) => (dx > 0 ? 'right' : dx < 0 ? 'left' : dy < 0 ? 'up' : 'down');

// status.js events -> the ROM's battle_text.js keys (engine ST codes: 1 sleep, 2 poison, 3 burn, 4 freeze, 5 paralysis, 6 toxic, 7 frostbite)
const ST_KEY = Object.freeze({ 1: 'slp', 2: 'psn', 3: 'brn', 4: 'frz', 5: 'par', 6: 'tox', 7: 'frb' });
const HURT_KEY = Object.freeze({ 2: 'psn', 3: 'brn', 6: 'psn', 7: 'frb' });
const CURE_KEY = Object.freeze({ 1: 'slp', 2: 'psn', 3: 'brn', 4: 'frz', 5: 'par', 6: 'psn', 7: 'frb' });
const ALREADY_KEY = Object.freeze({ 1: 'slp', 2: 'psn', 3: 'brn', 5: 'par', 6: 'psn', [-1]: 'conf' });
const FNT = 8;                                    // (not an engine status: the ROM icon strip's FNT row, shown for a fainted unit)
const STATUS_EVENTS = new Set(['status', 'confuse', 'fail', 'miss', 'heal', 'recoil', 'cure', 'hurt', 'cant', 'wake', 'thaw', 'confend', 'confhit',
  'self', 'guard', 'guarded', 'endure', 'intimidate', 'hits', 'screen']);   // (rules version 3: sim.js's new events, shown with the ROM's own lines)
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
  const G = createGenre(env, { ME, VS, TIMING, busy: (m) => busy(m), syncShown: (m) => syncShown(m), readyUnits: (m) => readyUnits(m), endTurn: (m) => endTurn(m), mapRows: (m) => mapMenuRows(m), H: VH, centre: (x, y) => centre(x, y, W, VH) });
  const T = (m) => G.T(m);                                  // [genre:tempo] the accessor: TIMING scaled by the battle speed (tempo.js)
  // [genre:core] end
  const X = createMapx(env, { ME, VS, xy, CELL });          // [mapx:model]
  const F = createFacingView(env, { ME, W, CELL, GEOM, VIEW_H, apply: (m, c) => apply(m, c), afterAct: (m) => afterAct(m), actionRows: (m) => actionRows(m), screenOf: (m, c) => screenOf(m, c) });   // [fh:model]

  /* ------------------------------------------------------------------------------------------------ helpers over a sim state */
  const nameOf = (u) => env.speciesName(u.species);
  const subjOf = (u) => (u.side !== ME ? env.msg('pfx.foe.cap', {}) + nameOf(u) : nameOf(u));
  const otherOf = (u) => (u.side !== ME ? lowerFirst(env.msg('pfx.foe.cap', {})) + nameOf(u) : nameOf(u));      // (scene.js monName(side, false))
  const CXV = createCx(env, { ME, VS, xy, CELL, msgSteps: (t) => msgSteps(t), subjOf: (u) => subjOf(u), apply: (m, c) => apply(m, c), afterAct: (m) => afterAct(m), actionRows: (m) => actionRows(m), hidden: (m) => X.hidden(m), face: (m, u, c) => F.wait(m, u, c) });   // [cx:model] ([fh] RESCUE / DROP end with the facing select)
  function hasTargets(s, u, k, from) {
    const m = u.moves[k];
    if (!m || m.kind === 'off' || !(m.pp > 0)) return false;
    return shapeCells(s, u.id, k, from).some((tc) => targetsOf(s, u.id, k, from, tc).length > 0);
  }
  const canFight = (s, u) => !u.acted && u.moves.some((_, k) => hasTargets(s, u, k, u.cell));   // (an acted unit that kept MOV may only move or wait)
  function targetCells(s, u, k) { return shapeCells(s, u.id, k, u.cell).filter((tc) => targetsOf(s, u.id, k, u.cell, tc).length > 0); }
  /** Every cell (a unit could stand on) that one of u's usable damaging moves can strike from one of `stops`, the stops themselves left out:
   *  the attack ring drawn around a reach (Fire Emblem's), for your units and for a foe's peek. Code 11 strikes the four cells around the stop. */
  /** The move's range words (reach.js rangeOf; a version-1 battle: contact 1, else 1-2). */
  function rangeWord(s, mv) { if (mv.kind === 'selfStat') return word('self'); if (mv.target === 11) return word('around'); const [a, b] = !actOn(s) ? [1, mv.contact ? 1 : 2] : rangeOf(mv); return a === b ? word('range', { n: a }) : word('rangeSpan', { a, b }); }   // (tfix-2: SELF / AROUND here too)
  function strikeArea(s, u, stops) {
    const inStops = new Set(stops), seen = new Set();
    for (const stop of stops) {
      u.moves.forEach((mv, k) => {
        if ((mv.kind !== 'damage' && mv.kind !== 'status' && mv.kind !== 'foeStat') || !(mv.pp > 0)) return;   // (rules version 3: Leer / Growl's reach is drawn too)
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
    const ids = counterMoves(s, def, att);                         // (rules version 3: none while asleep, frozen; the "counter with" choice)
    if (!ids.length) return null;
    if (ids.length === 1 && actOn(s) && Number.isInteger(def.ctr)) return ids[0];
    const pick = combat.pickCounter(def, att, ids);
    return pick === null || pick === undefined ? null : pick;
  }
  /** What one use of u's move k aimed at cell tc is worth: the forecast's mean damage (capped at the HP left) times its hit chance, over every unit
   *  the aim catches (an ally caught counts against it). */
  function worth(s, u, k, tc) {
    const mv = u.moves[k];
    let v = 0;
    for (const id of targetsOf(s, u.id, k, u.cell, tc)) {
      const d = unitById(s, id);
      if (!d || !d.alive) continue;
      const f = combat.forecast(u, d, mv.id, s);
      const e = (Math.min(d.hp, (f.min + f.max) / 2) * f.hitPct) / 100;
      v += d.side === u.side ? -e : e;
    }
    return v;
  }
  /** The moves of u (where it stands) that can reach unit fid, each with the aim cell to use: `prefer` when it still reaches, else the unit's own cell, else the first. */
  function movesOnto(s, u, fid, prefer) {
    const out = [], fc = unitById(s, fid).cell;
    u.moves.forEach((mv, k) => {
      if (!mv || mv.kind === 'off' || mv.kind === 'selfStat' || !(mv.pp > 0)) return;
      const cells = targetCells(s, u, k).filter((tc) => targetsOf(s, u.id, k, u.cell, tc).indexOf(fid) >= 0);
      if (cells.length) out.push({ k, tc: cells.indexOf(prefer) >= 0 ? prefer : cells.indexOf(fc) >= 0 ? fc : cells[0] });
    });
    return out;
  }
  /** The move list's first cursor (Pokemon's FIGHT opens on the last move used; FE's list on the equipped weapon): the move this unit used last if it
   *  still has a target, else its damaging move worth the most, else the first move with a target. Never a status move by accident of menu order. */
  function defaultMove(m, u) {
    const last = m.lastMove ? m.lastMove[u.id] : undefined;
    if (Number.isInteger(last) && hasTargets(m.sim, u, last, u.cell)) return last;
    let best = -1, bw = -Infinity;
    u.moves.forEach((mv, k) => {
      if (mv.kind !== 'damage' || !hasTargets(m.sim, u, k, u.cell)) return;
      for (const tc of targetCells(m.sim, u, k)) { const w = worth(m.sim, u, k, tc); if (w > bw) { bw = w; best = k; } }
    });
    if (best >= 0) return best;
    return Math.max(0, u.moves.findIndex((_, k) => hasTargets(m.sim, u, k, u.cell)));
  }
  /** The reach of u's usable moves as the move list words it (RANGE 1 / RANGE 1-2), or null when none can be used. */
  function reachWord(u) {
    const use = u.moves.filter((mv) => mv && mv.kind !== 'off' && mv.kind !== 'selfStat' && mv.pp > 0);
    if (!use.length) return null;
    return use.some((mv) => mv.target !== 11 && !mv.contact) ? word('rangeSpan', { a: 1, b: 2 }) : word('range', { n: 1 });
  }
  const STAGE_KEYS = ['atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva'];
  /** A stat move's effect as the forecast shows it: per stat its ROM name and the stage change it would really make on `on` (clamped at +-6). */
  function stageRows(ch, on) {
    return STAGE_KEYS.filter((k) => ch && Number.isInteger(ch[k]) && ch[k] !== 0).map((k) => {
      const now = (on.stages && on.stages[k]) | 0, to = Math.max(-6, Math.min(6, now + ch[k]));
      return { label: env.msg('stat.' + k, {}), n: to - now, want: ch[k], now, to };
    });
  }

  /** (stages) a stageRows row as the forecast's EFFECT row writes it: the change (+n / -n, NONE at the limit) and, when the stat already stands off
   *  0, where it lands ({RIGHT}-3: a second Growl reads -1 {RIGHT}-2), so stacked stages show as stacked (Gen III's -6..+6). */
  function stageText(r) {
    const out = { label: r.label, text: r.n > 0 ? word('txPlus', { n: r.n }) : r.n < 0 ? word('txMinus', { n: -r.n }) : word('none') };
    if (r.now) { out.to = r.to > 0 ? word('stageAtUp', { n: r.to }) : r.to < 0 ? word('stageAtDown', { n: -r.to }) : word('stageAtZero'); out.stage = r.to; }
    return out;
  }

  /* ------------------------------------------------------------------------------------------------ the shown units */
  function syncShown(m) {
    const shown = {};
    for (const u of m.sim.units) {
      const old = m.shown && m.shown[u.id];
      const c = u.alive ? u.cell : (old ? old.cell : -1);
      const p = c >= 0 ? xy(c) : { x: 0, y: 0 };
      shown[u.id] = { cell: c, x: p.x * CELL, y: p.y * CELL, ox: 0, oy: 0, dir: F.dir(m.sim, u) /* [fh:model] its face ('down' without facing) */, step: 0, hp: u.hp, visible: u.alive, emote: null, walking: false, st: u.st | 0 };
      if (old && old.pop && u.alive) shown[u.id].pop = old.pop;            // a damage number still rising finishes its rise
    }
    m.shown = shown;
    CXV.shown(m);                                                      // [cx:model] a carried unit is off the map
    m.shake = 0;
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
  function newGame(m, seed, plain = false, feat = featFor(null), skipIntro = false, ballHint = false) {   // [ballblock] (ballHint)   // [rules:features] (feat)  (tfix-4: skipIntro)
    m.scene = 'map';
    m.seed = seed >>> 0;
    m.sim = createState({ seed: m.seed, raw: env.stage.raw, anchors: env.stage.anchors, units: env.units, bag: env.bag || null, objective: env.objective || null, plain: !!(env.plain || plain), feat, fog: env.fog || null, waves: env.waves || null /* [mapx:model] */,
      dex: env.dex || null, barred: env.barred || null, dark: !!env.dark /* [catch] read only under the feature 'catch' */ }, combat /* [cx:model] the ROM's charge moves */);   // [rules:features] (feat)   // [genre:objective] (objective, plain: a pre-version-2 save)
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
    m.intro = true; m.shownPhase = null; m.sid = 0; m.fade = 0;
    // a campaign stage first reads each trainer's own ROM intro line, the camera on that trainer (env.intro: [{ cell: its anchor, text }]). F166: a RETRY
    // (skipIntro) has read them already: it goes straight to the send-out and the banner
    if (!skipIntro) {
      for (const it of env.intro || []) {
        const at = m.sim.units.find((u) => u.side === 1 && u.anchor === it.cell);
        m.queue.push({ k: 'look', cell: at ? at.cell : it.cell });
        m.queue.push(...msgSteps(it.text).map((st) => (it.who ? { ...st, who: it.who } : st)));   // who: the speaker's ROM class + name (the name plate)
      }
      if (leader) m.queue.push({ k: 'look', cell: leader.cell });           // the camera pans to the foe while the challenge is read, back at the banner
      if (!env.noChallenge) m.queue.push(...msgSteps(env.msg('foe.challenge', { foeName: env.foeName })).map((st) => ({ ...st, who: env.foeWho || env.foeName })));     // (a wild battle has no trainer to challenge)
      // FE's opening pan: a stage with no trainer line (a wild battle) still shows where the foes stand before the first banner, then the camera
      // comes back to your lead unit (the banner clears the look)
      else if (foes.length) { const fc = foes.reduce((a, u) => a + xy(u.cell).x, 0) / foes.length, fr = foes.reduce((a, u) => a + xy(u.cell).y, 0) / foes.length; m.queue.push({ k: 'look', cell: Math.round(fr) * W + Math.round(fc) }, { k: 'hold', t: 0 }); }
    }
    // F164 / F92: THE SEND-OUT. Nobody stands on the map until sent out: the foes first (a trainer's come out of the ROM's Poke Ball with the ball-open
    // sound and each one's cry; a wild one simply appears with its cry, as "A wild X appeared!"), then your squad out of their balls. VERSUS shows the
    // squads as they stand (both machines open on the banner).
    if (!VS) {
      const fogged = X.hidden(m), foes0 = m.sim.units.filter((u) => u.side !== ME && u.alive && !fogged.has(u.id)), mine0 = m.sim.units.filter((u) => u.side === ME && u.alive);
      for (const u of [...foes0, ...mine0]) m.shown[u.id].visible = false;    // (a foe in the fog of war is not sent out where you can see it)
      if (foes0.length) m.queue.push({ k: 'look', cell: foes0[0].cell }, { k: 'sendout', units: foes0.map((u) => u.id), ball: !env.noChallenge, t: 0 });
      if (mine0.length) m.queue.push({ k: 'look', cell: mine0[0].cell }, { k: 'sendout', units: mine0.map((u) => u.id), ball: true, t: 0 });
    }
    // [ballblock] the first wild battle with balls in the bag (the campaign asks for it once a visit: opts.ballHint): one line saying where the balls are
    // and what they are for (site words: the ROM has no such line). m.ballHinted tells the campaign it was read.
    if (ballHint && !VS && !skipIntro && featOn(m.sim, 'catch') && m.sim.bag && m.sim.units.some((u) => u.alive && isWild(u)) && Object.keys(m.sim.bag).some((id) => (m.sim.bag[id] | 0) > 0 && combat.ball && combat.ball(+id) >= 0)) {
      m.queue.push(...msgSteps(word('cHintWild'))); m.ballHinted = true;
    }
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
    m.queue = []; m.cur = null; m.aiPending = []; m.solo = null; m.intro = false;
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
      if (CXV.events(m, e)) { if (e.t === 'charge' || e.t === 'release' || e.t === 'rescue') { inDuel = false; pair = ''; } continue; }   // [cx:model]
      if (e.t === 'move') m.queue.push({ k: 'walk', unit: e.unit, path: e.path, t: 0 });
      else if (e.t === 'cancel') m.queue.push({ k: 'snap', unit: e.unit, to: e.to });
      else if (e.t === 'hit' || e.t === 'smove') {
        const a = m.sim.units.find((u) => u.id === e.unit), d = m.sim.units.find((u) => u.id === e.target);
        if (solo) { m.queue.push({ k: 'solo', unit: null }, { k: 'look', cell: -1 }); solo = false; }
        // the two windows stay open from an attack into its counter (the same two units); a different pair closes and reopens them
        const key = [e.unit, e.target].sort().join('|');
        const keep = inDuel && key === pair;
        if (inDuel && !keep) m.queue.push({ k: 'endDuel' });
        // HGSS's order (F160): the windows, "X used Y!" (the ROM '!' over the attacker while it is read), THEN the strike, and the hit sound + the HP drain
        // on the strike's CONTACT frame. The strike ends at contact; the attacker's way back to its tile runs on under the drain (fxTick)
        if (!keep) m.queue.push({ k: 'duel', a: e.unit, d: e.target });
        inDuel = true; pair = key;
        if (a && !e.counter && a.moves.some((x) => x.struggle && x.id === e.move)) m.queue.push(...msgSteps(env.msg('cant.struggle', { subj: subjOf(a) })));   // [t5] the ROM's line before Struggle
        const used = msgSteps(env.msg('used', { subj: subjOf(a), b3: env.moveName(e.move) }));
        if (used.length) { used[0].emote = e.unit; used[0].face = e.target; }
        m.queue.push(...used);
        const smove = e.t === 'smove' || !!e.status, hit = e.t === 'smove' ? true : !!e.hit;
        const ef = d ? env.eff(e.move, d) : 0x1000;
        const dmg = !smove && hit && units[e.target] ? Math.max(0, units[e.target].hp - e.hp) : 0;
        m.sid = (m.sid | 0) + 1;
        m.queue.push({ k: 'strike', sid: m.sid, unit: e.unit, target: e.target, move: e.move, hit, smove, eff: ef, crit: !!e.crit, dmg, t: 0 });
        if (e.crit && hit && !smove && a && a.side === 0) m.crits = (m.crits | 0) + 1;   // (trophy) the player's side's critical hits (campaign.js counts them)
        if (e.t === 'smove') continue;
        if (!e.hit) { m.queue.push(...msgSteps(e.avoid ? env.msg('avoid', { subj: subjOf(d) }) : env.msg('miss', { subj: subjOf(a) }))); continue; }   // [cx:model] (avoid: a semi-invulnerable target)
        if (e.status) continue;                                                 // a stat move: its 'stat' events say what happened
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
        m.queue.push({ k: 'statfx', unit: e.unit, stat: e.stat, delta: e.delta | 0 });     // (sound / animation) the ROM's stat-change sound before its line (audio.js, anim.js)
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
        // F83: the stage's end is a MOMENT before the result: the VICTORY banner (or the defeat fade) over the map, with its music, held CLEAR frames
        if (!VS) m.queue.push({ k: 'clear', winner: e.winner, t: 0 });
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
    m.queue.push({ k: 'ball', unit: e.unit, target: e.target, ball: e.ball, shakes: e.shakes, caught: !!e.caught, blocked: !!e.blocked, t: 0 });
    if (e.blocked) { m.queue.push(...msgSteps(catchLine('blocked', '')), ...msgSteps(catchLine('thief', ''))); return; }   // [ballblock] BattleScript_TrainerBallBlock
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
      // (tfix-4) the camera on the unit and its window up (as an upkeep event's), so the HP it gets back is seen filling
      m.queue.push({ k: 'look', cell: u && u.cell >= 0 ? u.cell : -1 }, { k: 'solo', unit: e.unit });
      m.queue.push({ k: 'useItem', unit: e.unit, item: e.item });              // (sound) the ROM's item-use SE (audio.js)
      m.queue.push(...msgSteps(env.msg('used', { subj: subjOf(u), b3: itemName })));
      // [items3] begin -- rule feature 'items3': the item may go to an ally next to the user (e.target) and may heal nothing (a cure, an X item: their own events follow)
      const tid = e.target || e.unit, t = m.sim.units.find((x) => x.id === tid) || u;
      if (!(e.hp > e.from)) { m.queue.push({ k: 'solo', unit: null }, { k: 'look', cell: -1 }); return; }
      if (tid !== e.unit) m.queue.push({ k: 'look', cell: t && t.cell >= 0 ? t.cell : -1 }, { k: 'solo', unit: tid });   // (integrated v1) the ally that gets the HP, its window up
      m.queue.push({ k: 'drain', unit: tid, from: e.from, to: e.hp, t: 0 });
      units[tid] = { ...units[tid], hp: e.hp };
      m.queue.push(...msgSteps(env.msg('heal.move', { subj: subjOf(t) })));
      // [items3] end
      m.queue.push({ k: 'solo', unit: null }, { k: 'look', cell: -1 });   // (tfix-4)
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
    else if (e.kind === 'herb') line = env.msg('herb', { subj: subjOf(u), item: itemName });   // [t5] White Herb (rule feature 'held')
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
        else if (e.why === 'move') say('heal.move', { subj });
        else if (e.why === 'ability') say('heal.absorb', { subj, ability: u.ability || '' });
        else { const from = m.sim.units.find((x) => x.id === e.from); say('drained', { subj: from ? subjOf(from) : subj }); }
        break;
      case 'recoil': bar(e.hp); say(e.why === 'crash' ? 'crashed' : 'recoil', { subj }); break;
      // (rules version 3) the new events, each with the ROM's own line
      case 'self': say('used', { subj, b3: env.moveName(e.move) }); break;
      case 'guard': if (e.kind === 'protect') say('protected', { subj }); else if (e.kind === 'endure') say('braced', { subj }); break;
      case 'guarded': say('protected', { subj }); break;
      case 'endure': say(e.why === 'sturdy' ? 'ab.sturdy' : 'endured', { subj, ability: u.ability || '' }); break;
      case 'intimidate': { const f = m.sim.units.find((x) => x.id === e.target); say(e.blocked ? 'immune' : 'ab.intimidate', { subj, ability: u.ability || '', other: f ? otherOf(f) : '' }); break; }
      case 'hits': say('multihit', { b1: String(e.n) }); break;
      case 'screen': say(e.kind === 1 ? 'scr.light' : 'scr.reflect', { teamLow: u.side === ME ? env.msg('side.you.low', {}) : lowerFirst(env.msg('pfx.foe.cap', {}).trim()) }); break;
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
  /** The frame a typed message's last letter appears on. */
  function typeEnd(a, TIMING) { const n = a.lines.reduce((k, ln) => k + glyphs(ln).length, 0); return Math.ceil(n / Math.max(1, TIMING.cps || 999)); }
  /** Per frame, whatever step runs: the attacker's way back to its tile, the blink, the sidestep, the rising number, the shake, the ball. */
  function fxTick(m) {
    const S = m.shown;
    if (!S) return;
    for (const id of Object.keys(S)) {
      const sh = S[id];
      if (sh.ret > 0) { sh.ox = Math.round((sh.ox * (sh.ret - 1)) / sh.ret); sh.oy = Math.round((sh.oy * (sh.ret - 1)) / sh.ret); sh.ret--; }
      if (sh.flash > 0) { sh.flash--; if (!sh.flash) sh.flashKind = null; }
      if (sh.dodge) { const d = sh.dodge, k = d.t < d.n / 2 ? Math.min(3, d.t + 1) : Math.max(0, Math.round((3 * (d.n - d.t)) / Math.max(1, d.n / 2))); sh.ox = d.dx * k; sh.oy = d.dy * k; d.t++; if (d.t >= d.n) { sh.dodge = null; sh.ox = 0; sh.oy = 0; } }
      if (sh.pop) { sh.pop.t++; if (sh.pop.t >= T(m).pop) sh.pop = null; }
      if (sh.ball) { sh.ball.t++; if (sh.ball.t >= sh.ball.n) sh.ball = null; }
    }
    if (m.shake > 0) m.shake--;
  }
  // (present) steps that take no time: a frame between two steps that only holds one of these is not a frame of its own in the picture (view below)
  const INSTANT = new Set(['look', 'duel', 'solo', 'snap', 'bump', 'appear', 'st', 'endDuel', 'statfx', 'useItem']);
  /** [uiclear] Where the camera frames the exchange (place.js exchangeCam, rule b''): centred on the two units, else the nearest camera from which
   *  the message box and the two HP windows fit clear of both. null: no exchange. */
  function duelGoal(m) {
    if (!m.duel || !m.shown || !m.shown[m.duel.a] || !m.shown[m.duel.d]) return null;
    const A = m.shown[m.duel.a], D = m.shown[m.duel.d];
    const c0 = centre(Math.floor((((A.x + D.x) >> 1) + 8) / CELL), Math.floor((((A.y + D.y) >> 1) + 8) / CELL), W, H);
    return exchangeCam(c0, { x: A.x, y: A.y }, { x: D.x, y: D.y }, W, H, clamp);
  }
  /** [uiclear] An exchange whose camera is still on its way: its steps wait, and its windows and message box are not drawn yet. */
  function duelWaits(m) { const g = duelGoal(m); return !!(g && (m.cam.x !== g.x || m.cam.y !== g.y)); }
  function runAnim(m) {
    m.hitAt = null;
    if (!m.cur && m.queue.length) m.cur = m.queue.shift();
    const a = m.cur;
    if (!a) return;
    if (duelWaits(m) && a.k !== 'endDuel') return;                  // [uiclear] the exchange waits for the camera to frame it (its windows are hidden till then)
    if (a.k === 'banner') { m.intro = false; m.shownPhase = a.side; }      // the stage has opened; the phase on screen (audio.js: the phase music)
    const S = m.shown;
    const done = () => { m.cur = null; };
    if (G.anim(m, a)) { if (!busy(m)) syncShown(m); return; }        // [genre:tempo] SKIP in the enemy phase; the objective / TIME UP banners
    const TIMING = T(m);                                              // [genre:tempo] every TIMING read below is the scaled one
    if (X.anim(m, a, TIMING)) { if (!busy(m)) syncShown(m); return; }  // [mapx:model]
    if (CXV.anim(m, a)) { if (!busy(m)) syncShown(m); return; }         // [cx:model]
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
        S[a.unit].dir = F.dir(m.sim, m.sim.units.find((x) => x.id === a.unit));   // [fh:model] as it stood (the sim put its face back); 'down' without facing
        done(); break;
      }
      case 'duel': m.duel = { a: a.a, d: a.d }; done(); break;
      case 'solo': m.solo = a.unit; done(); break;
      case 'st': if (a.st >= 0) S[a.unit].st = a.st; done(); break;
      case 'endDuel': m.duel = null; done(); break;
      case 'bump': done(); break;                                       // (a step of an older queue: the strike replaced it)
      case 'strike': {
        // THE STRIKE (F160 / F161 / F82 / F162): the attacker lunges out toward the target over the first STRIKE_CONTACT of the step and connects on
        // contactFrame(L): the target blinks and its damage number rises (a miss: it sidesteps and MISS rises), a critical or super-effective hit shakes
        // the picture; the step ENDS there, so the hit sound and the HP drain start on the contact frame. The way back to the tile runs on (fxTick).
        // The curve is SAMPLED over the step's own length, so at every speed the lunge has an out, a contact and a way back (never cut off mid-air).
        // a.cut: the ROM move animation already played as a cut-in (anim.js, cutDone): straight to the contact.
        const sa = S[a.unit], sd = S[a.target], L = Math.max(2, TIMING.strike), C = contactFrame(L);
        if (!sa || !sd) { done(); break; }
        const dx = Math.sign(sd.x - sa.x), dy = Math.sign(sd.y - sa.y);
        // frame 0: the attacker turns to its target and stands (the page may start the ROM cut-in on it: anim.js, T.strikeNow)
        if (a.t === 0 && !a.cut) { sa.dir = Math.abs(sd.x - sa.x) >= Math.abs(sd.y - sa.y) ? (dx ? DIR_OF(dx, 0) : sa.dir) : DIR_OF(0, dy); sa.ox = 0; sa.oy = 0; m.focus = { x: sa.x, y: sa.y }; a.t = 1; break; }
        const horiz = sa.dir === 'left' || sa.dir === 'right', p = Math.min(1, a.t / C);
        if (a.cut) { sa.ox = 0; sa.oy = 0; }
        else if (a.smove) { sa.ox = 0; sa.oy = -Math.round(3 * Math.sin(Math.PI * p)); }        // a status move: a hop in place (it reaches the target by its effect)
        else { const off = Math.round(4 * (1 - (1 - p) * (1 - p))); sa.ox = horiz ? dx * off : 0; sa.oy = horiz ? 0 : dy * off; }
        m.focus = { x: sa.x, y: sa.y };
        if (a.t >= C || a.cut) {
          const back = Math.max(1, L - C);
          if (!a.smove) {
            sa.ret = back;
            if (a.hit) {
              sd.flash = TIMING.flash;
              sd.pop = { text: String(a.dmg | 0), kind: a.crit ? 'crit' : a.eff > 0x1000 ? 'super' : a.eff < 0x1000 && a.eff > 0 ? 'weak' : a.eff === 0 ? 'immune' : 'dmg', t: 0 };
              if (a.crit || a.eff > 0x1000) m.shake = TIMING.shake;
            } else {
              sd.dodge = { t: 0, n: TIMING.flash, dx: horiz ? 0 : 1, dy: horiz ? 1 : 0 };
              sd.pop = { text: word('miss'), kind: 'miss', t: 0 };
            }
          } else { sa.oy = 0; }
          m.hitAt = { unit: a.target, from: a.unit, sid: a.sid, hit: !!a.hit, smove: !!a.smove };      // (sound) audio.js: the contact frame
          done(); break;
        }
        a.t++;
        break;
      }
      case 'sendout': {
        // the units of one side come out one after another, SENDOUT/2 frames apart: a ball opens (ball) or the wild Pokemon just appears, then a white
        // flash fades off it (the ROM's send-out silhouette); its cry and the ball-open sound play on that frame (audio.js)
        // a trainer's: the ROM ball drops onto the cell and opens (BALL frames), THEN the Pokemon comes out of it
        const gap = Math.max(1, TIMING.sendout >> 1), B = a.ball ? Math.max(2, TIMING.sendout >> 1) : 0;
        for (let i = 0; i < a.units.length; i++) {
          const sh = S[a.units[i]]; if (!sh) continue;
          const at = i * gap;
          if (B && a.t === at) sh.ball = { t: 0, n: B };
          if (a.t === at + B) { sh.visible = true; sh.flash = TIMING.sendout; sh.flashKind = 'out'; }
        }
        // the camera watches the side come out: centred on the middle of its units (not the cursor, which would send the foes out off screen)
        if (a.t === 0) {
          const ps = a.units.map((id) => S[id]).filter(Boolean).map((sh) => ({ x: Math.round(sh.x / CELL), y: Math.round(sh.y / CELL) }));
          if (ps.length) { const mx = Math.round((Math.min(...ps.map((p) => p.x)) + Math.max(...ps.map((p) => p.x))) / 2), my = Math.round((Math.min(...ps.map((p) => p.y)) + Math.max(...ps.map((p) => p.y))) / 2); m.look = my * W + mx; }
        }
        a.t++;
        if (a.t >= (a.units.length - 1) * gap + B + TIMING.sendout) done();
        break;
      }
      case 'statfx': done(); break;                                      // (sound / animation only: audio.js, anim.js)
      case 'useItem': done(); break;                                     // (sound only)
      case 'msg': {
        // TYPED (F93): the lines appear letter by letter at the ROM's FAST text speed (a letter a frame at 1x, more at the faster speeds), then hold
        if (a.t === 0 && a.emote && S[a.emote]) {
          const sa = S[a.emote], sd = a.face && S[a.face];
          if (sd) { const dx = Math.sign(sd.x - sa.x), dy = Math.sign(sd.y - sa.y); sa.dir = Math.abs(sd.x - sa.x) >= Math.abs(sd.y - sa.y) ? (dx ? DIR_OF(dx, 0) : sa.dir) : DIR_OF(0, dy); }
        }
        if (a.emote && S[a.emote]) { S[a.emote].emote = { e: EMOTE_EXCLAIM, f: (a.t >> 3) & 1 }; m.focus = { x: S[a.emote].x, y: S[a.emote].y }; }
        a.t++;
        if (a.t >= typeEnd(a, TIMING) + TIMING.msgHold) { if (a.emote && S[a.emote]) S[a.emote].emote = null; done(); }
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
        // F87: the ROM's faint (system animations faintFoe / faintPlayer): the Pokemon SLIDES DOWN out of its place, cut at the line it stood on, while its
        // cry plays; FAINT_FLOOR frames at the least at any speed (tempo.js)
        const sh = S[a.unit];
        if (a.t === 0) { sh.st = FNT; sh.ox = 0; sh.oy = 0; sh.flash = 0; }           // the ROM's FNT icon in the window (screen.js), as the ROM's party menu marks a fainted Pokemon
        a.t++;
        const hold = Math.max(1, TIMING.faint >> 3);                                 // a beat before it drops
        sh.sink = Math.max(0, Math.min(32, Math.round(((a.t - hold) * 32) / Math.max(1, TIMING.faint - hold))));
        if (a.t >= TIMING.faint) { sh.visible = false; sh.sink = 0; done(); }
        break;
      }
      case 'clear': {
        // F83 / F33 / F90: the stage's end, held over the map. A win: the VICTORY banner with the ROM's own "You defeated X!" line under it (the victory
        // music starts on its first frame: audio.js). A loss: the map fades to black by the GBA's brightness decrease (screen.js BLDY) while the defeat
        // fanfare plays. A skips it (after the first quarter, so a press meant for the last message does not eat it).
        if (a.t === 0) { m.look = null; m.duel = null; m.solo = null; }
        a.t++;
        if (a.winner !== ME) m.fade = Math.min(FADE_MAX, Math.round((a.t * FADE_MAX) / Math.max(1, TIMING.clear >> 1)));
        if (a.t >= TIMING.clear) done();
        break;
      }
      case 'banner': {
        if (a.t === 0) m.look = null;
        if (a.t === 0 && a.side === ME) {
          const first = m.sim.units.find((u) => u.side === ME && u.alive && u.cell >= 0 /* [cx:model] not a carried one */);
          if (first) { m.cursor = first.cell; m.look = first.cell; }      // the camera CENTRES your lead unit while the banner shows (whole sprite in view)
          m.camFree = false;                                             // the new phase: the camera follows the cursor to the first unit again
        }
        a.t++;
        if (a.t >= TIMING.banner) { if (a.side === ME) m.look = null; done(); }
        break;
      }
      // [catch] begin -- the ball: BALL_FLY ticks of flight (an arc from the thrower to the target), then per shake a wobble, then the result:
      // caught = the ball stays shut and the Pokemon is gone; else the ball opens (its half-open ROM frame) and the Pokemon is back
      case 'ball': {
        const sa = S[a.unit], sd = S[a.target], C = CATCH_T, wob = Math.min(3, a.shakes);
        const fly = C.fly, end = a.blocked ? fly + C.block /* [ballblock] */ : fly + C.drop + wob * C.wobble + C.settle;
        if (a.t === 0) sa.dir = Math.abs(sd.x - sa.x) >= Math.abs(sd.y - sa.y) ? DIR_OF(Math.sign(sd.x - sa.x), 0) : DIR_OF(0, Math.sign(sd.y - sa.y));
        const t = a.t;
        if (a.blocked && t >= fly) {
          // [ballblock] the ROM's TrainerBallBlock2: off the Pokemon the ball falls away, 6.5 px a frame back toward the thrower and 8 px a frame down; the
          // Pokemon never goes into it
          const k = t - fly + 1, back = Math.sign(sa.x - sd.x) || -1;
          m.ball = { ball: a.ball, frame: 0, x: Math.round(sd.x + back * 6.5 * k), y: sd.y - 6 + 8 * k };
          if (t === fly) m.ball.sfx = 'se_ball_block';                         // the ROM's BallThrowTrainerBlock: SE_M_DOUBLE_SLAP at the target
        } else if (t < fly) {
          const f = (t + 1) / fly;
          m.ball = { ball: a.ball, frame: 0, x: Math.round(sa.x + (sd.x - sa.x) * f), y: Math.round(sa.y + (sd.y - sa.y) * f - 24 * 4 * f * (1 - f)) - 6 };
          if (t === 0) m.ball.sfx = 'se_ball_throw';
        } else {
          if (t === fly && !a.blocked) sd.visible = false;                       // the Pokemon is drawn into the ball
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
        if (a.t >= end) { m.ball = null; if (a.caught && !a.blocked) sd.visible = false; else sd.visible = true; done(); }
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
  const BLOCKED = Object.freeze({ type: 'blocked' });             // a refused choice: the page plays the ROM's error buzz (se_error, SE_FAILURE)
  function actionRows(m) {
    const u = unitById(m.sim, m.sel.unit);
    const rows = [{ id: 'fight', label: word('fight'), disabled: !canFight(m.sim, u) }, { id: 'status', label: word('status'), disabled: false }, { id: 'wait', label: word('wait'), disabled: false }];
    if (m.sim.bag) rows.splice(2, 0, { id: 'item', label: word('item'), disabled: !itemRows(m).some((r) => !r.disabled || r.ball /* [ballblock] the balls are always listed */) });   // (items track) ITEM: a bag medicine
    // [catch] THROW (the rule feature 'catch', a stage with a bag): greyed with no ball in the bag or no wild Pokemon 1..2 cells away
    if (m.sim.bag && featOn(m.sim, 'catch')) rows.splice(rows.findIndex((r) => r.id === 'item') + 1, 0, { id: 'throw', label: word('cThrow'), disabled: !canThrow(m, u) });   // [ballblock] canThrow
    return CXV.rows(m, u, rows);                                      // [cx:model] RESCUE / DROP
  }
  /** The action menu's first cursor: FIGHT when it can; a unit that MOVED and cannot fight: WAIT (Fire Emblem's); a unit that has not moved and cannot
   *  fight: STATUS -- so an A mashed through a text box can never spend a unit that was not even moved (the owner lost turn 1 that way). */
  function actionDefault(m) {
    const rows = actionRows(m), u = unitById(m.sim, m.sel.unit);
    const id = !rows[0].disabled ? 'fight' : (m.sel.moved || u.moved) ? 'wait' : 'status';
    return Math.max(0, rows.findIndex((r) => r.id === id));
  }
  /** The next row up / down that can be chosen (a greyed row is skipped, as Fire Emblem lists only what can be used); wraps. */
  function stepRow(rows, cur, dir) {
    const n = rows.length;
    for (let k = 1; k <= n; k++) { const i = (((cur + dir * k) % n) + n) % n; if (!rows[i].disabled) return i; }
    return cur;
  }
  // [catch] begin -- the bag's Poke Balls (combat.ball: the ROM ball id), and the foes a throw can reach (wild or not: a trainer's blocks the ball)
  function ballRows(m) {
    const bag = m.sim.bag || {};
    return Object.keys(bag).map(Number).filter((id) => (bag[id] | 0) > 0 && combat.ball && combat.ball(id) >= 0).sort((a, b) => a - b)
      .map((id) => ({ id, label: env.itemName(id), count: bag[id] | 0, disabled: false }));
  }
  /** [ballblock] a ball can be thrown: one in the bag and a foe in reach a throw can be aimed at (a wild one; under 'ballblock' a trainer's too: the ROM
   *  lets a ball be used in a trainer battle and the trainer blocks it). THROW and the ball rows of the ITEM list share this. */
  function canThrow(m, u) { return ballRows(m).length > 0 && throwCells(m, u).some((c) => isWild(unitAt(m.sim, c)) || blockOn(m.sim)); }
  /** [ballblock] the bag's balls as rows of the ITEM list, after its medicines (the ROM bag's POKe BALLS pocket comes after its ITEMS pocket); one chosen
   *  goes to the same aim as THROW. */
  function ballItemRows(m) {
    if (!m.sim.bag || !featOn(m.sim, 'catch')) return [];
    const u = unitById(m.sim, m.sel.unit), off = !canThrow(m, u);
    return ballRows(m).map((r) => ({ ...r, ball: true, disabled: off }));
  }
  function throwCells(m, u) { const hid = X.hidden(m); return m.sim.units.filter((x) => x.alive && x.side !== u.side && x.cell >= 0 && !hid.has(x.id) /* [mapx:model] a foe you cannot see */ && inThrowRange(u.cell, x.cell, W)).map((x) => x.cell).sort((a, b) => a - b); }
  function chooseBall(m, r, from) {
    if (!r || r.disabled) return;
    const u = unitById(m.sim, m.sel.unit), cells = throwCells(m, u);
    if (!cells.length) return;
    const first = Math.max(0, cells.findIndex((c) => isWild(unitAt(m.sim, c))));
    m.target = { ball: r.id, cells, i: first, back: m.menu ? m.menu.cursor : 0, top: m.menu ? m.menu.top | 0 : 0, from: from || 'balls' /* [ballblock] the ITEM list or the THROW list (and where its list was scrolled) */ };
    m.cursor = cells[first]; m.mode = 'throwTarget'; m.menu = null;
  }
  /** A at the aimed foe: a wild one is thrown at (the sim's THROW); a trainer's blocks the ball (the ROM's lines; nothing is spent: a site choice,
   *  canon Gen III spends it); a barred one (a starter family) cannot be thrown at. */
  function throwAt(m) {
    const u = unitById(m.sim, m.sel.unit), t = unitAt(m.sim, m.target.cells[m.target.i]);
    if (!t) return;
    if (!isWild(t)) {
      // [ballblock] the ROM: the ball is spent, the trainer blocks it, the turn is over (the sim's THROW under 'ballblock'); a battle saved without it: the lines only
      if (blockOn(m.sim)) { apply(m, { t: 'throw', unit: u.id, item: m.target.ball, target: t.id }); afterAct(m); return; }
      m.queue.push(...msgSteps(catchLine('blocked', '')), ...msgSteps(catchLine('thief', ''))); return;
    }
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
    if (featOn(m.sim, 'items3')) return [...itemRows3(m), ...ballItemRows(m)];          // [items3] [ballblock] the balls after the medicines
    const u = unitById(m.sim, m.sel.unit), bag = m.sim.bag || {};
    return [...Object.keys(bag).map(Number).filter((id) => (bag[id] | 0) > 0 && combat.medicine && combat.medicine(id) > 0).sort((a, b) => a - b)
      .map((id) => ({ id, label: env.itemName(id), count: bag[id] | 0, disabled: u.hp >= u.maxHp })), ...ballItemRows(m)];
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
    return t.moves.filter((mv) => !mv.struggle).map((mv, k) => ({ id: k, label: env.moveName(mv.id), count: 0, countText: word('count', { a: mv.pp, b: mv.maxPp }), disabled: !(mv.pp < mv.maxPp) }));   // [t5-fix] Struggle is not a move it knows (it is last: k stays its index)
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
    return u.moves.filter((mv) => !mv.struggle).map((mv, k) => ({ id: k, label: env.moveName(mv.id), disabled: !hasTargets(m.sim, u, k, u.cell), pp: mv.pp, maxPp: mv.maxPp, kind: mv.kind }));   // [t5] (Struggle: FIGHT uses it directly; it is last, so k is its index)
  }
  /** A cell's top-left on the picture. */
  const screenOf = (m, cell) => { const p = xy(cell); return { x: p.x * CELL - m.cam.x, y: p.y * CELL - m.cam.y }; };
  /** How many of `cells` a window (its interior g, height h, the ROM ring 6 px around it) would cover: a unit's cell and the 16 px of sprite above it. */
  function covered(m, g, h, cells) {
    const x0 = g.x - 6, y0 = g.y - 6, x1 = g.x + g.w + 6, y1 = g.y + h + 6;
    let n = 0;
    for (const c of cells) { if (c < 0) continue; const s = screenOf(m, c); if (s.x + CELL > x0 && s.x < x1 && s.y + CELL > y0 && s.y - CELL < y1) n++; }
    return n;
  }
  const liveCells = (m) => m.sim.units.filter((u) => u.alive).map((u) => u.cell);
  /** A side menu for `cell`: on the half of the picture away from it (Fire Emblem's), unless that covers more units than the other side would. */
  function sideMenu(m, cell, n) {
    const first = screenOf(m, cell).x >= VIEW_W / 2 ? GEOM.actionL : GEOM.actionR, other = first === GEOM.actionL ? GEOM.actionR : GEOM.actionL;
    const h = n * 16, cells = liveCells(m);
    return covered(m, other, h, [cell]) === 0 && covered(m, other, h, cells) < covered(m, first, h, cells) ? other : first;
  }
  function actionGeom(m) { return sideMenu(m, unitById(m.sim, m.sel.unit).cell, actionRows(m).length); }
  function mapMenuGeom(m) { return sideMenu(m, m.cursor, mapMenuRows(m).length); }
  /** [ballblock] the ITEM list shows LIST_ROWS rows; a longer bag scrolls with the cursor (the ROM bag's {UP} / {DOWN} arrows say so). listTop = the
   *  first row on the picture: the menu's last top (menu.top), moved just enough to keep the cursor on the picture. */
  const LIST_ROWS = 4;
  const listTop = (menu, n) => { const cur = menu ? menu.cursor | 0 : 0, t = menu ? menu.top | 0 : 0; return Math.max(0, Math.min(n - LIST_ROWS, Math.min(cur, Math.max(cur - (LIST_ROWS - 1), t)))); };
  /** [ballblock] a tap on a scrolling list: the {UP} / {DOWN} arrow above / below the rows moves the cursor one row; a row on the picture is its index
   *  plus the list's top. -> true when the tap was the list's */
  function listPick(m, g, rows, ev, click, fx, choose) {
    const n = rows.length, top = listTop(m.menu, n), p = g.pitch || 16, shown = Math.min(LIST_ROWS, n);
    const inX = Math.abs(ev.x - (g.x + g.w / 2)) <= 16;     // the arrows sit on the window's frame, centred (screen.js drawItems): a tap on one scrolls
    // the arrows scroll the list one row (the cursor stays on the row it was on while that row is on the picture); their targets stay on the picture
    // whichever half the window is in (the top one starts at y 8, the bottom one ends at y 154)
    if (inX && top > 0 && ev.y >= g.y - 9 && ev.y < g.y + 3) { if (click) { m.menu.top = top - 1; m.menu.cursor = Math.min(m.menu.cursor, top - 1 + LIST_ROWS - 1); } return true; }
    if (inX && top + LIST_ROWS < n && ev.y >= g.y + shown * p - 7 && ev.y < g.y + shown * p + 5) { if (click) { m.menu.top = top + 1; m.menu.cursor = Math.max(m.menu.cursor, top + 1); } return true; }
    const i = rowAt(g, shown, ev.x, ev.y);
    if (i < 0) return false;
    const k = top + i;
    m.menu.cursor = k; m.menu.top = top;
    if (click) { if (rows[k].disabled) fx.push(BLOCKED); else choose(rows[k], k); }
    return true;
  }
  /** [uiclear] The move / item list: the half away from the selected unit -- unless that half's list (its detail pane and the tab under or over
   *  it included: place.js listRects) still covers the unit and the other half's does not (place.js rule b). */
  function movesGeom(m) {
    const u = unitById(m.sim, m.sel.unit), s = screenOf(m, u.cell), first = s.y >= VIEW_H / 2 ? GEOM.movesTop : GEOM.moves, other = first === GEOM.moves ? GEOM.movesTop : GEOM.moves;
    const keep = [{ x: s.x, y: s.y - CELL, w: CELL, h: 2 * CELL }], tab = m.mode === 'moves';
    const c = choose([first, other].map((g) => ({ rects: listRects(g, tab), set: g })), [], keep, []) || (tab && choose([first, other].map((g) => ({ rects: listRects(g, false), set: { ...g, noTab: true } })), [], keep, []));
    return c ? c.set : first;                                          // noTab: the who-chooses tab would cover the unit itself (it is lit on the map)
  }
  /** The forecast window: 70 px tall, plus one 11-px row per unit a spread move hits (and a FRIENDLY FIRE row when one is yours). It goes to the
   *  half of the screen that leaves the TARGET's sprite (then the attacker's) uncovered; on a tie, the old rule (attacker low -> window on top). */
  function forecastGeom(m) {
    const s = m.sim, u = unitById(s, m.sel.unit);
    const tc = m.target ? m.target.cells[m.target.i] : u.cell;
    const tids = m.target ? targetsOf(s, u.id, m.target.move, u.cell, tc) : [];
    const rows = tids.length > 1 ? tids.length + (tids.some((id) => unitById(s, id).side === ME) ? 1 : 0) : 0;
    // (the full merge) a long list (the story's Lance: a spread move on 5 foes) at pitch 11 leaves no room for FIGHT / BACK at the far edge (24 px):
    // its rows close up to 10 (the small font is 8 px tall) when 11 would not leave it
    const listPitch = rows && GEOM.forecastTop.h + rows * 11 > VIEW_H - 8 - 30 ? 10 : 11;
    const h = GEOM.forecastTop.h + rows * listPitch;
    const su = screenOf(m, u.cell), st = screenOf(m, tc);
    const topEnd = GEOM.forecastTop.y + h + 6, botStart = VIEW_H - 8 - h - 6;
    const covers = (top, p) => (top ? p.y - 16 < topEnd : p.y + CELL > botStart) ? 1 : 0;     // a 32x32 follower: its cell plus 16 px above
    const score = (top) => covers(top, st) * 2 + covers(top, su);
    const top0 = score(true) !== score(false) ? score(true) < score(false) : su.y >= 72;
    // [uiclear] FIGHT / BACK (and the 1/3 box between them): the picture's far edge on the forecast's own side, centred, else shifted left or right,
    // else right beside the forecast window -- the first row that covers neither the target, the attacker nor a unit the aim hits (place.js rule b)
    // (the target's and the attacker's whole follower width, and the cursor with its arrow over the target's head)
    const rectOf = (c) => { const p = screenOf(m, c); return { x: p.x - 6, y: p.y - CELL, w: CELL + 12, h: 2 * CELL }; };
    const aim = [tc, ...tids.map((id) => unitById(s, id).cell)].filter((c) => c >= 0).map(rectOf), keep = [...aim, rectOf(u.cell)];
    { const p = screenOf(m, m.cursor), t0 = p.y - (unitAt(s, m.cursor) ? 30 : 16) - 1; keep.push({ x: p.x - 4, y: t0, w: CELL + 8, h: p.y + CELL + 4 - t0 }); }
    const rowW = 2 * GEOM.chipW + 32, colW = GEOM.chipW + 30, colH = 2 * GEOM.chipH + 4;
    const chipsFor = (top) => {
      const y = top ? GEOM.forecastTop.y : VIEW_H - 8 - h;
      const far = top ? VIEW_H - 4 - GEOM.chipH : 4, near = top ? y + h + 18 : y - 26;
      const cands = []; for (const cy of [far, near]) for (const x0 of [120 - rowW / 2, 8, VIEW_W - 8 - rowW]) cands.push({ rects: [{ x: x0, y: cy - 4, w: rowW, h: GEOM.chipH + 8 }], set: { x0, y: cy } });
      // then any row between the forecast and the far edge, then FIGHT over BACK in a column anywhere there (the 1/n box beside FIGHT)
      const lo = top ? y + h + 18 : 4, hi = top ? VIEW_H - 4 - GEOM.chipH : y - 26;
      for (let cy = lo; cy <= hi; cy += 4) for (let x0 = 8; x0 <= VIEW_W - 8 - rowW; x0 += 8) cands.push({ tier: 1, rects: [{ x: x0, y: cy - 4, w: rowW, h: GEOM.chipH + 8 }], set: { x0, y: cy } });
      for (let cy = lo; cy <= (top ? VIEW_H - 4 - colH : y - 10 - colH); cy += 4) for (let x0 = 8; x0 <= VIEW_W - 8 - colW; x0 += 8) cands.push({ tier: 2, rects: [{ x: x0, y: cy - 4, w: colW, h: colH + 8 }], set: { x0, y: cy, col: true } });
      const fw = [{ rects: [{ x: GEOM.forecastTop.x - 6, y: y - 6, w: GEOM.forecastTop.w + 12, h: h + 12 }] }];
      return { y, c: choose(cands, fw, keep, []), relaxed: () => choose(cands, fw, keep, [], 1) || cands[0] };
    };
    // the forecast's own side first; when no place there leaves FIGHT / BACK clear of the units, the other side if one there does
    let top = top0, g = chipsFor(top);
    if (!g.c) { const o = chipsFor(!top0); if (o.c) { top = !top0; g = o; } }
    const y = g.y, c = g.c || g.relaxed();                            // (none clear on either side: the least of them covered)
    return { x: GEOM.forecastTop.x, y, w: GEOM.forecastTop.w, h, top, chipX: c.set.x0, chipY: c.set.y, chipCol: !!c.set.col, listPitch };
  }
  /** [uiclear:listcam] THE MAP MOVES, THE LIST DOES NOT GO SEE-THROUGH. The lists the input reads (moves / items / balls, the forecast, the catch
   *  forecast) have two places, top and bottom, each nearly the picture's width. When the selected unit and its target stand where both places cover
   *  one of them, the camera slides instead (Fire Emblem's map scrolls under its windows): the nearest camera to `goal` from which the list, placed by
   *  its own rule at that camera, covers neither unit nor the cursor, and both stay on the picture. None (a map too small to move): `goal`, and the
   *  list stays see-through as before. The picture only: the camera is not part of the sim, so no replay or hash changes. */
  function listCam(m, goal) {
    const LIST = ['moves', 'items', 'balls', 'itemTarget', 'itemMove', 'forecast', 'target', 'throwTarget'];
    if (!m.sel || !LIST.includes(m.mode) || !m.sim) return goal;
    const s = m.sim, u = unitById(s, m.sel.unit); if (!u) return goal;
    const fc = m.mode === 'forecast' || m.mode === 'target' || m.mode === 'throwTarget';
    if (fc && !m.target) return goal;
    const cells = [u.cell]; if (fc) cells.push(m.target.cells[m.target.i]);
    const clearAt = (cam) => {
      const mm = { ...m, cam };
      const keep = cells.map((c) => { const p = screenOf(mm, c); return { x: p.x, y: p.y - CELL, w: CELL, h: 2 * CELL }; });
      { const p = screenOf(mm, m.cursor), t0 = p.y - (unitAt(s, m.cursor) ? 30 : 16) - 1; keep.push({ x: p.x - 4, y: t0, w: 24, h: p.y + 20 - t0 }); }
      if (!keep.every((r) => r.x >= 0 && r.x + r.w <= VIEW_W && r.y >= 0 && r.y + r.h <= VIEW_H)) return false;
      let rects;
      if (fc) { const g = forecastGeom(mm); rects = [{ x: g.x - 6, y: g.y - 6, w: g.w + 12, h: g.h + 12 }, ...forecastChips(g)]; }
      else { const g = movesGeom(mm); rects = listRects(g, m.mode === 'moves' && !g.noTab); }
      return !rects.some((r) => keep.some((q) => r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.h && q.y < r.y + r.h));
    };
    try {
      if (clearAt(goal)) return goal;
      const offs = [];
      for (let dx = -112; dx <= 112; dx += 16) for (let dy = -96; dy <= 96; dy += 16) offs.push([dx, dy]);
      offs.sort((p, q) => Math.abs(p[0]) + Math.abs(p[1]) - (Math.abs(q[0]) + Math.abs(q[1])) || Math.abs(p[1]) - Math.abs(q[1]));
      const seen = new Set();
      for (const [dx, dy] of offs) {
        const cam = clamp({ x: goal.x + dx, y: goal.y + dy }, W, H), k = cam.x + ',' + cam.y;
        if (seen.has(k)) continue; seen.add(k);
        if (clearAt(cam)) return cam;
      }
    } catch (_e) { /* a list with nothing to place: the camera as it was */ }
    return goal;
  }
  // FIGHT / BACK sit at the picture's far edge on the forecast's own side (bottom edge under a top forecast, top edge over a bottom one): the
  // forecast is placed away from the attacker, so the chips are too, and they never sit on the two units between them
  function forecastChips(g) {
    const y = Number.isFinite(g.chipY) ? g.chipY : g.top ? VIEW_H - 4 - GEOM.chipH : 4, x0 = Number.isFinite(g.chipX) ? g.chipX : 120 - 16 - GEOM.chipW;
    if (g.chipCol) return [{ id: 'fight', x: x0, y, w: GEOM.chipW, h: GEOM.chipH }, { id: 'back', x: x0, y: y + GEOM.chipH + 4, w: GEOM.chipW, h: GEOM.chipH }];   // [uiclear] a column: BACK under FIGHT
    return [{ id: 'fight', x: x0, y, w: GEOM.chipW, h: GEOM.chipH }, { id: 'back', x: x0 + GEOM.chipW + 32, y, w: GEOM.chipW, h: GEOM.chipH }];   // (32 px apart: the 1/3 move-choice box sits between them)
  }
  /** Between FIGHT and BACK: which of the moves that reach this unit is shown ("1/3"); a tap on it (or L / R) tries the next. */
  function choiceBox(g) { const c = forecastChips(g)[0]; return { x: c.x + GEOM.chipW + 2, y: c.y, w: 28, h: GEOM.chipH }; }
  function rowAt(g, n, x, y) {
    const p = g.pitch || 16;
    if (x < g.x - 6 || x >= g.x + g.w + 6 || y < g.y - 3 || y >= g.y + n * p + 3) return -1;      // the whole row, frame to frame, is the target
    return Math.max(0, Math.min(n - 1, Math.floor((y - g.y) / p)));
  }
  const inBox = (x, y, bx, by, bw, bh) => x >= bx && x < bx + bw && y >= by && y < by + bh;
  /** Is (x, y) on one of the open menu's own windows (the rows, the move list's info box, the reason box)? */
  function onMenu(m, g, n, x, y) {
    if (inBox(x, y, g.x - 6, g.y - 6, g.w + 12, n * (g.pitch || 16) + 12)) return true;
    if ((m.mode === 'moves' || m.mode === 'items') && inBox(x, y, g.x + 134 - 6, g.y - 6, 90 + 12, g.h + 12)) return true;
    const w = menuWhy(m, g);
    return !!(w && inBox(x, y, w.x - 6, w.y - 6, GEOM.why.w + 12, GEOM.why.h + 12));
  }
  /** Why a row cannot be chosen, in a small window beside the menu at that row (FIGHT with no foe in reach: always; another row: after it was refused). */
  function menuWhy(m, g) {
    if (m.mode !== 'action' && m.mode !== 'mapmenu') return null;
    let lines = null, row = 0;
    if (m.mode === 'action') {
      const u = unitById(m.sim, m.sel.unit), rows = actionRows(m);
      if (rows[0].disabled) { const r = reachWord(u); lines = r ? [word('noTarget'), r] : [word('noTarget')]; row = 0; }
    }
    if (m.menu && m.menu.why) { lines = m.menu.why.lines; row = m.menu.why.row; }
    if (!lines) return null;
    const x = g.x < VIEW_W / 2 ? g.x + g.w + 14 : g.x - 14 - GEOM.why.w;
    return { x, y: Math.min(VIEW_H - 8 - GEOM.why.h, g.y + row * (g.pitch || 16)), w: GEOM.why.w, h: GEOM.why.h, lines };
  }
  /** A greyed row was chosen: say why beside it (the FIGHT reason is always shown, so only the others need this). */
  function refuseRow(m, r, i) {
    let lines = null;
    if (r.id === 'gxRewind') lines = G.rewindWhy(m);
    else if (r.id === 'item') { const rs = itemRows(m), med = rs.filter((x) => !x.ball); lines = [word('item'), med.length ? word('txHpFull') : rs.length ? word('cNoCatch') : word('txNoMedicine')]; }   // full HP, no foe a ball can reach [ballblock], or nothing in the bag
    // [teach] THROW greyed: no ball in the bag, no wild Pokemon on this map (a trainer's cannot be caught; under [ballblock] a trainer's may still be
    // thrown at, to be blocked), or none 1..2 cells from the unit
    else if (r.id === 'throw') lines = [word('cThrow'), !ballRows(m).length ? word('cNoBall') : !blockOn(m.sim) && !m.sim.units.some((x) => x.alive && x.cell >= 0 && isWild(x)) ? word('cNoWild') : word('cTooFar')];
    if (lines) m.menu.why = { lines, row: i };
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
      if (u.acted) { const stops = reach(m.sim, u.id).stops; m.sel = { unit: u.id, stops, strike: [], moved: false, canto: true }; m.mode = 'select'; return 'select'; }   // (act, then move: the MOV it kept)
      if (u.moved) { m.sel = { unit: u.id, stops: [u.cell], strike: strikeArea(m.sim, u, [u.cell]), moved: true }; m.mode = 'action'; m.menu = { cursor: actionDefault(m) }; return 'select'; }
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
    if (u.acted) { apply(m, cell !== u.cell ? { t: 'move', unit: u.id, to: cell } : { t: 'wait', unit: u.id }); afterAct(m); return true; }   // (the move after acting ends the unit; its own cell = WAIT)
    if (cell !== u.cell) { apply(m, { t: 'move', unit: u.id, to: cell }); m.sel.moved = true; }
    m.mode = 'action'; m.menu = { cursor: actionDefault(m) };
    return true;
  }
  /** FE direct attack: a foe tapped (or A on it) while a unit is selected and not yet moved -> the cheapest stop (the unit's own cell first, then path
   *  cost, then the lower cell) from which a damaging move reaches it (else any move), the move there, and the forecast of the move worth the most
   *  against it (expected damage: the forecast's mean times its hit chance; a status move only when no damaging move reaches). In the forecast L / R
   *  try the other moves that reach it; B (or BACK) goes straight back to the unit chosen where it began, in ONE step. false: nothing reaches it. */
  function directAttack(m, cell) {
    const foe = unitAt(m.sim, cell);
    if (!foe || foe.side === ME || !m.sel || m.sel.moved) return false;
    const u = unitById(m.sim, m.sel.unit), r = reach(m.sim, u.id);
    const stops = m.sel.stops.slice().sort((a, b) => (a === u.cell ? -1 : b === u.cell ? 1 : r.cost[a] - r.cost[b] || a - b));
    const later = (mv) => !!(mv && (mv.chg || mv.rch));               // [cx:model] a charge / recharge move only when nothing else reaches
    const reachesFrom = (stop, kinds, now) => u.moves.some((mv, k) => mv && kinds.indexOf(mv.kind) >= 0 && mv.pp > 0 && (!now || !later(mv)) && shapeCells(m.sim, u.id, k, stop).some((c) => targetsOf(m.sim, u.id, k, stop, c).indexOf(foe.id) >= 0));
    let stop;
    for (const now of [true, false]) {                                // [cx:model] (now: no charge / recharge move)
      if (stop === undefined) stop = stops.find((st) => reachesFrom(st, ['damage'], now));
      if (stop === undefined) stop = stops.find((st) => reachesFrom(st, ['damage', 'status', 'foeStat'], now));
    }
    if (stop === undefined) return false;
    confirmStop(m, stop);
    const u2 = unitById(m.sim, u.id);
    let best = null;
    for (const o of movesOnto(m.sim, u2, foe.id, foe.cell)) {
      const dmg = u2.moves[o.k].kind === 'damage', w = dmg ? worth(m.sim, u2, o.k, o.tc) : -1, now = !later(u2.moves[o.k]);   // [cx:model] (now)
      if (!best || (now && !best.now) || (now === best.now && ((dmg && !best.dmg) || (dmg === best.dmg && w > best.w)))) best = { ...o, dmg, w, now };
    }
    if (!best || !chooseMove(m, best.k)) return true;
    m.target.i = Math.max(0, m.target.cells.indexOf(best.tc));
    m.target.direct = true;
    confirmTarget(m, m.target.cells[m.target.i]);
    return true;
  }
  /** The unit STATUS screen (Fire Emblem / Final Fantasy Tactics): full stats, stages, MOV and moves of any unit; A or B (or a tap) returns. */
  function openStatus(m, id) { m.status = { unit: id, back: m.mode, menu: m.menu, page: 0, mv: 0 }; m.mode = 'status'; }
  /** STATUS has three pages (stats / ability, nature + EXP / moves): LEFT / RIGHT or L / R turn them; UP / DOWN pick a move on the moves page. */
  function statusPage(m, d) { const st = m.status; st.page = (((st.page | 0) + d) % STATUS_PAGES + STATUS_PAGES) % STATUS_PAGES; }
  function closeStatus(m) { const st = m.status; m.status = null; m.mode = st ? st.back : 'free'; m.menu = st ? st.menu : null; }
  function chooseAction(m, id, fx) {
    if (CXV.choose(m, id)) return;                                    // [cx:model]
    const u = unitById(m.sim, m.sel.unit);
    if (id === 'wait') { if (F.wait(m, u)) return; /* [fh:model] FFT's facing select */ apply(m, { t: 'wait', unit: u.id }); afterAct(m); return; }
    if (id === 'status') { openStatus(m, u.id); return; }
    if (id === 'item') { const rows = itemRows(m); if (!rows.some((r) => !r.disabled || r.ball /* [ballblock] */)) { if (fx) fx.push(BLOCKED); return; } m.mode = 'items'; m.menu = { cursor: Math.max(0, rows.findIndex((r) => !r.disabled)) }; return; }
    if (id === 'throw') { if (!ballRows(m).length) { if (fx) fx.push(BLOCKED); return; } m.mode = 'balls'; m.menu = { cursor: 0 }; return; }   // [catch]
    if (id === 'fight') {
      if (!canFight(m.sim, u)) { if (fx) fx.push(BLOCKED); return; }
      const sk = u.moves.findIndex((mv) => mv.struggle);         // [t5] no PP left: FIGHT is Struggle, as in the games (no move list)
      if (sk >= 0) { if (!chooseMove(m, sk) && fx) fx.push(BLOCKED); return; }
      m.mode = 'moves'; m.menu = { cursor: defaultMove(m, u) };
    }
  }
  /** A move chosen in the list -> where to aim it (a self move: straight to its forecast, the unit's own cell the only aim). Every move, a stat or
   *  status move too, ends at a forecast that needs one more A (FFT's "Execute?", FE's forecast): nothing fires from the list or from the aim. */
  function chooseMove(m, k) {
    const u = unitById(m.sim, m.sel.unit);
    if (!hasTargets(m.sim, u, k, u.cell)) return false;
    if (u.moves[k].kind === 'selfStat') { m.target = { move: k, cells: [u.cell], i: 0, self: true }; m.cursor = u.cell; m.mode = 'forecast'; m.menu = { cursor: 0 }; return true; }
    const cells = targetCells(m.sim, u, k);
    m.target = { move: k, cells, i: 0 };
    m.cursor = cells[0];
    m.mode = 'target';
    return true;
  }
  function confirmTarget(m, cell) {
    if (m.target.cells.indexOf(cell) < 0) return false;
    m.target.i = m.target.cells.indexOf(cell);
    m.cursor = cell;
    m.mode = 'forecast';
    m.menu = { cursor: 0 };
    return true;
  }
  /** In the forecast: the next (dir 1) or previous move that also reaches the unit aimed at (Fire Emblem: the weapon is changed IN the forecast). */
  function cycleMove(m, dir) {
    if (!m.target || m.target.self) return false;
    const s = m.sim, u = unitById(s, m.sel.unit), tc = m.target.cells[m.target.i];
    const tids = targetsOf(s, u.id, m.target.move, u.cell, tc), fid = tids.find((id) => unitById(s, id).side !== u.side) || tids[0];
    if (!fid) return false;
    const opts = movesOnto(s, u, fid, tc);
    if (opts.length < 2) return false;
    const at = Math.max(0, opts.findIndex((o) => o.k === m.target.move)), o = opts[(at + dir + opts.length) % opts.length];
    const cells = targetCells(s, u, o.k);
    m.target = { ...m.target, move: o.k, cells, i: Math.max(0, cells.indexOf(o.tc)) };
    m.cursor = m.target.cells[m.target.i];
    return true;
  }
  /** How many moves reach the unit the forecast is aimed at, and which of them this is (the forecast's "1/3"), or null when it is the only one. */
  function moveChoice(m) {
    if (!m.target || m.target.self) return null;
    const s = m.sim, u = unitById(s, m.sel.unit), tids = targetsOf(s, u.id, m.target.move, u.cell, m.target.cells[m.target.i]);
    const fid = tids.find((id) => unitById(s, id).side !== u.side) || tids[0];
    if (!fid) return null;
    const opts = movesOnto(s, u, fid, -1);
    return opts.length > 1 ? { a: Math.max(0, opts.findIndex((o) => o.k === m.target.move)) + 1, b: opts.length } : null;
  }
  function fight(m) {
    const u = unitById(m.sim, m.sel.unit);
    m.lastMove = { ...(m.lastMove || {}), [u.id]: m.target.move };
    apply(m, { t: 'fight', unit: u.id, move: m.target.move, target: m.target.cells[m.target.i] });
    afterAct(m);
  }
  function useRow(m, r, fx) { if (!r || r.disabled) { if (fx) fx.push(BLOCKED); return; } if (r.ball) { chooseBall(m, r, 'items'); return; } /* [ballblock] */ if (featOn(m.sim, 'items3')) { pickItem3(m, r); return; } /* [items3] */ apply(m, { t: 'item', unit: m.sel.unit, item: r.id }); afterAct(m); }
  function afterAct(m) {
    const id = m.sel && m.sel.unit;
    m.mode = 'free'; m.menu = null; m.target = null; m.camFree = false;
    const u = id ? unitById(m.sim, id) : null;
    if (u && u.alive) m.cursor = u.cell;
    m.sel = null;
    if (m.sim && !m.sim.over && m.sim.phase === ME) {
      // (rules version 3) a unit that acted and kept MOV: its reach opens at once (Fire Emblem's Canto prompt); A on its own cell, or B, = WAIT
      if (u && u.alive && u.acted && order.canAct(m.sim, u.id)) { m.sel = { unit: u.id, stops: reach(m.sim, u.id).stops, strike: [], moved: false, canto: true }; m.mode = 'select'; m.cursor = u.cell; return; }
      const nx = nextReady(m, id, 1); if (nx) m.cursor = nx.cell;
    }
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
  /** Back to the unit chosen, with its reach, where it began (the move undone): the action menu's B, and a direct attack's forecast B. */
  function backToUnit(m) {
    const u = unitById(m.sim, m.sel.unit);
    if (u.moved && u.amb) { m.target = null; m.mode = 'action'; m.menu = { cursor: actionDefault(m) }; return true; }   // [mapx:model] an ambushed unit stays where the foe stopped it
    if (u.moved) apply(m, { t: 'cancel', unit: u.id });
    const u2 = unitById(m.sim, m.sel.unit);
    const stops = reach(m.sim, u2.id).stops;
    m.sel = { unit: u2.id, stops, strike: strikeArea(m.sim, u2, stops), moved: false };
    m.cursor = u2.cell; m.menu = null; m.target = null; m.mode = 'select';
    return true;
  }
  function back(m) {
    switch (m.mode) {
      case 'select': {
        const u = unitById(m.sim, m.sel.unit);
        if (m.sel.canto && u.acted) { apply(m, { t: 'wait', unit: u.id }); afterAct(m); return true; }   // (B after acting: stay, WAIT)
        m.cursor = u.cell; m.sel = null; m.mode = 'free'; return true;
      }
      case 'peek': m.peek = null; m.mode = 'free'; return true;
      case 'mapmenu': m.menu = null; m.mode = 'free'; return true;
      case 'action': return backToUnit(m);
      case 'moves': m.mode = 'action'; m.menu = { cursor: 0 }; return true;
      case 'items': m.mode = 'action'; m.menu = { cursor: actionRows(m).findIndex((r) => r.id === 'item') }; return true;
      case 'balls': m.mode = 'action'; m.menu = { cursor: actionRows(m).findIndex((r) => r.id === 'throw') }; return true;   // [catch]
      case 'throwTarget': { const u = unitById(m.sim, m.sel.unit); m.cursor = u.cell; m.mode = m.target.from === 'items' ? 'items' /* [ballblock] */ : 'balls'; m.menu = { cursor: m.target.back | 0, top: m.target.top | 0 }; m.target = null; return true; }   // [catch]
      case 'itemTarget': { const it = m.itemSel ? m.itemSel.item : 0; m.itemSel = null; m.mode = 'items'; m.menu = { cursor: Math.max(0, itemRows(m).findIndex((r) => r.id === it)) }; return true; }   // [items3]
      case 'itemMove': { if (m.itemSel.targets.length > 1) { m.mode = 'itemTarget'; m.menu = { cursor: Math.max(0, m.itemSel.targets.indexOf(m.itemSel.target)) }; m.itemSel.target = null; } else { const it = m.itemSel.item; m.itemSel = null; m.mode = 'items'; m.menu = { cursor: Math.max(0, itemRows(m).findIndex((r) => r.id === it)) }; } return true; }   // [items3]
      case 'target': { const u = unitById(m.sim, m.sel.unit); m.cursor = u.cell; m.mode = 'moves'; m.menu = { cursor: m.target.move }; m.target = null; return true; }
      case 'forecast':
        if (m.target.direct) return backToUnit(m);                                     // a tapped foe: one step back to the unit, not through screens never seen
        if (m.target.self) { const u = unitById(m.sim, m.sel.unit); m.cursor = u.cell; m.mode = 'moves'; m.menu = { cursor: m.target.move }; m.target = null; return true; }
        m.mode = 'target'; m.cursor = m.target.cells[m.target.i]; m.menu = null; return true;
      case 'cxPick': return CXV.back(m);                              // [cx:model]
      default: return false;
    }
  }
  function endTurn(m) { m.menu = null; m.mode = 'free'; apply(m, { t: 'end' }); }

  /* ------------------------------------------------------------------------------------------------ input */
  /** the stage's opening at once: every unit out, the camera back, the queue from the first banner on */
  function skipIntro(m) {
    for (const u of m.sim.units) if (u.alive && m.shown[u.id]) { m.shown[u.id].visible = true; m.shown[u.id].ball = null; m.shown[u.id].flash = 0; }
    const k = m.queue.findIndex((x) => x.k === 'banner');
    if (!(m.cur && m.cur.k === 'banner')) { m.cur = null; m.queue = k >= 0 ? m.queue.slice(k) : []; }
    m.look = null;
  }
  function skipAnim(m) {
    const a = m.cur || m.queue[0];
    if (!a) return false;
    // a typed message: the first press shows the whole line, the next moves on (as the ROM's text printer). The press that closes the LAST box locks
    // A for a moment: a mashed A ends the text, never falls through into a menu (Pokemon's text boxes eat it)
    const lockIfLast = () => { if (!m.queue.length) m.lockUntil = (m.tick + LOCK_AFTER_TEXT) >>> 0; };
    if (a.k === 'msg') { if (!m.cur) m.cur = m.queue.shift(); const e = typeEnd(m.cur, T(m)), closing = m.cur.t >= e; m.cur.t = closing ? e + T(m).msgHold : e; if (closing) lockIfLast(); return true; }
    if (a.k === 'clear') { if (m.cur === a && a.t >= (T(m).clear >> 2)) { a.t = T(m).clear; if (a.winner !== ME) m.fade = FADE_MAX; } return true; }
    if (a.k === 'sendout') { if (!m.cur) m.cur = m.queue.shift(); const g = Math.max(1, T(m).sendout >> 1), B = m.cur.ball ? Math.max(2, T(m).sendout >> 1) : 0; for (const id of m.cur.units) if (m.shown[id]) { m.shown[id].visible = true; m.shown[id].ball = null; } m.cur.t = (m.cur.units.length - 1) * g + B + T(m).sendout; return true; }
    if (a.k === 'banner' || a.k === 'gxObjective') { if (!m.cur) m.cur = m.queue.shift(); m.cur.t = T(m).banner; lockIfLast(); return true; }   // [genre:core] (gxObjective)
    if (a.k === 'hold') { if (!m.cur) m.cur = m.queue.shift(); m.cur.t = T(m).hold; lockIfLast(); return true; }
    return false;
  }
  const locked = (m) => !!(m.lockUntil && m.tick < m.lockUntil);
  /** (the full merge) a key that moves the cursor sets where the camera is going on that same frame (goalOf): tick() would set it only on the next,
   *  so the boxes were placed for the old goal on the press frame and for the new one after -- a box swapped and swapped back with no key pressed
   *  (uiclear BREAK, the story's Route 6 / Victory Road / Lance). tick() then follows from this goal to the same goal (follow() keeps a goal that
   *  already shows the cursor), so the camera moves exactly as before. */
  function press(m0, action) {
    const r = press0(m0, action), m = r.model;
    if (m && m !== m0 && m.cursor !== m0.cursor && ['up', 'down', 'left', 'right'].includes(action)) { const g = goalOf(m); if (g !== (m.camGoal || m.cam)) m.camGoal = g; }
    return r;
  }
  function press0(m0, action) {
    const m = clone(m0), fx = [];
    F.via(false);                                                     // [fh:model] keys: the facing select says ARROWS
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
    // F166: START while the stage opens (the trainers' lines, the send-out) skips the whole opening, straight to the first phase banner
    if (busy(m) && action === 'start' && m.intro) { skipIntro(m); return out(); }
    if (busy(m)) { if (action === 'a' || action === 'b') skipAnim(m); return out(); }
    if (m.sim.over || m.sim.phase !== ME) return out();
    if ((action === 'a' || action === 'start') && locked(m)) return out();
    m.camFree = false; m.tapCell = -1;                                // a key or a pad button: the camera follows the cursor again
    if (m.menu && m.menu.why) delete m.menu.why;
    if (G.press(m, action, fx)) return out();                         // [genre:core] the danger toggle, SPEED, REWIND, the prompts, the STATUS panel
    if (m.mode === 'status') {
      if (action === 'a' || action === 'b' || action === 'x' || action === 'select') closeStatus(m);
      else if (action === 'left' || action === 'l') statusPage(m, -1);
      else if (action === 'r' && (m.status.page | 0) === STATUS_PAGES - 1) closeStatus(m);   // (integrated: tfix-0's F48 R closes the STATUS, from its last page)
      else if (action === 'right' || action === 'r') statusPage(m, 1);
      else if ((action === 'up' || action === 'down') && (m.status.page | 0) === 2) { const u = unitById(m.sim, m.status.unit), n = u ? u.moves.length : 1; m.status.mv = (((m.status.mv | 0) + (action === 'up' ? -1 : 1)) % n + n) % n; }
      return out();
    }
    if (F.press(m, action)) return out();                             // [fh:model] the facing select
    const dirs = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    if (CXV.press(m, action)) return out();                           // [cx:model] the RESCUE / DROP cell pick
    switch (m.mode) {
      case 'free': case 'select': case 'peek':
        if (dirs[action]) { moveCursor(m, ...dirs[action]); return out(); }
        if (action === 'a') {
          if (m.mode === 'free') selectAt(m, m.cursor);
          else if (m.mode === 'select') { if (!confirmStop(m, m.cursor) && !directAttack(m, m.cursor)) fx.push(BLOCKED); }
          else { const pu = m.peek && unitById(m.sim, m.peek.unit); if (pu && pu.cell === m.cursor) openStatus(m, pu.id); else { m.peek = null; m.mode = 'free'; } }
          return out();
        }
        if (action === 'b') { back(m); return out(); }
        // INFO (C / the X button / the pad's INFO) and R on a unit (Fire Emblem GBA's R): the STATUS screen of the unit under the cursor
        if (action === 'x' || action === 'select' || (action === 'r' && unitAt(m.sim, m.cursor))) { const cu = unitAt(m.sim, m.cursor); if (cu) openStatus(m, cu.id); else fx.push(BLOCKED); return out(); }
        if (action === 'l' || action === 'r') {                         // L (and R on an empty cell): the next unit that can still act (FE's L)
          if (m.mode === 'select') back(m); else if (m.mode === 'peek') { m.peek = null; m.mode = 'free'; }
          const c = unitAt(m.sim, m.cursor);
          const nx = nextReady(m, c && c.side === ME ? c.id : null, 1);
          if (nx) m.cursor = nx.cell;
          return out();
        }
        if (action === 'start' && m.mode === 'free') { m.mode = 'mapmenu'; m.menu = { cursor: mapMenuRows(m).findIndex((r) => r.id === 'back') }; /* opens on BACK (versus: END TURN / FORFEIT / BACK), so MENU, A never ends or forfeits */ return out(); }
        return out();
      case 'action': case 'mapmenu': {
        const rows = m.mode === 'action' ? actionRows(m) : mapMenuRows(m);
        if (action === 'up' || action === 'down') { m.menu.cursor = stepRow(rows, m.menu.cursor, action === 'up' ? -1 : 1); return out(); }
        if (action === 'a') {
          const r = rows[m.menu.cursor];
          if (r.disabled) { fx.push(BLOCKED); refuseRow(m, r, m.menu.cursor); return out(); }
          if (m.mode === 'action') chooseAction(m, r.id, fx); else mapMenuPick(m, r.id, fx);
          return out();
        }
        if (action === 'b') back(m);
        return out();
      }
      case 'moves': {
        const rows = moveRows(m);
        if (action === 'up' || action === 'down') { m.menu.cursor = (m.menu.cursor + rows.length + (action === 'up' ? -1 : 1)) % rows.length; return out(); }
        if (action === 'a') { if (!chooseMove(m, m.menu.cursor)) fx.push(BLOCKED); return out(); }
        if (action === 'b') back(m);
        return out();
      }
      case 'items': {                                                           // (items track) the bag's medicines
        const rows = itemRows(m);
        if (action === 'up' || action === 'down') { m.menu.cursor = (m.menu.cursor + rows.length + (action === 'up' ? -1 : 1)) % rows.length; m.menu.top = listTop(m.menu, rows.length); return out(); }   // [ballblock] (top)
        if (action === 'a') { useRow(m, rows[m.menu.cursor], fx); return out(); }
        if (action === 'b') back(m);
        return out();
      }
      // [catch] begin
      case 'balls': {
        const rows = ballRows(m);
        if (!rows.length) { back(m); return out(); }
        if (action === 'up' || action === 'down') { m.menu.cursor = (m.menu.cursor + rows.length + (action === 'up' ? -1 : 1)) % rows.length; m.menu.top = listTop(m.menu, rows.length); return out(); }   // [ballblock] (top)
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
        if (action === 'x' || action === 'r') { const cu = unitAt(m.sim, m.cursor); if (cu) openStatus(m, cu.id); }
        return out();
      }
      case 'forecast':
        if (action === 'left' || action === 'right') { m.menu.cursor = m.menu.cursor ? 0 : 1; return out(); }
        if (action === 'l' || action === 'r' || action === 'up' || action === 'down') { if (!cycleMove(m, action === 'l' || action === 'up' ? -1 : 1)) fx.push(BLOCKED); return out(); }
        if (action === 'a') { if (m.menu.cursor === 0) fight(m); else back(m); return out(); }
        if (action === 'b') back(m);
        return out();
      default: return out();
    }
  }

  /** A logical point on the picture -> the map cell under it (or -1), through camera `cam` (the live one unless a press latched another). */
  function cellAt(m, x, y, cam = m.cam) {
    const mx = Math.floor((x + cam.x) / CELL), my = Math.floor((y + cam.y) / CELL);
    return inside(mx, my) ? my * W + mx : -1;
  }
  /** cellAt with a generous edge: when the cell under the point is not one `ok` accepts, a point within SNAP_PX of an edge goes to the neighbour
   *  across it if `ok` accepts that one (the side edges first, then the corner's diagonal). */
  function snapCell(m, x, y, cam, ok) {
    const c = cellAt(m, x, y, cam);
    if (c >= 0 && ok(c)) return c;
    const px = x + cam.x, py = y + cam.y, cx = Math.floor(px / CELL), cy = Math.floor(py / CELL), fx = px - cx * CELL, fy = py - cy * CELL;
    const dx = fx < SNAP_PX ? -1 : fx >= CELL - SNAP_PX ? 1 : 0, dy = fy < SNAP_PX ? -1 : fy >= CELL - SNAP_PX ? 1 : 0;
    for (const [ax, ay] of [[dx, 0], [0, dy], [dx, dy]]) {
      if ((!ax && !ay) || !inside(cx + ax, cy + ay)) continue;
      const n = (cy + ay) * W + cx + ax;
      if (ok(n)) return n;
    }
    return c;
  }
  /** The view moved by the player (a drag past the click slop, the mouse wheel): the camera, clamped, and it stays there until a key moves the cursor. */
  function panBy(m, dx, dy) {
    m.cam = clamp({ x: m.cam.x - dx, y: m.cam.y - dy }, W, H);
    m.camGoal = m.cam; m.camFree = true;
  }
  /**
   * The pointer (boot.js turns the input layer's events into these; logical 240x160 picture coordinates):
   *   down {x, y}     a finger / button went down: the press is LATCHED -- the cell a later click picks is read through the camera of THIS moment, and
   *                   the camera holds still until it is let go (it used to glide toward the cursor between finger-down and finger-up, so a tap near
   *                   the picture's edge landed one or two cells off). It also previews the cursor, as a move does.
   *   move {x, y}     the mouse pointing: the cursor follows it; the camera does not (no scrolling under a hovering mouse)
   *   click {x, y}    chosen (the input layer: down and up within its slop)
   *   long {x, y}     held still (boot.js, 500 ms): the STATUS screen of the unit under it
   *   pan {dx, dy}    the view dragged (logical px) or wheeled          release   the press ended without a click (a drag, a long press)
   */
  function pointer(m0, ev) {
    const m = clone(m0), fx = [];
    F.via(true);                                                      // [fh:model] a tap or click: the facing select says so
    const out = () => ({ model: m, effects: fx });
    if (!ev) return out();
    const kind = ev.kind;
    if (kind === 'release' || kind === 'cancel') { m.press = null; return out(); }
    if (kind === 'pan') {
      if (m.scene === 'map' && m.sim && !busy(m) && ['free', 'select', 'peek', 'target'].indexOf(m.mode) >= 0) panBy(m, Number(ev.dx) || 0, Number(ev.dy) || 0);
      return out();
    }
    if (!Number.isFinite(ev.x) || !Number.isFinite(ev.y)) return out();
    const latch = kind !== 'down' && m.press ? m.press : null;
    if (kind === 'down') m.press = { x: ev.x, y: ev.y, cam: { ...m.cam }, t: m.tick };
    if (kind === 'click' || kind === 'long') m.press = null;
    const cam = latch ? latch.cam : m.cam;
    const click = kind === 'click';
    const menuPick = (g, rows, set, choose) => {
      const i = rowAt(g, rows.length, ev.x, ev.y);
      if (i < 0) return false;
      set(i);
      if (click) { if (rows[i].disabled) fx.push(BLOCKED); else choose(rows[i], i); }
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
    if (click && locked(m)) return out();
    if (click && m.menu && m.menu.why) delete m.menu.why;
    if (G.pointer(m, ev, fx)) return out();                           // [genre:core]
    if (m.mode === 'status') {                                         // a tap on the page arrows (top right) turns the page; anywhere else closes
      if (click) { if (ev.x >= STATUS_TAB.x && ev.y < STATUS_TAB.y) statusPage(m, ev.x >= STATUS_TAB.mid ? 1 : -1); else closeStatus(m); }
      return out();
    }
    if (F.pointer(m, ev, cellAt)) return out();                       // [fh:model] the facing select
    if (CXV.pointer(m, ev, cellAt(m, ev.x, ev.y))) return out();      // [cx:model]
    if (kind === 'long') {                                            // a held finger on a unit: its STATUS (Fire Emblem Heroes: touch and hold)
      const c = cellAt(m, ev.x, ev.y, cam), u = c >= 0 ? unitAt(m.sim, c) : null;
      if (u && ['free', 'select', 'peek', 'target'].indexOf(m.mode) >= 0) openStatus(m, u.id);
      return out();
    }
    const point = kind === 'move';                                     // a hovering mouse only points: no snapping, no choice
    switch (m.mode) {
      case 'free': {
        const c = point ? cellAt(m, ev.x, ev.y, cam) : snapCell(m, ev.x, ev.y, cam, (x) => !!unitAt(m.sim, x));
        if (c < 0) return out();
        m.cursor = c; m.camFree = true;
        if (!click) return out();
        // a unit: choose it (or peek a foe); an EMPTY cell: the first tap only puts the cursor there (its terrain shows), a second tap on the same
        // cell opens the map menu -- looking at a cell on a phone no longer pops a menu up
        if (unitAt(m.sim, c) || m.tapCell === c) { m.tapCell = -1; selectAt(m, c); } else m.tapCell = c;
        return out();
      }
      case 'select': {
        const ok = (x) => { if (m.sel.stops.indexOf(x) >= 0) return true; const u = unitAt(m.sim, x); return !!u && (u.side === ME ? order.canAct(m.sim, u.id) : m.sel.strike.indexOf(x) >= 0); };
        const c = point ? cellAt(m, ev.x, ev.y, cam) : snapCell(m, ev.x, ev.y, cam, ok);
        if (c < 0) return out();
        m.cursor = c; m.camFree = true;
        if (!click) return out();
        // off the reach: another unit (yours that can act: choose it; a foe out of reach: its range), anywhere else cancels the selection
        if (!confirmStop(m, c) && !directAttack(m, c)) { const u = unitAt(m.sim, c); back(m); if (u) { m.cursor = c; selectAt(m, c); } }
        return out();
      }
      case 'peek': {
        const c = point ? cellAt(m, ev.x, ev.y, cam) : snapCell(m, ev.x, ev.y, cam, (x) => !!unitAt(m.sim, x));
        if (c < 0) return out();
        m.cursor = c; m.camFree = true;
        if (!click) return out();
        const pu = m.peek && unitById(m.sim, m.peek.unit);
        if (pu && pu.cell === c) { openStatus(m, pu.id); return out(); }
        m.peek = null; m.mode = 'free';
        if (unitAt(m.sim, c)) selectAt(m, c);
        return out();
      }
      case 'target': {
        const g = forecastGeom(m);
        if (inBox(ev.x, ev.y, g.x - 6, g.y - 6, g.w + 12, g.h + 12)) { if (click) confirmTarget(m, m.target.cells[m.target.i]); return out(); }   // the live forecast: its numbers, confirmed
        const c = point ? cellAt(m, ev.x, ev.y, cam) : snapCell(m, ev.x, ev.y, cam, (x) => m.target.cells.indexOf(x) >= 0);
        if (c >= 0 && m.target.cells.indexOf(c) >= 0) { m.target.i = m.target.cells.indexOf(c); m.cursor = c; m.camFree = true; if (click) confirmTarget(m, c); return out(); }
        if (click) back(m);                                             // a tap off every aim: one step back, as B
        return out();
      }
      case 'action': case 'mapmenu': {
        const rows = m.mode === 'action' ? actionRows(m) : mapMenuRows(m);
        const g = m.mode === 'action' ? actionGeom(m) : mapMenuGeom(m), was = m.mode;
        if (menuPick(g, rows, (i) => { m.menu.cursor = i; }, (r) => { if (m.mode === 'action') chooseAction(m, r.id, fx); else mapMenuPick(m, r.id, fx); })) {
          if (click && m.mode === was && m.menu && rows[m.menu.cursor] && rows[m.menu.cursor].disabled) refuseRow(m, rows[m.menu.cursor], m.menu.cursor);
          return out();
        }
        if (click && !onMenu(m, g, rows.length, ev.x, ev.y)) back(m);     // a tap off the menu: one step back, as B
        return out();
      }
      case 'moves': case 'items': {
        const rows = m.mode === 'moves' ? moveRows(m) : itemRows(m), g = movesGeom(m);
        if (m.mode === 'items' ? listPick(m, g, rows, ev, click, fx, (r) => useRow(m, r, fx)) /* [ballblock] the list scrolls */ : menuPick(g, rows, (i) => { m.menu.cursor = i; }, (r, i) => chooseMove(m, i))) return out();
        if (click && !onMenu(m, g, rows.length, ev.x, ev.y)) back(m);
        return out();
      }
      // [catch] begin -- the ball list (the ITEM list's window) and the aim: a tap on a foe in reach aims at it, a second tap (or a click) throws
      case 'balls': {
        const rows = ballRows(m);
        listPick(m, movesGeom(m), rows, ev, click, fx, (r) => { chooseBall(m, r); });   // [ballblock] the list scrolls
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
        const g = forecastGeom(m), chips = forecastChips(g);
        const hit = chips.findIndex((c) => ev.x >= c.x && ev.x < c.x + c.w && ev.y >= c.y && ev.y < c.y + c.h);
        if (hit >= 0) { m.menu.cursor = hit; if (click) { if (hit === 0) fight(m); else back(m); } return out(); }
        if (!click) return out();
        const cb = choiceBox(g);
        if (inBox(ev.x, ev.y, g.x - 6, g.y - 6, g.w + 12, 18) || inBox(ev.x, ev.y, cb.x, cb.y, cb.w, cb.h)) { if (!cycleMove(m, 1)) fx.push(BLOCKED); return out(); }   // the move's name, or the 1/3 between the chips: the next move that reaches it
        if (inBox(ev.x, ev.y, g.x - 6, g.y - 6, g.w + 12, g.h + 12)) return out();
        const c = m.target.self ? -1 : snapCell(m, ev.x, ev.y, cam, (x) => m.target.cells.indexOf(x) >= 0);
        if (c >= 0 && m.target.cells.indexOf(c) >= 0) { m.target.i = m.target.cells.indexOf(c); m.cursor = c; return out(); }   // another aim of the same move
        back(m);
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
      fxTick(m);
      if (busy(m)) runAnim(m); else m.hitAt = null;
      const dg = duelGoal(m);
      if (dg) m.focus = { cam: dg };                                  // [uiclear] the exchange: framed so its windows fit clear of both units
      else if (m.scene === 'map') enemyStep(m);
      if (m.scene === 'map') G.tick(m, fx, held);                     // [genre:core] the held keys, the danger cache, TIME UP
      if (!m.focus && m.look !== null && m.look !== undefined && m.look >= 0) { const p = xy(m.look); m.focus = { x: p.x * CELL, y: p.y * CELL, centre: true }; }
      // the camera: the walking / acting unit while something is shown, else the cursor
      let goal;
      if (m.focus && m.focus.cam) goal = m.focus.cam;
      else if (m.focus && m.focus.centre) goal = centre(Math.floor((m.focus.x + 8) / CELL), Math.floor((m.focus.y + 8) / CELL), W, H);
      else if (m.focus) goal = follow(m.cam, Math.floor((m.focus.x + 8) / CELL), Math.floor((m.focus.y + 8) / CELL), W, H);
      // a finger or button held down on the picture: the board holds still under it (a tap reads its cell through this camera); the view moved by the
      // player (drag, wheel) or a pointing mouse: it stays where it is; else it follows the cursor the keys move
      else if (m.press || m.camFree) goal = m.cam;
      else { const p = xy(m.cursor); goal = listCam(m, follow(m.camGoal || m.cam, p.x, p.y, W, H)); }   // [uiclear:listcam] (a list open: listCam)
      if (m.press && (m.tick - m.press.t) >>> 0 > 900) m.press = null;   // a press never let go (a lost pointerup) lets the camera go after 15 s
      m.camGoal = goal;
      m.cam = glide(m.cam, goal);
      delete m.focus;
    }
    return { model: m, effects: fx };
  }

  /* ------------------------------------------------------------------------------------------------ the view */
  /** A unit's stat stages in one mark: 1 = only raised, -1 = only lowered, 2 = both, 0 = none (the map and the unit window show {UP} / {DOWN}). */
  /** (stages) the furthest raise and the furthest drop among a unit's stages: { up: 0..6, dn: 0..6 } (the unit window writes {UP}2 / {DOWN}3). */
  function stageReach(u) {
    let up = 0, dn = 0;
    for (const k of ['atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva']) { const v = (u.stages && u.stages[k]) | 0; if (v > up) up = v; if (-v > dn) dn = -v; }
    return { up, dn };
  }
  function stageMark(u) {
    let up = false, dn = false;
    for (const k of ['atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva']) { const v = (u.stages && u.stages[k]) | 0; if (v > 0) up = true; if (v < 0) dn = true; }
    return up && dn ? 2 : up ? 1 : dn ? -1 : 0;
  }
  function unitInfo(m, u, hp) {
    const sh = m.shown && m.shown[u.id];
    return { id: u.id, side: rel(u.side), species: u.species, name: nameOf(u), level: u.level, hp, maxHp: u.maxHp, types: env.speciesTypes(u.species), st: sh ? sh.st | 0 : u.st | 0, stg: stageMark(u), stgN: stageReach(u) };
  }
  /** Why a move is greyed (or null): a move this game does not run yet, no PP left, nothing in range. */
  function whyOff(s, u, k, from) {
    const mv = u.moves[k];
    if (!mv) return null;
    if (mv.kind === 'off') return word('offMove');
    if (!(mv.pp > 0)) return word('noPp');
    if (mv.kind !== 'selfStat' && from >= 0 && !hasTargets(s, u, k, from)) return word('noTarget');
    return null;
  }
  /** A move's ROM record for the windows: power, accuracy (0 = never misses), category (0 physical, 1 special, 2 status). */
  function moveFacts(id) { const d = env.moveData ? env.moveData(id) : null; return d ? { power: d.power, acc: d.accuracy, cat: d.category, desc: d.desc } : { power: 0, acc: 0, cat: 2, desc: '' }; }
  /** The stat a stage gives (the Gen III stage ratio: (2+n)/2 up, 2/(2-n) down). */
  const staged = (v, n) => (n >= 0 ? Math.floor((v * (2 + n)) / 2) : Math.floor((v * 2) / (2 - n)));
  // (present) NO FRAME BETWEEN TWO STEPS: a step ends on one tick and the next starts on the next, so for one frame m.cur is empty. Drawn as it was,
  // that frame showed the bare map: the message box closed for one frame between two lines, the turn tag blinked between the battle windows and the
  // phase banner, the objective banner (a box drawn, gone, drawn again). The ROM keeps its window up until the next text replaces it: that frame is
  // drawn as the NEXT step's first frame, with the windows the no-time steps before it open or close (duel / solo) -- the picture only; the model
  // (and so every timing, sound and replay) is untouched.
  /** (the full merge) the unit window's width, ONE number for place.js (where it goes) and screen.js (what it draws): the story's 3-digit HP widening
   *  (screen.js windowW: 26 + the ROM "HP" label 16 + the 6-tile bar 48 + 2 + the numbers, at least 120), measured on the max HP both sides of the
   *  slash so the window keeps one width while the HP counts down. Without a measure: 120, as before. */
  function infoWidth(u) {
    if (typeof env.measure !== 'function') return 120;
    let nums = 0; try { nums = env.measure('smallNarrow', u.maxHp + '/' + u.maxHp); } catch (_e) { return 120; }
    return Number.isFinite(nums) ? Math.max(120, Math.min(220, 26 + 16 + 48 + 2 + nums)) : 120;
  }
  function view(m) {
    if (!m.cur && m.scene === 'map' && m.queue.length) {
      let duel = m.duel, solo = m.solo, next = null;
      for (const st of m.queue) {
        if (!INSTANT.has(st.k)) { next = st; break; }
        if (st.k === 'duel') duel = { a: st.a, d: st.d }; else if (st.k === 'endDuel') duel = null; else if (st.k === 'solo') solo = st.unit;
      }
      if (next && next.k === 'clear') { duel = null; solo = null; }   // [uiclear] (the stage's end closes the exchange on its first frame: drawn so here too)
      if (next) {
        const keep = { cur: m.cur, duel: m.duel, solo: m.solo };
        m.cur = next; m.duel = duel; m.solo = solo; m.duelWas = keep.duel;   // [uiclear] (the exchange just shown: its units kept clear on this frame too)
        try { return view0(m); } finally { m.cur = keep.cur; m.duel = keep.duel; m.solo = keep.solo; delete m.duelWas; }
      }
    }
    return view0(m);
  }
  /** (the full merge) where the camera will go after a key moved the cursor (press): on your phase, idle, with the camera following the cursor (no
   *  hold, no free view, no look), tick()'s own follow() of the cursor; else camGoal as it is. Not on the formation map's preview (campaign.js drives
   *  its camera, not this tick). */
  function goalOf(m) {
    const g0 = m.camGoal || m.cam, s = m.sim;
    if (m.preview || m.scene !== 'map' || !s || busy(m) || s.phase !== ME || s.over || m.press || m.camFree || (m.look !== null && m.look !== undefined && m.look >= 0) || !(m.cursor >= 0)) return g0;
    const p = xy(m.cursor); return follow(g0, p.x, p.y, W, H);
  }
  function view0(m) {
    const v = { scene: m.scene, tick: m.tick };
    if (m.scene === 'title') {
      v.title = { text: word('title'), sub: word('stageName'), version: versionLabel(), menu: { rows: titleRows(m), cursor: m.titleCursor, ...GEOM.titleMenu } };
      return v;
    }
    const s = m.sim;
    v.map = { w: W, h: H };
    v.cam = { x: m.cam.x, y: m.cam.y };
    if (m.camGoal && (m.camGoal.x !== m.cam.x || m.camGoal.y !== m.cam.y)) v.camGoal = { x: m.camGoal.x, y: m.camGoal.y };   // [uiclear] where it is gliding (place.js rule b')
    v.phase = s.phase; v.turn = s.turn;
    const blinkOn = ((m.tick / TIMING.blink) | 0) % 2 === 0;
    const idle0 = !busy(m) && m.scene === 'map' && s.phase === ME && !s.over;
    const topUnit = idle0 ? unitAt(s, m.cursor) : null;
    v.units = s.units.map((u) => {
      const sh = m.shown[u.id];
      const ready = u.alive && u.side === s.phase && !u.acted && !s.over;
      const idleStep = ready && !sh.walking ? (((m.tick / TIMING.idle) | 0) & 1) : sh.step;
      const out = { id: u.id, side: rel(u.side), species: u.species, x: sh.x + sh.ox, y: sh.y + sh.oy, dir: sh.dir, step: sh.walking ? sh.step : idleStep, visible: sh.visible, dim: u.alive && u.acted && u.side === s.phase && !busy(m), emote: sh.emote, top: !!(topUnit && topUnit.id === u.id),
        item: u.side !== ME && u.alive && u.item > 0 ? u.item : 0, st: sh.st | 0,          // (items track) a foe that carries an item: the ROM item icon over it (a drop)
        hp: sh.hp, maxHp: u.maxHp, stg: u.alive ? stageMark(u) : 0 };                     // the side-coloured HP gauge under every unit, and its stage arrow
      // the hit blink (every other 2 frames white), the send-out silhouette (white fading off), the faint slide, the ball, the rising number / MISS
      if (sh.flash > 0) out.flash = sh.flashKind === 'out' ? Math.round((16 * sh.flash) / Math.max(1, T(m).sendout)) : ((sh.flash >> 1) & 1) ? 16 : 0;
      if (sh.sink) out.sink = sh.sink;
      if (sh.ball) out.ball = { frame: sh.ball.t < (sh.ball.n >> 1) ? 0 : 1, t: sh.ball.t, n: sh.ball.n };
      if (sh.pop) { const P = T(m).pop; out.pop = { text: sh.pop.text, kind: sh.pop.kind, dy: Math.min(10, Math.round((sh.pop.t * 14) / Math.max(1, P))) }; }
      return out;
    });
    // aiming: every unit the chosen aim does NOT hit (and is not the attacker) is drawn dimmed, so the one(s) the cursor frames stand out
    if (idle0 && (m.mode === 'target' || m.mode === 'forecast') && m.target && m.sel) {
      const au = unitById(s, m.sel.unit), hitIds = targetsOf(s, au.id, m.target.move, au.cell, m.target.cells[m.target.i]);
      for (const vu of v.units) if (vu.id !== au.id && hitIds.indexOf(vu.id) < 0) vu.dim = true;
    }
    if (m.shake > 0) v.shake = { dx: ((m.shake >> 1) & 1) ? 2 : -2, dy: (m.shake & 1) ? 1 : 0 };
    if (m.fade) v.fade = m.fade;
    const idle = !busy(m) && m.scene === 'map' && s.phase === ME && !s.over;
    v.cursor = idle && m.mode !== 'action' && m.mode !== 'mapmenu' && m.mode !== 'moves' && m.mode !== 'items' && m.mode !== 'balls' /* [catch] */ && m.mode !== 'itemTarget' && m.mode !== 'itemMove' /* [items3] */ && m.mode !== 'face' /* [fh:model] */ ? { cell: m.cursor, x: (m.cursor % W) * CELL, y: ((m.cursor / W) | 0) * CELL, pulse: ((m.tick >> 4) & 1), unit: !!unitAt(s, m.cursor) } : null;
    // the range overlay: LAYERS of cells, each TINTED by the GBA's alpha blend toward one ROM colour (screen.js TINT): your reach blue, the attack
    // ring red, a foe's reach (peek) purple with its attack ring red, the aim cells red and the cells a chosen aim hits deep red. Every layer is
    // steady (no blink: a screenshot mid-blink read as a checkerboard). `path`: the route the selected unit would walk to the cursor (FE's arrow).
    v.overlay = null;
    if (idle && (m.mode === 'select' || m.mode === 'peek')) {
      const o = m.mode === 'select' ? m.sel : m.peek, mine = m.mode === 'select';
      v.overlay = { kind: mine ? 'reach' : 'peek', on: true, layers: [{ cells: o.stops.slice(), shade: mine ? 'reach' : 'peek', on: true }, { cells: (o.strike || []).slice(), shade: mine ? 'strike' : 'peekStrike', on: true }] };
      if (mine && !o.moved && o.stops.indexOf(m.cursor) >= 0) { const su = unitById(s, o.unit); if (su && m.cursor !== su.cell) v.overlay.path = pathTo(reach(s, su.id), m.cursor); }
    } else if (idle && (m.mode === 'target' || m.mode === 'forecast')) {
      const u = unitById(s, m.sel.unit), tc = m.target.cells[m.target.i];
      const hit = targetsOf(s, u.id, m.target.move, u.cell, tc).map((id) => unitById(s, id).cell);
      v.overlay = { kind: 'attack', on: true, layers: [{ cells: m.target.cells.filter((c) => hit.indexOf(c) < 0), shade: 'attack', on: true }, { cells: hit, shade: 'hit', on: true }] };
    }
    // [catch] the aim of a throw: the foes in reach blink, the aimed one stays dark
    if (idle && m.mode === 'throwTarget' && m.target) {
      const on = ((m.tick >> 3) & 1) === 0, tc = m.target.cells[m.target.i];
      v.overlay = { kind: 'attack', on, layers: [{ cells: m.target.cells.filter((c) => c !== tc), shade: 'attack', on }, { cells: [tc], shade: 'attack', on: true }] };
    }
    // the unit window: the unit under the cursor
    if (idle && (m.mode === 'free' || m.mode === 'select' || m.mode === 'peek')) {
      const u = unitAt(s, m.cursor);
      if (u) { const sc = screenOf({ cam: m.camGoal || m.cam }, u.cell); v.info = { ...unitInfo(m, u, u.hp), place: sc.y >= VIEW_H / 2 ? 'top' : 'bottom', bob: (m.tick >> 4) & 1, item: u.item > 0 ? u.item : 0, w: infoWidth(u) }; }   // item: the held item's ROM icon beside the badges (the map's drop marker, named); [uiclear] its side read where the camera is going (no flip mid-glide)
    }
    if (idle && (m.mode === 'action' || m.mode === 'mapmenu')) {
      const g = m.mode === 'action' ? actionGeom(m) : mapMenuGeom(m);
      v.menu = { rows: m.mode === 'action' ? actionRows(m) : mapMenuRows(m), cursor: m.menu.cursor, ...g };
      const why = menuWhy(m, g);
      if (why) v.menu.why = why;                                       // why a row is greyed: FIGHT with no foe in reach (NO TARGET + the reach), a refused row
    }
    if (idle && m.mode === 'moves') {
      const u = unitById(s, m.sel.unit), rows = moveRows(m), cur = rows[m.menu.cursor], mv = u.moves[m.menu.cursor], mf = moveFacts(mv.id);
      const why = cur.disabled ? whyOff(s, u, m.menu.cursor, u.cell) : null;                  // every greyed move says why (UNAVAILABLE / NO PP / NO TARGET)
      // the detail pane: the ROM type badge and category icon, POW / ACC (the ROM move record), the range, the reason; the tab names who chooses
      v.moves = { ...movesGeom(m), rows, cursor: m.menu.cursor, type: env.moveType(mv.id), pp: cur.pp, maxPp: cur.maxPp, range: rangeWord(s, mv), why,
        cat: mf.cat, pow: mf.power > 1 ? word('powVal', { n: mf.power }) : word('powNone'), acc: mf.acc > 0 ? word('accVal', { n: mf.acc }) : word('accNever'),
        who: !movesGeom(m).noTab ? { species: u.species, name: nameOf(u) } : null };
    }
    if (idle && m.mode === 'items') {
      const rows = itemRows(m), cur = rows[m.menu.cursor];
      v.items = { ...movesGeom(m), rows: rows.map((r) => ({ ...r, countText: word('times', { n: r.count }) })), cursor: m.menu.cursor, item: cur ? cur.id : 0, desc: cur && env.items ? env.items.info(cur.id).desc : '',
        top: listTop(m.menu, rows.length) /* [ballblock] */ };
      if (cur && cur.ball && cur.disabled) v.items.desc = word('cNoReach');   // [ballblock] a greyed ball says why
    }
    // [catch] begin -- the ball list (drawn as the ITEM list: ROM icons, names, counts, the ROM description) and the catch forecast
    if (idle && m.mode === 'balls') {
      const rows = ballRows(m), cur = rows[m.menu.cursor];
      v.items = { ...movesGeom(m), rows: rows.map((r) => ({ ...r, countText: word('times', { n: r.count }) })), cursor: m.menu.cursor, item: cur ? cur.id : 0, desc: cur && env.items ? env.items.info(cur.id).desc : '',
        top: listTop(m.menu, rows.length) /* [ballblock] */ };
    }
    if (idle && m.mode === 'throwTarget' && m.target) { const cc = catchCast(m); if (cc) v.catchCast = cc; }
    if (m.ball) v.ball = { ...m.ball };
    // [catch] end
    if (idle && (m.mode === 'itemTarget' || m.mode === 'itemMove') && m.itemSel) {     // [items3] the same window: the targets (HP) or the moves (PP)
      const rows = m.mode === 'itemTarget' ? itemTargetRows(m) : itemMoveRows(m), it = m.itemSel.item;
      v.items = { ...movesGeom(m), rows, cursor: m.menu.cursor, item: it, desc: env.items ? env.items.info(it).desc : '' };
    }
    // the forecast: live while the aim is chosen (FE GBA shows it as you cycle targets; FFT shows the ability and its hit %), then confirmed with FIGHT /
    // BACK. EVERY move has one: a damaging move (damage, hit, crit, the counter), a status move (its hit and the ROM icon of what it gives), a stat
    // move (its hit -- terrain AVO included -- and the stage change, in the ROM's stat word: Defense -1), a self move (the stage change on the unit)
    if (idle && (m.mode === 'forecast' || m.mode === 'target')) {
      const u = unitById(s, m.sel.unit), k = m.target.move, tc = m.target.cells[m.target.i];
      const tids = targetsOf(s, u.id, k, u.cell, tc), mk = u.moves[k];
      // the defender panel holds a FOE: a spread move that also catches your own unit lists it below, never as "the enemy"; a self move: the unit itself
      const d = unitById(s, tids.find((id) => unitById(s, id).side !== u.side) || tids[0]) || u;
      const stat = mk.kind === 'status', foeSt = mk.kind === 'foeStat', selfSt = mk.kind === 'selfStat';
      // a status move: no damage and no counter; HIT is its accuracy (0 when it would fail: the target already has it, or its type blocks it), and the
      // forecast shows the ROM status icon of what it gives
      const fails = stat && ((actOn(s) && combat.statusImmune && combat.statusImmune(u, d, mk.id)) || (mk.inflict ? (d.st | 0) !== 0 || (d.immune || []).indexOf(mk.inflict) >= 0 : mk.conf ? d.conf > 0 || (d.immune || []).indexOf(-1) >= 0 : false));
      // [genre:terrain] the defender's terrain AVO comes off a status move's HIT as off any other (terr: what it took off)
      const sAcc = stat && !fails ? combat.accuracy(u, d, mk.id, s) : 0, sTerr = stat && !fails ? Math.max(0, combat.accuracy(u, d, mk.id) - sAcc) : 0;
      let f;
      if (stat) f = { min: 0, max: 0, hitPct: sAcc, critOdds: 0, terrain: sTerr ? { def: 0, avo: sTerr } : null };
      else if (foeSt) { const ff = combat.forecast(u, d, mk.id, s); f = { min: 0, max: 0, hitPct: ff.hitPct, critOdds: 0, terrain: ff.terrain || null }; }   // sim.js rolls exactly this hitPct
      else if (selfSt) f = { min: 0, max: 0, hitPct: null, critOdds: 0, terrain: null };                                // a self move cannot miss
      else f = combat.forecast(u, d, mk.id, s);                                                                          // [genre:terrain]
      const plain = !stat && !foeSt && !selfSt;
      const cid = plain && (mk.target === 1 || mk.target === 6) && !(mk.chg && featOn(s, 'charge')) /* [cx:model] a declared charge draws no counter */ ? counterOf(s, u, d) : null;
      const cf = cid !== null ? combat.forecast(d, F.turned(s, u, tc), cid, s) : null;         // [genre:terrain] [fh:model] (the attacker turned to its target)
      // (integrated: tfix-0's stage forecast + the act rules' self heals) a Recover / Rest-type self move: the HP it gives, in the HP row's word
      const healN = selfSt && (mk.sx === 'heal' || mk.sx === 'rest') ? (mk.sx === 'rest' ? u.maxHp - u.hp : Math.min(u.maxHp - u.hp, Math.max(1, Math.floor(u.maxHp / (mk.frac || 2))))) : -1;
      const effect = foeSt || selfSt ? { right: foeSt, rows: healN >= 0 ? [{ label: word('hp'), text: healN > 0 ? word('txPlus', { n: healN }) : word('none') }] : stageRows(foeSt ? mk.foe : mk.self, foeSt ? d : u).slice(0, 2).map(stageText) } : null;
      const g = forecastGeom(m), ch = moveChoice(m);
      const labels = [word('hp'), effect ? word('txEffect') : word('dmg'), word('hit'), word('crit')];
      if (effect && effect.rows.length > 1) labels[3] = '';
      // the ROM type chart's verdict as an arrow (FE's weapon-triangle arrows): {UP} super effective, {DOWN} not very effective, x0 no effect
      const effWord = (mid, unit) => { if (!env.eff) return null; const e = env.eff(mid, unit); return e === 0 ? word('effNone') : e > 0x1000 ? word('effUp') : e < 0x1000 ? word('effDown') : null; };
      const hitOn = plain ? f.max : 0;                                         // the most one hit takes off (each unit a spread move catches takes one)
      const back = cf ? cf.max : 0;
      v.forecast = {
        ...g, move: env.moveName(mk.id), count: tids.length, times: tids.length > 1 && !selfSt ? word('times', { n: tids.length }) : null, labels,
        choice: ch && m.mode === 'forecast' ? { text: word('count', ch), ...choiceBox(g) } : null,                     // "1/3": L / R (or a tap on it / the name) try the others
        left: { ...unitInfo(m, u, u.hp), move: env.moveName(mk.id), after: Math.max(0, u.hp - back), dmg: plain ? [f.min, f.max] : null, hit: f.hitPct, crit: plain ? Math.floor(100 / f.critOdds) : null, terr: f.terrain ? f.terrain.avo : 0,   // [genre:terrain] (terr)
          eff: plain ? effWord(mk.id, d) : null },
        inflict: stat && mk.inflict ? mk.inflict : 0,
        effect,
        right: selfSt ? null : { ...unitInfo(m, d, d.hp), after: Math.max(0, d.hp - hitOn), dmg: cf ? [cf.min, cf.max] : null, hit: cf ? cf.hitPct : null, crit: cf ? Math.floor(100 / cf.critOdds) : null, counter: cid !== null ? env.moveName(cid) : null, terr: cf && cf.terrain ? cf.terrain.avo : 0,   // [genre:terrain] (terr)
          eff: cid !== null ? effWord(cid, u) : null, noCounter: word('noCounter') },   // (a status or stat move is never countered: NO COUNTER too)
        // [rules:break] a hit that lands BREAKS the defender (sim.js breaks): its counter is shown, marked BREAK (it comes only on a miss)
        brk: cid !== null && f.max > 0 && featOn(s, 'break') && combat.typeMult && combat.typeMult(u, d, mk.id) > 0x1000 ? word('txBreak') : null,
        chips: m.mode === 'forecast' ? forecastChips(g).map((c, i) => ({ ...c, label: word(i === 0 ? 'fight' : 'back'), on: m.menu.cursor === i })) : [],
        live: m.mode === 'target',
      };
      // a spread move: one row per unit it hits (HP -> HP after, DMG), yours in red, and a FRIENDLY FIRE line when one of them is yours
      if (tids.length > 1 && !selfSt) {
        v.forecast.list = tids.map((id) => {
          const t = unitById(s, id), tf = plain ? combat.forecast(u, t, mk.id, s) : null;
          return { id, species: t.species, name: nameOf(t), side: rel(t.side), ally: t.side === u.side, hp: t.hp, after: Math.max(0, t.hp - (tf ? tf.max : 0)), dmg: tf ? [tf.min, tf.max] : null };
        });
        if (v.forecast.list.some((r) => r.ally)) v.forecast.warn = word('friendlyFire');
      }
      // [track-b:support] begin -- each side's support bonus now (support.js: HIT and AVO from ranked partners within range), drawn beside its HP
      v.forecast.left.sup = supportOf(s, u).hit; if (v.forecast.right) v.forecast.right.sup = supportOf(s, d).hit;   /* (a self move has no right side) */
      // [track-b:support] end
      F.forecast(m, v.forecast, stat ? null : f, cf);                 // [fh:model] BACK+20 / SIDE+10 / HI+10%
    }
    // the exchange: both units' HP while a fight is shown
    const waits = duelWaits(m);                                       // [uiclear] the camera still framing the exchange: no window, no message box yet
    if (m.duel && !waits) {
      const a = unitById(s, m.duel.a), d = unitById(s, m.duel.d);
      const L = a.side === ME ? a : d, R = a.side === ME ? d : a;
      v.duel = { left: unitInfo(m, L, m.shown[L.id].hp), right: unitInfo(m, R, m.shown[R.id].hp) };
    }
    if (!busy(m) && m.mode === 'status' && m.status) {
      const u = unitById(s, m.status.unit);
      // page 0: the stats AS THEY STAND (the stage applied: `value`; the unstaged stat: `base`), page 1: the ROM ability + its description, the ROM
      // nature (the stat it raises / lowers) and EXP (the ROM growth table: to next level, the ROM EXP bar), page 2: every move with the ROM
      // record (category, POW, ACC, PP, range, description) and why a greyed one is greyed
      if (u) {
        const rec = u.rec || {}, ab = env.abilityOf ? env.abilityOf(u.species, rec.abilitySlot | 0) : null, na = env.natureOf ? env.natureOf(rec.nature | 0) : null;
        const statLabel = (k) => env.msg('stat.' + k, {});
        let exp = null;
        if (u.side === ME && !VS && env.expAt) {
          const lo = env.expAt(u.species, u.level), hi = u.level < 100 ? env.expAt(u.species, u.level + 1) : null;
          const mexp = env.memberExp && Number.isInteger(env.memberExp[u.slot]) ? env.memberExp[u.slot] : lo;
          if (lo !== null) { const cur = Math.max(lo, mexp | 0); exp = { pts: cur, next: hi !== null ? Math.max(0, hi - cur) : 0, into: cur - lo, span: hi !== null ? hi - lo : 0 }; }
        }
        v.status = { ...unitInfo(m, u, u.hp), mov: movOf(u), page: m.status.page | 0, pages: STATUS_PAGES, mv: m.status.mv | 0,
          stats: ['atk', 'def', 'spa', 'spd', 'spe'].map((k) => { const st = (u.stages && u.stages[k]) | 0; return { key: k, label: statLabel(k), value: staged(u.stats[k], st), base: u.stats[k], stage: st }; }),
          extra: ['acc', 'eva'].filter((k) => u.stages && u.stages[k]).map((k) => ({ label: statLabel(k), short: word(k), stage: u.stages[k] })),
          ability: ab ? { label: word('ability'), name: ab.name, desc: ab.desc } : null,
          nature: na ? { label: word('nature'), name: na.name, up: na.up !== na.down ? statLabel(na.up) : null, down: na.up !== na.down ? statLabel(na.down) : null } : null,
          exp: exp ? { label: word('exp'), pts: exp.pts, next: word('toNextN', { n: exp.next }), into: exp.into, span: exp.span } : null,
          moves: u.moves.filter((mv) => !mv.struggle).map((mv, k) => { /* [t5] (Struggle is the battle's, not a move it knows) */ const mf = moveFacts(mv.id); return { name: env.moveName(mv.id), type: env.moveType(mv.id), pp: mv.pp, maxPp: mv.maxPp, off: mv.kind === 'off',
            range: rangeWord(s, mv), cat: mf.cat, pow: mf.power > 1 ? String(mf.power) : word('none'), acc: mf.acc > 0 ? String(mf.acc) : word('none'), desc: mf.desc,
            why: mv.kind === 'off' ? word('offMove') : !(mv.pp > 0) ? word('noPp') : null }; }),
          labels: { pow: word('pow'), acc: word('acc') } };
        v.status.held = u.item > 0 ? { id: u.item, name: env.itemName ? env.itemName(u.item) : '' } : { id: 0, name: word('none') };   // (items track) the HELD row
      }
    }
    // one unit's own window while the start of a phase is read about it (poison, sleep, confusion ...)
    if (m.solo && !m.duel) { const u = unitById(s, m.solo); if (u && m.shown[u.id]) v.solo = unitInfo(m, u, m.shown[u.id].hp); }
    const a = m.cur;
    if (m.scene === 'map' && !s.over && !v.status && !(a && (a.k === 'banner' || a.k === 'clear' || a.k === 'sendout')) && !m.intro /* (tfix-4) */ && !m.duel /* [uiclear] (also while the camera frames it) */ && !v.solo && !v.forecast && !v.moves && !v.items && !v.catchCast /* [catch] */ && !(a && a.k === 'msg')) {
      const mine = s.units.filter((u) => u.side === ME && u.alive), rdy = readyUnits(m).length, foes = s.units.filter((u) => u.side !== ME && u.alive).length;
      // THE TURN TAG goes to the corner that covers nothing you are looking at (FE's corner windows): the cursor's cell, the selected unit (its
      // 32x32 sprite), the unit window and an open menu. Order tried: top-right, bottom-right, top-left, bottom-left.
      const trk = G.tracker(m), T = trk ? { w: TURN_TAG.w, h: TURN_TAG.h + TURN_TAG.goal } : TURN_TAG, keep = [];   // [tracker] the goal row makes the tag taller
      const cellBox = (c) => { const p = screenOf({ cam: m.camGoal || m.cam }, c); return { x: p.x, y: p.y - 16, w: CELL, h: CELL + 16 }; };   // [uiclear] (where the camera is going)
      if (v.cursor) keep.push({ ...cellBox(m.cursor), win: true });   // (win: the cursor and the windows, never covered -- see the fallback below)
      if (m.sel) { const su = unitById(s, m.sel.unit); if (su && su.cell >= 0) keep.push(cellBox(su.cell)); }
      if (v.info) { const span = 132 + 8 + v.info.types.length * 34; keep.push({ x: v.info.side === 1 ? VIEW_W - 2 - span : 2, y: (v.info.place === 'top' ? 10 : VIEW_H - 36) - 6, w: span, h: 38, win: true }); }   // the window + its type badges
      if (v.menu) keep.push({ x: v.menu.x - 6, y: v.menu.y - 6, w: v.menu.w + 12, h: v.menu.rows.length * (v.menu.pitch || 16) + 12, win: true });
      if (!VS && s.phase !== ME) keep.push({ x: 0, y: 0, w: VIEW_W, h: 26, win: true });   // [tracker] the enemy phase's initiative strip (genre_screen.js: a window at y 4, 16 high + its frame) holds the top edge
      if (v.menu && v.menu.why) { const w = v.menu.why; keep.push({ x: w.x - 6, y: w.y - 6, w: w.w + 12, h: w.h + 12, win: true }); }   // the reason box beside the menu (NO TARGET + the reach)
      // [tracker] begin -- also kept clear: the mark to reach / hold (the goal the tracker names), and the units of the action being played: a walk's whole
      // path (so the tag does not hop corners mid-walk) and the walker as drawn, a strike's attacker and target, a faint / drain / stat change's unit.
      const ob = s.objective;
      if (ob && (ob.kind === 'seize' || ob.kind === 'defend' || ob.kind === 'hill' /* [vsmodes] */) && Number.isInteger(ob.cell) && ob.cell >= 0) { const p = screenOf(m, ob.cell); keep.push({ x: p.x, y: p.y, w: CELL, h: CELL }); }
      if (a && a.k === 'walk' && Array.isArray(a.path)) for (const c of a.path) if (c >= 0) keep.push(cellBox(c));
      if (a && ['strike', 'walk', 'faint', 'drain', 'statfx', 'snap', 'hold'].includes(a.k)) {
        for (const id of [a.unit, a.target]) {
          const vu = id != null && v.units ? v.units.find((x) => x.id === id) : null;
          if (vu && vu.visible) keep.push({ x: vu.x - m.cam.x, y: vu.y - m.cam.y - 8, w: CELL, h: CELL + 8 });
          const su = id != null ? unitById(s, id) : null;
          if (su && su.cell >= 0) keep.push(cellBox(su.cell));
          if (a.k === 'snap' && Number.isInteger(a.to) && a.to >= 0) keep.push(cellBox(a.to));
        }
      }
      // [tracker] end
      // [tracker] in the enemy phase the top corners sit just under the initiative strip (its window + frame end at y 26: the tag's frame starts there)
      const foeTop = !VS && s.phase !== ME, topY = foeTop ? 26 + 6 : 10;
      const box = (left, top) => ({ x: left ? 8 - 6 : VIEW_W - 8 - T.w - 6, y: (top ? topY : VIEW_H - 10 - T.h) - 6, w: T.w + 12, h: T.h + 12 });
      const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      const order4 = [[false, true], [false, false], [true, true], [true, false]];
      // [tracker] no free corner: your phase settles for one off the cursor and every window (the unit window + its type badges, a menu); failing that,
      // or in the enemy phase, the tag is left off this frame (it never covers the cursor, a window, the foe that is acting, its target or the
      // mark) and is back the moment a corner frees
      const freeOf = (list) => order4.find(([l, t]) => !list.some((k) => hits(box(l, t), k)));
      const at = freeOf(keep) || (foeTop ? null : freeOf(keep.filter((k) => k.win))) || null;
      const peekLine = m.mode === 'peek' && idle ? word('foeRange') : null;      // a foe's reach on show: the tag says whose range it is
      if (at) v.turnTag = { side: rel(s.phase), place: at[1] ? 'top' : 'bottom', left: at[0], y: at[1] ? topY : VIEW_H - 10 - T.h, w: T.w, foes: word('foesTag', { n: foes }), peek: !!peekLine, lines: VS
        ? (s.phase === ME ? [word('vsYourTurn'), peekLine || word('squadReady', { a: rdy, b: mine.length })] : [s.objective && s.objective.kind === 'timed' ? G.turnWord(s, s.turn) /* [vsmodes] TURN a/5 */ : word('turn', { n: s.turn }), word('vsTurnOf', { n: FOE_NO })])   // VERSUS: whose turn, by name
        : [trk ? trk.turn : s.objective && s.objective.kind === 'timed' ? G.turnWord(s, s.turn) /* [vsmodes] PRACTICE */ : word('turn', { n: s.turn }), peekLine || (s.phase === ME ? word('readyCount', { a: rdy, b: mine.length }) : word('enemy'))] };
      if (v.turnTag) { v.turnTag.topY = topY; v.turnTag.avoid = keep.filter((k) => !k.win).map((k) => ({ x: k.x, y: k.y, w: k.w, h: k.h })); }   // [uiclear] place.js keeps the tag off these too (the mark, the acting units)
      if (trk && v.turnTag) { v.turnTag.goal = trk.goal; v.turnTag.h = T.h; }                // [tracker] the objective, over the TURN (a/b) and FOES line
    }
    if (a && a.k === 'msg' && !waits) {
      // the letters typed so far (F93); a {TOKEN} appears whole
      let left = Math.max(0, Math.min(1e9, Math.floor(a.t * (T(m).cps || 999)))), typed = [];
      for (const ln of a.lines) { const g = glyphs(ln); typed.push(g.slice(0, left).join('')); left = Math.max(0, left - g.length); }
      v.msg = typed;
      v.msgFull = a.lines.slice();
      // who is speaking (a trainer's ROM class + name, on a plate over the box), the ROM's "more" arrow while the box waits, and the box at the TOP
      // of the picture when the speaker stands where the bottom box would cover them
      v.msgOpts = { more: a.t >= typeEnd(a, T(m)) /* (integrated v1) once the line is typed */, tick: m.tick };
      if (a.who) v.msgOpts.who = a.who;
      if (m.look !== null && m.look !== undefined && m.look >= 0) { const g = m.camGoal || m.cam, p = xy(m.look); if (p.y * CELL - g.y + CELL > 112 - 4) v.msgOpts.top = true; }   // (the camera's GOAL: no flip while it glides)
    }
    if (a && a.k === 'clear') {
      v.clear = { winner: rel(a.winner), t: a.t };
      if (a.winner === ME) { const why = G.why(m); v.clear.lines = [word('victory'), ...(why ? [why] : []) /* [tracker] WHY it was won */, ...(msgSteps(env.msg('result.win', { foeName: env.foeName }))[0] || { lines: [] }).lines]; }
    }
    if (a && a.k === 'banner') v.banner = { lines: [VS ? (a.side === ME ? word('vsYourTurn') : word('vsTurnOf', { n: FOE_NO })) : word(a.side === ME ? 'playerPhase' : 'enemyPhase'), word('turn', { n: a.turn })], side: rel(a.side) };
    if (m.scene === 'result' && m.result) {
      v.result = { winner: m.result.winner, lines: msgSteps(env.msg(m.result.winner === ME ? 'result.win' : 'result.lose', { foeName: env.foeName }))[0].lines, menu: { rows: resultRows(), cursor: m.result.cursor, ...GEOM.resultMenu } };
    }
    v.mode = busy(m) ? 'busy' : m.mode;
    G.view(m, v);                                                     // [genre:core] v.gx: danger, terrain window, strip, banners, prompts, panel
    X.view(m, v);                                                     // [mapx:model] v.mx: the fog, the wave marks, its banners; hidden foes left out
    F.view(m, v);                                                     // [fh:model] v.fh: the facing select; the terrain window's height
    CXV.view(m, v);                                                   // [cx:model] v.cx: charge areas, the charge strip, carried units, the pick
    if (m.scene === 'map' || m.scene === 'result') layout(v, { keep: keepCells(m, v) });   // [uiclear] ONE placement system: every box on the map (place.js), the result's too
    return v;
  }
  /** [uiclear] The cells a box must never cover (place.js rule b; the cursor is read from the view): the selected unit, the aim and every cell it
   *  hits, the two units of an exchange, the unit read about at the start of a phase. */
  function keepCells(m, v) {
    const s = m.sim, out = [];
    const cellOf = (id) => { const u = unitById(s, id); return u && u.alive !== false && u.cell >= 0 ? u.cell : -1; };
    if (m.sel && !busy(m) && m.mode !== 'free' && m.mode !== 'peek') out.push(cellOf(m.sel.unit));
    if (!busy(m) && m.sel && m.target && (m.mode === 'target' || m.mode === 'forecast')) {
      const u = unitById(s, m.sel.unit), tc = m.target.cells[m.target.i];
      out.push(tc);
      if (u) for (const id of targetsOf(s, u.id, m.target.move, u.cell, tc)) out.push(cellOf(id));
    }
    if (!busy(m) && m.mode === 'throwTarget' && m.target) out.push(m.target.cells[m.target.i]);
    if (m.duel) out.push({ cell: cellOf(m.duel.a), wide: true }, { cell: cellOf(m.duel.d), wide: true });   // (the whole follower's width)
    if (m.solo && v.solo) out.push({ cell: cellOf(m.solo), wide: true });
    if (m.duelWas && m.duelWas !== m.duel) for (const id of [m.duelWas.a, m.duelWas.d]) if (!m.duel || (id !== m.duel.a && id !== m.duel.d)) out.push({ cell: cellOf(id), wide: true });
    return out;
  }

  /** A game already on the map (the campaign skips this stage's own title): a new game on `seed`, or `save` ({ seed, commands }) resumed. */
  function begin(seed, save = null, opts = null) {
    const m = init(seed);
    if (save && Number.isInteger(save.seed) && Array.isArray(save.commands) && save.commands.length) resume(m, save); else { newGame(m, seed, false, featFor(null), !!(opts && opts.skipIntro), !!(opts && opts.ballHint) /* [ballblock] */); if (save) G.restore(m, save); /* [genre:core] */ }
    m.games = 1;
    return m;
  }

  return {
    init, begin, press, pointer, tick, view,
    /** [cx:model] (tests) the shown units rebuilt from m.sim after a test placed units by hand. */
    resync: (m0) => { const m = clone(m0); m.shown = null; syncShown(m); return m; },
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
    /** The ROM move animation of the current strike played as a cut-in (anim.js): the strike goes straight to its contact frame. */
    cutDone: (m0, sid) => { const m = clone(m0); if (m.cur && m.cur.k === 'strike' && m.cur.sid === sid) m.cur.cut = 1; return m; },
    /** The current strike that has not started yet (anim.js asks whether to play its ROM move animation): { sid, move, unit, target, hit, smove } or null. */
    strikeNow: (m) => (m && m.cur && m.cur.k === 'strike' && m.cur.t <= 1 && !m.cur.cut ? { sid: m.cur.sid, move: m.cur.move, unit: m.cur.unit, target: m.cur.target, hit: m.cur.hit, smove: m.cur.smove } : null),
    genreSave: (m) => G.saveOf(m),                                   // [genre:core] what a campaign save keeps of m.gx
    setSpeed: (m0, sp) => { const m = clone(m0); if (!m.gx) G.fresh(m); m.gx.speed = sp; return m; },   // [genre:tempo]
    /** (tfix-4) the presentation settings kept by the page: anim 'on' | 'map' | 'off', tick (the map cursor's sound) true / false */
    setPrefs: (m0, p) => { const m = clone(m0); if (!m.gx) G.fresh(m); if (p && p.anim) m.gx.anim = p.anim; if (p && typeof p.tick === 'boolean') m.gx.tick = p.tick; return m; },
    // [track-b:prep] begin -- PREPARATIONS' map (campaign.js): the stage exactly as FIGHT will begin it on `seed` (the same units on the same cells), on
    // the map with nothing queued (no intro, no banner): the cursor, the unit window and the STATUS screen of any unit, read-only
    preview: (seed) => { const m = init(seed); newGame(m, seed); m.queue = []; m.cur = null; m.games = 1; m.shown = null; syncShown(m); m.preview = true; return m; },   // (tfix-4) everyone shown: the send-out is FIGHT's
    // [track-b:prep] end
  };
}
