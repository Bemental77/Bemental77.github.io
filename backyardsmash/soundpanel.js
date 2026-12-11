// soundpanel.js — the SOUND panel and the volume helpers every sound control shares (mirrors pokemonarena/js/sound_panel.js + audio_mixer.js for Backyard Kids Smash).
//
//   * Master / Music / Sound effects / Voices sliders, each with - / + buttons (hold = repeat), a drag bar, the mouse wheel (5% per notch), Left / Right (5%) from the keyboard or a
//     controller, and a NN% readout; a MUTE button; a Test sound and a Test voice button; Close. It opens from the audio bar's sound button, the Options screen and the pause menu.
//   * It drives app.settings (masterVol / musicVol / sfxVol / voiceVol / muted) through app.saveSettings(), the same stored setting the always-visible bar, the Options rows, the M key and the
//     other tabs use, so moving any one of them moves all of them (app.on('volume') repaints).
//   * MUTE IS NOT A VOLUME: muted is its own flag; muting never moves a slider (app.applyVolumes -> audio.setMuted ramps the master gain to 0 and back). Dragging MASTER up while muted unmutes.
//   * Controller / keyboard: the panel is its own Nav root while it is open (menus/nav.js); Esc / B closes; the root that was active is restored on close and focus goes back to the opener.
//     While it is open key presses do not reach the game behind it (M, the mute key, still does).
//
// Exports: openSoundPanel(opener) · closeSoundPanel() · isSoundPanelOpen() · toggleSoundPanel(opener) · sliderRow(opts) · pct(key) · setPct(key, p) · stepPct(cur, dir) · setMuted(on) · toggleMute() · SPK_ON / SPK_OFF
import { app, h } from './app.js';
import { Nav } from './menus/nav.js';

export const STEP = 5;                                           // percent per notch / arrow / button press
export const BUSES = Object.freeze([
  { key: 'masterVol', label: 'Master', test: 'uiSelect' },
  { key: 'musicVol', label: 'Music', test: null },
  { key: 'sfxVol', label: 'Sound effects', test: 'hitLight' },
  { key: 'voiceVol', label: 'Voices', test: 'announcer.go' },
]);
const HOLD = { delayMs: 400, intervalMs: 90 };

const clampPct = p => Math.min(100, Math.max(0, Math.round(Number(p) || 0)));
export const pct = key => clampPct((app.settings && app.settings[key] != null ? app.settings[key] : 0) * 100);
/** one step of a percent slider, always landing on a multiple of STEP (a hand-edited 33 steps to 35 / 30) */
export function stepPct(cur, dir) {
  const v = Number(cur) || 0;
  const next = dir < 0 ? Math.ceil(v / STEP) * STEP - STEP : Math.floor(v / STEP) * STEP + STEP;
  return clampPct(next);
}
export function setMuted(on) {
  if (!app.settings) return false;
  app.settings.muted = !!on;
  try { app.audio.unlock && app.audio.unlock(); } catch (e) { /* ignore */ }
  app.saveSettings();
  return app.settings.muted;
}
export function toggleMute() {
  const m = setMuted(!(app.settings && app.settings.muted));
  try { app.toast && app.toast(m ? 'Sound muted (M)' : 'Sound on (M)'); } catch (e) { /* ignore */ }
  return m;
}
/** set a slider (0..100). Moving MASTER up while muted brings the sound back (nobody drags a volume slider to stay silent). Returns the stored percent. */
export function setPct(key, p) {
  if (!app.settings) return 0;
  const v = clampPct(p);
  app.settings[key] = v / 100;
  if (key === 'masterVol' && app.settings.muted && v > 0) { app.settings.muted = false; try { app.audio.unlock && app.audio.unlock(); } catch (e) { /* ignore */ } }
  app.saveSettings();
  return v;
}

export const SPK_ON = '<span class="iso-ico">SND</span>';
export const SPK_OFF = '<span class="iso-ico">MUTE</span>';

/** play the sound that goes with a slider after it is released, so the level is heard (not while muted: the engine is at 0 anyway) */
function playTest(key) {
  const b = BUSES.find(x => x.key === key);
  if (b && b.test) { try { app.audio.unlock && app.audio.unlock(); } catch (e) { /* ignore */ } app.sfx(b.test); }
}

/**
 * One volume row (the Options / pause / panel look: label, <, bar, NN%, >). data-nav + data-nav-adjust, so a controller or the keyboard changes it with Left / Right, a mouse or finger drags the bar
 * (5% steps), the - / + ends repeat while held, the wheel moves it 5% a notch. It repaints itself from app.on('volume') and forgets the listener once it has left the page.
 *   sliderRow({ key, label, sub, extra })  -> HTMLElement (.orow.vrow)
 */
export function sliderRow({ key, label, sub, extra }) {
  const num = h('span', { class: 'num' });
  const bar = h('div', { class: 'bar' }, h('i'));
  const mk = (t, dir) => h('span', { class: 'ar', text: t, role: 'button', 'aria-label': (dir < 0 ? 'Lower ' : 'Raise ') + label });
  const left = mk('<', -1), right = mk('>', 1);
  const row = h('div', { class: 'orow vrow', 'data-nav': true, 'data-nav-adjust': true, role: 'slider', 'aria-label': label + ' volume', 'aria-valuemin': '0', 'aria-valuemax': '100', 'data-vol': key },
    h('b', null, label, sub ? h('small', { text: sub }) : null), h('div', { class: 'val' }, left, bar, num, right), extra || null);
  const paint = () => {
    const p = pct(key), muted = !!(app.settings && app.settings.muted);
    num.textContent = p + '%';                       // the slider keeps its number while muted (the bar is dimmed and the Mute button says so)
    bar.firstChild.style.width = p + '%';
    row.dataset.muted = key === 'masterVol' && muted ? '1' : '0';
    row.setAttribute('aria-valuenow', String(p)); row.setAttribute('aria-valuetext', p + ' percent' + (key === 'masterVol' && muted ? ', muted' : ''));
  };
  const set = p => { setPct(key, p); paint(); };
  const nudge = dir => set(stepPct(pct(key), dir));
  row.addEventListener('nav-adjust', e => { nudge(e.detail.dir); playTest(key); });
  // - / + : one step on press, repeating while held
  let holdT = null, holdI = null;
  const stop = () => { if (holdT) { clearTimeout(holdT); holdT = null; } if (holdI) { clearInterval(holdI); holdI = null; } };
  for (const [el, dir] of [[left, -1], [right, 1]]) {
    el.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.button) return; stop(); nudge(dir); holdT = setTimeout(() => { holdI = setInterval(() => nudge(dir), HOLD.intervalMs); }, HOLD.delayMs); });
    el.addEventListener('pointerup', () => { if (holdT || holdI) { stop(); playTest(key); } });
    for (const t of ['pointerleave', 'pointercancel']) el.addEventListener(t, stop);
    el.addEventListener('click', e => e.stopPropagation());
  }
  // the bar: press / drag
  let drag = false;
  const fromX = x => { const b = bar.getBoundingClientRect(); return Math.round(Math.min(1, Math.max(0, (x - b.left) / Math.max(1, b.width))) * (100 / STEP)) * STEP; };
  bar.style.touchAction = 'none';
  bar.addEventListener('pointerdown', e => { if (e.button) return; e.stopPropagation(); drag = true; try { bar.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } set(fromX(e.clientX)); });
  bar.addEventListener('pointermove', e => { if (drag) set(fromX(e.clientX)); });
  const end = e => { if (!drag) return; drag = false; try { bar.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ } playTest(key); };
  bar.addEventListener('pointerup', end); bar.addEventListener('pointercancel', end);
  bar.addEventListener('click', e => e.stopPropagation());
  let acc = 0;
  row.addEventListener('wheel', e => { if (!e.deltaY) return; e.preventDefault(); acc += e.deltaY; while (Math.abs(acc) >= 100) { nudge(acc < 0 ? 1 : -1); acc -= Math.sign(acc) * 100; } }, { passive: false });
  row.addEventListener('click', e => e.stopPropagation());
  let seen = false;
  const off = app.on('volume', () => { if (row.isConnected) { seen = true; paint(); } else if (seen) off(); });
  paint();
  return row;
}

/* ------------------------------------------------------------------------------------------ the panel */
let P = null;     // { ov, opener, prevRoot, prevEnabled, offs: [] }

export const isSoundPanelOpen = () => !!P;
export function toggleSoundPanel(opener) { return P ? (closeSoundPanel(), false) : (openSoundPanel(opener), true); }

function noteText() {
  const a = app.audio, muted = !!(app.settings && app.settings.muted);
  if (muted) return ['Sound is muted. Unmute to hear music, effects and voices.', 'warn'];
  if (!a || a.stub) return ['The sound engine has not loaded.', 'warn'];
  if (a.state && a.state !== 'running') return ['Sound starts after your first click, tap or key press. A controller button alone cannot start it (a browser rule).', 'warn'];
  return ['Sound is on.', ''];
}

export function openSoundPanel(opener) {
  if (P) return P.ov;
  const prevRoot = Nav.root, prevEnabled = Nav.enabled;
  const note = h('p', { class: 'snd-note', role: 'status', 'aria-live': 'polite' });
  const muteBtn = h('div', { class: 'btn', 'data-nav': true, role: 'button', 'data-snd': 'mute' });
  const paint = () => {
    const m = !!app.settings.muted;
    muteBtn.innerHTML = (m ? SPK_OFF : SPK_ON) + '<span>' + (m ? 'Muted - tap to unmute' : 'Mute') + '</span>';
    muteBtn.setAttribute('aria-pressed', m ? 'true' : 'false'); muteBtn.dataset.muted = m ? '1' : '0';
    const [t, tone] = noteText(); note.textContent = t; note.dataset.tone = tone;
  };
  muteBtn.addEventListener('click', () => { toggleMute(); paint(); });
  const rows = BUSES.map(b => sliderRow({ key: b.key, label: b.label }));
  rows[0].setAttribute('data-nav-default', '');
  const close = h('div', { class: 'btn', 'data-nav': true, role: 'button', text: 'Close', 'data-snd': 'close', onclick: () => closeSoundPanel() });
  const box = h('div', { class: 'snd-box', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Sound' },
    h('h2', { text: 'Sound' }), note, ...rows,
    h('div', { class: 'snd-line' }, muteBtn,
      h('div', { class: 'btn', 'data-nav': true, role: 'button', text: 'Test sound', 'data-snd': 'test', onclick: () => { try { app.audio.unlock && app.audio.unlock(); } catch (e) { /* ignore */ } app.sfx('hitHeavy'); } }),
      h('div', { class: 'btn', 'data-nav': true, role: 'button', text: 'Test voice', 'data-snd': 'testvoice', onclick: () => { try { app.audio.unlock && app.audio.unlock(); } catch (e) { /* ignore */ } app.sfx('announcer.ready'); } })),
    h('div', { class: 'hint', html: '<kbd>M</kbd> mutes and unmutes on any screen. Left / Right (or the stick) change a slider 5%. <kbd>Esc</kbd> closes. Master 70% is the loudness the game always had.' }),
    h('div', { class: 'snd-line' }, close));
  const ov = h('div', { class: 'snd-ov', id: 'soundPanel', 'data-snd-panel': '1' }, box);
  document.body.append(ov);
  P = { ov, opener: opener || null, prevRoot, prevEnabled, offs: [] };
  // backdrop click closes
  ov.addEventListener('pointerdown', e => { if (e.target === ov) closeSoundPanel(); });
  // Esc / B (Nav -> 'nav-back') closes instead of leaving the screen
  ov.addEventListener('nav-back', e => { e.preventDefault(); closeSoundPanel(); });
  // key PRESSES belong to the panel while it is open: keep them from the game behind (the mute key still works). Releases pass, so a key held when the panel opened is not left stuck down.
  const swallow = e => { if (e.code === 'KeyM' || e.ctrlKey || e.metaKey || e.altKey) return; if (/^F\d+$/.test(e.key)) return; e.stopPropagation(); };
  addEventListener('keydown', swallow, true);
  P.offs.push(() => removeEventListener('keydown', swallow, true));
  P.offs.push(app.on('volume', paint));
  P.offs.push(app.on('screen', () => closeSoundPanel(true)));       // another screen took over: just go away
  Nav.mount(ov, { enabled: true });
  paint();
  if (opener && opener.setAttribute) opener.setAttribute('aria-expanded', 'true');
  return ov;
}

export function closeSoundPanel(screenChanged) {
  if (!P) return false;
  const { ov, opener, prevRoot, prevEnabled, offs } = P;
  P = null;
  for (const f of offs) { try { f(); } catch (e) { /* ignore */ } }
  const ours = Nav.root === ov;
  ov.remove();
  if (opener && opener.setAttribute) opener.setAttribute('aria-expanded', 'false');
  if (ours && !screenChanged) {
    if (prevRoot && prevRoot.isConnected) { Nav.mount(prevRoot, { enabled: prevEnabled }); }
    else Nav.unmount();
    if (opener && opener.isConnected && opener.hasAttribute && opener.hasAttribute('data-nav')) requestAnimationFrame(() => { if (opener.isConnected) Nav.focus(opener, { scroll: false, quiet: true }); });
  }
  return true;
}
