// menus/ctlpanel.js — the Controls panel with REBINDING (JOB D), the same idea as pokemonarena/js/input_panel.js:
//   * a live "Last input" readout, the connected controllers, the pad-label style switch (Auto / Xbox / PlayStation / Nintendo)
//   * a table: every action x (Keyboard 1, Keyboard 2, Controller) as chips; press a chip, then press the new key / button (press-to-bind);
//     "+ add" gives an action another key (up to 4), "x" removes one (the last one can never be removed)
//   * a key / button that another in-game action already uses is a CONFLICT: Swap them / Use it here only / Cancel
//   * Reset keyboard 1 / keyboard 2 / controller / all are always on the panel, so nobody can bind themselves into a corner
//   * capture gives up after 8 s on its own and has a Cancel button (Esc cancels too); the menus are switched off while waiting (Nav.setEnabled)
// mountControlsPanel(container) -> { destroy(), refresh() };  app.openControls() opens the same panel over ANY screen (also from the pause menu);
// installControlsButton() puts a small "Controls" button on every screen except a running match. Stored by engine/inputbind.js ('bys.controls.v1').
import { app, h } from '../app.js';
import { Nav } from './nav.js';
import * as IN from '../engine/input.js';

const CAPTURE_MS = 8000;
const KBN = { kb0: 'Keyboard 1', kb1: 'Keyboard 2' };
let styled = false;

function injectCss() {
  if (styled) return; styled = true;
  const st = document.createElement('style');
  st.textContent = `
.ip { display: flex; flex-direction: column; gap: 8px; }
.ip h2 { color: var(--accent); } .ip h3 { color: var(--accent); font-size: 19px; font-family: bysbody; margin-top: 6px; }
.ip .ip-dim { color: var(--dim); font-size: 19px; font-family: bysbody; margin: 0; font-weight: 600; }
.ip .ip-readout { font-family: bysbody; font-size: 19px; font-family: bysbody; background: #044000; border: 1px solid var(--line); padding: 6px 10px; color: var(--accent); min-height: 18px; }
.ip .ip-status { margin: 0; min-height: 18px; font-size: 19px; font-family: bysbody; font-weight: 800; } .ip .ip-status[data-tone="good"] { color: var(--good); } .ip .ip-status[data-tone="warn"] { color: var(--accent); } .ip .ip-status[data-tone="bad"] { color: var(--bad); }
.ip .ip-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.ip .ip-conflict { border: 2px solid var(--accent); padding: 8px; display: flex; flex-direction: column; gap: 6px; background: #542818aa; }
.ip table { width: 100%; border-collapse: collapse; } .ip th, .ip td { text-align: left; padding: 4px 6px; border-bottom: 1px solid #ffffff14; vertical-align: middle; }
.ip th { font-size: 19px; font-family: bysbody; text-transform: uppercase; color: var(--dim); } .ip tbody th { color: var(--text); font-size: 19px; font-family: bysbody; text-transform: none; white-space: nowrap; }
.ip-chips { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
.ip-pair { display: inline-flex; align-items: center; }
.ip-chip, .ip-x { cursor: pointer; font-family: bysbody; font-size: 19px; font-family: bysbody; color: var(--text); background: var(--panel2); border: 2px solid var(--line); padding: 3px 8px; min-height: 26px; }
.ip-chip[data-capturing="1"] { background: var(--accent); color: #000000; border-color: #fff; animation: blink 1s steps(2, jump-none) infinite; }
.ip-chip.add { color: var(--dim); border-style: dashed; } .ip-x { padding: 3px 6px; margin-left: 1px; color: var(--dim); border-left: 0; }
.ip-pair .ip-chip:not(:last-child) { }
.ip-chip.nav-focus, .ip-x.nav-focus { filter: brightness(1.5); }
.ip-fixed { color: var(--dim); font-size: 19px; font-family: bysbody; }
.ip-seg { display: flex; gap: 6px; flex-wrap: wrap; } .ip-seg .btn[aria-checked="true"] { background: #00a700; border-color: #00a700; }
.ip-pads { margin: 0; padding-left: 18px; font-size: 19px; font-family: bysbody; color: var(--dim); }
.ctl-ov { position: fixed; inset: 0; z-index: 200; background: #000c; display: flex; align-items: center; justify-content: center; padding: 14px; }
.ctl-ov .ctl-box { background: #044000; border: 3px solid var(--accent); padding: 14px 18px; width: min(940px, 100%); max-height: 100%; overflow: auto; display: flex; flex-direction: column; gap: 8px; }
.ctl-btn { position: fixed; left: max(8px, env(safe-area-inset-left)); bottom: max(5px, env(safe-area-inset-bottom)); z-index: 59; min-height: 26px; padding: 2px 12px; font-size: 19px; font-family: bysbody; }
body[data-screen="battle"] .ctl-btn, body[data-screen="boot"] .ctl-btn, body[data-ctl-open="1"] .ctl-btn { display: none; }
`;
  document.head.append(st);
}

export function mountControlsPanel(container, opts = {}) {
  injectCss();
  let cap = null, conflict = null, status = { text: '', tone: '' }, destroyed = false, timer = null, left = 0, capOff = null, navWas = true;
  const last = { text: 'nothing yet' };
  const offs = [];
  const padStyleNow = () => { const f = IN.getPadStyle(); if (f !== 'auto') return f; const p = (navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [])[0]; return p ? IN.padStyle(p.id) : 'xbox'; };
  const chipText = (device, kb, v) => (device === 'keyboard' ? IN.keyLabel(v) : IN.padButtonLabel(v, padStyleNow()));
  const nm = (a) => IN.ACTION_LABEL[a] || a;
  const say = (text, tone) => { status = { text, tone: tone || '' }; const el = container.querySelector('[data-ip="status"]'); if (el) { el.textContent = text; el.dataset.tone = status.tone; } };

  function endCapture() {
    if (capOff) { capOff(); capOff = null; }
    if (timer) { clearInterval(timer); timer = null; }
    if (cap) { cap = null; Nav.setEnabled(navWas); }
  }
  function startCapture(device, kb, action, slot) {
    if (cap) endCapture();
    conflict = null; cap = { device, kb, action, slot };
    navWas = Nav.enabled; Nav.setEnabled(false);
    left = Math.round(CAPTURE_MS / 1000);
    const what = device === 'keyboard' ? 'a key' : 'a controller button';
    const msg = () => 'Press ' + what + ' for "' + nm(action) + '"' + (device === 'keyboard' ? ' (' + KBN[kb] + ')' : '') + ' (' + left + 's). Esc or Cancel stops.';
    say(msg(), 'warn');
    const done = (r) => { const c = cap; endCapture(); if (!destroyed && c) onCaptured(r, c); };
    const onKey = (e) => {
      if (e.repeat) { e.preventDefault(); e.stopPropagation(); return; }
      e.preventDefault(); e.stopPropagation();
      if (e.code === 'Escape') { done({ ok: false, reason: 'cancel' }); return; }
      if (device === 'keyboard') done({ ok: true, value: e.code });
      else say('That was the keyboard: press a button on the controller, or Cancel.', 'warn');
    };
    window.addEventListener('keydown', onKey, true);
    let raf = 0, base = null;
    const poll = () => {
      raf = requestAnimationFrame(poll);
      const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
      const cur = new Set();
      for (const p of pads) for (const i of IN.PAD_BUTTONS) { const b = p.buttons && p.buttons[i]; if (b && (b.pressed || b.value > 0.5)) cur.add(p.index + ':' + i); }
      if (!base) { base = cur; return; }
      for (const k of cur) if (!base.has(k) && device === 'gamepad') { done({ ok: true, value: +k.split(':')[1] }); return; }
      base = cur;
    };
    raf = requestAnimationFrame(poll);
    capOff = () => { window.removeEventListener('keydown', onKey, true); cancelAnimationFrame(raf); };
    timer = setInterval(() => { left--; if (left <= 0) { done({ ok: false, reason: 'timeout' }); return; } say(msg(), 'warn'); }, 1000);
    render();
  }
  function onCaptured(r, c) {
    if (!r.ok) { say(r.reason === 'timeout' ? 'No press arrived, so nothing changed.' : 'Cancelled. Nothing changed.', ''); render(); return; }
    const res = IN.rebind(c.device, c.kb, c.action, c.slot, r.value);
    const label = chipText(c.device, c.kb, r.value);
    if (res.ok) { say(res.unchanged ? '"' + nm(c.action) + '" already uses ' + label + '.' : '"' + nm(c.action) + '" is now ' + label + '.', 'good'); announce(status.text); }
    else if (res.reason === 'conflict') { conflict = { ...c, value: r.value, label, others: res.conflicts }; say(label + ' is taken. Choose what to do with it below.', 'warn'); }
    else if (res.reason === 'reserved') say(label + ' cannot be used: Esc cancels, M mutes, and the F keys, Tab and the system keys belong to the browser.', 'bad');
    else if (res.reason === 'full') say('That action already has ' + IN.MAX_CHIPS + ' bindings. Remove one first.', 'bad');
    else if (res.reason === 'same') say('"' + nm(c.action) + '" already has ' + label + '.', '');
    else say('That cannot be used as a control.', 'bad');
    render(conflict ? 'cf-swap' : null);
  }
  const announce = (t) => { try { app.announce && app.announce(t); } catch (e) { /* ignore */ } };
  function resolve(mode) {
    const c = conflict; conflict = null;
    if (!c || mode === 'cancel') { say('Cancelled. Nothing changed.', ''); render(); return; }
    const r = IN.rebind(c.device, c.kb, c.action, c.slot, c.value, { onConflict: mode });
    if (r.ok) { say((mode === 'swap' ? 'Swapped: ' : 'Moved: ') + '"' + nm(c.action) + '" is now ' + c.label + '.', 'good'); announce(status.text); }
    else if (r.reason === 'would-empty') say('Nothing changed: "' + nm(r.conflicts[0].action) + '" would be left with nothing. Choose "Swap them" instead.', 'bad');
    else say('Could not apply that.', 'bad');
    render();
  }
  function doReset(device, kb) {
    endCapture(); conflict = null;
    IN.resetBindings(device, kb);
    say((device === 'all' ? 'All controls' : device === 'gamepad' ? 'Controller controls' : KBN[kb] || 'Keyboard controls') + ' are back to the defaults.', 'good'); announce(status.text);
    render(device === 'all' ? 'reset-all' : device === 'gamepad' ? 'reset-pad' : 'reset-' + kb);
  }

  function cell(device, kb, action) {
    const list = device === 'keyboard' ? IN.getKeys(kb, action) : IN.getPadButtons(action);
    const dv = device === 'keyboard' ? KBN[kb] + ' key' : 'controller button';
    const pre = device === 'keyboard' ? kb : 'pad';
    const chips = list.map((v, i) => {
      const capturing = cap && cap.device === device && cap.kb === kb && cap.action === action && cap.slot === i;
      return h('span', { class: 'ip-pair' },
        h('button', { type: 'button', class: 'ip-chip', 'data-nav': true, 'data-fk': pre + '-' + action + '-' + i, 'data-capturing': capturing ? '1' : null, 'aria-label': nm(action) + ' ' + dv + ' ' + chipText(device, kb, v) + '. Press to change it.',
          onclick: () => startCapture(device, kb, action, i) }, capturing ? 'press...' : chipText(device, kb, v)),
        list.length > 1 ? h('button', { type: 'button', class: 'ip-x', 'data-nav': true, 'data-fk': pre + 'x-' + action + '-' + i, 'aria-label': 'Remove ' + dv + ' ' + chipText(device, kb, v) + ' from ' + nm(action),
          onclick: () => { const r = IN.removeBinding(device, kb, action, i); say(r.ok ? 'Removed ' + chipText(device, kb, v) + ' from "' + nm(action) + '".' : '"' + nm(action) + '" keeps its last ' + (device === 'keyboard' ? 'key' : 'button') + '. Bind another one first.', r.ok ? '' : 'bad'); render(); } }, 'x') : null);
    });
    const add = list.length < IN.MAX_CHIPS ? h('button', { type: 'button', class: 'ip-chip add', 'data-nav': true, 'data-fk': pre + '-' + action + '-add', 'aria-label': 'Add a ' + dv + ' for ' + nm(action), onclick: () => startCapture(device, kb, action, list.length) }, '+ add') : null;
    return h('div', { class: 'ip-chips' }, chips, add);
  }
  function padList() {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    if (!pads.length) return h('p', { class: 'ip-dim' }, 'No controller found. Plug one in, then press any button on it: browsers keep a controller hidden from a page until a button is pressed.');
    return h('ul', { class: 'ip-pads', 'aria-label': 'Connected controllers' }, pads.map((p) => h('li', null, h('b', { text: IN.padStyle(p.id) === 'ps' ? 'PlayStation style' : IN.padStyle(p.id) === 'nintendo' ? 'Nintendo style' : 'Xbox style' }), ' - ' + (p.id || 'controller') + (p.mapping === 'standard' ? ' - standard layout' : ' - NON-standard layout: the buttons may not match, bind each action yourself'))));
  }
  function render(focusKey) {
    if (destroyed) return;
    const active = document.activeElement;
    const fk = focusKey || (Nav.current && container.contains(Nav.current) ? Nav.current.getAttribute('data-fk') : null) || (active && container.contains(active) ? active.getAttribute('data-fk') : null);
    const sty = IN.getPadStyle();
    const styBtn = (id, text, desc) => h('div', { class: 'btn small', role: 'radio', 'data-nav': true, 'data-fk': 'sty-' + id, 'aria-checked': String(sty === id), 'aria-label': text + '. ' + desc, onclick: () => { IN.setPadStyle(id); say('Controller button names: ' + text + '.', 'good'); render('sty-' + id); } }, text);
    const rows = IN.KEY_ACTIONS.map(([a]) => {
      const padOk = IN.PAD_ACTIONS.some(([p]) => p === a);
      const fixed = a === 'u' || a === 'd' || a === 'l' || a === 'r' ? 'Left stick / D-pad' : a.startsWith('c') && a.length === 2 ? 'Right stick' : a === 'mod' ? 'Tilt the stick part way' : null;
      return h('tr', null, h('th', { scope: 'row', text: nm(a) }), h('td', null, cell('keyboard', 'kb0', a)), h('td', null, cell('keyboard', 'kb1', a)),
        h('td', null, padOk ? cell('gamepad', null, a) : h('span', { class: 'ip-fixed', text: fixed ? fixed + (a === 'mod' ? ' (analog)' : ' (fixed)') : '-' })));
    });
    const btn = (text, fn, fkey, extra = {}) => h('div', { class: 'btn small', 'data-nav': true, 'data-fk': fkey, role: 'button', onclick: fn, text, ...extra });
    const root = h('section', { class: 'ip', 'aria-labelledby': 'ip-title' },
      h('h2', { id: 'ip-title', text: 'Controls' }),
      h('p', { class: 'ip-dim', text: 'Keyboard, mouse, touch and controller all work, and you can switch at any time. To change a control, choose its key or button and press the new one. The on-screen touch controller has its own panel: size, opacity, left-handed, dead zone, vibration and a layout editor.' }),
      h('div', { class: 'ip-row' }, btn('Touch controls', () => { if (app.touch && app.touch.openControls) app.touch.openControls(); }, 'touch-open')),
      h('p', { class: 'ip-dim', text: 'The M key mutes and unmutes on every screen. Esc cancels a change. Two keyboard players share one keyboard: Keyboard 1 and Keyboard 2 cannot use the same key for in-game actions. Hold the Walk / tilt key with a direction to walk and tilt (a plain key press is a full push: dash and smash).' }),
      h('div', { class: 'ip-readout', 'data-ip': 'readout', 'aria-live': 'off', text: 'Last input: ' + last.text }),
      h('p', { class: 'ip-status', role: 'status', 'aria-live': 'polite', 'data-ip': 'status', 'data-tone': status.tone, text: status.text }),
      cap ? h('div', { class: 'ip-row' }, btn('Cancel', () => { const c = cap; endCapture(); say('Cancelled. Nothing changed.', ''); render(); void c; }, 'cancel')) : null,
      conflict ? h('div', { class: 'ip-conflict', role: 'group', 'aria-label': 'Resolve the conflict' },
        h('b', { text: conflict.label + ' is also used for ' + conflict.others.map((o) => '"' + o.label + '"').join(' and ') + '.' }),
        h('div', { class: 'ip-row' }, btn('Swap them', () => resolve('swap'), 'cf-swap'), btn('Use it here only', () => resolve('move'), 'cf-move'), btn('Cancel', () => resolve('cancel'), 'cf-cancel'))) : null,
      h('div', { class: 'ip-row', role: 'group', 'aria-label': 'Reset controls' },
        btn('Reset keyboard 1', () => doReset('keyboard', 'kb0'), 'reset-kb0'), btn('Reset keyboard 2', () => doReset('keyboard', 'kb1'), 'reset-kb1'),
        btn('Reset controller', () => doReset('gamepad'), 'reset-pad'), btn('Reset all', () => doReset('all'), 'reset-all')),
      h('h3', { text: 'Connected controllers' }), padList(),
      h('h3', { id: 'ip-style-h', text: 'Controller button names' }),
      h('div', { class: 'ip-seg', role: 'radiogroup', 'aria-labelledby': 'ip-style-h' },
        styBtn('auto', 'Automatic', 'Picks the names from the controller that is connected'), styBtn('xbox', 'Xbox', 'A B X Y, LB RB'), styBtn('ps', 'PlayStation', 'Cross Circle Square Triangle'), styBtn('nintendo', 'Nintendo', 'B A Y X as printed on the controller')),
      h('p', { class: 'ip-dim', text: 'Only the names change here; the buttons are the same physical ones. The sticks and the D-pad are fixed (they move you and smash).' }),
      h('h3', { text: 'Keys and buttons' }),
      h('table', { 'aria-label': 'Controls' }, h('thead', null, h('tr', null, h('th', { scope: 'col', text: 'Action' }), h('th', { scope: 'col', text: 'Keyboard 1' }), h('th', { scope: 'col', text: 'Keyboard 2' }), h('th', { scope: 'col', text: 'Controller' }))), h('tbody', null, rows)),
      h('p', { class: 'ip-dim', 'data-ip': 'storage', text: IN.bindingStatus().persisted ? 'Changes are saved in this browser (' + IN.bindingStatus().storageKey + ').' : 'Changes last until you close this page (this browser is not letting the page save settings).' }));
    container.replaceChildren(root);
    if (fk) {
      const el = container.querySelector('[data-fk="' + fk + '"]') || container.querySelector('[data-fk="' + fk.replace(/-\d+$/, '-add') + '"]') || container.querySelector('[data-fk="reset-all"]');
      if (el) { try { Nav.focus(el, { scroll: false }); } catch (e) { /* ignore */ } }
    }
  }

  // live readout of the last key / button pressed and what it does
  const onKeyRead = (e) => {
    if (e.repeat || cap) return;
    const acts = [];
    for (const kb of ['kb0', 'kb1']) for (const [a] of IN.KEY_ACTIONS) if (IN.KEYMAPS[kb][a].includes(e.code)) acts.push(nm(a) + ' (' + KBN[kb] + ')');
    last.text = 'Keyboard ' + IN.keyLabel(e.code) + (acts.length ? ' -> ' + [...new Set(acts)].join(', ') : ' (not bound)');
    const el = container.querySelector('[data-ip="readout"]'); if (el) el.textContent = 'Last input: ' + last.text;
  };
  window.addEventListener('keydown', onKeyRead, true);
  let prevPad = new Set(), padRaf = 0;
  const padTick = () => {
    padRaf = requestAnimationFrame(padTick);
    if (cap) return;
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    const cur = new Set();
    for (const p of pads) for (let i = 0; i < 16; i++) { const b = p.buttons && p.buttons[i]; if (b && (b.pressed || b.value > 0.5)) cur.add(p.index + ':' + i); }
    for (const k of cur) if (!prevPad.has(k)) {
      const i = +k.split(':')[1], acts = IN.PAD_ACTIONS.filter(([a]) => IN.PAD_MAP[a].includes(i)).map(([a]) => nm(a));
      last.text = 'Controller ' + (i < 12 ? IN.padButtonLabel(i, padStyleNow()) : ['D-pad up', 'D-pad down', 'D-pad left', 'D-pad right'][i - 12] || 'button ' + i) + (acts.length ? ' -> ' + acts.join(', ') : '');
      const el = container.querySelector('[data-ip="readout"]'); if (el) el.textContent = 'Last input: ' + last.text;
    }
    prevPad = cur;
  };
  padRaf = requestAnimationFrame(padTick);
  offs.push(IN.onBindingsChange(() => { if (!cap && !conflict) render(); }));
  render();
  return {
    refresh: () => render(),
    destroy() { if (destroyed) return; endCapture(); destroyed = true; cancelAnimationFrame(padRaf); window.removeEventListener('keydown', onKeyRead, true); offs.forEach((f) => f()); container.replaceChildren(); },
  };
}

// ------------------------------------------------------------------ the same panel over any screen
let ov = null;
export function openControlsOverlay() {
  if (ov) return;
  injectCss();
  const prevRoot = Nav.root, prevEnabled = Nav.enabled;
  const body = h('div', { class: 'ctl-body' });
  const close = h('div', { class: 'btn', 'data-nav': true, 'data-fk': 'close', role: 'button', text: 'Close', onclick: () => closeControlsOverlay() });
  const box = h('div', { class: 'ctl-box', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Controls' }, body, close);
  const el = h('div', { class: 'ctl-ov' }, box);
  el.addEventListener('nav-back', (e) => { e.preventDefault(); closeControlsOverlay(); });
  document.body.append(el); document.body.dataset.ctlOpen = '1';
  const panel = mountControlsPanel(body);
  ov = { el, panel, prevRoot, prevEnabled };
  Nav.mount(el, { enabled: true });
  Nav.setEnabled(true);
  try { app.announce && app.announce('Controls. Choose a key or button to change it. Escape closes.'); } catch (e) { /* ignore */ }
}
export function closeControlsOverlay() {
  if (!ov) return;
  const { el, panel, prevRoot, prevEnabled } = ov; ov = null;
  panel.destroy(); el.remove(); delete document.body.dataset.ctlOpen;
  if (prevRoot) Nav.mount(prevRoot, { enabled: prevEnabled }); else Nav.unmount();
  Nav.setEnabled(prevEnabled);
}
export const controlsOpen = () => !!ov;

export function installControlsButton() {
  if (document.querySelector('.ctl-btn')) return;
  injectCss();
  const b = h('button', { type: 'button', class: 'btn small ctl-btn', 'aria-label': 'Open the controls panel (change keys and buttons)', title: 'Controls: change keys and buttons', text: 'Controls', onclick: (e) => { e.stopPropagation(); openControlsOverlay(); } });
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.body.append(b);
}
app.openControls = openControlsOverlay;
app.closeControls = closeControlsOverlay;
