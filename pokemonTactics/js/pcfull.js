// pokemonTactics/js/pcfull.js -- FULLSCREEN ON A PC, and the page's own keys (volume, mute, fullscreen). The owner: "having the volume slider handy and full
// screen can be improved on pc".
//
// WHO IT IS FOR. A computer with a mouse and keyboard: the touch pad is off (boot.js touchPad false) and the page is in its full layout (body[data-full="1"],
// screenfit.js createFullscreen) and not laid out as a phone held sideways. Then body[data-pcfull="1"] is set and:
//   * THE PICTURE (pcFullScale). the fill patch: it FILLS the screen's limiting side (the exact fit, nearest neighbour) -- the whole-number rule below was v1.0.2's.
//     The whole screen is the room: no header, no hint lines, a black surround, the picture centred. The scale WAS a WHOLE number of
//     device pixels per source pixel (every GBA pixel the same size: k x k, nearest neighbour), the largest that fits: k = floor(min(W / 240, H / 160)) in device
//     pixels. That is kept while it covers at least PC_WHOLE_MIN (80 %) of the screen's limiting side, which every whole scale from 4 up always does
//     (k / (k + 1) >= 0.8): 1920x1080 -> 6x (1440x960), 1366x768 -> 4x (960x640), 2560x1440 -> 9x (2160x1440, the full height), 1280x720 -> 4x (960x640).
//     Only on a screen under 960 x 640 device pixels can a whole scale leave more than a fifth of the room empty; there the picture fills the room as the
//     windowed page does (screenfit.js fitScale: a whole scale within 6 %, else the exact fit drawn nearest-neighbour, so a source pixel is k or k + 1 device
//     pixels and never blurred). The picture's corner is put on a whole device pixel, so a whole scale really lands every pixel on k x k device pixels.
//   * THE OVERLAY. The header becomes a small panel at the top right that holds only the volume (the audio bar: mute + the master slider) and the exit-fullscreen
//     button, and the Debug report's button (#debugPc, debug_ui.js: Controls is hidden here). It shows when the mouse moves and fades IDLE_MS after it stops (it stays while the pointer is on it or the keyboard is in it); the mouse
//     cursor hides with it, over the picture too.
//   * THE KEYS (pageKeyOf): F toggles fullscreen, - and = (or + and the keypad's - / +) turn the master volume down / up by the mixer's step, and O (the Arena's
//     mute key, sound_system.js) mutes. A key the player has bound to a game action is that action's (the O rule, sound_system.js onKey), so none of these
//     can take a game key away: the defaults (input.js DEFAULT_KEYS) use none of them. Esc leaves the browser's fullscreen (the browser's own key); where the
//     browser is NOT in its own fullscreen while the layout is on (a reload kept the layout, or the browser refused it), boot.js takes Esc before the game
//     reads it as B and leaves the layout.
//   * NO DOUBLE-CLICK. A double-click on the picture does NOT toggle fullscreen: two clicks on an empty cell open the map menu, and two quick
//     clicks on menu rows are two choices, so a double-click is already the game's.
//
// Import-safe in Node: nothing touches window / document unless handed them (tools/pokemonTactics_pcfs_test.mjs imports pcFullScale and pageKeyOf).

import { fitScale, SCREEN_W, SCREEN_H } from '../../pokemonarena/js/screenfit.js';

export const PC_WHOLE_MIN = 0.8;      // a whole scale is kept while it covers at least this fraction of the limiting side (always true from 4x up)
export const IDLE_MS = 2000;          // the overlay and the mouse cursor hide this long after the mouse stopped

/**
 * The picture in PC fullscreen. vw / vh = the viewport in css px, dpr = devicePixelRatio.
 * -> { k, cssW, cssH, whole, left, top }  k = device pixels per source pixel; left / top = the picture's corner in css px, on a whole device pixel.
 */
export function pcFullScale({ vw, vh, dpr = 1 }) {
  // (the fill patch, the owner: "why isnt full screen actually full screen?") the picture FILLS the screen's limiting side: the exact fit, not the whole scale
  // under it (1920x1080 and 2560x1080: 6.75x = 1620x1080, the full height). It is drawn nearest neighbour (image-rendering: pixelated), so a source
  // pixel is k or k + 1 device pixels and never blurred; a room smaller than the picture keeps screenfit.js fitScale's 1:1 floor.
  const d = dpr > 0 ? dpr : 1;
  const exact = Math.min((vw * d) / SCREEN_W, (vh * d) / SCREEN_H);
  let s;
  if (!(exact >= 1)) s = fitScale({ availW: vw, availH: vh, dpr: d });
  else {
    const devW = Math.min(Math.round(vw * d), Math.floor(SCREEN_W * exact + 1e-6)), devH = Math.min(Math.round(vh * d), Math.round((devW * SCREEN_H) / SCREEN_W));
    const k = devW / SCREEN_W;
    s = { k, cssW: devW / d, cssH: devH / d, whole: Math.abs(k - Math.round(k)) < 1e-9 };
  }
  const snap = (v) => Math.max(0, Math.round(v * d) / d);
  return { ...s, left: snap((vw - s.cssW) / 2), top: snap((vh - s.cssH) / 2) };
}

/**
 * What a key does on the page (outside the game's own actions). e = a KeyboardEvent-like { key, code, ctrlKey, metaKey, altKey }.
 * -> 'full' | 'vol-' | 'vol+' | null. (O, the mute, is the Arena sound system's own key and is not repeated here.)
 */
export function pageKeyOf(e) {
  if (!e || e.ctrlKey || e.metaKey || e.altKey) return null;
  const code = e.code || '', key = e.key || '';
  if (code === 'KeyF' || (!code && (key === 'f' || key === 'F'))) return 'full';
  if (code === 'Minus' || code === 'NumpadSubtract' || (!code && (key === '-' || key === '_'))) return 'vol-';
  if (code === 'Equal' || code === 'NumpadAdd' || (!code && (key === '=' || key === '+'))) return 'vol+';
  return null;
}

/** The codes pageKeyOf answers to, for the "a key bound to an action is the action's" check. */
export const PAGE_KEY_CODES = Object.freeze({ full: Object.freeze(['KeyF']), 'vol-': Object.freeze(['Minus', 'NumpadSubtract']), 'vol+': Object.freeze(['Equal', 'NumpadAdd']) });

/**
 * The overlay and the idle cursor. Sets body[data-ui] ("1" = the overlay is showing) and body[data-idle] ("1" = the cursor is hidden) while
 * body[data-pcfull="1"]; outside PC fullscreen both are removed.
 *   top  the header element (the overlay is the header, restyled by the page's CSS)
 * -> { on(v), poke(), state(), dispose() }
 */
export function createPcOverlay({ doc, win, top, idleMs = IDLE_MS }) {
  const body = doc.body;
  let active = false, timer = null, pokes = 0;
  const held = () => {
    try { if (top && (top.matches(':hover') || top.contains(doc.activeElement))) return true; } catch (_e) { /* :hover unsupported */ }
    const panel = doc.getElementById('soundDialog'), ctl = doc.getElementById('controlsDialog');
    return !!((panel && !panel.hidden) || (ctl && !ctl.hidden) || doc.getElementById('debugReportOverlay'));   // (the debug report's window, debug_ui.js)
  };
  const hide = () => {
    timer = null;
    if (!active) return;
    if (held()) { timer = win.setTimeout(hide, idleMs); return; }
    body.dataset.ui = '0'; body.dataset.idle = '1';
  };
  function poke() {
    if (!active) return;
    pokes++;
    body.dataset.ui = '1'; body.dataset.idle = '0';
    if (timer) win.clearTimeout(timer);
    timer = win.setTimeout(hide, idleMs);
  }
  const onMove = (e) => { if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return; poke(); };
  win.addEventListener('pointermove', onMove, true);
  win.addEventListener('pointerdown', onMove, true);
  const onFocusIn = (e) => { if (active && top && top.contains(e.target)) poke(); };
  doc.addEventListener('focusin', onFocusIn);
  function on(v) {
    if (!!v === active) return;
    active = !!v;
    if (timer) { win.clearTimeout(timer); timer = null; }
    if (active) poke(); else { delete body.dataset.ui; delete body.dataset.idle; }
  }
  return {
    on, poke,
    state: () => ({ active, ui: body.dataset.ui === '1', idle: body.dataset.idle === '1', pokes }),
    dispose() { on(false); win.removeEventListener('pointermove', onMove, true); win.removeEventListener('pointerdown', onMove, true); doc.removeEventListener('focusin', onFocusIn); },
  };
}
