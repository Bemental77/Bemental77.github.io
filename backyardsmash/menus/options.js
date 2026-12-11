// menus/options.js — Master / Music / SFX / Voice volume, mute, a Sound panel button, stocks, time, default CPU level, tap jump (gamepads), fullscreen. Persists via app.saveSettings().
import { app, h } from '../app.js';
import { openSoundPanel, sliderRow } from '../soundpanel.js';

const TIMES = [null, 60, 120, 180, 240, 300, 420, 600];
const timeLabel = t => (t == null ? 'Off' : (t / 60) + ' min');

app.registerScreen('options', {
  title: 'Options',
  mount(el) {
    const s = app.settings;
    const rows = [];
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    function row(label, get, set, kind, extra = {}) {
      const num = h('span', { class: 'num' });
      const bar = kind === 'vol' ? h('div', { class: 'bar' }, h('i')) : null;
      const left = h('span', { class: 'ar', text: '<' }), right = h('span', { class: 'ar', text: '>' });
      const r = h('div', { class: 'orow', 'data-nav': true, 'data-nav-adjust': true, role: 'slider' }, h('b', null, label, extra.sub ? h('small', { text: extra.sub }) : null), h('div', { class: 'val' }, left, bar, num, right));
      const paint = () => { const v = get(); num.textContent = extra.fmt ? extra.fmt(v) : String(v); if (bar) bar.firstChild.style.width = Math.round(v * 100) + '%'; };
      r._paint = paint;
      const change = d => { set(d); app.saveSettings(); paint(); if (extra.after) extra.after(); };
      r.addEventListener('nav-adjust', e => change(e.detail.dir));
      left.addEventListener('click', e => { e.stopPropagation(); change(-1); });
      right.addEventListener('click', e => { e.stopPropagation(); change(1); });
      r.addEventListener('click', e => {
        if (bar && bar.contains(e.target)) { const b = bar.getBoundingClientRect(); const f = clamp((e.clientX - b.left) / b.width, 0, 1); set(null, Math.round(f * 20) / 20); app.saveSettings(); paint(); if (extra.after) extra.after(); }
        else if (!left.contains(e.target) && !right.contains(e.target)) change(extra.clickDir || 1);
      });
      paint(); rows.push(r); return r;
    }
    const vol = (label, key, ch) => row(label, () => s[key], (d, abs) => { s[key] = abs != null ? abs : clamp(Math.round((s[key] + d * 0.05) * 100) / 100, 0, 1); }, 'vol', { fmt: v => Math.round(v * 100) + '%', after: () => { app.sfx(ch); } });
    // MASTER first: the same row (and the same stored setting) as the always-visible volume bar and the Sound panel. Muting never moves it; moving it up while muted unmutes.
    rows.push(sliderRow({ key: 'masterVol', label: 'Master volume', sub: 'Same as the bar at the bottom of every screen' }));
    vol('Music volume', 'musicVol', 'uiMove');
    vol('SFX volume', 'sfxVol', 'uiSelect');
    vol('Voice volume', 'voiceVol', 'uiMove');
    row('Sound', () => !!s.muted, () => { s.muted = !s.muted; }, 'n', { fmt: v => (v ? 'Muted' : 'On'), sub: 'Mute without moving any slider (M key on every screen)' });
    row('Stocks', () => s.stocks, d => { s.stocks = clamp(s.stocks + d, 1, 99); }, 'n');
    row('Time limit', () => s.time, d => { const i = TIMES.indexOf(s.time); s.time = TIMES[(Math.max(0, i) + d + TIMES.length) % TIMES.length]; }, 'n', { fmt: timeLabel });
    row('Default CPU level', () => s.cpuLevel, d => { s.cpuLevel = clamp(s.cpuLevel + d, 1, 9); }, 'n');
    row('Tap jump', () => s.tapJump !== false, () => { s.tapJump = !(s.tapJump !== false); }, 'n', { fmt: v => (v ? 'On' : 'Off'), sub: 'Gamepad: stick up = jump (keyboard uses the jump key)' });
    row('Touch controls', () => s.touchUI, d => { const L = ['auto', 'on', 'off']; s.touchUI = L[(Math.max(0, L.indexOf(s.touchUI)) + d + L.length) % L.length]; }, 'n', { fmt: v => ({ auto: 'Auto', on: 'On', off: 'Off' })[v] || v, sub: 'On-screen stick and buttons. Auto = on for phones and tablets', after: () => { app.refreshTouch && app.refreshTouch(); } });
    row('Touch button size', () => s.touchSize, d => { const L = [0.8, 1, 1.2, 1.4]; let i = L.findIndex(x => Math.abs(x - s.touchSize) < 0.05); if (i < 0) i = 1; s.touchSize = L[(i + d + L.length) % L.length]; }, 'n', { fmt: v => ({ 0.8: 'Small', 1: 'Medium', 1.2: 'Large', 1.4: 'Extra large' })[v] || String(v), sub: 'Size of the on-screen buttons in a match' });
    row('Fullscreen', () => !!document.fullscreenElement, () => { app.toggleFullscreen(); }, 'n', { fmt: v => (v ? 'On' : 'Off'), after: () => setTimeout(() => { const n = el.querySelector('[data-fs] .num'); if (n) n.textContent = document.fullscreenElement ? 'On' : 'Off'; }, 250) }).setAttribute('data-fs', '');
    rows[0].setAttribute('data-nav-default', '');
    el.append(
      h('div', { class: 'topbar' }, h('h1', { text: 'Options' }), h('div', { class: 'grow' }), h('div', { class: 'hint', html: '<kbd>Left</kbd>/<kbd>Right</kbd> change &nbsp; <kbd>Esc</kbd> back' })),
      h('div', { class: 'opt-list' }, ...rows,
        h('div', { class: 'btn', 'data-nav': true, onclick: e => openSoundPanel(e.currentTarget), text: 'Sound panel (Master, Music, Effects, Voices, tests)' }),
        h('div', { class: 'btn', 'data-nav': true, onclick: () => app.go('controls'), text: 'Controls (view mapping)' }),
        h('div', { class: 'btn danger', 'data-nav': true, onclick: () => { Object.assign(app.settings, { masterVol: 0.7, muted: false, musicVol: 0.6, sfxVol: 0.8, voiceVol: 0.8, stocks: 3, time: null, cpuLevel: 5, tapJump: false, settingsV: 2, touchUI: 'auto', touchSize: 1 }); app.saveSettings(); app.go('options', {}, { replace: true }); app.toast('Options reset to defaults'); }, text: 'Reset options to defaults' }),
        h('div', { class: 'btn', 'data-nav': true, onclick: () => app.back(), text: 'Back' }),
      ),
    );
    app.music('menu');
    // the bar, the M key, another tab or the Sound panel moved a volume: show it
    this._off = app.on('volume', () => { for (const r of rows) if (r._paint && r.isConnected) r._paint(); });
  },
  unmount() { if (this._off) { this._off(); this._off = null; } },
});
