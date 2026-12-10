// menus/nav.js — spatial focus navigation over [data-nav] elements (SHELL agent).
// Nav.mount(rootEl) · Nav.unmount() · Nav.focus(el) · Nav.setEnabled(bool) · Nav.current
// Keys: arrows / WASD move, Enter / Space activate (click()), Esc / Backspace = back (app.back()).
// Gamepad (any pad): D-pad / left stick move, A / Start activate, B back, X / Y fire 'nav-x' / 'nav-y' events.
// Attributes: data-nav (focusable), data-nav-default (initial focus), data-nav-disabled (skip),
//             data-nav-adjust (Left/Right fire a bubbling 'nav-adjust' CustomEvent {detail:{dir:-1|1}} instead of moving).
// Overlays can intercept Esc/B by listening for the cancelable 'nav-back' event on an ancestor.

let root = null, cur = null, enabled = true, padRaf = 0, graceUntil = 0;
const held = {};            // per-pad state
const KEYDIR = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down' };
const swallowUp = new Set();

function isTyping(t) { return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); }
function visible(el) {
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.display !== 'none';
}
function candidates() {
  if (!root) return [];
  return [...root.querySelectorAll('[data-nav]')].filter(el => !el.hasAttribute('data-nav-disabled') && !el.disabled && visible(el));
}
function ensureFocus() {
  if (!root) return null;
  if (cur && root.contains(cur) && visible(cur)) return cur;
  const c = candidates();
  const def = c.find(el => el.hasAttribute('data-nav-default')) || c[0];
  if (def) Nav.focus(def, { scroll: false });
  else cur = null;
  return cur;
}
function score(a, b, d) {
  const acx = a.left + a.width / 2, acy = a.top + a.height / 2, bcx = b.left + b.width / 2, bcy = b.top + b.height / 2;
  let dx = bcx - acx, dy = bcy - acy, prim, sec, overlap;
  if (d === 'right') { if (dx <= 1) return Infinity; prim = Math.max(1, b.left - a.right, dx * 0.5); sec = Math.abs(dy); overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2; }
  else if (d === 'left') { if (dx >= -1) return Infinity; prim = Math.max(1, a.left - b.right, -dx * 0.5); sec = Math.abs(dy); overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2; }
  else if (d === 'down') { if (dy <= 1) return Infinity; prim = Math.max(1, b.top - a.bottom, dy * 0.5); sec = Math.abs(dx); overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2; }
  else { if (dy >= -1) return Infinity; prim = Math.max(1, a.top - b.bottom, -dy * 0.5); sec = Math.abs(dx); overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2; }
  return prim + (overlap ? sec * 0.15 : sec * 2.5);
}
function move(d) {
  if (!root) return;
  const from = ensureFocus();
  if (!from) return;
  const a = from.getBoundingClientRect();
  let best = null, bs = Infinity;
  for (const el of candidates()) {
    if (el === from) continue;
    const s = score(a, el.getBoundingClientRect(), d);
    if (s < bs) { bs = s; best = el; }
  }
  if (best) { Nav.focus(best); window.app?.sfx?.('uiMove'); }
  else from.dispatchEvent(new CustomEvent('nav-edge', { bubbles: true, detail: { dir: d } }));
}
function dir(d) {
  const from = ensureFocus();
  if (from && from.hasAttribute('data-nav-adjust') && (d === 'left' || d === 'right')) {
    from.dispatchEvent(new CustomEvent('nav-adjust', { bubbles: true, detail: { dir: d === 'left' ? -1 : 1 } }));
    window.app?.sfx?.('uiMove');
    return;
  }
  move(d);
}
function activate() {
  const el = ensureFocus();
  if (!el) return;
  window.app?.sfx?.('uiSelect');
  el.click();
}
function back() {
  const ev = new CustomEvent('nav-back', { bubbles: true, cancelable: true });
  (cur && root && root.contains(cur) ? cur : root || document.body).dispatchEvent(ev);
  if (ev.defaultPrevented) return;
  window.app?.sfx?.('uiBack');
  window.app?.back();
}

function onKeyDown(e) {
  if (!root || !enabled) return;
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (isTyping(e.target)) { if (e.key === 'Escape') { e.target.blur(); e.preventDefault(); } return; }
  const d = KEYDIR[e.code];
  if (d) { e.preventDefault(); dir(d); return; }
  if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') {
    e.preventDefault(); swallowUp.add(e.code);
    if (!e.repeat) activate();
    return;
  }
  if (e.code === 'Escape' || e.code === 'Backspace') {
    e.preventDefault(); swallowUp.add(e.code);
    if (!e.repeat) back();
  }
}
function onKeyUp(e) { if (swallowUp.delete(e.code)) e.preventDefault(); }
function onOver(e) {
  if (!root) return;
  const el = e.target.closest && e.target.closest('[data-nav]');
  if (el && root.contains(el) && !el.hasAttribute('data-nav-disabled')) Nav.focus(el, { scroll: false, quiet: true });
}

function pollPads() {
  padRaf = requestAnimationFrame(pollPads);
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
  const now = performance.now();
  for (const p of pads) {
    const st = held[p.index] || (held[p.index] = { b: null, dir: {} });
    const b = i => !!(p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.5));
    const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    const dirs = { left: b(14) || ax < -0.55, right: b(15) || ax > 0.55, up: b(12) || ay < -0.55, down: b(13) || ay > 0.55 };
    const cur_b = { a: b(0), b: b(1), x: b(2), y: b(3), start: b(9) };
    if (st.b === null) { st.b = cur_b; for (const k in dirs) st.dir[k] = dirs[k] ? Infinity : 0; continue; } // baseline: held-on-connect doesn't fire
    const live = root && enabled && now >= graceUntil; // grace: a pad press that switched screens must not also hit the new screen
    for (const k in dirs) {
      if (!dirs[k]) { st.dir[k] = 0; continue; }
      if (st.dir[k] === Infinity) continue;
      if (now >= st.dir[k]) { if (live) dir(k); st.dir[k] = now + (st.dir[k] === 0 ? 380 : 110); }
    }
    if (live) {
      if (cur_b.a && !st.b.a) activate();
      else if (cur_b.start && !st.b.start) activate();
      if (cur_b.b && !st.b.b) back();
      if (cur_b.x && !st.b.x) (cur || root).dispatchEvent(new CustomEvent('nav-x', { bubbles: true }));
      if (cur_b.y && !st.b.y) (cur || root).dispatchEvent(new CustomEvent('nav-y', { bubbles: true }));
    }
    st.b = cur_b;
    for (const k in dirs) if (st.dir[k] === Infinity && !dirs[k]) st.dir[k] = 0;
  }
}

export const Nav = {
  mount(rootEl, opts = {}) {
    if (root && root !== rootEl) Nav.unmount();
    root = rootEl; cur = null; enabled = opts.enabled !== false; graceUntil = performance.now() + 220;
    root.removeEventListener('mouseover', onOver); root.addEventListener('mouseover', onOver);
    if (!padRaf) padRaf = requestAnimationFrame(pollPads);
    requestAnimationFrame(() => { if (root === rootEl) ensureFocus(); });
    return Nav;
  },
  unmount() {
    if (root) root.removeEventListener('mouseover', onOver);
    if (cur) cur.classList.remove('nav-focus');
    root = null; cur = null;
  },
  focus(el, opts = {}) {
    if (!el) return;
    if (cur && cur !== el) cur.classList.remove('nav-focus');
    cur = el;
    el.classList.add('nav-focus');
    if (opts.scroll !== false) { try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ignore */ } }
    if (root && !opts.quiet && document.activeElement && document.activeElement !== document.body && !isTyping(document.activeElement)) document.activeElement.blur();
  },
  setEnabled(b) { if (b && !enabled) graceUntil = performance.now() + 220; enabled = !!b; },
  get enabled() { return enabled; },
  get current() { return cur; },
  get root() { return root; },
  ensureFocus,
  move: dir,
  activate,
  back,
};
addEventListener('keydown', onKeyDown, true);
addEventListener('keyup', onKeyUp, true);
if (typeof window !== 'undefined') window.Nav = Nav;
export default Nav;
