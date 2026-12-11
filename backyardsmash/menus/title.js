// menus/title.js — title screen: logo (ui.json "title" art or code-drawn text), press any key / click / button.
import { app, h } from '../app.js';

let cleanup = [];
app.registerScreen('title', {
  title: 'Title',
  noHistory: true,
  mount(el) {
    el.classList.add('screen-title');
    let done = false;
    const go = () => { if (done) return; done = true; app.sfx('uiSelect'); if (app.touchMode() && app.canFullscreen && app.canFullscreen() && !app.isFullscreen()) app.enterFullscreen(); app.go('main', {}, { stack: [] }); };
    const logo = app.ui('title');
    const art = logo ? app.imgEl(logo.src, { cls: 'title-logo', alt: 'Backyard Kids Smash', short: 'title art missing:' }) : null;
    el.append(
      art ? h('div', { style: { marginTop: '14px' } }, art) : (app.assets.ui ? null : h('div', { class: 'bad', text: 'asset missing: ui.json (title art)' })),
      h('div', { class: 'title-text', text: 'Kids Smash' }),
      h('div', { class: 'press', text: app.touchMode() ? 'TAP TO START' : 'PRESS ANY KEY / BUTTON / CLICK' }),
      h('div', { class: 'title-foot', text: 'Characters, art, sound: extracted from Backyard Football (Humongous Entertainment) for testing' }),
    );
    el.setAttribute('data-nav', ''); el.setAttribute('data-nav-default', '');
    el.addEventListener('click', go);
    const key = e => { if (e.ctrlKey || e.altKey || e.metaKey || e.key === 'Escape' || e.key === 'F5' || e.key === 'F12' || /^F\d+$/.test(e.key)) return; if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return; e.preventDefault(); go(); };
    addEventListener('keydown', key);
    // gamepad: any button
    let raf = 0, base = null;
    const pad = () => {
      raf = requestAnimationFrame(pad);
      const ps = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
      const now = ps.map(p => p.buttons.some(b => b.pressed));
      if (!base) { base = now; return; }
      if (now.some((v, i) => v && !base[i])) go();
      base = now;
    };
    raf = requestAnimationFrame(pad);
    cleanup = [() => removeEventListener('keydown', key), () => cancelAnimationFrame(raf)];
    // ISO logo sounds (helogo.scu lsc2048 / enter: sound3 plays, then sound2 once sound3 is done), once per session, only when the browser already allows audio (a fresh page load is locked until the first click).
    try { const A = app.audio, lg = A && A.unlocked && !app._logoSounds && A.index && A.index.sfx && A.index.sfx.logo; if (lg && lg.length === 2) { app._logoSounds = true; const a = A.playSrc(lg[1], { category: 'music' }); if (a) a.ended.then(() => { try { A.playSrc(lg[0], { category: 'music' }); } catch (e) { /* ignore */ } }); } } catch (e) { /* ignore */ }
    app.music('title');
  },
  unmount() { cleanup.forEach(f => f()); cleanup = []; },
});
