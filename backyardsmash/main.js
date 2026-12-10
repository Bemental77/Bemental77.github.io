// main.js — boot: load assets/modules, register shell screens, show the title.
import { app } from './app.js';

const SCREENS = ['title', 'main', 'select', 'stages', 'battle', 'pause', 'results', 'options', 'controls', 'credits', 'story', 'football', 'lobby', 'onlinesmash'];

(async () => {
  try {
    await app.boot();
  } catch (e) {
    console.error('[shell] boot failed', e);
    document.getElementById('screen-root').textContent = 'Boot failed: ' + (e && e.message || e);
    return;
  }
  // a broken screen file must not take the whole app down: import each one on its own
  app.screenErrors = {};
  await Promise.all(SCREENS.map(async s => {
    try { await import('./menus/' + s + '.js'); } catch (e) { app.screenErrors[s] = String(e && e.message || e); console.error('[shell] cannot load menus/' + s + '.js', e); }
  }));
  const q = new URLSearchParams(location.search);
  app.go(q.get('screen') || 'title', {});
})();
