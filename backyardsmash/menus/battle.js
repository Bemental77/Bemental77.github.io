// menus/battle.js — the battle screen: canvas + fixed 60 Hz loop around engine/battle.js createBattle(config).
// app.startMatch(config) -> app.go('battle', {config}); when the battle ends -> app.go('results', {results, config, durationSec}).
// ONLINE (config.net = a Lockstep, config.localSlot, config.online = { finish(info), leave(why) } from menus/onlinesmash.js): the SAME battle runs on both machines;
// the fixed step is driven by smashnet.js NetStepper (submit my input int, wait for both, step, report battle.hash() every 30 ticks). There is NO pause online:
// Esc / the pause button open a small menu that does not stop the sim. A missing input stalls the sim (never guessed); the screen keeps drawing.
import { app, h } from '../app.js';
import { createPauseMenu, focusPause } from './pause.js';
import { Resume } from '../resume.js';   // save / resume of a match in progress (resume.js, engine/battle.js "save / resume")
import { FramePacer } from './framepace.js';   // fixed 60 Hz sim step + render interpolation factor (render-side only, never feeds the sim)

// logical canvas: always 1280 wide, the height follows the screen's aspect so there are no letterbox bars
// (1280x800 window -> 1280x800 canvas, an 844x390 phone -> 1280x591); the CSS scales it to the screen.
const W = 1280, H_MIN = 560, H_MAX = 960;
let H = 720;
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
  if (S.net) { onlineMenu(on); return; }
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
      info: (S.config.stage ? S.config.stage.name : '') + (S.resumedFrom != null ? ' - resumed from your save (' + S.resumedFrom + ' steps replayed and checked)' : ''),
      // JOB D hooks for pause.js (JOB A draws the rows): Controls opens the rebinding panel over the pause menu, Forfeit asks YES / NO first, Sound opens the volume panel when it exists
      onControls: () => app.openControls && app.openControls(),
      onForfeit: forfeitMatch,
      onSound: app.openSound ? () => app.openSound() : null,
    });
    S.el.append(S.pauseEl); focusPause(S.pauseEl);
    app.sfx('uiSelect');
  } else {
    if (S.pauseEl) S.pauseEl.remove(); S.pauseEl = null;
    app.nav.setEnabled(false);
    S.prevStart = {}; S.pacer.reset();
  }
}

/** draw the newest sim state, interpolated by alpha (render-side only). Goes straight to engine/render.js when it is loaded, else through battle.draw (which loads it). */
function drawNow(b, alpha) {
  const R = b._render;
  if (R && R.drawBattle && b.loaded) R.drawBattle(b, S.ctx, W, H, alpha);
  else b.draw(S.ctx, W, H);
}
/** after every sim step: tell the renderer the new positions (so a 2-step frame interpolates from the right previous state) */
function noteStep(b) { const R = b._render; if (R && R.captureStep) R.captureStep(b); }
/** canvas height follows the screen aspect; called on mount and on every resize / rotation */
function fitCanvas() {
  if (!S || !S.canvas || !S.wrap) return;
  const r = S.wrap.getBoundingClientRect();
  if (!(r.width > 50 && r.height > 50)) return;
  const nh = Math.max(H_MIN, Math.min(H_MAX, Math.round(W * r.height / r.width)));
  if (nh !== H || S.canvas.height !== nh) { H = nh; S.canvas.height = nh; S.canvas.width = W; if (S.ctx) S.ctx.imageSmoothingEnabled = false; }
}

/** FORFEIT (pause menu): asks YES / NO; YES = the pausing player (every human if unknown) gives up, the match ends as a loss for them (engine battle.forfeit, logged so a resumed match replays it). */
async function forfeitMatch() {
  if (!S || !S.battle || S.ended || S.net) return;
  const my = S;
  const yes = await app.yesNo('Forfeit this match? It counts as a loss.', { title: 'Forfeit?', yes: 'YES, FORFEIT', no: 'NO, KEEP PLAYING' });
  if (!yes || S !== my || my.ended) return;
  const b = my.battle, humans = my.config.players.filter(p => p.controller !== 'cpu');
  if (b.state !== 'fight') { Resume.clear(); app.go(my.config.story ? 'single' : 'select', {}, { stack: ['main'] }); return; }   // the 3-2-1 has not finished: nothing to lose, just leave
  const slots = my.pausedBy != null && humans.some(p => p.slot === my.pausedBy) ? [my.pausedBy] : humans.map(p => p.slot);
  for (const s of slots) b.forfeit(s);
  try { app.announce && app.announce('You forfeited the match.'); } catch (e) { /* ignore */ }
  pause(false);
}
app.battlePause = () => { if (S && S.battle && !S.ended && !S.failed) pause(true); };   // browser Back during a match = pause (main.js history)

/** RESUME: replay the saved inputs into the fresh battle (progress bar), check it equals the saved state. true = ready to play (paused), false = a message is up */
async function doResume(my, el, rec) {
  my.resuming = true;
  if (rec.run) app.run = { ...rec.run, ctrl: app.defaultCtrl() };
  const bar = h('progress', { max: 1, value: 0, style: { width: '100%' } });
  const box = h('div', { class: 'battle-msg' }, h('div', { class: 'panel' }, h('h2', { text: 'Resuming your match' }), h('p', { class: 'hint', text: 'Rebuilding it from your saved inputs and checking it equals the saved state...' }), bar));
  el.append(box);
  const r = await Resume.restore(my.battle, rec, { onProgress: p => { bar.value = p; }, alive: () => S === my });
  if (S !== my) return false;
  box.remove(); my.resuming = false;
  if (!r.ok) {
    Resume.clear(); console.error('[resume] verification failed', r);
    const cfg = { ...my.config, seed: undefined, startedAt: Date.now() };
    el.append(h('div', { class: 'battle-msg' }, h('div', { class: 'panel' }, h('h2', { text: 'Could not resume the match' }), h('p', { class: 'warn', text: 'Reason: ' + r.reason }), h('p', { class: 'hint', text: 'The saved match was discarded. You can start the same match again from the beginning.' }),
      h('div', { style: { display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '10px' } },
        h('div', { class: 'btn', 'data-nav': true, 'data-nav-default': true, text: 'Start it again', onclick: () => app.startMatch(cfg) }),
        h('div', { class: 'btn', 'data-nav': true, text: 'Main menu', onclick: () => app.go('main', {}, { stack: [] }) })))));
    app.nav.setEnabled(true); app.nav.ensureFocus();
    return false;
  }
  my.ticks = rec.snap.frames; my.resumedFrom = rec.snap.frames;
  return true;
}

/** On a touch screen: the on-screen controller if a player uses 'touch0', else only a small pause button. */
async function mountTouch(my, el, config) {
  if (!app.touchMode()) return;
  const uses = config.players.some(p => p.controller === 'touch0');
  if (!uses) {
    my.pauseBtn = h('button', { class: 'tp-pause-only', type: 'button', 'aria-label': 'Pause', text: 'PAUSE', onclick: () => pause(true) });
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
    my.pauseBtn = h('button', { class: 'tp-pause-only', type: 'button', 'aria-label': 'Pause', text: 'PAUSE', onclick: () => pause(true) });
    el.append(my.pauseBtn);
  }
}

// ---------------------------------------------------------------- online (lockstep) helpers
function onlineMenu(on) {
  if (!S || !S.net || S.over) return;
  on = on === undefined ? !S.menuEl : !!on;
  if (on === !!S.menuEl) return;
  if (!on) { S.menuEl.remove(); S.menuEl = null; return; }
  const leaveBtn = h('div', { class: 'btn big danger', text: 'Leave match (forfeit)', onclick: async () => { if (await app.yesNo('Leave this online match? It counts as a loss and cannot be rejoined.', { title: 'Forfeit?', yes: 'YES, FORFEIT', no: 'NO, KEEP PLAYING' })) leaveOnline('forfeit'); } });
  S.menuEl = h('div', { class: 'sn-menu' },
    h('div', { class: 'pause-box sn-box' },
      h('h2', { text: 'Online match' }),
      h('div', { class: 'hint', style: { textAlign: 'center' }, text: 'The match keeps running (no pause online).' }),
      h('div', { class: 'btn big go', text: 'Resume', onclick: () => onlineMenu(false) }),
      leaveBtn));
  S.el.append(S.menuEl);
  app.sfx('uiSelect');
}
function leaveOnline(why) {
  if (!S) return;
  const on = S.config.online;
  cancelAnimationFrame(S.raf); S.over = true;
  if (on && on.leave) on.leave(why); else app.go('lobby');
}
/** the sim stopped for good (desync / opponent left): a message box over the frozen frame */
function onlineOver(kind, title, lines) {
  if (!S || S.over) return;
  S.over = kind; S.ended = true;
  if (S.menuEl) { S.menuEl.remove(); S.menuEl = null; }
  if (S.stallEl) S.stallEl.hidden = true;
  if (S.touch) S.touch.setVisible(false);
  if (S.pauseBtn) S.pauseBtn.hidden = true;
  const box = h('div', { class: 'battle-msg sn-over' },
    h('div', { class: 'panel' }, h('h2', { text: title }), ...lines.map(l => h('p', { class: kind === 'desync' ? 'warn' : '', text: l })),
      h('div', { style: { display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '10px' } },
        h('div', { class: 'btn big go', 'data-nav': true, 'data-nav-default': true, text: 'Back to lobby', onclick: () => leaveOnline(kind) }))));
  S.el.append(box);
  app.nav.setEnabled(true); app.nav.ensureFocus();
}
function netFrame(now) {
  const b = S.battle;
  if (!b.loaded) { S.pacer.reset(); try { b.draw(S.ctx, W, H); } catch (e) { fail(e); } return; }
  if (!S.over) {
    const owed = S.pacer.advance(now);
    let stalled = false;
    for (let n = 0; n < owed; n++) {
      let r;
      try { r = S.stepper.tryStep(); } catch (e) { fail(e); return; }
      if (r === 'stalled') { stalled = true; S.pacer.stall(); break; }     // waiting for the peer's input: no debt builds up, the newest state stays on screen
      S.ticks = S.stepper.frame; noteStep(b);
      if (b.state === 'ended' && !S.ended) { S.ended = true; S.endTick = S.ticks; if (S.menuEl) onlineMenu(false); }
      if (r === 'done') { finish(); return; }
    }
    if (stalled) { if (!S.stallAt) { S.stalls++; S.stallAt = now; } } else { S.stallAt = 0; }     // counts stall EPISODES
    const showWait = stalled && S.net.stalledMs && S.net.stalledMs() > 400;
    if (S.stallEl) {
      if (showWait) { const nm = S.peerName; const t = (S.net.stalledMs() > 4000 ? 'Connection is slow' : 'Waiting for ' + nm) + '...'; if (S.stallEl.textContent !== t) S.stallEl.textContent = t; }
      S.stallEl.hidden = !showWait;
    }
    if (S.hudEl && (S.ticks & 15) === 0) S.hudEl.textContent = 'vs ' + S.peerName + ' - delay ' + S.net.delay + ' - tick ' + S.ticks + (S.stalls ? ' - waits ' + S.stalls : '');
  }
  try { drawNow(b, S.over || S.menuEl ? 1 : S.pacer.alpha); } catch (e) { fail(e); }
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
  if (S.net) { netFrame(now); return; }
  const b = S.battle;
  if (!S.paused) {
    const owed = S.pacer.advance(now);       // fixed 60 Hz ticks owed this frame (0..5); S.pacer.alpha = where the wall clock sits between the last two sim states
    for (let n = 0; n < owed; n++) {
      let polled = {};
      try { polled = app.input.poll(); } catch (e) { /* ignore */ }
      // Start button (any human player) pauses
      for (const p of S.config.players) {
        if (p.controller === 'cpu') continue;
        const on = !!(polled[p.controller] && polled[p.controller].start);
        if (on && !S.prevStart[p.controller] && !S.ended) { S.prevStart[p.controller] = on; S.pausedBy = p.slot; pause(true); break; }
        S.prevStart[p.controller] = on;
      }
      if (S.paused) break;
      try { b.step(inputsFor(polled)); } catch (e) { fail(e); return; }
      S.ticks++; noteStep(b);
      if (b.state === 'ended' && !S.ended) { S.ended = true; S.endTick = S.ticks; Resume.clear(); }   // a finished match is never offered for resume
      if (S.ended && S.ticks - S.endTick > 60) { finish(); return; }
    }
  }
  try { drawNow(b, S.paused ? 1 : S.pacer.alpha); } catch (e) { fail(e); }
}
function fail(e) {
  console.error('[battle] engine error', e);
  if (!S || S.failed) return;
  S.failed = true; cancelAnimationFrame(S.raf);
  showMsg(S.el, 'Battle engine error', [String(e && e.message || e), 'See the console for the stack trace.'], true);
}
function finish() {
  Resume.clear();
  const cfg = S.config, results = S.battle.results || [];
  const durationSec = Math.round(S.ticks / 60);
  cancelAnimationFrame(S.raf);
  if (S.net) {
    const on = cfg.online, info = { results, durationSec, config: cfg, frames: S.ticks, hash: S.battle.hash(), winnerSlot: S.battle.winnerSlot };
    window.__snLast = info; S.over = 'finished';
    if (on && on.finish) on.finish(info); else app.go('lobby');
    return;
  }
  if (cfg.story && app.storyHook && app.storyHook(results, cfg, durationSec)) return;   // single player: the story screens take over
  app.go('results', { results, config: cfg, durationSec }, { noPush: true });
}

app.registerScreen('battle', {
  title: 'Battle',
  nav: false,
  noHistory: true,
  async mount(el, params) {
    let config = (params && params.config) || app.lastConfig;
    if (params && params.resume && config && config.stage && !app.isEngineStage(config.stage)) { try { const st = await app.resolveStage(config.stage); if (st) config = { ...config, stage: st }; } catch (e) { /* the engine resolves {id} itself */ } }
    const my = S = { el, config, battle: null, paused: false, ended: false, ticks: 0, pacer: new FramePacer(), prevStart: {}, raf: 0 };
    if (!config || !config.players || config.players.length < 2) { showMsg(el, 'No match to run', ['Start a match from Smash (VS) first.'], false); return; }
    const canvas = h('canvas', { width: W, height: H });
    const wrap = h('div', { class: 'battle-wrap' }, canvas);
    el.append(wrap, h('div', { class: 'battle-hud-hint', text: 'Start / Esc = pause' }));
    my.ctx = canvas.getContext('2d'); my.ctx.imageSmoothingEnabled = false;
    my.canvas = canvas; my.wrap = wrap; fitCanvas();
    my.onResize = () => fitCanvas(); addEventListener('resize', my.onResize); addEventListener('orientationchange', my.onResize);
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
    if (!config.net) {
      my.battle.startRecording();                       // the humans' inputs are logged from the first step: that log + the seed IS the save
      Resume.rememberLast(config);
      if (params && params.resume) { const ok = await doResume(my, el, params.resume); if (S !== my || !ok) return; }
    }
    if (config.net) {
      // ONLINE: lockstep. Nobody but the local slot's controller is read from hardware; the other fighter is driven by the opponent's decoded ints.
      const net = my.net = config.net, me = (config.players || []).find(p => p.slot === config.localSlot) || config.players[0], peer = (config.players || []).find(p => p !== me) || {};
      my.peerName = peer.name || 'opponent'; my.stalls = 0; my.stallAt = 0; my.over = false; my.menuEl = null;
      const ctrl = me.controller;
      let NetStepper; try { ({ NetStepper } = await import('../smashnet.js')); } catch (e) { console.error(e); showMsg(el, 'Online play is not available', [String(e && e.message || e)], true); return; }   // loaded only for online matches, so single player never depends on it
      if (S !== my) return;
      my.stepper = new NetStepper({ battle: my.battle, net, localSlot: config.localSlot | 0, readLocal: () => {
        let polled = {}; try { polled = app.input.poll(); } catch (e) { /* ignore */ }
        const st = polled[ctrl] || null;
        const on = !!(st && st.start);
        if (on && !my.prevOnlineStart) onlineMenu();      // Start / the touch pause button toggles the small menu (the sim keeps running)
        my.prevOnlineStart = on;
        return st;
      } });
      net.onDesync = d => { console.error('[battle] OUT OF SYNC', d); window.__snDesync = d; let parts = ''; try { parts = JSON.stringify(my.battle.hashParts()); } catch (e) { /* ignore */ } console.error('[battle] my hash parts at frame ' + my.ticks, parts); onlineOver('desync', 'Out of sync (frame ' + d.frame + ')', ['The two games stopped agreeing, so the match was ended.', 'Your hash ' + (d.mine >>> 0).toString(16) + ' / theirs ' + (d.theirs >>> 0).toString(16)]); };
      net.onPeerLeft = () => { if (my.over === 'finished') return; onlineOver('left', 'Opponent left: you win', [my.peerName + ' left the match.']); };
      if (config.link) { my.offMsg = config.link.onMessage(m => { if (m && (m.t === 'forfeit' || m.t === 'bye') && !my.over) onlineOver('left', 'Opponent left: you win', [my.peerName + ' ' + (m.t === 'forfeit' ? 'forfeited' : 'left the match') + '.']); }); }
      my.stallEl = h('div', { class: 'sn-stall', hidden: true, text: 'Waiting for ' + my.peerName + '...' });
      my.hudEl = h('div', { class: 'sn-hud', text: '' });
      el.append(my.stallEl, my.hudEl);
      window.__snNet = { battle: my.battle, net, stepper: my.stepper };
    }
    // The ISO plays NO music on the field (overview.scu / matchup.scu run scr4 0 = "killing music"): stop the menu music, then loop the stage ambience (stages.json ambience, else the ISO default field ambience).
    try { const st = config.stage || {}; const A = app.audio, ix = A.index || {}; A.stopMusic({ fade: 300 }); A.setSfxOverrides && A.setSfxOverrides(st.sfx || null); const amb = st.ambience || (ix.sfx && ix.sfx.fieldAmbienceDefault && ix.sfx.fieldAmbienceDefault[0]); if (amb) A.playMusic(amb, { loop: true, fade: 300, vol: 1 }); app._music = 'field'; } catch (e) { /* ignore */ }
    my.onKey = e => { if (e.key === 'Escape' && !e.repeat && !my.ended && !e.defaultPrevented && (my.net || !my.paused)) { e.preventDefault(); if (my.net) onlineMenu(); else pause(true); } }; // while paused, Esc is handled by Nav (nav-back -> resume)
    addEventListener('keydown', my.onKey);
    await mountTouch(my, el, config);
    if (S !== my) return;
    try { app.keepAwake(true); } catch (e) { /* ignore */ }
    fitCanvas(); my.pacer.reset(); my.raf = requestAnimationFrame(frame);
    if (!config.net) { Resume.attach(() => S); if (my.resumedFrom != null) pause(true); }   // autosave every second; a resumed match starts paused so you can get ready
    else Resume.markOnline({ vs: my.peerName });
    window.battle = my.battle; // handy for debugging in the console
  },
  onBack() { if (S && S.battle && !S.ended && !S.failed) { if (S.net) { onlineMenu(); return true; } pause(!S.paused); return true; } return false; },
  unmount() {
    if (!S) return;
    cancelAnimationFrame(S.raf); removeEventListener('keydown', S.onKey); S.off && S.off(); S.offMsg && S.offMsg();
    if (S.onResize) { removeEventListener('resize', S.onResize); removeEventListener('orientationchange', S.onResize); }
    if (S.net) { S.net.onDesync = null; S.net.onPeerLeft = null; }
    if (S.touch) { try { app.input.detachTouch && app.input.detachTouch(S.touch); S.touch.unmount(); } catch (e) { /* ignore */ } }
    try { app.keepAwake(false); } catch (e) { /* ignore */ }
    try { app.audio.setSfxOverrides && app.audio.setSfxOverrides(null); } catch (e) { /* ignore */ }
    Resume.detach(); if (S.net) Resume.markOnline(null); else Resume.clear();   // leaving a match on purpose (quit, restart, finish) drops its save; a page RELOAD never gets here, which is what keeps it
    S = null; app.nav.setEnabled(true);
  },
});
