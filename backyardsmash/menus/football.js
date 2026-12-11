// menus/football.js -- Football mode screens.
//   'football'       setup: vs CPU / 2 players on this device, pick a team of 6 kids (67-kid grid, PRO tag on the NFL pros), opponent, colours, quarter length, difficulty -> START
//   'football-game'  the game. params:
//        { mode:'cpu'|'2p', teams:[{name,kids:[6 ids],colorSet,cpu?},{...}], difficulty:'easy'|'normal'|'hard', quarterSecs:120, quarters:2, seed? }
//        { online:{ net:Lockstep, slot:0|1, seed, peer:{name}, teams:[...], finish?(info), leave?(why) } }   (both teams are human, one per machine; no pause online)
// Everything drawn comes from engine/footballdraw.js; the rules and the CPU are engine/football.js (deterministic 60 Hz, FootballSim).
import { app, h } from '../app.js';
import { FootballSim, packInput, assignRoster } from '../engine/football.js';
import { FootballRenderer } from '../engine/footballdraw.js';
import { DEF_PLAYS, offChoices } from '../engine/footballplays.js';
import { FootballPad } from './footballpad.js';
import { CallPanel } from './footballhud.js';
import { onlineMatchId, localMatchId, calloutText } from '../records.js';

// index.html only links football.css when version.json lists it (stamp-version.mjs); make sure it is there either way
(() => {
  try {
    if (document.querySelector('link[href*="football.css"]')) return;
    const v = window.__bysVer, q = v && v.files && v.files['football.css'] ? '?v=' + v.files['football.css'] : '';
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../football.css', import.meta.url).href.replace(/\?.*$/, '') + q; document.head.append(l);
  } catch (e) { console.error('[football] css', e); }
})();

const STEP = 1000 / 60;
const LENS = [[60, '1:00'], [90, '1:30'], [120, '2:00'], [180, '3:00']];
const DIFFS = ['easy', 'normal', 'hard'];
const ROLE_TAG = ['QB', 'RB', 'WR', 'WR', 'C', 'G'];
const rnd32 = () => (Math.floor(Math.random() * 4294967296) >>> 0) || 1;
const schemes = () => (app.assets.colors && app.assets.colors.teamSchemes) || [];
const rgb = (c) => 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const allKids = () => app.kidList();
function randomTeam(avoid = []) { return shuffle(allKids().map(k => k.id).filter(id => !avoid.includes(id))).slice(0, 6); }
function proTeam() { return shuffle(allKids().filter(k => k.isNflPro).map(k => k.id)).slice(0, 6); }

// ================================================================ SETUP SCREEN
function onlineState(ON) {
  const base = setupState();
  return { mode: 'cpu', difficulty: 'normal', quarterSecs: (ON.opts && +ON.opts.quarterSecs) || 120, quarters: 2, opp: 'random', teams: [base.teams[0].length ? base.teams[0].slice() : randomTeam(), []], colors: [ON.slot ? 1 : 0, ON.slot ? 0 : 1], tab: 0 };
}
function setupState() {
  if (!app.footballSetup) app.footballSetup = { mode: 'cpu', difficulty: 'normal', quarterSecs: 120, quarters: 2, opp: 'random', teams: [[], []], colors: [0, 1], tab: 0 };
  const S = app.footballSetup;
  if (!S.teams[0].length) S.teams[0] = randomTeam();
  return S;
}

app.registerScreen('football', {
  title: 'Football',
  noHistory: false,
  backTo: 'main',
  mount(el, params) {
    const ON = (params && params.online) || null;              // online: pick your six, swap teams with the opponent, then the game starts on both machines
    const S = ON ? onlineState(ON) : setupState();
    el.classList.add('screen-football');
    const sch = schemes();
    const teamLabel = (t) => (S.mode === '2p' ? 'PLAYER ' + (t + 1) : t ? 'OPPONENT' : 'YOUR TEAM');
    const needTabs = () => S.mode === '2p' || S.opp === 'pick';
    const stepper = (label, text, step) => {
      const v = h('span', { class: 'v' });
      const el2 = h('div', { class: 'stepper', 'data-nav': true, 'data-nav-adjust': true, role: 'slider', onclick: () => { step(1); renderOpts(); } },
        h('b', { text: label }),
        h('span', { class: 'ar', text: '<', onclick: e => { e.stopPropagation(); step(-1); renderOpts(); } }), v,
        h('span', { class: 'ar', text: '>', onclick: e => { e.stopPropagation(); step(1); renderOpts(); } }));
      el2.addEventListener('nav-adjust', e => { step(e.detail.dir); renderOpts(); });
      el2._set = () => { v.textContent = text(); };
      return el2;
    };
    const cyc = (arr, cur, d) => arr[(arr.indexOf(cur) + d + arr.length * 4) % arr.length];
    const steppers = [
      stepper('Mode', () => (S.mode === '2p' ? '2 PLAYERS' : 'vs CPU'), d => { S.mode = S.mode === '2p' ? 'cpu' : '2p'; if (S.mode === '2p') S.opp = 'pick'; if (!needTabs()) S.tab = 0; if (S.mode === '2p' && !S.teams[1].length) S.teams[1] = randomTeam(S.teams[0]); renderTeams(); }),
      stepper('Opponent', () => (S.mode === '2p' ? 'PLAYER 2' : S.opp === 'pick' ? 'I PICK' : 'RANDOM'), d => { if (S.mode === '2p') return; S.opp = S.opp === 'pick' ? 'random' : 'pick'; if (S.opp === 'pick' && !S.teams[1].length) S.teams[1] = randomTeam(S.teams[0]); if (!needTabs()) S.tab = 0; renderTeams(); }),
      stepper('Level', () => S.difficulty.toUpperCase(), d => { S.difficulty = cyc(DIFFS, S.difficulty, d); }),
      stepper('Quarter', () => (LENS.find(l => l[0] === S.quarterSecs) || LENS[2])[1], d => { const i = LENS.findIndex(l => l[0] === S.quarterSecs); S.quarterSecs = LENS[(Math.max(0, i) + d + 8) % LENS.length][0]; }),
      stepper('Game', () => (S.quarters === 4 ? '4 QUARTERS' : '2 HALVES'), d => { S.quarters = S.quarters === 4 ? 2 : 4; }),
      stepper('Colors', () => { const sc = sch[S.colors[S.tab] % Math.max(1, sch.length)]; return sc ? sc.name : '-'; }, d => { const n = Math.max(1, sch.length); S.colors[S.tab] = (S.colors[S.tab] + d + n * 4) % n; renderTeams(); }),
    ];
    const optsEl = h('div', { class: 'panel fbs-opts' }, ...steppers);
    const renderOpts = () => { steppers.forEach(s => s._set()); steppers[1].style.display = S.mode === '2p' ? 'none' : ''; };

    // ---- team side
    const tabs = h('div', { class: 'fbs-tabs' });
    const chips = h('div', { class: 'fbs-chips' });
    const tools = h('div', { class: 'fbs-tools' },
      h('div', { class: 'btn small', 'data-nav': true, text: 'Random team', onclick: () => { S.teams[S.tab] = randomTeam(S.teams[1 - S.tab]); renderTeams(); } }),
      h('div', { class: 'btn small', 'data-nav': true, text: 'Pros', title: 'six of the eight NFL pros', onclick: () => { S.teams[S.tab] = proTeam(); renderTeams(); } }),
      h('div', { class: 'btn small', 'data-nav': true, text: 'Clear', onclick: () => { S.teams[S.tab] = []; renderTeams(); } }));
    const gridWrap = h('div', { class: 'kid-grid-wrap fbs-grid' });
    const grid = h('div', { class: 'kid-grid' });
    for (const k of allKids()) {
      grid.append(h('div', { class: 'kcell', 'data-kid': k.id, 'data-nav': true, title: app.kidName(k), onclick: () => toggleKid(k.id) },
        app.imgEl(k.portrait, { alt: app.kidName(k), short: '?' }), h('div', { class: 'pins' }), k.isNflPro ? h('div', { class: 'pro-tag', text: 'PRO' }) : null, h('div', { class: 'kn', text: k.label || app.kidName(k) })));
    }
    gridWrap.append(grid);
    const other = (t) => S.teams[1 - t];
    function toggleKid(id) {
      const t = S.teams[S.tab], i = t.indexOf(id);
      if (i >= 0) t.splice(i, 1);
      else if (t.length < 6) t.push(id);
      else { app.toast('Team is full: tap a face in the lineup to remove it', 1800); return; }
      renderTeams();
    }
    function renderTeams() {
      const showTabs = needTabs();
      tabs.replaceChildren(...(showTabs ? [0, 1] : [0]).map(t => h('div', { class: 'btn small fbs-tab' + (S.tab === t ? ' on' : ''), 'data-nav': true, text: teamLabel(t) + ' ' + S.teams[t].length + '/6', onclick: () => { S.tab = t; renderTeams(); renderOpts(); } })));
      if (!showTabs) tabs.append(h('div', { class: 'hint', text: ON ? 'Pick your six. ' + ((ON.peer && ON.peer.name) || 'Your opponent') + ' picks theirs.' : 'Opponent is picked at random when you start.' }));
      const list = S.teams[S.tab], full = list.length === 6;
      const roster = full ? assignRoster(list, id => (app.kid(id) || {}).ratings) : list;
      const sc = sch[S.colors[S.tab] % Math.max(1, sch.length)];
      chips.replaceChildren(...[0, 1, 2, 3, 4, 5].map(i => {
        const id = roster[i], k = id && app.kid(id);
        return h('div', { class: 'fbs-chip' + (k ? '' : ' empty'), 'data-nav': k ? true : null, title: k ? app.kidName(k) + ' (tap to remove)' : '', onclick: () => { if (k) { list.splice(list.indexOf(id), 1); renderTeams(); } } },
          k ? app.imgEl(k.portrait, { alt: app.kidName(k), short: '?' }) : h('span', { class: 'plus', text: '+' }),
          h('i', { class: 'role', text: full ? ROLE_TAG[i] : String(i + 1) }),
          k && k.isNflPro ? h('i', { class: 'pro', text: 'PRO' }) : null,
          h('i', { class: 'jersey', style: { background: sc ? rgb(sc.jersey) : '#7c767b' } }));
      }));
      grid.querySelectorAll('.kcell').forEach(c => {
        const id = c.dataset.kid, i = list.indexOf(id), j = other(S.tab).indexOf(id);
        c.classList.toggle('sel', i >= 0); c.classList.toggle('used', i < 0 && j >= 0 && needTabs());
        const pins = c.querySelector('.pins'); pins.replaceChildren(...(i >= 0 ? [h('span', { class: 'pin', style: { background: '#f8f000' }, text: String(i + 1) })] : []));
      });
    }

    let readyBtn = null, mineSent = false, theirs = null, mineTeam = null, startedOnline = false;
    const tryGoOnline = () => {
      if (startedOnline || !mineTeam || !theirs) return;
      startedOnline = true;
      const teams = ON.slot ? [theirs, mineTeam] : [mineTeam, theirs];
      if (teams[0].colorSet === teams[1].colorSet) teams[1].colorSet = (teams[1].colorSet + 1) % Math.max(1, sch.length);
      app.go('football-game', { quarterSecs: S.quarterSecs, quarters: S.quarters, difficulty: 'normal', online: { ...ON, teams } }, { replace: true });
    };
    const startOnline = () => {
      if (mineSent) return;
      if (S.teams[0].length < 6) S.teams[0] = S.teams[0].concat(randomTeam(S.teams[0]).slice(0, 6 - S.teams[0].length));
      mineSent = true; mineTeam = { name: (sch[S.colors[0] % Math.max(1, sch.length)] || { name: ON.slot ? 'Away' : 'Home' }).name, kids: S.teams[0].slice(), colorSet: S.colors[0] };
      ON.net.sendMsg({ t: 'fbteam', kids: mineTeam.kids, colorSet: mineTeam.colorSet, name: mineTeam.name });
      if (readyBtn) readyBtn.textContent = theirs ? 'STARTING...' : 'WAITING FOR ' + ((ON.peer && ON.peer.name) || 'OPPONENT').toUpperCase() + '...';
      tryGoOnline();
    };
    const onNetMsg = m => {
      if (!m || m.t !== 'fbteam' || !Array.isArray(m.kids)) return;
      const ids = m.kids.filter(id => typeof id === 'string' && app.kid(id)).slice(0, 6);
      if (ids.length !== 6 || new Set(ids).size !== 6) return;
      const cs = Math.max(0, Math.min(Math.max(1, sch.length) - 1, m.colorSet | 0));
      theirs = { name: String(m.name || 'Away').slice(0, 20), kids: ids, colorSet: cs };
      if (readyBtn && mineSent) readyBtn.textContent = 'STARTING...';
      tryGoOnline();
    };
    if (ON) {
      ON.net.onMessage = onNetMsg;
      ON.net.onPeerLeft = () => { if (!startedOnline) { app.toast((ON.peer && ON.peer.name || 'Opponent') + ' left', 2400); app.go('lobby', {}, { stack: ['main'] }); } };
      ON.net.onDesync = null;
    }
    const start = () => {
      if (ON) return startOnline();
      const fill = (t, avoid) => { if (S.teams[t].length < 6) { S.teams[t] = S.teams[t].concat(randomTeam([...S.teams[t], ...avoid]).slice(0, 6 - S.teams[t].length)); } };
      fill(0, S.teams[1]);
      const two = S.mode === '2p';
      if (two || S.opp === 'pick') fill(1, S.teams[0]);
      const oppKids = two || S.opp === 'pick' ? S.teams[1] : randomTeam(S.teams[0]);
      const nm = (t) => (sch[S.colors[t] % Math.max(1, sch.length)] || { name: t ? 'Away' : 'Home' }).name;
      app.go('football-game', {
        mode: two ? '2p' : 'cpu', difficulty: S.difficulty, quarterSecs: S.quarterSecs, quarters: S.quarters,
        teams: [{ name: nm(0), kids: S.teams[0].slice(), colorSet: S.colors[0] }, { name: nm(1), kids: oppKids.slice(), colorSet: S.colors[1] === S.colors[0] ? (S.colors[1] + 1) % Math.max(1, sch.length) : S.colors[1] }],
      });
    };
    const keys = h('div', { class: 'hint grow' });
    keys.append('Keys: WASD / arrows move, J K L I = A B C D, 1-9 pick a play, Esc pause.  2 players: P1 WASD + J K L I, P2 arrows + / ; \' ] and Numpad 1-9 for plays.');

    el.append(
      h('div', { class: 'topbar' }, h('div', { class: 'btn', 'data-nav': true, text: 'Back', onclick: () => { if (ON) { try { ON.net.close(); } catch (e) { /* ignore */ } app.go('lobby', {}, { stack: ['main'] }); } else app.back(); } }), h('h2', { text: ON ? 'Football vs ' + ((ON.peer && ON.peer.name) || 'opponent') : 'Backyard Football' }), h('span', { class: 'grow' }), h('span', { class: 'hint', text: 'six kids a side' })),
      h('div', { class: 'fbs-body' }, ...(ON ? [] : [optsEl]), h('div', { class: 'fbs-teams' }, tabs, h('div', { class: 'fbs-lineup' }, chips, tools), gridWrap)),
      h('div', { class: 'fbs-foot' }, readyBtn = h('div', { class: 'btn big go', 'data-nav': true, 'data-nav-default': true, text: ON ? 'READY' : 'START GAME', onclick: start }), keys));
    renderOpts(); renderTeams();
    app.music('menu');
  },
});

// ================================================================ GAME SCREEN
let G = null;

const KM_P1 = { left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'], a: ['KeyJ'], b: ['KeyK'], c: ['KeyL'], d: ['KeyI'] };
const KM_P2 = { left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'], a: ['Slash'], b: ['Semicolon'], c: ['Quote'], d: ['BracketRight'] };
const KM_SOLO = { left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], a: ['KeyJ', 'KeyZ', 'Space', 'Enter'], b: ['KeyK', 'KeyX'], c: ['KeyL', 'KeyC'], d: ['KeyI', 'KeyV'] };
const DIGIT_KEYS = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5, Digit6: 6, Digit7: 7, Digit8: 8, Digit9: 9, Digit0: 10, Numpad1: 1, Numpad2: 2, Numpad3: 3, Numpad4: 4, Numpad5: 5, Numpad6: 6, Numpad7: 7, Numpad8: 8, Numpad9: 9, Numpad0: 10 };
const GAME_CODES = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Slash', 'Quote', 'Semicolon', 'Enter', 'BracketRight', 'KeyJ', 'KeyK', 'KeyL', 'KeyI', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyW', 'KeyA', 'KeyS', 'KeyD', ...Object.keys(DIGIT_KEYS)]);

/** which teams (0/1) are driven by a human on this machine, and the cfg for the sim */
function buildSetup(params) {
  const online = params.online || null, S = schemes();
  const src = (online ? online.teams : params.teams) || [];
  const mode = online ? 'online' : params.mode === '2p' ? '2p' : 'cpu';
  const fallbackKids = () => allKids().slice(0, 6).map(k => k.id);
  const teams = [0, 1].map(t => {
    const s = src[t] || {};
    let kids = (s.kids && s.kids.length ? s.kids : null);
    if (!kids) kids = online ? allKids().slice(t * 6, t * 6 + 6).map(k => k.id) : randomTeam(t === 1 && src[0] ? src[0].kids || [] : []);
    if (!kids.length) kids = fallbackKids();
    const cs = s.colorSet != null ? s.colorSet : t;
    return { name: s.name || (S[cs % Math.max(1, S.length)] ? S[cs % Math.max(1, S.length)].name : t ? 'Away' : 'Home'), kids: kids.slice(0, 6), colorSet: cs, cpu: mode === 'cpu' ? (t === 1 ? s.cpu !== false : s.cpu === true) : s.cpu === true };
  });
  if (teams[0].colorSet === teams[1].colorSet && S.length > 1) teams[1].colorSet = (teams[1].colorSet + 1) % S.length;
  const kidRatings = {};
  for (const t of teams) for (const id of t.kids) { const k = app.kid(id); if (k && k.ratings) kidRatings[id] = k.ratings; }
  const seed = online ? (online.seed >>> 0) || 1 : (params.seed >>> 0) || rnd32();
  const cfg = { seed, teams, quarterSecs: params.quarterSecs || 120, quarters: params.quarters || 2, difficulty: params.difficulty || 'normal', kidRatings };
  const humans = [!teams[0].cpu, !teams[1].cpu];
  return { cfg, mode, humans, online };
}

function showMsg(el, title, lines, buttons) {
  const box = h('div', { class: 'fbg-msg' }, h('div', { class: 'panel' }, h('h2', { text: title }), ...lines.map(l => h('p', { class: 'warn', text: l })),
    h('div', { class: 'fbg-btns' }, ...buttons.map(([t, fn, go]) => h('div', { class: 'btn big' + (go ? ' go' : ''), 'data-nav': true, 'data-nav-default': go ? true : null, text: t, onclick: fn })))));
  el.append(box); app.nav.setEnabled(true); app.nav.ensureFocus();
  return box;
}

app.registerScreen('football-game', {
  title: 'Football',
  nav: false,
  noHistory: true,
  async mount(el, params) {
    params = params || {};
    el.classList.add('fbg');
    const my = G = { el, params, sim: null, rend: null, raf: 0, last: performance.now(), acc: 0, frame: 0, paused: false, over: false, ended: false, ready: false, keys: new Set(), digit: [0, 0], tapBtn: [{}, {}], prev: [{}, {}], pending: [0, 0], cursor: [0, 0], panels: [null, null], cls: '', evN: 0, saidAt: 0, saidPrio: 0, mineFrame: -1, mineVal: 0, stallAt: 0, offs: [], padSig: '', tipSig: '', finalT: 0 };
    const canvas = my.canvas = h('canvas', { class: 'fbg-canvas' });
    my.callsEl = h('div', { class: 'fbg-calls' });
    my.tipEl = h('div', { class: 'fbg-tip', hidden: true });
    my.loadEl = h('div', { class: 'fbg-load', text: 'Loading the kids...' });
    my.stallEl = h('div', { class: 'fbg-stall', hidden: true, text: '' });
    my.pauseBtn = h('button', { class: 'fbg-pause', type: 'button', 'aria-label': 'Pause', text: 'PAUSE', onclick: () => pause(true) });
    el.append(h('div', { class: 'fbg-wrap' }, canvas), my.callsEl, my.tipEl, my.stallEl, my.pauseBtn, my.loadEl);

    const S = buildSetup(params);
    my.mode = S.mode; my.humans = S.humans; my.online = S.online;
    my.cfgSeed = S.cfg.seed; my.t0 = Date.now(); my.diff = S.cfg.difficulty; my.recorded = {};
    my.myTeams = S.mode === 'online' ? [S.online.slot | 0] : [0, 1].filter(t => S.humans[t]);
    my.solo = S.mode !== '2p';                            // one human on this device: every key works for him
    my.touch = app.touchMode() && my.myTeams.length > 0;
    my.padTeam = my.touch ? my.myTeams[0] : -1;
    try { my.sim = new FootballSim(S.cfg); } catch (e) { console.error(e); showMsg(el, 'Football engine error', [String(e && e.message || e)], [['Main menu', () => app.go('main', {}, { stack: [] }), true]]); my.loadEl.remove(); return; }
    my.rend = new FootballRenderer(canvas);
    try { await my.rend.init(my.sim); } catch (e) { console.error(e); if (G === my) showMsg(el, 'Could not load the kids', [String(e && e.message || e)], [['Main menu', () => app.go('main', {}, { stack: [] }), true]]); my.loadEl.remove(); return; }
    if (G !== my) return;
    my.loadEl.remove();
    my.evN = my.sim.evId;

    // ---- panels
    my.myTeams.forEach(t => {
      const p = new CallPanel({ title: '', color: rgbs(my.rend.teamCol[t]), compact: my.myTeams.length > 1, onPick: (call) => { my.pending[t] = call; app.sfx('uiSelect'); } });
      my.panels[t] = p; my.callsEl.append(p.el); p.el.hidden = true;
    });
    my.callsEl.classList.toggle('two', my.myTeams.length > 1);

    // ---- touch pad
    if (my.touch) {
      my.pad = new FootballPad({ size: (app.settings && app.settings.touchSize) || 1, onFieldTap: (x, y) => tapField(x, y) });
      my.pad.mount(el);
      canvas.addEventListener('pointerdown', e => { if (tapField(e.clientX, e.clientY)) e.preventDefault(); });
    } else {
      canvas.addEventListener('pointerdown', e => { if (tapField(e.clientX, e.clientY)) e.preventDefault(); });
      my.keyHint = h('div', { class: 'fbg-keys', text: my.solo ? 'WASD / arrows move   J K L I = A B C D   1-9 pick a play   Esc pause' : 'P1: WASD + J K L I   P2: arrows + / ; \' ]   plays: 1-9 / Numpad   Esc pause' });
      el.append(my.keyHint); my.keyHintT = performance.now();
    }

    // ---- layout
    const layout = () => { if (G !== my) return; const r = el.getBoundingClientRect(); my.rend.resize(Math.max(2, Math.round(r.width)), Math.max(2, Math.round(r.height)), Math.min(2, window.devicePixelRatio || 1)); };
    layout();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(layout) : null;
    if (ro) { ro.observe(el); my.offs.push(() => ro.disconnect()); }
    window.addEventListener('resize', layout); my.offs.push(() => window.removeEventListener('resize', layout));

    // ---- keyboard
    const onKeyDown = e => {
      if (e.defaultPrevented || my.paused || my.ended || my.menuEl) return;     // Nav (capture phase, enabled only while a menu is open) already took the key
      if (e.code === 'Escape' && !e.repeat) { if (!my.ended) { e.preventDefault(); if (my.net) onlineMenu(); else pause(true); } return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!GAME_CODES.has(e.code)) return;
      e.preventDefault();
      if (e.repeat) return;
      my.keys.add(e.code);
      const dg = DIGIT_KEYS[e.code];
      if (dg) { const t = my.solo ? my.myTeams[0] : (e.code.startsWith('Numpad') ? 1 : 0); if (t != null) my.digit[t] = dg; }
    };
    const onKeyUp = e => { my.keys.delete(e.code); };
    const onBlur = () => { my.keys.clear(); if (my.pad) my.pad.releaseAll(); if (!my.net && !my.ended) pause(true); };
    window.addEventListener('keydown', onKeyDown); window.addEventListener('keyup', onKeyUp); window.addEventListener('blur', onBlur);
    my.offs.push(() => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur); });

    // ---- online
    if (S.online) {
      const net = my.net = S.online.net; my.slot = S.online.slot | 0; my.peerName = (S.online.peer && S.online.peer.name) || 'opponent';
      net.onDesync = d => { console.error('[football] OUT OF SYNC', d); onlineOver('desync', 'Out of sync', ['The two games stopped agreeing, so the match was ended.', 'frame ' + (d && d.frame) + '  mine ' + ((d && d.mine) >>> 0).toString(16) + '  theirs ' + ((d && d.theirs) >>> 0).toString(16)]); };
      net.onPeerLeft = () => { if (my.over === 'finished') return; onlineOver('left', 'Opponent left', [my.peerName + ' left the match: you win.']); };
    }

    // No music on the field in the ISO (scr4 0 = "killing music"): stop the menu music and loop the ISO field ambience instead.
    try { const A = app.audio, ix = A.index || {}; A.stopMusic({ fade: 300 }); A.setSfxOverrides && A.setSfxOverrides(null); const amb = ix.sfx && ix.sfx.fieldAmbienceDefault && ix.sfx.fieldAmbienceDefault[0]; if (amb) A.playMusic(amb, { loop: true, fade: 300, vol: 1 }); app._music = 'field'; } catch (e) { /* ignore */ }
    try { app.keepAwake(true); } catch (e) { /* ignore */ }
    my.last = performance.now();
    window.__fbGame = my;
    my.ready = true;
    my.raf = requestAnimationFrame(frame);
  },
  onBack() { if (G && G.ready && !G.ended) { if (G.net) { onlineMenu(); return true; } pause(!G.paused); return true; } return false; },
  unmount() {
    const my = G; if (!my) return;
    cancelAnimationFrame(my.raf); my.offs.forEach(f => { try { f(); } catch (e) { /* ignore */ } });
    if (my.net) { my.net.onDesync = null; my.net.onPeerLeft = null; }
    if (my.pad) my.pad.unmount();
    for (const p of my.panels) if (p) p.destroy();
    try { app.keepAwake(false); } catch (e) { /* ignore */ }
    try { app.nav.setEnabled(true); } catch (e) { /* ignore */ }
    if (window.__fbGame === my) window.__fbGame = null;
    G = null;
  },
});

const rgbs = (c) => 'rgb(' + Math.min(255, c[0] + 30) + ',' + Math.min(255, c[1] + 30) + ',' + Math.min(255, c[2] + 30) + ')';

// ---------------------------------------------------------------- input
function padState(t) {
  let polled = null; try { polled = app.input && app.input.poll ? app.input.poll() : null; } catch (e) { polled = null; }
  if (!polled) return null;
  const id = G.solo ? (polled.pad0 && polled.pad0.connected ? 'pad0' : polled.pad1 && polled.pad1.connected ? 'pad1' : null) : 'pad' + t;
  const st = id && polled[id];
  return st && st.connected !== false && (st.id || id) ? st : null;
}
function readDev(t) {
  const K = G.solo ? KM_SOLO : t === 0 ? KM_P1 : KM_P2, any = (arr) => arr.some(c => G.keys.has(c));
  let x = (any(K.right) ? 1 : 0) - (any(K.left) ? 1 : 0), y = (any(K.down) ? 1 : 0) - (any(K.up) ? 1 : 0);
  let a = any(K.a), b = any(K.b), c = any(K.c), d = any(K.d);
  const pd = padState(t);
  if (pd) {
    if (Math.abs(pd.x) > 0.01 || Math.abs(pd.y) > 0.01) { x = pd.x; y = pd.y; }
    a = a || !!pd.atk; b = b || !!pd.spc; c = c || !!pd.jump; d = d || !!(pd.shield || pd.grab);
    G.padStart = G.padStart || [false, false];
    if (pd.start && !G.padStart[t]) { G.padStart[t] = true; if (!G.net) pause(true); } else if (!pd.start) G.padStart[t] = false;
  }
  if (G.pad && t === G.padTeam) {
    const s = G.pad.read();
    if (Math.abs(s.x) > 0 || Math.abs(s.y) > 0) { x = s.x; y = s.y; }
    a = a || s.a; b = b || s.b; c = c || s.c; d = d || s.d;
  }
  const tb = G.tapBtn[t]; if (tb.a) a = true; if (tb.b) b = true; if (tb.c) c = true; if (tb.d) d = true;
  G.tapBtn[t] = {};
  return { x, y, a, b, c, d };
}
function choicesFor(t) { const sim = G.sim; return t === sim.off ? offChoices(sim.down, sim.conv) : DEF_PLAYS; }
/** the input int of one human team for this frame (call it once per frame: it consumes key / tap latches) */
function collect(t) {
  const sim = G.sim, st = readDev(t), pv = G.prev[t];
  const L = st.x < -0.5, R = st.x > 0.5;
  let call = 0;
  if (sim.phase === 'select') {
    const locked = t === sim.off ? sim.sel.offLock : sim.sel.defLock;
    if (locked) G.pending[t] = 0;
    else {
      const list = choicesFor(t);
      if (!G.pending[t]) {
        let pick = null;
        const dg = G.digit[t]; if (dg) { const p = list[dg - 1]; if (p) pick = p; }
        if (L && !pv.L) G.cursor[t] = Math.max(0, G.cursor[t] - 1);
        if (R && !pv.R) G.cursor[t] = Math.min(list.length - 1, G.cursor[t] + 1);
        if (G.cursor[t] > list.length - 1) G.cursor[t] = list.length - 1;
        if (st.a && !pv.a) pick = list[G.cursor[t]] || null;
        if (pick) G.pending[t] = pick.call;
      }
      call = G.pending[t];
    }
  } else G.pending[t] = 0;
  G.digit[t] = 0; G.prev[t] = { L, R, a: st.a };
  const mv = sim.phase === 'select' ? { x: 0, y: 0 } : st;
  return packInput({ x: mv.x, y: mv.y, a: st.a, b: st.b, c: st.c, d: st.d, call });
}
function tapField(cx, cy) {
  if (!G || !G.ready || G.paused || G.ended) return false;
  const sim = G.sim, t = sim.off;
  if (!G.myTeams.includes(t)) return false;
  const r = G.canvas.getBoundingClientRect();
  for (const hit of G.rend.hits) {
    const dx = cx - (r.left + hit.x), dy = cy - (r.top + hit.y);
    if (dx * dx + dy * dy <= hit.r * hit.r) { G.tapBtn[t]['abc'[hit.slot]] = true; return true; }
  }
  return false;
}

// ---------------------------------------------------------------- loop
function frame(now) {
  const my = G; if (!my) return;
  my.raf = requestAnimationFrame(frame);
  const dt = Math.min(100, now - my.last); my.last = now;
  const sim = my.sim;
  if (!my.paused && !my.ended && !my.stopped) {
    my.acc += dt;
    let n = 0, stalled = false;
    while (my.acc >= STEP && n < 5) {
      let ok;
      try { ok = stepOnce(); } catch (e) { fail(e); return; }
      if (!ok) { stalled = true; my.acc = Math.min(my.acc, STEP); break; }
      my.acc -= STEP; n++;
      // after the final whistle both machines simulate EXACTLY 150 more steps (the celebration), then stop together, so their final states are identical
      if (sim.over) { if (!my.over) my.over = 'finished'; my.postOver = (my.postOver | 0) + 1; if (my.postOver >= 150) { my.stopped = true; break; } }
    }
    if (my.net) {
      if (stalled) { if (!my.stallAt) my.stallAt = now; } else my.stallAt = 0;
      const wait = stalled && my.net.stalledMs && my.net.stalledMs() > 400;
      const txt = wait ? (my.net.stalledMs() > 4000 ? 'Connection is slow...' : 'Waiting for ' + my.peerName + '...') : '';
      if (my.stallEl.textContent !== txt) my.stallEl.textContent = txt;
      my.stallEl.hidden = !wait;
    }
  } else my.acc = 0;
  if (my.over === 'finished' && !my.finalShown && my.stopped) showFinal();
  if (my.keyHint && now - my.keyHintT > 9000) { my.keyHint.remove(); my.keyHint = null; }
  try { updateUI(); my.rend.draw(sim, now, { humans: my.humans.map((v, i) => !!v && (my.mode !== 'online' || i === my.slot)), showTargets: my.myTeams.includes(sim.off) && !my.paused }); } catch (e) { fail(e); }
}
function stepOnce() {
  const my = G, sim = my.sim;
  if (my.net) {
    const f = my.frame;
    if (my.mineFrame !== f) { my.mineVal = collect(my.slot); my.mineFrame = f; my.net.submit(f, my.mineVal); }
    const ins = my.net.get(f);
    if (!ins) return false;
    sim.step(ins); my.frame = f + 1;
    if (my.frame % 30 === 0) my.net.reportHash(my.frame, sim.hash());
  } else {
    sim.step([my.humans[0] ? collect(0) : 0, my.humans[1] ? collect(1) : 0]); my.frame++;
  }
  sounds();
  return true;
}
function fail(e) {
  console.error('[football] engine error', e);
  const my = G; if (!my || my.failed) return;
  my.failed = true; cancelAnimationFrame(my.raf);
  showMsg(my.el, 'Football engine error', [String(e && e.message || e), 'See the console for the stack trace.'], [['Main menu', () => app.go('main', {}, { stack: [] }), true]]);
}

// ---------------------------------------------------------------- HUD
function padContext(t) {
  const sim = G.sim, ph = sim.phase;
  if (ph === 'presnap') return t === sim.off ? 'snap' : 'wait';
  if (ph !== 'live') return 'none';
  const id = sim.ctl[t]; if (id < 0) return 'none';
  const P = sim.play, b = sim.ball;
  if (t === sim.off) {
    if (b.st === 'held' && b.holder === id) return id === P.qb && !P.thrown && (P.kind === 'pass' || (P.kind === 'trick' && P.fleaStage === 3)) ? 'qb' : 'carry';
    if (b.st === 'air') return 'catch';
    return 'none';
  }
  return 'def';
}
const LABELS = {
  snap: { a: ['SNAP', 'hike'], d: ['T.O.', 'time out'] }, wait: { d: ['T.O.', 'time out'] },
  qb: { a: ['1', 'throw'], b: ['2', 'throw'], c: ['3', 'throw'], d: ['FAKE', ''] },
  carry: { a: ['DIVE', ''], b: ['JUKE', ''], c: ['SPIN', ''] }, catch: { a: ['JUMP', ''] }, def: { a: ['TACKLE', ''], b: ['SWITCH', ''], c: ['SPRINT', ''] }, none: {},
};
const TIPS = {
  snap: ['Tap SNAP to start the play', 'Press J (A) to snap the ball'], wait: ['Get set: the other team snaps', 'Get set: the other team snaps'],
  qb: ['Tap a receiver, or A B C, to throw', 'Throw: J K L = receivers 1 2 3   I = pump fake'],
  carry: ['Stick runs. A dive, B juke, C spin', 'Run: WASD   J dive   K juke   L spin'], catch: ['A = jump for the ball', 'J = jump for the ball'],
  def: ['A tackle, B switch player, C sprint', 'J tackle   K switch player   L sprint'], none: ['', ''],
};
function updateUI() {
  const my = G, sim = my.sim;
  // pad labels
  if (my.pad) {
    const sel = sim.phase === 'select', ctx = sel ? 'none' : padContext(my.padTeam); my.padCtx = ctx; const sig = ctx + (sel ? 's' : '') + (my.paused ? 'p' : '') + sim.tm[my.padTeam].to;
    if (sig !== my.padSig) { my.padSig = sig; const l = { ...LABELS[ctx] }; if (l.d && l.d[0] === 'T.O.' && sim.tm[my.padTeam].to < 1) delete l.d; my.pad.setLabels({ a: l.a || null, b: l.b || null, c: l.c || null, d: l.d || null }); my.pad.root.classList.toggle('idle', ctx === 'none' || sel); }
  }
  // call panels
  for (const t of my.myTeams) {
    const p = my.panels[t]; if (!p) continue;
    const sel = sim.phase === 'select' && !my.paused;
    p.el.hidden = !sel; if (!sel) continue;
    const off = t === sim.off, list = choicesFor(t);
    p.setChoices(list, off ? 'off' : 'def');
    const locked = off ? sim.sel.offLock : sim.sel.defLock, picked = locked ? (off ? sim.sel.offCall : sim.sel.defCall) : my.pending[t];
    const who = my.myTeams.length > 1 ? 'P' + (t + 1) + ' ' : '';
    p.setTitle(who + (off ? 'OFFENSE' : 'DEFENSE'), rgbs(my.rend.teamCol[t]));
    const ord = ['1st', '2nd', '3rd', '4th'][sim.down - 1];
    const secs = Math.max(0, Math.ceil((sim.sel.max - sim.phaseT) / 60));
    const head = locked || picked ? 'play locked in' : off ? (sim.conv ? 'kick the extra point or go for two' : ord + ' & ' + (sim.fd === (sim.off === 0 ? 110 : 10) ? 'goal' : sim.ydsToGo) + ': call a play') : 'call your defense';
    p.setState({ locked, picked, cursor: my.cursor[t], secs, head });
  }
  my.callsEl.hidden = sim.phase !== 'select' || my.paused;
  // context tip
  const t = my.myTeams[0];
  let tip = '';
  if (t != null && !my.paused && !my.ended && sim.phase !== 'select' && my.myTeams.length === 1) { const c = padContext(t); tip = TIPS[c] ? TIPS[c][my.touch ? 0 : 1] : ''; }
  if (tip !== my.tipSig) { my.tipSig = tip; my.tipEl.textContent = tip; my.tipEl.hidden = !tip; }
}

// ---------------------------------------------------------------- sound
function say(key, prio) {
  const my = G, now = performance.now();
  if (now - my.saidAt < 1500 && prio <= my.saidPrio) return;
  my.saidAt = now; my.saidPrio = prio; app.sfx('announcer.' + key);
}
function sounds() {
  const my = G, sim = my.sim;
  for (const e of sim.eventsSince(my.evN)) {
    my.evN = e.n;
    switch (e.type) {
      case 'throw': app.sfx('throw'); break;
      case 'kick': app.sfx('whoosh'); break;
      case 'whiff': case 'juke': app.sfx('whoosh', { vol: 0.7 }); break;
      case 'tackle': app.sfx((e.n & 1) ? 'hitHeavy' : 'hitLight'); if (e.n % 3 === 0) say('tackle', 1); break;
      case 'catch': say('catch', 1); break;
      case 'deflect': say('passDefended', 2); break;
      case 'fumble': app.sfx('hitHeavy'); say('fumble', 3); break;
      case 'intercept': say('intercepted', 3); break;
      case 'sack': app.sfx('hitHeavy'); say('sacked', 3); break;
      case 'punt': say('punt', 2); break;
      case 'safety': say('safety', 4); app.sfx('cheer'); break;
      case 'quarter': case 'half': say('quarterOver', 2); break;
      case 'whistle': if (e.res === 'oob') say('outOfBounds', 1); else if (e.res === 'incomplete') say('incomplete', 1); else if (e.res === 'fg_good') { say('fieldGoalGood', 3); app.sfx('cheer'); } else if (e.res === 'fg_miss') say('fieldGoalMiss', 3); break;
      case 'score':
        if (e.pts >= 6) { say('touchdown', 5); app.sfx('cheer'); const id = sim.res && sim.res.id; const p = id != null && sim.players[id], vo = app.audio && app.audio.index && app.audio.index.voice; if (p && vo && vo[p.kid] && vo[p.kid].length) { try { app.audio.playVoice(p.kid, { vol: 0.9 }); } catch (err) { /* ignore */ } } const jg = p && app.audio && app.audio.index && app.audio.index.extra && app.audio.index.extra.touchdownByKid && app.audio.index.extra.touchdownByKid[p.kid]; if (jg) { try { app.audio.playSrc(jg, { category: 'music' }); } catch (err) { /* ignore */ } } }
        break;
      case 'popup': if (e.text === 'FIRST DOWN') say('firstDown', 2); else if (e.text === 'TURNOVER ON DOWNS') say('turnoverOnDowns', 3); break;
      case 'kickoff': app.sfx('crowd', { vol: 0.5 }); break;
      case 'gameover': app.sfx('cheer'); break;
      default: break;
    }
  }
}

// ---------------------------------------------------------------- RECORDING (records.js / profiles.js): one entry per human team, once per match id
const DIFF_LEVEL = { easy: 1, normal: 5, hard: 8 };
/** res: 'final' = judged from the score | 'f' = I gave up an online match. Smash-mode Football: team 0 is the profile in player slot P1, team 1 (two players on one device) is P2; online: the profile picked for online play. */
function recordFootball(res) {
  const my = G; if (!my || !my.sim) return [];
  const P = app.profiles; if (!P || typeof P.recordResult !== 'function' || P.stub) return [];
  const sim = my.sim, T = sim.tm, out = [];
  const online = my.mode === 'online';
  if (res !== 'f' && !sim.over) return [];
  for (const t of my.myTeams) {
    const pid = online ? (P.onlineProfileId && P.onlineProfileId()) : (P.getActive ? P.getActive(t) : null);
    if (!pid || pid === 'guest' || pid === 'cpu' || my.recorded[t]) continue;
    const mine = T[t], other = T[1 - t], st = mine.st || {};
    const r = res === 'f' ? 'f' : sim.winner < 0 ? 'd' : sim.winner === t ? 'w' : 'l';
    const id = online ? onlineMatchId({ game: 'football', lobbySeed: (my.online && my.online.seed) >>> 0, mid: 0, seed: my.cfgSeed >>> 0 }) : localMatchId({ game: 'football', startedAt: my.t0, salt: 't' + t });
    const m = {
      id, game: 'football', mode: online ? 'online' : my.humans[0] && my.humans[1] ? 'local' : 'cpu', res: r, durationSec: Math.round((my.frame || 0) / 60), cpuLevel: DIFF_LEVEL[my.diff] || 5,
      opp: online ? my.peerName : '', score: [mine.score | 0, other.score | 0], stage: '',
      fb: { tds: st.tds | 0, pass: st.pass | 0, rush: st.rush | 0, sacks: st.sacks | 0, ints: st.ints | 0, pointsFor: mine.score | 0, pointsAgainst: other.score | 0 },
    };
    const row = P.recordResult(pid, m);
    if (!row) continue;
    my.recorded[t] = true; out.push(row);
    if (!row.duplicate) {
      (row.newBadges || []).forEach(b => app.toast('Badge unlocked for ' + row.name + ': ' + b.name, 4200));
      (row.newTrophies || []).forEach(x => app.toast('Trophy for ' + row.name + ': ' + x.name, 4200));
      (row.callouts || []).forEach(c => app.toast(row.name + ': ' + calloutText(c), 4200));
    }
  }
  if (online) { try { const o = window.bysOnline, l = P.onlineLine && P.onlineLine(); if (o && o.setRecord && l) o.setRecord(l.w, l.l + l.f); } catch (e) { /* display only */ } }
  return out;
}

// ---------------------------------------------------------------- pause / final / online menus
function pause(on) {
  const my = G; if (!my || !my.ready || my.ended) return;
  if (my.net) { onlineMenu(on); return; }
  if (on === my.paused) return;
  my.paused = on;
  if (my.pad) my.pad.setVisible(!on);
  my.pauseBtn.hidden = on;
  if (on) {
    const sim = my.sim, item = (t, fn, def, cls) => h('div', { class: 'btn big' + (cls ? ' ' + cls : ''), 'data-nav': true, 'data-nav-default': def ? true : null, onclick: fn, text: t });
    my.pauseEl = h('div', { class: 'pause-ov' }, h('div', { class: 'pause-box fbg-pausebox' },
      h('h2', { text: 'Paused' }),
      h('div', { class: 'hint', style: { textAlign: 'center' }, text: sim.tm[0].name + ' ' + sim.tm[0].score + '  -  ' + sim.tm[1].score + ' ' + sim.tm[1].name + '   Q' + sim.qs }),
      item('Resume', () => pause(false), true, 'go'),
      item('Restart game', () => app.go('football-game', { ...my.params, seed: rnd32() }, { replace: true })),
      item('Change teams', () => app.go('football', {}, { stack: ['main'] })),
      app.touchMode() && app.canFullscreen && app.canFullscreen() ? item(app.isFullscreen() ? 'Exit full screen' : 'Full screen', () => { app.toggleFullscreen && app.toggleFullscreen(); }) : null,
      item('Quit to main menu', () => app.go('main', {}, { stack: [] }), false, 'danger'),
      h('div', { class: 'hint fbg-pk', text: my.solo ? 'WASD / arrows move.  J K L I = A B C D.  1-9 = play call.' : 'P1: WASD + J K L I.  P2: arrows + / ; \' ].  Plays: 1-9 and Numpad 1-9.' })));
    my.pauseEl.addEventListener('nav-back', e => { e.preventDefault(); pause(false); });
    my.el.append(my.pauseEl); app.nav.setEnabled(true); app.nav.ensureFocus(); app.sfx('uiSelect');
  } else {
    if (my.pauseEl) my.pauseEl.remove(); my.pauseEl = null;
    app.nav.setEnabled(false); my.keys.clear(); my.acc = 0; my.last = performance.now();
  }
}
function leaveOnline(why) {
  const my = G; if (!my) return;
  const on = my.online;
  if (why === 'forfeit' && my.over !== 'finished' && my.over !== 'dead') { try { recordFootball('f'); } catch (e) { console.error('[football] record', e); } }   // I gave up a running match: my own count (a desync / a lost connection is never recorded)
  cancelAnimationFrame(my.raf); my.ended = true;
  try { if (my.net) my.net.close(); } catch (e) { /* ignore */ }
  if (on && on.leave && why !== 'finished') on.leave(why);
  else if (on && on.finish && why === 'finished') on.finish({ frames: my.frame, hash: my.sim.hash(), winner: my.sim.winner, score: [my.sim.tm[0].score, my.sim.tm[1].score], slot: my.slot });
  else app.go(on ? 'lobby' : 'main', {}, { stack: on ? ['main'] : [] });
}
function onlineMenu(on) {
  const my = G; if (!my || !my.net || my.over === 'dead' || my.ended) return;
  on = on === undefined ? !my.menuEl : !!on;
  if (on === !!my.menuEl) return;
  if (!on) { my.menuEl.remove(); my.menuEl = null; app.nav.setEnabled(false); return; }
  let armed = false;
  const leave = h('div', { class: 'btn big danger', 'data-nav': true, text: 'Leave match (forfeit)', onclick: () => { if (!armed) { armed = true; leave.textContent = 'Tap again: you lose'; return; } leaveOnline('forfeit'); } });
  my.menuEl = h('div', { class: 'pause-ov' }, h('div', { class: 'pause-box fbg-pausebox' }, h('h2', { text: 'Online match' }), h('div', { class: 'hint', style: { textAlign: 'center' }, text: 'The game keeps running (there is no pause online).' }),
    h('div', { class: 'btn big go', 'data-nav': true, 'data-nav-default': true, text: 'Resume', onclick: () => onlineMenu(false) }), leave));
  my.menuEl.addEventListener('nav-back', e => { e.preventDefault(); onlineMenu(false); });
  my.el.append(my.menuEl); app.nav.setEnabled(true); app.nav.ensureFocus();
}
function onlineOver(kind, title, lines) {
  const my = G; if (!my || my.over === 'dead') return;
  my.over = 'dead'; my.ended = true;
  if (my.menuEl) { my.menuEl.remove(); my.menuEl = null; }
  if (my.pad) my.pad.setVisible(false);
  my.stallEl.hidden = true; my.pauseBtn.hidden = true; my.callsEl.hidden = true;
  showMsg(my.el, title, lines, [['Leave', () => leaveOnline(kind), true]]);
}
function showFinal() {
  const my = G, sim = my.sim; if (!my || my.finalShown) return;
  my.finalShown = true; my.ended = true; if (my.net) my.over = 'finished'; my.pauseBtn.hidden = true; my.callsEl.hidden = true; my.tipEl.hidden = true;
  if (my.pad) my.pad.setVisible(false);
  const win = sim.winner, T = sim.tm;
  let rec = [];
  try { rec = recordFootball('final'); } catch (e) { console.error('[football] record', e); }
  const recTxt = rec.length ? rec.map(r => (r.duplicate ? 'Already counted for ' : 'Recorded for ') + r.name + ' (' + ({ w: 'win', l: 'loss', d: 'tie', f: 'forfeit' }[r.res] || '') + ')' + (r.callouts && r.callouts.length ? ': ' + r.callouts.map(calloutText).join(', ') : '')).join('   ') : 'No profile in this match: not recorded (Guest and CPU are not).';
  const title = win < 0 ? 'TIE GAME' : (my.mode === 'cpu' && my.myTeams.length === 1 ? (my.myTeams.includes(win) ? 'YOU WIN!' : 'YOU LOSE') : T[win].name.toUpperCase() + ' WIN');
  const col = (t) => rgbs(my.rend.teamCol[t]);
  const row = (label, f) => h('tr', null, h('td', { text: f(0) }), h('th', { text: label }), h('td', { text: f(1) }));
  const st = (t) => T[t].st;
  const btns = my.net
    ? [h('div', { class: 'btn big go', 'data-nav': true, 'data-nav-default': true, text: 'DONE', onclick: () => leaveOnline('finished') })]
    : [h('div', { class: 'btn big go', 'data-nav': true, 'data-nav-default': true, text: 'REMATCH', onclick: () => app.go('football-game', { ...my.params, seed: rnd32() }, { replace: true }) }),
      h('div', { class: 'btn big', 'data-nav': true, text: 'CHANGE TEAMS', onclick: () => app.go('football', {}, { stack: ['main'] }) }),
      h('div', { class: 'btn big', 'data-nav': true, text: 'MAIN MENU', onclick: () => app.go('main', {}, { stack: [] }) })];
  my.finalEl = h('div', { class: 'fbg-final' }, h('div', { class: 'fbg-fbox' },
    h('h1', { text: title }),
    h('div', { class: 'fbg-score' },
      h('div', { class: 'tm', style: { borderColor: col(0) } }, h('b', { text: T[0].name }), h('span', { text: String(T[0].score) })),
      h('div', { class: 'tm', style: { borderColor: col(1) } }, h('b', { text: T[1].name }), h('span', { text: String(T[1].score) }))),
    h('div', { class: 'hint', style: { textAlign: 'center' }, text: recTxt }),
    h('table', { class: 'fbg-stats' },
      row('Touchdowns', t => st(t).tds), row('Pass yds', t => st(t).pass + '  (' + st(t).comp + '/' + st(t).att + ')'), row('Rush yds', t => st(t).rush), row('First downs', t => st(t).fd),
      row('Sacks', t => st(t).sacks), row('Interceptions', t => st(t).ints), row('Fumbles', t => st(t).fum)),
    h('div', { class: 'fbg-btns' }, ...btns)));
  my.el.append(my.finalEl); app.nav.setEnabled(true); app.nav.ensureFocus();
}
