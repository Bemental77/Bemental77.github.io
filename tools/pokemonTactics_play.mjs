// tools/pokemonTactics_play.mjs -- A SCRIPTED PLAYER for the pokemonTactics tests (TEST-ONLY). It plays the player's side by pressing the same buttons a
// person would: given the game's model (model.js, plain JSON), next() says which ONE button to press next ('up' 'down' 'left' 'right' 'a' 'b'), or 'tick'
// when the game is showing something (an animation, a message, the enemy phase) and only time is needed, or null when the stage is over.
//
// THE PLAN for a unit is greedy and deterministic and uses THE ENEMY AI'S OWN SCORES (foe_ai.js scoreCandidate / scoreStatus, side-agnostic): among every
// cell it can stop on, every damaging move with PP and every cell that move can be aimed at, the best score (expected damage + knock-out bonus - the
// counter it walks into; an aim that only hits allies is skipped), then the status moves, which replace it only when worth strictly more; ties to the lower
// stop, then move, then cell. With no target in reach it walks to the stop nearest a foe and waits. (Before the status layer it scored damage only; the
// AI now lowers stats and inflicts status, so a damage-only player was no longer a fair witness of what a person can win.) The plan is carried out with the cursor, the menus, the target cycle and the forecast's A, exactly as by keys.
//
//   import { makePlayer } from './pokemonTactics_play.mjs';
//   const p = makePlayer(game);            // game = pokemonTactics/js/game.js buildGame(...)
//   const key = p.next(model);             // one button, 'tick', or null
//   p.log                                  // the plans it made: [{ unit, stop, k, tc }]

import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tm = (n) => import(pathToFileURL(path.join(root, 'pokemonTactics', 'js', n)).href);
const { reach, shapeCells, targetsOf, unitById } = await tm('reach.js');
const { DIRS, stepTo } = await tm('terrain.js');
const { nearestFoeFace } = await tm('facing.js');   // [fh]

/** [genre] What it costs unit u to walk from each cell to a cell next to a foe, by u's own steps (stepTo over the reversed step graph, as foe_ai.js
 *  approach does): a person walks AROUND a wall, so the plan does too (a straight-line distance walked the squad into the Violet Gym's dead ends). */
function walkCost(s, u, foes) {
  const t = s.terrain, n = t.w * t.h, rev = Array.from({ length: n }, () => []);
  for (let a = 0; a < n; a++) for (const dir of DIRS) { const st = stepTo(t, u, a, dir); if (st) rev[st.to].push([a, st.cost]); }
  const dist = new Array(n).fill(-1), done = new Array(n).fill(false);
  for (const f of foes) dist[f.cell] = 0;
  for (;;) {
    let cur = -1;
    for (let i = 0; i < n; i++) if (dist[i] >= 0 && !done[i] && (cur < 0 || dist[i] < dist[cur])) cur = i;
    if (cur < 0) break;
    done[cur] = true;
    for (const [a, k] of rev[cur]) { const nc = dist[cur] + k; if (dist[a] < 0 || nc < dist[a]) dist[a] = nc; }
  }
  return dist;
}
const { scoreCandidate, scoreStatus } = await tm('foe_ai.js');

export function planFor(game, s, uid) {
  const u = unitById(s, uid), W = s.terrain.w, combat = game.combat;
  const stops = u.moved ? [u.cell] : reach(s, uid).stops;
  let best = null;
  for (const stop of stops) {
    for (let k = 0; k < u.moves.length; k++) {
      const mv = u.moves[k];
      if (mv.kind !== 'damage' || !(mv.pp > 0)) continue;
      for (const tc of shapeCells(s, uid, k, stop)) {
        const sc = scoreCandidate(s, u, k, stop, tc, combat);
        if (!sc || (sc.exp <= 0 && sc.ko === 0)) continue;
        if (!best || sc.score > best.score) best = { score: sc.score, stop, k, tc, exp: sc.exp };
      }
    }
  }
  for (const stop of stops) {
    for (let k = 0; k < u.moves.length; k++) {
      const mv = u.moves[k];
      if (!(mv.kind === 'status' || (!s.plain && mv.kind === 'foeStat')) || !(mv.pp > 0)) continue;   // (rules version 3: stat drops too, as the foe AI)
      for (const tc of shapeCells(s, uid, k, stop)) {
        const sc = scoreStatus(s, u, k, stop, tc, combat);
        const bar = best && mv.kind === 'foeStat' && Number.isInteger(best.exp) ? Math.max(best.score, best.exp) : best ? best.score : -Infinity;   // (as foe_ai.js)
        if (sc && (!best || sc.score > bar)) best = { score: sc.score, stop, k, tc };
      }
    }
  }
  if (best) return { unit: uid, stop: best.stop, k: best.k, tc: best.tc };
  const foes = s.units.filter((o) => o.alive && o.side !== u.side);
  const walk = walkCost(s, u, foes);                                  // [genre] by path, not by straight line
  let stop = u.cell, bd = Infinity;
  for (const c of stops) {
    let d = walk[c] >= 0 ? walk[c] * 1000 : Infinity;
    if (d === Infinity) for (const f of foes) d = Math.min(d, 1000000 + Math.abs((c % W) - (f.cell % W)) + Math.abs(((c / W) | 0) - ((f.cell / W) | 0)));
    if (d < bd) { bd = d; stop = c; }
  }
  return { unit: uid, stop, k: null, tc: null };
}

export function makePlayer(game) {
  const T = game.tactics;
  let plan = null;
  const log = [];
  function toward(cur, goal, W) {
    const cx = cur % W, cy = (cur / W) | 0, gx = goal % W, gy = (goal / W) | 0;
    if (cx < gx) return 'right'; if (cx > gx) return 'left'; if (cy < gy) return 'down'; if (cy > gy) return 'up';
    return null;
  }
  function next(m) {
    const v = T.view(m);
    if (v.scene === 'title') return v.title.menu.cursor === 0 ? 'a' : 'up';
    if (v.scene === 'result') return null;
    if (v.mode === 'busy' || m.sim.phase !== 0) return 'tick';
    const s = m.sim, W = s.terrain.w;
    switch (v.mode) {
      case 'free': {
        if (!plan || plan.turn !== s.turn || !unitById(s, plan.unit).alive || unitById(s, plan.unit).acted) {
          const u = s.units.filter((x) => x.side === 0 && x.alive && !x.acted).sort((a, b) => a.slot - b.slot)[0];
          if (!u) return 'tick';
          plan = { ...planFor(game, s, u.id), turn: s.turn }; log.push(plan);
        }
        const u = unitById(s, plan.unit);
        return toward(m.cursor, u.cell, W) || 'a';
      }
      case 'select': if (m.sel && m.sel.canto && (!plan || plan.unit !== m.sel.unit)) return 'b';   // (integrated v1) a unit left in Canto by something this player did not plan (a THROW through the menus): B = WAIT
        return toward(m.cursor, plan.stop, W) || 'a';
      case 'action': {
        // rows are found by id (FIGHT / STATUS / WAIT), never by position
        const rowOf = (id) => v.menu.rows.findIndex((r) => r.id === id);
        if (v.menu.rows[rowOf('fight')].disabled && plan.k !== null) { plan.k = null; }
        if (plan.k !== null && unitById(s, plan.unit).cell !== plan.stop) plan.k = null;   // [integrate] an AMBUSH (fog.js) stopped the walk short: the planned target may be out of reach, so wait
        const w2 = plan.k === null ? rowOf('wait') : rowOf('fight');
        return v.menu.cursor === w2 ? 'a' : (v.menu.cursor < w2 ? 'down' : 'up');
      }
      case 'moves': return v.moves.cursor === plan.k ? 'a' : (v.moves.cursor < plan.k ? 'down' : 'up');
      case 'target': return m.cursor === plan.tc ? 'a' : 'right';
      case 'forecast': return v.forecast.chips[0].on ? 'a' : 'left';
      case 'face': { const want = nearestFoeFace(s, unitById(s, m.fh.unit), unitById(s, m.fh.unit).cell); return m.fh.dir === want ? 'a' : DIRS[want]; }   // [fh] FFT's facing select: look at the nearest foe (the AI's own rule), then WAIT
      default: return 'b';
    }
  }
  return { next, log, plan: () => plan };
}

/** Play a whole stage in Node through the model (no browser). -> { model, presses, ticks, winner } */
export function playStage(game, seed, { maxSteps = 200000, onPress = null, maxTurns = Infinity } = {}) {
  const T = game.tactics, p = makePlayer(game);
  let m = T.init(seed), presses = 0, ticks = 0;
  for (let i = 0; i < maxSteps; i++) {
    if (m.sim && m.sim.turn > maxTurns) break;                         // (maxTurns: a stand-off -- the last foe out of every reach -- stops here)
    const k = p.next(m);
    if (k === null) break;
    if (k === 'tick') { m = T.tick(m).model; ticks++; continue; }
    m = T.press(m, k).model; presses++;
    if (onPress) onPress(k, m);
  }
  // [afoot] timeUp: the campaign's TIME UP fired (a retreat, the stage left uncleared: genre.js); the bot plays on past it, so a stand-off still shows.
  // stalled: the loop stopped at maxTurns / maxSteps with no result -- a battle that cannot end (a test FAILS on it)
  const timeUp = !!(m.gx && m.gx.timeUp >= 2);
  return { model: m, presses, ticks, winner: m.result ? m.result.winner : null, player: p, timeUp, stalled: !m.result };
}
