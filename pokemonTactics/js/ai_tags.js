// pokemonTactics/js/ai_tags.js -- FOE AI TAGS (Fire Emblem's charge / hold / zone / guard / boss behaviour), a SITE RULE (RULES.md "Foe AI").
//
//   tags: env.aiTags = { trainers: ['zone', 'boss', ...] (by the unit's `trainer` index), extra: 'charge' } or null (every foe 'charge': the quick
//         battle and the wild battles). A unit with `extra` (a story stage's added wild Pokemon) or `wild` is 'charge'.
//   tagOf(u, tags)                      -> 'charge' | 'hold' | 'zone' | 'guard' | 'boss'
//   stance(state, u, tags)              -> { tag, mode }   mode: 'charge' (today's greedy AI + approach), 'hold' (attack only from where it stands,
//                                          never move), 'guard' (stay within 1 cell of its anchor), 'retreat' (below 1/3 HP: back to the anchor)
//   filterStops(state, u, stops, st)    -> the stops this stance may use (always at least the unit's own cell)
//   better(state, u, cand, best, st)    -> is `cand` ({ score, k, stop, tc }) better than `best`: the score first; a charging unit then FOCUSES FIRE
//                                          (on an equal score: a target already hurt first, then the lowest HP left after the expected hit)
//   idle(state, u, st)                  -> the commands when nothing is in reach: null = the old approach (charge); else [move?, wait]
//   stranded(state, u)                  -> the cell to walk toward when NO path leads from u to any foe (Sprout Tower 2F: the two halves of the floor
//                                          meet only across a wall): the cell of u's own walkable region nearest a foe in a straight line (ties: the
//                                          lower cell), or -1 when a path exists. A stranded zone foe does not wait to be found: it walks there.
//   strandStop(state, u, stops, goal)   -> the stop nearest `goal` by u's own path (stepTo, BFS over the reversed steps)
//   awake(state, u, tags)               a zone group (the same trainer) wakes while any member is hurt or down, or a player unit stands in the
//                                          group's danger cells (danger.js); it is derived from the state, so a replay decides it the same way
// Pure: reads a sim state; no DOM, no clock, no randomness (the AI draws nothing).

import { dangerOf } from './danger.js';
import { targetsOf, unitById } from './reach.js';
import { DIRS, stepTo } from './terrain.js';
import { actOn } from './rules_features.js';   // [act] the act-then-move rules (rule feature 'act')

export const TAGS = Object.freeze(['charge', 'hold', 'zone', 'guard', 'boss']);
const W = (s) => s.terrain.w;
const dist = (s, a, b) => Math.abs((a % W(s)) - (b % W(s))) + Math.abs(((a / W(s)) | 0) - ((b / W(s)) | 0));

export function tagOf(u, tags) {
  if (!tags || u.extra || u.wild) return 'charge';
  const t = tags.trainers && tags.trainers[u.trainer | 0];
  return TAGS.includes(t) ? t : 'charge';
}

/** (rules version 3) a ZONE party wakes on its own at this turn even if nobody came near (default WAKE_TURN; a stage's tags may carry `wake`), so a
 *  stage never stalls to TIME UP with a party asleep out of sight. */
export const WAKE_TURN = 4;
export function awake(state, u, tags) {
  const group = state.units.filter((x) => x.side === u.side && (x.trainer | 0) === (u.trainer | 0) && !x.extra && !x.wild && tagOf(x, tags) === 'zone');
  if (group.some((x) => !x.alive || x.hp < x.maxHp)) return true;
  if (actOn(state) && state.turn >= (tags && Number.isInteger(tags.wake) && tags.wake > 0 ? tags.wake : WAKE_TURN)) return true;
  // (rules version 3) the objective boss's party wakes the whole stage once the boss is hurt
  if (actOn(state) && state.objective && state.objective.kind === 'boss') { const b = state.units.find((x) => x.id === state.objective.unit); if (b && (!b.alive || b.hp < b.maxHp)) return true; }
  const foes = state.units.filter((x) => x.side !== u.side && x.alive && x.cell >= 0).map((x) => x.cell);
  if (!foes.length) return false;
  for (const g of group) {
    if (!g.alive) continue;
    const d = new Set(dangerOf(state, g.id));
    if (foes.some((c) => d.has(c))) return true;
  }
  return false;
}

function region(state, u) {
  const t = state.terrain, seen = new Uint8Array(t.w * t.h), q = [u.cell];
  seen[u.cell] = 1;
  for (let i = 0; i < q.length; i++) for (const d of DIRS) { const st = stepTo(t, u, q[i], d); if (st && !seen[st.to]) { seen[st.to] = 1; q.push(st.to); } }
  return q;
}
export function stranded(state, u) {
  const foes = state.units.filter((x) => x.side !== u.side && x.alive && x.cell >= 0);
  if (!foes.length || u.cell < 0) return -1;
  const cells = region(state, u), inR = new Set(cells);
  for (const f of foes) { if (inR.has(f.cell)) return -1; for (const d of DIRS) { const st = stepTo(state.terrain, u, f.cell, d); if (st && inR.has(st.to)) return -1; } }
  let best = -1, bd = Infinity;
  for (const c of cells) { let d = Infinity; for (const f of foes) d = Math.min(d, dist(state, c, f.cell)); if (d < bd || (d === bd && c < best)) { bd = d; best = c; } }
  return best;
}
export function strandStop(state, u, stops, goal) {
  const t = state.terrain, n = t.w * t.h, rev = Array.from({ length: n }, () => []);
  for (let a = 0; a < n; a++) for (const d of DIRS) { const st = stepTo(t, u, a, d); if (st) rev[st.to].push([a, st.cost]); }
  const D = new Array(n).fill(-1), done = new Uint8Array(n);
  D[goal] = 0;
  for (;;) {
    let cur = -1;
    for (let i = 0; i < n; i++) if (D[i] >= 0 && !done[i] && (cur < 0 || D[i] < D[cur])) cur = i;
    if (cur < 0) break;
    done[cur] = 1;
    for (const [a, k] of rev[cur]) if (D[a] < 0 || D[cur] + k < D[a]) D[a] = D[cur] + k;
  }
  let best = u.cell;
  for (const c of stops) if (D[c] >= 0 && (D[best] < 0 || D[c] < D[best])) best = c;
  return best;
}

export function stance(state, u, tags) {
  const tag = tagOf(u, tags);
  if (tag === 'hold') return { tag, mode: 'hold' };
  if (tag === 'zone') return { tag, mode: awake(state, u, tags) || stranded(state, u) >= 0 ? 'charge' : 'hold' };
  // (rules version 3) BOSS: holds its ground near its spot (within 1 cell, Fire Emblem's throne) but strikes anything it can reach from there and
  // never retreats; mode 'boss' is 'guard' for the stops and 'charge' for the tie-breaks (focus fire)
  if (tag === 'boss' && actOn(state)) return { tag, mode: Number.isInteger(u.anchor) && u.anchor >= 0 ? 'boss' : 'hold' };
  if (tag === 'guard' || tag === 'boss') {
    if (Number.isInteger(u.anchor) && u.anchor >= 0 && u.hp * 3 < u.maxHp) return { tag, mode: 'retreat' };
    return { tag, mode: Number.isInteger(u.anchor) && u.anchor >= 0 ? 'guard' : 'hold' };
  }
  return { tag, mode: 'charge' };
}

export function filterStops(state, u, stops, st) {
  if (st.mode === 'charge') return stops;
  if (st.mode === 'hold') return [u.cell];
  const here = dist(state, u.cell, u.anchor);
  if (st.mode === 'retreat') {
    let best = u.cell, bd = here;
    for (const c of stops) { const d = dist(state, c, u.anchor); if (d < bd) { bd = d; best = c; } }
    return [best];
  }
  const lim = Math.max(1, here);                                  // guard / boss: within 1 of the anchor (or no farther than now, if it starts farther)
  const out = stops.filter((c) => dist(state, c, u.anchor) <= lim);
  return out.length ? out : [u.cell];
}

export function better(state, u, cand, best, st) {
  if (!best) return true;
  if (cand.score !== best.score) return cand.score > best.score;
  // (rules version 3) an equal score: the stop fewer of your units can strike next phase, then the better terrain (DEF + AVO), then (below) focus
  // fire; the lower cell keeps the tie (the loops run in cell order). Fire Emblem Heroes' documented tie-breaks, threat first.
  if (Number.isInteger(cand.threat) && Number.isInteger(best.threat) && cand.threat !== best.threat) return cand.threat < best.threat;
  if (Number.isInteger(cand.cover) && Number.isInteger(best.cover) && cand.cover !== best.cover) return cand.cover > best.cover;
  if (st.mode !== 'charge' && st.mode !== 'boss') return false;
  const info = (c) => {
    const id = targetsOf(state, u.id, c.k, c.stop, c.tc)[0], t = id ? unitById(state, id) : null;
    return t ? { hurt: t.hp < t.maxHp ? 1 : 0, left: t.hp - Math.floor((c.exp | 0) / 100) } : { hurt: 0, left: Infinity };
  };
  const a = info(cand), b = info(best);
  if (a.hurt !== b.hurt) return a.hurt > b.hurt;
  return a.left < b.left;
}

export function idle(state, u, st) {
  if (st.mode === 'charge') return null;
  if (st.mode === 'boss') return [{ t: 'wait', unit: u.id }];
  const stops = st.mode === 'hold' || u.moved ? [u.cell] : null;
  if (stops) return [{ t: 'wait', unit: u.id }];
  return null;                                                    // guard / retreat: the caller walks to the filtered stop nearest the anchor
}

/** guard / retreat with nothing to hit: the allowed stop nearest the anchor (ties: the lower cell). */
export function homeStop(state, u, allowed) {
  let best = u.cell, bd = dist(state, u.cell, u.anchor);
  for (const c of allowed) { const d = dist(state, c, u.anchor); if (d < bd || (d === bd && c < best && best !== u.cell)) { bd = d; best = c; } }
  return best;
}
