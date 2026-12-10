// Backyard Kids Smash - profile store (pure logic, no DOM, runs in node and in the browser).
// Persists to localStorage key `bys.profiles.v1`. Storage is injectable for tests:
//   import { ProfileStore, MemoryStorage } from './profiles.js'; new ProfileStore(new MemoryStorage())
// The shell uses the default singleton:  import profiles from './profiles.js'  (also `import { profiles }`).
//
// Profile ids are opaque strings. Special slot values: 'guest' (never saved), 'cpu', null (empty slot).
//
// Events (EventTarget): 'change' with event.detail = { type, id?, slot? }
//   type = 'create' | 'update' | 'remove' | 'active' | 'match' | 'import' | 'reset' | 'external'

export const STORAGE_KEY = 'bys.profiles.v1';
export const MAX_PROFILES = 12;
export const MAX_NAME = 14;
export const MAX_HISTORY = 20;
export const GUEST_ID = 'guest';
export const CPU_ID = 'cpu';
export const SLOT_COUNT = 4;
export const FORMAT_VERSION = 1;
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
  return { matches: 0, wins: 0, losses: 0, kos: 0, falls: 0, damageDealt: 0, winStreak: 0, bestStreak: 0, playTimeSec: 0, perKid: {} };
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
  };
  if (!e.kidId) return null;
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
  p.created = num(raw.created, 0, 4102444800000, Date.now());
  p.updated = num(raw.updated, 0, 4102444800000, p.created);
  return p;
}

/** Migrate any older / foreign shapes up to the current format. Returns { profiles:[raw], active:[...] } or throws. */
export function migrate(data) {
  if (Array.isArray(data)) return { profiles: data, active: [] };
  if (!isObj(data)) throw new ProfileError('format', 'Not a profile file.');
  const ver = data.version ?? data.v ?? 0;
  if (typeof ver !== 'number' || ver < 0 || ver > FORMAT_VERSION) {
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
  return { profiles: list, active: Array.isArray(data.active) ? data.active : [] };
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

export class ProfileStore extends EventTarget {
  constructor(storage, opts = {}) {
    super();
    this.storage = storage ?? null;
    this.key = opts.key || STORAGE_KEY;
    this._idGen = opts.idGen || defaultIdGen;
    this._now = opts.now || (() => Date.now());
    this.lastError = null;
    this._profiles = [];
    this._active = new Array(SLOT_COUNT).fill(null);
    this._guest = this._makeGuest();
    this._load();
    this._bindExternal();
  }

  // ----- persistence --------------------------------------------------------------------------
  _load() {
    this._profiles = [];
    this._active = new Array(SLOT_COUNT).fill(null);
    let txt = null;
    try { txt = this.storage ? this.storage.getItem(this.key) : null; } catch (e) { this.lastError = { code: 'storage', message: String(e) }; }
    if (!txt) return;
    try {
      const data = JSON.parse(txt);
      const m = migrate(data);
      const ids = new Set();
      for (const raw of m.profiles) {
        if (this._profiles.length >= MAX_PROFILES) break;
        const p = sanitizeProfile(raw, newId(ids, this._idGen));
        if (!p || ids.has(p.id)) continue;
        ids.add(p.id);
        this._profiles.push(p);
      }
      for (let i = 0; i < SLOT_COUNT; i++) {
        const a = m.active[i];
        if (a === GUEST_ID || a === CPU_ID || (typeof a === 'string' && ids.has(a))) this._active[i] = a;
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
    try {
      this.storage.setItem(this.key, JSON.stringify({ v: FORMAT_VERSION, profiles: this._profiles, active: this._active }));
      return true;
    } catch (e) {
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
  canCreate() { return this._profiles.length < MAX_PROFILES; }
  /** profile clone, the Guest object for 'guest', or null. */
  get(id) {
    if (id === GUEST_ID) return this._present(this._guest);
    const p = this._find(id);
    return p ? this._present(p) : null;
  }

  // ----- create / update / remove ------------------------------------------------------------
  create(name, opts = {}) {
    if (this._profiles.length >= MAX_PROFILES) throw new ProfileError('max', 'Profile limit reached (' + MAX_PROFILES + ').');
    const now = this._now();
    const ids = new Set(this._profiles.map((p) => p.id));
    const nm = cleanName(name, '') || 'Player ' + (this._profiles.length + 1);
    const avatar = cleanKid(opts.avatarKid, null) || 'kid' + String((this._profiles.length % KID_COUNT) + 1).padStart(2, '0');
    const p = sanitizeProfile({
      id: newId(ids, this._idGen), name: nm, avatarKid: avatar,
      favKid: opts.favKid, favColorSet: opts.favColorSet, controller: opts.controller,
      settings: opts.settings, created: now, updated: now,
    }, newId(ids, this._idGen));
    this._profiles.push(p);
    this._save();
    this._emit('create', { id: p.id });
    return this._present(p);
  }

  /** patch keys: name, avatarKid, favKid, favColorSet, controller, settings (merged), lastKid. Unknown keys ignored. */
  update(id, patch = {}) {
    if (id === GUEST_ID) {
      this._applyPatch(this._guest, patch);
      this._emit('update', { id });
      return this._present(this._guest);
    }
    const p = this._find(id);
    if (!p) throw new ProfileError('notfound', 'No such profile.');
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
  }

  remove(id) {
    const i = this._profiles.findIndex((p) => p.id === id);
    if (i < 0) return false;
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
  /**
   * results = battle.results = [{slot,kidId,placement,kos,falls,damageDealt,stocksLeft,percent}]
   * config  = the match config { stage, stocks, time, players:[{slot,kidId,colorSet,controller,cpuLevel,team,name,profileId?}] }
   * Duration (seconds) is read from opts.durationSec, config.durationSec, results.durationSec, or
   * (Date.now()-config.startedAt) when the caller stamped config.startedAt in ms.
   * Profile for a slot: config.players[].profileId, else the store's active slot id. CPU players and
   * Guest never get recorded. Returns [{profileId, win, newBadges:[achievement defs], entry}].
   */
  recordMatch(results, config = {}, opts = {}) {
    const out = [];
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
    const credited = new Set();
    const now = this._now();

    const info = list.map((r) => {
      const pl = planPlayer(r.slot) || {};
      const cpu = pl.controller === 'cpu' || (pl.profileId === undefined && this._active[r.slot] === CPU_ID);
      let pid = pl.profileId !== undefined ? pl.profileId : this._active[r.slot];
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
      const kos = num(r.kos, 0, 999), falls = num(r.falls, 0, 999);
      const damage = num(r.damageDealt, 0, 99999);
      const stocksLeft = num(r.stocksLeft, 0, 99);

      const s = p.stats;
      s.matches++;
      if (win) { s.wins++; s.winStreak++; if (s.winStreak > s.bestStreak) s.bestStreak = s.winStreak; } else { s.losses++; s.winStreak = 0; }
      s.kos += kos; s.falls += falls; s.damageDealt += damage; s.playTimeSec += dur;
      const k = s.perKid[kidId] || (s.perKid[kidId] = blankKidStats());
      k.matches++; if (win) k.wins++; else k.losses++;
      k.kos += kos; k.falls += falls; k.damageDealt += damage;

      const entry = {
        t: now, stage: stageName.slice(0, 40), kidId, colorSet: num(pl.colorSet, 0, 99), placement, players: list.length, win,
        kos, falls, damage, stocksLeft, startStocks, duration: dur, opponents: [],
      };
      for (const other of info) {
        if (other === me) continue;
        const oKid = cleanKid(other.r && other.r.kidId, null) || cleanKid(other.pl.kidId, null);
        const op = other.pid && other.pid !== GUEST_ID ? this._find(other.pid) : null;
        entry.opponents.push({
          kidId: oKid, name: cleanName(op ? op.name : (other.pl.name || (other.cpu ? 'CPU' : 'Guest')), ''),
          cpu: !!other.cpu, placement: num(other.r && other.r.placement, 1, 4, 4),
        });
      }
      entry.opponents = entry.opponents.slice(0, 3);
      p.history.unshift(entry);
      if (p.history.length > MAX_HISTORY) p.history.length = MAX_HISTORY;
      p.lastKid = kidId;
      p.updated = now;

      const newBadges = [];
      const ctx = { win, entry, config, stats: s };
      for (const a of ACHIEVEMENTS) {
        if (hasOwn(p.badges, a.id)) continue;
        let ok = false;
        try { ok = !!a.check(p, ctx); } catch (_) { ok = false; }
        if (ok) { p.badges[a.id] = now; newBadges.push({ id: a.id, name: a.name, desc: a.desc, icon: a.icon }); }
      }
      out.push({ profileId: pid, name: p.name, win, entry: clone(entry), newBadges });
    }
    if (out.length) {
      this._save();
      this._emit('match', { ids: out.map((o) => o.profileId) });
    }
    return out;
  }

  /** Clear stats / history / badges of one profile (keeps name, avatar, prefs). */
  resetStats(id) {
    const p = this._find(id);
    if (!p) return false;
    p.stats = blankStats(); p.history = []; p.badges = {}; p.lastKid = null; p.updated = this._now();
    this._save();
    this._emit('update', { id });
    return true;
  }

  // ----- export / import ---------------------------------------------------------------------
  /** JSON text of every profile (Guest is never exported). `{ids:[..]}` exports a subset. */
  exportAll(opts = {}) {
    const sel = Array.isArray(opts.ids) ? new Set(opts.ids) : null;
    const profiles = this._profiles.filter((p) => !sel || sel.has(p.id));
    return JSON.stringify({
      app: EXPORT_APP, version: FORMAT_VERSION, exportedAt: new Date(this._now()).toISOString(),
      profiles, active: sel ? [] : this._active.slice(),
    }, null, 2);
  }

  /**
   * Validates, migrates and imports. Never trusts the data. `json` = string or already-parsed object.
   * opts.mode: 'merge' (default; same id replaces that profile, new ids are added up to the limit)
   *            'replace' (drop all current profiles first)
   * Returns { ok, added, replaced, skipped, errors:[..], total }.
   */
  importAll(json, opts = {}) {
    const res = { ok: false, added: 0, replaced: 0, skipped: 0, errors: [], total: this._profiles.length };
    let data = json;
    try {
      if (typeof json === 'string') {
        if (json.length > 3_000_000) throw new ProfileError('size', 'File is too large.');
        data = JSON.parse(json);
      }
      if (typeof data !== 'object' || data === null) throw new ProfileError('format', 'Not a profile file.');
      const m = migrate(data);
      if (!m.profiles.length) throw new ProfileError('format', 'File contains no profiles.');
      const mode = opts.mode === 'replace' ? 'replace' : 'merge';
      const backup = clone({ profiles: this._profiles, active: this._active });
      const next = mode === 'replace' ? [] : this._profiles.map((p) => p);
      const ids = new Set(next.map((p) => p.id));
      const incoming = new Map(); // original id -> final id
      for (const raw of m.profiles.slice(0, 200)) {
        const rawId = isObj(raw) && typeof raw.id === 'string' ? raw.id : null;
        const p = sanitizeProfile(raw, newId(ids, this._idGen));
        if (!p) { res.skipped++; res.errors.push('Skipped an unreadable profile.'); continue; }
        const at = next.findIndex((q) => q.id === p.id);
        if (at >= 0) { next[at] = p; res.replaced++; if (rawId) incoming.set(rawId, p.id); continue; }
        if (next.length >= MAX_PROFILES) { res.skipped++; res.errors.push('Skipped "' + p.name + '": profile limit (' + MAX_PROFILES + ') reached.'); continue; }
        next.push(p); ids.add(p.id); res.added++;
        if (rawId) incoming.set(rawId, p.id);
      }
      if (!res.added && !res.replaced) throw new ProfileError('format', 'No usable profiles in file.');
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
      res.ok = true;
      res.total = this._profiles.length;
      this._emit('import', { added: res.added, replaced: res.replaced });
    } catch (e) {
      res.ok = false;
      res.errors.unshift(e instanceof ProfileError ? e.message : (e instanceof SyntaxError ? 'That file is not valid JSON.' : 'Import failed: ' + String(e && e.message || e)));
    }
    return res;
  }

  /** Delete ALL saved profiles. */
  clearAll() {
    this._profiles = [];
    this._active = new Array(SLOT_COUNT).fill(null);
    this._save();
    this._emit('reset');
  }
}

// ---------------------------------------------------------------------------------------------
// Default singleton for the browser (falls back to memory storage when localStorage is unusable).
function pickStorage() {
  try {
    const ls = globalThis.localStorage;
    if (ls) { const k = '__bys_probe'; ls.setItem(k, '1'); ls.removeItem(k); return ls; }
  } catch (_) { /* blocked (private mode / file://) */ }
  return new MemoryStorage();
}
export function createProfileStore(storage) { return new ProfileStore(storage ?? pickStorage()); }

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
export const exportAll = bind('exportAll');
export const importAll = bind('importAll');
export const kidPrefs = bind('kidPrefs');
export const setKidPrefs = bind('setKidPrefs');
export const addEventListener = (...a) => profiles.addEventListener(...a);
export const removeEventListener = (...a) => profiles.removeEventListener(...a);
