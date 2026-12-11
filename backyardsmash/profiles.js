// Backyard Kids Smash - profile store (pure logic, no DOM, runs in node and in the browser).
// Persists to localStorage key `bys.profiles.v1`. Storage is injectable for tests:
//   import { ProfileStore, MemoryStorage } from './profiles.js'; new ProfileStore(new MemoryStorage())
// The shell uses the default singleton:  import profiles from './profiles.js'  (also `import { profiles }`).
//
// Profile ids are opaque strings. Special slot values: 'guest' (never saved), 'cpu', null (empty slot).
//
// Events (EventTarget): 'change' with event.detail = { type, id?, slot? }
//   type = 'create' | 'update' | 'remove' | 'active' | 'match' | 'import' | 'reset' | 'external'

import { emptyCareer, cleanCareer, foldMatch, matchIssue, localMatchId, MODES, GAMES, RESULTS, battleCount, onlineRecord, cpuBand } from './records.js';
import { repairCard, checkCardPatch, emptyCard } from './trainercard.js';
import { earnedTrophies, trophyById } from './trophies.js';
import { buildExport, verifyChecksum, pushRevision, cleanHistoryDoc, MAX_FILE_BYTES, HISTORY_KEEP } from './storekit.js';

export const STORAGE_KEY = 'bys.profiles.v1';
export const HISTORY_KEY = 'bys.profiles.hist.v1';      // per-profile ring of the last 5 revisions (HISTORY_KEEP): undo for edits, resets, imports and deletes
export const BACKUP_KEY = 'bys.profiles.backup.v1';     // the automatic backup made just before an import / delete everything: Undo puts it back
export const STORY_KEY = 'bys.story.v1';                // Single Player progress (menus/story.js); it travels with the profiles in an export / import
export const MAX_PROFILES = 12;
export const MAX_NAME = 14;
export const MAX_HISTORY = 20;
export const GUEST_ID = 'guest';
export const CPU_ID = 'cpu';
export const SLOT_COUNT = 4;
// FORMAT_VERSION 2 = the career keys of records.js in stats, `card` (trainercard.js), match ids / modes in history. A file with a HIGHER version is opened READ-ONLY (never overwritten).
export const FORMAT_VERSION = 2;
export const EXPORT_APP = 'backyardsmash-profiles';
export const KID_COUNT = 67;
export const CONTROLLER_CHOICES = ['auto', 'kb0', 'kb1', 'pad0', 'pad1', 'pad2', 'pad3'];

// ---------------------------------------------------------------------------------------------
// Achievements (badges). `check(profile, ctx)` runs after each recorded match.
// ctx = { win, entry, config, stats }
export const ACHIEVEMENTS = [
  { id: 'first-match', name: 'Rookie', icon: '1', desc: 'Play your first match.', check: (p) => p.stats.matches >= 1 },
  { id: 'first-win', name: 'First Win', icon: 'W', desc: 'Win a match.', check: (p) => p.stats.wins >= 1 },
  { id: 'wins-10', name: 'Ten Wins', icon: '10', desc: 'Win 10 matches.', check: (p) => p.stats.wins >= 10 },
  { id: 'wins-25', name: 'Quarter Century', icon: '25', desc: 'Win 25 matches.', check: (p) => p.stats.wins >= 25 },
  { id: 'matches-25', name: 'Regular', icon: 'R', desc: 'Play 25 matches.', check: (p) => p.stats.matches >= 25 },
  { id: 'matches-100', name: 'Backyard Legend', icon: 'L', desc: 'Play 100 matches.', check: (p) => p.stats.matches >= 100 },
  { id: 'streak-3', name: 'Hat Trick', icon: '3x', desc: 'Win 3 matches in a row.', check: (p) => p.stats.bestStreak >= 3 },
  { id: 'streak-5', name: 'On Fire', icon: '5x', desc: 'Win 5 matches in a row.', check: (p) => p.stats.bestStreak >= 5 },
  { id: 'ko-10', name: 'Rough Play', icon: 'K', desc: 'Score 10 KOs in total.', check: (p) => p.stats.kos >= 10 },
  { id: 'ko-100', name: 'KO Machine', icon: 'KO', desc: 'Score 100 KOs in total.', check: (p) => p.stats.kos >= 100 },
  { id: 'rampage', name: 'Rampage', icon: '5K', desc: 'Score 5 or more KOs in one match.', check: (p, c) => !!c.entry && c.entry.kos >= 5 },
  { id: 'flawless', name: 'Untouchable', icon: 'F', desc: 'Win a match without falling once.', check: (p, c) => !!c.win && !!c.entry && c.entry.falls === 0 },
  { id: 'last-stand', name: 'Last Stand', icon: 'LS', desc: 'Win a match with only 1 stock left.', check: (p, c) => !!c.win && !!c.entry && c.entry.stocksLeft === 1 && c.entry.startStocks > 1 },
  { id: 'four-way', name: 'Four-Way Brawler', icon: '4P', desc: 'Win a match with 4 fighters.', check: (p, c) => !!c.win && !!c.entry && c.entry.players >= 4 },
  { id: 'heavy-hitter', name: 'Heavy Hitter', icon: 'HH', desc: 'Deal 1000 total damage.', check: (p) => p.stats.damageDealt >= 1000 },
  { id: 'gravity-check', name: 'Gravity Check', icon: 'G', desc: 'Fall off the stage 25 times (it happens).', check: (p) => p.stats.falls >= 25 },
  { id: 'hometown-hero', name: 'Hometown Hero', icon: 'H', desc: 'Win a match with your favourite kid.', check: (p, c) => !!c.win && !!c.entry && !!p.favKid && c.entry.kidId === p.favKid },
  { id: 'try-5', name: 'Try Them Out', icon: '5', desc: 'Play 5 different kids.', check: (p) => Object.keys(p.stats.perKid).length >= 5 },
  { id: 'try-20', name: 'Kid Collector', icon: '20', desc: 'Play 20 different kids.', check: (p) => Object.keys(p.stats.perKid).length >= 20 },
  { id: 'try-all', name: 'Gotta Smash Them All', icon: 'ALL', desc: 'Play all 67 kids.', check: (p) => Object.keys(p.stats.perKid).length >= KID_COUNT },
  { id: 'hour', name: 'Dedicated', icon: '1h', desc: 'Play for one hour in total.', check: (p) => p.stats.playTimeSec >= 3600 },
];
// badge grades 1..4 = green, blue, purple, gold (same rarity colours as trophies.js)
const BADGE_GRADES = {
  'first-match': 1, 'first-win': 1, 'wins-10': 2, 'wins-25': 2, 'matches-25': 1, 'matches-100': 3, 'streak-3': 2, 'streak-5': 3, 'ko-10': 1, 'ko-100': 3, rampage: 2, flawless: 3,
  'last-stand': 3, 'four-way': 2, 'heavy-hitter': 2, 'gravity-check': 1, 'hometown-hero': 2, 'try-5': 1, 'try-20': 3, 'try-all': 4, hour: 2,
};
for (const a of ACHIEVEMENTS) a.grade = BADGE_GRADES[a.id] || 1;
const ACH_IDS = new Set(ACHIEVEMENTS.map((a) => a.id));

// ---------------------------------------------------------------------------------------------
// Small helpers
export class MemoryStorage {
  constructor() { this._m = new Map(); }
  getItem(k) { return this._m.has(k) ? this._m.get(k) : null; }
  setItem(k, v) { this._m.set(k, String(v)); }
  removeItem(k) { this._m.delete(k); }
  clear() { this._m.clear(); }
  get length() { return this._m.size; }
  key(i) { return Array.from(this._m.keys())[i] ?? null; }
}

export class ProfileError extends Error {
  constructor(code, message) { super(message); this.name = 'ProfileError'; this.code = code; }
}

const KID_RE = /^kid(\d{2})$/;
export function isKidId(v) {
  if (typeof v !== 'string') return false;
  const m = KID_RE.exec(v);
  if (!m) return false;
  const n = +m[1];
  return n >= 1 && n <= KID_COUNT;
}
const cleanKid = (v, fallback = null) => (isKidId(v) ? v : fallback);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const SAFE_KEY = /^[A-Za-z0-9_.-]{1,40}$/;

function num(v, min, max, def = 0, int = true) {
  let n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
  if (!Number.isFinite(n)) n = def;
  if (int) n = Math.round(n);
  return Math.min(max, Math.max(min, n));
}

export function cleanName(v, fallback = '') {
  if (typeof v !== 'string') return fallback;
  // strip control chars + collapse whitespace; keep it plain text (UI uses textContent anyway).
  let s = v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029<>]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > MAX_NAME) s = s.slice(0, MAX_NAME).trim();
  return s || fallback;
}

function newId(existing, idGen) {
  for (let i = 0; i < 50; i++) {
    const id = idGen();
    if (id !== GUEST_ID && id !== CPU_ID && !existing.has(id)) return id;
  }
  let n = existing.size + 1;
  while (existing.has('p' + n)) n++;
  return 'p' + n;
}
const defaultIdGen = () => 'p' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36).padStart(3, '0');

const SETTING_RULES = {
  musicVol: (v) => num(v, 0, 1, 0.7, false),
  sfxVol: (v) => num(v, 0, 1, 0.8, false),
  voiceVol: (v) => num(v, 0, 1, 0.8, false),
  stocks: (v) => num(v, 1, 99, 3),
  time: (v) => (v === null || v === 0 ? null : num(v, 10, 5999, 480)),
  items: (v) => !!v,
  cpuLevel: (v) => num(v, 1, 9, 5),
  rumble: (v) => !!v,
  showDamage: (v) => !!v,
};
export function cleanSettings(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const k of Object.keys(SETTING_RULES)) if (hasOwn(raw, k) && raw[k] !== 'inherit') out[k] = SETTING_RULES[k](raw[k]);
  return out;
}

function blankKidStats() { return { matches: 0, wins: 0, losses: 0, kos: 0, falls: 0, damageDealt: 0 }; }
function blankStats() {
  return { matches: 0, wins: 0, losses: 0, kos: 0, falls: 0, damageDealt: 0, winStreak: 0, bestStreak: 0, playTimeSec: 0, perKid: {}, ...emptyCareer() };
}
const BIG = 1e9;
function cleanKidStats(raw) {
  const o = blankKidStats();
  if (!isObj(raw)) return o;
  o.matches = num(raw.matches, 0, BIG);
  o.wins = num(raw.wins, 0, o.matches || BIG);
  o.losses = num(raw.losses, 0, BIG);
  o.kos = num(raw.kos, 0, BIG);
  o.falls = num(raw.falls, 0, BIG);
  o.damageDealt = num(raw.damageDealt, 0, BIG);
  return o;
}
function cleanStats(raw) {
  const s = blankStats();
  if (!isObj(raw)) return s;
  s.matches = num(raw.matches, 0, BIG);
  s.wins = num(raw.wins, 0, BIG);
  s.losses = num(raw.losses, 0, BIG);
  s.kos = num(raw.kos, 0, BIG);
  s.falls = num(raw.falls, 0, BIG);
  s.damageDealt = num(raw.damageDealt, 0, BIG);
  s.winStreak = num(raw.winStreak, 0, BIG);
  s.bestStreak = Math.max(num(raw.bestStreak, 0, BIG), s.winStreak);
  s.playTimeSec = num(raw.playTimeSec, 0, BIG);
  if (isObj(raw.perKid)) {
    let n = 0;
    for (const k of Object.keys(raw.perKid)) {
      if (!isKidId(k) || n >= KID_COUNT) continue;
      s.perKid[k] = cleanKidStats(raw.perKid[k]);
      n++;
    }
  }
  Object.assign(s, cleanCareer(raw));
  return s;
}

function cleanHistoryEntry(raw) {
  if (!isObj(raw)) return null;
  const e = {
    t: num(raw.t, 0, 4102444800000, 0),
    stage: typeof raw.stage === 'string' ? raw.stage.replace(/[\u0000-\u001f<>]/g, '').slice(0, 40) : '',
    kidId: cleanKid(raw.kidId, null),
    colorSet: num(raw.colorSet, 0, 99),
    placement: num(raw.placement, 1, 4, 4),
    players: num(raw.players, 1, 4, 2),
    win: !!raw.win,
    kos: num(raw.kos, 0, 999),
    falls: num(raw.falls, 0, 999),
    damage: num(raw.damage, 0, 99999),
    stocksLeft: num(raw.stocksLeft, 0, 99),
    startStocks: num(raw.startStocks, 0, 99),
    duration: num(raw.duration, 0, 86400),
    opponents: [],
    id: typeof raw.id === 'string' && /^[A-Za-z0-9_.:-]{1,64}$/.test(raw.id) ? raw.id : '',
    game: GAMES.includes(raw.game) ? raw.game : 'smash',
    mode: MODES.includes(raw.mode) ? raw.mode : 'cpu',
    res: RESULTS.includes(raw.res) ? raw.res : (raw.win ? 'w' : 'l'),
    opp: cleanName(raw.opp, ''),
    story: !!raw.story,
    conceded: !!raw.conceded && raw.res === 'w',
    score: Array.isArray(raw.score) && raw.score.length === 2 ? [num(raw.score[0], 0, 999), num(raw.score[1], 0, 999)] : null,
  };
  if (!e.kidId && e.game !== 'football') return null;
  if (Array.isArray(raw.opponents)) {
    for (const o of raw.opponents.slice(0, 3)) {
      if (!isObj(o)) continue;
      e.opponents.push({
        kidId: cleanKid(o.kidId, null),
        name: cleanName(o.name, ''),
        cpu: !!o.cpu,
        placement: num(o.placement, 1, 4, 4),
      });
    }
  }
  return e;
}

// ---------------------------------------------------------------------------------------------
// ONLINE SIGN-IN of a profile: `online` = { coach, pw }.  coach = the name this profile plays under online ('' = the profile's own name), pw = an auto-generated password
// (what the real Backyard Football's own coach sign-in asks for next to the name). Both travel with the profile in an export / import. They are NOT a security boundary: the
// password only keeps two coaches that share a browser apart in the game's own coach list.
export const ONLINE_PW_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';     // no 0/o/1/l/i: it is typed on a phone
export const ONLINE_PW_LEN = 8, ONLINE_PW_MIN = 4, ONLINE_PW_MAX = 16;
export const ONLINE_PW_RE = /^[A-Za-z0-9]{4,16}$/;
/** a fresh random password (crypto when the browser has it; `rand` = a 0..1 function, for tests) */
export function makeOnlinePassword(rand) {
  let bytes;
  if (typeof rand === 'function') bytes = Array.from({ length: ONLINE_PW_LEN }, () => Math.floor(rand() * 256) & 255);
  else if (globalThis.crypto && globalThis.crypto.getRandomValues) bytes = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(ONLINE_PW_LEN)));
  else bytes = Array.from({ length: ONLINE_PW_LEN }, () => Math.floor(Math.random() * 256));
  return bytes.map((b) => ONLINE_PW_ALPHABET[b % ONLINE_PW_ALPHABET.length]).join('');
}
/** the coach name as the game's own sign-in takes it: lower-case letters and digits, at most 8 (what the Football page types into the Backyard Football coach screen) */
export const gameCoachName = (s) => (String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'coach').slice(0, 8);
export function cleanOnline(raw) {
  const o = isObj(raw) ? raw : {};
  return { coach: cleanName(o.coach, ''), pw: typeof o.pw === 'string' && ONLINE_PW_RE.test(o.pw) ? o.pw : '' };
}

/** Returns a fully sanitised profile object (never trusts `raw`). `idFallback` used when raw.id is bad. */
export function sanitizeProfile(raw, idFallback) {
  if (!isObj(raw)) return null;
  const p = {};
  const id = typeof raw.id === 'string' && SAFE_KEY.test(raw.id) && raw.id !== GUEST_ID && raw.id !== CPU_ID ? raw.id : idFallback;
  if (!id) return null;
  p.id = id;
  p.name = cleanName(raw.name, 'Player');
  p.avatarKid = cleanKid(raw.avatarKid, 'kid01');
  p.favKid = cleanKid(raw.favKid, null);
  p.favColorSet = num(raw.favColorSet, 0, 99);
  p.lastKid = cleanKid(raw.lastKid, null);
  p.controller = CONTROLLER_CHOICES.includes(raw.controller) ? raw.controller : 'auto';
  p.settings = cleanSettings(raw.settings);
  p.kidPrefs = {};
  if (isObj(raw.kidPrefs)) {
    let n = 0;
    for (const k of Object.keys(raw.kidPrefs)) {
      if (!isKidId(k) || n >= KID_COUNT || !isObj(raw.kidPrefs[k])) continue;
      p.kidPrefs[k] = { colorSet: num(raw.kidPrefs[k].colorSet, 0, 99) };
      n++;
    }
  }
  p.stats = cleanStats(raw.stats);
  p.history = [];
  if (Array.isArray(raw.history)) {
    for (const h of raw.history.slice(0, MAX_HISTORY)) {
      const e = cleanHistoryEntry(h);
      if (e) p.history.push(e);
    }
  }
  p.badges = {};
  if (isObj(raw.badges)) {
    for (const k of Object.keys(raw.badges)) if (ACH_IDS.has(k)) p.badges[k] = num(raw.badges[k], 0, 4102444800000, 0);
  }
  // the TRAINER CARD (trainercard.js); card._unknown keeps a newer build's keys of it
  const cardRaw = isObj(raw.card) ? raw.card : null;
  p.card = repairCard(cardRaw).card;
  if (cardRaw) { const cu = unknownBag(cardRaw, CARD_KNOWN); if (cu) p.card._unknown = cu; }
  p.online = cleanOnline(raw.online);
  p.created = num(raw.created, 0, 4102444800000, Date.now());
  p.updated = num(raw.updated, 0, 4102444800000, p.created);
  // keys this build does not know are kept, not dropped, so a newer build's profile survives a round trip through this one (bounded, JSON-safe)
  const u = unknownBag(raw, PROFILE_KNOWN);
  if (u) p._unknown = u;
  return p;
}
const PROFILE_KNOWN = new Set(['id', 'name', 'avatarKid', 'favKid', 'favColorSet', 'lastKid', 'controller', 'settings', 'kidPrefs', 'stats', 'history', 'badges', 'card', 'online', 'created', 'updated', 'guest', '_unknown', 'derived']);
const CARD_KNOWN = new Set(['made', 'look', 'bg', 'trim', 'partner', 'trophy', '_unknown']);
const UNKNOWN_MAX_CHARS = 4000;
function unknownBag(raw, known) {
  const out = {};
  let size = 0;
  const prev = isObj(raw._unknown) ? raw._unknown : null;
  for (const src of [prev, raw]) {
    if (!src) continue;
    for (const k of Object.keys(src)) {
      if (src === raw && known.has(k)) continue;
      if (!SAFE_KEY.test(k) || k === '__proto__' || hasOwn(out, k)) continue;
      let txt; try { txt = JSON.stringify(src[k]); } catch (_) { continue; }
      if (txt === undefined || size + txt.length > UNKNOWN_MAX_CHARS) continue;
      out[k] = JSON.parse(txt); size += txt.length;
    }
  }
  return Object.keys(out).length ? out : null;
}

/** Migrate any older / foreign shapes up to the current format. Returns { profiles:[raw], active:[...] } or throws. */
export function migrate(data, opts = {}) {
  if (Array.isArray(data)) return { profiles: data, active: [], version: 0 };
  if (!isObj(data)) throw new ProfileError('format', 'Not a profile file.');
  const ver = data.version ?? data.v ?? 0;
  if (typeof ver !== 'number' || ver < 0 || (ver > FORMAT_VERSION && !opts.allowNewer)) {
    throw new ProfileError('version', 'This profile file is from a newer version of the game (' + String(ver).slice(0, 12) + ').');
  }
  let list;
  if (Array.isArray(data.profiles)) list = data.profiles;
  else if (isObj(data.profiles)) list = Object.values(data.profiles);
  else if (isObj(data.profile)) list = [data.profile];
  else if (typeof data.name === 'string') list = [data];
  else throw new ProfileError('format', 'No profiles found in file.');
  if (ver === 0) {
    // v0 (hypothetical early shape): flat counters on the profile -> stats object
    list = list.map((p) => {
      if (!isObj(p) || isObj(p.stats)) return p;
      const q = { ...p, stats: {} };
      for (const k of ['matches', 'wins', 'losses', 'kos', 'falls', 'damageDealt']) if (k in p) q.stats[k] = p[k];
      return q;
    });
  }
  return { profiles: list, active: Array.isArray(data.active) ? data.active : [], version: ver, story: data.story };
}

/** v1 -> v2: a profile from before records.js: every old match was a Smash VS match, so byGame.smash is the old win/loss record; first/last match come from the history kept. */
export function backfillV2(p) {
  const s = p.stats;
  if (s.matches > 0 && !battleCount({ wins: s.byGame.smash.w + s.byGame.football.w, losses: s.byGame.smash.l + s.byGame.football.l })) {
    s.byGame.smash = { w: s.wins, l: s.losses, dr: 0, f: 0 };
  }
  for (const e of p.history) {
    if (!s.firstMatchAt || (e.t && e.t < s.firstMatchAt)) s.firstMatchAt = e.t || s.firstMatchAt;
    if (!s.lastMatchAt || e.t > s.lastMatchAt) s.lastMatchAt = e.t;
  }
  return p;
}

// ---------------------------------------------------------------------------------------------
const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));

/** Derived numbers for UI: winRate (0..1), mostPlayedKid, per-kid rows sorted by matches. */
export function deriveStats(stats) {
  const kidRows = Object.keys(stats.perKid).map((kidId) => {
    const k = stats.perKid[kidId];
    return { kidId, ...k, winRate: k.matches ? k.wins / k.matches : 0 };
  }).sort((a, b) => b.matches - a.matches || b.wins - a.wins || (a.kidId < b.kidId ? -1 : 1));
  return {
    winRate: stats.matches ? stats.wins / stats.matches : 0,
    mostPlayedKid: kidRows.length ? kidRows[0].kidId : null,
    kidRows,
    kdRatio: stats.falls ? stats.kos / stats.falls : stats.kos,
  };
}

export function formatPlayTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h) return h + 'h ' + String(m).padStart(2, '0') + 'm';
  if (m) return m + 'm ' + String(s).padStart(2, '0') + 's';
  return s + 's';
}

/** a profile as it is written to storage / an export: the unknown keys of a newer build go back to the top level */
function flat(p) {
  const { _unknown, derived, ...rest } = p;
  const card = p.card && p.card._unknown ? (() => { const { _unknown: cu, ...cr } = p.card; return { ...cu, ...cr }; })() : p.card;
  return { ...(_unknown || {}), ...rest, card };
}

export class ProfileStore extends EventTarget {
  constructor(storage, opts = {}) {
    super();
    this.storage = storage ?? null;
    this.key = opts.key || STORAGE_KEY;
    this.histKey = opts.histKey || (this.key === STORAGE_KEY ? HISTORY_KEY : this.key + '.hist');
    this.backupKey = opts.backupKey || (this.key === STORAGE_KEY ? BACKUP_KEY : this.key + '.backup');
    this.storyKey = opts.storyKey || STORY_KEY;
    this._idGen = opts.idGen || defaultIdGen;
    this._now = opts.now || (() => Date.now());
    this.volatile = !!opts.volatile;           // true = this browser gave us no real storage: everything is kept in memory for this visit only
    this.lastError = null;
    this.readOnly = false;                      // true when the stored file was written by a NEWER build: shown, never written
    this.newerVersion = null;
    this._writeFailed = false;                  // sticky: set by a write that failed or did not read back, cleared by the next write that did
    this._persisted = null;                     // navigator.storage.persisted() once asked
    this._seq = 0;
    this._online = undefined;                   // which profile records my online matches: undefined = follow P1, 'none' = nobody, or a profile id
    this._profiles = [];
    this._active = new Array(SLOT_COUNT).fill(null);
    this._guest = this._makeGuest();
    this._load();
    try { const o = this.storage && this.storage.getItem(this.key + '.online'); if (o) this._online = o; } catch (_) { /* ignore */ }
    this._bindExternal();
  }

  // ----- persistence --------------------------------------------------------------------------
  _load() {
    this._profiles = [];
    this._active = new Array(SLOT_COUNT).fill(null);
    this.readOnly = false; this.newerVersion = null;
    let txt = null;
    try { txt = this.storage ? this.storage.getItem(this.key) : null; } catch (e) { this.lastError = { code: 'storage', message: String(e) }; }
    if (!txt) return;
    try {
      const data = JSON.parse(txt);
      const m = migrate(data, { allowNewer: true });
      if (m.version > FORMAT_VERSION) { this.readOnly = true; this.newerVersion = m.version; this.lastError = { code: 'version', message: 'These profiles were saved by a newer version of the game (' + m.version + '). They are shown, but this version will not change them.' }; }
      const ids = new Set();
      for (const raw of m.profiles) {
        if (this._profiles.length >= MAX_PROFILES) break;
        let p = sanitizeProfile(raw, newId(ids, this._idGen));
        if (!p || ids.has(p.id)) continue;
        if (m.version < 2 && !this.readOnly) p = backfillV2(p);
        ids.add(p.id);
        this._profiles.push(p);
      }
      for (let i = 0; i < SLOT_COUNT; i++) {
        const a = m.active[i];
        if (a === GUEST_ID || a === CPU_ID || (typeof a === 'string' && ids.has(a))) this._active[i] = a;
      }
      // an older file is upgraded in storage the first time it is read, and the old document is kept as a revision of each profile
      if (!this.readOnly && m.version < FORMAT_VERSION && m.version >= 1) {
        for (const raw of m.profiles) { const q = this._profiles.find((x) => isObj(raw) && x.id === raw.id); if (q) this._snapRaw(q.id, raw, 'before upgrade v' + m.version); }
        this._save();
      }
    } catch (e) {
      // corrupt data: keep a backup copy, start fresh, never throw
      this.lastError = { code: 'corrupt', message: String(e && e.message || e) };
      try { this.storage.setItem(this.key + '.corrupt', txt); } catch (_) { /* ignore */ }
      this._profiles = [];
    }
  }

  _save() {
    if (!this.storage) return true;
    if (this.readOnly) { this.lastError = { code: 'readonly', message: 'These profiles were saved by a newer version of the game and are read-only here.' }; return false; }
    try {
      const txt = JSON.stringify({ v: FORMAT_VERSION, profiles: this._profiles.map(flat), active: this._active });
      this.storage.setItem(this.key, txt);
      if (this.storage.getItem(this.key) !== txt) throw new Error('the browser did not keep what was written');   // read-back: a browser that drops writes silently is NOT SAVED too
      this._writeFailed = false;
      return true;
    } catch (e) {
      this._writeFailed = true;
      this.lastError = { code: 'storage', message: String(e && e.message || e) };
      return false;
    }
  }

  _bindExternal() {
    // pick up changes made in another tab
    const g = globalThis;
    if (typeof g.addEventListener === 'function' && this.storage && g.localStorage === this.storage) {
      g.addEventListener('storage', (ev) => {
        if (ev.key !== this.key && ev.key !== null) return;
        this._load();
        this._emit('external');
      });
    }
  }

  _emit(type, extra = {}) {
    this.dispatchEvent(new CustomEvent('change', { detail: { type, ...extra } }));
  }

  _makeGuest() {
    const p = sanitizeProfile({ id: 'g', name: 'Guest', avatarKid: 'kid01' }, 'g');
    p.id = GUEST_ID;
    p.guest = true;
    return p;
  }

  _find(id) { return this._profiles.find((p) => p.id === id) || null; }
  _present(p) {
    const c = clone(p);
    c.derived = deriveStats(c.stats);
    return c;
  }
  _ro() { if (this.readOnly) throw new ProfileError('readonly', 'These profiles were saved by a newer version of the game and are read-only here.'); }

  // ----- storage health (the NOT SAVED banner, 'ask the browser to keep my data', 'where your data lives') -----------------------------------
  /** true when this visit's profiles will NOT survive closing the page: no real storage, a write that failed or did not read back, or a read-only (newer) file */
  get notSaved() { return this.volatile || this._writeFailed || this.readOnly; }
  /** a plain snapshot of how safe the data is */
  storageStatus() {
    let bytes = 0;
    try { const t = this.storage && this.storage.getItem(this.key); bytes = t ? t.length : 0; } catch (_) { /* ignore */ }
    return {
      kind: this.volatile || !this.storage ? 'memory' : 'localStorage', key: this.key, volatile: this.volatile, writeFailed: this._writeFailed, readOnly: this.readOnly, newerVersion: this.newerVersion,
      notSaved: this.notSaved, persisted: this._persisted, bytes, lastError: this.lastError ? { ...this.lastError } : null,
      reason: this.readOnly ? 'newer' : this.volatile ? 'no-storage' : this._writeFailed ? 'write-failed' : '',
    };
  }
  /** write + read back + remove a probe key; true when this browser really keeps data. A failed probe sets the sticky NOT SAVED flag. */
  probeStorage() {
    if (this.volatile || !this.storage) return false;
    try { const k = '__bys_probe2'; this.storage.setItem(k, String(this._now())); const ok = this.storage.getItem(k) !== null; this.storage.removeItem(k); if (!ok) throw new Error('probe did not read back'); return true; } catch (e) { this._writeFailed = true; this.lastError = { code: 'storage', message: String(e && e.message || e) }; return false; }
  }
  /** try the write again (the banner's TRY AGAIN button): true when the data is saved now */
  retrySave() { if (this.volatile) return false; const ok = this._save(); this._emit('storage'); return ok; }
  /** ask the browser not to evict this site's data (navigator.storage.persist) -> { supported, granted } */
  async requestPersist() {
    const st = globalThis.navigator && globalThis.navigator.storage;
    if (!st || typeof st.persist !== 'function') return { supported: false, granted: false };
    try { const granted = !!(await st.persist()); this._persisted = granted; this._emit('storage'); return { supported: true, granted }; } catch (e) { return { supported: true, granted: false, error: String(e && e.message || e) }; }
  }
  /** is the data already protected from eviction? -> true | false | null (the browser cannot say) */
  async checkPersisted() {
    const st = globalThis.navigator && globalThis.navigator.storage;
    if (!st || typeof st.persisted !== 'function') return null;
    try { this._persisted = !!(await st.persisted()); } catch (_) { this._persisted = null; }
    return this._persisted;
  }
  async estimate() {
    const st = globalThis.navigator && globalThis.navigator.storage;
    if (!st || typeof st.estimate !== 'function') return null;
    try { const e = await st.estimate(); return { usage: e.usage || 0, quota: e.quota || 0 }; } catch (_) { return null; }
  }

  // ----- revisions (the last 5 of each profile), the automatic backup, undo ---------------------------------------------------------------------
  _histDoc() { try { return cleanHistoryDoc(JSON.parse((this.storage && this.storage.getItem(this.histKey)) || '{}')); } catch (_) { return {}; } }
  _histSave(doc) { if (!this.storage || this.readOnly) return false; try { this.storage.setItem(this.histKey, JSON.stringify(doc)); return true; } catch (_) { return false; } }
  _snapRaw(id, raw, reason) {
    try {
      const doc = this._histDoc();
      doc[id] = pushRevision(doc[id], { at: this._now(), reason, json: JSON.stringify(raw) });
      this._histSave(doc);
    } catch (_) { /* a revision is a nicety: never block the real change */ }
  }
  /** keep the CURRENT state of a profile as a revision (called just before it changes) */
  _snap(p, reason) { if (p && !p.guest) this._snapRaw(p.id, flat(p), reason); }
  /** the revisions kept of a profile, newest first: [{ index, at, reason, name, matches }] */
  listHistory(id) {
    const ring = this._histDoc()[id] || [];
    return ring.map((r, index) => { let o = null; try { o = JSON.parse(r.json); } catch (_) { /* ignore */ } return { index, at: r.at, reason: r.reason, name: o && typeof o.name === 'string' ? cleanName(o.name, '?') : '?', matches: o && isObj(o.stats) ? num(o.stats.matches, 0, BIG) : 0 }; });
  }
  /** deleted profiles that can still be brought back: [{ id, name, at, matches }] */
  listDeleted() {
    const doc = this._histDoc(), out = [];
    for (const id of Object.keys(doc)) {
      if (this._find(id) || !doc[id].length) continue;
      const top = this.listHistory(id)[0];
      if (top && top.reason === 'deleted') out.push({ id, name: top.name, at: top.at, matches: top.matches });
    }
    return out.sort((a, b) => b.at - a.at);
  }
  /** put revision `index` of profile `id` back (a deleted profile comes back as a new profile if there is room). The state it replaces is kept as a revision. */
  restoreRevision(id, index = 0) {
    if (this.readOnly) return false;
    const ring = this._histDoc()[id]; const r = ring && ring[index | 0]; if (!r) return false;
    let raw; try { raw = JSON.parse(r.json); } catch (_) { return false; }
    const p = sanitizeProfile({ ...raw, id }, id); if (!p) return false;
    const at = this._profiles.findIndex((q) => q.id === id);
    if (at >= 0) { this._snap(this._profiles[at], 'before restore'); this._profiles[at] = p; }
    else { if (this._profiles.length >= MAX_PROFILES) return false; this._profiles.push(p); }
    this._save(); this._emit('update', { id });
    return true;
  }
  /** keep EVERYTHING (profiles, who is in which slot, story progress) as the one automatic backup, just before something big (an import, delete everything) */
  backupNow(reason) {
    if (!this.storage || this.readOnly) return false;
    try { this.storage.setItem(this.backupKey, JSON.stringify({ at: this._now(), reason: String(reason || '').slice(0, 30), json: this.exportAll({ noLimit: true }) })); return true; } catch (e) { this.lastError = { code: 'storage', message: 'Could not keep a backup: ' + String(e && e.message || e) }; return false; }
  }
  /** the automatic backup, if there is one: { at, reason, profiles } */
  getBackup() {
    try {
      const b = JSON.parse((this.storage && this.storage.getItem(this.backupKey)) || 'null');
      if (!isObj(b) || typeof b.json !== 'string') return null;
      const o = JSON.parse(b.json);
      return { at: num(b.at, 0, 4102444800000, 0), reason: typeof b.reason === 'string' ? b.reason : '', profiles: Array.isArray(o.profiles) ? o.profiles.length : 0, story: !!o.story };
    } catch (_) { return null; }
  }
  /** UNDO: put the automatic backup back (everything it held replaces what is there now). The backup is used up. -> { ok, error? } */
  undoBackup() {
    if (this.readOnly) return { ok: false, error: 'read-only' };
    let b; try { b = JSON.parse((this.storage && this.storage.getItem(this.backupKey)) || 'null'); } catch (_) { b = null; }
    if (!isObj(b) || typeof b.json !== 'string') return { ok: false, error: 'There is no backup to go back to.' };
    const r = this.importAll(b.json, { mode: 'replace', noBackup: true, restoreActive: true });
    if (r.ok) { try { this.storage.removeItem(this.backupKey); } catch (_) { /* ignore */ } this._emit('import', { restored: true }); return { ok: true }; }
    return { ok: false, error: r.errors[0] || 'The backup could not be restored.' };
  }
  dropBackup() { try { this.storage && this.storage.removeItem(this.backupKey); } catch (_) { /* ignore */ } }

  // ----- reading ------------------------------------------------------------------------------
  /** Array of profile clones in creation order. `{includeGuest:true}` appends the Guest pseudo-profile. */
  listProfiles(opts = {}) {
    const out = this._profiles.map((p) => this._present(p));
    if (opts.includeGuest) out.push(this._present(this._guest));
    return out;
  }
  /** alias of listProfiles (older shell code calls list()) */
  list(opts) { return this.listProfiles(opts); }
  get count() { return this._profiles.length; }
  get max() { return MAX_PROFILES; }
  canCreate() { return !this.readOnly && this._profiles.length < MAX_PROFILES; }
  /** profile clone, the Guest object for 'guest', or null. */
  get(id) {
    if (id === GUEST_ID) return this._present(this._guest);
    const p = this._find(id);
    return p ? this._present(p) : null;
  }

  // ----- create / update / remove ------------------------------------------------------------
  create(name, opts = {}) {
    this._ro();
    if (this._profiles.length >= MAX_PROFILES) throw new ProfileError('max', 'Profile limit reached (' + MAX_PROFILES + ').');
    const now = this._now();
    const ids = new Set(this._profiles.map((p) => p.id));
    const nm = cleanName(name, '') || 'Player ' + (this._profiles.length + 1);
    const avatar = cleanKid(opts.avatarKid, null) || 'kid' + String((this._profiles.length % KID_COUNT) + 1).padStart(2, '0');
    const p = sanitizeProfile({
      id: newId(ids, this._idGen), name: nm, avatarKid: avatar,
      favKid: opts.favKid, favColorSet: opts.favColorSet, controller: opts.controller,
      settings: opts.settings, created: now, updated: now,
      online: { coach: isObj(opts.online) ? opts.online.coach : '', pw: isObj(opts.online) && opts.online.pw ? opts.online.pw : makeOnlinePassword() },
    }, newId(ids, this._idGen));
    this._profiles.push(p);
    this._save();
    this._emit('create', { id: p.id });
    return this._present(p);
  }

  /** patch keys: name, avatarKid, favKid, favColorSet, controller, settings (merged), lastKid, card (a trainercard.js patch). Unknown keys ignored. */
  update(id, patch = {}) {
    if (id === GUEST_ID) {
      this._applyPatch(this._guest, patch);
      this._emit('update', { id });
      return this._present(this._guest);
    }
    this._ro();
    const p = this._find(id);
    if (!p) throw new ProfileError('notfound', 'No such profile.');
    if (isObj(patch) && Object.keys(patch).some((k) => k !== 'lastKid')) this._snap(p, 'edit');
    this._applyPatch(p, patch);
    p.updated = this._now();
    this._save();
    this._emit('update', { id });
    return this._present(p);
  }

  _applyPatch(p, patch) {
    if (!isObj(patch)) return;
    if (hasOwn(patch, 'name')) { const n = cleanName(patch.name, ''); if (n && !p.guest) p.name = n; }
    if (hasOwn(patch, 'avatarKid')) p.avatarKid = cleanKid(patch.avatarKid, p.avatarKid);
    if (hasOwn(patch, 'favKid')) p.favKid = patch.favKid === null ? null : cleanKid(patch.favKid, p.favKid);
    if (hasOwn(patch, 'favColorSet')) p.favColorSet = num(patch.favColorSet, 0, 99, p.favColorSet);
    if (hasOwn(patch, 'lastKid')) p.lastKid = cleanKid(patch.lastKid, p.lastKid);
    if (hasOwn(patch, 'controller') && CONTROLLER_CHOICES.includes(patch.controller)) p.controller = patch.controller;
    if (hasOwn(patch, 'settings') && isObj(patch.settings)) {
      // value 'inherit' removes the key (profile then follows the global Options)
      const merged = { ...p.settings, ...cleanSettings(patch.settings) };
      for (const k of Object.keys(patch.settings)) if (patch.settings[k] === 'inherit') delete merged[k];
      p.settings = merged;
    }
    if (hasOwn(patch, 'online') && isObj(patch.online) && !p.guest) {
      if (hasOwn(patch.online, 'coach')) p.online.coach = cleanName(patch.online.coach, '');
      if (hasOwn(patch.online, 'pw') && typeof patch.online.pw === 'string' && ONLINE_PW_RE.test(patch.online.pw)) p.online.pw = patch.online.pw;
    }
    if (hasOwn(patch, 'card')) {
      const c = checkCardPatch(patch.card);
      if (c.ok) { const keep = p.card && p.card._unknown; p.card = { ...p.card, ...c.patch }; if (keep) p.card._unknown = keep; }
    }
  }

  /** change the TRAINER CARD of a profile (trainercard.js patch: made, look, bg, trim, partner, trophy). -> { ok } | { ok:false, message } */
  setCard(id, patch) {
    const c = checkCardPatch(patch);
    if (!c.ok) return { ok: false, key: c.key, message: c.message };
    if (this.readOnly) return { ok: false, message: 'read-only' };
    const p = id === GUEST_ID ? null : this._find(id);
    if (!p) return { ok: false, message: 'No such profile.' };
    this._snap(p, 'card');
    this._applyPatch(p, { card: c.patch });
    p.updated = this._now();
    this._save(); this._emit('update', { id, card: true });
    return { ok: true, card: clone(p.card) };
  }

  remove(id) {
    if (this.readOnly) return false;
    const i = this._profiles.findIndex((p) => p.id === id);
    if (i < 0) return false;
    this._snap(this._profiles[i], 'deleted');
    this._profiles.splice(i, 1);
    for (let s = 0; s < SLOT_COUNT; s++) if (this._active[s] === id) this._active[s] = null;
    this._save();
    this._emit('remove', { id });
    return true;
  }

  // ----- active profile per player slot ------------------------------------------------------
  /** id = profile id | 'guest' | 'cpu' | null. Returns true if set. */
  setActive(slot, id) {
    slot = Number(slot);
    if (!Number.isInteger(slot) || slot < 0 || slot >= SLOT_COUNT) return false;
    if (id === undefined) id = null;
    if (!(id === null || id === GUEST_ID || id === CPU_ID || this._find(id))) return false;
    this._active[slot] = id;
    this._save();
    this._emit('active', { slot, id });
    return true;
  }
  /** id stored for a slot (profile id | 'guest' | 'cpu' | null) */
  getActive(slot) { return this._active[slot] ?? null; }
  activeSlots() { return this._active.slice(); }
  /** profile clone for the slot (Guest object for 'guest'; null for cpu / empty) */
  activeProfile(slot) {
    const id = this._active[slot];
    return id ? this.get(id) : null;
  }

  // ----- per-kid costume / colour picks ------------------------------------------------------
  /** { colorSet } the profile prefers for that kid (favourite kid falls back to favColorSet; else 0). */
  kidPrefs(id, kidId) {
    const p = id === GUEST_ID ? this._guest : this._find(id);
    if (!p || !isKidId(kidId)) return { colorSet: 0 };
    if (hasOwn(p.kidPrefs, kidId)) return { colorSet: p.kidPrefs[kidId].colorSet };
    if (p.favKid === kidId) return { colorSet: p.favColorSet };
    return { colorSet: 0 };
  }
  setKidPrefs(id, kidId, prefs = {}) {
    const p = id === GUEST_ID ? this._guest : this._find(id);
    if (!p || !isKidId(kidId) || !isObj(prefs)) return false;
    const cur = hasOwn(p.kidPrefs, kidId) ? p.kidPrefs[kidId] : { colorSet: this.kidPrefs(id, kidId).colorSet };
    const next = { colorSet: hasOwn(prefs, 'colorSet') ? num(prefs.colorSet, 0, 99, cur.colorSet) : cur.colorSet };
    p.kidPrefs[kidId] = next;
    if (p.favKid === kidId) p.favColorSet = next.colorSet;
    if (!p.guest) { p.updated = this._now(); this._save(); }
    this._emit('update', { id, kidId });
    return true;
  }

  // ----- match recording ---------------------------------------------------------------------
  /** fold match `m` (records.js shape) into profile `p`: stats, history, badges, trophies. No save, no event. -> a result row */
  _fold(p, m, extra = {}) {
    const f = foldMatch(p.stats, m);
    const row = { profileId: p.id, name: p.name, win: m.res === 'w', res: m.res, game: m.game, mode: m.mode, duplicate: !!f.duplicate, entry: null, newBadges: [], newTrophies: [], callouts: f.callouts };
    if (f.duplicate) return row;
    const beforeT = earnedTrophies(p);
    p.stats = f.stats;
    const entry = {
      t: m.at, stage: String(m.stage || '').slice(0, 40), kidId: cleanKid(m.kidId, null), colorSet: num(m.colorSet, 0, 99), placement: num(m.placement, 1, 4, m.res === 'w' ? 1 : 2), players: num(m.players, 1, 4, 2),
      win: m.res === 'w', kos: num(m.kos, 0, 999), falls: num(m.falls, 0, 999), damage: num(m.damage, 0, 99999), stocksLeft: num(m.stocksLeft, 0, 99), startStocks: num(m.startStocks, 0, 99), duration: num(m.durationSec, 0, 86400),
      opponents: [], id: m.id, game: m.game, mode: m.mode, res: m.res, opp: cleanName(m.opp, ''), story: !!m.story, conceded: !!m.conceded && m.res === 'w',
      score: Array.isArray(m.score) && m.score.length === 2 ? [num(m.score[0], 0, 999), num(m.score[1], 0, 999)] : null,
    };
    for (const o of (Array.isArray(m.opponents) ? m.opponents : []).slice(0, 3)) {
      if (!isObj(o)) continue;
      entry.opponents.push({ kidId: cleanKid(o.kidId, null), name: cleanName(o.name, ''), cpu: !!o.cpu, placement: num(o.placement, 1, 4, 4) });
    }
    p.history.unshift(entry);
    if (p.history.length > MAX_HISTORY) p.history.length = MAX_HISTORY;
    if (m.game === 'smash' && entry.kidId) p.lastKid = entry.kidId;
    p.updated = m.at;
    const ctx = { win: m.res === 'w', entry, config: extra.config || {}, stats: p.stats };
    for (const a of ACHIEVEMENTS) {
      if (hasOwn(p.badges, a.id)) continue;
      let ok = false;
      try { ok = !!a.check(p, ctx); } catch (_) { ok = false; }
      if (ok) { p.badges[a.id] = m.at; row.newBadges.push({ id: a.id, name: a.name, desc: a.desc, icon: a.icon, grade: a.grade }); }
    }
    row.newTrophies = earnedTrophies(p).filter((id) => !beforeT.includes(id)).map((id) => { const t = trophyById(id); return { id, name: t.name, rule: t.rule, grade: t.grade, icon: t.icon }; });
    row.entry = clone(entry);
    return row;
  }

  /**
   * results = battle.results = [{slot,kidId,placement,kos,falls,damageDealt,stocksLeft,percent}]
   * config  = the match config { stage, stocks, time, players:[{slot,kidId,colorSet,controller,cpuLevel,team,name,profileId?}], story? }
   * Duration (seconds) is read from opts.durationSec, config.durationSec, results.durationSec, or
   * (Date.now()-config.startedAt) when the caller stamped config.startedAt in ms.
   * Profile for a slot: config.players[].profileId, else the store's active slot id (Single Player: P1's active profile). CPU players and
   * Guest never get recorded. opts.matchId (or config.matchId) makes the call idempotent: the same id folds once. Without one every call counts.
   * Returns [{profileId, name, win, res, newBadges:[achievement defs], newTrophies, callouts, entry, duplicate}].
   */
  recordMatch(results, config = {}, opts = {}) {
    const out = [];
    if (this.readOnly) return out;
    if (config && (config.noStats || config.practice)) return out; // Test Lab / practice matches are not recorded
    const list = Array.isArray(results) ? results : (results && Array.isArray(results.results) ? results.results : []);
    if (!list.length) return out;
    const cfgPlayers = Array.isArray(config && config.players) ? config.players : [];
    const planPlayer = (slot) => cfgPlayers.find((q) => q && q.slot === slot) || null;
    let dur = Number(opts.durationSec ?? (config && config.durationSec) ?? (results && results.durationSec));
    if (!Number.isFinite(dur) && config && Number.isFinite(config.startedAt)) dur = (this._now() - config.startedAt) / 1000;
    dur = Number.isFinite(dur) ? Math.min(Math.max(0, Math.round(dur)), 86400) : 0;
    const startStocks = num(config && config.stocks, 0, 99, 0);
    const stageName = config && config.stage ? String(config.stage.name || config.stage.id || '') : '';

    const winner = list.find((r) => r && r.placement === 1) || null;
    const winnerPlan = winner ? planPlayer(winner.slot) : null;
    const hasTeams = cfgPlayers.some((q) => q && q.team !== null && q.team !== undefined);
    const tie = list.filter((r) => r && r.placement === 1).length > 1 && !hasTeams;
    const credited = new Set();
    const now = this._now();
    const baseId = opts.matchId || (config && config.matchId) || null;
    const solo = !!(config && (config.story || config.online));          // these configs carry profileId: null for the human, who is whoever is in slot P1

    const info = list.map((r) => {
      const pl = planPlayer(r.slot) || {};
      const cpu = pl.controller === 'cpu' || (pl.profileId === undefined && this._active[r.slot] === CPU_ID);
      let pid = pl.profileId !== undefined && !(solo && pl.profileId === null) ? pl.profileId : this._active[r.slot];
      if (cpu) pid = null;
      return { r, pl, cpu, pid };
    });

    for (const me of info) {
      const { r, pl, cpu, pid } = me;
      if (!isObj(r) || cpu || !pid || pid === GUEST_ID || credited.has(pid)) continue;
      const p = this._find(pid);
      if (!p) continue;
      const kidId = cleanKid(r.kidId, null) || cleanKid(pl.kidId, null);
      if (!kidId) continue;
      credited.add(pid);
      const placement = num(r.placement, 1, 4, list.length);
      const sameTeam = pl.team !== null && pl.team !== undefined && winnerPlan && winnerPlan.team === pl.team;
      const win = placement === 1 || !!sameTeam;
      const others = info.filter((o) => o !== me);
      const cpuLevels = others.filter((o) => o.cpu).map((o) => num(o.pl.cpuLevel, 1, 9, 5));
      const m = {
        id: baseId || localMatchId({ game: 'smash', startedAt: now, salt: 'x' + (++this._seq) }), at: now, game: 'smash', mode: others.some((o) => !o.cpu) ? 'local' : 'cpu',
        res: win && tie && !sameTeam ? 'd' : win ? 'w' : 'l', durationSec: dur, kidId, colorSet: num(pl.colorSet, 0, 99), stage: stageName, players: list.length, placement,
        kos: num(r.kos, 0, 999), falls: num(r.falls, 0, 999), damage: num(r.damageDealt, 0, 99999), stocksLeft: num(r.stocksLeft, 0, 99), startStocks,
        cpuLevel: cpuLevels.length ? Math.max(...cpuLevels) : 5, story: !!(config && config.story), opponents: [],
      };
      for (const other of others) {
        const oKid = cleanKid(other.r && other.r.kidId, null) || cleanKid(other.pl.kidId, null);
        const op = other.pid && other.pid !== GUEST_ID ? this._find(other.pid) : null;
        m.opponents.push({ kidId: oKid, name: cleanName(op ? op.name : (other.pl.name || (other.cpu ? 'CPU' : 'Guest')), ''), cpu: !!other.cpu, placement: num(other.r && other.r.placement, 1, 4, 4) });
      }
      m.opponents = m.opponents.slice(0, 3);
      try { out.push(this._fold(p, m, { config })); } catch (e) { this.lastError = { code: 'record', message: String(e && e.message || e) }; }
    }
    if (out.some((o) => !o.duplicate)) {
      this._save();
      this._emit('match', { ids: out.filter((o) => !o.duplicate).map((o) => o.profileId) });
    }
    return out;
  }

  /**
   * Record ONE finished match for profile `pid` (Football, online matches, a forfeit). `m` = the match of records.js ({ id, game, mode, res, durationSec, ... }); `at` is filled in.
   * Idempotent by m.id. -> the result row of recordMatch, or null (no such profile / read-only / a bad match).
   */
  recordResult(pid, m, opts = {}) {
    if (this.readOnly || !pid || pid === GUEST_ID || pid === CPU_ID) return null;
    const p = this._find(pid);
    if (!p || !isObj(m)) return null;
    try {
      const row = this._fold(p, { at: this._now(), ...m }, opts);
      if (!row.duplicate) { this._save(); this._emit('match', { ids: [pid] }); }
      return row;
    } catch (e) { this.lastError = { code: 'record', message: String(e && e.message || e) }; return null; }
  }

  /**
   * The entry point for the REAL Backyard Football page (backyardfootball/js/bf.js): a finished match { t, mode:'online'|'cpu', opp, my, their, res:'W'|'L'|'T', online?, id? } of `pid`.
   * -> the result row of recordResult, or null. Idempotent by the entry's id (made from t / opponent / score when it has none).
   */
  recordGame(game, pid, e) {
    if (game !== 'football' || !isObj(e)) return null;
    const my = num(e.my, 0, 99999), their = num(e.their, 0, 99999);
    const res = e.res === 'W' || e.res === 'w' ? 'w' : e.res === 'L' || e.res === 'l' ? 'l' : e.res === 'T' || e.res === 't' || e.res === 'd' ? 'd' : my > their ? 'w' : my < their ? 'l' : 'd';
    const mode = e.online || e.mode === 'online' ? 'online' : 'cpu';
    const at = num(e.t, 0, 4102444800000, this._now());
    const id = typeof e.id === 'string' && /^[A-Za-z0-9_.:-]{1,64}$/.test(e.id) ? e.id : 'rf_' + at.toString(36) + '_' + my + '_' + their + '_' + cleanName(e.opp, 'x').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10);
    return this.recordResult(pid, { id, at, game: 'football', mode, res, durationSec: num(e.durationSec, 0, 86400), opp: mode === 'online' ? cleanName(e.opp, 'Opponent') : '', cpuLevel: 5, score: [my, their], fb: { pointsFor: my, pointsAgainst: their } });
  }

  // ----- who records online matches, and what the lobby shows beside a name ---------------------------------------------------------------------------
  /** which profile records my online matches: the one picked in the lobby (setOnlineProfile), else the profile in player slot P1, else the most recently used profile; null = nobody */
  onlineProfileId() {
    if (this._online === 'none') return null;
    if (this._online && this._find(this._online)) return this._online;
    const a = this._active[0];
    if (a && a !== GUEST_ID && a !== CPU_ID && this._find(a)) return a;
    const last = this._profiles.slice().sort((x, y) => (y.updated || 0) - (x.updated || 0))[0];
    return last ? last.id : null;
  }
  /** id | 'none' | null (null = follow P1) */
  setOnlineProfile(id) { this._online = id === 'none' ? 'none' : (id && this._find(id) ? id : undefined); try { this._saveMisc(); } catch (_) { /* ignore */ } this._emit('active', { online: true }); return this.onlineProfileId(); }
  _saveMisc() { if (this.storage && !this.readOnly) { try { this.storage.setItem(this.key + '.online', this._online === undefined ? '' : String(this._online)); } catch (_) { /* ignore */ } } }
  /**
   * The ONLINE SIGN-IN of the profile in player slot `slot` (0..3; omitted / null = the profile that records my online matches): the coach name and the auto-generated password.
   * A profile from before this feature gets its password the first time it is asked for (and is saved). Guest gets the coach name 'Guest' and a password that lasts for this visit only.
   * -> { profileId, guest, name (the coach name as written, <= 14), coach (what the game's own sign-in takes: a-z0-9, <= 8), pw, saved } or null (CPU / nobody)
   */
  onlineCreds(slot) {
    const id = slot === undefined || slot === null ? this.onlineProfileId() : this._active[Number(slot)];
    if (!id || id === CPU_ID) return null;
    if (id === GUEST_ID) { if (!this._guestPw) this._guestPw = makeOnlinePassword(); return { profileId: GUEST_ID, guest: true, name: 'Guest', coach: gameCoachName('Guest'), pw: this._guestPw, saved: false }; }
    const p = this._find(id);
    if (!p) return null;
    let saved = true;
    if (!p.online.pw) { p.online.pw = makeOnlinePassword(); saved = this.readOnly ? false : this._save(); }
    const name = p.online.coach || p.name;
    return { profileId: p.id, guest: false, name, coach: gameCoachName(name), pw: p.online.pw, saved };
  }
  /** change the online coach name ('' = the profile's name) and / or the password of a profile. -> { ok, message? } */
  setOnlineCreds(id, patch) {
    if (this.readOnly) return { ok: false, message: 'read-only' };
    const p = this._find(id); if (!p) return { ok: false, message: 'No such profile.' };
    if (!isObj(patch)) return { ok: false, message: 'a patch is an object' };
    if (hasOwn(patch, 'pw') && !(typeof patch.pw === 'string' && ONLINE_PW_RE.test(patch.pw))) return { ok: false, message: 'The password is ' + ONLINE_PW_MIN + ' to ' + ONLINE_PW_MAX + ' letters and digits.' };
    this._snap(p, 'online');
    this._applyPatch(p, { online: patch }); p.updated = this._now();
    this._save(); this._emit('update', { id, online: true });
    return { ok: true };
  }
  /** a new random password for a profile (the NEW PASSWORD button) -> the password, or '' */
  newOnlinePassword(id) { const pw = makeOnlinePassword(); return this.setOnlineCreds(id, { pw }).ok ? pw : ''; }
  /** { profileId, name, w, l, f, lobby:[w, l], text:'W-L' } of the profile that records my online matches, or null */
  onlineLine() {
    const id = this.onlineProfileId(); const p = id && this._find(id);
    if (!p) return null;
    const o = onlineRecord(p.stats);
    return { profileId: p.id, name: p.name, w: o.w, l: o.l, f: o.f, total: o.total, lobby: o.lobby, text: o.lobbyText };
  }

  /** Clear stats / history / badges of one profile (keeps name, avatar, card, prefs). The state it clears is kept as a revision (undo). The ids of matches already counted are kept so a replay cannot count them again. */
  resetStats(id) {
    if (this.readOnly) return false;
    const p = this._find(id);
    if (!p) return false;
    this._snap(p, 'reset');
    const seen = p.stats.seen || [];
    p.stats = blankStats(); p.stats.seen = seen.slice(0, 80); p.history = []; p.badges = {}; p.lastKid = null; p.updated = this._now();
    this._save();
    this._emit('update', { id });
    return true;
  }

  // ----- export / import ---------------------------------------------------------------------
  _readStory() {
    try {
      const t = this.storage && this.storage.getItem(this.storyKey);
      return t ? cleanStory(JSON.parse(t)) : null;
    } catch (_) { return null; }
  }
  /**
   * JSON text of every profile (Guest is never exported) + the Single Player story progress + a SHA-256 checksum. `{ids:[..]}` exports a subset, `{story:false}` leaves the story out.
   * Throws RangeError('size') when the file would be larger than MAX_FILE_BYTES.
   */
  exportAll(opts = {}) {
    const sel = Array.isArray(opts.ids) ? new Set(opts.ids) : null;
    const profiles = this._profiles.filter((p) => !sel || sel.has(p.id)).map(flat);
    return buildExport({
      app: EXPORT_APP, version: FORMAT_VERSION, exportedAt: new Date(this._now()).toISOString(),
      profiles, active: sel ? [] : this._active.slice(), story: opts.story === false ? null : this._readStory(),
    });
  }
  /** one profile as a file (the per-profile EXPORT button) */
  exportProfile(id) { return this.exportAll({ ids: [id] }); }

  /**
   * What an import WOULD do, without doing it (the import preview): file size, checksum ('ok' | 'missing' | 'mismatch'), file version, and per profile whether it is new / replaces one / is skipped.
   * -> { ok, errors, bytes, checksum, version, newer, mode, profiles:[{ id, name, matches, status:'new'|'replaces'|'skipped', current? }], story, willAdd, willReplace, willSkip, willRemove }
   */
  previewImport(json, opts = {}) {
    const mode = opts.mode === 'replace' ? 'replace' : 'merge';
    const r = { ok: false, errors: [], bytes: typeof json === 'string' ? json.length : 0, checksum: 'missing', version: null, newer: false, mode, profiles: [], story: false, willAdd: 0, willReplace: 0, willSkip: 0, willRemove: 0 };
    try {
      let data = json;
      if (typeof json === 'string') { if (json.length > MAX_FILE_BYTES) throw new ProfileError('size', 'File is too large (more than ' + Math.round(MAX_FILE_BYTES / 1048576) + ' MB).'); data = JSON.parse(json); }
      if (typeof data !== 'object' || data === null) throw new ProfileError('format', 'Not a profile file.');
      r.checksum = verifyChecksum(data);
      const m = migrate(data);
      r.version = m.version;
      if (!m.profiles.length) throw new ProfileError('format', 'File contains no profiles.');
      r.story = !!cleanStory(m.story);
      const ids = new Set(mode === 'replace' ? [] : this._profiles.map((p) => p.id));
      let count = ids.size;
      for (const raw of m.profiles.slice(0, 200)) {
        const p = sanitizeProfile(raw, newId(ids, this._idGen));
        if (!p) { r.willSkip++; continue; }
        const cur = ids.has(p.id) ? this._find(p.id) : null;
        const row = { id: p.id, name: p.name, matches: p.stats.matches, status: 'new' };
        if (cur) { row.status = 'replaces'; row.current = { name: cur.name, matches: cur.stats.matches }; r.willReplace++; }
        else if (count >= MAX_PROFILES) { row.status = 'skipped'; r.willSkip++; }
        else { ids.add(p.id); count++; r.willAdd++; }
        r.profiles.push(row);
      }
      if (mode === 'replace') r.willRemove = this._profiles.length;
      if (!r.willAdd && !r.willReplace) throw new ProfileError('format', 'No usable profiles in file.');
      r.ok = true;
    } catch (e) { r.errors.push(importMessage(e)); }
    return r;
  }

  /**
   * Validates, migrates and imports. Never trusts the data. `json` = string or already-parsed object.
   * opts.mode: 'merge' (default; same id replaces that profile, new ids are added up to the limit)
   *            'replace' (drop all current profiles first)
   * opts.ignoreChecksum: import a file whose checksum does not match anyway ("import anyway"). opts.story:false leaves the story progress alone. opts.noBackup: skip the automatic backup.
   * BEFORE it changes anything an automatic backup of everything is made (undoBackup() puts it back) and every profile it replaces is kept as a revision.
   * Returns { ok, added, replaced, skipped, errors:[..], total, checksum, story }.
   */
  importAll(json, opts = {}) {
    const res = { ok: false, added: 0, replaced: 0, skipped: 0, errors: [], total: this._profiles.length, checksum: 'missing', story: false };
    let data = json;
    try {
      if (this.readOnly) throw new ProfileError('readonly', 'These profiles were saved by a newer version of the game and are read-only here.');
      if (typeof json === 'string') {
        if (json.length > MAX_FILE_BYTES) throw new ProfileError('size', 'File is too large.');
        data = JSON.parse(json);
      }
      if (typeof data !== 'object' || data === null) throw new ProfileError('format', 'Not a profile file.');
      res.checksum = verifyChecksum(data);
      if (res.checksum === 'mismatch' && !opts.ignoreChecksum) throw new ProfileError('checksum', 'The checksum of this file does not match: it was changed or damaged after it was exported.');
      const m = migrate(data);
      if (!m.profiles.length) throw new ProfileError('format', 'File contains no profiles.');
      const mode = opts.mode === 'replace' ? 'replace' : 'merge';
      const backup = clone({ profiles: this._profiles, active: this._active });
      const prevStory = this.storage ? this.storage.getItem(this.storyKey) : null;
      const next = mode === 'replace' ? [] : this._profiles.map((p) => p);
      const ids = new Set(next.map((p) => p.id));
      const incoming = new Map(); // original id -> final id
      for (const raw of m.profiles.slice(0, 200)) {
        const rawId = isObj(raw) && typeof raw.id === 'string' ? raw.id : null;
        let p = sanitizeProfile(raw, newId(ids, this._idGen));
        if (!p) { res.skipped++; res.errors.push('Skipped an unreadable profile.'); continue; }
        if (m.version < 2) p = backfillV2(p);
        const at = next.findIndex((q) => q.id === p.id);
        if (at >= 0) { next[at] = p; res.replaced++; if (rawId) incoming.set(rawId, p.id); continue; }
        if (next.length >= MAX_PROFILES) { res.skipped++; res.errors.push('Skipped "' + p.name + '": profile limit (' + MAX_PROFILES + ') reached.'); continue; }
        next.push(p); ids.add(p.id); res.added++;
        if (rawId) incoming.set(rawId, p.id);
      }
      if (!res.added && !res.replaced) throw new ProfileError('format', 'No usable profiles in file.');
      // nothing has changed yet: keep a backup of everything, and a revision of each profile that is about to be replaced or dropped
      if (!opts.noBackup) this.backupNow('before import');
      for (const old of this._profiles) if (mode === 'replace' || next.some((q) => q.id === old.id)) this._snap(old, 'before import');
      this._profiles = next;
      if (mode === 'replace') {
        this._active = new Array(SLOT_COUNT).fill(null);
        for (let i = 0; i < SLOT_COUNT; i++) {
          const a = m.active[i];
          if (a === GUEST_ID || a === CPU_ID) this._active[i] = a;
          else if (typeof a === 'string' && incoming.has(a)) this._active[i] = incoming.get(a);
        }
      } else {
        for (let i = 0; i < SLOT_COUNT; i++) if (this._active[i] && this._active[i] !== GUEST_ID && this._active[i] !== CPU_ID && !this._find(this._active[i])) this._active[i] = null;
      }
      if (!this._save()) { this._profiles = backup.profiles; this._active = backup.active; throw new ProfileError('storage', 'Could not save (storage full?).'); }
      if (opts.story !== false) {
        try { res.story = this._importStory(m.story, mode); } catch (e) { res.errors.push('The Single Player progress in the file could not be used.'); try { if (prevStory === null) this.storage.removeItem(this.storyKey); else this.storage.setItem(this.storyKey, prevStory); } catch (_) { /* ignore */ } }
      }
      res.ok = true;
      res.total = this._profiles.length;
      this._emit('import', { added: res.added, replaced: res.replaced });
    } catch (e) {
      res.ok = false;
      res.errors.unshift(importMessage(e));
      res.code = e instanceof ProfileError ? e.code : (e instanceof SyntaxError ? 'json' : 'error');
    }
    return res;
  }

  /** put the Single Player progress of a file into storage: replace mode takes the file's, merge keeps, per mode (Adventure / Classic), whichever is further on. true when something was written. */
  _importStory(raw, mode) {
    const inc = cleanStory(raw);
    if (!inc || !this.storage) return false;
    const cur = this._readStory() || {};
    const out = mode === 'replace' ? inc : { ...cur };
    if (mode !== 'replace') for (const k of Object.keys(inc)) { const a = cur[k], b = inc[k]; if (!a || (!a.cleared && (b.cleared || b.idx > a.idx))) out[k] = b; }
    this.storage.setItem(this.storyKey, JSON.stringify(out));
    return true;
  }

  /** Delete ALL saved profiles (and, with opts.story, the Single Player progress). An automatic backup is made first, so UNDO (undoBackup) can bring it all back. */
  clearAll(opts = {}) {
    if (this.readOnly) return false;
    if (opts.backup !== false) this.backupNow('before delete everything');
    for (const p of this._profiles) this._snap(p, 'deleted');
    this._profiles = [];
    this._active = new Array(SLOT_COUNT).fill(null);
    this._online = undefined; this._saveMisc();
    if (opts.story) { try { this.storage && this.storage.removeItem(this.storyKey); } catch (_) { /* ignore */ } }
    this._save();
    this._emit('reset');
    return true;
  }
  /** the DELETE EVERYTHING button: every profile, the Single Player progress, the chosen online profile (a backup is kept for UNDO) */
  deleteEverything() { return this.clearAll({ story: true }); }
}

function importMessage(e) {
  if (e instanceof ProfileError) return e.message;
  if (e instanceof SyntaxError) return 'That file is not valid JSON.';
  return 'Import failed: ' + String(e && e.message || e);
}

const STORY_KEYS = ['adventure', 'classic'];
const sstr = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').slice(0, n) : '');
/** Single Player progress (menus/story.js: bys.story.v1) made safe: { adventure?, classic? } each { idx, kidId, colorSet, cleared, chapters? } or null when there is nothing */
export function cleanStory(raw) {
  if (!isObj(raw)) return null;
  const out = {};
  for (const k of STORY_KEYS) {
    const o = raw[k];
    if (!isObj(o)) continue;
    const e = { idx: num(o.idx, 0, 99), kidId: cleanKid(o.kidId, null), colorSet: num(o.colorSet, 0, 99), cleared: !!o.cleared };
    if (Array.isArray(o.chapters)) {
      e.chapters = o.chapters.slice(0, 20).filter(isObj).map((c) => ({
        title: sstr(c.title, 60), stage: sstr(c.stage, 40), stocks: num(c.stocks, 1, 99, 3), boss: !!c.boss,
        opp: (Array.isArray(c.opp) ? c.opp : []).slice(0, 3).map((x) => (Array.isArray(x) ? [sstr(x[0], 40), num(x[1], 1, 9, 5)] : null)).filter(Boolean),
        lines: (Array.isArray(c.lines) ? c.lines : []).slice(0, 8).map((x) => sstr(x, 400)),
      }));
    }
    out[k] = e;
  }
  return Object.keys(out).length ? out : null;
}

// ---------------------------------------------------------------------------------------------
// Default singleton for the browser (falls back to memory storage when localStorage is unusable, and then says so: NOT SAVED).
let _fellBack = false;
function pickStorage() {
  try {
    const ls = globalThis.localStorage;
    if (ls) { const k = '__bys_probe'; ls.setItem(k, '1'); if (ls.getItem(k) !== '1') throw new Error('no read-back'); ls.removeItem(k); return ls; }
  } catch (_) { /* blocked (private mode / file://) */ }
  _fellBack = true;
  return new MemoryStorage();
}
export function createProfileStore(storage) {
  const st = storage ?? pickStorage();
  const s = new ProfileStore(st, { volatile: storage === undefined && _fellBack });
  return s;
}

export const profiles = createProfileStore();
export default profiles;

// Functional aliases so `import * as P from './profiles.js'` also exposes the contract API.
const bind = (n) => (...a) => profiles[n](...a);
export const listProfiles = bind('listProfiles');
export const get = bind('get');
export const create = bind('create');
export const update = bind('update');
export const remove = bind('remove');
export const setActive = bind('setActive');
export const getActive = bind('getActive');
export const activeProfile = bind('activeProfile');
export const recordMatch = bind('recordMatch');
export const onlineCreds = bind('onlineCreds');
export const exportAll = bind('exportAll');
export const importAll = bind('importAll');
export const kidPrefs = bind('kidPrefs');
export const setKidPrefs = bind('setKidPrefs');
export const addEventListener = (...a) => profiles.addEventListener(...a);
export const removeEventListener = (...a) => profiles.removeEventListener(...a);
