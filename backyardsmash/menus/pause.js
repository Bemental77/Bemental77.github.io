// menus/pause.js — pause overlay used by the battle screen (resume / restart / quit) with a short reminder of the
// platform-fighter controls for the controllers in this match. Also exposes screen id 'pause'
// (app.go('pause') just returns to the battle that is running, or the main menu).
import { app, h } from '../app.js';
import { Nav } from './nav.js';

const TIPS = [
  ['L-cancel', 'press shield just before you land from an aerial: half the landing lag.'],
  ['Wavedash', 'jump, then air dodge diagonally down into the ground.'],
  ['Ledge', 'fall next to it to grab it. Up = climb, toward stage = roll, attack = ledge attack, jump = ledge jump, down = let go.'],
  ['Tech', 'in hitstun, press shield just before you hit the ground or a wall.'],
  ['Moves', 'smash = flick the stick or C-stick + attack. In the air the C-stick throws aerials any way you face. Shield in the air = air dodge.'],
];

/** one line per human controller in the running match: "P1 Keyboard 1 (WASD)  Move W A S D - C-stick T F G H - Attack J ..." */
function controlLines() {
  const cfg = app.lastConfig, out = [], seen = new Set();
  if (!cfg || !Array.isArray(cfg.players)) return out;
  for (const p of cfg.players) {
    const c = p.controller;
    if (!c || c === 'cpu' || seen.has(c)) continue;
    seen.add(c);
    let l = {};
    try { l = app.input.labels(c) || {}; } catch (e) { l = {}; }
    const isPad = /^pad/.test(c);
    const bits = [['Move', l.move], ['C-stick', l.smash], ['Attack', l.atk], ['Special', l.spc], ['Jump', l.jump && (isPad && cfg.tapJump !== false ? l.jump + ' or stick up' : l.jump)], ['Shield', l.shield], ['Grab', l.grab], ['Taunt', l.taunt], ['Pause', l.start]]
      .filter(([, v]) => v).map(([k, v]) => k + ' ' + v).join('  -  ');
    out.push(h('div', { class: 'pause-ctl' }, h('b', { text: 'P' + (p.slot + 1) + ' ' + app.ctrlName(c) }), h('span', { text: bits })));
  }
  return out;
}

/** createPauseMenu({ onResume, onRestart, onQuit, onSelect, info }) -> overlay element (append it inside the screen element). */
export function createPauseMenu({ onResume, onRestart, onQuit, onSelect, info, selectLabel }) {
  const item = (t, fn, def) => h('div', { class: 'btn big', 'data-nav': true, 'data-nav-default': def ? true : null, onclick: fn, text: t });
  const ctl = controlLines();
  const ov = h('div', { class: 'pause-ov' },
    h('div', { class: 'pause-box wide' },
      h('h2', { text: 'Paused' }),
      info ? h('div', { class: 'hint', style: { textAlign: 'center' }, text: info }) : null,
      h('div', { class: 'pause-cols' },
        h('div', { class: 'pause-menu' },
          item('Resume', onResume, true),
          item('Restart match', onRestart),
          onSelect ? item(selectLabel || 'Change characters', onSelect) : null,
          app.touchMode() && app.canFullscreen && app.canFullscreen() ? item(app.isFullscreen() ? 'Exit full screen' : 'Full screen', () => { app.toggleFullscreen(); }) : null,
          item('Quit to main menu', onQuit)),
        h('div', { class: 'pause-help' },
          h('h3', { text: 'Controls' }),
          ...(ctl.length ? ctl : [h('div', { class: 'hint', text: 'CPU match: no human controllers.' })]),
          h('h3', { text: 'Quick tips' }),
          h('ul', { class: 'tips' }, TIPS.map(([a, b]) => h('li', null, h('b', { text: a }), ' ' + b)))))));
  ov.addEventListener('nav-back', e => { e.preventDefault(); onResume(); });
  return ov;
}
export function focusPause(ov) { Nav.setEnabled(true); const d = ov.querySelector('[data-nav-default]'); if (d) Nav.focus(d, { scroll: false }); }

app.registerScreen('pause', { title: 'Paused', noHistory: true, mount() { app.go('main', {}, { stack: [] }); } });
