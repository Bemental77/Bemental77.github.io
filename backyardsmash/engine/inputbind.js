// engine/inputbind.js — rebinding for engine/input.js (JOB D). Mirrors pokemonarena/js/input.js bindings + input_panel.js rules:
//   * keys per keyboard (kb0 / kb1) and buttons per gamepad action, up to MAX_CHIPS each, never fewer than one;
//   * a key / button that is already used by another IN-GAME action (on either keyboard) is a CONFLICT: the caller chooses swap / move / cancel;
//   * reserved keys (Esc cancels, M mutes, F-keys, Tab, OS keys) cannot be bound; d-pad buttons stay menu navigation;
//   * saved in localStorage 'bys.controls.v1' (only what differs from the defaults); a broken / foreign save is ignored and the defaults are used.
// input.js calls installBindings(KEYMAPS, PAD_MAP) once; the maps are changed IN PLACE so every reader (readKeyboard, readPad, KEY_ANY) sees the change.

const KEY = 'bys.controls.v1';
export const MAX_CHIPS = 4;
export const KEY_ACTIONS = [
  ['u', 'Move up'], ['d', 'Move down'], ['l', 'Move left'], ['r', 'Move right'],
  ['cu', 'Smash up'], ['cd', 'Smash down'], ['cl', 'Smash left'], ['cr', 'Smash right'],
  ['mod', 'Walk / tilt (hold)'],
  ['atk', 'Attack'], ['spc', 'Special'], ['jump', 'Jump'], ['shield', 'Shield'], ['grab', 'Grab'], ['taunt', 'Taunt'], ['start', 'Pause'],
  ['confirm', 'Menu: OK'], ['back', 'Menu: back'],
];
export const PAD_ACTIONS = [['atk', 'Attack'], ['spc', 'Special'], ['jump', 'Jump'], ['shield', 'Shield'], ['grab', 'Grab'], ['taunt', 'Taunt'], ['start', 'Pause'], ['confirm', 'Menu: OK'], ['back', 'Menu: back']];
export const ACTION_LABEL = Object.fromEntries([...KEY_ACTIONS, ...PAD_ACTIONS]);
const MENU_ONLY = new Set(['confirm', 'back']);          // may share a key / button with an in-game action (that is how the defaults are)
export const PAD_STYLES = ['auto', 'xbox', 'ps', 'nintendo'];
const RESERVED = /^(Escape|Tab|F\d{1,2}|Meta.*|OS.*|ContextMenu|KeyM|CapsLock|NumLock|ScrollLock|Pause|PrintScreen|Insert|Delete|Home|End|PageUp|PageDown|AudioVolume.*|Media.*|Launch.*|Browser.*|Power|Sleep|Fn.*|Unidentified|Dead|AltLeft|AltRight|ControlLeft|ControlRight)$/;   // (Shift is allowed: it is the default walk / tilt key of keyboard 1)
const CODE_OK = /^[A-Za-z][A-Za-z0-9]{0,23}$/;
export const PAD_BUTTONS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];   // d-pad (12-15) is fixed: it moves in menus

let KM = null, PM = null, DEF = null, style = 'auto', persisted = null, loadedFrom = 'defaults';
const listeners = new Set();
const clone = (o) => JSON.parse(JSON.stringify(o));
const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; } };

export function installBindings(keymaps, padmap, opts = {}) {
  KM = keymaps; PM = padmap;
  DEF = { kb0: clone(keymaps.kb0), kb1: clone(keymaps.kb1), pad: Object.fromEntries(PAD_ACTIONS.map(([a]) => [a, padmap[a].slice()])) };
  style = 'auto'; loadedFrom = 'defaults';
  const st = opts.storage !== undefined ? opts.storage : store();
  if (!st) { persisted = false; return; }
  persisted = true;
  let raw = null;
  try { raw = st.getItem(KEY); } catch (e) { persisted = false; return; }
  if (!raw) return;
  let j = null;
  try { j = JSON.parse(raw); } catch (e) { j = null; }
  if (!j || j.v !== 1 || typeof j !== 'object') { loadedFrom = 'ignored (not a bindings save)'; return; }
  let n = 0;
  const savedK = new Set(), savedP = new Set();   // what the SAVE set (a default that clashes with a saved key gives way, instead of the whole save being thrown away)
  for (const kb of ['kb0', 'kb1']) {
    const src = j.keys && j.keys[kb];
    if (!src || typeof src !== 'object') continue;
    for (const [act] of KEY_ACTIONS) {
      const l = src[act];
      if (!Array.isArray(l) || !l.length || l.length > MAX_CHIPS) continue;
      if (!l.every((c) => typeof c === 'string' && CODE_OK.test(c) && (!RESERVED.test(c) || DEF[kb][act].includes(c))) || new Set(l).size !== l.length) continue;
      KM[kb][act] = l.slice(); savedK.add(kb + '.' + act); n++;
    }
  }
  if (j.pad && typeof j.pad === 'object') for (const [act] of PAD_ACTIONS) {
    const l = j.pad[act];
    if (!Array.isArray(l) || !l.length || l.length > MAX_CHIPS || !l.every((i) => Number.isInteger(i) && PAD_BUTTONS.includes(i)) || new Set(l).size !== l.length) continue;
    PM[act] = l.slice(); savedP.add(act); n++;
  }
  if (PAD_STYLES.includes(j.style)) style = j.style;
  loadedFrom = n || style !== 'auto' ? 'saved' : 'defaults';
  if (!conflictFree()) resolveClashes(savedK, savedP);
  if (!conflictFree()) { resetAll(true); loadedFrom = 'ignored (saved keys clash)'; }
}

const INGAME_KEYS = () => KEY_ACTIONS.filter(([a]) => !MENU_ONLY.has(a)).map(([a]) => a);
function conflictFree() {   // the same key on two in-game actions (either keyboard) would make one press do two things
  const seen = new Set();
  for (const kb of ['kb0', 'kb1']) for (const a of INGAME_KEYS()) for (const c of KM[kb][a]) { if (seen.has(c)) return false; seen.add(c); }
  const pseen = new Set();
  for (const [a] of PAD_ACTIONS) if (!MENU_ONLY.has(a)) for (const i of PM[a]) { if (pseen.has(i)) return false; pseen.add(i); }
  return true;
}
// a NEW default (for example the walk / tilt key, or the pad's second jump button) can clash with a key the player saved earlier. The saved one wins:
// the default is dropped from the unsaved action (mod may end up empty or move to a free key); only a clash between two SAVED actions resets everything.
const MOD_FALLBACK = ['KeyQ', 'KeyE', 'KeyZ', 'Numpad7', 'BracketRight', 'Backslash', 'KeyB'];
function resolveClashes(savedK, savedP) {
  const owner = new Map();
  for (const kb of ['kb0', 'kb1']) for (const a of INGAME_KEYS()) for (const c of [...KM[kb][a]]) {
    const o = owner.get(c);
    if (!o) { owner.set(c, [kb, a]); continue; }
    const curSaved = savedK.has(kb + '.' + a), ownSaved = savedK.has(o[0] + '.' + o[1]);
    const loser = !curSaved ? [kb, a] : (!ownSaved ? o : null);
    if (!loser) continue;
    const list = KM[loser[0]][loser[1]];
    if (list.length > 1 || loser[1] === 'mod') list.splice(list.indexOf(c), 1);
    if (loser === o) owner.set(c, [kb, a]);
  }
  for (const kb of ['kb0', 'kb1']) if (!KM[kb].mod.length) {
    const used = new Set(); for (const k2 of ['kb0', 'kb1']) for (const a of INGAME_KEYS()) for (const c of KM[k2][a]) used.add(c);
    const free = MOD_FALLBACK.find((c) => !used.has(c)); if (free) KM[kb].mod = [free];
  }
  const powner = new Map();
  for (const [a] of PAD_ACTIONS) if (!MENU_ONLY.has(a)) for (const i of [...PM[a]]) {
    const o = powner.get(i);
    if (o == null) { powner.set(i, a); continue; }
    const loser = !savedP.has(a) ? a : (!savedP.has(o) ? o : null);
    if (loser && PM[loser].length > 1) { PM[loser].splice(PM[loser].indexOf(i), 1); if (loser === o) powner.set(i, a); }
  }
}
function same(a, b) { return a.length === b.length && a.every((v, i) => v === b[i]); }
function save() {
  const out = { v: 1, keys: { kb0: {}, kb1: {} }, pad: {}, style };
  let any = style !== 'auto';
  for (const kb of ['kb0', 'kb1']) for (const [a] of KEY_ACTIONS) if (!same(KM[kb][a], DEF[kb][a])) { out.keys[kb][a] = KM[kb][a].slice(); any = true; }
  for (const [a] of PAD_ACTIONS) if (!same(PM[a], DEF.pad[a])) { out.pad[a] = PM[a].slice(); any = true; }
  const st = store();
  if (st) { try { if (any) st.setItem(KEY, JSON.stringify(out)); else st.removeItem(KEY); persisted = true; } catch (e) { persisted = false; } }
  else persisted = false;
  for (const f of [...listeners]) { try { f(); } catch (e) { console.error(e); } }
}
export function onBindingsChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function bindingStatus() { return { persisted: persisted !== false, loadedFrom, storageKey: KEY }; }
export function isDefaultKey(kb, action) { return !!DEF && same(KM[kb][action], DEF[kb][action]); }
export function isDefaultPad(action) { return !!DEF && same(PM[action], DEF.pad[action]); }
export function anyChanged() { return !!DEF && (style !== 'auto' || ['kb0', 'kb1'].some((kb) => KEY_ACTIONS.some(([a]) => !isDefaultKey(kb, a))) || PAD_ACTIONS.some(([a]) => !isDefaultPad(a))); }
export function getKeys(kb, action) { return KM[kb][action].slice(); }
export function getPadButtons(action) { return PM[action].slice(); }
export function getPadStyle() { return style; }
export function setPadStyle(s) { if (!PAD_STYLES.includes(s)) return false; style = s; save(); return true; }

export function keyLabel(code) {
  const m = /^Key([A-Z])$/.exec(code); if (m) return m[1];
  const d = /^Digit(\d)$/.exec(code); if (d) return d[1];
  const f = { Space: 'Space', Enter: 'Enter', Backspace: 'Backspace', Escape: 'Esc', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', ShiftRight: 'Right Shift', ShiftLeft: 'Left Shift',
    Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', NumpadEnter: 'Numpad Enter', NumpadAdd: 'Numpad +', NumpadSubtract: 'Numpad -', NumpadMultiply: 'Numpad *', NumpadDivide: 'Numpad /', NumpadDecimal: 'Numpad .' };
  if (f[code]) return f[code];
  const n = /^Numpad(\d)$/.exec(code); if (n) return 'Numpad ' + n[1];
  return code;
}
const PAD_NAMES = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3'],
  ps: ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3'],
  nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '-', '+', 'L3', 'R3'],
};
export function padButtonLabel(i, st = 'xbox') { const n = PAD_NAMES[st] || PAD_NAMES.xbox; return n[i] != null ? n[i] : 'Button ' + i; }

export function validKey(code) {
  if (typeof code !== 'string' || !CODE_OK.test(code)) return { ok: false, reason: 'invalid' };
  if (RESERVED.test(code)) return { ok: false, reason: 'reserved' };
  return { ok: true };
}
const isMenu = (a) => MENU_ONLY.has(a);

/** device 'keyboard' (kb = 'kb0' | 'kb1') or 'gamepad' (kb ignored). slot = index of the chip to replace, or the list length to add one.
 *  -> { ok:true } | { ok:false, reason:'invalid'|'reserved'|'full'|'same'|'conflict'|'would-empty', conflicts:[{kb,action,label}] } */
export function rebind(device, kb, action, slot, value, opts = {}) {
  const pad = device === 'gamepad';
  const list = pad ? PM[action] : KM[kb] && KM[kb][action];
  if (!list) return { ok: false, reason: 'invalid' };
  if (pad) { if (!Number.isInteger(value) || !PAD_BUTTONS.includes(value)) return { ok: false, reason: 'invalid' }; }
  else { const v = validKey(value); if (!v.ok) return v; }
  if (list.includes(value) && list[slot] !== value) return { ok: false, reason: 'same' };
  if (list[slot] === value) return { ok: true, unchanged: true };
  if (slot >= list.length && list.length >= MAX_CHIPS) return { ok: false, reason: 'full' };
  const conflicts = [];
  if (!isMenu(action)) {
    if (pad) { for (const [a] of PAD_ACTIONS) if (a !== action && !isMenu(a) && PM[a].includes(value)) conflicts.push({ kb: null, action: a, label: ACTION_LABEL[a] }); }
    else for (const k of ['kb0', 'kb1']) for (const a of INGAME_KEYS()) if (!(k === kb && a === action) && KM[k][a].includes(value)) conflicts.push({ kb: k, action: a, label: ACTION_LABEL[a] + (k !== kb ? ' (' + (k === 'kb0' ? 'Keyboard 1' : 'Keyboard 2') + ')' : '') });
  }
  if (conflicts.length && !opts.onConflict) return { ok: false, reason: 'conflict', conflicts };
  if (conflicts.length) {
    const old = slot < list.length ? list[slot] : null;
    if (opts.onConflict === 'swap' && old != null && conflicts.length === 1) {
      const c = conflicts[0], other = pad ? PM[c.action] : KM[c.kb][c.action];
      other[other.indexOf(value)] = old;
    } else {   // move: take it from every other action, which must keep at least one
      for (const c of conflicts) { const other = pad ? PM[c.action] : KM[c.kb][c.action]; if (other.length <= 1) return { ok: false, reason: 'would-empty', conflicts }; }
      for (const c of conflicts) { const other = pad ? PM[c.action] : KM[c.kb][c.action]; other.splice(other.indexOf(value), 1); }
    }
  }
  if (slot < list.length) list[slot] = value; else list.push(value);
  save();
  return { ok: true };
}
export function removeBinding(device, kb, action, slot) {
  const list = device === 'gamepad' ? PM[action] : KM[kb] && KM[kb][action];
  if (!list || slot < 0 || slot >= list.length) return { ok: false, reason: 'invalid' };
  if (list.length <= 1) return { ok: false, reason: 'last' };
  list.splice(slot, 1); save();
  return { ok: true };
}
function resetAll(silent) {
  for (const kb of ['kb0', 'kb1']) for (const [a] of KEY_ACTIONS) KM[kb][a] = DEF[kb][a].slice();
  for (const [a] of PAD_ACTIONS) PM[a] = DEF.pad[a].slice();
  style = 'auto';
  if (!silent) save();
}
/** device: 'keyboard' (both keyboards, or one with kb) | 'gamepad' | 'all' */
export function resetBindings(device = 'all', kb = null) {
  if (device === 'all') resetAll(false);
  else {
    if (device === 'keyboard') for (const k of (kb ? [kb] : ['kb0', 'kb1'])) for (const [a] of KEY_ACTIONS) KM[k][a] = DEF[k][a].slice();
    else { for (const [a] of PAD_ACTIONS) PM[a] = DEF.pad[a].slice(); style = 'auto'; }
    save();
  }
  return true;
}
export function clearSavedBindings() { const st = store(); try { st && st.removeItem(KEY); } catch (e) { /* ignore */ } }
