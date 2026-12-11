// records.js - THE CAREER RECORD of a profile: what is kept about every finished match, its limits, its repair, and the ONE pure function that folds a finished match into it.
// Mirrors pokemonarena/js/career_stats.js (+ record_model.js pages + recap_model.js callouts), for Smash VS, Single Player (story), Smash-mode Football and ONLINE play.
//
// Pure ES module (browser + node): no DOM, no storage, no clock (the caller passes `at`), no randomness.
//
//   foldMatch(stats, match) -> { stats, duplicate, callouts }     pure; `stats` is a profile.stats object, never modified
//   cleanCareer(raw)        -> the career keys of a stats object, repaired (never throws, junk reads as zeros)
//   buildRecordPages(profile, ctx) -> pages of plain rows for the RECORDS tab (profiles menu draws them)
//   calloutText(c)          -> 'First win!' ...  (results screens show these)
//
// THE MATCH (normalised by the caller, checked by matchIssue):
//   { id, at, game:'smash'|'football', mode:'cpu'|'local'|'online', res:'w'|'l'|'d'|'f', durationSec, kidId?, colorSet?, stage?, players?, placement?,
//     kos?, falls?, damage?, stocksLeft?, startStocks?, cpuLevel? (the highest CPU level faced: 1..9; football: 1 easy, 5 normal, 8 hard), opp? (online: the other player's name),
//     opponents?, story?, conceded?, fb?: { tds, pass, rush, sacks, ints, scoreFor, scoreAgainst } }
// RESULTS: w win, l loss, d draw (a tie), f FORFEIT: the player gave up / left an online match. A forfeit is its OWN count: it is not a loss (stats.forfeits, byMode.x.f) and it ends a streak.
// IDEMPOTENCE: a match carries an id; if it is in stats.seen (the last 80 ids) the fold changes nothing, so a double fire / a second tab / a replayed result screen cannot count a match twice.
// CONCEDED WINS: a win the OPPONENT handed over (they left or forfeited) is a win in every counter but never a FASTEST WIN, and a WALKOVER (a conceded win of <= 10 s) is not the LONGEST either.
// BESTS: biggestHit = the most damage dealt in one match (the engine reports damage per match, not per hit), fastestWin = the shortest win, longest = the longest match, koStreak = the most KOs in one match.

const MAX = Number.MAX_SAFE_INTEGER;
const hasOwn = Object.prototype.hasOwnProperty;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const nat = (v, hi = 1e9) => { const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN); return Number.isFinite(n) ? Math.min(hi, Math.max(0, Math.round(n))) : 0; };
const TIME_MAX = 4102444800000;

export const KID_RE = /^kid(\d{2})$/;
export const RECORD_LIMITS = Object.freeze({ recentMax: 20, seenMax: 80, stageMax: 40, durMax: 86400, damageMax: 99999, koMax: 999, idMax: 64, nameMax: 14 });
export const GAMES = Object.freeze(['smash', 'football']);
export const MODES = Object.freeze(['cpu', 'local', 'online']);
export const RESULTS = Object.freeze(['w', 'l', 'd', 'f']);
export const CPU_BANDS = Object.freeze(['easy', 'normal', 'hard']);
export const WALKOVER_MAX_SEC = 10;
export const MODE_LABEL = Object.freeze({ cpu: 'VS CPU', local: 'LOCAL VS', online: 'ONLINE' });
export const GAME_LABEL = Object.freeze({ smash: 'SMASH', football: 'FOOTBALL' });
export const CPU_LABEL = Object.freeze({ easy: 'EASY', normal: 'NORMAL', hard: 'HARD' });
const ID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
const REC_OF = { w: 'w', l: 'l', d: 'dr', f: 'f' };
const KEY_OF = { w: 'wins', l: 'losses', d: 'draws', f: 'forfeits' };

/** CPU level 1..9 (or football difficulty mapped to 1/5/8) -> 'easy' | 'normal' | 'hard' */
export const cpuBand = (lvl) => (lvl >= 7 ? 'hard' : lvl >= 4 ? 'normal' : 'easy');

const rec0 = () => ({ w: 0, l: 0, dr: 0, f: 0 });
const cleanRec = (r) => { const o = rec0(); if (isObj(r)) for (const k of ['w', 'l', 'dr', 'f']) o[k] = nat(r[k], MAX); return o; };
export const recTotal = (r) => (r ? (r.w | 0) + (r.l | 0) + (r.dr | 0) + (r.f | 0) : 0);
const FB_KEYS = ['tds', 'pass', 'rush', 'sacks', 'ints', 'pointsFor', 'pointsAgainst'];

/** The career keys of an empty stats object (profiles.js merges these into blankStats). */
export function emptyCareer() {
  return {
    draws: 0, forfeits: 0, firstMatchAt: null, lastMatchAt: null,
    bests: { biggestHit: null, fastestWin: null, longest: null, koStreak: 0 },
    byMode: { cpu: rec0(), local: rec0(), online: rec0() },
    byGame: { smash: rec0(), football: rec0() },
    byCpu: { easy: rec0(), normal: rec0(), hard: rec0() },
    byStage: {},
    story: { w: 0, l: 0 },
    football: Object.fromEntries(FB_KEYS.map((k) => [k, 0])),
    seen: [],
  };
}

const cleanAt = (v) => { const n = nat(v, TIME_MAX); return n > 0 ? n : null; };
const cleanBestAt = (o, key) => (isObj(o) && Number.isFinite(o[key]) && o[key] >= 0 ? { [key]: Math.min(RECORD_LIMITS.durMax, Math.round(o[key])), at: nat(o.at, TIME_MAX) } : null);
const cleanStageName = (s) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40) : '');
const cleanOpp = (s) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, RECORD_LIMITS.nameMax) : '');

/** Repair the career keys of an untrusted stats object. Returns a fresh object with exactly the emptyCareer() keys. Never throws. */
export function cleanCareer(raw) {
  const out = emptyCareer();
  if (!isObj(raw)) return out;
  out.draws = nat(raw.draws, MAX); out.forfeits = nat(raw.forfeits, MAX);
  out.firstMatchAt = cleanAt(raw.firstMatchAt); out.lastMatchAt = cleanAt(raw.lastMatchAt);
  if (isObj(raw.bests)) {
    const b = raw.bests;
    if (isObj(b.biggestHit) && Number.isFinite(b.biggestHit.dmg)) out.bests.biggestHit = { dmg: Math.min(RECORD_LIMITS.damageMax, Math.round(b.biggestHit.dmg)), at: nat(b.biggestHit.at, TIME_MAX) };
    out.bests.fastestWin = cleanBestAt(b.fastestWin, 'sec'); out.bests.longest = cleanBestAt(b.longest, 'sec');
    out.bests.koStreak = nat(b.koStreak, RECORD_LIMITS.koMax);
  }
  for (const [name, ids] of [['byMode', MODES], ['byGame', GAMES], ['byCpu', CPU_BANDS]]) if (isObj(raw[name])) for (const k of ids) out[name][k] = cleanRec(raw[name][k]);
  if (isObj(raw.byStage)) {
    const ks = Object.keys(raw.byStage).map((k) => [cleanStageName(k), raw.byStage[k]]).filter(([k, v]) => k && isObj(v));
    for (const [k, v] of ks.slice(0, RECORD_LIMITS.stageMax)) out.byStage[k] = { w: nat(v.w, MAX), l: nat(v.l, MAX) };
  }
  if (isObj(raw.story)) { out.story.w = nat(raw.story.w, MAX); out.story.l = nat(raw.story.l, MAX); }
  if (isObj(raw.football)) for (const k of FB_KEYS) out.football[k] = nat(raw.football[k], MAX);
  if (Array.isArray(raw.seen)) { const seen = []; for (const id of raw.seen) if (typeof id === 'string' && ID_RE.test(id) && !seen.includes(id)) seen.push(id); out.seen = seen.slice(0, RECORD_LIMITS.seenMax); }
  return out;
}

/** The id of an ONLINE match, built only from what both machines (and a reload) agree on: the lobby seed, the game, the match number and the match seed. */
export function onlineMatchId({ game = 'smash', lobbySeed = 0, mid = 0, seed = 0 }) {
  return 'o_' + game + '_' + (lobbySeed >>> 0).toString(36) + '_' + (mid | 0) + '_' + (seed >>> 0).toString(36);
}
/** The id of an OFFLINE match: the time it started, the game and a short salt (so a replayed results screen with the same `startedAt` folds once). */
export function localMatchId({ game = 'smash', startedAt = 0, salt = '' }) {
  return 'l_' + game + '_' + Math.max(0, Math.floor(startedAt)).toString(36) + (salt ? '_' + String(salt).replace(/[^A-Za-z0-9]/g, '').slice(0, 16) : '');
}

/** null if `m` can be folded, else a short reason. */
export function matchIssue(m) {
  if (!isObj(m)) return 'not an object';
  if (typeof m.id !== 'string' || !ID_RE.test(m.id)) return 'id';
  if (!Number.isFinite(m.at) || m.at < 0 || m.at > TIME_MAX) return 'at';
  if (!GAMES.includes(m.game)) return 'game';
  if (!MODES.includes(m.mode)) return 'mode';
  if (!RESULTS.includes(m.res)) return 'res';
  if (m.mode === 'online' && !cleanOpp(m.opp)) return 'opp';
  if (m.conceded && m.res !== 'w') return 'conceded';
  return null;
}

const sat = (a, b) => Math.min(MAX, a + b);
const clone = (o) => JSON.parse(JSON.stringify(o));

/**
 * Fold one finished match into a stats object (the profile's `stats`, already clean). Pure: `stats` is not modified.
 * -> { stats, duplicate, callouts:[{kind:'first-win'|'streak'|'fastest'|'damage'|'longest'|'kos', n}] }
 * A record is only called out when there was an earlier one to beat (except 'first-win').
 */
export function foldMatch(stats, m) {
  const why = matchIssue(m);
  if (why) throw new RangeError('foldMatch: bad match (' + why + ')');
  const s = clone(stats);
  const c = cleanCareer(s);
  for (const k of Object.keys(c)) s[k] = c[k];
  if (!isObj(s.perKid)) s.perKid = {};
  if (s.seen.includes(m.id)) return { stats: s, duplicate: true, callouts: [] };
  const before = clone(s);
  const res = m.res, dur = nat(m.durationSec, RECORD_LIMITS.durMax);
  const kos = nat(m.kos, RECORD_LIMITS.koMax), falls = nat(m.falls, RECORD_LIMITS.koMax), dmg = nat(m.damage, RECORD_LIMITS.damageMax);
  const conceded = !!m.conceded && res === 'w';
  const walkover = conceded && dur <= WALKOVER_MAX_SEC;
  s.matches = sat(s.matches | 0, 1);
  s[KEY_OF[res]] = sat(s[KEY_OF[res]] | 0, 1);
  if (res === 'w') { s.winStreak = sat(s.winStreak | 0, 1); if (s.winStreak > s.bestStreak) s.bestStreak = s.winStreak; } else s.winStreak = 0;
  s.kos = sat(s.kos | 0, kos); s.falls = sat(s.falls | 0, falls); s.damageDealt = sat(s.damageDealt | 0, dmg); s.playTimeSec = sat(s.playTimeSec | 0, dur);
  s.firstMatchAt = s.firstMatchAt === null ? m.at : Math.min(s.firstMatchAt, m.at);
  s.lastMatchAt = s.lastMatchAt === null ? m.at : Math.max(s.lastMatchAt, m.at);
  const r = REC_OF[res];
  s.byMode[m.mode][r] = sat(s.byMode[m.mode][r], 1);
  s.byGame[m.game][r] = sat(s.byGame[m.game][r], 1);
  if (m.mode === 'cpu') { const band = cpuBand(nat(m.cpuLevel, 9) || 5); s.byCpu[band][r] = sat(s.byCpu[band][r], 1); }
  if (m.story && (res === 'w' || res === 'l')) s.story[res] = sat(s.story[res], 1);
  const stage = cleanStageName(m.stage);
  if (stage && (res === 'w' || res === 'l' || res === 'f')) {
    const e = hasOwn.call(s.byStage, stage) ? s.byStage[stage] : (Object.keys(s.byStage).length < RECORD_LIMITS.stageMax ? (s.byStage[stage] = { w: 0, l: 0 }) : null);
    if (e) { if (res === 'w') e.w = sat(e.w, 1); else e.l = sat(e.l, 1); }
  }
  if (m.game === 'smash' && typeof m.kidId === 'string' && KID_RE.test(m.kidId)) {
    const k = s.perKid[m.kidId] || (s.perKid[m.kidId] = { matches: 0, wins: 0, losses: 0, kos: 0, falls: 0, damageDealt: 0 });
    k.matches = sat(k.matches, 1); if (res === 'w') k.wins = sat(k.wins, 1); else if (res === 'l') k.losses = sat(k.losses, 1);
    k.kos = sat(k.kos, kos); k.falls = sat(k.falls, falls); k.damageDealt = sat(k.damageDealt, dmg);
  }
  if (m.game === 'football' && isObj(m.fb)) for (const k of FB_KEYS) s.football[k] = sat(s.football[k], nat(m.fb[k], 100000));
  // callouts: judged against the numbers BEFORE this match
  const callouts = [];
  const had = (before.matches | 0) > 0;
  if (res === 'w' && (before.wins | 0) === 0) callouts.push({ kind: 'first-win', n: 1 });
  if (res === 'w' && s.winStreak > (before.bestStreak | 0) && s.winStreak >= 2) callouts.push({ kind: 'streak', n: s.winStreak });
  if (res === 'w' && !conceded && dur > 0 && before.bests.fastestWin && dur < before.bests.fastestWin.sec) callouts.push({ kind: 'fastest', n: dur });
  if (m.game === 'smash' && dmg > 0 && before.bests.biggestHit && dmg > before.bests.biggestHit.dmg) callouts.push({ kind: 'damage', n: dmg });
  if (had && !walkover && dur > 0 && before.bests.longest && dur > before.bests.longest.sec) callouts.push({ kind: 'longest', n: dur });
  if (m.game === 'smash' && before.bests.koStreak > 0 && kos > before.bests.koStreak) callouts.push({ kind: 'kos', n: kos });
  // bests
  if (m.game === 'smash' && dmg > 0 && (!s.bests.biggestHit || dmg > s.bests.biggestHit.dmg)) s.bests.biggestHit = { dmg, at: m.at };
  if (res === 'w' && !conceded && dur > 0 && (!s.bests.fastestWin || dur < s.bests.fastestWin.sec)) s.bests.fastestWin = { sec: dur, at: m.at };
  if (!walkover && res !== 'f' && dur > 0 && (!s.bests.longest || dur > s.bests.longest.sec)) s.bests.longest = { sec: dur, at: m.at };
  if (m.game === 'smash' && kos > s.bests.koStreak) s.bests.koStreak = kos;
  s.seen.unshift(m.id); s.seen = s.seen.slice(0, RECORD_LIMITS.seenMax);
  return { stats: s, duplicate: false, callouts };
}

// ---------------------------------------------------------------------------------------------- reading it back
export const battleCount = (s) => (s.wins | 0) + (s.losses | 0) + (s.draws | 0) + (s.forfeits | 0);
/** whole percent, round half up, over every recorded match; null before the first */
export function winRate(s) { const n = battleCount(s); return n === 0 ? null : Math.floor((200 * (s.wins | 0) + n) / (2 * n)); }
const pctText = (w, n) => (n ? Math.floor((200 * w + n) / (2 * n)) + '%' : '-');
export function durText(sec) { sec = Math.max(0, Math.floor(sec || 0)); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60; return h ? h + 'h ' + String(m).padStart(2, '0') + 'm' : m + ':' + String(x).padStart(2, '0'); }
export function dateText(ms) { if (!ms) return '-'; const d = new Date(ms); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
/** the online record: { w, l, f, dr, total }; `lobby` is the short 'W-L' text the lobby shows beside a name (a forfeit counts as a loss there, as in Pokemon Arena) */
export function onlineRecord(stats) { const o = stats && stats.byMode && stats.byMode.online ? cleanRec(stats.byMode.online) : rec0(); return { ...o, total: recTotal(o), lobby: [o.w, o.l + o.f], lobbyText: o.w + '-' + (o.l + o.f) }; }

const CALLOUT_TEXT = {
  'first-win': () => 'First win!',
  streak: (n) => 'New best streak: ' + n + ' wins',
  fastest: (n) => 'Fastest win yet: ' + durText(n),
  damage: (n) => 'Most damage in a match yet: ' + n + '%',
  longest: (n) => 'Longest match yet: ' + durText(n),
  kos: (n) => 'Most KOs in a match yet: ' + n,
};
export const calloutText = (c) => (c && CALLOUT_TEXT[c.kind] ? CALLOUT_TEXT[c.kind](c.n) : '');

/** favourites of a stats object: most played / most wins / best win rate (>= 3 matches) kid, most played stage and game */
export function favourites(stats) {
  const kids = Object.keys(stats.perKid || {}).map((id) => ({ id, ...stats.perKid[id] }));
  const byPlayed = kids.slice().sort((a, b) => b.matches - a.matches || b.wins - a.wins || (a.id < b.id ? -1 : 1));
  const byWins = kids.slice().sort((a, b) => b.wins - a.wins || b.matches - a.matches || (a.id < b.id ? -1 : 1));
  const rated = kids.filter((k) => k.matches >= 3).sort((a, b) => b.wins / b.matches - a.wins / a.matches || b.matches - a.matches || (a.id < b.id ? -1 : 1));
  const stages = Object.keys(stats.byStage || {}).map((n) => ({ name: n, w: stats.byStage[n].w, l: stats.byStage[n].l, n: stats.byStage[n].w + stats.byStage[n].l })).sort((a, b) => b.n - a.n || b.w - a.w || (a.name < b.name ? -1 : 1));
  return { kidsPlayed: byPlayed.slice(0, 3), kidsWins: byWins.filter((k) => k.wins > 0).slice(0, 3), bestRate: rated[0] || null, stages: stages.slice(0, 3) };
}

export const RECORD_PAGE_IDS = Object.freeze(['overall', 'modes', 'favourites', 'highs', 'totals', 'recent', 'reset']);
export const RECENT_PER_PAGE = 5;
const row = (label, value, tone) => ({ label, value: String(value), tone: tone || '' });

/**
 * The RECORDS tab, as data. profile = a profiles.js profile (stats + history). ctx = { kidName(id) } (optional).
 * -> pages[] = { id, title, rows:[{label,value,tone}], note?, recent?:[entry], resettable? }
 */
export function buildRecordPages(profile, ctx = {}) {
  const kidName = ctx.kidName || ((id) => id);
  const s = profile && isObj(profile.stats) ? { ...emptyStatsBase(), ...profile.stats, ...cleanCareer(profile.stats) } : { ...emptyStatsBase(), ...emptyCareer() };
  const n = battleCount(s);
  if (n === 0) return [{ id: 'overall', title: 'OVERALL', rows: [], note: 'No match recorded yet. Play a match with this profile in a player slot (Smash VS, Single Player, Football or Online) and it shows up here.', resettable: false }];
  const pages = [];
  const rate = winRate(s);
  pages.push({ id: 'overall', title: 'OVERALL', rows: [
    row('Matches', n), row('Win rate', rate + '%'), row('Won', s.wins, 'good'), row('Lost', s.losses, 'bad'), row('Drawn', s.draws), row('Forfeited', s.forfeits, s.forfeits ? 'bad' : ''),
    row('Win streak', s.winStreak + '  (best ' + s.bestStreak + ')'), row('First match', dateText(s.firstMatchAt)), row('Last match', dateText(s.lastMatchAt)), row('Time played', durText(s.playTimeSec)),
  ] });
  const rr = (r) => r.w + 'W  ' + r.l + 'L' + (r.dr ? '  ' + r.dr + 'D' : '') + (r.f ? '  ' + r.f + ' forfeit' + (r.f === 1 ? '' : 's') : '') + '   ' + pctText(r.w, recTotal(r));
  const modeRows = [];
  for (const m of MODES) if (m !== 'online' || recTotal(s.byMode.online) > 0) modeRows.push(row(MODE_LABEL[m], recTotal(s.byMode[m]) ? rr(s.byMode[m]) : 'none yet'));
  for (const g of GAMES) modeRows.push(row(GAME_LABEL[g], recTotal(s.byGame[g]) ? rr(s.byGame[g]) : 'none yet'));
  for (const b of CPU_BANDS) modeRows.push(row('CPU ' + CPU_LABEL[b], recTotal(s.byCpu[b]) ? rr(s.byCpu[b]) : 'none yet'));
  modeRows.push(row('SINGLE PLAYER chapters', (s.story.w + s.story.l) ? s.story.w + 'W  ' + s.story.l + 'L' : 'none yet'));
  const on = recTotal(s.byMode.online);
  pages.push({ id: 'modes', title: 'BY MODE', rows: modeRows, note: on ? 'ONLINE: a match against a person. A forfeit is its own count, not a loss.' : 'ONLINE appears here after your first online match.' });
  const fv = favourites(s);
  const kidRow = (label, k) => row(label, k ? kidName(k.id) + '  (' + k.matches + ' matches, ' + k.wins + ' wins)' : '-');
  pages.push({ id: 'favourites', title: 'FAVOURITES', rows: [
    kidRow('Most played kid', fv.kidsPlayed[0]), kidRow('2nd most played', fv.kidsPlayed[1]), kidRow('3rd most played', fv.kidsPlayed[2]),
    kidRow('Most wins', fv.kidsWins[0]), row('Best win rate (3+ matches)', fv.bestRate ? kidName(fv.bestRate.id) + '  ' + pctText(fv.bestRate.wins, fv.bestRate.matches) : '-'),
    row('Favourite stage', fv.stages[0] ? fv.stages[0].name + '  (' + fv.stages[0].n + ' matches)' : '-'),
    row('Favourite game', recTotal(s.byGame.smash) === 0 && recTotal(s.byGame.football) === 0 ? '-' : recTotal(s.byGame.football) > recTotal(s.byGame.smash) ? 'Football' : 'Smash'),
  ] });
  const b = s.bests;
  pages.push({ id: 'highs', title: 'HIGHS', rows: [
    row('Most damage in a match', b.biggestHit ? b.biggestHit.dmg + '%   ' + dateText(b.biggestHit.at) : '-'),
    row('Fastest win', b.fastestWin ? durText(b.fastestWin.sec) + '   ' + dateText(b.fastestWin.at) : '-'),
    row('Longest match', b.longest ? durText(b.longest.sec) + '   ' + dateText(b.longest.at) : '-'),
    row('Most KOs in a match', b.koStreak || '-'), row('Best win streak', s.bestStreak || '-'),
  ], note: 'A win your opponent handed over never counts as a fastest win; a walkover is not a longest match.' });
  const fb = s.football;
  pages.push({ id: 'totals', title: 'TOTALS', rows: [
    row('KOs', s.kos), row('Falls', s.falls), row('Damage dealt', s.damageDealt + '%'), row('Time played', durText(s.playTimeSec)),
    row('Football touchdowns', fb.tds), row('Football pass yards', fb.pass), row('Football rush yards', fb.rush), row('Football sacks', fb.sacks), row('Football interceptions', fb.ints),
    row('Football points for / against', fb.pointsFor + ' / ' + fb.pointsAgainst),
  ] });
  const hist = Array.isArray(profile.history) ? profile.history : [];
  const per = ctx.perPage || RECENT_PER_PAGE;
  const pagesN = Math.max(1, Math.ceil(hist.length / per));
  for (let i = 0; i < pagesN; i++) pages.push({ id: 'recent', title: 'RECENT ' + (i + 1) + '/' + pagesN, recent: hist.slice(i * per, (i + 1) * per), rows: [], note: hist.length ? '' : 'No recent matches.' });
  pages.push({ id: 'reset', title: 'RESET', rows: [], resettable: true, note: 'Reset clears this profile\'s record, history, badges and trophies (they are worked out from the record). Name, avatar, card and costume picks stay.' });
  return pages;
}
function emptyStatsBase() { return { matches: 0, wins: 0, losses: 0, kos: 0, falls: 0, damageDealt: 0, winStreak: 0, bestStreak: 0, playTimeSec: 0, perKid: {} }; }
