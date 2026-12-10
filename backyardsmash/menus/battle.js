// menus/battle.js — the battle screen: canvas + fixed 60 Hz loop around engine/battle.js createBattle(config).
// app.startMatch(config) -> app.go('battle', {config}); when the battle ends -> app.go('results', {results, config, durationSec}).
import { app, h } from '../app.js';
import { createPauseMenu, focusPause } from './pause.js';

const W = 1280, H = 720, STEP = 1000 / 60;
const NEUTRAL = { x: 0, y: 0, cx: 0, cy: 0, atk: false, spc: false, jump: false, shield: false, grab: false, taunt: false, start: false };
let S = null;

async function loadEngine() {
  if (app.mods.battle && app.mods.battle.createBattle) return app.mods.battle;
  const m = await app.softImport('engine/battle.js', 'battle');
  return m && m.createBattle ? m : null;
}

function showMsg(el, title, lines, withRetry) {
  const box = h('div', { class: 'battle-msg' },
    h('div', { class: 'panel' }, h('h2', { text: title }), ...lines.map(l => h('p', { class: 'warn', text: l })),
      h('div', { style: { display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '10px' } },
        withRetry ? h('div', { class: 'btn', 'data-nav': true, 'data-nav-default': true, text: 'Check again', onclick: () => app.go('battle', { config: S ? S.config : app.lastConfig }, { replace: true }) }) : null,
        h('div', { class: 'btn', 'data-nav': true, text: 'Back to stage select', onclick: () => app.go('stages', {}, { noPush: true }) }),
        h('div', { class: 'btn', 'data-nav': true, text: 'Main menu', onclick: () => app.go('main', {}, { stack: [] }) }))));
  el.append(box);
  app.nav.setEnabled(true); app.nav.ensureFocus();
}

function pause(on) {
  if (!S || S.ended) return;
  if (on === S.paused) return;
  S.paused = on;
  if (S.touch) S.touch.setVisible(!on);
  if (S.pauseBtn) S.pauseBtn.hidden = on;
  if (on) {
    S.pauseEl = createPauseMenu({
      onResume: () => pause(false),
      onRestart: () => { const c = { ...S.config, startedAt: Date.now() }; app.startMatch(c); },
      onSelect: () => (S.config.story ? app.go('single', {}, { stack: ['main'] }) : app.go('select', {}, { stack: ['main'] })),
      selectLabel: S.config.story ? 'Quit to Single Player' : null,
      onQuit: () => app.go('main', {}, { stack: [] }),
      info: S.config.stage ? S.config.stage.name : '',
    });
    S.el.append(S.pauseEl); focusPause(S.pauseEl);
    app.sfx('uiSelect');
  } else {
    if (S.pauseEl) S.pauseEl.remove(); S.pauseEl = null;
    app.nav.setEnabled(false);
    S.prevStart = {}; S.acc = 0; S.last = performance.now();
  }
}

/** On a touch screen: the on-screen controller if a player uses 'touch0', else only a small pause button. */
async function mountTouch(my, el, config) {
  if (!app.touchMode()) return;
  const uses = config.players.some(p => p.controller === 'touch0');
  if (!uses) {
    my.pauseBtn = h('button', { class: 'tp-pause-only', type: 'button', 'aria-label': 'Pause', text: 'II', onclick: () => pause(true) });
    el.append(my.pauseBtn); return;
  }
  try {
    const { TouchPad } = await import('../engine/touch.js');
    if (S !== my) return;
    my.touch = new TouchPad({ size: app.settings.touchSize || 1, getFacing: () => { const f = (my.battle.fighters || []).find(x => x.controller === 'touch0'); return f ? f.face : 1; } });
    my.touch.mount(el);
    if (app.input.attachTouch) app.input.attachTouch(my.touch);
  } catch (e) {
    console.error('[battle] touch controller', e);
    my.pauseBtn = h('button', { class: 'tp-pause-only', type: 'button', 'aria-label': 'Pause', text: 'II', onclick: () => pause(true) });
    el.append(my.pauseBtn);
  }
}

function inputsFor(polled) {
  const cfg = S.config;
  const arr = cfg.players.map(p => {
    if (p.controller === 'cpu') return { ...NEUTRAL };
    const st = polled[p.controller];
    return st ? { ...NEUTRAL, ...st } : { ...NEUTRAL };
  });
  arr.bySlot = {}; cfg.players.forEach((p, i) => { arr.bySlot[p.slot] = arr[i]; });
  return arr;
}

function frame(now) {
  if (!S) return;
  S.raf = requestAnimationFrame(frame);
  const b = S.battle;
  if (!S.paused) {
    S.acc += Math.min(100, now - S.last);
    let n = 0;
    while (S.acc >= STEP && n < 5) {
      S.acc -= STEP; n++;
      let polled = {};
      try { polled = app.input.poll(); } catch (e) { /* ignore */ }
      // Start button (any human player) pauses
      for (const p of S.config.players) {
        if (p.controller === 'cpu') continue;
        const on = !!(polled[p.controller] && polled[p.controller].start);
        if (on && !S.prevStart[p.controller] && !S.ended) { S.prevStart[p.controller] = on; pause(true); break; }
        S.prevStart[p.controller] = on;
      }
      if (S.paused) break;
      try { b.step(inputsFor(polled)); } catch (e) { fail(e); return; }
      S.ticks++;
      if (b.state === 'ended' && !S.ended) { S.ended = true; S.endTick = S.ticks; }
      if (S.ended && S.ticks - S.endTick > 60) { finish(); return; }
    }
  }
  S.last = now;
  try { b.draw(S.ctx, W, H); } catch (e) { fail(e); }
}
function fail(e) {
  console.error('[battle] engine error', e);
  if (!S || S.failed) return;
  S.failed = true; cancelAnimationFrame(S.raf);
  showMsg(S.el, 'Battle engine error', [String(e && e.message || e), 'See the console for the stack trace.'], true);
}
function finish() {
  const cfg = S.config, results = S.battle.results || [];
  const durationSec = Math.round(S.ticks / 60);
  cancelAnimationFrame(S.raf);
  if (cfg.story && app.storyHook && app.storyHook(results, cfg, durationSec)) return;   // single player: the story screens take over
  app.go('results', { results, config: cfg, durationSec }, { noPush: true });
}

app.registerScreen('battle', {
  title: 'Battle',
  nav: false,
  noHistory: true,
  async mount(el, params) {
    const config = (params && params.config) || app.lastConfig;
    const my = S = { el, config, battle: null, paused: false, ended: false, ticks: 0, acc: 0, last: performance.now(), prevStart: {}, raf: 0 };
    if (!config || !config.players || config.players.length < 2) { showMsg(el, 'No match to run', ['Start a match from Smash (VS) first.'], false); return; }
    const canvas = h('canvas', { width: W, height: H });
    el.append(h('div', { class: 'battle-wrap' }, canvas), h('div', { class: 'battle-hud-hint', text: 'Start / Esc = pause' }));
    my.ctx = canvas.getContext('2d'); my.ctx.imageSmoothingEnabled = false;
    const eng = await loadEngine();
    if (S !== my) return;
    if (!eng) {
      showMsg(el, 'Battle engine not ready', ['engine/battle.js is missing or failed to load: ' + (app.modState['engine/battle.js'] || 'not checked') + '.', 'Your lobby is kept: use "Check again" once the engine loads.'], true);
      const off = app.on('modules', () => { if (S === my && app.mods.battle) { off(); app.go('battle', { config }, { replace: true }); } });
      my.off = off; return;
    }
    try { my.battle = await eng.createBattle(config); } catch (e) { console.error(e); showMsg(el, 'createBattle failed', [String(e && e.message || e)], true); return; }
    if (S !== my) return;
    // the engine also pauses itself on a Start edge: take over with our own pause menu and keep the engine unpaused (its draw would add a second PAUSED overlay)
    my.battle.onPause = () => { try { my.battle.resume(); } catch (e) { /* ignore */ } pause(true); };
    try { app._music = null; const m = config.stage && config.stage.music; app.audio.playMusic(m || 'battle', { loop: true, fade: 300 }); app._music = 'battle'; } catch (e) { /* ignore */ }
    my.onKey = e => { if (e.key === 'Escape' && !e.repeat && !my.ended && !my.paused && !e.defaultPrevented) { e.preventDefault(); pause(true); } }; // while paused, Esc is handled by Nav (nav-back -> resume)
    addEventListener('keydown', my.onKey);
    await mountTouch(my, el, config);
    if (S !== my) return;
    try { app.keepAwake(true); } catch (e) { /* ignore */ }
    my.last = performance.now(); my.raf = requestAnimationFrame(frame);
    window.battle = my.battle; // handy for debugging in the console
  },
  onBack() { if (S && S.battle && !S.ended && !S.failed) { pause(!S.paused); return true; } return false; },
  unmount() {
    if (!S) return;
    cancelAnimationFrame(S.raf); removeEventListener('keydown', S.onKey); S.off && S.off();
    if (S.touch) { try { app.input.detachTouch && app.input.detachTouch(S.touch); S.touch.unmount(); } catch (e) { /* ignore */ } }
    try { app.keepAwake(false); } catch (e) { /* ignore */ }
    S = null; app.nav.setEnabled(true);
  },
});
