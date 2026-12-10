// menus/footballpad.js -- on-screen touch controller for the Football mode (phone first).
//   left side of the screen : floating analog stick (the base appears where the thumb lands)
//   right side              : A (big), B, C and D buttons, labels change with the situation (SNAP / THROW 1 2 3 / TACKLE / SWITCH ...)
//   tap on a receiver icon  : handled through opts.onFieldTap(x, y) -> true if the tap was used (so the stick does not start)
// pad.read() -> { x, y, a, b, c, d } (a short tap is latched so it is never lost between two sim frames). pad.pulse('a'|'b'|'c'|'d') fakes a tap.
// pad.setLabels({ a:['SNAP','hike'], b:null, c:null, d:['TIMEOUT'] }) ; null hides the button. pad.setVisible(bool).
const BUTTONS = [
  { k: 'a', dx: 1.5, dy: 1.5, d: 2.0, cls: 'big' },
  { k: 'b', dx: 3.9, dy: 1.1, d: 1.6 },
  { k: 'c', dx: 3.0, dy: 3.35, d: 1.5 },
  { k: 'd', dx: 1.1, dy: 3.6, d: 1.2 },
];

export class FootballPad {
  constructor(opts = {}) {
    this.size = opts.size || 1; this.onFieldTap = opts.onFieldTap || null; this.vibrate = opts.vibrate !== false;
    this.held = {}; this.latch = {}; this.stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
    this.root = null; this.btn = {}; this._off = [];
  }
  mount(parent) {
    const doc = parent.ownerDocument;
    const mk = (cls, tag = 'div') => { const e = doc.createElement(tag); e.className = cls; return e; };
    const root = this.root = mk('fbp');
    root.style.setProperty('--tps', String(this.size));
    root.addEventListener('contextmenu', e => e.preventDefault());
    const zone = mk('fbp-zone'), base = this.base = mk('fbp-base'), knob = this.knob = mk('fbp-knob');
    base.append(knob); zone.append(base); root.append(zone); this._bindStick(zone);
    const cluster = mk('fbp-cluster');
    for (const b of BUTTONS) {
      const e = mk('fbp-btn fbp-' + b.k + (b.cls ? ' ' + b.cls : ''));
      e.style.setProperty('--dx', b.dx); e.style.setProperty('--dy', b.dy); e.style.setProperty('--d', b.d);
      const l = mk('fbp-lbl'), s = mk('fbp-sub'); e.append(l, s);
      cluster.append(e); this.btn[b.k] = { el: e, lbl: l, sub: s }; this._bindButton(e, b.k);
    }
    root.append(cluster); parent.append(root);
    const win = doc.defaultView, rel = () => this.releaseAll();
    win.addEventListener('blur', rel); doc.addEventListener('visibilitychange', rel);
    this._off.push(() => { win.removeEventListener('blur', rel); doc.removeEventListener('visibilitychange', rel); });
    this.setLabels({ a: ['A', ''], b: ['B', ''], c: ['C', ''], d: ['D', ''] });
    return this;
  }
  unmount() { this.releaseAll(); this._off.forEach(f => f()); this._off = []; if (this.root) this.root.remove(); this.root = null; }
  setVisible(v) { if (this.root) this.root.style.display = v ? '' : 'none'; if (!v) this.releaseAll(); }
  setSticks(v) { if (this.root) this.root.classList.toggle('nostick', !v); }
  setLabels(l) {
    for (const k of ['a', 'b', 'c', 'd']) {
      const b = this.btn[k], v = l[k]; if (!b) continue;
      if (!v) { b.el.style.visibility = 'hidden'; b.el.dataset.off = '1'; continue; }
      b.el.style.visibility = ''; delete b.el.dataset.off; b.lbl.textContent = v[0]; b.sub.textContent = v[1] || '';
      b.el.classList.toggle('long', (v[0] || '').length > 3);
    }
  }
  pulse(k) { this.latch[k] = true; }
  _buzz(ms = 7) { if (this.vibrate && typeof navigator !== 'undefined' && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) { /* ignore */ } } }
  _bindButton(el, k) {
    let id = null;
    const down = e => { if (id != null || el.dataset.off) return; e.preventDefault(); id = e.pointerId; try { el.setPointerCapture(id); } catch (err) { /* ignore */ } this.held[k] = true; this.latch[k] = true; el.classList.add('on'); this._buzz(); };
    const up = e => { if (e.pointerId !== id) return; id = null; this.held[k] = false; el.classList.remove('on'); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
    el._fbRelease = () => { if (id != null) { id = null; this.held[k] = false; el.classList.remove('on'); } };
  }
  releaseAll() {
    this.held = {}; this.latch = {}; this.stick.x = 0; this.stick.y = 0; this.stick.id = null;
    if (this.root) { for (const b of this.root.querySelectorAll('.fbp-btn')) { b.classList.remove('on'); if (b._fbRelease) b._fbRelease(); } this._place(null); this.base.classList.remove('on'); }
  }
  _radius() { const r = this.base.getBoundingClientRect(); return (r.width || 120) / 2; }
  _place(pt) {
    if (!this.root || !this.base) return;
    const rr = this.root.getBoundingClientRect(), R = this._radius();
    if (!pt) { this.base.style.left = ''; this.base.style.top = ''; this.base.style.bottom = ''; this.base.classList.remove('float'); this.stick.ox = 0; this.stick.oy = 0; this.knob.style.transform = ''; return; }
    const cx = Math.min(Math.max(pt.x - rr.left, R + 6), Math.max(R + 6, rr.width - R - 6)), cy = Math.min(Math.max(pt.y - rr.top, R + 6), Math.max(R + 6, rr.height - R - 6));
    this.base.classList.add('float'); this.base.style.left = (cx - R) + 'px'; this.base.style.top = (cy - R) + 'px'; this.base.style.bottom = 'auto';
    this.stick.ox = rr.left + cx; this.stick.oy = rr.top + cy;
  }
  _bindStick(zone) {
    const s = this.stick;
    const move = e => {
      const R = this._radius(), reach = R * 0.78;
      let dx = e.clientX - s.ox, dy = e.clientY - s.oy; const len = Math.hypot(dx, dy);
      if (len > R * 1.6) { const k = (len - R * 1.6) / len; this._place({ x: s.ox + dx * k, y: s.oy + dy * k }); dx = e.clientX - s.ox; dy = e.clientY - s.oy; }
      const l2 = Math.hypot(dx, dy) || 1, m = Math.min(1, l2 / reach), dz = 0.14, mm = m < dz ? 0 : (m - dz) / (1 - dz);
      s.x = (dx / l2) * mm; s.y = (dy / l2) * mm;
      this.knob.style.transform = `translate(${(dx / l2) * Math.min(l2, R * 0.72)}px, ${(dy / l2) * Math.min(l2, R * 0.72)}px)`;
    };
    zone.addEventListener('pointerdown', e => {
      if (s.id != null) return;
      if (this.onFieldTap && this.onFieldTap(e.clientX, e.clientY)) { e.preventDefault(); return; }
      e.preventDefault(); s.id = e.pointerId; try { zone.setPointerCapture(s.id); } catch (err) { /* ignore */ }
      this._place({ x: e.clientX, y: e.clientY }); this.base.classList.add('on'); move(e);
    });
    zone.addEventListener('pointermove', e => { if (e.pointerId === s.id) { e.preventDefault(); move(e); } });
    const end = e => { if (e.pointerId !== s.id) return; s.id = null; s.x = 0; s.y = 0; this.base.classList.remove('on'); this._place(null); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end); zone.addEventListener('lostpointercapture', end);
  }
  read() {
    const s = this.stick, o = { x: Math.max(-1, Math.min(1, s.x)), y: Math.max(-1, Math.min(1, s.y)) };
    for (const k of ['a', 'b', 'c', 'd']) o[k] = !!(this.held[k] || this.latch[k]);
    this.latch = {};
    return o;
  }
}
