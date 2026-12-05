// pokemonarena/js/trophies.js -- THE TROPHIES: cosmetic awards a trainer EARNS by playing, shown in the TROPHY CASE (trophies_hub.js) and, one of them, on the TRAINER CARD.
//
// The owner (2026-12-05): "there can be cosmetic trophies!" (in the same message as "everything with the account and appearance is customizeable").
//
// COSMETIC: a trophy changes nothing in a battle. Nothing in the engine, the Tower or the online code reads this file.
// DERIVED, NEVER STORED: whether a trophy is earned is computed every time from what the profile ALREADY keeps: the card (`card.made`), the battle record (`stats`, career_stats.js) and
// the Tower's record (`tower`, tower_record.js) with the Tower's own ACHIEVEMENTS (`tower.achievements`, achievements.js). So a trophy can never disagree with the record it comes from,
// and nothing new is written when one is earned. The consequence, on purpose: the RECORD screen's RESET (profile.js resetRecord empties `stats`) takes the battle trophies away with the
// record they came from; the Tower's trophies stay (the reset does not touch `tower`), and so does TRAINER CARD.
// THE ONE STORED CHOICE is which trophy the card shows: `profile.card.trophy` (trainer_card.js), null or an id of this list. It is shown only while it is EARNED (shownTrophy): a stored id
// that is not earned (any more), or that this build does not know, shows nothing and is kept as it is (it shows again once it is earned again).
// BUILT ON THE ACHIEVEMENTS, NOT A COPY OF THEM: the Tower's trophies read the achievements the Tower already records (by id; tools/pokemonarena_trophies_test.mjs checks every id named
// here exists in achievements.js) and the Tower record's own counters. This file does not import achievements.js (it pulls the buff tables and the rules in); it counts what the record holds.
//
// THE ART is the ROM's: every trophy names an ITEM of this ROM (`item`, an index of the item table, tables.js LAYOUT.items) whose icon trophies_art.js decodes at runtime. No picture is
// drawn in code. The test pins each item by a hash of its ROM name and a hash of its decoded icon (pokemonarena/trophies.golden.json), never by the name or the pixels.
//
// Pure ES module (browser + Node): no imports, no DOM, no ROM, no clock, no storage, no randomness.
//
//   const facts = trophyFacts(profile);          // plain JSON: what the rules read (never throws, junk reads as nothing)
//   earnedFrom(facts) -> [id]                    // in catalogue order
//   shownTrophy(profile) -> id | null            // card.trophy when it is a trophy of this list AND earned

/** What a trophy id may look like (the stored choice `card.trophy` is checked against this; trainer_card.js has the same pattern). */
export const TROPHY_ID_RE = /^[a-z0-9_]{1,24}$/;
/** Where a trophy comes from: the card, the battle record (a RESET takes it back), the Tower's record. */
export const TROPHY_SOURCES = Object.freeze(['card', 'record', 'tower']);

const T = [];
/** One trophy: earned when have(facts) >= need. `rule` is one line of the message box (the test measures it in the ROM font); `item` is the ROM item whose icon is its picture. */
const add = (id, name, rule, item, src, need, have) => T.push(Object.freeze({ id, name, rule, item, src, need, have }));
const yes = (b) => (b ? 1 : 0);

// the card
add('card_made', 'TRAINER CARD', 'Finish your NEW TRAINER card.', 756, 'card', 1, (f) => yes(f.made));
// the battle record: battles finished (a win, a loss, a draw, or giving up), wins
add('battle_1', 'FIRST BATTLE', 'Finish a battle.', 716, 'record', 1, (f) => f.battles);
add('battles_25', 'REGULAR', 'Finish 25 battles.', 157, 'record', 25, (f) => f.battles);
add('battles_100', 'VETERAN', 'Finish 100 battles.', 158, 'record', 100, (f) => f.battles);
add('battles_500', 'LEGEND', 'Finish 500 battles.', 159, 'record', 500, (f) => f.battles);
add('win_1', 'FIRST WIN', 'Win a battle.', 135, 'record', 1, (f) => f.wins);
add('wins_50', 'WINNER', 'Win 50 battles.', 136, 'record', 50, (f) => f.wins);
add('wins_250', 'CHAMPION', 'Win 250 battles.', 465, 'record', 250, (f) => f.wins);
// streaks (the record's best run of wins in a row), the HARD CPU, both formats
add('streak_5', 'ON A ROLL', 'Win 5 battles in a row.', 133, 'record', 5, (f) => f.best);
add('streak_15', 'UNSTOPPABLE', 'Win 15 battles in a row.', 134, 'record', 15, (f) => f.best);
add('hard_1', 'TOUGH WIN', 'Beat the HARD CPU.', 469, 'record', 1, (f) => f.hardWins);
add('hard_25', 'HARD MASTER', 'Beat the HARD CPU 25 times.', 431, 'record', 25, (f) => f.hardWins);
add('both_formats', 'TWO FORMATS', 'Win a 3v3 and a 6v6 battle.', 226, 'record', 2, (f) => yes(f.wins3 > 0) + yes(f.wins6 > 0));
// online (byCpu.online: a battle against a person)
add('online_1', 'ONLINE DEBUT', 'Finish a battle with a person.', 18, 'record', 1, (f) => f.online);
add('online_win', 'ONLINE WIN', 'Beat a person online.', 693, 'record', 1, (f) => f.onlineWins);
add('online_25', 'ONLINE ACE', 'Beat people online 25 times.', 804, 'record', 25, (f) => f.onlineWins);
// feats (the record's bests: koStreak = the most of the foe's POKeMON knocked out in a row in one battle; fastestWin never counts a win the opponent handed over)
add('six_ko', 'SIX IN A ROW', 'KO 6 POK{E}MON in a row in a battle.', 144, 'record', 6, (f) => f.koStreak);
add('fast_win', 'LIGHTNING', 'Win a battle in 3 turns or fewer.', 145, 'record', 1, (f) => yes(f.fastest !== null && f.fastest <= 3));
// the Tower: its achievements (by id) and its record's counters
add('tower_gate', 'GATEKEEPER', "Beat the TOWER's floor 10 boss.", 160, 'tower', 1, (f) => yes(f.ach.includes('gatekeeper')));
add('tower_warden', 'WARDEN', "Beat the TOWER's floor 20 boss.", 162, 'tower', 1, (f) => yes(f.ach.includes('warden')));
add('tower_master', 'TOWER MASTER', "Clear the TOWER's top floor.", 163, 'tower', 1, (f) => yes(f.ach.includes('tower-master')));
add('tower_streak', 'HAT TRICK', 'Earn the TOWER\'s HAT TRICK.', 769, 'tower', 1, (f) => yes(f.ach.includes('hat-trick')));
add('tower_floors', 'TOWER VETERAN', 'Clear 100 TOWER floors in all.', 161, 'tower', 100, (f) => f.towerFloors);
add('achiever', 'ACHIEVER', 'Earn 25 TOWER achievements.', 880, 'tower', 25, (f) => f.ach.length);

/** Every trophy, in the order the TROPHY CASE shows them (eight to a row). */
export const TROPHIES = Object.freeze(T);
/** id -> trophy. It has NO prototype: 'constructor', '__proto__', 'toString' ... (each has the shape of a stored id) are not trophies, and a lookup of one is undefined. */
export const TROPHY_BY_ID = Object.freeze(Object.assign(Object.create(null), Object.fromEntries(T.map((t) => [t.id, t]))));
const hasOwn = Object.prototype.hasOwnProperty;
/** The trophy of this id, or null: an OWN entry of the catalogue only (whatever `id` is: a string that names no trophy, a non-string). Never throws. */
export const trophyById = (id) => (typeof id === 'string' && hasOwn.call(TROPHY_BY_ID, id) ? TROPHY_BY_ID[id] : null);
/** The Tower achievements (achievements.js ids) the trophies above read by name. */
export const TROPHY_ACHIEVEMENTS = Object.freeze(['gatekeeper', 'warden', 'tower-master', 'hat-trick']);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const nat = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
const ACH_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;          // (tower_record.js's id shape)

/** What the rules read from a profile: plain JSON. Anything missing or malformed reads as nothing (0, false, null, []), so junk can never earn a trophy, and this never throws. */
export function trophyFacts(profile) {
  const p = isObj(profile) ? profile : {}, s = isObj(p.stats) ? p.stats : {}, t = isObj(p.tower) ? p.tower : {};
  const rec = (o, k) => (isObj(o) && isObj(o[k]) ? o[k] : {});
  const all = (r) => nat(r.w) + nat(r.l) + nat(r.dr) + nat(r.f);
  const bests = isObj(s.bests) ? s.bests : {}, fw = isObj(bests.fastestWin) && Number.isSafeInteger(bests.fastestWin.turns) && bests.fastestWin.turns >= 0 ? bests.fastestWin.turns : null;
  const online = rec(s.byCpu, 'online');
  return {
    made: isObj(p.card) && p.card.made === true,
    battles: nat(s.wins) + nat(s.losses) + nat(s.draws) + nat(s.forfeits), wins: nat(s.wins), best: nat(s.best),
    hardWins: nat(rec(s.byCpu, 'hard').w), online: all(online), onlineWins: nat(online.w),
    wins3: nat(rec(s.byFormat, '3v3').w), wins6: nat(rec(s.byFormat, '6v6').w),
    koStreak: nat(bests.koStreak), fastest: fw,
    towerFloors: nat(t.floors), ach: isObj(t.achievements) ? Object.keys(t.achievements).filter((k) => ACH_ID.test(k)).sort() : [],
  };
}

/** The facts a model was handed, made safe again (a ctl's object, a test's): the same shape as trophyFacts gives. */
export function cleanFacts(f) {
  const o = isObj(f) ? f : {};
  const out = trophyFacts(null);
  for (const k of Object.keys(out)) {
    if (k === 'made') out.made = o.made === true;
    else if (k === 'fastest') out.fastest = Number.isSafeInteger(o.fastest) && o.fastest >= 0 ? o.fastest : null;
    else if (k === 'ach') out.ach = Array.isArray(o.ach) ? o.ach.filter((x) => typeof x === 'string' && ACH_ID.test(x)) : [];
    else out[k] = nat(o[k]);
  }
  return out;
}

/** A trophy of THIS catalogue (the object itself, not a look-alike: only its rules are trusted). */
const isTrophy = (trophy) => !!trophy && typeof trophy.id === 'string' && trophyById(trophy.id) === trophy;
/** How far a trophy is: { have, need } (have is capped at need). Anything that is not a trophy of this list: { have: 0, need: 1 } (never throws). */
export function progressOf(trophy, facts) { if (!isTrophy(trophy)) return { have: 0, need: 1 }; const h = nat(trophy.have(cleanFacts(facts))); return { have: Math.min(h, trophy.need), need: trophy.need }; }
/** Is this trophy earned on these facts? (anything that is not a trophy of this list: no; never throws) */
export const earnedOn = (trophy, facts) => isTrophy(trophy) && nat(trophy.have(cleanFacts(facts))) >= trophy.need;
/** The ids of every trophy earned on these facts, in catalogue order. */
export function earnedFrom(facts) { const f = cleanFacts(facts); return T.filter((t) => nat(t.have(f)) >= t.need).map((t) => t.id); }
/** The ids of every trophy this profile has earned. */
export const earnedTrophies = (profile) => earnedFrom(trophyFacts(profile));
/** Has this profile earned this trophy? (an id that names no trophy of this list -- 'constructor', '__proto__', a newer build's, junk -- : no; never throws) */
export const isEarned = (profile, id) => { const t = trophyById(id); return !!t && earnedOn(t, trophyFacts(profile)); };
/** The stored choice of a card (`card.trophy`) when it has the shape of a trophy id, else null. Says nothing about whether it is earned. */
export const storedTrophy = (card) => (isObj(card) && typeof card.trophy === 'string' && TROPHY_ID_RE.test(card.trophy) ? card.trophy : null);
/** The trophy a profile's card SHOWS: its stored choice when that is a trophy of this list and the profile has earned it; else null (never throws). */
export function shownTrophy(profile) {
  const id = storedTrophy(isObj(profile) ? profile.card : null);
  return id && trophyById(id) && isEarned(profile, id) ? id : null;
}
