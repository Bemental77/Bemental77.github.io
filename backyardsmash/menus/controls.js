// menus/controls.js — shows the mapping from app.input.labels(controllerId) per controller, live-highlighted.
import { app, h } from '../app.js';

const NAMES = { move: 'Move', smash: 'Smash (right stick)', atk: 'Attack', spc: 'Special', jump: 'Jump', shield: 'Shield', grab: 'Grab', taunt: 'Taunt', start: 'Start / Pause', confirm: 'Menu OK', back: 'Menu back', cx: 'Smash X', cy: 'Smash Y', up: 'Up', down: 'Down', left: 'Left', right: 'Right' };
const MOVE_KEYS = ['up', 'down', 'left', 'right', 'x', 'y'];
let raf = 0;

app.registerScreen('controls', {
  title: 'Controls',
  mount(el) {
    const cards = h('div', { class: 'ctl-grid' });
    const live = {}; // ctrlId -> { action: <tr> }
    const mk = (id, heading) => {
      let labels = {}, err = null;
      try { labels = app.input.labels(id) || {}; } catch (e) { err = String(e.message || e); }
      const rows = {};
      const tb = h('tbody');
      for (const k of Object.keys(labels)) {
        const tr = h('tr', null, h('td', { text: NAMES[k] || k }), h('td', { text: typeof labels[k] === 'string' ? labels[k] : JSON.stringify(labels[k]) }));
        rows[k] = tr; tb.append(tr);
      }
      live[id] = rows;
      cards.append(h('div', { class: 'panel ctl-card' }, h('h3', { text: heading }), err ? h('div', { class: 'bad', text: 'labels() error: ' + err }) : h('table', null, tb)));
    };
    const connected = (() => { try { return app.input.connected(); } catch (e) { return ['kb0', 'kb1']; } })();
    mk('kb0', 'Keyboard 1 (P1 default)');
    mk('kb1', 'Keyboard 2');
    const pads = connected.filter(c => /^pad/.test(c));
    if (pads.length) pads.forEach(p => mk(p, app.ctrlName(p) + ' (connected)'));
    else mk('pad0', 'Gamepad (none connected - plug one in and press a button)');
    cards.append(h('div', { class: 'panel ctl-card' }, h('h3', { text: 'Menus' }),
      h('table', null, h('tbody', null,
        ...[['Move', 'Arrows / WASD / D-pad / left stick'], ['OK', 'Enter / Space / A / Start'], ['Back', 'Esc / Backspace / B'], ['Select screen', 'Join: press any button. A / J / , = OK. B / K / . = back. Start / Enter / Backspace = start match (2+ ready)'], ['Add CPU', 'I (kb1: \') or gamepad Y, while ready - or the + CPU buttons'], ['Edit a CPU', 'U (kb1: ;) or gamepad RB, while ready; I / Y removes it while editing'], ['In battle', 'Start / Enter / Backspace pauses']].map(([a, b]) => h('tr', null, h('td', { text: a }), h('td', { text: b })))))));
    el.append(
      h('div', { class: 'topbar' }, h('h1', { text: 'Controls' }), h('div', { class: 'grow' }), h('div', { class: 'hint', text: 'Press buttons: pressed ones light up. Gamepads: standard mapping.' })),
      cards,
      h('div', { class: 'btn', 'data-nav': true, 'data-nav-default': true, onclick: () => app.back(), text: 'Back', style: { alignSelf: 'flex-start', marginTop: '8px' } }),
    );
    const tick = () => {
      raf = requestAnimationFrame(tick);
      let p; try { p = app.input.poll(); } catch (e) { return; }
      for (const id in live) {
        const o = p[id]; if (!o) continue;
        for (const k in live[id]) {
          const on = k === 'move' ? (o.left || o.right || o.up || o.down || o.x || o.y) : k === 'smash' ? (o.cx || o.cy) : o[k];
          live[id][k].classList.toggle('live', !!on);
        }
      }
    };
    raf = requestAnimationFrame(tick);
    app.music('menu');
  },
  unmount() { cancelAnimationFrame(raf); },
});
