// pokemonTactics/js/foe_ai.js -- greedy enemy-phase AI (CONTRACT.md section 9).
// CORE module. Pure: reads a sim State and the injected Combat (forecast only), returns the commands for ONE foe unit.
// Scores are integers in hundredths of HP. Every tie goes to the lower stop cell, then the lower move index, then the lower
// target cell (the loops run in that order and only a strictly better score replaces the best).

import { reach, shapeCells, targetsOf, strikes, unitById, movOf } from './reach.js';
import { DIRS, stepTo } from './terrain.js';
// [genre:ai] begin
import { stance, filterStops, better, idle, homeStop, stranded, strandStop } from './ai_tags.js';
// [genre:ai] end
import { ST, statusBlock, counterBlock } from './status.js';
import { cellFx } from './terrain_fx.js';
// [rules:break] begin
import { featOn, actOn } from './sim.js';   // [act] (actOn)
// [rules:break] end
import { fhOn, faceToward, nearestFoeFace } from './facing.js';   // [fh:ai]
// [cx:ai] begin -- rule feature 'charge' (charge_sim.js): the AI knows charge time, recharge and the telegraphed areas
import { pending as chargesPending } from './charge_sim.js';
/** Expected damage (hundredths of HP) the other side's PENDING charges would deal to `u` standing on `cell`: each charge whose telegraphed area holds
 *  the cell, at its forecast (a semi-invulnerable u only by a move that reaches it: combat.forecast says 0 otherwise). */
export function chargeThreat(state, u, cell, combat) {
  if (!featOn(state, 'charge')) return 0;
  let sum = 0;
  for (const p of chargesPending(state, 1 - u.side)) {
    if (p.cells.indexOf(cell) < 0) continue;
    const a = unitById(state, p.unit);
    if (a) sum += expOf(combat.forecast(a, { ...u, cell }, p.id, state));
  }
  return sum;
}
// [cx:ai] end

export const FOE_SIDE = 1;

/** xorshift32 -> fn(n) in [0, n); copied from ai.js createRng. Created per AI; M1 draws nothing from it. */
export function createRng(seed) {
  let s = seed >>> 0;
  s = Math.imul(s ^ (s >>> 16), 0x7feb352d) >>> 0; s = Math.imul(s ^ (s >>> 15), 0x846ca68b) >>> 0; s = (s ^ (s >>> 16)) >>> 0;
  s = s || 0x9e3779b9;
  const fn = (n) => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return n > 0 ? s % n : 0; };
  fn.state = () => s;
  return fn;
}

const expOf = (f) => Math.floor((f.min + f.max) * f.hitPct / 2);

/** The counter `u` would take standing at `stop`, from primary `p`, as sim.js decides it (rules version 3: none while p is asleep, frozen or
 *  flinched; paralysis lets 3 in 4 through, confusion 67 in 100): { exp (best expected damage), kill (the chance, 0..1, that it knocks u out) }. */
function counterRisk(state, p, u, stop, combat) {
  if (actOn(state) && counterBlock(p)) return { exp: 0, kill: 0 };
  let best = 0, kill = 0;
  for (let j = 0; j < p.moves.length; j++) {
    const pm = p.moves[j];
    if (pm.kind !== 'damage' || !(pm.pp > 0)) continue;
    if ((pm.chg || pm.rch) && featOn(state, 'charge')) continue;   // [cx:ai] a two-turn or recharge move is no counter (sim.js)
    if (!strikes(state, p.id, j, p.cell, stop)) continue;
    const f = combat.forecast(p, { ...u, cell: stop, ...(fhOn(state) ? { face: faceToward(state.terrain.w, stop, p.cell) } : {}) }, pm.id, state);   // [genre:terrain] (u as it would stand at stop) [fh:ai] (turned to its target)
    const e = expOf(f);
    if (e > best) best = e;
    const k = (f.hitPct / 100) * killShare(f, u.hp);
    if (k > kill) kill = k;
  }
  if (actOn(state)) {
    const go = (p.st === ST.PAR ? 0.75 : 1) * (p.conf > 0 ? 0.67 : 1);
    best = Math.floor(best * go); kill *= go;
  }
  return { exp: best, kill };
}
/** The share of the 16 damage rolls (min..max, evenly) that reach `hp`. */
function killShare(f, hp) {
  if (!(f.max >= hp)) return 0;
  if (f.min >= hp) return 1;
  return Math.min(1, Math.max(0, (f.max - hp + 1) / (f.max - f.min + 1)));
}

/** Score one candidate; null when it hits nobody. score = expected damage + the knock-out bonus - the expected counter - (rules version 3) the
 *  unit's own worth times the chance the counter knocks it out. The KO bonus is max(50, target max HP) x hit chance x the share of rolls that kill
 *  (version 2: a flat 50 x hit chance whenever the top roll could kill). */
export function scoreCandidate(state, u, k, stop, tc, combat) {
  const m = u.moves[k];
  const tids = targetsOf(state, u.id, k, stop, tc);
  if (!tids.length) return null;
  const v3 = actOn(state);   // [act]
  let exp = 0, ko = 0, primaryExp = 0, primaryHit = 0, primaryMax = 0, reached = 0;   // [cx:ai] (reached: targets the move can reach)
  for (let i = 0; i < tids.length; i++) {
    const t = unitById(state, tids[i]);
    const f = combat.forecast({ ...u, cell: stop }, t, m.id, state);          // [genre:terrain] (u as it would stand at stop)
    if (!(f.sinv && f.sinv.mult === 0)) reached++;                            // [cx:ai] in the air / underground out of this move's reach
    const e = expOf(f);
    if (t.side === u.side) exp -= e;
    else {
      exp += e;
      if (v3) ko += Math.floor(Math.max(50, t.maxHp) * f.hitPct * killShare(f, t.hp));
      else if (f.max >= t.hp) ko += 50 * f.hitPct;
    }
    if (i === 0) { primaryExp = e; primaryHit = f.hitPct; primaryMax = f.max; }
  }
  let counter = 0, death = 0;
  if ((m.target === 1 || m.target === 6) && !(m.chg && featOn(state, 'charge'))) {   // [cx:ai] a declared charge is never countered
    const p = unitById(state, tids[0]);
    if (primaryExp < p.hp * 100 && !((p.chg || p.sinv) && featOn(state, 'charge'))) {   // [cx:ai] (a charging unit does not counter)
      const r = counterRisk(state, p, u, stop, combat);
      counter = r.exp;
      if (v3) death = Math.floor(r.kill * (u.maxHp + u.hp) * 100);   // (its own worth: its HP now plus its max HP, in hundredths)
    }
    // [rules:break] begin -- a hit that would BREAK the target (sim.js breaks) takes its counter away whenever it lands
    if (counter > 0 && primaryMax > 0 && featOn(state, 'break') && combat.typeMult && p.side !== u.side && combat.typeMult(u, p, m.id) > 0x1000) { counter = Math.floor(counter * (100 - Math.min(100, primaryHit)) / 100); death = Math.floor(death * (100 - Math.min(100, primaryHit)) / 100); }
    // [rules:break] end
  }
  // [cx:ai] begin -- charge time: a charged move lands a turn later on whoever is still in its area (half its worth: the target may walk out);
  // a recharge move costs the next turn (a third of its worth); a stop inside the player's telegraphed area costs what that charge would deal
  if (featOn(state, 'charge')) {
    if (!reached && !m.chg) return null;                                      // nobody it could hit: not an attack at all (no swing at Fly / Dig)
    let sc = exp + ko - counter - death;
    if (m.chg) sc = Math.floor((exp + ko) / 2);
    else if (m.rch) sc -= Math.floor(exp / 3);
    sc -= chargeThreat(state, u, stop, combat);
    return { score: sc, exp, ko, counter, death };
  }
  // [cx:ai] end
  return { score: exp + ko - counter - death, exp, ko, counter, death };
}

/** What a status move is worth on its targets, in the same hundredths of HP as damage (site choice, RULES.md "Status"): a status the target can take
 *  is worth W percent of its current HP times the hit chance (sleep and freeze 50, paralysis and toxic 35, burn 30 or 40 on a target whose Attack
 *  is above its Sp. Atk, poison 25), confusion 30, each stage of a drop 6 while the stat is above -2. Nothing on a target that already has it. */
export const STATUS_W = Object.freeze({ [ST.SLP]: 50, [ST.FRZ]: 50, [ST.PAR]: 35, [ST.TOX]: 35, [ST.BRN]: 30, [ST.PSN]: 25, [ST.FBT]: 30 });
export function scoreStatus(state, u, k, stop, tc, combat) {
  const m = u.moves[k];
  const tids = targetsOf(state, u.id, k, stop, tc);
  if (!tids.length) return null;
  let score = 0;
  for (const id of tids) {
    const t = unitById(state, id);
    if (t.side === u.side) continue;
    const hit = combat.accuracy ? combat.accuracy({ ...u, cell: stop }, t, m.id, state) : 100;   // [genre:terrain] (u as it would stand at stop)
    let w = 0;
    if (m.inflict) { if (!statusBlock(t, m.inflict)) w = m.inflict === ST.BRN && t.stats.atk > t.stats.spa ? 40 : STATUS_W[m.inflict] | 0; }
    else if (m.conf) { if (!(t.conf > 0)) w = 30; }
    else if (m.foe) for (const st of Object.keys(m.foe)) if ((t.stages[st] | 0) > -2) w += 6 * Math.abs(m.foe[st]);
    score += Math.floor(t.hp * w * hit / 100);
  }
  return score > 0 ? { score } : null;
}

/** (rules version 3) What a self-targeted move is worth: a stat raise 6 per stage while the stat is below +2 (doubled while a player unit can reach
 *  the unit: Harden / Defense Curl when threatened), a heal the HP it restores, Protect / Endure / a screen 1/4 of the unit's HP when threatened. */
export function scoreSelf(state, u, k, threatened) {
  const m = u.moves[k];
  if (!m || m.kind !== 'selfStat' || !(m.pp > 0)) return null;
  let score = 0;
  if (m.sx === 'heal' || m.sx === 'rest') score = (m.sx === 'rest' ? u.maxHp - u.hp : Math.min(u.maxHp - u.hp, Math.floor(u.maxHp / (m.frac || 2)))) * 100 - (m.sx === 'rest' ? u.maxHp * 30 : 0);
  else if (m.sx) score = threatened && u.lastSx !== m.sx ? u.hp * 25 : 0;
  else for (const st of Object.keys(m.self || {})) if (m.self[st] > 0 && (u.stages[st] | 0) < 2) score += 6 * m.self[st] * u.hp * (threatened ? 2 : 1);
  return score > 0 ? { score } : null;
}

/** (rules version 3) For each cell, how many of the OTHER side's units could strike it next phase: the cells one of their damaging or status moves
 *  with PP reaches from one of their stops (as if they had not moved, and as if `u` were not on the map; a unit with no such move threatens nothing). */
function threatMap(state0, u) {
  const state = { ...state0, units: state0.units.filter((x) => x.id !== u.id) };   // (as if u had already left its cell: it does not shield itself)
  const n = state.terrain.w * state.terrain.h, out = new Array(n).fill(0);
  for (const o of state.units) {
    if (!o.alive || o.side === u.side || o.cell < 0) continue;
    const seen = new Set();
    const ks = [];
    o.moves.forEach((m, k) => { if ((m.kind === 'damage' || m.kind === 'status') && m.pp > 0) ks.push(k); });
    if (!ks.length) continue;
    for (const stop of reach(state, o.id, movOf(o, state)).stops) for (const k of ks) for (const c of shapeCells(state, o.id, k, stop)) seen.add(c);
    for (const c of seen) out[c]++;
  }
  return out;
}
/** The terrain bonus a stop gives the unit (terrain_fx.js DEF + AVO, no attacker): the AI's second tie-break. */
function coverOf(state, cell, u) { const f = cellFx(state, cell, u, null); return (f.def | 0) + (f.avo | 0); }

function approach(state, u, combat0 = null) {   // [cx:ai] (combat0: the telegraphed charges' threat)
  const t = state.terrain;
  const n = t.w * t.h;
  // dist[c] = what it costs THIS foe to walk from c to a player unit's cell, by its own forward steps (stepTo from c). Steps are not symmetric (a
  // ledge is one-way), so the search runs over the REVERSED step graph: an edge a -> b of cost k is stored at b as (a, k), and the multi-source
  // Dijkstra from the player cells relaxes a from b. (Searching outward with stepTo from the players measured the players' walk toward the foe,
  // which jumps ledges the foe can never climb back: the foe walked into the dead end below a ledge and stayed there.)
  const rev = Array.from({ length: n }, () => []);
  for (let a = 0; a < n; a++) {
    for (const dir of DIRS) {
      const s = stepTo(t, u, a, dir);
      if (s) rev[s.to].push([a, s.cost]);
    }
  }
  const dist = new Array(n).fill(-1), done = new Array(n).fill(false);
  for (const o of state.units) if (o.alive && o.side !== u.side && o.cell >= 0) dist[o.cell] = 0;
  for (;;) {
    let cur = -1;
    for (let i = 0; i < n; i++) if (dist[i] >= 0 && !done[i] && (cur < 0 || dist[i] < dist[cur])) cur = i;
    if (cur < 0) break;
    done[cur] = true;
    for (const [a, k] of rev[cur]) {
      const nc = dist[cur] + k;
      if (dist[a] < 0 || nc < dist[a]) dist[a] = nc;
    }
  }
  const r = reach(state, u.id);
  let best = -1;
  const safe = combat0 ? r.stops.filter((c) => !chargeThreat(state, u, c, combat0)) : r.stops;   // [cx:ai] step out of (never into) a telegraphed charge
  for (const c of (safe.length ? safe : r.stops)) {                                  // stops ascend (start included), so a tie keeps the lower cell
    if (dist[c] < 0) continue;
    if (best < 0 || dist[c] < dist[best]) best = c;
  }
  // [genre:ai] begin -- no player reachable at any distance: walk toward the nearest cell of its own region (ai_tags.js stranded), else stay
  if (best < 0) { const goal = stranded(state, u); best = goal >= 0 ? strandStop(state, u, r.stops, goal) : u.cell; }
  // [genre:ai] end
  const out = [];
  if (best !== u.cell) out.push({ t: 'move', unit: u.id, to: best });
  out.push({ t: 'wait', unit: u.id });
  return out;
}

export function createFoeAi({ seed = 0, tags = null } = {}) {   // [genre:ai] tags: env.aiTags (ai_tags.js)
  const rng = createRng(seed);
  const api = {   // [fh:ai] (named, so nextCommands can call nextCommands0)
    rng,
    /** Commands for the first foe unit (by slot) that can act; [{t:'end'}] when none can; [] outside the foe phase. */
    // [fh:ai] begin -- with facing on, a WAIT turns the foe toward the nearest unit of yours (seen from where it ends its walk), so its back is not left open
    nextCommands(state, combat) {
      const out = api.nextCommands0(state, combat);
      if (!fhOn(state)) return out;
      return out.map((c, i) => {
        if (c.t !== 'wait') return c;
        const u = unitById(state, c.unit), mv = out.slice(0, i).reverse().find((x) => x.t === 'move' && x.unit === c.unit);
        return { ...c, face: nearestFoeFace(state, u, mv ? mv.to : u.cell) };
      });
    },
    // [fh:ai] end
    nextCommands0(state, combat) {
      if (state.over || state.phase !== FOE_SIDE) return [];
      const v3 = actOn(state);
      const ready = state.units.filter((x) => x.side === FOE_SIDE && x.alive && (!x.acted || (v3 && (x.canto | 0) > 0))).sort((a, b) => a.slot - b.slot);
      if (!ready.length) return [{ t: 'end' }];
      const u = ready[0];
      const threat = v3 ? threatMap(state, u) : null;
      // (rules version 3) a unit that has acted and kept some MOV (act, then move): it steps to the stop the fewest of your units can reach (ties:
      // where it stands, then the lower cell); none safer: it waits
      if (u.acted) {
        const sa = stance(state, u, tags);                       // (its tag still holds: a hold / guard / boss unit keeps to its ground)
        if (sa.mode === 'hold') return [{ t: 'wait', unit: u.id }];
        const stops = sa.mode === 'charge' ? reach(state, u.id).stops : filterStops(state, u, reach(state, u.id).stops, sa);
        let best = u.cell;
        for (const c of stops) if ((threat[c] | 0) < (threat[best] | 0)) best = c;
        return best !== u.cell ? [{ t: 'move', unit: u.id, to: best }] : [{ t: 'wait', unit: u.id }];
      }
      // [genre:ai] begin -- the unit's tag decides which stops it may use (hold / zone asleep: its own cell; guard / boss: near its anchor)
      const st = stance(state, u, tags);
      const stops = u.moved ? [u.cell] : filterStops(state, u, reach(state, u.id).stops, st);
      // [genre:ai] end
      const tie = (c) => (threat ? { threat: threat[c] | 0, cover: coverOf(state, c, u) } : {});
      let best = null;
      for (const stop of stops) {
        for (let k = 0; k < u.moves.length; k++) {
          const m = u.moves[k];
          if (m.kind !== 'damage' || !(m.pp > 0)) continue;
          for (const tc of shapeCells(state, u.id, k, stop)) {
            const sc = scoreCandidate(state, u, k, stop, tc, combat);
            if (!sc) continue;
            const cand = { score: sc.score, stop, k, tc, exp: sc.exp, ko: sc.ko, death: sc.death | 0, ...tie(stop) };
            if (better(state, u, cand, best, st)) best = cand;     // [genre:ai] the score, then focus fire (ai_tags.js better)
          }
        }
      }
      // (rules version 3) an attack whose counter may KILL the attacker, worth nothing or less once that risk is counted, and that kills nothing, is not
      // taken: the unit holds, approaches or retreats instead (a foe no longer walks into a counter expected to kill it). An even trade is still taken.
      if (v3 && best && best.score <= 0 && best.death > 0 && !(best.ko > 0) && st.mode !== 'boss') best = null;   // (a boss always fights)
      // then the status moves (rules version 3: stat drops -- Leer, Growl, String Shot -- too): one replaces the best attack only when worth
      // strictly more (ties keep the attack)
      for (const stop of stops) {
        for (let k = 0; k < u.moves.length; k++) {
          const sm = u.moves[k];
          if (!(sm.kind === 'status' || (v3 && sm.kind === 'foeStat')) || sm.pp <= 0) continue;
          for (const tc of shapeCells(state, u.id, k, stop)) {
            const sc = scoreStatus(state, u, k, stop, tc, combat);
            // (rules version 3) a stat drop replaces an attack only when worth more than the attack's whole expected damage (its counter not
            // subtracted): Leer / Growl are for when there is nothing better to hit, so two equal units do not trade debuffs forever
            const bar = best && sm.kind === 'foeStat' && Number.isInteger(best.exp) ? Math.max(best.score, best.exp) : best ? best.score : -Infinity;
            if (sc && (!best || sc.score > bar)) best = { score: sc.score, stop, k, tc };
          }
        }
      }
      // (rules version 3) self moves (Harden, Recover, Protect ...), used where it stands
      if (v3) {
        const here = threat[u.cell] | 0;
        for (let k = 0; k < u.moves.length; k++) {
          const sc = scoreSelf(state, u, k, here > 0);
          if (sc && (!best || sc.score > best.score)) best = { score: sc.score, stop: u.cell, k, tc: u.cell };
        }
      }
      // [genre:ai] begin -- nothing to hit: hold waits, guard / boss walk back toward the anchor, charge approaches (path distance)
      if (!best && !u.moved && st.mode === 'boss') {             // (rules version 3) the boss: the best-covered stop it may use (terrain DEF + AVO), else its spot
        let h = homeStop(state, u, stops);
        for (const c of stops) if (coverOf(state, c, u) > coverOf(state, h, u)) h = c;
        return h !== u.cell ? [{ t: 'move', unit: u.id, to: h }, { t: 'wait', unit: u.id }] : [{ t: 'wait', unit: u.id }];
      }
      if (!best && !u.moved && (st.mode === 'guard' || st.mode === 'retreat')) { const h = homeStop(state, u, stops); return h !== u.cell ? [{ t: 'move', unit: u.id, to: h }, { t: 'wait', unit: u.id }] : [{ t: 'wait', unit: u.id }]; }
      if (!best && idle(state, u, st)) return idle(state, u, st);
      // [genre:ai] end
      // (rules version 3) a charging unit below a third of its HP with nothing worth doing pulls back to the stop the fewest of your units reach
      if (!best && v3 && !u.moved && u.hp * 3 < u.maxHp) {
        let safe = u.cell;
        for (const c of stops) if ((threat[c] | 0) < (threat[safe] | 0)) safe = c;
        return safe !== u.cell ? [{ t: 'move', unit: u.id, to: safe }, { t: 'wait', unit: u.id }] : [{ t: 'wait', unit: u.id }];   // (nowhere safer: it holds)
      }
      if (!best) return u.moved ? [{ t: 'wait', unit: u.id }] : approach(state, u, featOn(state, 'charge') ? combat : null);   // [cx:ai]
      const out = [];
      if (best.stop !== u.cell) out.push({ t: 'move', unit: u.id, to: best.stop });
      out.push({ t: 'fight', unit: u.id, move: best.k, target: best.tc });
      return out;
    },
  };
  return api;   // [fh:ai]
}
