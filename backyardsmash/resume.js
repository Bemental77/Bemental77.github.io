// resume.js — SAVE AND RESUME for Backyard Kids Smash (JOB D). Mirrors pokemonarena/js/battle_resume.js.
//
// MID-MATCH RESUME. The sim is a deterministic function of (config incl. its seed, the human inputs of every step) — see engine/battle.js "save / resume".
// While a match runs, menus/battle.js has the engine log the humans' inputs (run-length coded) and calls Resume.attach(): once a second, and when the page is
// hidden / unloaded, the config + that log + battle.hash() of the state it led to are written to localStorage 'bys.resume.v1'. After a reload, the Continue
// screen offers "Resume match": a fresh Battle is built from the saved config, the log is replayed into it at full speed (silent), and ONLY if the hash, the
// tick and every fighter's position / damage / stocks equal the saved ones is the match handed back (paused, so you can get ready). Any doubt (the game was
// updated, the save is damaged, a different hash) discards the record and says so. Quitting, finishing or restarting a match clears it.
// ONLINE matches cannot resume (the other player's game and the connection die with the reload): the offer screen says so.
//
// Also here: Continue (Adventure / Classic at the saved chapter, the last VS setup), app.yesNo() (YES / NO dialog used by Forfeit), the 'resume' screen.
import { app, h } from './app.js';
import { Nav } from './menus/nav.js';

const KEY = 'bys.resume.v1', LAST = 'bys.lastmatch.v1', TAB = 'bys.resume.tab', ONLINE = 'bys.resume.online';
const MAX_BYTES = 1500000, MAX_FRAMES = 60 * 60 * 40;
const mem = {};
const ls = (() => { try { const t = '__bys_probe'; localStorage.setItem(t, '1'); localStorage.removeItem(t); return localStorage; } catch (e) { return null; } })();
const ss = (() => { try { const t = '__bys_probe'; sessionStorage.setItem(t, '1'); sessionStorage.removeItem(t); return sessionStorage; } catch (e) { return null; } })();
const get = (st, k) => { try { return st ? st.getItem(k) : (mem[k] || null); } catch (e) { return null; } };
const put = (st, k, v) => { try { if (st) st.setItem(k, v); else mem[k] = v; return true; } catch (e) { return false; } };
const del = (st, k) => { try { if (st) st.removeItem(k); else delete mem[k]; } catch (e) { /* ignore */ } };
export const storageOk = () => !!ls;

const isUInt = (v) => Number.isInteger(v) && v >= 0;
const finite = (v) => typeof v === 'number' && isFinite(v);
/** a saved record is only used when it is exactly the shape this build writes */
export function validRecord(r) {
  if (!r || typeof r !== 'object' || r.v !== 1 || !r.config || !r.snap) return false;
  const c = r.config, s = r.snap;
  if (!Array.isArray(c.players) || c.players.length < 2 || c.players.length > 4) return false;
  if (!c.players.every((p) => p && typeof p.kidId === 'string' && typeof p.controller === 'string' && (p.slot | 0) >= 0)) return false;
  if (!c.stage || typeof c.stage.id !== 'string' || c.seed !== s.seed || !Number.isInteger(s.seed)) return false;
  if (!isUInt(s.frames) || s.frames > MAX_FRAMES || !isUInt(s.hash) || !isUInt(s.t) || !Array.isArray(s.log) || s.log.length > 200000 || !Array.isArray(s.fighters)) return false;
  for (const e of s.log) {
    if (!Array.isArray(e) || !isUInt(e[0]) || e[0] > s.frames) return false;
    if (e.length === 2) { if (!isUInt(e[1])) return false; } else if (e.length !== 7 || !isUInt(e[1]) || !e.slice(2).every(finite) || !isUInt(e[6])) return false;
  }
  return true;
}
const clone = (o) => JSON.parse(JSON.stringify(o));
/** the config as JSON: the stage is saved by id, anything live (net, callbacks) is dropped */
export function serialConfig(cfg, seed) {
  const c = { ...cfg }; delete c.net; delete c.online; delete c.link; delete c.localSlot; delete c.onEvent;
  c.stage = cfg.stage ? { id: cfg.stage.id } : undefined;
  const o = JSON.parse(JSON.stringify(c));
  if (seed != null) o.seed = seed | 0;
  return o;
}
const navType = () => { try { const n = performance.getEntriesByType('navigation')[0]; return n ? n.type : (performance.navigation && performance.navigation.type === 1 ? 'reload' : 'navigate'); } catch (e) { return 'navigate'; } };

const fmtWhen = (t) => { const d = new Date(t), now = new Date(); const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === now.toDateString() ? 'today ' + hm : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + hm; };
const fmtClock = (ticks) => { const s = Math.floor(ticks / 60); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const kidLabel = (id) => { const k = app.kid && app.kid(id); return k ? app.kidName(k) : id; };
export function describeRecord(rec) {
  const c = rec.config, s = rec.snap;
  const st = c.stage && c.stage.id;
  let stageName = st; try { const m = app.mods.stagedata; const g = m && m.getStage && m.getStage(st); if (g && g.name) stageName = g.name; } catch (e) { /* ignore */ }
  const fighters = (s.fighters || []).map((f) => {
    const p = c.players.find((x) => x.slot === f.slot) || {};
    return { slot: f.slot, name: kidLabel(f.kidId), human: p.controller !== 'cpu', stocks: Math.max(0, f.stocks), pct: f.pct, out: f.out };
  });
  return { stageName, clock: fmtClock(s.t), state: s.state, fighters, story: c.story ? (rec.run ? (rec.run.mode === 'classic' ? 'Classic round ' : 'Adventure chapter ') + ((c.story.idx | 0) + 1) : 'Single Player') : 'Smash (VS)' };
}

export const Resume = {
  _get: null, _iv: 0, _lastN: -1, _handlers: null, last: null,
  /** the saved mid-match record, or null (also null when it is damaged: it is removed) */
  read() {
    const raw = get(ls, KEY); if (!raw) return null;
    if (raw.length > MAX_BYTES * 1.2) { this.clear(); return null; }
    let r = null; try { r = JSON.parse(raw); } catch (e) { r = null; }
    if (!validRecord(r)) { this.clear(); return null; }
    return r;
  },
  has() { return !!this.read(); },
  clear() { del(ls, KEY); this._lastN = -1; },
  /** write the running match (menus/battle.js passes its state). Only offline matches whose engine is logging inputs. */
  save(S) {
    if (!S || !S.battle || S.net || S.failed || S.ended || S.resuming || !S.battle.loaded || !S.battle.recording) return false;
    const b = S.battle;
    if (b.state === 'ended' || b.finishing) { this.clear(); return false; }
    const snap = b.snapshot();
    if (snap.frames === this._lastN) return true;
    const rec = { v: 1, savedAt: Date.now(), build: (window.__bysVer && window.__bysVer.build) || null, config: serialConfig(S.config, snap.seed), snap, run: this.runOf(S.config) };
    const txt = JSON.stringify(rec);
    if (txt.length > MAX_BYTES || snap.frames > MAX_FRAMES) { this.clear(); S.resumeOff = 'This match is too long to save.'; return false; }
    if (!put(ls, KEY, txt)) { this.lastError = 'the browser refused to store the save'; return false; }
    this._lastN = snap.frames; this.lastBytes = txt.length; this.lastSavedAt = rec.savedAt;
    return true;
  },
  runOf(cfg) {
    const r = cfg && cfg.story && app.run;
    return r ? { mode: r.mode, idx: r.idx, kidId: r.kidId, colorSet: r.colorSet || 0, chapters: r.mode === 'classic' ? clone(r.chapters || []) : undefined } : null;
  },
  /** autosave while a match runs: every second, and when the page is hidden or unloaded */
  attach(getS) {
    this.detach(); this._get = getS;
    const go = () => { try { this.save(this._get && this._get()); } catch (e) { console.error('[resume] save', e); } };
    this._iv = setInterval(go, 1000);
    this._handlers = [['pagehide', go], ['beforeunload', go], ['visibilitychange', () => { if (document.hidden) go(); }]];
    for (const [ev, fn] of this._handlers) (ev === 'visibilitychange' ? document : window).addEventListener(ev, fn);
    put(ss, TAB, '1');
  },
  detach() {
    if (this._iv) clearInterval(this._iv); this._iv = 0; this._get = null;
    if (this._handlers) for (const [ev, fn] of this._handlers) (ev === 'visibilitychange' ? document : window).removeEventListener(ev, fn);
    this._handlers = null; del(ss, TAB);
  },
  /** the screen on this page load for a reload / back-forward during a match (or an online match), else null */
  bootTarget() {
    const nt = navType(), reloaded = nt === 'reload' || nt === 'back_forward';
    const online = get(ss, ONLINE);
    if (online) del(ss, ONLINE);
    if (!reloaded) { del(ss, TAB); return null; }
    if (online) { let o = {}; try { o = JSON.parse(online) || {}; } catch (e) { o = {}; } return { screen: 'resume', params: { online: o } }; }
    if (get(ss, TAB) && this.has()) return { screen: 'resume', params: { auto: true } };
    return null;
  },
  markOnline(info) { if (info) put(ss, ONLINE, JSON.stringify(info)); else del(ss, ONLINE); },

  // ---- the last VS setup (for "play it again")
  rememberLast(cfg) {
    if (!cfg || cfg.story || cfg.net || !cfg.players) return;
    try { const c = serialConfig(cfg); delete c.seed; put(ls, LAST, JSON.stringify({ at: Date.now(), config: c })); } catch (e) { /* ignore */ }
  },
  lastSetup() {
    let r = null; try { r = JSON.parse(get(ls, LAST) || 'null'); } catch (e) { r = null; }
    if (!r || !r.config || !Array.isArray(r.config.players) || r.config.players.length < 2 || !r.config.stage || typeof r.config.stage.id !== 'string') return null;
    return r;
  },

  /** every way to continue, newest first (the match in progress always first): [{ id, title, sub, run() }] */
  options() {
    const out = [];
    const rec = this.read();
    if (rec) {
      const d = describeRecord(rec);
      out.push({ id: 'match', at: Date.now() + 1, title: 'Resume your match', sub: d.story + ' - ' + d.stageName + ' - ' + d.clock + ' in - saved ' + fmtWhen(rec.savedAt), rec, detail: d, run: () => this.resumeMatch(rec) });
    }
    let st = null; try { st = app.storyContinue ? app.storyContinue() : []; } catch (e) { st = []; }
    for (const s of st) out.push({ id: s.mode, at: s.at || 1, title: 'Continue ' + (s.mode === 'adventure' ? 'the Adventure' : 'Classic'), sub: s.sub, run: s.run });
    const last = this.lastSetup();
    if (last) {
      const c = last.config;
      let stageName = c.stage.id; try { const m = app.mods.stagedata; const g = m && m.getStage && m.getStage(c.stage.id); if (g && g.name) stageName = g.name; } catch (e) { /* ignore */ }
      out.push({ id: 'last', at: last.at, title: 'Play the last VS setup again', sub: c.players.map((p) => kidLabel(p.kidId)).join(' vs ') + ' - ' + stageName + ' - ' + (c.stocks || 3) + ' stocks - ' + fmtWhen(last.at), run: () => app.startMatch({ ...clone(c), startedAt: Date.now() }) });
    }
    return out.sort((a, b) => b.at - a.at);
  },
  async resumeMatch(rec) {
    const cfg = clone(rec.config);
    app.lastConfig = cfg;
    app.go('battle', { config: cfg, resume: rec }, { noPush: true });
  },

  /** called by menus/battle.js with the freshly built (not yet stepping) battle: replays the log, checks the state. -> { ok, reason, saved, got } */
  async restore(battle, rec, { onProgress, alive } = {}) {
    try { await battle.ready; } catch (e) { return { ok: false, reason: 'the fighters could not be loaded' }; }
    if (!battle.loaded) return { ok: false, reason: 'the fighters could not be loaded' };
    const snap = rec.snap;
    let rp; try { rp = battle.beginReplay(snap); } catch (e) { return { ok: false, reason: 'this game version cannot replay the save' }; }
    let done = snap.frames === 0 && !snap.log.length;
    const t0 = performance.now();
    try {
      while (!done) {
        const c0 = performance.now();
        do { done = battle.stepReplay(rp, 60); } while (!done && performance.now() - c0 < 12);
        if (onProgress) onProgress(snap.frames ? rp.n / snap.frames : 1);
        if (alive && !alive()) return { ok: false, reason: 'left' };
        await new Promise((r) => setTimeout(r, 0));
      }
    } catch (e) { console.error('[resume] replay', e); return { ok: false, reason: 'the replay failed: ' + (e && e.message || e) }; }
    const got = battle.snapshot();
    const same = got.hash === snap.hash && got.t === snap.t && got.frames === snap.frames && got.state === snap.state && JSON.stringify(got.fighters) === JSON.stringify(snap.fighters);
    const info = { ok: same, reason: same ? '' : 'the replayed match does not equal the saved one (the game was updated since, or the save is damaged)', saved: { hash: snap.hash, t: snap.t, frames: snap.frames, fighters: snap.fighters }, got: { hash: got.hash, t: got.t, frames: got.frames, fighters: got.fighters }, ms: Math.round(performance.now() - t0) };
    window.__bysResume = info;
    return info;
  },
};
window.Resume = Resume;

// ------------------------------------------------------------------ YES / NO (Forfeit, Delete ...). Default focus is NO; Esc / B = NO.
let yn = null;
app.yesNo = function yesNo(question, o = {}) {
  if (yn) return Promise.resolve(false);
  return new Promise((resolve) => {
    const prevRoot = Nav.root, prevEnabled = Nav.enabled;
    const fin = (v) => { if (!yn) return; const el = yn; yn = null; el.remove(); if (prevRoot) Nav.mount(prevRoot, { enabled: prevEnabled }); Nav.setEnabled(prevEnabled); resolve(v); };
    const box = h('div', { class: 'pause-box yn-box', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': question, style: { maxWidth: '520px', textAlign: 'center' } },
      h('h2', { text: o.title || 'Are you sure?' }), h('p', { class: 'story-line', text: question }), o.detail ? h('div', { class: 'hint', text: o.detail }) : null,
      h('div', { style: { display: 'flex', gap: '12px', justifyContent: 'center', marginTop: '8px' } },
        h('div', { class: 'btn big danger', 'data-nav': true, role: 'button', text: o.yes || 'YES', onclick: () => fin(true) }),
        h('div', { class: 'btn big go', 'data-nav': true, 'data-nav-default': true, role: 'button', text: o.no || 'NO', onclick: () => fin(false) })));
    const el = h('div', { class: 'pause-ov yn-ov', style: { position: 'fixed', inset: '0', zIndex: '210' } }, box);
    el.addEventListener('nav-back', (e) => { e.preventDefault(); fin(false); });
    document.body.append(el); yn = el;
    Nav.mount(el, { enabled: true }); Nav.setEnabled(true);
    try { app.announce && app.announce(question + ' Yes or No. No is selected.'); } catch (e) { /* ignore */ }
  });
};

// ------------------------------------------------------------------ the Continue screen (also the Resume offer after a reload)
app.registerScreen('resume', {
  title: 'Continue',
  backTo: 'main',
  mount(el, params) {
    params = params || {};
    el.classList.add('screen-resume');
    const online = params.online;
    const opts = Resume.options();
    const card = (o) => {
      const d = o.detail;
      return h('div', { class: 'panel single-card' },
        h('h2', { text: o.title }), h('p', { class: 'story-line', text: o.sub }),
        d ? h('div', { class: 'resume-state' }, ...d.fighters.map((f) => h('div', { class: 'hint', text: 'P' + (f.slot + 1) + ' ' + f.name + (f.human ? '' : ' (CPU)') + ': ' + (f.out ? 'out' : f.stocks + (f.stocks === 1 ? ' stock' : ' stocks') + ', ' + f.pct + '%') }))) : null,
        d ? h('div', { class: 'hint', text: 'It is rebuilt from your saved inputs and checked against the saved state before you play (' + (o.rec.snap.frames) + ' steps), then starts paused.' }) : null,
        h('div', { class: 'row', style: { display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '8px' } },
          h('div', { class: 'btn big go', 'data-nav': true, role: 'button', 'data-nav-default': o === opts[0] ? true : null, text: o.id === 'match' ? 'Resume' : o.id === 'last' ? 'Play' : 'Continue', onclick: () => { app.sfx('uiSelect'); o.run(); } }),
          o.id === 'match' ? h('div', { class: 'btn', 'data-nav': true, role: 'button', text: 'Throw it away', onclick: async () => { if (await app.yesNo('Throw away the match in progress? It cannot be brought back.', { yes: 'YES, THROW IT AWAY', no: 'NO, KEEP IT' })) { Resume.clear(); app.toast('Saved match thrown away'); app.go('resume', {}, { replace: true }); } } }) : null));
    };
    el.append(
      h('div', { class: 'topbar' }, h('h1', { text: 'Continue' }), h('div', { class: 'grow' }), h('div', { class: 'hint', text: params.auto ? 'This page was reloaded during a match.' : 'Pick up where you left off.' })),
      h('div', { class: 'single-wrap', style: { flexWrap: 'wrap', overflow: 'auto', alignContent: 'flex-start' } },
        online ? h('div', { class: 'panel single-card' }, h('h2', { text: 'Your online match ended' }),
          h('p', { class: 'story-line', text: 'This page was reloaded during an online match' + (online.vs ? ' against ' + online.vs : '') + '. Online matches cannot be resumed.' }),
          h('p', { class: 'hint', text: 'Both players\' games run the same match at the same moment and only swap button presses; reloading closes your connection, so there is nothing to rejoin, and your opponent was told you left. Single player and VS matches on this device can resume.' })) : null,
        ...opts.map(card),
        !opts.length && !online ? h('div', { class: 'panel single-card' }, h('h2', { text: 'Nothing to continue yet' }), h('p', { class: 'story-line', text: 'Start the Adventure or Classic from Single Player, or play a VS match: it will be here next time. A match in progress is saved every second.' })) : null,
        h('div', { class: 'panel single-card' }, h('h2', { text: 'What can resume' }),
          h('p', { class: 'hint', text: 'Single Player (Adventure and Classic) and Smash (VS) matches resume after a reload or after closing the tab: the match, its stage, fighters, damage, stocks and the clock come back exactly as saved (only the last second can be lost). Online matches cannot resume. ' + (storageOk() ? 'Saves are kept in this browser only.' : 'This browser is not letting the page save anything, so nothing can resume.') }))),
      h('div', { class: 'sel-foot' }, h('div', { class: 'btn', 'data-nav': true, role: 'button', 'data-nav-default': !opts.length ? true : null, text: 'Main menu', onclick: () => app.go('main', {}, { stack: [] }) })));
    app.music('menu');
  },
});
