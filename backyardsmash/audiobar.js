// audiobar.js — the AUDIO BAR: a volume slider that is on screen on EVERY Backyard Kids Smash screen, with a mute button, the NN% readout and a button that opens the Sound panel.
// Mirrors pokemonarena/js/audiobar.js (+ audiobar.css):
//
//   [ mute ]  [ ----o------ ]  70%  [ sound ]
//
//   * range 0-100, step 5, the readout shows NN%. It drives settings.masterVol (the Master slider of the Options screen and of the Sound panel: moving one moves the others, a reload keeps
//     it, another tab follows through the storage event, see app.js loadSettings). MUTE is its own flag (settings.muted): muting never moves the slider; dragging the slider UP while muted
//     unmutes (nobody drags a volume slider to stay silent). The audio engine ramps every change over 30 ms (click-free) and a soft limiter sits on the master bus (engine/audio.js).
//   * The M key mutes / unmutes on every screen (not while typing in a text box). The sound button opens the Sound panel (soundpanel.js): Master, Music, Sound effects, Voices.
//   * LAYOUT (audiobar.css, one rule per size):
//       menus, wide        bottom-right, a floating bar; every screen reserves a strip under its content so nothing sits behind it; on a touch screen it sits left of the full screen button
//       phone, portrait    the bar spans the bottom (slider stretches)
//       short / narrow     compact: a shorter slider and a narrower NN% readout (the percent is shown at every size)
//       in a match         (battle, the football game) the bar moves to the top right, beside the pause button, smaller and see-through, still with the NN% readout
//   * FOCUS: after a pointer use the control is blurred so the arrow keys / Space / Enter keep driving the game and the menus, not the slider.
//
// initAudioBar(app) is called once from mobile.js (initMobile). Everything is DOM: import-safe, nothing runs at import.
import { h } from './app.js';
import { pct, setPct, toggleMute, setMuted, toggleSoundPanel, isSoundPanelOpen, SPK_ON, SPK_OFF, STEP } from './soundpanel.js';

const ICON_SOUND = '<span class="iso-ico">MIX</span>';

/** the stylesheet is not in index.html's list, so it is linked here (with the build hash, like profiles.css); resolves when it has loaded (or after 1.5 s) so the bar never shows unstyled */
function loadCss() {
  return new Promise(res => {
    if (document.querySelector('link[data-audiobar-css]')) { res(); return; }
    const v = window.__bysVer && window.__bysVer.files && window.__bysVer.files['audiobar.css'];
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.dataset.audiobarCss = '1';
    l.href = new URL('audiobar.css', import.meta.url).href.split('?')[0] + (v ? '?v=' + v : '');
    const done = () => res();
    l.addEventListener('load', done); l.addEventListener('error', done); setTimeout(done, 1500);
    document.head.append(l);
  });
}

const isTextTarget = t => {
  if (!t) return false;
  if (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true;
  return t.tagName === 'INPUT' && !/^(range|checkbox|radio|button|submit)$/i.test(t.type || 'text');
};

export async function initAudioBar(app) {
  await loadCss();
  if (document.getElementById('audioBar')) return document.getElementById('audioBar');
  const body = document.body;

  const mute = h('button', { type: 'button', class: 'ab-btn ab-mute', id: 'abMute', 'aria-pressed': 'false' });
  const range = h('input', { type: 'range', class: 'ab-vol', id: 'abVolume', min: 0, max: 100, step: STEP, value: pct('masterVol'), 'aria-label': 'Volume', title: 'Volume' });
  const out = h('output', { class: 'ab-val', for: 'abVolume', 'aria-hidden': 'true' });
  const snd = h('button', { type: 'button', class: 'ab-btn ab-snd', id: 'abSound', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-label': 'Sound settings', title: 'Sound settings (Master, Music, Effects, Voices)' });
  snd.innerHTML = ICON_SOUND;
  // the hide / show button: only visible in a touch fight (audiobar.css), where the bar starts hidden so it is never in the way of the controls
  const tog = h('button', { type: 'button', class: 'ab-btn ab-tog', id: 'abToggle', 'aria-expanded': 'false', 'aria-label': 'Show the volume controls', title: 'Volume' });
  tog.innerHTML = '<span class="iso-ico">VOL</span>';
  const el = h('div', { id: 'audioBar', class: 'audiobar', role: 'group', 'aria-label': 'Sound', 'data-open': '0' }, tog, mute, range, out, snd);
  body.append(el);
  let idleT = 0;
  const setOpen = on => {
    clearTimeout(idleT);
    el.dataset.open = on ? '1' : '0';
    tog.firstChild.textContent = on ? 'HIDE' : 'VOL';
    tog.setAttribute('aria-expanded', on ? 'true' : 'false');
    tog.setAttribute('aria-label', on ? 'Hide the volume controls' : 'Show the volume controls');
    if (on) idleT = setTimeout(function again() { if (isSoundPanelOpen() || el.matches(':active, :focus-within')) idleT = setTimeout(again, 2500); else setOpen(false); }, 5000);
  };
  tog.addEventListener('click', e => { setOpen(el.dataset.open !== '1'); if (e.detail > 0) tog.blur(); });
  for (const t of ['pointerdown', 'input', 'click']) el.addEventListener(t, () => { if (el.dataset.open === '1') setOpen(true); });   // any use keeps it open for another 5 s
  app.on('screen', () => setOpen(false));   // every screen starts with the bar put away (it only matters in a touch fight)

  // the page under the bar (the game, the touch controller) must not take a press on the bar for its own
  el.addEventListener('pointerdown', e => e.stopPropagation());
  el.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });

  const handBack = () => { const a = document.activeElement; if (a && a !== body && el.contains(a) && a.blur) a.blur(); };

  function paint() {
    const s = app.settings; if (!s) return;
    const m = !!s.muted, p = pct('masterVol');
    el.dataset.muted = m ? '1' : '0';
    mute.innerHTML = m ? SPK_OFF : SPK_ON;
    mute.setAttribute('aria-pressed', m ? 'true' : 'false');
    mute.setAttribute('aria-label', m ? 'Unmute sound' : 'Mute sound');
    mute.title = (m ? 'Unmute' : 'Mute') + ' (M)';
    if (String(range.value) !== String(p)) range.value = String(p);
    range.setAttribute('aria-valuetext', p + ' percent' + (m ? ', muted' : ''));
    out.textContent = p + '%';
    snd.setAttribute('aria-expanded', isSoundPanelOpen() ? 'true' : 'false');
  }

  range.addEventListener('input', () => { setPct('masterVol', range.value); });
  for (const t of ['pointerup', 'pointercancel']) range.addEventListener(t, () => setTimeout(handBack, 0));
  mute.addEventListener('click', e => { toggleMute(); if (e.detail > 0) handBack(); });
  snd.addEventListener('click', e => { toggleSoundPanel(snd); if (e.detail > 0 && !isSoundPanelOpen()) handBack(); paint(); });

  // the M key: mute / unmute on every screen (a slider that has the focus still lets it through; a text box does not)
  document.addEventListener('keydown', e => {
    if (e.code !== 'KeyM' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (isTextTarget(e.target)) return;
    toggleMute();
  });

  app.toggleMute = toggleMute;
  app.setMuted = setMuted;
  app.setMasterVolume = p01 => setPct('masterVol', Math.round(Number(p01) * 100));
  app.audioBar = { el, paint, openPanel: () => toggleSoundPanel(snd) };
  app.on('volume', paint);
  paint();
  return el;
}
