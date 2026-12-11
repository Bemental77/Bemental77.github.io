// main.js — boot: load assets/modules, register shell screens, show the title (or, after a reload in the middle of a match, the Continue screen).
//   * BOOT PROGRESS: the loading line shows what is being loaded (app.bootStatus). A failure shows the reason and a RETRY button instead of a dead screen.
//   * BROWSER BACK: the Back button / the phone's back gesture steps back through the game's screens (app.back) instead of leaving the site; in a match it opens the pause menu.
import { app } from './app.js';

const SCREENS = ['title', 'main', 'select', 'stages', 'battle', 'pause', 'results', 'options', 'controls', 'credits', 'story', 'lobby', 'onlinesmash', 'about'];

const root = () => document.getElementById('screen-root');
function showBoot(text) {
  root().replaceChildren();
  const b = document.createElement('div'); b.className = 'boot'; b.setAttribute('role', 'status');
  const t = document.createElement('div'); t.textContent = 'Loading Backyard Kids Smash...';
  const s = document.createElement('small'); s.id = 'boot-status'; s.style.cssText = 'display:block;margin-top:8px;font-size:15px;opacity:.8;text-align:center'; s.textContent = text || '';
  const w = document.createElement('div'); w.append(t, s); b.append(w); root().append(b);
}
function showFail(e) {
  const msg = String((e && e.message) || e);
  root().replaceChildren();
  const p = document.createElement('div'); p.className = 'boot'; p.setAttribute('role', 'alert');
  const w = document.createElement('div'); w.style.cssText = 'text-align:center;max-width:520px;padding:16px';
  const h = document.createElement('div'); h.textContent = 'Backyard Kids Smash could not start';
  const d = document.createElement('p'); d.style.cssText = 'font-size:15px;opacity:.85'; d.textContent = msg;
  const r = document.createElement('button'); r.type = 'button'; r.id = 'boot-retry'; r.textContent = 'RETRY';
  r.className = 'btn go big';   // the ISO green pill (isoui.css), not an inline-coloured box
  r.addEventListener('click', () => start());
  w.append(h, d, r); p.append(w); root().append(p); r.focus();
}

// ---- browser Back: one guard entry is kept on top of the history so a Back press is ours to handle
let guarded = false;
function hookHistory() {
  if (hookHistory.done) return; hookHistory.done = true;
  const guard = () => { try { history.pushState({ bysGuard: 1 }, '', location.href); guarded = true; } catch (e) { /* ignore */ } };
  app.on('screen', id => { if (id !== 'title' && !guarded) guard(); });
  addEventListener('popstate', () => {
    guarded = false;
    const c = app.current; if (!c) return;
    if (c.id === 'battle') { guard(); try { if (app.battlePause) app.battlePause(); } catch (e) { /* ignore */ } return; }
    if (c.id === 'title') return;                 // nothing left to step back to: the browser leaves the page, as it should
    guard();
    app.back();
  });
}

async function start() {
  showBoot('Starting...');
  try {
    await app.boot();
  } catch (e) {
    console.error('[shell] boot failed', e);
    showFail(e);
    return;
  }
  // a broken screen file must not take the whole app down: import each one on its own
  app.screenErrors = {};
  let done = 0;
  await Promise.all(SCREENS.map(async s => {
    try { await import('./menus/' + s + '.js'); } catch (e) { app.screenErrors[s] = String(e && e.message || e); console.error('[shell] cannot load menus/' + s + '.js', e); }
    app.bootStatus('Loading screens (' + (++done) + '/' + SCREENS.length + ')...');
  }));
  const q = new URLSearchParams(location.search);
  let first = { screen: q.get('screen') || null, params: {} };
  if (!first.screen) {
    // the page was reloaded in the middle of a match: offer to resume it (resume.js)
    try { const cp = await import('./menus/ctlpanel.js'); cp.installControlsButton(); } catch (e) { console.error('[shell] controls button', e); }
    try { const m = await import('./resume.js'); const t = m.Resume.bootTarget(); if (t) first = t; } catch (e) { console.error('[shell] resume.js', e); }
  }
  hookHistory();
  app.go(first.screen || 'title', first.params || {});
}

start();
