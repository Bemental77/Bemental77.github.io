// pokemonTactics/js/deploy_limit.js -- [deploy5] HOW MANY POKEMON YOU MAY DEPLOY IN THE CAMPAIGN, by the badges you hold (rule feature 'deploy5').
//
// The owner (2026-12-16): "The amount of pokemon you are allowed to have out is based on badges, maybe it goes to 5 pokemon out at a time after
// misty, maybe later, maybe just part of the campaign". So in the CAMPAIGN (story stages and the world map's wild battles) the limit is 4, and 5 once
// you hold Misty's badge. Quick battle, VERSUS, the Tower, the Trainer Center and online keep their own 4 (this file is not read there).
//
//   DEPLOY_BY_BADGES[region]          [[badges held, limit], ...] ascending: the limit is the last step whose badge count you have reached
//   DEPLOY_BASE                       4: a region with no row, a build without 'deploy5', and every battle saved before it
//   DEPLOY_MAX                        the largest limit in the table (5)
//   deployLimit(region, badges)       the limit for that many badges in that region
//   badgesHeld(region, clearedIds)    the badges a run holds: its cleared gym-leader stages (mart.js badgesOf, the Mart's own rule: RULES.md
//                                     "Money, Marts, items" -- a badge is a cleared gym-leader stage, whose ROM post-battle script gives the badge)
//   limitFor(region, clearedIds)      deployLimit(region, badgesHeld(region, clearedIds))
//
// Kanto (Ultra Violet): badge 2 is Misty's Cascade Badge (badge 1 Brock's; the story is one fixed order, so 2 badges = Misty beaten).
// Johto (SoulGold): the same point is the region's 2nd badge, Bugsy's Hive Badge. The Johto story ends at Violet Gym (Falkner, badge 1), so no Johto
// run reaches it yet: Johto stays at 4 until a Bugsy stage exists. The hidden SoulGold Kanto zone ('kanto', offered 2026-12-16 and then hidden: a run
// saved in it still loads) has the Kanto row too: its story is Brock (Pewter, need 2) then Misty (Cerulean, need 6), so 2 badges = Misty beaten.
// It has no Mart, so its gym-leader stages are listed here (BADGE_STAGES), not in mart.js.
// A later step is one more pair in a row (e.g. [4, 6]); none is added here (the owner asked for 5).
// Pure ES module: no DOM, no clock, no randomness.
import { badgesOf } from './mart.js';

export const DEPLOY_BASE = 4;
export const DEPLOY_BY_BADGES = Object.freeze({
  'kanto-uv': Object.freeze([Object.freeze([0, 4]), Object.freeze([2, 5])]),   // 2 = Misty's Cascade Badge
  johto: Object.freeze([Object.freeze([0, 4]), Object.freeze([2, 5])]),        // 2 = Bugsy's Hive Badge (the equivalent point)
  kanto: Object.freeze([Object.freeze([0, 4]), Object.freeze([2, 5])]),        // the hidden SoulGold Kanto zone: 2 = Misty's Cascade Badge
});
/** The gym-leader stages of a zone with no Mart (mart.js MART_ROM has none for it), counted the Mart's way: one badge per cleared stage. */
export const BADGE_STAGES = Object.freeze({ kanto: Object.freeze(['pewter-brock', 'cerulean-misty']) });
export const DEPLOY_MAX = Math.max(DEPLOY_BASE, ...Object.values(DEPLOY_BY_BADGES).flatMap((r) => r.map((s) => s[1])));

export function deployLimit(region, badges) {
  const rows = DEPLOY_BY_BADGES[region];
  if (!rows) return DEPLOY_BASE;
  let out = DEPLOY_BASE;
  for (const [b, n] of rows) if ((badges | 0) >= b) out = n;
  return out;
}
export function badgesHeld(region, clearedIds) {
  const ids = Array.isArray(clearedIds) ? clearedIds : [];
  const own = BADGE_STAGES[region];
  return own ? own.filter((s) => ids.includes(s)).length : badgesOf(region, { clearedIds: ids });
}
export const limitFor = (region, clearedIds) => deployLimit(region, badgesHeld(region, clearedIds));
