// mobile.js — phone / tablet support for the app shell: touch detection (app.touchMode), fullscreen button + landscape lock,
// gesture guards (no pinch / double-tap zoom, no long-press menu, no pull-to-refresh), screen wake lock during battles; starts the audio bar (audiobar.js).
// initMobile(app) is called once from app.boot(). Everything is optional: if a browser lacks an API the feature is skipped.
//
// URL overrides for testing on a desktop:  ?touch=1 (force the on-screen controls)   ?touch=0 (never show them)

export function initMobile(app) {
  const doc = document, body = doc.body, de = doc.documentElement;
  const qs = new URLSearchParams(location.search);
  const mq = q => { try { return matchMedia(q).matches; } catch (e) { return false; } };
  const coarse = mq('(pointer: coarse)') || mq('(any-pointer: coarse)');
  const finePrimary = mq('(hover: hover) and (pointer: fine)');
  const ua = navigator.userAgent || '';
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => mq('(display-mode: fullscreen)') || mq('(display-mode: standalone)') || navigator.standalone === true;
  app.isIOS = iOS;
  app.touchSeen = false;

  // ------------------------------------------------------------ touch mode
  app.touchMode = () => {
    const q = qs.get('touch');
    if (q === '1') return true;
    if (q === '0') return false;
    const u = app.settings && app.settings.touchUI;
    if (u === 'on') return true;
    if (u === 'off') return false;
    return (coarse && !finePrimary) || app.touchSeen;
  };
  app.refreshTouch = () => {
    const on = app.touchMode();
    body.dataset.touch = on ? '1' : '0';
    if (app.input) app.input.touchAvailable = on;
    updateFsButton();
    app.emit('touchmode', on);
  };
  addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') { if (!app.touchSeen) { app.touchSeen = true; app.refreshTouch(); } }
    else if (e.pointerType === 'mouse' && app.touchSeen && finePrimary && body.dataset.screen !== 'battle') { app.touchSeen = false; app.refreshTouch(); }
  }, { capture: true, passive: true });

  // ------------------------------------------------------------ fullscreen
  const fsEl = () => doc.fullscreenElement || doc.webkitFullscreenElement || null;
  app.canFullscreen = () => !!(de.requestFullscreen || de.webkitRequestFullscreen);
  app.isFullscreen = () => !!fsEl() || standalone();
  app.enterFullscreen = async () => {
    if (app.isFullscreen()) return true;
    if (!app.canFullscreen()) {
      if (iOS) app.toast('iPhone / iPad: tap Share, then "Add to Home Screen" to play full screen', 6000);
      else app.toast('This browser has no full screen mode for web pages', 3500);
      return false;
    }
    try {
      const rq = de.requestFullscreen || de.webkitRequestFullscreen;
      const r = rq.call(de, { navigationUI: 'hide' });
      if (r && r.then) await r;
    } catch (e) { return false; }
    try { if (screen.orientation && screen.orientation.lock && app.touchMode()) await screen.orientation.lock('landscape'); } catch (e) { /* not allowed / not supported */ }
    return true;
  };
  app.exitFullscreen = async () => {
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) { /* ignore */ }
    try { const x = doc.exitFullscreen || doc.webkitExitFullscreen; if (fsEl() && x) { const r = x.call(doc); if (r && r.then) await r; } } catch (e) { /* ignore */ }
  };
  app.toggleFullscreen = () => (fsEl() ? app.exitFullscreen() : app.enterFullscreen());

  const ICON_IN = '<span class="iso-ico">FULL</span>';
  const ICON_OUT = '<span class="iso-ico">EXIT</span>';
  const fsBtn = doc.createElement('button');
  fsBtn.type = 'button'; fsBtn.className = 'fs-btn'; fsBtn.setAttribute('aria-label', 'Toggle full screen');
  fsBtn.addEventListener('click', e => { e.stopPropagation(); app.toggleFullscreen(); });
  fsBtn.addEventListener('pointerdown', e => e.stopPropagation());
  body.append(fsBtn);
  function updateFsButton() {
    const full = !!fsEl();
    fsBtn.innerHTML = full ? ICON_OUT : ICON_IN;
    fsBtn.title = full ? 'Exit full screen' : 'Full screen';
    fsBtn.hidden = !app.touchMode() || standalone();
    body.dataset.fsbtn = fsBtn.hidden ? '0' : '1';       // the audio bar (audiobar.css) sits left of this button when it is shown
  }
  doc.addEventListener('fullscreenchange', updateFsButton);
  doc.addEventListener('webkitfullscreenchange', updateFsButton);
  // ------------------------------------------------------------ SOUND: the always-visible volume bar (slider + mute + NN% + Sound panel button) and the M key live in audiobar.js; app.toggleMute / app.setMuted / app.setMasterVolume are set there.
  // A module of its own, so a fault in it cannot take the rest of the mobile support down.
  import('./audiobar.js').then(m => m.initAudioBar(app)).catch(e => console.error('[shell] audiobar.js', e));

  // a rotate hint for a phone held upright during a battle (CSS shows it only then)
  const rot = doc.createElement('div');
  rot.className = 'rotate-hint'; rot.innerHTML = 'Turn your phone sideways';
  body.append(rot);

  // ------------------------------------------------------------ gesture guards
  doc.addEventListener('gesturestart', e => e.preventDefault());
  doc.addEventListener('contextmenu', e => { if (app.touchMode() && !/^(INPUT|TEXTAREA)$/.test((e.target && e.target.tagName) || '')) e.preventDefault(); });
  // (double-tap zoom is switched off by `touch-action: manipulation` + the viewport meta, so quick taps on different buttons are never swallowed)

  // ------------------------------------------------------------ screen wake lock (a battle must not dim the phone)
  let lock = null, want = false;
  const takeLock = async () => { try { if (want && !lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch (e) { lock = null; } };
  app.keepAwake = on => { want = !!on; if (on) takeLock(); else if (lock) { try { lock.release(); } catch (e) { /* ignore */ } lock = null; } };
  doc.addEventListener('visibilitychange', () => { if (!doc.hidden) takeLock(); });

  // ------------------------------------------------------------ first state
  app.refreshTouch();
  app.on('screen', () => updateFsButton());
}
