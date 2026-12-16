// pokemonTactics/js/support.js -- [track-b:support] FIRE EMBLEM'S SUPPORTS. SITE RULES (RULES.md "Supports"): two party members who fight side by side
// build friendship points (stored per PAIR in the run: run.sup); the points make a rank (C / B / A); a ranked pair gives each of the two a small HIT and
// AVO bonus while both stand within SUPPORT.range tiles of each other. The bonus is a battle rule, so it goes through the sim: the ranks are written
// onto the deployed members when the battle begins (member.bond, units.js memberUnits copies it onto the unit as u.bond = [[partnerId, rank], ...]),
// so the sim state carries them, a saved battle replays with the ranks it began with, and combat.js reads them from the state (supportOf).
//
//   pairKey(i, j)                         'i-j' with i < j: the run.sup key of roster members i and j
//   rankOf(points)                        0 (none) / 1 (C) / 2 (B) / 3 (A)
//   bondsFor(sup, deploy)                 -> per deployed slot k: [[l, rank], ...] (l: the partner's slot), the ranks as they stand now
//   supportOf(state, u)                   -> { hit, avo, n } the bonus unit u has in `state` right now (0 when it has no bond or no partner is near)
//   pointsOf(events, cells0, deploy, W)   -> { 'i-j': points } earned in one battle (per pair, at most SUPPORT.perBattle): +1 for every damaging hit a
//                                            party member makes while a partner stands next to it (4-neighbour), + the same for the partner
//   addPoints(sup, earned)                -> { sup, ups: [{ a, b, rank }] } the new totals and every pair whose rank went up
//   remapSwap(sup, a, b)                  the keys of roster members a and b exchanged (the party screen's SWAP)
// Pure ES module: no DOM, no clock, no randomness.

export const SUPPORT = Object.freeze({
  ranks: Object.freeze([0, 5, 15, 30]),       // points needed for C, B, A (index = rank)
  bonus: Object.freeze([0, 5, 10, 15]),       // HIT and AVO a partner of that rank within range gives
  cap: 20,                                     // the most HIT / AVO all partners together give
  range: 3,                                    // tiles (Manhattan) between the two
  perBattle: 4,                                // the most points one pair can earn in one battle
});
export const RANK_WORD = Object.freeze(['', 'rankC', 'rankB', 'rankA']);

export const pairKey = (i, j) => (i < j ? i + '-' + j : j + '-' + i);
export function rankOf(points) { let r = 0; for (let k = 1; k < SUPPORT.ranks.length; k++) if ((points | 0) >= SUPPORT.ranks[k]) r = k; return r; }

/** The ranks of the deployed members (deploy: roster indices in slot order), as bond lists by slot. */
export function bondsFor(sup, deploy) {
  const out = deploy.map(() => []);
  for (let k = 0; k < deploy.length; k++) for (let l = k + 1; l < deploy.length; l++) {
    const r = rankOf(sup ? sup[pairKey(deploy[k], deploy[l])] : 0);
    if (r > 0) { out[k].push([l, r]); out[l].push([k, r]); }
  }
  return out;
}

export function supportOf(state, u) {
  const none = { hit: 0, avo: 0, n: 0 };
  if (!state || !u || !Array.isArray(u.bond) || !u.bond.length || !u.alive || u.cell < 0 || !state.terrain) return none;
  const W = state.terrain.w, ux = u.cell % W, uy = (u.cell / W) | 0;
  let b = 0, n = 0;
  for (const [pid, rank] of u.bond) {
    const p = state.units.find((x) => x.id === pid);
    if (!p || !p.alive || p.cell < 0) continue;
    const d = Math.abs((p.cell % W) - ux) + Math.abs(((p.cell / W) | 0) - uy);
    if (d <= SUPPORT.range) { b += SUPPORT.bonus[rank] | 0; n++; }
  }
  b = Math.min(SUPPORT.cap, b);
  return { hit: b, avo: b, n };
}

/** The points one battle earned. events: the whole battle's sim events in order; cells0: each unit id's starting cell; deploy: roster indices by
 *  slot; W: the map width. A unit's cell follows its move / cancel / rescue / unload events; a fainted unit stops counting. */
export function pointsOf(events, cells0, deploy, W) {
  const cell = { ...cells0 }, earned = {};
  const near = (a, b) => cell[a] >= 0 && cell[b] >= 0 && Math.abs((cell[a] % W) - (cell[b] % W)) + Math.abs(((cell[a] / W) | 0) - ((cell[b] / W) | 0)) === 1;
  const slots = deploy.map((_, k) => 'P' + k);
  for (const e of events || []) {
    if (e.t === 'move') cell[e.unit] = e.to;
    else if (e.t === 'cancel') cell[e.unit] = e.to;
    else if (e.t === 'faint') cell[e.unit] = -1;
    else if (e.t === 'rescue') cell[e.target] = -1;            // [cx:support] a carried unit is off the map: it stands beside no one
    else if (e.t === 'unload') cell[e.target] = e.cell;        // [cx:support] set down (DROP, or its carrier fell): it stands there now
    else if (e.t === 'hit' && !e.counter && !e.status && e.damage > 0 && e.unit && e.unit[0] === 'P') {
      const k = Number(e.unit.slice(1));
      for (let l = 0; l < slots.length; l++) {
        if (l === k || !near(e.unit, slots[l])) continue;
        const key = pairKey(deploy[k], deploy[l]);
        earned[key] = Math.min(SUPPORT.perBattle, (earned[key] | 0) + 1);
      }
    }
  }
  return earned;
}

export function addPoints(sup0, earned) {
  const sup = { ...(sup0 || {}) }, ups = [];
  for (const [key, pts] of Object.entries(earned || {})) {
    const before = sup[key] | 0, after = Math.min(SUPPORT.ranks[SUPPORT.ranks.length - 1], before + (pts | 0));
    sup[key] = after;
    const r0 = rankOf(before), r1 = rankOf(after);
    if (r1 > r0) { const [a, b] = key.split('-').map(Number); ups.push({ a, b, rank: r1 }); }
  }
  return { sup, ups };
}

export function remapSwap(sup, a, b) {
  if (!sup) return sup;
  const out = {}, f = (i) => (i === a ? b : i === b ? a : i);
  for (const [key, pts] of Object.entries(sup)) { const [i, j] = key.split('-').map(Number); out[pairKey(f(i), f(j))] = pts; }
  return out;
}

/** A run.sup read from a save: only 'i-j' keys of members that exist, whole points 0..max. */
export function cleanSup(sup, n) {
  const out = {};
  if (!sup || typeof sup !== 'object' || Array.isArray(sup)) return out;
  const top = SUPPORT.ranks[SUPPORT.ranks.length - 1];
  for (const [key, pts] of Object.entries(sup)) {
    const m = /^(\d+)-(\d+)$/.exec(key);
    if (!m || !Number.isInteger(pts) || pts <= 0) continue;
    const i = Number(m[1]), j = Number(m[2]);
    if (i >= j || j >= n) continue;
    out[key] = Math.min(top, pts);
  }
  return out;
}
