// menus/pause.js — pause overlay used by the battle screen (resume / restart / quit). Also exposes screen id 'pause'
// (app.go('pause') just returns to the battle that is running, or the main menu).
import { app, h } from '../app.js';
import { Nav } from './nav.js';

/** createPauseMenu({ onResume, onRestart, onQuit, onSelect, info }) -> overlay element (append it inside the screen element). */
export function createPauseMenu({ onResume, onRestart, onQuit, onSelect, info }) {
  const item = (t, fn, def) => h('div', { class: 'btn big', 'data-nav': true, 'data-nav-default': def ? true : null, onclick: fn, text: t });
  const ov = h('div', { class: 'pause-ov' },
    h('div', { class: 'pause-box' },
      h('h2', { text: 'Paused' }),
      info ? h('div', { class: 'hint', style: { textAlign: 'center' }, text: info }) : null,
      item('Resume', onResume, true),
      item('Restart match', onRestart),
      onSelect ? item('Change characters', onSelect) : null,
      item('Quit to main menu', onQuit)));
  ov.addEventListener('nav-back', e => { e.preventDefault(); onResume(); });
  return ov;
}
export function focusPause(ov) { Nav.setEnabled(true); const d = ov.querySelector('[data-nav-default]'); if (d) Nav.focus(d, { scroll: false }); }

app.registerScreen('pause', { title: 'Paused', noHistory: true, mount() { app.go('main', {}, { stack: [] }); } });
