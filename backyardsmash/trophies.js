// trophies.js - THE TROPHIES: cosmetic awards a profile EARNS by playing, shown in the TROPHIES tab of the profile and (one of them) on the TRAINER CARD.
// Mirrors pokemonarena/js/trophies.js (same ids where the idea is the same: card_made, battle_1, battles_25/100/500, win_1, wins_50, wins_250, streak_5, streak_15, hard_1, hard_25,
// both_*, online_1, online_win, online_25).
//
// COSMETIC: a trophy changes nothing in a match. Nothing in the engine or the online code reads this file.
// DERIVED, NEVER STORED: whether a trophy is earned is computed every time from what the profile ALREADY keeps: the card (`card.made`) and the record (`stats`, records.js). So a trophy can
// never disagree with the record it comes from, and nothing new is written when one is earned. The consequence, on purpose: RESET of a record takes its trophies away with it.
// THE ONE STORED CHOICE is which trophy the card shows: `profile.card.trophy` (trainercard.js), null or an id of this list. It shows only while it is EARNED (shownTrophy).
// GRADES 1..4 = green, blue, purple, gold (the rarity colours of Pokemon Arena's achievements).
//
// Pure ES module (browser + node): no imports, no DOM, no clock, no storage, no randomness.

export const TROPHY_ID_RE = /^[a-z0-9_]{1,24}$/;
export const GRADE_NAMES = Object.freeze(['', 'green', 'blue', 'purple', 'gold']);
export const GRADE_COLORS = Object.freeze(['#7c767b', '#00a700', '#7c7cfc', '#fc7474', '#f8cc08']);
const T = [];
/** One trophy: earned when have(facts) >= need. `icon` is a short label drawn on the medal (no pictures are invented). */
const add = (id, name, rule, grade, icon, need, have) => T.push(Object.freeze({ id, name, rule, grade, icon, need, have }));
const yes = (b) => (b ? 1 : 0);

add('card_made', 'TRAINER CARD', 'Finish your trainer card.', 1, 'ID', 1, (f) => yes(f.made));
add('battle_1', 'FIRST MATCH', 'Finish a match.', 1, '1', 1, (f) => f.battles);
add('battles_25', 'REGULAR', 'Finish 25 matches.', 1, '25', 25, (f) => f.battles);
add('battles_100', 'VETERAN', 'Finish 100 matches.', 2, '100', 100, (f) => f.battles);
add('battles_500', 'LEGEND', 'Finish 500 matches.', 3, '500', 500, (f) => f.battles);
add('win_1', 'FIRST WIN', 'Win a match.', 1, 'W', 1, (f) => f.wins);
add('wins_50', 'WINNER', 'Win 50 matches.', 2, '50', 50, (f) => f.wins);
add('wins_250', 'CHAMPION', 'Win 250 matches.', 4, '250', 250, (f) => f.wins);
add('streak_5', 'ON A ROLL', 'Win 5 matches in a row.', 2, '5x', 5, (f) => f.best);
add('streak_15', 'UNSTOPPABLE', 'Win 15 matches in a row.', 3, '15x', 15, (f) => f.best);
add('hard_1', 'TOUGH WIN', 'Beat the HARD CPU (level 7 to 9).', 2, 'HD', 1, (f) => f.hardWins);
add('hard_25', 'HARD MASTER', 'Beat the HARD CPU 25 times.', 4, 'HM', 25, (f) => f.hardWins);
add('both_games', 'TWO GAMES', 'Win a Smash match and a Football match.', 2, '2G', 2, (f) => yes(f.smashWins > 0) + yes(f.footballWins > 0));
add('local_1', 'FRIENDLY', 'Finish a match against a friend on the same device.', 1, 'LV', 1, (f) => f.local);
add('story_1', 'CHAPTER ONE', 'Win a Single Player chapter.', 1, 'SP', 1, (f) => f.storyWins);
add('story_10', 'STORYTELLER', 'Win 10 Single Player chapters.', 3, '10', 10, (f) => f.storyWins);
add('football_1', 'KICKOFF', 'Win a Football match.', 1, 'FB', 1, (f) => f.footballWins);
add('football_25', 'GRIDIRON', 'Win 25 Football matches.', 3, 'G25', 25, (f) => f.footballWins);
add('td_25', 'TOUCHDOWN KING', 'Score 25 touchdowns in Football.', 2, 'TD', 25, (f) => f.tds);
add('online_1', 'ONLINE DEBUT', 'Finish a match with a person online.', 1, 'ON', 1, (f) => f.online);
add('online_win', 'ONLINE WIN', 'Beat a person online.', 2, 'OW', 1, (f) => f.onlineWins);
add('online_25', 'ONLINE ACE', 'Beat people online 25 times.', 4, 'AC', 25, (f) => f.onlineWins);
add('ko_5', 'KO ARTIST', 'Score 5 KOs in one Smash match.', 2, '5K', 5, (f) => f.koMax);
add('ko_10', 'DEMOLITION', 'Score 10 KOs in one Smash match.', 3, '10K', 10, (f) => f.koMax);
add('fast_win', 'LIGHTNING', 'Win a match in 60 seconds or less (not a win handed over).', 3, 'ZAP', 1, (f) => yes(f.fastest !== null && f.fastest <= 60));
add('kos_100', 'KO MACHINE', 'Score 100 KOs in total.', 2, 'KO', 100, (f) => f.kos);
add('time_1h', 'DEDICATED', 'Play for one hour in total.', 2, '1h', 3600, (f) => f.playSec);

/** Every trophy, in the order the case shows them. */
export const TROPHIES = Object.freeze(T);
/** id -> trophy, with NO prototype: 'constructor' / '__proto__' are not trophies. */
export const TROPHY_BY_ID = Object.freeze(Object.assign(Object.create(null), Object.fromEntries(T.map((t) => [t.id, t]))));
const hasOwn = Object.prototype.hasOwnProperty;
export const trophyById = (id) => (typeof id === 'string' && hasOwn.call(TROPHY_BY_ID, id) ? TROPHY_BY_ID[id] : null);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const nat = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
const rec = (o, k) => (isObj(o) && isObj(o[k]) ? o[k] : {});

/** What the rules read from a profile: plain JSON. Anything missing or malformed reads as nothing, so junk can never earn a trophy. Never throws. */
export function trophyFacts(profile) {
  const p = isObj(profile) ? profile : {}, s = isObj(p.stats) ? p.stats : {};
  const bests = isObj(s.bests) ? s.bests : {};
  const fw = isObj(bests.fastestWin) && Number.isSafeInteger(bests.fastestWin.sec) && bests.fastestWin.sec > 0 ? bests.fastestWin.sec : null;
  const all = (r) => nat(r.w) + nat(r.l) + nat(r.dr) + nat(r.f);
  return {
    made: isObj(p.card) && p.card.made === true,
    battles: nat(s.matches), wins: nat(s.wins), best: nat(s.bestStreak),
    hardWins: nat(rec(s.byCpu, 'hard').w), online: all(rec(s.byMode, 'online')), onlineWins: nat(rec(s.byMode, 'online').w), local: all(rec(s.byMode, 'local')),
    smashWins: nat(rec(s.byGame, 'smash').w), footballWins: nat(rec(s.byGame, 'football').w), storyWins: nat(rec(s, 'story').w),
    tds: nat(rec(s, 'football').tds), koMax: nat(bests.koStreak), fastest: fw, kos: nat(s.kos), playSec: nat(s.playTimeSec),
  };
}
/** facts a caller handed over, made safe again (same shape as trophyFacts gives) */
export function cleanFacts(f) {
  const o = isObj(f) ? f : {}, out = trophyFacts(null);
  for (const k of Object.keys(out)) {
    if (k === 'made') out.made = o.made === true;
    else if (k === 'fastest') out.fastest = Number.isSafeInteger(o.fastest) && o.fastest > 0 ? o.fastest : null;
    else out[k] = nat(o[k]);
  }
  return out;
}
const isTrophy = (t) => !!t && typeof t.id === 'string' && trophyById(t.id) === t;
/** how far a trophy is: { have, need } (have capped at need), e.g. 37/100. Not a trophy of this list: { have: 0, need: 1 }. */
export function progressOf(trophy, facts) { if (!isTrophy(trophy)) return { have: 0, need: 1 }; const h = nat(trophy.have(cleanFacts(facts))); return { have: Math.min(h, trophy.need), need: trophy.need }; }
export const earnedOn = (trophy, facts) => isTrophy(trophy) && nat(trophy.have(cleanFacts(facts))) >= trophy.need;
export function earnedFrom(facts) { const f = cleanFacts(facts); return T.filter((t) => nat(t.have(f)) >= t.need).map((t) => t.id); }
export const earnedTrophies = (profile) => earnedFrom(trophyFacts(profile));
export const isEarned = (profile, id) => { const t = trophyById(id); return !!t && earnedOn(t, trophyFacts(profile)); };
export const storedTrophy = (card) => (isObj(card) && typeof card.trophy === 'string' && TROPHY_ID_RE.test(card.trophy) ? card.trophy : null);
/** the trophy the profile's card SHOWS: the stored choice when it is a trophy of this list AND earned; else null (a stored id that is not earned is kept, and shows again once earned) */
export function shownTrophy(profile) {
  const id = storedTrophy(isObj(profile) ? profile.card : null);
  return id && trophyById(id) && isEarned(profile, id) ? id : null;
}
/** the whole case for a profile: [{ trophy, earned, have, need, locked }] in catalogue order (a locked trophy is drawn as '?' until earned) */
export function trophyCase(profile) {
  const f = trophyFacts(profile);
  return T.map((t) => { const p = progressOf(t, f); const earned = p.have >= p.need; return { trophy: t, earned, have: p.have, need: p.need, locked: !earned }; });
}
/** counts by grade of the earned trophies: [_, green, blue, purple, gold] */
export function gradeCounts(profile) { const c = [0, 0, 0, 0, 0]; for (const r of trophyCase(profile)) if (r.earned) c[r.trophy.grade]++; return c; }
