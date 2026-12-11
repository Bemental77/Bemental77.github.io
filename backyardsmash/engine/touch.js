// engine/touch.js — the whole touch control scheme for phones and tablets (controller id 'touch0').
//
//   const pad = new TouchPad({ size: 1, getFacing: () => +1 | -1 });
//   pad.mount(parentElement);          // adds <div class="tp"> (position:absolute; inset:0; pointer-events only on the controls)
//   pad.read() -> the same shape as engine/input.js readPad():
//       { x, y, cx, cy, atk, spc, jump, shield, grab, taunt, start, up, down, left, right, confirm, back, connected, id }   (y DOWN = +1)
//   pad.peek()  -> the same, but does not consume the short-tap latches (for readouts)
//   pad.setVisible(bool) · pad.setSize(n) · pad.releaseAll() · pad.unmount() · pad.showLegend() · pad.setEdit(bool)
//
// IN THE BATTLE (all multi-touch, pointer events with capture, touch-action:none):
//   floating analog stick on the thumb side (right hand: left half of the screen; left-handed: the right half). A quick drag from rest = a flick.
//   A (attack) · B (special) · JUMP · SHIELD · GRAB   plain buttons (hold = hold)
//   C (smash)   the C-stick as a button: smash attack / aerial in the stick's direction, or forward when the stick is neutral.
//   top corners: TAUNT and PAUSE (always on screen, always on top of everything else in the pad)
//   A tap shorter than one game frame is latched, so it is never lost between two polls.
//   A quick tap on JUMP is held for 'hop' ms (default 110 = longer than any jumpsquat) so a tap is a FULL hop, like a pad's jump button held through the squat;
//   a real short hop is the Settings choice "Quick tap on JUMP: Short hop" (hop = 0: the button is exactly as long as the finger).
//   read() also carries the shared extra fields of engine/input.js: shieldA (1 while SHIELD is down) and walk (false).
//
// SETTINGS (persisted in localStorage 'bys.touch.v1', shared by every pad): button size, opacity, left-handed swap, dead zone, sensitivity,
//   haptics strength, floating / fixed stick, button captions, and a per-button LAYOUT (drag a button, resize it) edited in the Controls panel.
//
// OUTSIDE THE BATTLE (installed once, on window.app, as app.touch):
//   app.touch.openControls()   the Touch controls panel: every control + settings + a practice area with the layout editor
//   app.touch.skipBar(onSkip, { onAdvance, label, parent, tapAnywhere, always })   a persistent SKIP button for story cards, cutscenes and dialog
//   menu gestures: tap = confirm (native click) · swipe in from the left edge = Back · two-finger swipe = move the focus · two-finger tap = confirm
//   entry points: a "Touch controls" button is added to the pause menu and to the Controls and Options screens (touch mode only)
// Import-safe in Node: nothing touches `document` until mount() / skipBar() / openControls().

export const TOUCH_ID = 'touch0';
const FIELDS_BTN = ['atk', 'spc', 'jump', 'shield', 'grab', 'taunt', 'start'];
export const PREF_KEY = 'bys.touch.v1';

// button layout in units of u (see --u in touch.css); dx, dy = distance of the button centre from the outer (right, or left when left-handed) / bottom edge of the cluster
const BUTTONS = [
  { k: 'atk',    label: 'A',      sub: 'attack',  dx: 1.25, dy: 1.25, d: 1.85, cls: 'big', name: 'A (attack)' },
  { k: 'spc',    label: 'B',      sub: 'special', dx: 3.25, dy: 0.95, d: 1.5, name: 'B (special)' },
  { k: 'jump',   label: 'JUMP',   sub: '',        dx: 1.05, dy: 3.35, d: 1.5, name: 'Jump' },
  { k: 'smash',  label: 'C',      sub: 'smash',   dx: 3.1,  dy: 2.95, d: 1.4, name: 'C (smash)' },
  { k: 'shield', label: 'SHIELD', sub: '',        dx: 5.0,  dy: 2.55, d: 1.4, name: 'Shield' },
  { k: 'grab',   label: 'GRAB',   sub: '',        dx: 5.1,  dy: 0.85, d: 1.3, name: 'Grab' },
];
// the two corner buttons: offset (in u) from their own corner. TAUNT is anchored top-left, PAUSE top-right.
const MINIS = [{ k: 'taunt', name: 'Taunt', dx: 0, dy: 0 }, { k: 'start', name: 'Pause', dx: 0, dy: 0 }];
const STICK_HOME = { x: 0.6, y: 0.5 };
// the default button grid (rows from the bottom, [inner, outer] columns): the cluster is solved in pixels from the screen size so that nothing touches the match HUD (see TouchPad._solve)
const GRID = [['spc', 'atk'], ['smash', 'jump'], ['shield', 'grab']];
const HIT = 0.06;        // the invisible hit area grows this much (of the diameter) on every side (touch.css .tp-btn::after)
const BAND_GAP = 6;      // px of clear space kept between a control and the HUD damage plates
/**
 * Where the match HUD draws its damage plates on a touch screen, in screen px: engine/render.js drawHUD pulls them into the middle 52% of the width,
 * along the bottom, ph = 104 s + 12 s of margin tall in canvas units (the canvas is 1280 wide, s = clamp(min(1, canvasH / 720), .55, 2)).
 * Every touch control keeps clear of this rectangle (test: tools tests + the bounding-box probe in the round report).
 */
export function hudBand(w, h) {
  const cw = 1280, k = w / cw, ch = h / k, s = Math.min(2, Math.max(0.55, Math.min(1, ch / 720)));
  return { l: w * 0.24, r: w * 0.76, top: h - (104 * s + 12 * s) * k, h: (104 * s + 12 * s) * k };
}
const LAYOUT_KEYS = [...BUTTONS.map(b => b.k), ...MINIS.map(b => b.k), 'stick'];

// ---------------------------------------------------------------- settings store
export const DEFAULT_PREFS = Object.freeze({
  opacity: 0.8,          // 0.3 .. 1   how solid the buttons are
  leftHanded: false,     // swap the stick side and the button side
  deadzone: 0.16,        // 0 .. 0.4   of the stick's reach that is ignored
  sens: 1,               // 0.6 .. 1.6 stick gain: 1.3 reaches full tilt with less thumb travel
  haptics: 2,            // 0 off · 1 light · 2 normal · 3 strong   (navigator.vibrate; Safari on iPhone has none)
  stickMode: 'float',    // 'float': the stick base appears under the thumb · 'fixed': the base stays at its home place
  hints: true,           // captions on the buttons
  hop: 110,              // 0 | 110  ms a quick tap on JUMP is held: 110 = full hop on a tap, 0 = the button is exactly as long as the finger (short hop)
  legend: 0,             // how many times the first-use legend was shown
  layout: {},            // { atk: { dx, dy, s }, ..., stick: { x, y } }
});
const num = (v, lo, hi, d) => { v = +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
export function sanitizePrefs(o) {
  o = o && typeof o === 'object' ? o : {};
  const D = DEFAULT_PREFS, layout = {};
  const L = o.layout && typeof o.layout === 'object' ? o.layout : {};
  for (const k of LAYOUT_KEYS) {
    const e = L[k]; if (!e || typeof e !== 'object') continue;
    if (k === 'stick') { if (Number.isFinite(+e.x) && Number.isFinite(+e.y)) layout.stick = { x: num(e.x, -2, 14, STICK_HOME.x), y: num(e.y, -2, 8, STICK_HOME.y) }; continue; }
    const r = {};
    if (Number.isFinite(+e.dx)) r.dx = num(e.dx, -12, 20, 0);
    if (Number.isFinite(+e.dy)) r.dy = num(e.dy, -12, 20, 0);
    if (Number.isFinite(+e.s)) r.s = num(e.s, 0.6, 1.8, 1);
    if (Object.keys(r).length) layout[k] = r;
  }
  return {
    opacity: num(o.opacity, 0.3, 1, D.opacity), leftHanded: !!o.leftHanded, deadzone: num(o.deadzone, 0, 0.4, D.deadzone), sens: num(o.sens, 0.6, 1.6, D.sens),
    haptics: Math.round(num(o.haptics, 0, 3, D.haptics)), stickMode: o.stickMode === 'fixed' ? 'fixed' : 'float', hints: o.hints !== false, hop: o.hop === 0 ? 0 : 110,
    legend: Math.round(num(o.legend, 0, 99, 0)), layout,
  };
}
let P = null;
const subs = new Set();
const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; } };
export function getPrefs() {
  if (!P) { let raw = null; try { const s = store(); raw = s && JSON.parse(s.getItem(PREF_KEY) || 'null'); } catch (e) { raw = null; } P = sanitizePrefs(raw); }
  return P;
}
/** merge a patch into the settings, save it, and tell every mounted pad */
export function setPrefs(patch) {
  P = sanitizePrefs({ ...getPrefs(), ...patch });
  try { const s = store(); if (s) s.setItem(PREF_KEY, JSON.stringify(P)); } catch (e) { /* storage blocked */ }
  for (const f of subs) { try { f(P); } catch (e) { console.error(e); } }
  return P;
}
export const resetPrefs = () => setPrefs({ ...DEFAULT_PREFS, layout: {}, legend: getPrefs().legend });
export const onPrefs = fn => { subs.add(fn); return () => subs.delete(fn); };
/** the button size lives in app.settings.touchSize (Options screen); keep the two in step */
function appSize() { const a = typeof window !== 'undefined' && window.app; return a && a.settings && a.settings.touchSize >= 0.7 ? a.settings.touchSize : 1; }
function setAppSize(n) { const a = typeof window !== 'undefined' && window.app; if (a && a.settings) { a.settings.touchSize = n; try { a.saveSettings && a.saveSettings(); } catch (e) { /* ignore */ } } }

// ---------------------------------------------------------------- haptics
const BUZZ = [0, 0.5, 1, 2];
/** a short vibration, scaled by the Haptics setting. Returns true if the browser accepted it (false: off, or no navigator.vibrate). */
export function buzz(ms = 8) {
  const k = BUZZ[getPrefs().haptics] || 0;
  if (!k || typeof navigator === 'undefined' || !navigator.vibrate) return false;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return false;   // Chrome blocks (and logs) vibrate before the first tap
  try { return !!navigator.vibrate(Math.max(1, Math.round(ms * k))); } catch (e) { return false; }
}

// ---------------------------------------------------------------- css
let cssDone = false;
function ensureCss(doc) {
  doc = doc || (typeof document !== 'undefined' ? document : null);
  if (!doc || cssDone || doc.querySelector('link[data-touch-css]')) { cssDone = true; return; }
  cssDone = true;
  try {
    const v = typeof window !== 'undefined' && window.__bysVer && window.__bysVer.files && window.__bysVer.files['touch.css'];
    const l = doc.createElement('link'); l.rel = 'stylesheet'; l.setAttribute('data-touch-css', '1');
    const u = new URL('../touch.css', import.meta.url); u.search = v ? '?v=' + v : ''; l.href = u.href;
    doc.head.append(l);
  } catch (e) { console.error('[touch] css', e); }
}
const el = (doc, cls, tag = 'div', text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export class TouchPad {
  constructor(opts = {}) {
    this.size = opts.size || appSize();
    this.getFacing = opts.getFacing || (() => 1);
    this.held = {}; this.latch = {};
    this.stick = { x: 0, y: 0, id: null, ox: 0, oy: 0, full: false };
    this.smashHeld = false; this.smashDir = { x: 0, y: 0 }; this.smashLatch = false;
    this._now = opts.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    this._jumpUntil = 0; this._jumpBreak = false;
    this.root = null; this.visible = true; this._off = [];
    this.editing = false; this.selected = null; this.pointers = 0;
    this._def = {}; this._uPx = 0; this._band = null;
  }

  // ---------------------------------------------------------------- DOM
  mount(parent) {
    const doc = parent.ownerDocument;
    ensureCss(doc);
    const mk = (cls, tag = 'div') => el(doc, cls, tag);
    const root = this.root = mk('tp');
    root.addEventListener('contextmenu', e => e.preventDefault());
    root.addEventListener('selectstart', e => e.preventDefault());

    // the stick side
    const zone = this.zone = mk('tp-zone');
    const base = this.base = mk('tp-base'); const knob = this.knob = mk('tp-knob');
    base.append(knob); zone.append(base);
    root.append(zone);
    this._bindStick(zone);

    // the button side
    const cluster = mk('tp-cluster');
    this.btns = {};
    for (const b of BUTTONS) {
      const e = mk('tp-btn tp-' + b.k + (b.cls ? ' ' + b.cls : '')); e.dataset.k = b.k;
      e.setAttribute('role', 'button'); e.setAttribute('aria-label', b.name);
      const s = mk('tp-lbl'); s.textContent = b.label; e.append(s);
      if (b.sub) { const t = mk('tp-sub'); t.textContent = b.sub; e.append(t); }
      cluster.append(e); this.btns[b.k] = e;
      this._bindButton(e, b.k);
    }
    root.append(cluster); this.cluster = cluster;
    const probe = this.probe = mk('tp-probe'); probe.setAttribute('aria-hidden', 'true'); root.append(probe);   // 0x0, its padding = the safe areas (touch.css)

    // the two corners: always on screen
    const taunt = mk('tp-btn tp-mini tp-taunt'); taunt.textContent = 'TAUNT'; taunt.dataset.k = 'taunt'; taunt.setAttribute('role', 'button'); taunt.setAttribute('aria-label', 'Taunt');
    const pause = mk('tp-btn tp-mini tp-pause'); pause.textContent = 'PAUSE'; pause.dataset.k = 'start'; pause.setAttribute('role', 'button'); pause.setAttribute('aria-label', 'Pause');
    root.append(taunt, pause);
    this.btns.taunt = taunt; this.btns.start = pause;
    this._bindButton(taunt, 'taunt'); this._bindButton(pause, 'start');

    // first-use legend (never blocks a touch)
    this.legend = this._buildLegend(doc);
    root.append(this.legend);

    parent.append(root);
    const win = doc.defaultView;
    const rel = () => this.releaseAll();
    // a finger lifted by the system (3-finger gesture, notification pull) can drop its pointerup: with no finger on the glass nothing can be held
    const clr = (e) => { if (e.touches && e.touches.length === 0 && !this.editing) this._clearHeld(); };
    win.addEventListener('blur', rel); doc.addEventListener('visibilitychange', rel);
    win.addEventListener('touchend', clr, true); win.addEventListener('touchcancel', clr, true);
    const offP = onPrefs(() => this.applyPrefs());
    let rq = 0; const relayout = () => { cancelAnimationFrame(rq); rq = win.requestAnimationFrame(() => this.applyPrefs()); };
    win.addEventListener('resize', relayout); win.addEventListener('orientationchange', relayout);
    this._off.push(() => { cancelAnimationFrame(rq); win.removeEventListener('resize', relayout); win.removeEventListener('orientationchange', relayout); win.removeEventListener('blur', rel); doc.removeEventListener('visibilitychange', rel); win.removeEventListener('touchend', clr, true); win.removeEventListener('touchcancel', clr, true); offP(); });
    this.applyPrefs();
    const p = getPrefs();
    if (p.legend < 2 && !this.noLegend) { setPrefs({ legend: p.legend + 1 }); this.showLegend(); }
    return this;
  }
  unmount() {
    this.releaseAll();
    clearTimeout(this._legendT);
    for (const f of this._off) f(); this._off = [];
    if (this.root) this.root.remove();
    this.root = null;
    if (typeof document !== 'undefined' && document.body) document.body.style.removeProperty('--tp-top-r');
  }
  setVisible(v) { this.visible = !!v; if (this.root) this.root.style.display = v ? '' : 'none'; if (!v) this.releaseAll(); }
  setSize(n) { this.size = n || 1; this.applyPrefs(); }
  _buzz(ms = 8) { buzz(ms); }

  /** push the saved settings into the DOM: side, opacity, size, layout, stick mode */
  applyPrefs() {
    const r = this.root; if (!r) return;
    const p = getPrefs();
    r.style.setProperty('--tps', String(this.size));
    r.style.setProperty('--tpo', String(p.opacity));
    r.classList.toggle('lefty', p.leftHanded); r.classList.toggle('fixed', p.stickMode === 'fixed'); r.classList.toggle('nohints', !p.hints);
    const S = this._solve();   // the default layout for this screen (null while the pad has no size yet)
    for (const b of BUTTONS) {
      const e = this.btns[b.k], L = p.layout[b.k] || {}, d = this._def[b.k] = S ? S.btn[b.k] : { dx: b.dx, dy: b.dy, d: b.d };
      e.style.setProperty('--dx', String(L.dx != null ? L.dx : d.dx)); e.style.setProperty('--dy', String(L.dy != null ? L.dy : d.dy)); e.style.setProperty('--d', String(d.d * (L.s || 1)));
    }
    for (const m of MINIS) { const e = this.btns[m.k], L = p.layout[m.k] || {}; e.style.setProperty('--mx', String(L.dx != null ? L.dx : m.dx)); e.style.setProperty('--my', String(L.dy != null ? L.dy : m.dy)); e.style.setProperty('--ms', String(L.s || 1)); }
    const sh = p.layout.stick || (S ? S.stick : STICK_HOME);
    r.style.setProperty('--sx', String(sh.x)); r.style.setProperty('--sy', String(sh.y)); r.style.setProperty('--bw', String(p.layout.stick || !S ? 3.3 : S.stick.bw));
    if (this.stick.id == null) this._place(null);
    this._publishTop();
  }
  /** tell the audio bar (audiobar.css, outside the pad) how much of the top right corner PAUSE takes, so the two never overlap */
  _publishTop() {
    if (!this.root || typeof document === 'undefined') return;
    const rr = this.root.getBoundingClientRect(), pr = this.btns.start.getBoundingClientRect();
    if (rr.width && pr.width && this.root.parentElement && !this.root.closest('.tpc-stage')) document.body.style.setProperty('--tp-top-r', Math.ceil(rr.right - pr.left + 8) + 'px');
  }
  /**
   * The default layout, in pixels, from the pad's own size. Rules (all measured, never assumed):
   *  - the button cluster is a 2 x 3 grid (rows from the bottom: B A / C JUMP / SHIELD GRAB) that lives in the outer 24% strip of the width, because the match HUD
   *    keeps its damage plates in the middle 52% (hudBand); the buttons shrink (never below ~75%) to fit that strip;
   *  - on a screen too narrow for that (a phone held upright) the cluster instead sits ABOVE the HUD band, using up to half the width;
   *  - the resting thumb pad keeps its size; when it does not fit beside the plates it is raised above them.
   * Returns { btn: { k: { dx, dy, d } } (units of u), stick: { x, y, bw }, u, mode } or null.
   */
  _solve() {
    if (!this.root || !this.cluster || !this.probe) return null;
    const rr = this.root.getBoundingClientRect(), W = rr.width, H = rr.height;
    if (W < 120 || H < 120) return null;
    const u = Math.min(82, Math.max(44, 12 * Math.min(W, H) / 100)) * this.size;
    this._uPx = u; this.root.style.setProperty('--u', u + 'px');
    const left = !!getPrefs().leftHanded, cr = this.cluster.getBoundingClientRect(), pc = getComputedStyle(this.probe);
    const sT = parseFloat(pc.paddingTop) || 8, sL = parseFloat(pc.paddingLeft) || 8, sR = parseFloat(pc.paddingRight) || 8, sB = parseFloat(pc.paddingBottom) || 6;
    const band = this._band = hudBand(W, H), g = Math.max(12, 0.26 * u);   // >= 2 x HIT x the two biggest diameters: the invisible hit areas of two neighbours never touch
    const outer = left ? sL : sR, inner = left ? sR : sL;
    const nom = {}; for (const b of BUTTONS) nom[b.k] = b.d * u;
    const col = [Math.max(nom.atk, nom.jump, nom.grab), Math.max(nom.spc, nom.smash, nom.shield)];
    const rows = GRID.map(r => Math.max(...r.map(k => nom[k])));
    const miniH = Math.max(46, u * 1.05), topEnd = sT + miniH + BAND_GAP;
    const fit = (Cw, Hav) => Math.min(1, (Cw - g) / (col[0] + col[1]), (Hav - 2 * g) / (rows[0] + rows[1] + rows[2]));
    // 1) the outer strip beside the plates
    let mode = 'strip', k = fit(W * 0.24 - BAND_GAP - outer, H - sB - topEnd), lift = 0;
    // 2) too small: sit above the plates instead
    if (k < 0.75) { mode = 'raised'; lift = Math.max(0, band.h + BAND_GAP - sB); k = fit(W * 0.5 - outer, H - sB - lift - topEnd); }
    const btn = {}, cw = col.map(c => c * k);
    GRID.forEach((row, ri) => {
      const below = rows.slice(0, ri).reduce((a, b) => a + b * k, 0) + ri * g, rh = rows[ri] * k;
      row.forEach((key, ci) => {          // ci 0 = inner column, 1 = outer column
        const x = ci === 1 ? cw[0] / 2 : cw[0] + g + cw[1] / 2, y = lift + below + rh / 2;
        btn[key] = { dx: x / u, dy: y / u, d: nom[key] * k / u };
      });
    });
    // the resting thumb pad
    const sx = 0.6, avail = W * 0.24 - BAND_GAP - inner;
    const bw = 3.3;   // the pad keeps its size at every screen (the dead zone and the reach in px do not change); when it does not fit beside the plates it is raised above them
    let sy = 0.5;
    if (avail / u - sx < bw) sy = Math.max(0.5, (band.h + BAND_GAP - sB) / u);
    return { btn, stick: { x: sx, y: sy, bw }, u, mode, k, band };
  }

  // ---------------------------------------------------------------- legend
  _buildLegend(doc) {
    const lg = el(doc, 'tp-legend'); lg.setAttribute('aria-hidden', 'true');
    const row = (a, b) => { const r = el(doc, 'tp-lg-row'); const x = el(doc, 'tp-lg-k', 'b', a); r.append(x, doc.createTextNode(b)); return r; };
    lg.append(el(doc, 'tp-lg-h', 'div', 'CONTROLS'),
      row('Thumb pad', tapJumpOn() ? 'drag = move, flick up = jump, flick = dash' : 'drag = move (part way = walk / tilt), flick = dash / smash'),
      row('A', 'attack     B  special     C  smash (hold the pad for the direction)'),
      row('JUMP SHIELD GRAB', tapJumpOn() ? 'the round buttons' : 'the round buttons (JUMP: tap = full hop)'),
      row('TAUNT', 'top left     PAUSE  top right'),
      el(doc, 'tp-lg-f', 'div', 'Touch any control to hide this'));
    return lg;
  }
  showLegend(ms = 9000) { if (!this.legend) return; this.legend.classList.add('show'); clearTimeout(this._legendT); this._legendT = setTimeout(() => this.hideLegend(), ms); }
  hideLegend() { clearTimeout(this._legendT); if (this.legend) this.legend.classList.remove('show'); }

  // ---------------------------------------------------------------- buttons
  _bindButton(e, k) {
    let id = null;
    const down = (ev) => {
      if (id != null) return;
      ev.preventDefault(); id = ev.pointerId;
      try { e.setPointerCapture(id); } catch (err) { /* ignore */ }
      if (this.editing) { this._dragStart(ev, k, e); return; }
      this.hideLegend();
      this._press(k, true); e.classList.add('on'); this._buzz(k === 'start' ? 12 : 8);
    };
    const move = (ev) => { if (this.editing && ev.pointerId === id) this._dragMove(ev); };
    const up = (ev) => {
      if (ev.pointerId !== id) return;
      id = null;
      if (this.editing) { this._dragEnd(); return; }
      this._press(k, false); e.classList.remove('on');
    };
    e.addEventListener('pointerdown', down); e.addEventListener('pointermove', move);
    e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up); e.addEventListener('lostpointercapture', up);
    e._tpRelease = () => { if (id != null && !this.editing) { id = null; this._press(k, false); e.classList.remove('on'); } };
  }
  _press(k, on) {
    if (k === 'smash') {
      this.smashHeld = on;
      if (on) { this.smashLatch = true; this.smashDir = this._smashDirection(); }
      return;
    }
    if (k === 'jump' && on) {
      const t = this._now(), hop = getPrefs().hop;
      // a second tap while the first one is still being held for the hop: drop the button for one poll so the sim sees a NEW press (double jump)
      if (!this.held.jump && t < this._jumpUntil) this._jumpBreak = true;
      this._jumpUntil = t + hop;
    }
    this.held[k] = on; if (on) this.latch[k] = true;
  }
  /** direction of the C button: the stick's dominant axis, else the way the fighter is facing */
  _smashDirection() {
    const { x, y } = this.stick;
    if (Math.hypot(x, y) >= 0.4) return Math.abs(y) > Math.abs(x) * 1.15 ? { x: 0, y: y < 0 ? -1 : 1 } : { x: x < 0 ? -1 : 1, y: 0 };
    return { x: this.getFacing() < 0 ? -1 : 1, y: 0 };
  }
  /** nothing held, nothing latched */
  releaseAll() { this.latch = {}; this.smashLatch = false; this._clearHeld(); }
  /** nothing held (a tap latched a moment ago is kept so a short tap is never lost) */
  _clearHeld() {
    this.held = {}; this.smashHeld = false;
    this.stick.x = 0; this.stick.y = 0; this.stick.id = null; this.stick.full = false;
    if (this.root) { for (const b of this.root.querySelectorAll('.tp-btn')) { b.classList.remove('on'); if (b._tpRelease) b._tpRelease(); } this._place(null); this.base.classList.remove('on'); }
  }

  // ---------------------------------------------------------------- floating stick
  _radius() { const r = this.base.getBoundingClientRect(); return (r.width || 120) / 2; }
  _u() { return this._uPx || (this.base.getBoundingClientRect().width || 120) / 3.3; }
  /** put the stick base centred on page point pt, or on its resting place when null */
  _place(pt) {
    if (!this.root || !this.base) return;
    const rr = this.root.getBoundingClientRect(), R = this._radius();
    if (!pt) {
      this.base.style.left = ''; this.base.style.top = ''; this.base.style.bottom = ''; this.base.style.right = ''; this.base.classList.remove('float'); this.knob.style.transform = '';
      const b = this.base.getBoundingClientRect(); this.stick.ox = b.left + b.width / 2; this.stick.oy = b.top + b.height / 2;   // the resting centre (used by the fixed stick)
      this._rest = true; return;
    }
    const cx = Math.min(Math.max(pt.x - rr.left, R + 6), Math.max(R + 6, rr.width - R - 6));
    const cy = Math.min(Math.max(pt.y - rr.top, R + 6), Math.max(R + 6, rr.height - R - 6));
    this._rest = false;
    this.base.classList.add('float');
    this.base.style.left = (cx - R) + 'px'; this.base.style.top = (cy - R) + 'px'; this.base.style.bottom = 'auto'; this.base.style.right = 'auto';
    this.stick.ox = rr.left + cx; this.stick.oy = rr.top + cy;
  }
  _bindStick(zone) {
    const s = this.stick;
    const move = (e) => {
      const p = getPrefs();
      const R = this._radius(), reach = R * 0.78;
      let dx = e.clientX - s.ox, dy = e.clientY - s.oy;
      const len = Math.hypot(dx, dy);
      // the thumb ran far past the base: drag the base along so the stick never gets stuck at full tilt on the far side
      if (len > R * 1.6 && p.stickMode !== 'fixed') { const k = (len - R * 1.6) / len; this._place({ x: s.ox + dx * k, y: s.oy + dy * k }); dx = e.clientX - s.ox; dy = e.clientY - s.oy; }
      const l2 = Math.hypot(dx, dy) || 1, m = Math.min(1, l2 / reach);
      const dz = p.deadzone, mm = m < dz ? 0 : Math.min(1, ((m - dz) / (1 - dz)) * p.sens);
      s.x = (dx / l2) * mm; s.y = (dy / l2) * mm;
      if (mm >= 0.95 && !s.full) { s.full = true; this._buzz(4); } else if (mm < 0.8) s.full = false;   // a tick when the stick reaches full tilt
      const kx = (dx / l2) * Math.min(l2, R * 0.72), ky = (dy / l2) * Math.min(l2, R * 0.72);
      this.knob.style.transform = `translate(${kx}px, ${ky}px)`;
    };
    zone.addEventListener('pointerdown', (e) => {
      if (this.editing) return;
      if (s.id != null) return;
      e.preventDefault(); s.id = e.pointerId;
      try { zone.setPointerCapture(s.id); } catch (err) { /* ignore */ }
      this.hideLegend();
      if (getPrefs().stickMode === 'fixed') { this._place(null); } else this._place({ x: e.clientX, y: e.clientY });
      this.base.classList.add('on'); this._buzz(5);
      move(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === s.id) { e.preventDefault(); move(e); } });
    const end = (e) => {
      if (e.pointerId !== s.id) return;
      s.id = null; s.x = 0; s.y = 0; s.full = false; this.base.classList.remove('on'); this._place(null);
    };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end); zone.addEventListener('lostpointercapture', end);
    // the layout editor: drag the stick's home
    let drag = null;
    this.base.addEventListener('pointerdown', (e) => {
      if (!this.editing) return;
      e.preventDefault(); e.stopPropagation(); this.select('stick');
      try { this.base.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const sh = getPrefs().layout.stick || STICK_HOME;
      drag = { id: e.pointerId, px: e.clientX, py: e.clientY, x0: sh.x, y0: sh.y, x: sh.x, y: sh.y };
    });
    this.base.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const u = this._u(), left = !!(getPrefs().leftHanded);
      const x = drag.x0 + (left ? -1 : 1) * (e.clientX - drag.px) / u, y = drag.y0 - (e.clientY - drag.py) / u;
      const keep = { x: drag.x, y: drag.y };
      this.root.style.setProperty('--sx', String(x)); this.root.style.setProperty('--sy', String(y));
      if (!this._inside(this.base) || this._overlaps(this.base)) { this.root.style.setProperty('--sx', String(keep.x)); this.root.style.setProperty('--sy', String(keep.y)); } else { drag.x = x; drag.y = y; }
    });
    const dend = (e) => { if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; setPrefs({ layout: { ...getPrefs().layout, stick: { x: d.x, y: d.y } } }); };
    this.base.addEventListener('pointerup', dend); this.base.addEventListener('pointercancel', dend);
  }

  // ---------------------------------------------------------------- layout editor
  setEdit(on) {
    this.editing = !!on;
    if (this.root) { this.root.classList.toggle('editing', this.editing); this.hideLegend(); }
    if (on) { this.releaseAll(); } else this.select(null);
  }
  select(k) { this.selected = k; if (!this.root) return; for (const e of this.root.querySelectorAll('.sel')) e.classList.remove('sel'); const e = k === 'stick' ? this.base : this.btns[k]; if (e) e.classList.add('sel'); if (this.onSelect) this.onSelect(k); }
  /** would this control sit on top of another one? (two buttons on one spot make one of them unreachable) */
  _overlaps(e) {
    const a = e.getBoundingClientRect(), ac = [a.left + a.width / 2, a.top + a.height / 2];
    if (this._band && this.root) {   // the HUD damage plates (hudBand) are off limits too
      const rr = this.root.getBoundingClientRect(), b = this._band;
      if (a.right > rr.left + b.l - BAND_GAP && a.left < rr.left + b.r + BAND_GAP && a.bottom > rr.top + b.top - BAND_GAP) return true;
    }
    for (const o of this.root.querySelectorAll('.tp-btn, .tp-base')) {
      if (o === e || (o.classList.contains('tp-base') && e.classList.contains('tp-base'))) continue;
      const b = o.getBoundingClientRect(); if (!b.width) continue;
      const d = Math.hypot(ac[0] - (b.left + b.width / 2), ac[1] - (b.top + b.height / 2));
      if (d < (a.width + b.width) / 2 * 0.82) return true;
    }
    return false;
  }
  _inside(e) { const a = e.getBoundingClientRect(), r = this.root.getBoundingClientRect(); return a.left >= r.left + 2 && a.right <= r.right - 2 && a.top >= r.top + 2 && a.bottom <= r.bottom - 2; }
  _dragStart(ev, k, e) {
    this.select(k);
    const p = getPrefs(), L = p.layout[k] || {};
    const b = BUTTONS.find(x => x.k === k), m = MINIS.find(x => x.k === k);
    const df = (b && this._def[k]) || b || m, dx = L.dx != null ? L.dx : df.dx, dy = L.dy != null ? L.dy : df.dy;
    this._drag = { k, e, mini: !!m, px: ev.clientX, py: ev.clientY, dx0: dx, dy0: dy, dx, dy, u: this._u() };
  }
  _dragMove(ev) {
    const d = this._drag; if (!d) return;
    const left = !!getPrefs().leftHanded;
    const mx = (ev.clientX - d.px) / d.u, my = (ev.clientY - d.py) / d.u;
    let dx, dy;
    if (d.mini) { const taunt = d.k === 'taunt'; dx = d.dx0 + (taunt ? mx : -mx); dy = d.dy0 + my; }       // anchored to the top-left (TAUNT) / top-right (PAUSE) corner
    else { dx = d.dx0 + (left ? mx : -mx); dy = d.dy0 - my; }                                                  // anchored to the cluster's outer edge and bottom
    const names = d.mini ? ['--mx', '--my'] : ['--dx', '--dy'];
    d.e.style.setProperty(names[0], String(dx)); d.e.style.setProperty(names[1], String(dy));
    if (!this._inside(d.e) || this._overlaps(d.e)) { d.e.style.setProperty(names[0], String(d.dx)); d.e.style.setProperty(names[1], String(d.dy)); } else { d.dx = dx; d.dy = dy; }
  }
  _dragEnd() {
    const d = this._drag; this._drag = null; if (!d) return;
    const p = getPrefs(); setPrefs({ layout: { ...p.layout, [d.k]: { ...(p.layout[d.k] || {}), dx: d.dx, dy: d.dy } } });
  }
  /** grow / shrink the selected button by a factor */
  scaleSelected(f) {
    const k = this.selected; if (!k || k === 'stick') return false;
    const p = getPrefs(), L = p.layout[k] || {}, s = num((L.s || 1) * f, 0.6, 1.8, 1);
    setPrefs({ layout: { ...p.layout, [k]: { ...L, s } } });
    if (!this._inside(this.btns[k]) || this._overlaps(this.btns[k])) { setPrefs({ layout: { ...p.layout, [k]: { ...L, s: L.s || 1 } } }); return false; }
    return true;
  }

  // ---------------------------------------------------------------- state
  read(consume = true) {
    const o = { x: 0, y: 0, cx: 0, cy: 0, connected: true, id: TOUCH_ID };
    const s = this.stick;
    o.x = Math.max(-1, Math.min(1, s.x)); o.y = Math.max(-1, Math.min(1, s.y));
    for (const k of FIELDS_BTN) { o[k] = !!(this.held[k] || this.latch[k]); }
    if (this._jumpBreak) { o.jump = false; if (consume) this._jumpBreak = false; }
    else if (!o.jump && this._now() < this._jumpUntil) o.jump = true;   // the quick-tap hold (hop)
    o.shieldA = o.shield ? 1 : 0; o.walk = false;
    if (this.smashHeld || this.smashLatch) { o.cx = this.smashDir.x; o.cy = this.smashDir.y; }
    if (consume) { this.latch = {}; this.smashLatch = false; }
    o.up = o.y < -0.5; o.down = o.y > 0.5; o.left = o.x < -0.5; o.right = o.x > 0.5;
    o.confirm = o.atk; o.back = o.spc;
    return o;
  }
  peek() { return this.read(false); }
}

/** labels for the Controls screen / pause menu (the keys are the ones engine/input.js labels() hands to menus/controls.js and menus/pause.js) */
const hand = () => (getPrefs().leftHanded ? 'right' : 'left');
function tapJumpOn() { const a = typeof window !== 'undefined' && window.app; return !!(a && a.settings && a.settings.tapJump === true); }   // Options > Tap jump (default OFF)
export const TOUCH_LABELS = {
  get move() { return 'Thumb pad on the ' + hand() + ' side: drag part way to walk or tilt, all the way (or a quick flick) to dash and smash' + (tapJumpOn() ? '; flick up to jump' : ''); },
  smash: 'C button (hold the pad first for the direction)', mod: 'Drag the pad part way', atk: 'A button', spc: 'B button',
  get jump() { return tapJumpOn() ? 'JUMP button (tap = full hop) or flick the pad up' : 'JUMP button (tap = full hop, Touch controls > Quick tap on JUMP for short hops)'; }, shield: 'SHIELD button (hold)', grab: 'GRAB button', taunt: 'TAUNT (top left)', start: 'PAUSE (top right)',
  confirm: 'Tap', back: 'Swipe in from the left edge',
};

// ---------------------------------------------------------------- the SKIP button for story cards, cutscenes and dialog
/**
 * skipBar(onSkip, opts) -> { el, destroy(), setLabel(text) }
 *   onSkip()            skip the whole thing (card / cutscene / dialog): called by the SKIP button
 *   opts.onAdvance      tap anywhere (not on a button / link) = next line. Without it, tapAnywhere makes the tap call onSkip.
 *   opts.tapAnywhere    true to make a tap anywhere on `parent` act (default: only when onAdvance is given)
 *   opts.label          button text, default 'SKIP'
 *   opts.parent         where to put it (default document.body, fixed to the viewport corner)
 *   opts.always         show on desktop too (default: touch mode only; keyboard / mouse already have Esc / click)
 * The bar removes itself when the screen changes. Call destroy() when the cutscene ends by itself.
 */
export function skipBar(onSkip, opts = {}) {
  const doc = opts.parent ? opts.parent.ownerDocument : document;
  ensureCss(doc);
  const parent = opts.parent || doc.body;
  const bar = el(doc, 'tp-skip' + (opts.always ? ' always' : '') + (opts.parent ? ' inpar' : ''));
  const b = el(doc, 'tp-skip-btn', 'button'); b.type = 'button'; b.textContent = opts.label || 'SKIP'; b.setAttribute('aria-label', 'Skip');
  const ico = el(doc, 'tp-skip-ico', 'span', ''); b.append(ico);
  let dead = false;
  const fire = (fn) => { if (dead || !fn) return; buzz(10); try { fn(); } catch (e) { console.error(e); } };
  b.addEventListener('pointerdown', e => e.stopPropagation());
  b.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); fire(onSkip); });
  bar.append(b); parent.append(bar);
  const tapFn = opts.onAdvance || (opts.tapAnywhere ? onSkip : null);
  const onTap = (e) => {
    if (dead || !tapFn) return;
    if (e.target.closest && e.target.closest('button, a, input, select, textarea, [data-nav], .btn, .tp-skip, .tpc')) return;
    fire(tapFn);
  };
  if (tapFn) parent.addEventListener('click', onTap);
  const api = {
    el: bar,
    setLabel(t) { b.firstChild.nodeValue = t; },
    destroy() { if (dead) return; dead = true; bar.remove(); if (tapFn) parent.removeEventListener('click', onTap); if (offScreen) offScreen(); },
  };
  let offScreen = null;
  const app = typeof window !== 'undefined' && window.app;
  // app.go() emits 'screen' AFTER the new screen mounted (this bar is usually made inside mount()): only a DIFFERENT screen ends the bar.
  // (A bar parented to the screen element goes away with it, so only body-parented bars need this.)
  const here = app && app.current && app.current.el;
  if (app && app.on && !opts.parent) offScreen = app.on('screen', () => { if (!app.current || app.current.el !== here) api.destroy(); });
  return api;
}

// ---------------------------------------------------------------- the Touch controls panel (legend + settings + practice / layout editor)
const NAMES = { move: 'Move', smash: 'C (smash)', atk: 'A (attack)', spc: 'B (special)', jump: 'Jump', shield: 'Shield', grab: 'Grab', taunt: 'Taunt', start: 'Pause', confirm: 'Confirm', back: 'Back' };
const KEY_COLORS = { atk: '#fc7474', spc: '#68d0f4', jump: '#90a8a0', smash: '#fdcf0c', shield: '#7c7cfc', grab: '#e0a864' };
const MENU_ROWS = [
  ['Tap', 'Tap any button, card or row to pick it (this is Confirm).'],
  ['Back', 'Swipe in from the left edge of the screen, or tap a Back button.'],
  ['Move focus', 'Swipe with two fingers: the highlight moves that way.'],
  ['Confirm', 'Tap with two fingers: presses the highlighted item.'],
  ['Skip', 'Story cards, cutscenes and dialog have a SKIP button (top right); tap anywhere for the next line.'],
  ['Pause', 'The PAUSE button at the top right of the screen during a fight.'],
];
let openPanel = null;

export function openControls(opts = {}) {
  if (typeof document === 'undefined') return null;
  if (openPanel) return openPanel;
  const doc = document;
  ensureCss(doc);
  const app = window.app, Nav = window.Nav || (app && app.nav);
  const navWas = Nav && typeof Nav.enabled === 'boolean' ? Nav.enabled : true;
  if (Nav && Nav.setEnabled) Nav.setEnabled(false);
  let pad = null, raf = 0, stageEl = null;
  const root = el(doc, 'tpc'); root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Touch controls');
  let offP = () => {};
  const close = () => {
    if (!openPanel) return;
    offP(); cancelAnimationFrame(raf); if (pad) { pad.unmount(); pad = null; }
    if (stageEl) { stageEl.remove(); stageEl = null; }
    removeEventListener('keydown', onKey, true);
    root.remove(); openPanel = null;
    if (Nav && Nav.setEnabled) Nav.setEnabled(navWas);
    if (opts.onClose) opts.onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (stageEl) leaveStage(); else close(); } };
  addEventListener('keydown', onKey, true);
  const btn = (text, fn, cls = '') => { const b = el(doc, 'tpc-btn ' + cls, 'button', text); b.type = 'button'; b.addEventListener('click', () => { buzz(8); fn(b); }); return b; };

  // ---- the panel
  const top = el(doc, 'tpc-top');
  top.append(el(doc, 'tpc-title', 'h2', 'Touch controls'), el(doc, 'tpc-grow'),
    btn('Practice and edit layout', () => enterStage(), 'go'), btn('Done', close));
  const body = el(doc, 'tpc-body');

  const left = el(doc, 'tpc-col');
  left.append(el(doc, 'tpc-h', 'h3', 'In a fight'));
  const labels = { ...TOUCH_LABELS };
  const tbl = el(doc, 'tpc-tbl', 'div');
  for (const k of ['move', 'atk', 'spc', 'smash', 'jump', 'shield', 'grab', 'taunt', 'start']) {
    const r = el(doc, 'tpc-row'); const n = el(doc, 'tpc-n', 'b', NAMES[k]); if (KEY_COLORS[k]) n.style.borderColor = KEY_COLORS[k];
    r.append(n, el(doc, 'tpc-d', 'span', labels[k])); tbl.append(r);
  }
  left.append(tbl, el(doc, 'tpc-h', 'h3', 'In menus, stories and cutscenes'));
  const t2 = el(doc, 'tpc-tbl', 'div');
  for (const [a, b] of MENU_ROWS) { const r = el(doc, 'tpc-row'); r.append(el(doc, 'tpc-n', 'b', a), el(doc, 'tpc-d', 'span', b)); t2.append(r); }
  left.append(t2);

  const right = el(doc, 'tpc-col');
  right.append(el(doc, 'tpc-h', 'h3', 'Settings'));
  const rows = [];
  const refresh = () => rows.forEach(f => f());
  const slider = (label, key, lo, hi, step, fmt, set) => {
    const r = el(doc, 'tpc-set'); const l = el(doc, 'tpc-sl', 'label', label); const v = el(doc, 'tpc-v', 'span');
    const inp = doc.createElement('input'); inp.type = 'range'; inp.min = lo; inp.max = hi; inp.step = step; inp.setAttribute('aria-label', label); inp.dataset.key = key;
    inp.addEventListener('input', () => { set(+inp.value); v.textContent = fmt(+inp.value); });
    inp.addEventListener('change', () => buzz(6));
    rows.push(() => { const cur = key === 'size' ? appSize() : getPrefs()[key]; inp.value = cur; v.textContent = fmt(cur); });
    r.append(l, inp, v); right.append(r);
  };
  const seg = (label, key, opts2, get, set) => {
    const r = el(doc, 'tpc-set'); r.append(el(doc, 'tpc-sl', 'label', label));
    const g = el(doc, 'tpc-seg'); g.dataset.key = key;
    const bs = opts2.map(([val, text]) => { const b = el(doc, 'tpc-segb', 'button', text); b.type = 'button'; b.dataset.val = String(val); b.addEventListener('click', () => { set(val); if (key === 'haptics') buzz(14); else buzz(8); refresh(); }); g.append(b); return [val, b]; });
    rows.push(() => { const cur = get(); for (const [val, b] of bs) b.classList.toggle('on', val === cur); });
    r.append(g); right.append(r);
  };
  const pct = x => Math.round(x * 100) + '%';
  slider('Button size', 'size', 0.7, 1.6, 0.05, pct, n => { setAppSize(n); if (pad) pad.setSize(n); });
  slider('Button opacity', 'opacity', 0.3, 1, 0.05, pct, n => setPrefs({ opacity: n }));
  slider('Stick dead zone', 'deadzone', 0, 0.4, 0.02, pct, n => setPrefs({ deadzone: n }));
  slider('Stick sensitivity', 'sens', 0.6, 1.6, 0.05, pct, n => setPrefs({ sens: n }));
  seg('Hand', 'leftHanded', [[false, 'Right-handed'], [true, 'Left-handed']], () => getPrefs().leftHanded, v => setPrefs({ leftHanded: v }));
  seg('Stick', 'stickMode', [['float', 'Floating'], ['fixed', 'Fixed']], () => getPrefs().stickMode, v => setPrefs({ stickMode: v }));
  seg('Quick tap on JUMP', 'hop', [[110, 'Full hop'], [0, 'Short hop']], () => getPrefs().hop, v => setPrefs({ hop: v }));
  seg('Vibration', 'haptics', [[0, 'Off'], [1, 'Light'], [2, 'Medium'], [3, 'Strong']], () => getPrefs().haptics, v => setPrefs({ haptics: v }));
  seg('Button captions', 'hints', [[true, 'On'], [false, 'Off']], () => getPrefs().hints, v => setPrefs({ hints: v }));
  const act = el(doc, 'tpc-acts');
  act.append(btn('Show the legend in the next fight', () => { setPrefs({ legend: 0 }); toast('The legend shows when the next fight starts'); }),
    btn('Reset layout and settings', () => { resetPrefs(); setAppSize(1); if (pad) pad.setSize(1); refresh(); toast('Touch controls reset'); }, 'danger'));
  right.append(act, el(doc, 'tpc-note', 'div', 'Vibration needs a browser that supports it (Android Chrome does; iPhone Safari does not).'));
  body.append(left, right);
  root.append(top, body);
  const toast = (t) => { if (app && app.toast) app.toast(t, 2200); };
  refresh();
  doc.body.append(root);
  offP = onPrefs(refresh);

  // ---- the practice stage: the real pad, full screen, optional layout editing
  const readout = el(doc, 'tpc-read');
  function enterStage() {
    if (stageEl) return;
    stageEl = el(doc, 'tpc-stage');
    const bar = el(doc, 'tpc-bar');
    const editBtn = btn('Edit layout: off', () => { const on = !pad.editing; pad.setEdit(on); editBtn.textContent = 'Edit layout: ' + (on ? 'on' : 'off'); bar.classList.toggle('editing', on); selTxt.textContent = on ? 'Drag a control. Tap one to resize it.' : ''; });
    const bigger = btn('+', () => { if (!pad.scaleSelected(1.1)) toast('That control has to stay on the screen and clear of the others'); }, 'sq');
    const smaller = btn('-', () => pad.scaleSelected(1 / 1.1), 'sq');
    const selTxt = el(doc, 'tpc-sel', 'span', '');
    const reset = btn('Reset layout', () => { setPrefs({ layout: {} }); });
    const done = btn('Back', () => leaveStage(), 'go');
    bar.append(done, editBtn, smaller, bigger, reset, selTxt);
    stageEl.append(bar, readout);
    doc.body.append(stageEl);
    pad = new TouchPad({ size: appSize() }); pad.noLegend = true;
    pad.mount(stageEl);
    pad.onSelect = k => { selTxt.textContent = k ? 'Selected: ' + (k === 'stick' ? 'thumb pad (drag it)' : (BUTTONS.find(b => b.k === k) || MINIS.find(b => b.k === k)).name) : ''; };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!pad) return;
      const o = pad.peek(), on = ['atk', 'spc', 'jump', 'shield', 'grab', 'taunt', 'start'].filter(k => o[k]);
      if (o.cx || o.cy) on.push('smash ' + (o.cx < 0 ? 'left' : o.cx > 0 ? 'right' : o.cy < 0 ? 'up' : 'down'));
      readout.textContent = 'stick x ' + o.x.toFixed(2) + '  y ' + o.y.toFixed(2) + '   ' + (on.length ? on.join(' + ') : 'nothing pressed');
    };
    raf = requestAnimationFrame(tick);
    root.style.visibility = 'hidden';
  }
  function leaveStage() {
    if (!stageEl) return;
    cancelAnimationFrame(raf); if (pad) { pad.unmount(); pad = null; }
    stageEl.remove(); stageEl = null; root.style.visibility = ''; refresh();
  }
  const api = { el: root, close, enterStage, leaveStage, get pad() { return pad; } };
  openPanel = api;
  return api;
}

// ---------------------------------------------------------------- menu gestures + entry points (installed once on window.app)
function touchMenuActive(app) {
  if (document.querySelector('.tpc')) return false;                                                                  // the Touch controls panel is open
  const tp = document.querySelector('.tp');
  if (tp && tp.style.display !== 'none' && tp.offsetParent !== null && !tp.closest('.tpc-stage')) return false;     // a live battle pad owns every finger
  if (document.querySelector('.tpc-stage')) return false;
  if ((document.body.dataset.screen || '').startsWith('football-game')) return false;                                // the football pad owns the screen
  return !!(app && app.touchMode && app.touchMode());
}
function installGestures(app) {
  const strip = el(document, 'tp-edge'); document.body.append(strip);   // an invisible 20px strip: it keeps the browser from taking the edge swipe for its own scroll / history gesture
  const pts = new Map();               // pointerId -> { x0, y0, x, y, t0 }
  let two = null, edge = null;
  const nav = () => window.Nav || app.nav;
  const show = (kind) => {
    const e = el(document, 'tp-toast tp-' + kind, 'div', kind === 'back' ? '< Back' : ''); document.body.append(e); setTimeout(() => e.remove(), 520);
  };
  const focusRing = () => { document.body.classList.add('tp-navving'); clearTimeout(focusRing.t); focusRing.t = setTimeout(() => document.body.classList.remove('tp-navving'), 5000); };
  addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    pts.set(e.pointerId, { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now() });
    if (!touchMenuActive(app)) { edge = null; two = null; return; }
    if (pts.size === 1 && e.clientX <= 26) edge = { id: e.pointerId, done: false };
    else edge = null;
    if (pts.size === 2) { const a = [...pts.values()]; two = { t0: performance.now(), moved: false, fired: false, ax: a[0].x0, ay: a[0].y0 }; }
  }, { capture: true, passive: true });
  addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (edge && edge.id === e.pointerId && !edge.done && touchMenuActive(app)) {
      const dx = p.x - p.x0, dy = p.y - p.y0;
      if (dx > 70 && Math.abs(dy) < 70) { edge.done = true; buzz(12); show('back'); try { nav().back(); } catch (err) { console.error(err); } }
    }
    if (two && !two.fired && pts.size === 2 && touchMenuActive(app)) {
      const a = [...pts.values()], dx = (a[0].x - a[0].x0 + a[1].x - a[1].x0) / 2, dy = (a[0].y - a[0].y0 + a[1].y - a[1].y0) / 2;
      if (Math.hypot(dx, dy) > 14) two.moved = true;
      if (Math.hypot(dx, dy) > 44) {
        two.fired = true; buzz(8); focusRing();
        const d = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
        try { nav().move(d); } catch (err) { console.error(err); }
      }
    }
  }, { capture: true, passive: true });
  // two fingers on a scrolling screen would start a browser pan and cancel the pointers: claim the gesture on the first touchmove
  addEventListener('touchmove', (e) => { if (e.touches && e.touches.length >= 2 && e.cancelable && touchMenuActive(app)) e.preventDefault(); }, { capture: true, passive: false });
  const up = (e) => {
    const p = pts.get(e.pointerId);
    if (two && pts.size === 2 && !two.fired && !two.moved && performance.now() - two.t0 < 450 && e.type === 'pointerup' && touchMenuActive(app)) {
      two.fired = true; buzz(10); focusRing(); try { nav().activate(); } catch (err) { console.error(err); }
    }
    pts.delete(e.pointerId);
    if (pts.size === 0) { two = null; edge = null; } else if (p && edge && edge.id === e.pointerId) edge = null;
  };
  addEventListener('pointerup', up, { capture: true, passive: true });
  addEventListener('pointercancel', up, { capture: true, passive: true });
}
function installEntries(app) {
  const root = document.getElementById('screen-root') || document.body;
  const mkBtn = (cls) => { const b = el(document, 'btn ' + cls, 'div', 'Touch controls'); b.setAttribute('data-nav', 'true'); b.setAttribute('role', 'button'); b.setAttribute('data-tp-entry', '1'); b.addEventListener('click', () => openControls()); return b; };
  let queued = false;
  const scan = () => {
    queued = false;
    if (!app.touchMode || !app.touchMode()) return;
    const pm = document.querySelector('.pause-menu');
    if (pm && !pm.querySelector('[data-tp-entry]')) { const last = pm.lastElementChild; const b = mkBtn('big'); pm.insertBefore(b, last); }
    const scr = document.body.dataset.screen;
    if (scr === 'controls' || scr === 'options') {
      const bar = root.querySelector('.topbar');
      if (bar && !bar.querySelector('[data-tp-entry]')) bar.append(mkBtn('small'));
    }
  };
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(scan); } }).observe(root, { childList: true, subtree: true });
  scan();
}
export const touchApi = { TouchPad, skipBar, openControls, getPrefs, setPrefs, resetPrefs, buzz, TOUCH_LABELS, DEFAULT_PREFS };
function installApp() {
  if (typeof window === 'undefined' || typeof document === 'undefined' || window.__tpInstalled) return;
  let tries = 0;
  const go = () => {
    const app = window.app;
    if (!app) { if (++tries < 100) setTimeout(go, 100); return; }
    if (window.__tpInstalled) return;
    window.__tpInstalled = true;
    app.touch = touchApi;
    ensureCss(document);   // the edge strip, the SKIP bar and the panel are styled by touch.css: load it as soon as the app exists, not on the first pad
    try { installGestures(app); installEntries(app); } catch (e) { console.error('[touch] install', e); }
    if (new URLSearchParams(location.search).get('touchcfg') === '1') setTimeout(() => openControls(), 300);
  };
  go();
}
installApp();
