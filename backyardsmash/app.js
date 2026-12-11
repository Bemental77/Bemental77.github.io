// app.js — Backyard Kids Smash app shell (SHELL agent). Creates window.app (see CONTRACT.md "Shell API").
import { Nav } from './menus/nav.js';

const BASE = new URL('.', import.meta.url).href;
const SETTINGS_KEY = 'bys.settings.v1';
// tapJump: gamepads + touch only - flicking the stick up jumps (config.tapJump -> engine). Keyboards always use the jump key.
// DEFAULT OFF since settingsV 2: with it on, stick-up + A is a jump + aerial instead of an up tilt / up smash and up-B flicks eat the double jump (every pad has Y/X and the touch pad has a JUMP button).
// masterVol = the Master slider position (0.7 = the loudness the game had before the slider existed, see engine/audio.js masterGain). muted is a separate flag: muting never moves a slider.
const DEFAULT_SETTINGS = { masterVol: 0.7, musicVol: 0.6, sfxVol: 0.8, voiceVol: 0.8, stocks: 3, time: null, cpuLevel: 5, tapJump: false, settingsV: 2, touchUI: 'auto', touchSize: 1, muted: false };
const AUDIO_KEYS = ['masterVol', 'musicVol', 'sfxVol', 'voiceVol'];
const ASSET_FILES = ['kids', 'colors', 'stages', 'ui', 'audio'];

// ---------------------------------------------------------------- tiny DOM helper
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) { if (c == null || c === false) continue; el.append(c.nodeType ? c : document.createTextNode(String(c))); }
  // stepper arrows are the ISO yellow triangles (matchup-res image1522/1523), not typed < > characters (style.css .iso-tri)
  if (attrs && (attrs.text === '<' || attrs.text === '>') && /\b(ar|btn)\b/.test(attrs.class || '')) { el.textContent = ''; el.dataset.dir = attrs.text === '<' ? 'l' : 'r'; el.classList.add('iso-tri'); if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', attrs.text === '<' ? 'Previous' : 'Next'); }
  return el;
}

// ---------------------------------------------------------------- fallbacks (used only until the real modules exist)
class StubAudio {
  constructor() { this.stub = true; this.vol = { master: 0.7, music: 0.6, sfx: 0.8, voice: 0.8 }; this.muted = false; }
  unlock() {} playSfx() {} playSrc() {} playVoice() {} playMusic() {} stopMusic() {} preload() {}
  setVolume(k, v) { this.vol[k] = v; }
  setMuted(m) { this.muted = !!m; }
}
class StubProfiles {
  constructor() { this.stub = true; }
  list() { return []; }
  recordMatch() { return null; }
}
const KB = {
  kb0: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', atk: 'KeyJ', spc: 'KeyK', shield: 'KeyL', grab: 'KeyU', taunt: 'KeyI', jump: 'Space', start: 'Enter' },
  kb1: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', atk: 'Comma', spc: 'Period', shield: 'Slash', grab: 'Semicolon', taunt: 'Quote', jump: 'ShiftRight', start: 'Backspace' },
};
const KB_LABELS = {
  kb0: { move: 'W A S D', atk: 'J', spc: 'K', shield: 'L', grab: 'U', taunt: 'I', jump: 'Space', start: 'Enter' },
  kb1: { move: 'Arrow keys', atk: ',', spc: '.', shield: '/', grab: ';', taunt: "'", jump: 'Right Shift', start: 'Backspace' },
};
const PAD_LABELS = { move: 'Left stick / D-pad', smash: 'Right stick', atk: 'A', spc: 'B / X', jump: 'Y', shield: 'LB / LT', grab: 'RB / RT', taunt: 'Back/Select', start: 'Start' };
class MiniInput {
  constructor() {
    this.mini = true; this.keys = new Set(); this.cbs = [];
    addEventListener('keydown', e => {
      if (!e.repeat) { for (const id in KB) for (const a in KB[id]) if (KB[id][a] === e.code) this.cbs.forEach(cb => cb(id, a)); }
      this.keys.add(e.code);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    this._pb = {};
  }
  poll() {
    const out = {}, k = c => this.keys.has(c);
    for (const id in KB) {
      const m = KB[id];
      const o = { x: (k(m.right) ? 1 : 0) - (k(m.left) ? 1 : 0), y: (k(m.down) ? 1 : 0) - (k(m.up) ? 1 : 0), cx: 0, cy: 0,
        atk: k(m.atk), spc: k(m.spc), jump: k(m.jump), shield: k(m.shield), grab: k(m.grab), taunt: k(m.taunt), start: k(m.start),
        up: k(m.up), down: k(m.down), left: k(m.left), right: k(m.right) };
      o.confirm = o.atk; o.back = o.spc; out[id] = o;
    }
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (let i = 0; i < 4; i++) {
      const p = pads[i]; if (!p) continue;
      const b = n => !!(p.buttons[n] && (p.buttons[n].pressed || p.buttons[n].value > 0.5));
      const ax = p.axes[0] || 0, ay = p.axes[1] || 0, cx = p.axes[2] || 0, cy = p.axes[3] || 0;
      let x = Math.abs(ax) > 0.28 ? ax : 0, y = Math.abs(ay) > 0.28 ? ay : 0;
      if (b(14)) x = -1; if (b(15)) x = 1; if (b(12)) y = -1; if (b(13)) y = 1;
      const o = { x, y, cx: Math.abs(cx) > 0.5 ? cx : 0, cy: Math.abs(cy) > 0.5 ? cy : 0, atk: b(0), spc: b(1) || b(2), jump: b(3), shield: b(4) || b(6), grab: b(5) || b(7), taunt: b(8), start: b(9),
        up: y < -0.5, down: y > 0.5, left: x < -0.5, right: x > 0.5 };
      o.confirm = o.atk; o.back = b(1);
      out['pad' + i] = o;
      const pb = this._pb[i] || (this._pb[i] = []);
      p.buttons.forEach((bt, n) => { const on = !!(bt.pressed || bt.value > 0.5); if (on && !pb[n] && n !== 12 && n !== 13 && n !== 14 && n !== 15) this.cbs.forEach(cb => cb('pad' + i, 'btn' + n)); pb[n] = on; });
    }
    return out;
  }
  connected() { const l = ['kb0', 'kb1']; const pads = navigator.getGamepads ? navigator.getGamepads() : []; for (let i = 0; i < 4; i++) if (pads[i]) l.push('pad' + i); return l; }
  onAnyButton(cb) { this.cbs.push(cb); return () => { this.cbs = this.cbs.filter(f => f !== cb); }; }
  rumble(padId, strength = 0.5, ms = 150) {
    const p = (navigator.getGamepads() || [])[+String(padId).replace('pad', '')];
    try { p?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength }); } catch (e) { /* ignore */ }
  }
  labels(id) { return String(id).startsWith('kb') ? { ...KB_LABELS[id] } : { ...PAD_LABELS }; }
}

// ---------------------------------------------------------------- the app object
const listeners = {};
const screens = {};
const app = {
  base: BASE,
  assets: { kids: null, colors: null, stages: null, ui: null, audio: null },
  assetState: {},           // name -> { ok, status, error }
  missing: new Set(),       // asset paths that failed to load (images etc.)
  mods: {},                 // optional module namespaces: audio, input, ai, sprites, battle, profiles, profilesScreen, ...
  modState: {},             // path -> 'ok' | 'missing' | 'error: ...'
  settings: null,
  audio: new StubAudio(),
  input: null,
  profiles: new StubProfiles(),
  lobby: null,
  nav: Nav,
  h,
  screens,

  // ---- events
  on(evt, fn) { (listeners[evt] || (listeners[evt] = new Set())).add(fn); return () => listeners[evt].delete(fn); },
  emit(evt, ...a) { (listeners[evt] || []).forEach(fn => { try { fn(...a); } catch (e) { console.error(e); } }); },

  // ---- assets
  url(rel) { return rel ? new URL('assets/' + String(rel).replace(/^\/+/, ''), BASE).href : ''; },
  /** ui.json lookup: key may be top-level or inside panels/buttons/icons/backgrounds; value may be string|{src}|array. Returns {src,w,h}|null */
  ui(key) {
    const ui = app.assets.ui; if (!ui) return null;
    let v = ui[key];
    for (const grp of ['panels', 'buttons', 'icons', 'backgrounds']) if (v == null && ui[grp] && ui[grp][key] != null) v = ui[grp][key];
    if (Array.isArray(v)) v = v[0];
    if (!v) return null;
    return typeof v === 'string' ? { src: v } : v;
  },
  uiAll(group) { const g = app.assets.ui && app.assets.ui[group]; if (!g) return []; return (Array.isArray(g) ? g : Object.values(g)).map(v => typeof v === 'string' ? { src: v } : v).filter(v => v && v.src); },
  async loadAsset(name) {
    try {
      const r = await fetch(app.url(name + '.json'), { cache: 'no-store' });
      if (!r.ok) { app.assetState[name] = { ok: false, error: 'HTTP ' + r.status }; return false; }
      const j = await r.json();
      const changed = JSON.stringify(app.assets[name]) !== JSON.stringify(j);
      app.assets[name] = j; app.assetState[name] = { ok: true };
      return changed;
    } catch (e) { app.assetState[name] = { ok: false, error: String(e.message || e) }; return false; }
  },
  async loadAssets(only) {
    const names = only || ASSET_FILES;
    const res = await Promise.all(names.map(n => app.loadAsset(n)));
    if (res.some(Boolean)) { app.indexAssets(); app.emit('assets'); }
    return res;
  },
  indexAssets() {
    const k = app.assets.kids;
    app.kidById = {};
    if (k && Array.isArray(k.kids)) for (const kid of k.kids) app.kidById[kid.id] = kid;
    app.applyBackground();
    try { if (app.audio && app.audio.setIndex && app.assets.audio && app.audio._shellIndex !== app.assets.audio) { app.audio.setIndex(app.assets.audio); app.audio._shellIndex = app.assets.audio; } } catch (e) { /* ignore */ }
  },
  kidList() { const k = app.assets.kids; return k && Array.isArray(k.kids) ? k.kids : []; },
  kid(id) { return app.kidById ? app.kidById[id] || null : null; },
  kidName(kid) { if (!kid) return '?'; return kid.name || kid.label || kid.id; },
  stageList() { const s = app.assets.stages; return s && Array.isArray(s.stages) ? s.stages : []; },
  colorSets(kidId) {
    const c = app.assets.colors && app.assets.colors.kids && app.assets.colors.kids[kidId];
    if (!c) return [];
    return [c.default || { name: 'Default', rgb: null }, ...(c.sets || [])];
  },
  /** <img> that turns into a visible "asset missing: path" box on error. */
  imgEl(rel, opts = {}) {
    if (!rel) return h('div', { class: 'img-missing ' + (opts.cls || ''), text: 'asset missing: (none)' });
    const img = new Image();
    img.className = opts.cls || ''; img.alt = opts.alt || ''; img.draggable = false;
    if (opts.title) img.title = opts.title;
    img.onerror = () => {
      app.missing.add(rel); app.emit('missing');
      const d = h('div', { class: 'img-missing ' + (opts.cls || ''), title: 'asset missing: ' + rel }, h('span', { text: opts.short || 'asset missing:' }), h('small', { text: rel }));
      img.replaceWith(d);
    };
    img.src = app.url(rel);
    return img;
  },
  applyBackground() {
    const b = app.ui('footballPattern') || app.ui('menu') || app.ui('menuBg') || app.ui('title_bg') || app.uiAll('backgrounds')[0] || app.uiAll('menuBg')[0];
    document.documentElement.style.setProperty('--menu-bg', b && b.src ? `url("${app.url(b.src)}")` : 'none');
  },

  // ---- optional modules (never crash if another agent's file is not there yet)
  async softImport(rel, key) {
    const url = new URL(rel, BASE).href;
    try {
      const head = await fetch(url, { method: 'HEAD', cache: 'no-store' });
      if (!head.ok) { app.modState[rel] = 'missing'; return null; }
    } catch (e) { app.modState[rel] = 'missing'; return null; }
    try {
      app._tries = (app._tries || 0) + 1;
      const m = await import(app.modState[rel] && app.modState[rel].startsWith('error') ? url + '?r=' + app._tries : url);
      app.modState[rel] = 'ok'; if (key) app.mods[key] = m;
      return m;
    } catch (e) {
      app.modState[rel] = 'error: ' + (e.message || e); console.error('[shell] module', rel, e);
      return null;
    }
  },
  async loadModules() {
    const want = [
      ['engine/audio.js', 'audio'], ['engine/input.js', 'input'], ['engine/sprites.js', 'sprites'], ['engine/stagedata.js', 'stagedata'], ['engine/stagedraw.js', 'stagedraw'], ['engine/battle.js', 'battle'], ['profiles.js', 'profiles'],
      ['menus/profiles.js', 'profilesScreen'], ['menus/profile-edit.js', 'profileEdit'], ['menus/testlab.js', 'testlab'],
    ];
    let changed = false;
    for (const [rel, key] of want) {
      if (app.mods[key]) continue;
      const m = await app.softImport(rel, key);
      if (m) { changed = true; app.adoptModule(key, m); }
    }
    if (changed) app.emit('modules');
    return changed;
  },
  adoptModule(key, m) {
    try {
      if (key === 'audio') {
        const C = m.AudioManager || m.default;
        if (typeof C === 'function') { const a = new C(app.assets.audio); app.audio = a; app.applyVolumes(); }
      } else if (key === 'input') {
        const C = m.InputManager || m.default;
        if (typeof C === 'function') { app.input = new C(); try { app.input.touchAvailable = app.touchMode(); } catch (e) { /* ignore */ } }
      } else if (key === 'profiles') {
        const P = m.profiles || m.store || m.default || m;
        const inst = typeof P === 'function' ? new P() : (typeof m.createProfiles === 'function' ? m.createProfiles() : P);
        app.profiles = inst; window.profilesModule = m;
      } else if (m && typeof m.register === 'function') { m.register(app); }
      else if (m && typeof m.default === 'function' && ['profilesScreen', 'profileEdit', 'testlab'].includes(key)) { m.default(app); }
    } catch (e) { app.modState[key] = 'error adopting: ' + e.message; console.error('[shell] adopt', key, e); }
  },
  // Picks up assets / modules that appear while the page is open. It stops when
  // everything is loaded, or after POLL_IDLE_LIMIT rounds in which nothing new
  // arrived (so a build without assets does not re-request 404s forever).
  // The "Re-check assets" button on the main menu still re-checks on demand.
  startPolling() {
    if (app._poll) return;
    const want = ['audio', 'input', 'sprites', 'stagedata', 'stagedraw', 'battle', 'profiles', 'profilesScreen', 'profileEdit', 'testlab'];
    const POLL_IDLE_LIMIT = 5;
    let idle = 0, busy = false;
    app._poll = setInterval(async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const missA = ASSET_FILES.filter(n => !app.assets[n]);
        const missM = want.filter(k => !app.mods[k]);
        if (!missA.length && !missM.length) { app.stopPolling(); return; }
        if (missA.length) await app.loadAssets(missA);
        if (missM.length) await app.loadModules();
        const left = ASSET_FILES.filter(n => !app.assets[n]).length + want.filter(k => !app.mods[k]).length;
        idle = left < missA.length + missM.length ? 0 : idle + 1;
        app.emit('status');
        if (idle >= POLL_IDLE_LIMIT) app.stopPolling();
      } finally { busy = false; }
    }, 4000);
  },
  stopPolling() { if (app._poll) { clearInterval(app._poll); app._poll = null; } },

  // ---- settings
  loadSettings() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch (e) { s = {}; }
    app.settings = { ...DEFAULT_SETTINGS, ...s };
    delete app.settings.items;  // items are not built: drop the old saved flag
    // one-time migration (settingsV 2): older saves had tap-jump ON by default, which broke up-tilt / up-smash on pad + touch; turn it off once (it can be switched back on in Options)
    if (!(s.settingsV >= 2)) { app.settings.tapJump = false; app.settings.settingsV = 2; try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(app.settings)); } catch (e) { /* ignore */ } }
    app.settings.tapJump = app.settings.tapJump === true;
    if (!['auto', 'on', 'off'].includes(app.settings.touchUI)) app.settings.touchUI = 'auto';
    app.settings.muted = app.settings.muted === true;
    for (const k of AUDIO_KEYS) { const v = app.settings[k]; app.settings[k] = typeof v === 'number' && isFinite(v) ? Math.round(Math.max(0, Math.min(1, v)) * 100) / 100 : DEFAULT_SETTINGS[k]; }
    if (!(app.settings.touchSize >= 0.7 && app.settings.touchSize <= 1.6)) app.settings.touchSize = 1;
    // another tab changed the volume / mute: follow it (the object is updated IN PLACE, screens keep their reference), so every open tab shows and plays the same level
    if (!app._storageHooked && typeof addEventListener === 'function') {
      app._storageHooked = true;
      addEventListener('storage', e => {
        if (e.key !== SETTINGS_KEY && e.key !== null) return;
        let j = {}; try { j = JSON.parse(e.newValue || localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch (err) { return; }
        const s = app.settings; if (!s) return;
        for (const k of AUDIO_KEYS) if (typeof j[k] === 'number' && isFinite(j[k])) s[k] = Math.round(Math.max(0, Math.min(1, j[k])) * 100) / 100;
        if (typeof j.muted === 'boolean') s.muted = j.muted;
        app.applyVolumes();
      });
    }
    return app.settings;
  },
  saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(app.settings)); } catch (e) { /* ignore */ } app.applyVolumes(); },
  applyVolumes() {
    const s = app.settings; if (!s) return;
    // master = the slider position; mute is its own flag (the audio engine ramps the master gain to 0 and back), so muting never overwrites the slider
    try { app.audio.setVolume('master', s.masterVol); if (app.audio.setMuted) app.audio.setMuted(s.muted); } catch (e) { /* ignore */ }
    try { app.audio.setVolume('music', s.musicVol); app.audio.setVolume('sfx', s.sfxVol); app.audio.setVolume('voice', s.voiceVol); } catch (e) { /* ignore */ }
    app.emit('volume');
  },
  sfx(key, opts) { try { app.audio.playSfx(key, opts); } catch (e) { /* ignore */ } },
  music(key, opts) { try { if (app._music !== key) { app._music = key; app.audio.playMusic(key, { loop: true, fade: 300, ...opts }); } } catch (e) { /* ignore */ } },

  // ---- screens
  registerScreen(id, def) { screens[id] = { id, ...def }; return def; },
  current: null,
  history: [],
  go(id, params = {}, opts = {}) {
    const prev = app.current;
    if (prev) { try { prev.def.unmount && prev.def.unmount(); } catch (e) { console.error('[shell] unmount', prev.id, e); } Nav.unmount(); }
    const rootEl = document.getElementById('screen-root');
    rootEl.replaceChildren();
    let def = screens[id];
    if (!def) def = app.placeholderScreen(id);
    if (opts.stack) app.history = opts.stack.map(s => ({ id: s, params: {} }));
    else if (prev && !opts.noPush && !opts.replace && !prev.def.noHistory && prev.id !== id) app.history.push({ id: prev.id, params: prev.params });
    if (app.history.length > 20) app.history.shift();
    const el = h('div', { class: 'screen screen-' + id, id: 'screen-' + id });
    rootEl.append(el);
    app.current = { id, def, params, el };
    document.body.dataset.screen = id;
    document.title = (def.title ? def.title + ' - ' : '') + 'Backyard Kids Smash';
    try {
      const r = def.mount(el, params || {});
      if (r && r.catch) r.catch(e => app.screenError(el, id, e));
    } catch (e) { app.screenError(el, id, e); }
    Nav.mount(el, { enabled: def.nav !== false });
    app.emit('screen', id);
    try { if (prev) app.announce((def.title || id) + (def.title ? '' : ' screen')); } catch (e) { /* ignore */ }
  },
  back() {
    const c = app.current; if (!c) return;
    try { if (c.def.onBack && c.def.onBack() === true) return; } catch (e) { console.error(e); }
    if (c.def.backTo) { app.go(c.def.backTo, {}, { noPush: true }); return; }
    const prev = app.history.pop();
    if (prev) { app.go(prev.id, prev.params, { noPush: true }); return; }
    if (c.id === 'title') return;
    app.go(c.id === 'main' ? 'title' : 'main', {}, { noPush: true });
  },
  screenError(el, id, e) {
    console.error('[shell] screen', id, e);
    el.append(h('div', { class: 'panel err' }, h('h2', { text: 'Screen "' + id + '" crashed' }), h('pre', { text: String(e && e.stack || e) }),
      h('div', { class: 'btn', 'data-nav': true, onclick: () => app.go('main', {}, { stack: [] }), text: 'Main menu' })));
  },
  placeholderScreen(id) {
    const file = { profiles: 'menus/profiles.js', 'profile-edit': 'menus/profile-edit.js', testlab: 'menus/testlab.js' }[id];
    return { id, title: id, backTo: 'main', mount(el) {
      el.append(h('div', { class: 'panel' }, h('h1', { text: id }), h('p', { class: 'warn', text: 'Screen not ready: ' + (file ? file + ' has not been written/loaded yet (' + (app.modState[file] || 'not checked') + ').' : 'no screen registered with id "' + id + '".') }),
        h('div', { class: 'btn', 'data-nav': true, 'data-nav-default': true, text: 'Back', onclick: () => app.back() })));
      const off = app.on('modules', () => { if (screens[id]) { off(); app.go(id, {}, { replace: true }); } });
      this._off = off;
    }, unmount() { this._off && this._off(); } };
  },

  // ---- matches
  /** true for a platform-fighter Stage (engine/stagedata.js shape), false for an old stages.json entry / {id} stub / nothing */
  isEngineStage(st) { return !!(st && Array.isArray(st.solids) && Array.isArray(st.plats) && st.blast); },
  /** engine/stagedata.js namespace (STAGES, getStage, ...) or null if it cannot be loaded */
  async stageData() {
    const m = app.mods.stagedata || await app.softImport('engine/stagedata.js', 'stagedata');
    return m && Array.isArray(m.STAGES) && m.STAGES.length ? m : null;
  },
  /** Any stage-ish value -> a real engine Stage from STAGES: a Stage is returned as is, an {id} is looked up, anything else (Test Lab hands over stages.json entries) gets a random STAGES entry. null if stagedata.js is not available. */
  async resolveStage(stage) {
    const m = await app.stageData();
    if (!m) return null;
    if (app.isEngineStage(stage)) return stage;
    const byId = stage && stage.id && typeof m.getStage === 'function' ? m.getStage(stage.id) : null;
    return byId || m.STAGES[Math.floor(Math.random() * m.STAGES.length)];
  },
  /** config.tapJump for the current Options. The engine reads config.tapJump (when not null) as an override for EVERY controller, so a plain `true` would also turn on stick-up-to-jump for keyboards (W / Up arrow would jump). So: Off -> false (nobody), On -> undefined = the engine default (gamepads on, keyboards off). */
  tapJumpConfig() { return app.settings && app.settings.tapJump === false ? false : undefined; },
  /** Starts a match. config.stage is normalised to an engine Stage (so every caller - stage select, Test Lab quick fight, rematch - is valid); config.tapJump follows the current Options and items is forced off. */
  startMatch(config) {
    const run = cfg => {
      const c = { ...cfg, items: false, tapJump: app.tapJumpConfig() };
      app.lastConfig = c;
      if (app.touchMode() && app.canFullscreen && app.canFullscreen() && !app.isFullscreen()) app.enterFullscreen();
      app.go('battle', { config: c });
    };
    if (app.isEngineStage(config.stage)) { run(config); return; }
    app.resolveStage(config.stage).then(st => run(st ? { ...config, stage: st } : config), e => { console.error('[shell] resolveStage', e); run(config); });
  },

  // ---- toast
  /** screen-reader announcement (aria-live=polite region, created on first use); also used by the YES/NO dialog, About pages, the Controls panel, forfeit */
  announce(text) {
    let r = document.getElementById('live-region');
    if (!r) { r = h('div', { id: 'live-region', class: 'sr-only', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }); document.body.append(r); }
    r.textContent = ''; setTimeout(() => { r.textContent = String(text || ''); }, 30);
  },
  /** boot progress: the text under the Loading line (main.js shows it; the Retry button appears on a failure) */
  bootStatus(text) { const e = document.getElementById('boot-status'); if (e) e.textContent = text; app.bootText = text; },
  toast(text, ms = 2400) {
    const t = h('div', { class: 'toast', text });
    document.getElementById('toasts').append(t);
    setTimeout(() => t.classList.add('out'), ms); setTimeout(() => t.remove(), ms + 400);
  },

  // ---- helpers
  toggleFullscreen() { // replaced by mobile.js at boot; this fallback only runs if that file failed to load
    try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch (e) { /* ignore */ }
  },
  touchMode() { return false; },
  /** the controller a single human uses when they did not pick one: the touch screen on a touch device, else a connected gamepad, else Keyboard 1 */
  defaultCtrl() {
    if (app.touchMode()) return 'touch0';
    try { const p = (app.input.connected() || []).find(c => /^pad/.test(c)); if (p) return p; } catch (e) { /* ignore */ }
    return 'kb0';
  },
  keepAwake() {},
  /** all four slot colours (P1..P4) */
  slotColors: ['#fc0000', '#7c7cfc', '#f8f000', '#00a700'],  // ISO: kick.png red, run.png blue, arrowRightYellow yellow, leagueStandings green
  ctrlName(id) {
    if (!id) return '-';
    if (id === 'cpu') return 'CPU';
    if (id === 'touch0') return 'Touch screen';
    if (id === 'kb0') return 'Keyboard 1 (WASD)';
    if (id === 'kb1') return 'Keyboard 2 (Arrows)';
    if (/^pad\d$/.test(id)) return 'Gamepad ' + (+id.slice(3) + 1);
    return id;
  },
  async boot() {
    app.bootStatus('Loading settings...');
    app.loadSettings();
    window.app = app;
    if (!app.input) app.input = new MiniInput();   // (a Retry after a failed boot runs boot() again)
    app.bootStatus('Loading kids, stages and sounds (' + ASSET_FILES.length + ' files)...');
    await app.loadAssets();
    app.indexAssets();
    // the kids list is the one thing no screen can work without: say so now (main.js shows a Retry button) instead of opening a menu with nothing in it
    if (!app.assets.kids) { const st = app.assetState.kids || {}; throw new Error('kids.json could not be loaded (' + (st.error || 'unknown error') + '). Check your connection.'); }
    app.bootStatus('Loading the game engine...');
    await app.loadModules();
    app.bootStatus('Starting...');
    // profiles.css belongs to the PROFILES/LAB agent; add it if it exists
    try { const r = await fetch(new URL('profiles.css', BASE), { method: 'HEAD' }); if (r.ok) { const pv = window.__bysVer && window.__bysVer.files && window.__bysVer.files['profiles.css']; document.head.append(h('link', { rel: 'stylesheet', href: 'profiles.css' + (pv ? '?v=' + pv : '') })); } } catch (e) { /* ignore */ }
    app.applyVolumes();
    try { (await import('./mobile.js')).initMobile(app); } catch (e) { console.error('[shell] mobile.js', e); }
    const unlock = () => { try { app.audio.unlock(); } catch (e) { /* ignore */ } if (app.current && app.current.id) app.emit('unlock'); };
    ['pointerdown', 'touchend', 'click', 'keydown'].forEach(ev => addEventListener(ev, unlock, { once: false, capture: true }));
    app.startPolling();
    return app;
  },
};
window.app = app;
export { app, MiniInput };
export default app;
