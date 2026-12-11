// engine/input.js — Backyard Kids Smash input (INPUT/AUDIO agent).
//
// poll() -> { kb0, kb1, pad0, pad1, pad2, pad3 }, each:
//   { x, y, cx, cy,                       analog -1..1, y DOWN = +1 (keyboard / d-pad diagonals are +-1,+-1: clamp the length in the engine)
//     atk, spc, jump, shield, grab, taunt, start,   booleans (in-game)
//     up, down, left, right, confirm, back,         booleans (menu navigation, always filled)
//     connected, id }
//
// Gamepads use the browser "standard" mapping (as in the owner's controller-test.html):
//   A attack | B or X special | Y jump | LB / LT / RT shield | RB grab | D-pad Up or R3 (stick click) taunt
//   Start start | left stick (or D-pad left/right/down) move | right stick = smash direction (cx, cy)
//   menus: left stick / D-pad move, A confirm, B or Back/Select back.
// Pure logic (readPad, readKeyboard, EdgeTracker, KEYMAPS) is exported and runs in node; InputManager takes
// injected providers: new InputManager({ gamepads: () => [...], target: EventTarget, now: () => ms }).

export const DEADZONE = 0.28;          // left stick / move (same as the old controller test)
export const C_STICK_THRESHOLD = 0.5;  // right stick (smash direction), same as the old controller test
export const MENU_THRESHOLD = 0.5;     // left stick as a menu direction
export const PAD_IDS = ['pad0', 'pad1', 'pad2', 'pad3'];
export const KB_IDS = ['kb0', 'kb1'];
export const TOUCH_IDS = ['touch0'];   // the on-screen controller (engine/touch.js)
export const BUTTONS = ['atk', 'spc', 'jump', 'shield', 'grab', 'taunt', 'start'];
export const MENU_FIELDS = ['up', 'down', 'left', 'right', 'confirm', 'back'];
export const FIELDS = ['x', 'y', 'cx', 'cy', ...BUTTONS, ...MENU_FIELDS];

// Standard-mapping gamepad button indices -> game buttons (arrays = any of).
export const PAD_MAP = {
  atk: [0],            // A
  spc: [1, 2],         // B or X
  jump: [3],           // Y
  shield: [4, 6, 7],   // LB, LT, RT
  grab: [5],           // RB
  taunt: [11],         // R3 (+ D-pad Up, see dpadUpTaunt option)
  start: [9],
  confirm: [0],
  back: [1, 8],        // B or Back/Select
  dpad: { up: 12, down: 13, left: 14, right: 15 },
};
// raw button index -> name reported by onAnyButton (d-pad is excluded: it is used to navigate menus)
const padAnyName = (i) => { if (i === 8) return PAD_MAP.back.includes(8) ? 'back' : 'other'; for (const n of BUTTONS) if (PAD_MAP[n].includes(i)) return n; return 'other'; };   // follows rebinding

// Keyboard maps by KeyboardEvent.code (layout independent). Directions: u/d/l/r move, c* = smash direction ("C-stick").
export const KEYMAPS = {
  kb0: {
    u: ['KeyW'], d: ['KeyS'], l: ['KeyA'], r: ['KeyD'],
    cu: ['KeyT'], cd: ['KeyG'], cl: ['KeyF'], cr: ['KeyH'],
    atk: ['KeyJ'], spc: ['KeyK'], jump: ['Space'], shield: ['KeyL'], grab: ['KeyU'], taunt: ['KeyI'], start: ['Enter'],
    confirm: ['KeyJ', 'Enter', 'Space'], back: ['KeyK', 'Escape'],
  },
  kb1: {
    u: ['ArrowUp'], d: ['ArrowDown'], l: ['ArrowLeft'], r: ['ArrowRight'],
    cu: ['Numpad8'], cd: ['Numpad5', 'Numpad2'], cl: ['Numpad4'], cr: ['Numpad6'],
    atk: ['Comma', 'Numpad1'], spc: ['Period', 'Numpad3'], jump: ['ShiftRight', 'Numpad0'], shield: ['Slash'], grab: ['Semicolon'], taunt: ['Quote'],
    start: ['Backspace', 'NumpadEnter'],
    confirm: ['Comma', 'NumpadEnter', 'Numpad1'], back: ['Period', 'Backspace', 'Numpad3'],
  },
};
// Keys we preventDefault on (page scroll / Firefox quick-find / old "Backspace = back"), unless typing in a text field.
const PREVENT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Slash', 'Quote', 'Backspace',
  'Numpad0', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad4', 'Numpad5', 'Numpad6', 'Numpad8']);
// keydown code -> {id,name} for the "press any button" helper (movement/C-stick keys excluded)
const keyAny = (code) => { for (const id of KB_IDS) for (const n of BUTTONS) if (KEYMAPS[id][n].includes(code)) return { id, name: n }; return null; };   // follows rebinding

import { TOUCH_LABELS } from './touch.js';
import { installBindings, isDefaultKey, isDefaultPad, getKeys, getPadButtons, getPadStyle, keyLabel, padButtonLabel } from './inputbind.js';

// rebinding (engine/inputbind.js): loads the saved bindings into KEYMAPS / PAD_MAP in place (Controls screen + panel change them; see menus/ctlpanel.js)
installBindings(KEYMAPS, PAD_MAP);
export * from './inputbind.js';

const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
const clamp1 = (v) => (v > 1 ? 1 : v < -1 ? -1 : v);

export function neutralState(id = 'none', connected = false) {
  const s = { x: 0, y: 0, cx: 0, cy: 0, connected, id };
  for (const n of BUTTONS) s[n] = false;
  for (const n of MENU_FIELDS) s[n] = false;
  return s;
}

/** Read one gamepad-like ({buttons:[{pressed,value}|number], axes:[]}) into the game state shape. */
export function readPad(p, o = {}) {
  const dz = o.deadzone ?? DEADZONE, cdz = o.cThreshold ?? C_STICK_THRESHOLD, mdz = o.menuThreshold ?? MENU_THRESHOLD;
  const dpadUpTaunt = o.dpadUpTaunt !== false;
  const b = (i) => {
    const v = p.buttons && p.buttons[i];
    if (v == null) return false;
    if (typeof v === 'number') return v > 0.5;
    return !!(v.pressed || v.value > 0.5);
  };
  const any = (list) => list.some(b);
  const ax = num(p.axes && p.axes[0]), ay = num(p.axes && p.axes[1]);
  const rx = num(p.axes && p.axes[2]), ry = num(p.axes && p.axes[3]);
  const du = b(PAD_MAP.dpad.up), dd = b(PAD_MAP.dpad.down), dl = b(PAD_MAP.dpad.left), dr = b(PAD_MAP.dpad.right);
  let x = Math.abs(ax) > dz ? ax : 0;
  let y = Math.abs(ay) > dz ? ay : 0;
  if (dl !== dr) x = dl ? -1 : 1;
  if (dd && !du) y = 1;
  else if (du && !dd && !dpadUpTaunt) y = -1;
  const s = neutralState(o.id || 'pad', true);
  s.x = clamp1(x); s.y = clamp1(y);
  s.cx = Math.abs(rx) > cdz ? clamp1(rx) : 0;
  s.cy = Math.abs(ry) > cdz ? clamp1(ry) : 0;
  s.atk = any(PAD_MAP.atk); s.spc = any(PAD_MAP.spc); s.jump = any(PAD_MAP.jump);
  s.shield = any(PAD_MAP.shield); s.grab = any(PAD_MAP.grab);
  s.taunt = any(PAD_MAP.taunt) || (dpadUpTaunt && du);
  s.start = any(PAD_MAP.start);
  s.up = ay < -mdz || du; s.down = ay > mdz || dd; s.left = ax < -mdz || dl; s.right = ax > mdz || dr;
  s.confirm = any(PAD_MAP.confirm); s.back = any(PAD_MAP.back);
  return s;
}

/** Read a keyboard map against a Set of held KeyboardEvent.code values. */
export function readKeyboard(keys, map, id = 'kb') {
  const k = (list) => list.some((c) => keys.has(c));
  const s = neutralState(id, true);
  const l = k(map.l), r = k(map.r), u = k(map.u), d = k(map.d);
  s.x = (r ? 1 : 0) - (l ? 1 : 0);
  s.y = (d ? 1 : 0) - (u ? 1 : 0);
  s.cx = (k(map.cr) ? 1 : 0) - (k(map.cl) ? 1 : 0);
  s.cy = (k(map.cd) ? 1 : 0) - (k(map.cu) ? 1 : 0);
  for (const n of BUTTONS) s[n] = k(map[n]);
  s.up = u; s.down = d; s.left = l; s.right = r;
  s.confirm = k(map.confirm); s.back = k(map.back);
  return s;
}

/** Edge detection for one controller. Call update(state, nowMs) once per fresh poll. */
export class EdgeTracker {
  constructor() { this.cur = {}; this.prev = {}; this._since = {}; this._last = {}; this._rep = new Set(); this.delay = 380; this.interval = 110; }
  update(state, now = 0) {
    this.prev = this.cur;
    const cur = {};
    for (const f of FIELDS) cur[f] = !!state[f];
    this.cur = cur;
    this._rep = new Set();
    for (const f of FIELDS) {
      if (cur[f] && !this.prev[f]) { this._since[f] = now; this._last[f] = now; }
      else if (cur[f]) {
        if (now - this._since[f] >= this.delay && now - this._last[f] >= this.interval) { this._last[f] = now; this._rep.add(f); }
      }
    }
  }
  held(n) { return !!this.cur[n]; }
  pressed(n) { return !!this.cur[n] && !this.prev[n]; }
  released(n) { return !this.cur[n] && !!this.prev[n]; }
  /** true on press and then auto-repeating while held (menu cursor movement) */
  repeated(n) { return this.pressed(n) || this._rep.has(n); }
}

const hasWin = typeof window !== 'undefined';
const isEditable = (t) => !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));

export class InputManager {
  constructor(opts = {}) {
    this.opts = { deadzone: DEADZONE, cThreshold: C_STICK_THRESHOLD, menuThreshold: MENU_THRESHOLD, dpadUpTaunt: true,
      preventDefault: true, rumble: true, autoPoll: true, ...opts };
    this._now = opts.now || (typeof performance !== 'undefined' ? () => performance.now() : () => Date.now());
    this._getPads = opts.gamepads || (() => (typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : []));
    this._target = opts.target !== undefined ? opts.target : (hasWin ? window : null);
    this.keys = new Set();
    this._slots = [null, null, null, null];   // slot -> { index, id }
    this._pads = [null, null, null, null];    // slot -> latest gamepad object
    this._tr = {}; for (const id of [...KB_IDS, ...PAD_IDS, ...TOUCH_IDS, 'menu']) this._tr[id] = new EdgeTracker();
    this.touchPad = null;          // the mounted TouchPad (menus/battle.js), or null
    this.touchAvailable = false;   // the app says a touch screen is in use: 'touch0' is listed as a controller
    this._rawPrev = [[], [], [], []];
    this._snap = null; this._snapT = -1e9; this._snapMenu = neutralState('menu', true);
    this._listeners = { connect: new Set(), disconnect: new Set(), button: new Set() };
    this._auto = null; this._unbind = [];
    this._bind();
  }

  // ---------- events
  _bind() {
    const t = this._target;
    if (!t || !t.addEventListener) return;
    const on = (ev, fn, tgt = t) => { tgt.addEventListener(ev, fn); this._unbind.push(() => tgt.removeEventListener(ev, fn)); };
    on('keydown', (e) => this._onKeyDown(e));
    on('keyup', (e) => { this.keys.delete(e.code); });
    on('blur', () => this.keys.clear());
    on('gamepadconnected', () => this.poll(true));
    on('gamepaddisconnected', () => this.poll(true));
    if (typeof document !== 'undefined' && document.addEventListener) on('visibilitychange', () => { if (document.hidden) this.keys.clear(); }, document);
  }
  _onKeyDown(e) {
    if (isEditable(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;   // never steal typing / browser shortcuts
    const code = e.code;
    if (this.opts.preventDefault && PREVENT.has(code) && e.preventDefault) e.preventDefault();
    if (this.keys.has(code)) return;
    this.keys.add(code);
    const a = keyAny(code);
    if (a) this._emit('button', a.id, a.name);
  }
  /** the battle screen hands over / takes back its on-screen controller */
  attachTouch(pad) { this.touchPad = pad || null; }
  detachTouch(pad) { if (!pad || this.touchPad === pad) this.touchPad = null; }

  /** subscribe: 'connect' (id, info) | 'disconnect' (id, info) | 'button' (id, name). Returns an unsubscribe fn. */
  on(type, cb) {
    const set = this._listeners[type];
    if (!set) throw new Error('InputManager.on: unknown event ' + type);
    set.add(cb); this._startAuto();
    return () => set.delete(cb);
  }
  /** "press any button to join": cb(controllerId, buttonName) on the first press of any real button (d-pad/sticks excluded). */
  onAnyButton(cb) { return this.on('button', cb); }
  _emit(type, ...args) { for (const cb of [...this._listeners[type]]) { try { cb(...args); } catch (e) { console.error('[input]', e); } } }
  _startAuto() {
    if (this._auto || !this.opts.autoPoll || typeof requestAnimationFrame !== 'function') return;
    const loop = () => { if (this._now() - this._snapT > 40) this.poll(); this._auto = requestAnimationFrame(loop); };
    this._auto = requestAnimationFrame(loop);
  }
  destroy() {
    if (this._auto && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this._auto);
    this._auto = null; for (const f of this._unbind) f(); this._unbind = [];
  }
  setOption(key, value) { this.opts[key] = value; }

  // ---------- gamepads
  _assign() {
    let list = [];
    try { list = Array.from(this._getPads() || []); } catch (e) { list = []; }
    const present = new Map();
    for (const p of list) if (p && p.connected !== false) present.set(p.index, p);
    for (let s = 0; s < 4; s++) {
      const sl = this._slots[s];
      if (sl && (!present.has(sl.index) || present.get(sl.index).id !== sl.id)) {
        this._slots[s] = null; this._pads[s] = null; this._tr[PAD_IDS[s]].update(neutralState(), this._now());
        this._emit('disconnect', PAD_IDS[s], sl);
      }
    }
    for (const [index, p] of present) {
      if (this._slots.some((sl) => sl && sl.index === index)) continue;
      let s = index >= 0 && index < 4 && !this._slots[index] ? index : this._slots.findIndex((x) => !x);
      if (s < 0) continue;   // a 5th controller is ignored
      this._slots[s] = { index, id: p.id, mapping: p.mapping };
      this._rawPrev[s] = [];
      this._emit('connect', PAD_IDS[s], { index, id: p.id, mapping: p.mapping, style: padStyle(p.id) });
    }
    for (let s = 0; s < 4; s++) this._pads[s] = this._slots[s] ? present.get(this._slots[s].index) || null : null;
  }

  // ---------- polling
  /** Fresh snapshot of every controller. Calls within 2 ms return the same data (so several consumers can share a frame). */
  poll(force = false) {
    const t = this._now();
    if (!force && this._snap && t - this._snapT < 2) return this._clone(this._snap);
    this._assign();
    const o = this.opts, out = {};
    out.kb0 = readKeyboard(this.keys, KEYMAPS.kb0, 'kb0');
    out.kb1 = readKeyboard(this.keys, KEYMAPS.kb1, 'kb1');
    for (let s = 0; s < 4; s++) {
      const p = this._pads[s], id = PAD_IDS[s];
      if (!p) { out[id] = neutralState(id, false); this._rawPrev[s] = []; continue; }
      const st = readPad(p, { ...o, id });
      st.standard = p.mapping === 'standard';
      out[id] = st;
      // any-button edge detection on raw buttons (excluding d-pad)
      const prev = this._rawPrev[s], cur = [];
      for (let i = 0; i < 12; i++) {
        const v = p.buttons && p.buttons[i];
        cur[i] = !!(v && (typeof v === 'number' ? v > 0.5 : v.pressed || v.value > 0.5));
      }
      this._rawPrev[s] = cur;
      // (a press seen on first sight counts too: browsers only expose a pad after a button press)
      for (let i = 0; i < 12; i++) if (cur[i] && !prev[i]) this._emit('button', id, padAnyName(i));
    }
    out.touch0 = this.touchPad ? this.touchPad.read() : neutralState('touch0', this.touchAvailable);
    // aggregated menu state: arrows+WASD+Enter/Space/Esc and every pad, regardless of which keyboard is bound in-game
    const menu = neutralState('menu', true);
    for (const id of Object.keys(out)) for (const f of MENU_FIELDS) if (out[id][f]) menu[f] = true;
    for (const id of Object.keys(out)) this._tr[id].update(out[id], t);
    this._tr.menu.update(menu, t);
    this._snap = out; this._snapMenu = menu; this._snapT = t;
    return this._clone(out);
  }
  _clone(o) { const c = {}; for (const k of Object.keys(o)) c[k] = { ...o[k] }; return c; }

  /** ['kb0','kb1', 'pad0'.. for each connected gamepad] */
  connected() {
    if (!this._snap) this.poll(true);
    return [...(this.touchAvailable ? TOUCH_IDS : []), ...KB_IDS, ...PAD_IDS.filter((id, s) => !!this._slots[s])];
  }
  /** latest state of one controller (no new poll) */
  state(id) { return this._snap && this._snap[id] ? { ...this._snap[id] } : neutralState(id, false); }
  padInfo(id) { const s = PAD_IDS.indexOf(id); const sl = s >= 0 ? this._slots[s] : null; return sl ? { ...sl, style: padStyle(sl.id) } : null; }

  // ---------- edges (valid until the next fresh poll)
  held(id, name) { const t = this._tr[id]; return !!t && t.held(name); }
  pressed(id, name) { const t = this._tr[id]; return !!t && t.pressed(name); }
  released(id, name) { const t = this._tr[id]; return !!t && t.released(name); }
  /** pressed + auto-repeat while held (use for moving a menu cursor) */
  repeated(id, name) { const t = this._tr[id]; return !!t && t.repeated(name); }
  /** Aggregate menu input: the id of the first controller whose `name` (up/down/left/right/confirm/back) was just pressed, else null. */
  menuPressed(name) { return this._first((id) => this._tr[id].pressed(name)); }
  menuRepeated(name) { return this._first((id) => this._tr[id].repeated(name)); }
  menuHeld(name) { return !!this._snapMenu[name]; }
  _first(fn) { for (const id of [...KB_IDS, ...PAD_IDS]) if (fn(id)) return id; return null; }

  // ---------- rumble
  setRumbleEnabled(v) { this.opts.rumble = !!v; }
  /** strength 0..1, ms duration. Returns true if a vibration actuator accepted it. */
  rumble(padId, strength = 0.5, ms = 120) {
    if (!this.opts.rumble) return false;
    const s = PAD_IDS.indexOf(padId);
    if (s < 0 || !this._slots[s]) return false;
    let p = null;
    try { p = Array.from(this._getPads() || []).find((g) => g && g.index === this._slots[s].index) || this._pads[s]; } catch (e) { p = this._pads[s]; }
    if (!p) return false;
    const mag = Math.max(0, Math.min(1, strength)), dur = Math.max(0, Math.min(5000, ms));
    const a = p.vibrationActuator;
    try {
      if (a && a.playEffect) {
        const r = a.playEffect(a.type || 'dual-rumble', { startDelay: 0, duration: dur, weakMagnitude: mag, strongMagnitude: mag });
        if (r && r.catch) r.catch(() => {});
        return true;
      }
      const h = p.hapticActuators && p.hapticActuators[0];
      if (h && h.pulse) { const r = h.pulse(mag, dur); if (r && r.catch) r.catch(() => {}); return true; }
    } catch (e) { /* ignore */ }
    return false;
  }

  // ---------- labels for the Controls screen
  labels(id) {
    if (id === 'touch0') return { ...TOUCH_LABELS };
    if (id === 'kb0' || id === 'kb1') return kbLabels(id);
    const s = PAD_IDS.indexOf(id);
    const sl = s >= 0 ? this._slots[s] : null;
    return padLabels(sl ? padStyle(sl.id) : 'xbox', this.opts.dpadUpTaunt);
  }
}

const KB_DEFAULT_LABELS = {
  kb0: { move: 'W A S D', smash: 'T F G H', atk: 'J', spc: 'K', jump: 'Space', shield: 'L', grab: 'U', taunt: 'I', start: 'Enter', confirm: 'J / Enter / Space', back: 'K / Esc' },
  kb1: { move: 'Arrow keys', smash: 'Numpad 8 4 5 6', atk: ', (comma)', spc: '. (period)', jump: 'Right Shift', shield: '/ (slash)', grab: '; (semicolon)', taunt: "' (quote)", start: 'Backspace', confirm: ', / Numpad Enter', back: '. / Backspace' },
};

/** labels of one keyboard: the original wording while its keys are the defaults, else built from the (rebound) keys */
export function kbLabels(id) {
  const km = KEYMAPS[id], def = KB_DEFAULT_LABELS[id], out = {};
  const L = (a) => km[a].map(keyLabel).join(' / ');
  const dirs = (u, l, d, r) => (isDefaultKey(id, u) && isDefaultKey(id, l) && isDefaultKey(id, d) && isDefaultKey(id, r)) ? null : [u, l, d, r].map((a) => km[a][0]).map(keyLabel).join(' ');
  out.move = dirs('u', 'l', 'd', 'r') || def.move;
  out.smash = dirs('cu', 'cl', 'cd', 'cr') || def.smash;
  for (const a of ['atk', 'spc', 'jump', 'shield', 'grab', 'taunt', 'start', 'confirm', 'back']) out[a] = isDefaultKey(id, a) ? def[a] : L(a);
  return out;
}

/** 'xbox' | 'ps' | 'nintendo' guessed from Gamepad.id (labels only; the mapping is identical). The Controls panel can force one (getPadStyle). */
export function padStyle(id = '') {
  const forced = getPadStyle(); if (forced !== 'auto') return forced;
  const s = String(id).toLowerCase();
  if (/054c|playstation|dualshock|dualsense|ps4|ps5|sony/.test(s)) return 'ps';
  if (/057e|nintendo|switch|pro controller|joy-con/.test(s)) return 'nintendo';
  return 'xbox';
}
const PAD_NAMES = {
  xbox: { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', start: 'Menu (Start)', back: 'View (Back)', l3: 'L3', r3: 'R3' },
  ps: { a: 'Cross', b: 'Circle', x: 'Square', y: 'Triangle', lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', start: 'Options', back: 'Create/Share', l3: 'L3', r3: 'R3' },
  nintendo: { a: 'B', b: 'A', x: 'Y', y: 'X', lb: 'L', rb: 'R', lt: 'ZL', rt: 'ZR', start: '+', back: '-', l3: 'L3', r3: 'R3' },
};
export function padLabels(style = 'xbox', dpadUpTaunt = true) {
  const n = PAD_NAMES[style] || PAD_NAMES.xbox;
  const o = defaultPadLabels(style, dpadUpTaunt, n);
  const L = (a) => PAD_MAP[a].map((i) => padButtonLabel(i, style)).join(' / ');
  for (const a of ['atk', 'spc', 'jump', 'shield', 'grab', 'taunt', 'start', 'confirm', 'back']) if (!isDefaultPad(a)) o[a] = L(a) + (a === 'taunt' && dpadUpTaunt ? ' or D-pad Up' : '');
  return o;
}
function defaultPadLabels(style, dpadUpTaunt, n) {
  return {
    move: dpadUpTaunt ? 'Left stick / D-pad left, right, down' : 'Left stick / D-pad', smash: 'Right stick',
    atk: n.a, spc: `${n.b} or ${n.x}`, jump: n.y, shield: `${n.lb} / ${n.lt} / ${n.rt}`, grab: n.rb,
    taunt: dpadUpTaunt ? `D-pad Up or ${n.r3} (click right stick)` : `${n.r3} (click right stick)`,
    start: n.start, confirm: n.a, back: `${n.b} / ${n.back}`,
  };
}

/** Rows for the Controls screen: [{action, kb0, kb1, pad}] (pad column uses the given style). */
export function controlsTable(style = 'xbox', dpadUpTaunt = true) {
  const p = padLabels(style, dpadUpTaunt), kbl0 = kbLabels('kb0'), kbl1 = kbLabels('kb1');
  const rows = [['Move (8-way)', 'move'], ['Smash direction', 'smash'], ['Attack', 'atk'], ['Special', 'spc'], ['Jump', 'jump'],
    ['Shield / dodge', 'shield'], ['Grab', 'grab'], ['Taunt', 'taunt'], ['Start / pause', 'start'], ['Menu: confirm', 'confirm'], ['Menu: back', 'back']];
  return rows.map(([action, k]) => ({ action, key: k, kb0: kbl0[k], kb1: kbl1[k], pad: p[k] }));
}
