// menus/stages.js — stage grid (stages.json thumbnails) + stocks / time / items; picking a stage starts the match.
import { app, h } from '../app.js';
import { lobby, readySlots, slotName } from './select.js';

const WEATHERS = ['sunny', 'rain', 'snow', 'all'];
const TIMES = [null, 60, 120, 180, 240, 300, 420, 600];
const PLAIN = { id: 'plain', name: 'Plain test field (stages.json missing)', bg: null, w: 1600, h: 640, arena: { x: 96, y: 230, w: 1426, h: 372 }, thumb: null, weather: 'sunny', spawns: null };

/** Build the engine config (Engine API in CONTRACT.md) from the select-screen lobby. */
export function buildConfig(stage) {
  const players = readySlots().map(s => ({
    slot: s.i, kidId: s.kidId, colorSet: s.colorSet || 0, controller: s.kind === 'cpu' ? 'cpu' : s.ctrl,
    cpuLevel: s.kind === 'cpu' ? s.level : (s.level || app.settings.cpuLevel), team: s.team == null ? null : s.team,
    name: slotName(s), profileId: s.kind === 'human' ? s.profileId : null,
  }));
  return { stage, stocks: app.settings.stocks, time: app.settings.time, items: !!app.settings.items, players, startedAt: Date.now() };
}

let offs = [], weather = 'sunny';
app.registerScreen('stages', {
  title: 'Stage select',
  mount(el) {
    const s = app.settings;
    const L = lobby();
    const grid = h('div', { class: 'stage-grid' });
    const info = h('div', { class: 'hint grow' });
    const mkStepper = (label, get, set, fmt) => {
      const v = h('span', { class: 'v' });
      const r = h('div', { class: 'stepper', 'data-nav': true, 'data-nav-adjust': true }, h('b', { text: label }), h('span', { class: 'ar', text: '<', onclick: e => { e.stopPropagation(); ch(-1); } }), v, h('span', { class: 'ar', text: '>', onclick: e => { e.stopPropagation(); ch(1); } }));
      const paint = () => { v.textContent = fmt(get()); };
      const ch = d => { set(d); app.saveSettings(); paint(); app.sfx('uiMove'); };
      r.addEventListener('nav-adjust', e => ch(e.detail.dir));
      r.addEventListener('click', e => { if (!e.target.classList.contains('ar')) ch(1); });
      paint(); return r;
    };
    const wStep = (() => {
      const v = h('span', { class: 'v' });
      const r = h('div', { class: 'stepper', 'data-nav': true, 'data-nav-adjust': true }, h('b', { text: 'Weather' }), h('span', { class: 'ar', text: '<', onclick: e => { e.stopPropagation(); ch(-1); } }), v, h('span', { class: 'ar', text: '>', onclick: e => { e.stopPropagation(); ch(1); } }));
      const paint = () => { v.textContent = weather; };
      const ch = d => { weather = WEATHERS[(WEATHERS.indexOf(weather) + d + WEATHERS.length) % WEATHERS.length]; paint(); build(); };
      r.addEventListener('nav-adjust', e => ch(e.detail.dir));
      r.addEventListener('click', e => { if (!e.target.classList.contains('ar')) ch(1); });
      paint(); return r;
    })();
    const opts = h('div', { class: 'opt-bar' },
      mkStepper('Stocks', () => s.stocks, d => { s.stocks = Math.max(1, Math.min(99, s.stocks + d)); }, v => String(v)),
      mkStepper('Time', () => s.time, d => { const i = TIMES.indexOf(s.time); s.time = TIMES[(Math.max(0, i) + d + TIMES.length) % TIMES.length]; }, v => (v == null ? 'Off' : (v / 60) + ' min')),
      mkStepper('Items', () => s.items, () => { s.items = !s.items; }, v => (v ? 'On' : 'Off')),
      wStep, info);

    const start = stage => {
      const cfg = buildConfig(stage);
      if (cfg.players.length < 2) { app.toast('Need at least 2 ready players - go back'); return; }
      L.stageId = stage.id; app.sfx('uiSelect');
      app.startMatch(cfg);
    };
    function build() {
      grid.replaceChildren();
      const all = app.stageList();
      if (!all.length) {
        grid.append(h('div', { class: 'missing-note' }, h('div', { text: 'asset missing: stages.json' }), h('div', { class: 'hint', text: 'stages.json could not be loaded. You can still test with a plain field.' })),
          h('div', { class: 'stage-card', 'data-nav': true, 'data-nav-default': true, onclick: () => start(PLAIN) }, h('div', { class: 'thumb' }, h('div', { class: 'img-missing', text: 'no art' })), h('div', { class: 'nm', text: PLAIN.name })));
        return;
      }
      const list = weather === 'all' ? all : all.filter(x => (x.weather || 'sunny') === weather);
      const random = h('div', { class: 'stage-card', 'data-nav': true, 'data-nav-default': true, onclick: () => start(list[Math.floor(Math.random() * list.length)] || all[0]) },
        h('div', { class: 'thumb' }, h('div', { class: 'title-text', style: { fontSize: '56px' }, text: '?' })), h('div', { class: 'nm', text: 'Random stage' }), h('div', { class: 'meta', text: list.length + ' to pick from' }));
      grid.append(random);
      for (const st of list) {
        const card = h('div', { class: 'stage-card' + (L.stageId === st.id ? ' chosen' : ''), 'data-nav': true, onclick: () => start(st), onmouseenter: () => { info.textContent = st.name + ' - ' + (st.weather || 'sunny') + ' - arena ' + (st.arena ? st.arena.w + 'x' + st.arena.h : '?'); } },
          h('div', { class: 'thumb' }, app.imgEl(st.thumb || st.bg, { alt: st.name, short: 'thumb missing:' })),
          h('div', { class: 'nm', text: st.name }), h('div', { class: 'meta', text: (st.weather || '') + (st.music ? '' : ' - no music') }));
        grid.append(card);
        if (L.stageId === st.id) card.setAttribute('data-nav-default', '');
      }
    }
    const players = readySlots();
    el.append(
      h('div', { class: 'topbar' }, h('h1', { text: 'Choose a stage' }), h('div', { class: 'grow' }),
        h('div', { class: 'hint', text: players.length + ' fighters: ' + players.map(p => slotName(p) + ' (P' + (p.i + 1) + ')').join(', ') })),
      opts, grid,
      h('div', { class: 'sel-foot' }, h('div', { class: 'btn', 'data-nav': true, text: 'Back to fighters', onclick: () => app.back() }), h('div', { class: 'grow' }),
        h('div', { class: 'hint', text: 'Pick a stage to start the match' })));
    build();
    offs = [app.on('assets', build)];
    app.music('menu');
  },
  unmount() { offs.forEach(f => f()); offs = []; },
});
