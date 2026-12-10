// engine/touch.js — on-screen touch controller for phones and tablets (controller id 'touch0').
//
//   const pad = new TouchPad({ size: 1, getFacing: () => +1 | -1, vibrate: true });
//   pad.mount(parentElement);          // adds <div class="tp"> (position:absolute; inset:0; pointer-events only on the controls)
//   pad.read() -> the same shape as engine/input.js readPad():
//       { x, y, cx, cy, atk, spc, jump, shield, grab, taunt, start, up, down, left, right, confirm, back, connected, id }   (y DOWN = +1)
//   pad.setVisible(bool) · pad.setSize(n) · pad.releaseAll() · pad.unmount()
//
// Controls (all multi-touch, pointer events with capture, touch-action:none):
//   left half of the screen  floating analog stick: the base appears where the thumb lands. A quick drag from rest = a flick (dash / smash by flick, as on a stick).
//   A (attack) · B (special) · JUMP · SHIELD · GRAB   plain buttons (hold = hold)
//   C (smash)   the C-stick as a button: smash attack / aerial in the stick's direction (up / down / left / right), or forward when the stick is neutral.
//   top corners: TAUNT (left) and PAUSE (right)
// A tap shorter than one game frame is latched, so it is never lost between two polls.
// Import-safe in Node: nothing touches `document` until mount().

export const TOUCH_ID = 'touch0';
const FIELDS_BTN = ['atk', 'spc', 'jump', 'shield', 'grab', 'taunt', 'start'];

// button layout in units of u (see --tp-u in style.css); dx, dy = distance of the button centre from the right / bottom edge of the right cluster
const BUTTONS = [
  { k: 'atk',    label: 'A',      sub: 'attack',  dx: 1.25, dy: 1.25, d: 1.85, cls: 'big' },
  { k: 'spc',    label: 'B',      sub: 'special', dx: 3.25, dy: 0.95, d: 1.5 },
  { k: 'jump',   label: 'JUMP',   sub: '',        dx: 1.05, dy: 3.35, d: 1.5 },
  { k: 'smash',  label: 'C',      sub: 'smash',   dx: 3.1,  dy: 2.95, d: 1.4 },
  { k: 'shield', label: 'SHIELD', sub: '',        dx: 5.0,  dy: 2.55, d: 1.4 },
  { k: 'grab',   label: 'GRAB',   sub: '',        dx: 5.1,  dy: 0.85, d: 1.3 },
];

export class TouchPad {
  constructor(opts = {}) {
    this.size = opts.size || 1;
    this.getFacing = opts.getFacing || (() => 1);
    this.vibrate = opts.vibrate !== false;
    this.held = {}; this.latch = {};
    this.stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
    this.smashHeld = false; this.smashDir = { x: 0, y: 0 }; this.smashLatch = false;
    this.root = null; this.visible = true; this._off = [];
  }

  // ---------------------------------------------------------------- DOM
  mount(parent) {
    const doc = parent.ownerDocument;
    const mk = (cls, tag = 'div') => { const e = doc.createElement(tag); e.className = cls; return e; };
    const root = this.root = mk('tp');
    root.style.setProperty('--tps', String(this.size));
    root.addEventListener('contextmenu', e => e.preventDefault());
    root.addEventListener('selectstart', e => e.preventDefault());

    // left: floating stick
    const zone = mk('tp-zone');
    const base = this.base = mk('tp-base'); const knob = this.knob = mk('tp-knob');
    base.append(knob); zone.append(base);
    root.append(zone);
    this._bindStick(zone);

    // right: action cluster
    const cluster = mk('tp-cluster');
    for (const b of BUTTONS) {
      const e = mk('tp-btn tp-' + b.k + (b.cls ? ' ' + b.cls : ''));
      e.style.setProperty('--dx', b.dx); e.style.setProperty('--dy', b.dy); e.style.setProperty('--d', b.d);
      const s = mk('tp-lbl'); s.textContent = b.label; e.append(s);
      if (b.sub) { const t = mk('tp-sub'); t.textContent = b.sub; e.append(t); }
      cluster.append(e);
      this._bindButton(e, b.k);
    }
    root.append(cluster);

    // top corners
    const taunt = mk('tp-btn tp-mini tp-taunt'); taunt.textContent = 'TAUNT';
    const pause = mk('tp-btn tp-mini tp-pause'); pause.textContent = 'II'; pause.setAttribute('aria-label', 'Pause');
    root.append(taunt, pause);
    this._bindButton(taunt, 'taunt'); this._bindButton(pause, 'start');

    parent.append(root);
    const win = doc.defaultView;
    const rel = () => this.releaseAll();
    win.addEventListener('blur', rel); doc.addEventListener('visibilitychange', rel);
    this._off.push(() => { win.removeEventListener('blur', rel); doc.removeEventListener('visibilitychange', rel); });
    this._place(null);
    return this;
  }
  unmount() {
    this.releaseAll();
    for (const f of this._off) f(); this._off = [];
    if (this.root) this.root.remove();
    this.root = null;
  }
  setVisible(v) { this.visible = !!v; if (this.root) this.root.style.display = v ? '' : 'none'; if (!v) this.releaseAll(); }
  setSize(n) { this.size = n || 1; if (this.root) { this.root.style.setProperty('--tps', String(this.size)); this._place(null); } }
  _buzz(ms = 7) { if (this.vibrate && typeof navigator !== 'undefined' && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) { /* ignore */ } } }

  // ---------------------------------------------------------------- buttons
  _bindButton(el, k) {
    let id = null;
    const down = (e) => {
      if (id != null) return;
      e.preventDefault(); id = e.pointerId;
      try { el.setPointerCapture(id); } catch (err) { /* ignore */ }
      this._press(k, true); el.classList.add('on'); this._buzz();
    };
    const up = (e) => {
      if (e.pointerId !== id) return;
      id = null; this._press(k, false); el.classList.remove('on');
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
    el._tpRelease = () => { if (id != null) { id = null; this._press(k, false); el.classList.remove('on'); } };
  }
  _press(k, on) {
    if (k === 'smash') {
      this.smashHeld = on;
      if (on) { this.smashLatch = true; this.smashDir = this._smashDirection(); }
      return;
    }
    this.held[k] = on; if (on) this.latch[k] = true;
  }
  /** direction of the C button: the stick's dominant axis, else the way the fighter is facing */
  _smashDirection() {
    const { x, y } = this.stick;
    if (Math.hypot(x, y) >= 0.4) return Math.abs(y) > Math.abs(x) * 1.15 ? { x: 0, y: y < 0 ? -1 : 1 } : { x: x < 0 ? -1 : 1, y: 0 };
    return { x: this.getFacing() < 0 ? -1 : 1, y: 0 };
  }
  releaseAll() {
    this.held = {}; this.latch = {}; this.smashHeld = false; this.smashLatch = false;
    this.stick.x = 0; this.stick.y = 0; this.stick.id = null;
    if (this.root) { for (const b of this.root.querySelectorAll('.tp-btn')) { b.classList.remove('on'); if (b._tpRelease) b._tpRelease(); } this._place(null); this.base.classList.remove('on'); }
  }

  // ---------------------------------------------------------------- floating stick
  _radius() { const r = this.base.getBoundingClientRect(); return (r.width || 120) / 2; }
  /** put the stick base centred on page point (px, py), or on its resting place when null */
  _place(pt) {
    if (!this.root || !this.base) return;
    const rr = this.root.getBoundingClientRect(), R = this._radius();
    let cx, cy;
    if (pt) {
      cx = Math.min(Math.max(pt.x - rr.left, R + 6), Math.max(R + 6, rr.width - R - 6));
      cy = Math.min(Math.max(pt.y - rr.top, R + 6), Math.max(R + 6, rr.height - R - 6));
    } else { cx = null; cy = null; }
    if (cx == null) { this.base.style.left = ''; this.base.style.top = ''; this.base.style.bottom = ''; this.base.classList.remove('float'); this.stick.ox = 0; this.stick.oy = 0; this.knob.style.transform = ''; this._rest = true; return; }
    this._rest = false;
    this.base.classList.add('float');
    this.base.style.left = (cx - R) + 'px'; this.base.style.top = (cy - R) + 'px'; this.base.style.bottom = 'auto';
    this.stick.ox = rr.left + cx; this.stick.oy = rr.top + cy;
  }
  _bindStick(zone) {
    const s = this.stick;
    const move = (e) => {
      const R = this._radius(), reach = R * 0.78;
      let dx = e.clientX - s.ox, dy = e.clientY - s.oy;
      const len = Math.hypot(dx, dy);
      // the thumb ran far past the base: drag the base along so the stick never gets stuck at full tilt on the far side
      if (len > R * 1.6) { const k = (len - R * 1.6) / len; this._place({ x: s.ox + dx * k, y: s.oy + dy * k }); dx = e.clientX - s.ox; dy = e.clientY - s.oy; }
      const l2 = Math.hypot(dx, dy) || 1, m = Math.min(1, l2 / reach);
      const dz = 0.16, mm = m < dz ? 0 : (m - dz) / (1 - dz);
      s.x = (dx / l2) * mm; s.y = (dy / l2) * mm;
      const kx = (dx / l2) * Math.min(l2, R * 0.72), ky = (dy / l2) * Math.min(l2, R * 0.72);
      this.knob.style.transform = `translate(${kx}px, ${ky}px)`;
    };
    zone.addEventListener('pointerdown', (e) => {
      if (s.id != null) return;
      e.preventDefault(); s.id = e.pointerId;
      try { zone.setPointerCapture(s.id); } catch (err) { /* ignore */ }
      this._place({ x: e.clientX, y: e.clientY }); this.base.classList.add('on');
      move(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === s.id) { e.preventDefault(); move(e); } });
    const end = (e) => {
      if (e.pointerId !== s.id) return;
      s.id = null; s.x = 0; s.y = 0; this.base.classList.remove('on'); this._place(null);
    };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end); zone.addEventListener('lostpointercapture', end);
  }

  // ---------------------------------------------------------------- state
  read() {
    const o = { x: 0, y: 0, cx: 0, cy: 0, connected: true, id: TOUCH_ID };
    const s = this.stick;
    o.x = Math.max(-1, Math.min(1, s.x)); o.y = Math.max(-1, Math.min(1, s.y));
    for (const k of FIELDS_BTN) { o[k] = !!(this.held[k] || this.latch[k]); }
    if (this.smashHeld || this.smashLatch) { o.cx = this.smashDir.x; o.cy = this.smashDir.y; }
    this.latch = {}; this.smashLatch = false;
    o.up = o.y < -0.5; o.down = o.y > 0.5; o.left = o.x < -0.5; o.right = o.x > 0.5;
    o.confirm = o.atk; o.back = o.spc;
    return o;
  }
}

/** labels for the Controls screen / pause menu */
export const TOUCH_LABELS = {
  move: 'Left side of the screen: drag for the stick', smash: 'C button (hold the stick for the direction)', atk: 'A button', spc: 'B button',
  jump: 'JUMP button or flick the stick up', shield: 'SHIELD button (hold)', grab: 'GRAB button', taunt: 'TAUNT (top left)', start: 'II (top right)',
  confirm: 'Tap', back: 'Back button',
};
