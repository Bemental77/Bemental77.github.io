// menus/stages.js — stage select for the 2D platform fighter.
// Lists STAGES from engine/stagedata.js (each drawn from a Backyard Football ISO field bitmap) with makeThumb() thumbnails from engine/stagedraw.js,
// a Random card and Stocks / Time steppers. Picking a stage starts the match: config.stage = the Stage object.
// If stagedraw.js cannot be loaded the thumbnails stay empty (nothing that is not ISO art is drawn).
import { app, h } from '../app.js';
import { lobby, readySlots, slotName } from './select.js';

const TIMES = [null, 60, 120, 180, 240, 300, 420, 600];

/** Build the engine config (CONTRACT-2D.md section 6) from the select-screen lobby. */
export function buildConfig(stage) {
  const players = readySlots().map(s => ({
    slot: s.i, kidId: s.kidId, colorSet: s.colorSet || 0, controller: s.kind === 'cpu' ? 'cpu' : s.ctrl,
    cpuLevel: s.kind === 'cpu' ? s.level : (s.level || app.settings.cpuLevel), team: s.team == null ? null : s.team,
    name: slotName(s), profileId: s.kind === 'human' ? s.profileId : null,
  }));
  return { stage, stocks: app.settings.stocks, time: app.settings.time, items: false, tapJump: app.tapJumpConfig(), players, startedAt: Date.now() };
}

// ---------------------------------------------------------------- thumbnails
const thumbCache = new Map(); // stage.id -> canvas from stagedraw.makeThumb (only real ones are cached)

/** only used when makeThumb is unavailable: an empty canvas (no layout sketch is painted: it would not be ISO art) */
function sketchThumb(stage, W = 256, H = 144) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  return c;
}
function thumbFor(stage, draw, fallbacks) {
  let c = thumbCache.get(stage.id);
  if (c) return c;
  try { if (draw && typeof draw.makeThumb === 'function') c = draw.makeThumb(stage, 256, 144); } catch (e) { console.warn('[stages] makeThumb failed for', stage.id, e); c = null; }
  if (c) thumbCache.set(stage.id, c); else { c = sketchThumb(stage); if (fallbacks) fallbacks.n++; }
  return c;
}

/** "main 137u - 3 platforms - 2 moving" */
function layoutInfo(st) {
  const solids = st.solids || [], plats = st.plats || [];
  const main = solids.reduce((m, s) => Math.max(m, s.x1 - s.x0), 0);
  const moving = plats.filter(p => p.move).length;
  const bits = [solids.length > 1 ? solids.length + ' blocks' : 'main ' + Math.round(main) + 'u', plats.length ? plats.length + ' platform' + (plats.length > 1 ? 's' : '') : 'no platforms'];
  if (moving) bits.push(moving + ' moving');
  return bits.join(' - ');
}

// ---------------------------------------------------------------- screen
let offs = [], dead = true;
app.registerScreen('stages', {
  title: 'Stage select',
  mount(el) {
    dead = false;
    const s = app.settings;
    const L = lobby();
    const grid = h('div', { class: 'stage-grid' });
    const info = h('div', { class: 'hint grow', text: 'Pick a stage to start the match' });
    const mkStepper = (label, get, set, fmt) => {
      const v = h('span', { class: 'v' });
      const r = h('div', { class: 'stepper', 'data-nav': true, 'data-nav-adjust': true }, h('b', { text: label }), h('span', { class: 'ar', text: '<', onclick: e => { e.stopPropagation(); ch(-1); } }), v, h('span', { class: 'ar', text: '>', onclick: e => { e.stopPropagation(); ch(1); } }));
      const paint = () => { v.textContent = fmt(get()); };
      const ch = d => { set(d); app.saveSettings(); paint(); app.sfx('uiMove'); };
      r.addEventListener('nav-adjust', e => ch(e.detail.dir));
      r.addEventListener('click', e => { if (!e.target.classList.contains('ar')) ch(1); });
      paint(); return r;
    };
    const opts = h('div', { class: 'opt-bar' },
      mkStepper('Stocks', () => s.stocks, d => { s.stocks = Math.max(1, Math.min(99, s.stocks + d)); }, v => String(v)),
      mkStepper('Time', () => s.time, d => { const i = TIMES.indexOf(s.time); s.time = TIMES[(Math.max(0, i) + d + TIMES.length) % TIMES.length]; }, v => (v == null ? 'Off' : (v / 60) + ' min')),
      info);

    const start = (stage, random) => {
      const cfg = buildConfig(stage);
      if (cfg.players.length < 2) { app.toast('Need at least 2 ready players - go back'); return; }
      L.stageId = random ? 'random' : stage.id; app.sfx('uiSelect');
      if (random) app.toast('Random stage: ' + stage.name);
      app.startMatch(cfg);
    };

    let mods = null; // { data: stagedata namespace | null, draw: stagedraw namespace | null }
    async function loadMods() {
      const data = await app.stageData();
      const draw = app.mods.stagedraw || await app.softImport('engine/stagedraw.js', 'stagedraw');
      return { data, draw };
    }
    function build() {
      grid.replaceChildren();
      const data = mods && mods.data;
      if (!data) {
        const why = app.modState['engine/stagedata.js'] || 'not checked';
        grid.append(h('div', { class: 'missing-note' },
          h('div', { text: 'engine/stagedata.js is not available (' + why + ')' }),
          h('div', { class: 'hint', text: 'The stage list could not be loaded, so no match can start yet.' }),
          h('div', { class: 'btn', 'data-nav': true, 'data-nav-default': true, text: 'Check again', onclick: () => retry() })));
        return;
      }
      const list = data.STAGES;
      const bad = {};
      if (typeof data.validateStage === 'function') for (const st of list) { try { const e = data.validateStage(st); if (e && e.length) { bad[st.id] = e; console.warn('[stages] stage "' + st.id + '" fails validateStage:', e); } } catch (e) { console.warn('[stages] validateStage threw for', st.id, e); } }
      const fallbacks = { n: 0 };
      const random = h('div', { class: 'stage-card' + (L.stageId === 'random' ? ' chosen' : ''), 'data-nav': true, 'data-nav-default': L.stageId && L.stageId !== 'random' ? null : true, onclick: () => start(list[Math.floor(Math.random() * list.length)], true) },
        h('div', { class: 'thumb' }, h('div', { class: 'title-text', style: { fontSize: '56px' }, text: '?' })),
        h('div', { class: 'nm', text: 'Random' }), h('div', { class: 'blurb', text: 'Any of the ' + list.length + ' stages' }));
      grid.append(random);
      for (const st of list) {
        const card = h('div', { class: 'stage-card' + (L.stageId === st.id ? ' chosen' : '') + (bad[st.id] ? ' bad' : ''), 'data-nav': true, 'data-stage': st.id, 'data-nav-default': L.stageId === st.id ? true : null, onclick: () => start(st), title: st.name + ' - ' + (st.blurb || '') },
          h('div', { class: 'thumb' }, thumbFor(st, mods.draw, fallbacks)),
          h('div', { class: 'nm', text: st.name }), h('div', { class: 'blurb', text: st.blurb || '' }),
          h('div', { class: 'meta' + (bad[st.id] ? ' bad' : ''), text: bad[st.id] ? 'layout warning: ' + bad[st.id][0] : layoutInfo(st) }));
        grid.append(card);
      }
      if (!grid.querySelector('[data-nav-default]')) random.setAttribute('data-nav-default', '');
      info.textContent = 'Pick a stage to start the match' + (!mods.draw ? ' (engine/stagedraw.js not loaded: no thumbnails)' : fallbacks.n ? ' (makeThumb failed for ' + fallbacks.n + ' stage' + (fallbacks.n > 1 ? 's' : '') + ': layout sketches shown, see console)' : '');
      const def = grid.querySelector('[data-nav-default]');
      if (def && app.nav) app.nav.focus(def, { scroll: false });
    }
    async function retry() {
      try { mods = await loadMods(); } catch (e) { console.error('[stages] load', e); mods = { data: null, draw: null }; }
      if (!dead) build();
    }

    const players = readySlots();
    el.append(
      h('div', { class: 'topbar' }, h('h1', { text: 'Choose a stage' }), h('div', { class: 'grow' }),
        h('div', { class: 'hint', text: players.length + ' fighters: ' + players.map(p => slotName(p) + ' (P' + (p.i + 1) + ')').join(', ') })),
      opts, grid,
      h('div', { class: 'sel-foot' }, h('div', { class: 'btn', 'data-nav': true, text: 'Back to fighters', onclick: () => app.back() }), h('div', { class: 'grow' }),
        h('div', { class: 'hint', text: 'Side-view platform fighter: knock rivals off the stage to take their stocks' })));
    grid.append(h('div', { class: 'hint', text: 'Loading stages...' }));
    offs = [app.on('modules', () => { if (!dead && !(mods && mods.data && mods.draw)) retry(); })];
    app.music('menu');
    return retry();
  },
  unmount() { dead = true; offs.forEach(f => f()); offs = []; },
});
