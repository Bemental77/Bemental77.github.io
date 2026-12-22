// pokemonTactics/js/boot.js -- page controller for /pokemonTactics/ (plan.md §2 Files: "Page glue").
//
// Fetches the SoulGold v1.1.1 ROM the site already serves (the Arena's loader, unchanged: progress bar, length + header + SHA-256 gate, and the Arena's
// cached copy, so both games share one download: pokemonarena/js/romcache.js), builds the stage from it (game.js), runs the state machine (model.js) on a
// fixed 59.7275 Hz clock, draws every frame from the ROM (screen.js) and carries out the few effects the model asks for (the Controls panel). Input is
// the Arena's input layer with its own bindings key (tactics.bindings): keyboard, mouse, touch and controller arrive as the same actions; a click or a tap
// on the picture is handed to the model as a logical 240x160 point. Fullscreen is the Arena's switch with its own key (tactics.fullscreen).
//
// THE ONLY DOM is the Arena's allowed chrome (pokemonarena/INAPP.md rule 2): the header (Home, Fullscreen, Controls), the touch pad, the status / hint
// lines, the screen-reader live region, the Controls panel and the ROM error screen. Everything a player chooses is drawn in the picture.
//
// Import-safe in Node: nothing runs unless `document` exists.
//
// Test hook: window.__tacticsHub = { state: 'boot' | 'ready' | 'error', kind, error, seed, model(), view(), press(a), pointer(ev), tick(n), pause(v),
//   hash(), commands(), replayHash(), frameHash(), canvasHash(), words(), said(), entry(), type(input), me(), account(), debugParts(), debugRun() }
//
// THE DEBUG REPORT (debug_report.js, debug_ui.js): the Controls panel's "Debug report" button (and a Debug button where Controls is hidden: fullscreen held sideways, fullscreen on a PC)
// downloads one JSON file: the version, the rules and their features, the save schema, the device, the scene, THE BATTLE (its seed and every command,
// which tools/pokemonTactics_debug_replay.mjs replays in Node), the saves as stored, the last errors with their stacks, the recent input, the sound and
// the frame timing. Nothing is sent anywhere; no ROM bytes are in it. The rings it reads are filled here (loopFault, the presses, the clock).
//
// THE ARENA ACCOUNT (account.js): the page opens the Arena's own profile store (pokemonarena/js/store.js, the same IndexedDB as /pokemonarena/) and
// hands the active trainer to the campaign (C.setMe): the world-map marker, the battle intro's front figure, the TRAINER screen. SAVE there writes back
// through trainer_store.js (name + card only). Another tab's change arrives on the store's channel and is shown at once. Tactics' own record (battles
// won / lost) is localStorage tactics.stats.v1, beside the profile, never inside it. While the Arena's text entry is open, a real keyboard types.

import { loadVerifiedRom } from '../../pokemonarena/js/romfetch.js';
import { describeRomError, showRomError } from '../../pokemonarena/js/rom_error.js';
import { fitPicture, createFullscreen, stackBelow } from '../../pokemonarena/js/screenfit.js';
import { landFit } from './landfit.js';
import { createControlsDialog } from '../../pokemonarena/js/controls_dialog.js';
import { deviceAfter, helpScreenOf, helpList, listText, guideRows, sideRoom, fullRoom } from './ctrlhelp.js';   // THE KEYS LIST + the Controls panel's guide
import { speakEntry } from '../../pokemonarena/js/textentry.js';
import { buildCampaignGame } from './campaign_game.js';
import { applyStoryParts, PART_FILE } from './story_parts.js';   // [story:parts]
import { decodeSave, encodeSave } from './progress.js';
import { fallbacks, word, WORDS, HINTS, versionLabel } from './words.js';   // [genre:danger] (word)
import { GAME_VERSION } from './version.js';
import { meOf, patchOf, statsOf, bumpStats, parseStats, STATS_KEY } from './trainer.js';
import { roomFromQuery } from './versus_link.js';
import { createPresenter, keyOf } from './present.js';
import { RULES_VERSION, GENRE_RULES, RULE_FEATURES } from './sim.js';
import { SAVE_SCHEMA, SAVE_SCHEMAS_READ } from './progress.js';
import { createDebugLog, sceneOf, battleOf, safe, CATCH_UP } from './debug_report.js';
import { createDebugUi } from './debug_ui.js';
import { pcFullScale, pageKeyOf, PAGE_KEY_CODES, createPcOverlay } from './pcfull.js';   // FULLSCREEN ON A PC + the page's own keys (volume, fullscreen)
import { createPadLayout } from './padlayout.js';   // THE PLAYER'S OWN TOUCH-CONTROLS LAYOUT + its editor (Controls > Edit touch controls, or hold an empty spot)

export const GBA_FPS = 59.7275;                 // the hardware frame rate: the game's clock (animations), not a speed-up knob
const STEP_MS = 1000 / GBA_FPS;
export const BINDINGS_KEY = 'tactics.bindings';
export const FULL_KEY = 'tactics.fullscreen';
export const RETRY_KEY = 'tactics.rom.retry';
const SCREEN_W = 240, SCREEN_H = 160;

/** ?seed=<u32> (a test's fixed game) -> that seed; otherwise null (a fresh one is drawn). */
export function seedFromQuery(search) {
  const m = /[?&]seed=(\d{1,10})(?:&|$)/.exec(String(search || ''));
  if (!m) return null;
  const v = Number(m[1]);
  return Number.isInteger(v) && v >= 0 && v <= 0xffffffff ? v >>> 0 : null;
}

const hasDom = typeof document !== 'undefined' && typeof window !== 'undefined';

async function main() {
  const early = { got: 0, total: 0, onProgress: null };
  const earlyLoad = loadVerifiedRom({ deferVerify: true, onProgress: (got, total) => { early.got = got; early.total = total; if (early.onProgress) early.onProgress(got, total); } });
  earlyLoad.catch(() => { /* load() awaits it and shows the error screen */ });
  const [inputMod, nav] = await Promise.all([import('../../pokemonarena/js/input.js').catch(() => ({})), import('../../pokemonarena/js/uinav.js').catch(() => ({}))]);
  const $ = (id) => document.getElementById(id);
  const canvas = $('hub'), ctx = canvas.getContext('2d', { alpha: false });
  const els = { exportBtn: $('exportBtn'), importBtn: $('importBtn'), exportRow: $('exportRowBtn'), importRow: $('importRowBtn'), exportDlg: $('exportDlgBtn'), importDlg: $('importDlgBtn'), saveRow: $('saveRow'), boot: $('boot'), bar: $('bar'), bootText: $('bootText'), err: $('error'), errTitle: $('errTitle'), errMsg: $('errMsg'), errDetail: $('errDetail'), retry: $('retry'), status: $('romStatus'), top: $('top'), padA: $('dpad'), padB: $('ab'), controls: $('controlsBtn'), live: $('live'), dialog: $('controlsDialog'), keys: $('keys'), note: $('note') };
  const hook = window.__tacticsHub = { state: 'boot', kind: null, error: null, version: GAME_VERSION };
  const dlog = createDebugLog({ now: () => performance.now() });           // THE DEBUG REPORT's rings (faults, console, input, frames)
  const input = typeof inputMod.createInput === 'function' ? inputMod.createInput({ storageKey: BINDINGS_KEY }) : null;
  const session = (() => { try { return window.sessionStorage; } catch (_e) { return null; } })();
  let game = null, T = null, model = null, G = null, C = null, camp = null, touchPad = false, dialogOpen = false, errNav = null, acct = null, lookOf = () => null;
  const pres = createPresenter();                            // present.js: every screen change fades / wipes as the ROM's do (no cuts)
  let audio = null, anim = null, lastAction = null;          // SOUND (audio.js: the Arena's sound system, the ROM's songs); null until it loads, and the game runs without it
  const mbs = (n) => (n / 1048576).toFixed(1);

  /* ---- VERSUS (versus_boot.js, loaded on first use): while it is open it owns the picture and the input; leaving returns to the title ---- */
  let vs = null, vsSha = '';
  let hintMode = 'game';                         // the keys list's VERSUS mode: 'game' | VERSUS 'lobby' | VERSUS 'battle' (draw() follows it)
  const vsOn = () => !!(vs && vs.active());
  async function openVersus(at) {
    try {
      if (!vs) { const m = await import('./versus_boot.js'); vs = m.createVersusHost({ G, win: window, romSha: vsSha, onExit: () => { hook.versus = false; } }); }
      await vs.open(at || {});
      hook.versus = true;
    } catch (e) { loopFault('versus', e); }
  }
  const TEXT_KEYS = { Backspace: 'backspace', Enter: 'enter', Escape: 'escape', Delete: 'delete', ArrowLeft: 'left', ArrowRight: 'right', Home: 'home', End: 'end' };
  window.addEventListener('keydown', (e) => {
    if (!vsOn() || !vs.wantsText() || dialogOpen || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const k = e.key;
    if (typeof k === 'string' && k.length === 1) vs.type({ text: k }); else if (TEXT_KEYS[k]) vs.type({ key: TEXT_KEYS[k] }); else return;
    e.preventDefault(); e.stopPropagation();
  }, true);
  window.addEventListener('paste', (e) => { if (!vsOn() || !vs.wantsText()) return; const t = e.clipboardData ? e.clipboardData.getData('text') : ''; if (t) { e.preventDefault(); const m = /[?&](?:room|np)=([A-Za-z0-9]{4,8})/.exec(t); vs.type({ text: m ? m[1] : t }); } });
  /* ---- (end VERSUS) ---- */

  /* ---- errors: the Arena's one error experience ---- */
  function showError(info) {
    hook.state = 'error'; hook.kind = info.kind || 'internal'; hook.error = info.message;
    canvas.hidden = true;
    showRomError(els, info);
    document.body.dataset.state = 'error';
    if (els.live) els.live.textContent = '';
    if (input && nav && typeof nav.enableDomNav === 'function') {
      if (!errNav) { try { errNav = nav.enableDomNav(els.err, { input, onBack: () => { location.href = '/'; } }); } catch (_e) { errNav = null; } }
      if (errNav) { try { errNav.focusFirst(); } catch (_e) { /* ignore */ } }
    }
    fit();
  }

  /* ---- the picture's size, fullscreen ---- */
  const coarse = () => !!window.matchMedia && (window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(hover: none)').matches);
  // FULLSCREEN ON A PC (pcfull.js): the touch pad off, the full layout on, not a phone held sideways -> body[data-pcfull="1"]: the whole screen is the
  // picture's (the largest whole scale, centred on black), the header becomes the overlay (volume + exit) that shows on a mouse move, the cursor hides when idle
  const pcOverlay = createPcOverlay({ doc: document, win: window, top: els.top });
  // [optguide] OPTIONS > SOUND MONO: the speakers' input mixed down to one channel (the Web Audio destination's own down-mix); STEREO: as the music sends it
  function applyMono() {
    try {
      const mono = !!(camp && camp.mono), ax = audio && audio.sys && audio.sys.mixer && typeof audio.sys.mixer.ctx === 'function' ? audio.sys.mixer.ctx() : null;
      if (!ax || !ax.destination || ax.__tacticsMono === mono) return;
      ax.destination.channelCountMode = 'explicit'; ax.destination.channelInterpretation = 'speakers'; ax.destination.channelCount = mono ? 1 : 2; ax.__tacticsMono = mono;
    } catch (_e) { /* ignore */ }
  }
  let mixFns = null;                                                           // audio_mixer.js { toPercent, fromPercent, VOLUME_STEP }, once the sound is up
  const pcFullWanted = () => { const b = document.body.dataset; const de = document.documentElement; return b.full === '1' && !touchPad && b.state !== 'error' && !(de.clientWidth > window.innerHeight && window.innerHeight < 560); };
  /* ---- THE KEYS LIST (ctrlhelp.js): one action a line, the bound key as a key cap + plain words, for the SCREEN in use and the DEVICE CLASS in use
   *      (keyboard / controller / touch; a mouse never changes it, so the list does not flip). On a PC window with room it is a panel BESIDE the picture
   *      (body[data-keys="side"]; the picture never gets smaller than it was with the old line under it: ctrlhelp.js sideRoom), else it is under the picture
   *      (data-keys="below"); in PC fullscreen it sits in the black margin when that is wide enough (fullRoom), else it is hidden ("off"). Its Hide / Keys
   *      button is remembered (localStorage tactics.keyshelp). A touch screen keeps its layout (the pad is on, the line hidden, as before). ---- */
  const KEYS_HIDE_KEY = 'tactics.keyshelp', NOTE_KEY = 'tactics.ctlnote';
  const local = (() => { try { return window.localStorage; } catch (_e) { return null; } })();
  const lget = (k) => { try { return local ? local.getItem(k) : null; } catch (_e) { return null; } };
  const lput = (k, v) => { try { if (local) local.setItem(k, v); } catch (_e) { /* storage refused: it lasts this visit */ } };
  // note: the title's once-only pointer to the Controls button (drawn in the picture); noteShown: it has been on the screen, so leaving the title retires it
  const kh = { device: 'keyboard', screen: 'menu', hidden: lget(KEYS_HIDE_KEY) === '0', sig: '', list: null, note: lget(NOTE_KEY) !== '1', noteShown: false, helpSig: '' };
  const khIo = {
    glyph: (a, d) => { try { return input ? input.glyph(a, d) : ''; } catch (_e) { return ''; } },
    codes: (a) => { try { return (input.bindings.get().keyboard || {})[a] || []; } catch (_e) { return []; } },
    label: (c) => { try { return input.keyLabel(c); } catch (_e) { return c; } },
  };
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; };
  const capsEl = (caps) => { const s = mk('span', 'kh-caps'); caps.forEach((c, i) => { if (i) s.append(mk('span', 'kh-or', '/')); s.append(mk('kbd', null, c)); }); return s; };
  function khPaint(force) {
    const keysEl = els.keys; if (!keysEl) return;
    const list = helpList(kh.screen, kh.device, khIo), sig = JSON.stringify([list, kh.hidden]);
    if (!force && sig === kh.sig) return;
    kh.sig = sig; kh.list = list;
    const H = HINTS.help;
    const tog = mk('button', 'kh-tog', kh.hidden ? H.show : H.hide);
    tog.type = 'button'; tog.id = 'keysToggle'; tog.setAttribute('aria-expanded', kh.hidden ? 'false' : 'true'); tog.setAttribute('aria-label', kh.hidden ? H.showLabel : H.hideLabel); tog.title = tog.getAttribute('aria-label');
    tog.addEventListener('click', (e) => { khHide(!kh.hidden); if (e.detail > 0) setTimeout(focusCanvas, 0); });
    const head = mk('div', 'kh-head');
    if (!kh.hidden) { const t = mk('span', 'kh-title', list.title); if (list.device !== 'keyboard') t.prepend(mk('span', 'kh-dev', list.head + ': ')); head.append(t); }
    head.append(tog);
    const parts = [head];
    if (!kh.hidden) {
      const ul = mk('ul', 'kh-list');
      for (const r of list.rows) { const li = mk('li'); li.dataset.keys = r.keys; li.append(capsEl(r.caps), mk('span', 'kh-do', r.text)); ul.append(li); }
      parts.push(ul);
      if (list.mouse) parts.push(mk('p', 'kh-mouse', list.mouse));
    }
    keysEl.replaceChildren(...parts);
    keysEl.dataset.device = list.device; keysEl.dataset.screen = list.screen; keysEl.dataset.hintSource = list.device;
    keysEl.setAttribute('aria-label', (list.device === 'keyboard' ? list.head : list.head) + ': ' + list.title);
  }
  // THE TOUCH PAD'S NAMES (words.js HINTS.pad): each button's aria-label and title say what it does, starting with the word printed on it
  for (const [btn, t] of Object.entries(HINTS.pad)) { const e = document.querySelector('.pbtn[data-btn="' + btn + '"]'); if (e) { e.setAttribute('aria-label', t); if (!/^(up|down|left|right)$/.test(btn)) e.title = t; } }
  function khHide(v) { kh.hidden = !!v; lput(KEYS_HIDE_KEY, kh.hidden ? '0' : '1'); khPaint(); fit(); }
  // the screen changed: the list follows (its height may change; nothing else moves: beside the picture it is its own column, under it it holds its height)
  function khScreen(s) { if (s !== kh.screen) { kh.screen = s; khPaint(); } }
  // a real change of device class (keyboard <-> controller <-> touch): the list in that device's words. No re-fit here: the pad's own switch (padTo) re-fits
  // after its delay, and keyboard <-> controller lays out the same
  function khDevice(d) { if (d !== kh.device) { kh.device = d; khPaint(); khApplyHelp(); } }
  // THE KEY HINTS IN THE PICTURE (ctrlhelp.js pictureHints, drawn by campaign_screen.js): the bound A and START keys on a keyboard only; the title's note
  function khApplyHelp() {
    if (!G || typeof G.setHelp !== 'function') return;
    const h = { keys: kh.device === 'keyboard' ? { a: khIo.glyph('a', 'keyboard'), start: khIo.glyph('start', 'keyboard') } : null, note: kh.note };
    const sig = JSON.stringify(h); if (sig === kh.helpSig) return;
    kh.helpSig = sig; G.setHelp(h);
  }
  function khPlace(mode) {
    const b = document.body, k = els.keys; if (!k) return;
    if (b.dataset.keys !== mode) b.dataset.keys = mode;
    b.dataset.keyshide = kh.hidden ? '1' : '0';
    const play = document.getElementById('play');
    if (mode === 'side') { if (play && k.parentElement !== play) play.appendChild(k); }
    else if (els.status && k.previousElementSibling !== els.status) els.status.after(k);
    if (mode !== 'full') { k.style.left = ''; k.style.top = ''; k.style.width = ''; }
  }
  // the room beside the picture in a PC window (fitPicture's own measures: the body's gutters, the canvas border, the header, the status line)
  function sideRoomNow() {
    const de = document.documentElement, vw = de.clientWidth, vh = window.innerHeight;
    if (vw > vh && vh < 560) return null;                                      // a phone held sideways (fitPicture's landscape)
    const px = (v) => parseFloat(v) || 0, bs = window.getComputedStyle(document.body), cs = window.getComputedStyle(canvas);
    const topH = els.top ? els.top.offsetHeight : 0;
    const availW = vw - px(bs.paddingLeft) - px(bs.paddingRight) - px(cs.borderLeftWidth) - px(cs.borderRightWidth);
    const availH = vh - (topH > 0 ? topH + 16 : 0) - stackBelow(window, [els.status]) - 12;
    return sideRoom({ availW, availH, dpr: window.devicePixelRatio || 1 }, kh.hidden);
  }
  // THE TOUCH-CONTROLS LAYOUT (padlayout.js): every fit lays the STANDARD layout out (clear, then fitPicture), and then the player's own layout for this
  // orientation, if one is saved, is put over it (apply). While the editor is open the game is paused and ignores input, as behind the Controls panel.
  const padLayout = createPadLayout({ doc: document, win: window, storage: (() => { try { return window.localStorage; } catch (_e) { return null; } })(), words: HINTS.padEdit,
    refit: () => fit(), blocked: () => dialogOpen,
    onEditing: (on) => { dialogOpen = on; if (input) input.setEnabled(!on); if (!on) setTimeout(() => { if (!dialogOpen) focusCanvas(); }, 0); } });
  hook.padLayout = padLayout;
  function fit() {
    const pc = pcFullWanted(), body = document.body;
    if (pc) body.dataset.pcfull = '1'; else delete body.dataset.pcfull;          // first: the lines under the picture are measured as the layout they are in
    const ready = body.dataset.state === 'ready';
    const side = ready && !pc && !touchPad && kh.device !== 'touch' ? sideRoomNow() : null, beside = !!(side && side.side);
    khPlace(pc ? 'full' : beside ? 'side' : 'below');
    padLayout.clear();
    // the lines under the picture: the ROM line, the save row (upright only: it is measured as the layout it is in, so a turn of the phone that changes
    // the layout lays the page out once more), the keys list
    const hintNow = () => (ready ? (touchPad ? Math.max(44, stackBelow(window, [els.status])) + stackBelow(window, [els.saveRow]) : stackBelow(window, beside ? [els.status, els.saveRow] : [els.status, els.saveRow, els.keys])) : 0);
    const lay0 = body.dataset.layout + '/' + body.dataset.pad;
    hook.scale = fitPicture({ doc: document, win: window, canvas, top: els.top, padA: els.padA, padB: els.padB, touchPad, hint: hintNow() });
    if (body.dataset.layout + '/' + body.dataset.pad !== lay0) hook.scale = fitPicture({ doc: document, win: window, canvas, top: els.top, padA: els.padA, padB: els.padB, touchPad, hint: hintNow() });
    // (the sideways fill) A PHONE HELD SIDEWAYS (js/landfit.js): the picture fills the height between the columns; the arms give way to it (52 .. 44 px), the ROM
    // line takes no height and shows under the picture only where it fits. fitPicture above set data-layout, so the stylesheet is already the sideways one.
    if (touchPad && !pc && body.dataset.layout === 'landscape') {
      const px = (v) => parseFloat(v) || 0, bs = window.getComputedStyle(body), topH = els.top ? els.top.offsetHeight : 0;
      const room = { vw: document.documentElement.clientWidth, vh: window.innerHeight, dpr: window.devicePixelRatio || 1, header: topH > 0 ? topH + (px(bs.rowGap) || 8) : 0,
        padTop: px(bs.paddingTop), padBottom: px(bs.paddingBottom), sideX: px(bs.paddingLeft) + px(bs.paddingRight) };
      let lf = landFit(room);
      body.style.setProperty('--larm', lf.arm + 'px');
      const st = els.status;
      if (st && ready) lf = landFit({ ...room, romH: st.offsetHeight, romBottom: px(window.getComputedStyle(st).bottom) });
      body.dataset.romline = !ready || lf.romLine ? 'on' : 'off';
      canvas.style.width = lf.cssW + 'px'; canvas.style.height = lf.cssH + 'px';
      hook.scale = { k: lf.k, cssW: lf.cssW, cssH: lf.cssH, whole: Math.abs(lf.k - Math.round(lf.k)) < 1e-9, arm: lf.arm, fills: lf.fills };
    } else { body.style.removeProperty('--larm'); delete body.dataset.romline; }
    if (beside) { canvas.style.width = side.scale.cssW + 'px'; canvas.style.height = side.scale.cssH + 'px'; hook.scale = side.scale; }
    // (v2 playtest) the touch pad's hint: the pad's ROM line keeps a fixed height (index.html) and the picture leaves it
    if (pc) {
      const vw = document.documentElement.clientWidth, s = pcFullScale({ vw, vh: window.innerHeight, dpr: window.devicePixelRatio || 1 });
      canvas.style.width = s.cssW + 'px'; canvas.style.height = s.cssH + 'px'; canvas.style.left = s.left + 'px'; canvas.style.top = s.top + 'px';
      hook.scale = s;
      const fr = ready && kh.device !== 'touch' ? fullRoom({ vw, picLeft: s.left, picW: s.cssW, picTop: s.top }, kh.hidden) : { show: false };
      if (fr.show && els.keys) { khPlace('full'); els.keys.style.left = fr.left + 'px'; els.keys.style.top = fr.top + 'px'; els.keys.style.width = fr.width + 'px'; } else khPlace('off');
    } else { canvas.style.left = ''; canvas.style.top = ''; padLayout.apply(); }
    pcOverlay.on(pc);
  }
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', fit);
  const focusCanvas = () => { try { if (!canvas.hidden) canvas.focus({ preventScroll: true }); } catch (_e) { /* ignore */ } };
  // the game keeps the keyboard after a fullscreen switch: the button gives the focus back to the picture (Enter / Space are A, and on a focused
  // button they pressed it again and LEFT fullscreen instead of choosing)
  hook.fullscreen = createFullscreen({ doc: document, win: window, buttons: [$('fullBtn'), $('fullExit')], onChange: () => { fit(); focusCanvas(); }, storage: session, key: FULL_KEY });
  for (const b of [$('fullBtn'), $('fullExit')]) if (b) b.addEventListener('click', () => setTimeout(focusCanvas, 0));
  document.addEventListener('fullscreenchange', () => setTimeout(fit, 120)); document.addEventListener('webkitfullscreenchange', () => setTimeout(fit, 120));

  /* ---- THE DEBUG REPORT's buttons (the Controls panel's, the fullscreen corner's, the PC fullscreen overlay's): wired before the ROM loads, so a ROM error can be reported too ---- */
  const dbg = createDebugUi({ doc: document, win: window, log: dlog, collect: () => collectDebug(), hook });
  for (const id of ['debugBtn', 'debugFull', 'debugPc']) { const b = $(id); if (b) b.addEventListener('click', () => setTimeout(() => { if (!dbg.open()) focusCanvas(); }, 0)); }
  // THE PAGE'S OWN KEYS (pcfull.js pageKeyOf): F = fullscreen, - / = = master volume down / up (O = mute is the Arena sound system's). A key the player has
  // bound to a game action stays that action's; nothing here while a panel, a text entry or the Controls panel's key capture has the keyboard.
  window.addEventListener('keydown', (e) => {
    const what = pageKeyOf(e);
    if (!what || e.defaultPrevented || dialogOpen || dbg.open() || e.isComposing || e.keyCode === 229) return;
    if (what === 'full' && e.repeat) return;
    try { if (typeof inputMod.isTextTarget === 'function' && e.target && e.target !== document.body && inputMod.isTextTarget(e.target)) return; } catch (_e) { /* ignore */ }
    if ((G && typeof G.entry === 'function' && G.entry()) || (vsOn() && vs.wantsText())) return;
    if (document.body.dataset.state !== 'ready') return;
    if (input) {
      if (input.capturing) return;
      try { const kb = input.bindings.get().keyboard || {}; if (e.code && PAGE_KEY_CODES[what].includes(e.code) && Object.values(kb).some((l) => Array.isArray(l) && l.includes(e.code))) return; } catch (_e) { /* the defaults use none of these keys */ }
    }
    e.preventDefault();
    if (what === 'full') { if (hook.fullscreen) hook.fullscreen.toggle(); setTimeout(focusCanvas, 0); return; }
    if (!audio || !audio.sys || !audio.sys.mixer || !mixFns) return;
    const mx = audio.sys.mixer, step = mixFns.VOLUME_STEP, now = mixFns.toPercent(mx.volume('master'));
    const next = Math.max(0, Math.min(100, Math.round((now + (what === 'vol+' ? step : -step)) / step) * step));
    mx.unlock();
    if (what === 'vol+' && mx.muted()) mx.setMuted(false);                  // turning it up brings the sound back (the audio bar's slider rule)
    mx.setVolume('master', mixFns.fromPercent(next));
    if (typeof audio.sys.toast === 'function') audio.sys.toast(HINTS.page.volume.replace('{P}', String(next)) + (mx.muted() ? HINTS.page.muted : ''));
    pcOverlay.poke();
  });
  // ESC LEAVES THE PC FULLSCREEN LAYOUT when the browser is not in its own fullscreen (then the browser did not take Esc itself): after a reload that kept
  // the layout (screenfit.js remembers it for the tab, and the browser can re-enter its fullscreen only from a gesture, which Esc is not), or where the
  // browser refused it. Taken in the capture phase, before the input layer reads Esc as B. Not while a panel, a text entry or a key capture has the keyboard.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.repeat || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || dialogOpen) return;
    const fs = hook.fullscreen;
    if (document.body.dataset.pcfull !== '1' || !fs || !fs.on() || fs.real()) return;
    if ((G && typeof G.entry === 'function' && G.entry()) || (vsOn() && vs.wantsText()) || (input && input.capturing)) return;
    e.preventDefault(); e.stopPropagation();
    fs.leave(); setTimeout(focusCanvas, 0);
  }, true);
  // the audio bar folded to its speaker button (a touch screen, a narrow window): a press outside it closes it again. A press on the PICTURE that closes it
  // is only that: it does not also reach the game (it would choose a cell / a row the player never meant to)
  document.addEventListener('pointerdown', (e) => {
    const bar = document.getElementById('audioBar');
    if (!bar || !bar.classList.contains('ab-open') || bar.contains(e.target)) return;
    bar.classList.remove('ab-open'); const f = bar.querySelector('.ab-fold'); if (f) f.setAttribute('aria-expanded', 'false');
    if (e.target === canvas) { e.preventDefault(); e.stopPropagation(); hook.foldSwallowed = (hook.foldSwallowed || 0) + 1; focusCanvas(); }
  }, true);

  /* ---- the Controls panel (the Arena's shared dialog) ---- */
  // its rows are named for what each control does IN THIS GAME (the shared panel's own names are the Arena's: Previous tab, Filter, Toggle info ...)
  const ARENA_LABELS = inputMod.ACTION_LABELS || {};
  function relabelControls() {
    if (!els.dialog) return;
    const from = new Map();
    for (const [a, t] of Object.entries(HINTS.ctl)) if (ARENA_LABELS[a]) from.set(ARENA_LABELS[a], t);
    const w = document.createTreeWalker(els.dialog, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.nodeValue.trim(); if (from.has(t)) n.nodeValue = n.nodeValue.replace(t, from.get(t)); }
  }
  let relabelObs = null;
  const ctlDlg = input ? createControlsDialog({
    input, enableDomNav: nav.enableDomNav, el: els.dialog,
    onOpen: () => { dialogOpen = true; relabelControls(); addGuide(); addPageKeysRow(); addPadEditRow(); try { relabelObs = relabelObs || new MutationObserver(() => { relabelObs.disconnect(); relabelControls(); addGuide(); relabelObs.observe(els.dialog, { childList: true, subtree: true, characterData: true }); }); relabelObs.observe(els.dialog, { childList: true, subtree: true, characterData: true }); } catch (_e) { relabelObs = null; } addVibrateRow(); },
    onClose: () => { dialogOpen = false; if (relabelObs) relabelObs.disconnect(); setTimeout(() => { if (!dialogOpen) focusCanvas(); }, 0); },
  }) : null;
  async function openControls() { if (dialogOpen || !ctlDlg) return; await ctlDlg.open(); relabelControls(); addGuide(); }
  // THE GUIDE at the top of the Controls panel: every control grouped (Moving, Choosing, Menus, Battle, Sound & screen), what it does IN THIS GAME, with its
  // keyboard keys as key caps (every bound one), its controller button and its touch button. Built from the live bindings each time the shared panel
  // redraws itself (a rebinding redraws it, the observer above puts the guide back), so it always says the keys in force.
  function addGuide() {
    const host = els.dialog && els.dialog.querySelector('#controlsHost');
    if (!host || host.querySelector('#ctlGuide')) return;
    const G0 = HINTS.guide, sec = mk('section'); sec.id = 'ctlGuide'; sec.setAttribute('aria-labelledby', 'ctlGuideH');
    const h3 = mk('h3', null, G0.title); h3.id = 'ctlGuideH'; sec.append(h3);
    const dev = (name, node) => { const d = mk('span', 'kg-dev'); d.append(mk('span', null, name + ':'), node); return d; };
    for (const grp of guideRows(khIo)) {
      sec.append(mk('h4', null, grp.group));
      for (const r of grp.rows) {
        const row = mk('div', 'kg-row'); row.dataset.guide = r.keys;
        const keys = mk('div', 'kg-keys');
        if (r.kb.length) { const k = mk('span'); r.kb.forEach((c, i) => { if (i) k.append(' '); k.append(mk('kbd', null, c)); }); keys.append(dev(G0.cols[0], k)); }
        if (r.pad.length) keys.append(dev(G0.cols[1], mk('span', 'kg-pad', r.pad.join(' / '))));
        if (r.touch) keys.append(dev(G0.cols[2], mk('span', 'kg-pad', r.touch)));
        row.append(mk('div', 'kg-do', r.text), keys);
        sec.append(row);
      }
    }
    sec.append(mk('p', null, G0.mouse), mk('p', null, G0.rebind));
    host.prepend(sec);
  }
  // VIBRATION (Android Chrome has navigator.vibrate; iOS Safari does not, and there the row is not shown): a short buzz when a choice is refused,
  // the same moment the ROM's error sound plays. A toggle in the Controls panel, kept in tactics.vibrate (on by default where it exists).
  const VIB_KEY = 'tactics.vibrate';
  const canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  const vibrateOn = () => { try { return canVibrate && window.localStorage.getItem(VIB_KEY) !== '0'; } catch (_e) { return canVibrate; } };
  const vibrate = (ms) => { if (vibrateOn()) { try { navigator.vibrate(ms); hook.vibrated = (hook.vibrated | 0) + 1; } catch (_e) { /* refused */ } } };
  function addVibrateRow() {
    if (!canVibrate || !els.dialog || els.dialog.querySelector('#vibrateRow')) return;
    const host = els.dialog.querySelector('#controlsHost') || els.dialog;
    const row = document.createElement('label'); row.id = 'vibrateRow'; row.className = 'row';
    const box = document.createElement('input'); box.type = 'checkbox'; box.id = 'vibrateBox'; box.checked = vibrateOn();
    box.addEventListener('change', () => { try { window.localStorage.setItem(VIB_KEY, box.checked ? '1' : '0'); } catch (_e) { /* storage refused */ } });
    row.append(box, document.createTextNode(' Vibrate when a choice is refused'));
    host.parentNode.insertBefore(row, host.nextSibling);
  }
  // EDIT TOUCH CONTROLS (padlayout.js): a row at the top of the Controls panel while the touch pad shows (a PC has no pad, and no row). One tap
  // closes the panel and opens the editor over the live page.
  function addPadEditRow() {
    if (!els.dialog) return;
    let row = els.dialog.querySelector('#padEditRow');
    if (!row) {
      const host = els.dialog.querySelector('#controlsHost') || els.dialog;
      row = document.createElement('div'); row.id = 'padEditRow';
      const b = document.createElement('button'); b.type = 'button'; b.id = 'padEditBtn'; b.className = 'textbtn'; b.textContent = HINTS.padEdit.open;
      const p = document.createElement('p'); p.className = 'dim'; p.textContent = HINTS.padEdit.openHelp;
      b.addEventListener('click', () => { if (ctlDlg) ctlDlg.close(); setTimeout(() => padLayout.open(), 0); });
      row.append(b, p);
      host.parentNode.insertBefore(row, host);
    }
    row.hidden = !touchPad;
  }
  // THE PAGE KEYS in the Controls panel: they are not game actions (so they have no row to rebind); they yield to any key bound to one
  function addPageKeysRow() {
    if (!els.dialog || els.dialog.querySelector('#pageKeysRow')) return;
    const host = els.dialog.querySelector('#controlsHost') || els.dialog;
    const row = document.createElement('p'); row.id = 'pageKeysRow'; row.className = 'dim'; row.textContent = HINTS.page.keys;
    host.parentNode.insertBefore(row, host.nextSibling);
  }
  els.controls.addEventListener('click', (e) => { openControls(); if (e.detail > 0 && !dialogOpen) focusCanvas(); });
  // (the save-link patch) the page's Export save / Import save: the same as OPTIONS > EXPORT SAVE / IMPORT SAVE (export also gives the save link)
  // the header's pair (a wide window) and the save row's (a phone held upright: index.html #saveRow) do the same
  for (const b of [els.exportBtn, els.exportRow]) if (b) b.addEventListener('click', () => { if (camp) { exportSave(); draw(); } });
  for (const b of [els.importBtn, els.importRow]) if (b) b.addEventListener('click', () => { if (camp) importSave(); });
  // ... and the Controls panel's pair: the panel closes first, so the game's note (SAVE FILE WRITTEN / SAVE IMPORTED) is seen
  const closeCtl = () => { const c = document.getElementById('controlsClose'); if (c && els.dialog && !els.dialog.hidden) c.click(); };
  if (els.exportDlg) els.exportDlg.addEventListener('click', () => { if (camp) { closeCtl(); exportSave(); draw(); } });
  if (els.importDlg) els.importDlg.addEventListener('click', () => { if (camp) { importSave(); closeCtl(); } });

  /* ---- the saves (localStorage, keys under 'tactics.'):
   *   tactics.campaign.v1  the campaign (progress.js schema 2; a schema-1 save is migrated on load): the run (starter, roster with carried HP, stages
   *                        cleared, the world-map node it stands on) and the battle in progress (story stage or wild field + wild Pokemon, the
   *                        deployed members as they began it, the seed and every sim command so far), written after every change, so a reload in the
   *                        middle of a stage on a phone resumes in the middle of that stage; a stage's result is saved when the story map comes back
   *   tactics.suspend.v1   the quick battle's suspend save (the seed + every sim command, sim.js replays them exactly), as before
   *   tactics.campaign.v1.held  a second campaign run KEPT ASIDE: a run whose zone's ROM did not arrive this visit (Kanto without Ultra Violet) is moved
   *                        here at boot, so a NEW GAME cannot write over it; it comes back by itself when the first slot is empty and its ROM is here,
   *                        and while it is held the title shows it as a row (KANTO RUN / JOHTO RUN): greyed while its ROM is missing, else A swaps
   *                        the two slots (campaign effect swapRun)
   * A save that does not parse or fails the schema check is never loaded: it is KEPT ASIDE (<key>.bad, then .bad.2 and .bad.3: the last three, newest
 * first, so a second refusal never destroys the first) and the title says so in the picture. A run a NEW GAME replaced (confirmed) is kept aside
 * the same way (<key>.old, .old.2, .old.3). OPTIONS > EXPORT SAVE writes every tactics.* save (these backups included) to a file; IMPORT SAVE reads
 * one back (the runs it replaces are kept aside first). The page asks the browser to keep its storage (navigator.storage.persist) after the first
 * save. ONE TAB OWNS THE SAVE: a tab that opens (or plays here again) tells the others (BroadcastChannel 'tactics.owner', and the storage event of a
 * save another tab wrote), and they stop writing and say so in the picture (campaign scene 'away'). */
  const SAVE_KEY = 'tactics.suspend.v1', CAMP_KEY = 'tactics.campaign.v1', HELD_KEY = CAMP_KEY + '.held';
  const LAST_KEY = 'tactics.stats.last';                                        // the id of the last battle counted WON / LOST (counted once)
  const SPEED_KEY = 'tactics.speed';                                             // [genre:tempo]
  const ANIM_KEY = 'tactics.anim', TICK_KEY = 'tactics.cursorSe';                 // (tfix-4) the battle-animation setting, the map cursor's sound
  const FRAME_KEY = 'tactics.frame';                                            // [frame] OPTIONS > FRAME (0 the classic ring, 1..20 SoulGold's)
  const AUTO_KEY = 'tactics.autorun';                                           // [optguide] OPTIONS > AUTORUN (on / off)
  const MONO_KEY = 'tactics.mono';
  const OWS_KEY = 'tactics.owSpeed';                                            // [owspeed] OPTIONS > OW SPEED (1..4)
  const DARK_KEY = 'tactics.bagDark';
  const LVCAP_KEY = 'tactics.levelCaps', TSCALE_KEY = 'tactics.trainerScale', WSCALE_KEY = 'tactics.wildScale', DIFF_KEY = 'tactics.difficulty';   // [battleopts]
  const PSTYLE_KEY = 'tactics.partyStyle';                                      // [party-styles] OPTIONS > PARTY MENU (hgss / bw)
  const SURF_KEY = 'tactics.surfMusic';                                         // [surfmus] OPTIONS > SURF MUSIC (on / off)
  const FOLLOW_KEY = 'tactics.followers';                                       // [follow] OPTIONS > FOLLOWERS (on / off)
  const UIANIM_KEY = 'tactics.uiAnim';                                          // [uianim] OPTIONS > UI ANIMATIONS (on / off)
  const BINTRO_KEY = 'tactics.battleIntro';                                     // [bintro] OPTIONS > BATTLE INTRO (on / off)                                           // [bagdark] OPTIONS > BAG UI (light / dark)                                              // [optguide] OPTIONS > SOUND (mono / stereo)
  const BTN_KEY = 'tactics.buttonMode';                                         // [options] OPTIONS > BUTTON MODE (normal / la)
  const TSPD_KEY = 'tactics.textSpeed';                                         // [options] OPTIONS > TEXT SPEED (slow / mid / fast)
  const ENC_KEY = 'tactics.encounters';                                         // [ow-wild] OPTIONS > ENCOUNTERS (rom / less / off)
  const store = (() => { try { const s = window.localStorage; s.getItem(SAVE_KEY); return s; } catch (_e) { return null; } })();
  const lastWritten = { quick: null, campaign: null };
  const get = (k) => { try { return store ? store.getItem(k) : null; } catch (_e) { return null; } };
  const put = (k, v) => { try { if (!store) return false; store.setItem(k, v); return true; } catch (_e) { return false; } };
  const drop = (k) => { try { if (store) store.removeItem(k); } catch (_e) { /* storage refused */ } };
  const TIPS_KEY = 'tactics.tips.v1';                                           // (teachy) the one-time hints already shown ({ 'balls:<zone>': 1 })
  const readTips = () => { try { const o = JSON.parse(get(TIPS_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (_e) { return {}; } };
  /** Keep a stored run aside (kind 'bad': it failed its checks; 'old': a NEW GAME replaced it): the newest three of each, never overwritten (F173). */
  function setAside(kind, raw) {
    if (!raw) return false;
    const k1 = CAMP_KEY + '.' + kind, k2 = k1 + '.2', k3 = k1 + '.3';
    const a = get(k1), b = get(k2);
    if (a === raw) return true;
    if (b !== null) put(k3, b);
    if (a !== null) put(k2, a);
    return put(k1, raw);
  }
  function readSave() {
    try { const s = JSON.parse(get(SAVE_KEY) || 'null'); return s && s.v === 1 && Number.isInteger(s.seed) && Array.isArray(s.commands) && s.commands.length ? s : null; } catch (_e) { return null; }
  }
  /** the zone a stored campaign record names (null: none or unreadable) */
  const savedZone = (raw) => { try { const s = JSON.parse(raw); return s && s.run && typeof s.run.region === 'string' ? s.run.region : null; } catch (_e) { return null; } };
  /** false for a stored run in a zone of the second ROM when that ROM did not arrive (its zone is not loaded) */
  const playable = (raw) => { const z = savedZone(raw); return !(z && G.romFor(z) === 'uv' && !G.regions[z]); };
  /** Before the title: a run that cannot be played this visit goes to the HELD slot (a playable held run takes its place), and a playable held
   *  run fills an empty first slot. Nothing is ever dropped here: both records are kept, only their slots change. */
  function arrangeSaves() {
    const a = get(CAMP_KEY), h = get(HELD_KEY);
    if (a && !playable(a)) {
      hook.uvSaveBlocked = true;
      if (!h) { if (put(HELD_KEY, a)) drop(CAMP_KEY); }
      else if (playable(h)) { put(CAMP_KEY, h); put(HELD_KEY, a); }
    } else if (!a && h && playable(h)) { if (put(CAMP_KEY, h)) drop(HELD_KEY); }
    const h2 = get(HELD_KEY);
    if (h2 && !playable(h2)) hook.uvSaveBlocked = true;
  }
  /** the held run the title shows ({ region, ready }: ready = it can be swapped in now, its zone's ROM is here), or null (none) */
  function readHeld() {
    const h = get(HELD_KEY), z = h ? savedZone(h) : null;
    if (!z) return null;
    let run = null; try { const o = JSON.parse(h); run = o && o.run && typeof o.run === 'object' ? o.run : null; } catch (_e) { run = null; }    // the title's summary of it
    return { region: z, ready: playable(h), run };
  }
  function swapRuns() {
    const a = get(CAMP_KEY), h = get(HELD_KEY);
    if (!h || !playable(h)) return;
    put(CAMP_KEY, h); if (a) put(HELD_KEY, a); else drop(HELD_KEY);
    lastWritten.campaign = null;
    camp = C.init({ seed: camp.seed, saved: readCampaign(), quick: readSave(), held: readHeld(), speed: camp.speed, enc: camp.enc /* [ow-wild] */ /* [genre:tempo] the setting stays */ });
    applyMe();
    hook.swapped = (hook.swapped | 0) + 1;
  }
  function readCampaign() {
    const raw = get(CAMP_KEY);
    if (!raw) return null;
    // a run in a zone of the second ROM whose ROM did not arrive (both slots hold such a run): KEPT, never moved aside; no CONTINUE this visit
    if (!playable(raw)) { hook.uvSaveBlocked = true; return null; }
    const z = savedZone(raw);
    const s = decodeSave(G.packFor(z), raw, G.story.stages.length, G.saveWorld);
    if (!s) { if (setAside('bad', raw)) drop(CAMP_KEY); hook.badSave = true; bootNote = ['badRun', 'setAside']; }
    return s;
  }
  let bootNote = null;
  function clearSave() { lastWritten.quick = null; drop(SAVE_KEY); }
  // the play time (run.time) ticks every frame: it is written with the next change, or every 10 s on its own, never once a frame
  const TIME_WRITE = 600;
  let lastTime = 0, saveFailed = false, persistAsked = false;
  /** -> true (written, or nothing new to write), false (the browser refused the write: F102) */
  function writeSave(force = false) {
    if (!C || !camp) return true;
    if (ownerLost) return true;                                    // another tab owns the save (F96)
    const r = C.saveRecord(camp);
    if (!r) return true;
    if (!store) return false;
    if (r.key === 'quick') {
      if (!r.record) { if (lastWritten.quick !== '') { clearSave(); lastWritten.quick = ''; } return true; }
      const sig = JSON.stringify(r.record.commands);
      if (sig === lastWritten.quick && !force) return true;
      if (put(SAVE_KEY, JSON.stringify({ ...r.record, at: Date.now() }))) { lastWritten.quick = sig; hook.saved = r.record.commands.length; return wrote(true, force); }
      return wrote(false, force);
    }
    const t = r.record.run.time | 0, sig = JSON.stringify({ ...r.record, run: { ...r.record.run, time: 0 } });
    if (sig === lastWritten.campaign && !force && t - lastTime < TIME_WRITE) return true;
    if (put(CAMP_KEY, encodeSave(r.record.run, r.record.battle, Date.now(), r.record.after || null))) { lastWritten.campaign = sig; lastTime = t; hook.campaignSaved = (hook.campaignSaved | 0) + 1; return wrote(true, force); }
    return wrote(false, force);
  }
  /** a write's outcome: the first refusal is said in the picture (unless SAVE asked: its own NOT SAVED says it) and under it; the first success
   *  asks the browser to keep the storage (F171) */
  function wrote(ok, asked = false) {
    if (!ok && !saveFailed) {
      saveFailed = true; hook.saveFailed = true;
      if (!asked) camp = C.notice(camp, [word('notSavedNote'), word('noStorage')]);
      if (els.note) { els.note.textContent = 'Progress cannot be saved in this browser right now (its storage is full or blocked). Free some space or leave private browsing, then SAVE again.'; els.note.hidden = false; }
    }
    if (ok && saveFailed) { saveFailed = false; hook.saveFailed = false; if (els.note && /cannot be saved/.test(els.note.textContent)) els.note.hidden = true; }
    if (ok && !persistAsked) {
      persistAsked = true;
      try { if (navigator.storage && typeof navigator.storage.persist === 'function') navigator.storage.persist().then((v) => { hook.persisted = !!v; }, () => { hook.persisted = false; }); } catch (_e) { /* not offered */ }
    }
    return ok;
  }

  /* ---- ONE TAB OWNS THE SAVE (F96) ---- */
  const TAB = Math.random().toString(36).slice(2) + Date.now().toString(36);
  let ownerLost = false, ownerChan = null;
  try { ownerChan = typeof BroadcastChannel === 'function' ? new BroadcastChannel('tactics.owner') : null; } catch (_e) { ownerChan = null; }
  const claim = () => { try { if (ownerChan) ownerChan.postMessage({ t: 'claim', tab: TAB, at: Date.now() }); } catch (_e) { /* closed */ } };
  function lose(why) {
    if (ownerLost || !camp || !C) return;
    ownerLost = true; hook.away = why;
    camp = C.away(camp);
  }
  if (ownerChan) ownerChan.onmessage = (e) => { const d = e && e.data; if (d && d.t === 'claim' && d.tab !== TAB) lose('claim'); };
  window.addEventListener('storage', (e) => {
    if (!e || (e.key !== CAMP_KEY && e.key !== SAVE_KEY && e.key !== HELD_KEY)) return;
    lose('storage');
  });
  /** A: PLAY HERE -- this tab takes the save back: it reads what the other tab stored and starts again at the title, and tells the others. */
  function reclaim() {
    ownerLost = false; hook.away = null;
    lastWritten.campaign = null; lastWritten.quick = null;
    arrangeSaves();
    camp = C.init({ seed: camp.seed, saved: readCampaign(), quick: readSave(), held: readHeld(), speed: camp.speed, enc: camp.enc /* [ow-wild] */ });
    applyMe();
    claim();
    hook.reclaimed = (hook.reclaimed | 0) + 1;
  }

  /* ---- EXPORT / IMPORT the saves (F171): every tactics.* save in one JSON file ---- */
  const BACKUP_KEYS = () => { const out = []; try { for (let i = 0; i < store.length; i++) { const k = store.key(i); if (/^tactics\.(campaign\.v1|suspend\.v1|stats\.v1|teams\.v1|versus\.v1)/.test(k)) out.push(k); } } catch (_e) { /* none */ } return out.sort(); };
  function exportText() { const keys = {}; for (const k of BACKUP_KEYS()) keys[k] = get(k); return JSON.stringify({ kind: 'tactics.backup', v: 1, at: Date.now(), keys }, null, 1); }
  function exportSave() {
    const text = exportText();
    try {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = 'pokemon-tactics-save-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
      hook.exported = text.length; camp = C.notice(camp, [word('exported'), '']);
    } catch (e) { loopFault('export', e); }
    shareSaveLink(text);
    return text;
  }
  /* ---- THE SAVE LINK (the save-link patch; the owner: "can I just get a text with a link to download my exported save?" / "or when exporting - it can provide a link"):
     EXPORT SAVE also makes a link that CARRIES the save: the backup text, deflated and base64url-encoded, in the URL's #fragment (a browser never sends the
     fragment to the server: nothing is uploaded). On a phone the share sheet offers it (text it, mail it); on a PC it is copied to the clipboard and shown
     under the picture. Opening the link loads that save through importText (the runs it replaces are kept aside, as with a file). ---- */
  const LINK_TAG = '#tsave=';
  const b64u = (u8) => { let b = ''; for (let i = 0; i < u8.length; i += 0x8000) b += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64u = (t) => { const b = atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4)); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  async function pipeBytes(u8, stream) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer()); }
  async function saveLinkOf(text) { const z = await pipeBytes(new TextEncoder().encode(text), new CompressionStream('deflate-raw')); return location.origin + location.pathname + LINK_TAG + b64u(z); }
  async function textOfLink(hash) { const z = unb64u(hash.slice(LINK_TAG.length)); return new TextDecoder().decode(await pipeBytes(z, new DecompressionStream('deflate-raw'))); }
  async function shareSaveLink(text) {
    let url = null;
    try { url = await saveLinkOf(text); } catch (e) { loopFault('save link', e); return null; }
    hook.saveLink = url;
    const touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    if (touch && navigator.share) { try { await navigator.share({ title: 'Pokemon Tactics save', text: 'My Pokemon Tactics save: open this link to load it.', url }); hook.saveLinkVia = 'share'; return url; } catch (_e) { /* closed: fall through to the copy */ } }
    let copied = false; try { if (navigator.clipboard) { await navigator.clipboard.writeText(url); copied = true; } } catch (_e) { copied = false; }
    hook.saveLinkVia = copied ? 'clipboard' : 'shown';
    if (els.note) { els.note.textContent = (copied ? 'Save link copied. ' : 'Save link: ') + 'Text or mail it to yourself (or a friend) and open it on the other device to load this save. Nothing is uploaded: the save is inside the link.' + (copied ? '' : ' ' + url); els.note.hidden = false; }
    camp = C.notice(camp, [word('exported'), copied ? word('linkCopied') : '']);
    return url;
  }
  async function loadSaveLink() {
    if (!location.hash.startsWith(LINK_TAG)) return false;
    const hash = location.hash;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_e) { /* ignore */ }
    let text = null; try { text = await textOfLink(hash); } catch (e) { loopFault('save link', e); camp = C.notice(camp, [word('importBad'), '']); return false; }
    hook.linkLoaded = importText(text);
    return hook.linkLoaded;
  }
  /** a backup file's text -> the saves it holds are written (the runs they replace are kept aside first); -> true, or false (not a Tactics save) */
  function importText(text) {
    let o = null; try { o = JSON.parse(text); } catch (_e) { o = null; }
    const keys = o && o.kind === 'tactics.backup' && o.v === 1 && o.keys && typeof o.keys === 'object' ? o.keys : null;
    const ok = keys && Object.keys(keys).length && Object.entries(keys).every(([k, v]) => /^tactics\./.test(k) && (v === null || typeof v === 'string'))
      && [CAMP_KEY, HELD_KEY].every((k) => keys[k] == null || (() => { try { const s = JSON.parse(keys[k]); return s && s.kind === 'tactics.campaign'; } catch (_e) { return false; } })());
    if (!ok) { camp = C.notice(camp, [word('importBad'), '']); hook.imported = false; return false; }
    setAside('old', get(CAMP_KEY)); setAside('old', get(HELD_KEY));
    for (const [k, v] of Object.entries(keys)) { if (v === null) drop(k); else put(k, v); }
    if (keys[CAMP_KEY] == null) drop(CAMP_KEY);
    if (keys[HELD_KEY] == null) drop(HELD_KEY);
    lastWritten.campaign = null; lastWritten.quick = null;
    arrangeSaves();
    camp = C.init({ seed: camp.seed, saved: readCampaign(), quick: readSave(), held: readHeld(), speed: camp.speed, enc: camp.enc /* [ow-wild] */, note: [word('imported'), word('oldKept')] });
    applyMe(); claim();
    hook.imported = true;
    return true;
  }
  function importSave() {
    try {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json'; inp.style.display = 'none';
      inp.addEventListener('change', () => { const f0 = inp.files && inp.files[0]; inp.remove(); if (!f0) return; f0.text().then(importText, (e) => loopFault('import', e)); });
      document.body.appendChild(inp); inp.click();
    } catch (e) { loopFault('import', e); }
  }

  /* ---- the model: the campaign (campaign.js) around the stage games (model.js) ---- */
  /* ---- the Arena account ---- */
  const statsNow = () => statsOf(parseStats(get(STATS_KEY)), acct && acct.row() ? acct.row().id : null);
  function applyMe() { if (!camp || !G) return; camp = C.setMe(camp, acct ? meOf(acct.row(), G.looks, lookOf()) : null, statsNow()); }
  async function openAcct() {
    try {
      const [S, A, L] = await Promise.all([import('../../pokemonarena/js/store.js'), import('./account.js'), import('../../pokemonarena/js/center_look.js')]);
      lookOf = () => L.loadLook(store);
      const st = await S.openStore();
      acct = await A.openAccount({ store: st, storage: store });
      acct.onChange(() => { applyMe(); hook.meChanged = (hook.meChanged | 0) + 1; });
      hook.accountStatus = acct.status;
    } catch (e) { acct = null; hook.accountError = String(e && e.message ? e.message : e); }
    applyMe();
    hook.accountReady = true;
  }
  async function saveTrainer(draft) {
    let r;
    try { r = acct ? await acct.save(patchOf(draft)) : { ok: false, code: 'not-saved' }; } catch (e) { r = { ok: false, code: 'store', message: String(e && e.message) }; }
    hook.lastTrainerSave = { ok: !!r.ok, code: r.code || null };
    camp = C.saved(camp, r);
    applyMe();
  }
  /** WON / LOST, once per battle (its id: a reload that replays a battle's end never counts it again: F167) */
  function bump(won, id) {
    if (id && get(LAST_KEY) === id) return;
    put(STATS_KEY, JSON.stringify(bumpStats(parseStats(get(STATS_KEY)), acct && acct.row() ? acct.row().id : null, won)));
    if (id) put(LAST_KEY, id);
    applyMe();
  }

  /* (F97) the scenes whose arrival starts the A-swallow (below): a battle's end, and each result screen as it appears (mashing A through EXP / items
   *  never lands on the next one's choice) */
  const RESULT_SCENES = new Set(['gain', 'loot', 'bond', 'promote', 'recruit']);
  const SWALLOW_MS = 300;
  let swallowUntil = 0;
  const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  function run(r) {
    const before = camp;
    camp = r.model;
    // a refused choice (a greyed row, A where nothing can be done): the ROM's error buzz (SE_FAILURE, the Arena's se_error) and a short vibration
    if ((r.effects || []).some((e) => e && e.type === 'blocked')) { hook.refused = (hook.refused | 0) + 1; if (audio && audio.sys) { try { audio.sys.sfx('se_error'); } catch (e) { loopFault('sound', e); } } vibrate(40); }
    if (before && camp && camp.scene !== before.scene && (before.scene === 'battle' || before.scene === 'quick' || RESULT_SCENES.has(camp.scene))) swallowUntil = nowMs() + SWALLOW_MS;
    const st = C.stage(camp);
    model = st ? st.model : null;
    T = st ? st.game.tactics : game.tactics;
    for (const e of r.effects || []) {
      if (e.type === 'zoneList') ensureUv();
      if (e.type === 'swapRun') swapRuns();
      if (e.type === 'controls') openControls();
      if (e.type === 'versus') openVersus();
      if (e.type === 'sound') openSound();
      if (e.mode === 'quick' && (e.type === 'start' || e.type === 'badSave')) clearSave();
      if (e.mode === 'campaign' && e.type === 'badSave') { const raw = get(CAMP_KEY); if (!raw || setAside('bad', raw)) drop(CAMP_KEY); lastWritten.campaign = null; }
      if (e.type === 'newRun') {
        // ONE RUN PER ZONE: a run of another zone moves to the held slot (the held one it displaces, and a replaced run, are kept aside)
        const a = get(CAMP_KEY), h = get(HELD_KEY);
        const keep = e.keep !== undefined ? e.keep : !!(a && savedZone(a) !== e.region);     // (the story mode's newRun carries no keep: the zones decide)
        if (keep && a) { if (h) setAside('old', h); put(HELD_KEY, a); }
        else { if (a) setAside('old', a); if (!a && h && savedZone(h) === e.region) { setAside('old', h); drop(HELD_KEY); } }
        drop(CAMP_KEY); lastWritten.campaign = null;
      }
      if (e.type === 'quickQuit') clearSave();
      if (e.type === 'reclaim') reclaim();
      if (e.type === 'exportSave') exportSave();
      if (e.type === 'importSave') importSave();
      if (e.type === 'continue' && e.mode === 'quick') lastWritten.quick = JSON.stringify(T.commands(model));
      if (e.type === 'saveTrainer') saveTrainer(e.draft);
      if (e.type === 'tip' && G && G.teachyHost) { G.teachyHost.markTip(e.key); put(TIPS_KEY, JSON.stringify(G.teachyHost.tips())); }   // (teachy) shown once
      if (e.type === 'speed') put(SPEED_KEY, String(e.value));                    // [genre:tempo] the battle speed is kept
      if (e.type === 'anim') put(ANIM_KEY, String(e.value));
      if (e.type === 'encounters') put(ENC_KEY, String(e.value));
      if (e.type === 'textSpeed') put(TSPD_KEY, String(e.value));
      if (e.type === 'buttonMode') put(BTN_KEY, String(e.value));
      if (e.type === 'autorun') put(AUTO_KEY, String(e.value));                   // [optguide]
      if (e.type === 'bagDark') put(DARK_KEY, e.value ? '1' : '0');               // [bagdark]
      if (e.type === 'owSpeed') put(OWS_KEY, String(e.value));                    // [owspeed]
      if (e.type === 'levelCaps') put(LVCAP_KEY, String(e.value));                // [battleopts]
      if (e.type === 'trainerScale') put(TSCALE_KEY, String(e.value));
      if (e.type === 'wildScale') put(WSCALE_KEY, String(e.value));
      if (e.type === 'difficulty') put(DIFF_KEY, String(e.value));
      if (e.type === 'partyStyle') put(PSTYLE_KEY, String(e.value));              // [party-styles]
      if (e.type === 'surfMusic') put(SURF_KEY, String(e.value));                 // [surfmus]
      if (e.type === 'battleIntro') put(BINTRO_KEY, String(e.value));             // [bintro]
      if (e.type === 'uiAnim') put(UIANIM_KEY, String(e.value));                  // [uianim]
      if (e.type === 'followers') put(FOLLOW_KEY, String(e.value));               // [follow]
      if (e.type === 'stereo') { put(MONO_KEY, e.value === 'mono' ? '1' : '0'); applyMono(); }   // [optguide]
      if (e.type === 'frame') put(FRAME_KEY, String(e.value));                    // [frame]                // [options]                // [options]                // [ow-wild]
      if (e.type === 'tick') put(TICK_KEY, e.value === false ? '0' : '1');
      if (e.type === 'start' && anim) anim.reset();
      if ((e.type === 'won' || e.type === 'lost') && (camp.battle || camp.reward)) bump(e.type === 'won', e.id || null);
    }
    const asked = (r.effects || []).some((e) => e.type === 'save');
    // (brock) ticks the page loop runs as one batch (a late frame catching up) write the save ONCE, after the batch (flushBatchSave): a save record is
    // built and compared on every write, and doing it for each tick of a catch-up made a slow frame slower still. A SAVE the player asked for is never put off.
    const ok = !asked && saveBatch ? (saveBatch.due = true) : writeSave(asked);
    if (asked) camp = C.saveResult(camp, ok);
    { const mb = document.getElementById('bStart'), want = WORDS[['ow', 'card', 'chron'].includes(camp.scene) ? 'ariaMenuStory' : 'ariaMenuBattle'];   // (story) MENU's label follows what it does
      if (mb && mb.getAttribute('aria-label') !== want) mb.setAttribute('aria-label', want); }
    if (audio && before) { try { const sc = camp.scene, inStage = sc === 'battle' || sc === 'quick', mode = inStage && model ? T.view(model).mode : null;
      // a press while the stage is still playing out (an attack, a message, a banner: mode 'busy' BEFORE the press) is no menu choice: no menu sound
      const bs = lastAction && (before.scene === 'battle' || before.scene === 'quick') ? C.stage(before) : null, wasBusy = !!(bs && bs.game.tactics.view(bs.model).mode === 'busy');
      audio.step(before, camp, wasBusy ? null : lastAction, inStage ? ['action', 'moves', 'mapmenu', 'status'].includes(mode) || !!(model && model.scene === 'result') : !(sc === 'world' && !camp.wmenu), r.effects); } catch (e) { loopFault('sound', e); } }
    lastAction = null;
  }
  // VERSUS sound: the same rules as the campaign's (audio.js) on the match's stage model and the lobby's state -- hit sounds, faint cries, menu sounds
  const MENU_MODES = ['action', 'moves', 'mapmenu', 'status'];
  const vsSnap = (full) => {
    const V = vs && vs.V(); if (!V) return null;
    if (!full) return { inner: V.model() };
    const st = V.state(), vw = V.view();
    return { inner: V.model(), scene: st.scene, mode: vw.mode, sig: JSON.stringify([st, vw.mode, vw.cursor, vw.menu && vw.menu.cursor, vw.overlay && vw.overlay.menu && vw.overlay.menu.cursor, vw.inner && vw.inner.cursor, vw.inner && vw.inner.menu, vw.inner && vw.inner.result && vw.inner.result.menu.cursor]),
      menu: st.scene !== 'battle' || MENU_MODES.includes(vw.mode) || !!(vw.overlay && vw.overlay.menu) || !!(vw.inner && vw.inner.result) };
  };
  function vsRun(f, action) {
    const b = audio ? vsSnap(!!action) : null;
    f();
    if (!audio || !b) return;
    try {
      const a = vsSnap(!!action); if (!a) return;
      const busy = b.scene === 'battle' && b.mode === 'busy';            // a press while the match plays out is no menu choice
      audio.stepVersus(b, a, busy ? null : action, !!a.menu);
    } catch (e) { loopFault('sound', e); }
  }
  const press = (a) => { if (vsOn()) { vsRun(() => vs.press(a), a); return; } if (!camp) return; if (anim && anim.holds()) { if (a === 'a' || a === 'b' || a === 'start') anim.skip(); return; } lastAction = a;   /* (hpanim) after the animation A moves the exchange's lines on */ run(G.press(camp, a)); };
  /* (F97) A-SWALLOW: the screen a battle's end opens (its story lines, EXP, items, RECRUIT, the loss, or the map after a retreat) takes no A / START
   * from a real key, pad or click for SWALLOW_MS after it appears, so the A still being mashed for the battle's last message cannot skip a line,
   * pick a recruit or open a menu. (The test hook's press is not a real input and is never swallowed.) */
  const swallowed = (a) => { if ((a === 'a' || a === 'start') && !vsOn() && nowMs() < swallowUntil) { hook.swallowed = (hook.swallowed | 0) + 1; return true; } return false; };
  // present.js: while a screen change plays (a fade, the battle transition) no real input is taken -- the ROM locks the controls during its fades
  // (a test that has stopped the clock -- the hook's pause -- drives every frame itself: no transition can play out then, so none is started or blocks)
  const presBusy = () => !vsOn() && !hook.paused && pres.busy();
  // (THE DEBUG REPORT) every real press / tap is logged with the scene it met, and a dropped one says why (a fade playing, the A-swallow)
  const sceneNow = () => (vsOn() ? 'versus' : camp ? camp.scene + (model && model.mode ? '/' + model.mode : '') : null);
  const realPress = (a) => { const why = presBusy() ? 'fade' : swallowed(a) ? 'swallow' : null; dlog.input('press', why ? a + ' (dropped: ' + why + ')' : a, sceneNow()); if (!why) press(a); };
  const realPointer = (ev) => { const why = presBusy() ? 'fade' : ev.kind === 'click' && swallowed('a') ? 'swallow' : null; dlog.input(ev.kind, (ev.x | 0) + ',' + (ev.y | 0) + (why ? ' (dropped: ' + why + ')' : ''), sceneNow()); if (!why) pointer(ev); };
  const pointer = (ev) => { if (ev.kind !== 'click') dlog.input(ev.kind, Number.isFinite(ev.x) ? (ev.x | 0) + ',' + (ev.y | 0) : null, sceneNow()); if (vsOn()) { vsRun(() => vs.pointer(ev), ev.kind === 'click' ? 'a' : null); return; } if (!camp) return; if (anim && anim.holds()) { if (ev.kind === 'click') anim.skip(); return; } lastAction = ev.kind === 'click' ? 'tap' : null; /* [tapsound] audio.js tapSound: a tap that only points is no A */ run(G.pointer(camp, ev)); };
  const typeText = (input) => { dlog.input('type', input && input.key ? input.key : 'char', sceneNow()); if (vsOn()) return; if (!camp) return; hook.typed = (hook.typed | 0) + 1; run(G.type(camp, input)); };
  // the SOUND panel (the Arena's: master / music / effects volume, mute, soundtrack), from the title's and the world map's SOUND rows
  function openSound() { if (!audio || dialogOpen) return; audio.openPanel(() => focusCanvas()); }

  /* ---- drawing ---- */
  const img = new ImageData(SCREEN_W, SCREEN_H);
  let lastSpoken = '', renders = 0, presKey = null;
  function draw() {
    const cst = !vsOn() && anim && anim.active() && camp ? C.stage(camp) : null;
    const cut = cst ? anim.render(cst.model, cst.game.tactics) : null;          // (tfix-4) the ROM move animation's cut-in ((hpanim) the HP on screen, this frame)
    const raw = cut || (vsOn() ? vs.render() : G.render(camp));
    if (!vsOn() && camp) presKey = keyOf(camp, !!cut);
    if (hook.paused && !vsOn() && camp) pres.reset();             // the clock stopped by the test hook: the picture as it is (see presBusy)
    const f = vsOn() || !camp ? raw : pres.frame(raw, presKey, () => C.battleInfo(camp));   // present.js: the fade / battle transition
    img.data.set(f.rgba); ctx.putImageData(img, 0, 0); renders++; applyMono();
    if (audio) { try { if (vsOn()) { const V = vs.V(); if (V) audio.updateVersus(V.state(), V.view()); } else audio.update(camp); } catch (e) { loopFault('sound', e); } }
    const cv = !vsOn() && camp ? C.view(camp) : null;
    if (cv) speak(cv);
    // THE KEYS LIST follows the screen (the story overworld, a scene, a menu, a battle, the loss screen; VERSUS: the lobby or the match)
    const vk = vsOn() && vs.V() ? (vs.V().state().scene === 'battle' ? 'battle' : 'lobby') : 'game';
    hintMode = vk;
    khScreen(helpScreenOf(cv, vk));
    // the title's once-only pointer to the Controls button: retired when the player leaves a title it was drawn on
    if (kh.note && camp && !vsOn()) { if (camp.scene === 'title') kh.noteShown = true; else if (kh.noteShown) { kh.note = false; lput(NOTE_KEY, '1'); khApplyHelp(); } }
  }
  // a plain-text mirror of the picture for screen readers (the canvas itself has only a static label)
  function speak(v) {
    let s = '';
    const ent = G.entry();
    if (ent) { s = speakEntry(ent); if (s !== lastSpoken) { lastSpoken = s; els.live.textContent = s; } return; }
    if (v.scene === 'profile') { const r = v.rows[v.menu.cursor]; s = 'Trainer. ' + (v.draft.name || 'No name') + '. ' + r.label + (r.value ? ' ' + r.value : '') + '.' + (v.msg ? ' ' + v.msg.join(' ') + '.' : ''); if (s !== lastSpoken) { lastSpoken = s; els.live.textContent = s; } return; }
    if (v.inner) { const w = v.inner; v = { ...w, msg: v.msg || w.msg, menu: v.menu || w.menu }; }
    if (v.starters) s = v.header + '. ' + v.starters.filter((x) => x.on).map((x) => x.name).join('') + '.' + (v.msg ? ' ' + v.msg.join(' ') + ' ' + v.menu.rows[v.menu.cursor].label + '.' : '');
    else if (v.scene === 'world') { const r = v.menu && v.menu.rows[v.menu.cursor]; s = 'World map. ' + v.header + '.' + (v.msg ? ' ' + v.msg.join(' ') + '.' : r ? ' ' + (r.no ? r.no + ' ' : '') + r.label + (r.clear ? ' ' + r.clear : '') + '.' : ''); }
    else if (v.scene === 'center') s = v.header + '. ' + v.msg.join(' ') + '.';
    else if (v.member) s = v.member.name + ', level ' + v.member.level + ', HP ' + v.member.hp + ' of ' + v.member.maxHp + '. ' + v.member.moves.map((m) => m.name).join(', ') + '.';
    else if (v.cells) { const k = v.cursor; s = v.header + '. ' + (k >= 0 && k < v.cells.length ? v.cells[k].name + ' level ' + v.cells[k].level + (v.cells[k].exp ? ' ' + v.cells[k].exp : '') : v.chip ? v.chip.label : '') + '.'; }
    else if (v.scene === 'title') s = 'Pokemon Tactics. ' + v.title.menu.rows[v.title.menu.cursor].label + '.';
    else if (v.result) s = v.result.lines.join(' ') + ' ' + v.result.menu.rows[v.result.menu.cursor].label + '.';
    else if (v.banner) s = v.banner.lines.join(', ') + '.';
    else if (v.msg) s = v.msg.join(' ');
    else if (v.forecast) s = v.forecast.left.name + ' uses ' + v.forecast.move + (v.forecast.right ? ' on ' + v.forecast.right.name : '') /* (the full merge) a move on itself has no right side */ + (v.forecast.left.dmg ? '. Damage ' + v.forecast.left.dmg.join(' to ') : '. No damage' + (v.forecast.inflict ? ', a status move' : '')) + ', hit ' + v.forecast.left.hit + ' percent.';
    else if (v.moves) s = v.moves.rows[v.moves.cursor].label + ', PP ' + v.moves.pp + ' of ' + v.moves.maxPp + '.';
    else if (v.menu) s = v.menu.rows[v.menu.cursor].label + '.';
    else if (v.info) s = v.info.name + ', level ' + v.info.level + ', HP ' + v.info.hp + ' of ' + v.info.maxHp + '.';
    if (s !== lastSpoken) { lastSpoken = s; els.live.textContent = s; }
  }

  /* ---- a REAL KEYBOARD types into the Arena's text entry while it is open (the Arena's rule, pokemonarena/js/boot.js): printable keys, Backspace, Enter,
   *      Escape, Delete, Home / End and left / right are text, taken before the input layer can read M as A or N as B ---- */
  // (TEXT_KEYS is declared once, above, with the VERSUS text entry)
  window.addEventListener('keydown', (e) => {
    if (!G || vsOn() || !G.entry() || dialogOpen || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.keyCode === 229) return;
    let inp = null;
    if (Object.prototype.hasOwnProperty.call(TEXT_KEYS, e.key)) inp = { key: TEXT_KEYS[e.key] };
    else if (typeof e.key === 'string' && e.key.length === 1) inp = { text: e.key };
    else return;
    e.preventDefault(); e.stopPropagation();
    typeText(inp);
  }, true);

  /* ---- input ---- */
  function wireInput() {
    if (!input) {
      window.addEventListener('keydown', (e) => { if (dialogOpen || e.ctrlKey || e.metaKey || e.altKey) return; const a = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'a', m: 'a', n: 'b', z: 'a', x: 'b', Backspace: 'b', Escape: 'b' }[e.key]; if (a) { e.preventDefault(); realPress(a); } });
      return;
    }
    hook.input = input;
    let padTimer = null;
    const padTo = (on) => { touchPad = on; clearTimeout(padTimer); padTimer = setTimeout(() => { padTimer = null; fit(); }, 450); };
    input.on('source', (e) => { dlog.input('source', e.source, sceneNow()); if (e.source === 'touch' && !touchPad) padTo(true); else if (e.source === 'mouse' && touchPad) padTo(false); });
    // THE KEYS LIST follows the DEVICE CLASS (ctrlhelp.js deviceAfter: the mouse never changes it) and the live bindings
    input.on('source', (e) => khDevice(deviceAfter(kh.device, e.source)));
    input.on('bindings', () => { khPaint(); khApplyHelp(); });
    const toLocal = input.mapClientToLogical(canvas, SCREEN_W, SCREEN_H);
    input.registerPointerTarget(canvas, { toLocal });
    const ARMS = ['up', 'down', 'left', 'right'];
    for (const b of document.querySelectorAll('[data-btn]')) if (!ARMS.includes(b.dataset.btn)) input.bindPad(b, b.dataset.btn);
    wireDpad();
    input.on('action', (e) => {
      if (!e.pressed || e.native || dialogOpen || dbg.open()) return;
      realPress(e.action);
    });
    // THE PICTURE'S POINTER (model.js pointer): the press is latched where it went down (the cell is read through the camera of that moment and the
    // camera holds still until it is let go); past the click slop it is a DRAG that pans the view (the cursor stays); held still LONG_MS on a unit:
    // its STATUS; the wheel pans too. A hovering mouse only points (no scrolling). VERSUS gets the moves and clicks it always had.
    const LONG_MS = 500, SLOP = 10;
    let gest = null, eatClick = false;
    const inStage = () => !!(camp && (camp.scene === 'battle' || camp.scene === 'quick'));
    input.on('pointer', (e) => {
      if (dialogOpen || dbg.open() || e.el !== canvas) return;
      if (vsOn()) {
        if (!e.inside) return;
        if (e.kind === 'move' || (e.kind === 'down' && e.source === 'touch')) pointer({ kind: 'move', x: e.x, y: e.y });
        else if (e.kind === 'click') realPointer({ kind: 'click', x: e.x, y: e.y });
        return;
      }
      if (e.kind === 'down') {
        if (!e.inside) return;
        if (gest) clearTimeout(gest.timer);
        eatClick = false;
        const g = gest = { id: e.pointerId, cx: e.cssX, cy: e.cssY, x0: e.x, y0: e.y, lx: e.x, ly: e.y, drag: false, long: false, timer: 0 };
        g.timer = setTimeout(() => { if (gest === g && !g.drag && inStage()) { g.long = true; pointer({ kind: 'long', x: g.x0, y: g.y0 }); vibrate(15); } }, LONG_MS);
        pointer(inStage() ? { kind: 'down', x: e.x, y: e.y } : { kind: 'move', x: e.x, y: e.y });
        return;
      }
      if (e.kind === 'move') {
        if (gest && e.pointerId === gest.id) {
          if (!gest.drag && Math.hypot(e.cssX - gest.cx, e.cssY - gest.cy) > SLOP && inStage()) { gest.drag = true; clearTimeout(gest.timer); }
          if (gest.drag) pointer({ kind: 'pan', dx: e.x - gest.lx, dy: e.y - gest.ly, x: e.x, y: e.y });   // (x / y: campaign.js passes on only events with a point)
          gest.lx = e.x; gest.ly = e.y;
          return;
        }
        if (e.source === 'mouse' && e.inside) pointer({ kind: 'move', x: e.x, y: e.y });
        return;
      }
      if (e.kind === 'up' || e.kind === 'cancel') {
        if (!gest || e.pointerId !== gest.id) return;
        clearTimeout(gest.timer);
        const g = gest; gest = null;
        eatClick = g.drag || g.long;                                 // a drag or a long press is not also a tap (the input layer may still send its click)
        if ((g.drag || g.long || e.kind === 'cancel') && inStage()) pointer({ kind: 'release', x: g.lx, y: g.ly });
        return;
      }
      if (e.kind === 'click') { if (eatClick) { eatClick = false; return; } if (e.inside) realPointer({ kind: 'click', x: e.x, y: e.y }); return; }   // (saves track) a real tap swallowed just after a battle ends
      if (e.kind === 'wheel' && inStage() && e.steps) pointer({ kind: 'pan', dx: 0, dy: -e.steps * 16, x: Number.isFinite(e.x) ? e.x : 120, y: Number.isFinite(e.y) ? e.y : 80 });
    });
  }

  /* ---- THE D-PAD ROLLS (a real GBA / DS pad, and Delta's skins, which map the pad as ONE region): the four arms are one control. The direction is
   *      the angle of the touch from the pad's centre, read on every move, with a dead zone in the middle (inside it the held direction is kept),
   *      so a thumb slides LEFT -> UP without lifting. Page-local: the shared input layer's bindPad captures each arm on its own (README "Not done").
   *      Presses go through the input layer (input.press / release), so repeats, isDown, hints and the source switch are exactly the pad's. ---- */
  function wireDpad() {
    const arm = { up: $('bUp'), down: $('bDown'), left: $('bLeft'), right: $('bRight') };
    if (!arm.up || !arm.down || !arm.left || !arm.right) return;
    const held = new Map();                           // pointerId -> { dir, token, src }
    const centre = () => { const L = arm.left.getBoundingClientRect(), R = arm.right.getBoundingClientRect(), U = arm.up.getBoundingClientRect(), D = arm.down.getBoundingClientRect(); return { x: (L.left + R.right) / 2, y: (U.top + D.bottom) / 2, r: Math.min(U.height, L.width) * 0.3 }; };
    const mark = () => { const on = new Set([...held.values()].map((h) => h.dir)); for (const [d, el] of Object.entries(arm)) el.classList.toggle('down', on.has(d)); };
    const dirAt = (x, y, cur) => {
      const c = centre(), dx = x - c.x, dy = y - c.y;
      if (Math.hypot(dx, dy) < c.r) return cur;                    // the dead zone: keep what is held (or, from a fresh press, the arm under the finger)
      return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    };
    const set = (id, dir) => {
      const h = held.get(id);
      if (!h || h.dir === dir) return;
      if (h.dir) input.release(h.dir, { source: h.src, token: h.token });
      h.dir = dir;
      if (dir) input.press(dir, { source: h.src, token: h.token });
      mark();
    };
    const end = (e) => { const h = held.get(e.pointerId); if (!h) return; if (h.dir) input.release(h.dir, { source: h.src, token: h.token }); held.delete(e.pointerId); mark(); };
    for (const [d0, el] of Object.entries(arm)) {
      el.style.touchAction = 'none'; el.style.userSelect = 'none'; el.style.webkitUserSelect = 'none'; el.style.webkitTouchCallout = 'none';
      el.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        try { el.setPointerCapture(e.pointerId); } catch (_e) { /* synthetic */ }
        if (held.has(e.pointerId)) return;
        held.set(e.pointerId, { dir: null, token: 'dpad:' + e.pointerId, src: e.pointerType === 'touch' ? 'touch' : 'mouse' });
        set(e.pointerId, dirAt(e.clientX, e.clientY, d0));
      });
      el.addEventListener('pointermove', (e) => { const h = held.get(e.pointerId); if (h) set(e.pointerId, dirAt(e.clientX, e.clientY, h.dir)); });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, end);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      el.addEventListener('click', (e) => { e.preventDefault(); e.stopImmediatePropagation(); });
      el.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    }
    window.addEventListener('blur', () => { for (const id of [...held.keys()]) end({ pointerId: id }); });
    hook.dpad = { held: () => [...held.values()].map((h) => h.dir) };
  }

  /* ---- the clock: a fixed 59.7275 Hz step whatever the display rate; nothing that throws in a frame stops it ---- */
  function loopFault(where, e) { try { dlog.fault(where, e); } catch (_e) { /* never in the way */ } const msg = where + ': ' + String(e && e.message ? e.message : e); if (hook.loopError !== msg) { hook.loopError = msg; console.error('[tactics] a frame failed (' + where + ')', e); } }
  // [genre:tempo] begin -- the keys held down this frame (A, B and START never repeat, so a hold is read here, not counted from presses)
  const heldNow = () => { try { return input && typeof input.isDown === 'function' ? { b: !!input.isDown('b'), start: !!input.isDown('start'), select: !!input.isDown('select'), r: !!input.isDown('r') /* [owspeed] R held: 1x */, dir: ['up', 'down', 'left', 'right'].find((d) => input.isDown(d)) || null /* (story) the overworld keeps walking */ } : null; } catch (_e) { return null; } };
  // [genre:tempo] end
  // (tfix-4) ONE STAGE FRAME: the ROM move animation decides first (anim.js: a cut-in holds the stage still while it plays; when it ends the strike
  // goes to its contact frame), then the stage ticks -- (hpanim) under the battle scene, which stays up for the drain and the lines of the exchange
  function stageTick(held) {
    if (anim && camp && (camp.scene === 'battle' || camp.scene === 'quick') && camp.inner) {
      const st = C.stage(camp);
      if (st) {
        let r = null;
        try { r = anim.frame(st.model, st.game.tactics, camp.anim || 'on'); } catch (e) { loopFault('anim', e); }
        if (r) { camp = { ...camp, inner: r }; model = r; }
        if (anim.holds()) return;                                    // (hpanim) after the animation the stage ticks under the battle scene
      } else if (anim.active()) anim.reset();
    } else if (anim && anim.active()) anim.reset();                 // (hpanim) the stage left while its battle scene was up: back to the screens
    run(G.tick(camp, held));
  }
  // ONE TICK OF THE CLOCK: the presenter moves one frame; while the OLD screen is still leaving (present.js holding()) the game does not run -- the
  // ROM's fade-out finishes before the next screen starts
  function clockTick(held) {
    if (vsOn()) { vsRun(() => vs.tick(), null); return; }
    if (hook.paused) { stageTick(held); return; }                     // the test hook drives the clock: no transition (see presBusy)
    if (pres.holding()) { pres.step(); return; }
    stageTick(pres.busy() ? null : held); pres.step();                 // (the new screen fading in takes no held key either: the ROM's fade locks the field)
    if (camp && keyOf(camp, !!(anim && anim.active())) !== presKey) draw();   // the screen changed this tick: the presenter starts its transition now
  }
  // (brock) A LATE FRAME CATCHES UP AT MOST CATCH_UP ticks (debug_report.js: 4, about 67 ms of game time); the rest of the time is dropped, so on a busy computer the
  // game runs slower instead of jumping: up to 8 ticks at once made the units, the cursor and its arrow leap on a loaded PC (and each extra tick made
  // that frame later still).
  let saveBatch = null;
  function flushBatchSave() { const b = saveBatch; saveBatch = null; if (b && b.due) { try { writeSave(false); } catch (e) { loopFault('tick', e); } } }
  function runLoop() {
    let last = performance.now(), acc = 0;
    const loop = (now) => {
      requestAnimationFrame(loop);
      const gap = now - last; let n = 0;
      try {
        const dt = Math.min(250, gap); last = now;
        // the game PAUSES behind the Controls and SOUND panels (Fire Emblem / FFT / HGSS menus are modal: nothing plays out unseen -- a whole enemy
        // phase used to resolve behind them) and behind the debug report's window; the clock restarts from zero when they close, so no time jumps.
        // A VERSUS match is live: it keeps running.
        const halted = (dialogOpen || dbg.open()) && !vsOn();
        if (!document.hidden && !hook.paused && !halted) { acc += dt; saveBatch = { due: false }; while (acc >= STEP_MS && n < CATCH_UP) { acc -= STEP_MS; n++; clockTick(heldNow() /* [genre:tempo] */); } if (n >= CATCH_UP) acc = 0; }
        else acc = 0;
      } catch (e) { loopFault('tick', e); }
      flushBatchSave();
      try { draw(); } catch (e) { loopFault('draw', e); }
      try { dlog.frame(now, gap, n, performance.now() - now); } catch (_e) { /* never in the way */ }
    };
    try { draw(); } catch (e) { loopFault('draw', e); }
    requestAnimationFrame(loop);
  }

  /* ---- THE DEBUG REPORT's content, taken at the press (debug_report.js REPORT_FIELDS; every part is guarded: one failing part never loses the file) ---- */
  function collectDebug() {
    const at = Date.now(), snap = dlog.snapshot(), ls = (() => { try { return window.localStorage; } catch (_e) { return null; } })();
    const keysOf = (test) => { const o = {}; try { for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (test(k)) o[k] = ls.getItem(k); } } catch (_e) { /* storage blocked */ } return o; };
    const isSave = (k) => /^tactics\.(campaign\.v1|suspend\.v1|stats\.)/.test(k);
    const st = camp && C ? safe(() => C.stage(camp), null) : null;
    const quickGame = camp && camp.scene === 'quick' && G ? G.quick : null;
    const vv = window.visualViewport;
    const mq = (q) => { try { return window.matchMedia(q).matches; } catch (_e) { return null; } };
    return {
      at,
      game: { version: GAME_VERSION, rulesVersion: RULES_VERSION, genreRules: GENRE_RULES, features: RULE_FEATURES.slice(), saveSchema: SAVE_SCHEMA, saveSchemasRead: SAVE_SCHEMAS_READ.slice(),
        state: hook.state, kind: hook.kind, error: hook.error, seed: hook.seed === undefined ? null : hook.seed, zones: G ? safe(() => C.order.slice(), null) : null,
        regionErrors: G ? safe(() => ({ ...G.regionErrors }), null) : null, story: !/[?&]story=0\b/.test(location.search), accountReady: !!hook.accountReady, accountStatus: hook.accountStatus || null },
      rom: { note: 'no ROM bytes: the SHA-256 of each ROM only', soulgold: hook.sha256 ? { sha256: hook.sha256, cached: !!(hook.rom && hook.rom.cached), verified: !!(hook.rom && hook.rom.verified) } : null,
        uv: hook.uv ? { state: hook.uv.state, sha256: hook.uv.sha256 || null, cached: hook.uv.cached === undefined ? null : !!hook.uv.cached, error: hook.uv.error || null } : null, uvSaveBlocked: !!hook.uvSaveBlocked },
      device: safe(() => ({ ua: navigator.userAgent, platform: navigator.platform || null, language: navigator.language || null, dpr: window.devicePixelRatio || 1,
        viewport: { innerW: window.innerWidth, innerH: window.innerHeight, clientW: document.documentElement.clientWidth, clientH: document.documentElement.clientHeight,
          visual: vv ? { w: Math.round(vv.width), h: Math.round(vv.height), scale: vv.scale } : null },
        screen: { w: screen.width, h: screen.height, availW: screen.availWidth, availH: screen.availHeight, orientation: screen.orientation ? screen.orientation.type : null },
        touchPoints: navigator.maxTouchPoints | 0, coarse: coarse(), hover: mq('(hover: hover)'), standalone: mq('(display-mode: standalone)'), cores: navigator.hardwareConcurrency || null,
        memoryGB: navigator.deviceMemory || null, online: navigator.onLine })),
      page: safe(() => ({ path: location.pathname, search: location.search, state: document.body.dataset.state, layout: document.body.dataset.layout, pad: document.body.dataset.pad, edge: document.body.dataset.edge || null,
        fullscreen: { wanted: document.body.dataset.full === '1', real: !!(document.fullscreenElement || document.webkitFullscreenElement), element: (() => { const f = document.fullscreenElement || document.webkitFullscreenElement; return f ? f.tagName.toLowerCase() + (f.id ? '#' + f.id : '') : null; })() },
        scale: hook.scale || null, canvasCss: [canvas.style.width, canvas.style.height], hidden: document.hidden, focus: document.hasFocus(), active: document.activeElement ? (document.activeElement.id || document.activeElement.tagName.toLowerCase()) : null,
        dialogOpen, versus: vsOn(), paused: !!hook.paused, crossOriginIsolated: !!window.crossOriginIsolated, uptimeMs: Math.round(performance.now()), note: els.note && !els.note.hidden ? els.note.textContent : null })),
      scene: safe(() => ({ ...sceneOf({ camp, C, model, T, versus: vsOn(), paused: !!hook.paused, dialogOpen, present: pres.state(), anim: anim ? anim.state() : null }),
        renders, frameHash: camp && G ? safe(() => fnv(G.render(camp).rgba), null) : null, canvasHash: safe(() => fnv(ctx.getImageData(0, 0, SCREEN_W, SCREEN_H).data), null),
        entryOpen: G ? !!safe(() => G.entry(), null) : false })),
      battle: safe(() => battleOf({ camp, C, model, T, game: st ? st.game : quickGame })),
      save: safe(() => ({ schema: SAVE_SCHEMA, keys: keysOf(isSave), now: camp && C ? safe(() => C.saveRecord(camp), null) : null,
        written: { campaign: hook.campaignSaved | 0, quick: hook.saved | 0 }, failed: !!saveFailed, ownerLost: !!ownerLost, away: hook.away || null, persisted: hook.persisted === undefined ? null : hook.persisted, badSave: !!hook.badSave })),
      settings: safe(() => ({ local: keysOf((k) => /^tactics\./.test(k) && !isSave(k)), session: (() => { try { return { [FULL_KEY]: session ? session.getItem(FULL_KEY) : null }; } catch (_e) { return null; } })(),
        speed: camp ? camp.speed === undefined ? null : camp.speed : null, anim: camp ? camp.anim || null : null, tick: camp ? camp.tick === undefined ? null : camp.tick : null, vibrate: canVibrate ? vibrateOn() : null })),
      errors: { faults: snap.faults, console: snap.console, loopError: hook.loopError || null, soundError: hook.soundError || null, animError: hook.animError || null, accountError: hook.accountError || null,
        uvError: hook.uv && hook.uv.error ? hook.uv.error : null, site: safe(() => (window.DebugReport && window.DebugReport.errors ? window.DebugReport.errors.slice(-20) : null), null) },
      input: { ...snap.input, source: input ? safe(() => (input.sourceKnown ? input.lastSource : null), null) : null, touchPad, held: heldNow(), dpad: hook.dpad ? safe(() => hook.dpad.held(), null) : null,
        gamepads: safe(() => (navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean).map((g) => ({ id: g.id, mapping: g.mapping, connected: g.connected })) : []), null) },
      audio: { ready: !!audio, state: audio ? safe(() => audio.state(), null) : null, error: hook.soundError || null, anim: anim ? safe(() => anim.state(), null) : null, animError: hook.animError || null },
      timing: { ...snap.frames, gbaFps: GBA_FPS, stepMs: Math.round(STEP_MS * 1000) / 1000, renders, hidden: document.hidden, present: safe(() => pres.state(), null) },
    };
  }

  /* ---- the test hook ---- */
  function fnv(u8) { let h = 0x811c9dc5; for (let i = 0; i < u8.length; i++) h = Math.imul(h ^ u8[i], 0x01000193) >>> 0; return h.toString(16).padStart(8, '0'); }
  function makeHook(seed) {
    Object.assign(hook, {
      seed,
      // model() / view() are the live STAGE's (model.js) while a stage is up, else the campaign's; campaign() / cview() are always the campaign's
      model: () => model || camp,
      view: () => (model ? T.view(model) : C.view(camp)),
      campaign: () => camp,
      cview: () => C.view(camp),
      press: (a) => { dlog.input('press', a, sceneNow(), false); press(a); return C.view(camp).mode || camp.scene; },
      pointer: (ev) => { pointer(ev); return C.view(camp).mode || camp.scene; },
      tick: (n = 1, held = null) => { for (let i = 0; i < n; i++) { clockTick(held || heldNow() /* [genre:tempo] */); } draw(); return vsOn() ? 'versus' : C.view(camp).mode || camp.scene; },
      type: (input) => { typeText(input); return G.entry(); },
      entry: () => G.entry(),
      me: () => camp.me,
      account: () => (acct ? { row: acct.row(), status: acct.status } : null),
      refreshAccount: async () => { if (acct) { await acct.refresh(); applyMe(); } return camp.me; },
      versusHost: () => vs,
      pause: (v) => { hook.paused = !!v; },
      busy: () => T.busy(model),
      hash: () => (model ? T.hash(model) : ''),
      commands: () => (model ? T.commands(model) : []),
      replayHash: () => { const st = C.stage(camp); return st && model.sim ? st.game.replay(model.seed, T.commands(model), model.sim.feat || [] /* [rules:features] */).hash : ''; },
      frameHash: () => fnv(G.render(camp).rgba),
      present: () => pres.state(),                                     // present.js: the transition on screen and the last ones played
      stageId: () => { const st = C.stage(camp); return st ? st.game.entry.id : null; },
      saves: () => ({ campaign: get(CAMP_KEY), quick: get(SAVE_KEY) }),
      // the saves track: real-input press / click (the A-swallow applies), the backup file's text, an import, the other-tab claim
      realPress: (a) => { realPress(a); return C.view(camp).mode || camp.scene; },
      realPointer: (ev) => { realPointer(ev); return C.view(camp).mode || camp.scene; },
      exportText: () => exportText(),
      importText: (t) => importText(t),
      backups: () => { const o = {}; for (const k of BACKUP_KEYS()) if (/\.(bad|old)(\.\d)?$/.test(k)) o[k] = get(k); return o; },
      tab: () => TAB,
      canvasHash: () => fnv(ctx.getImageData(0, 0, SCREEN_W, SCREEN_H).data),
      words: () => fallbacks(),
      said: () => G.said(camp),
      dialogOpen: () => dialogOpen,
      openControls,
      pcfull: () => ({ on: document.body.dataset.pcfull === '1', ...pcOverlay.state(), scale: hook.scale }),
      // THE KEYS LIST: what it shows and where (ctrlhelp.js), the key hints handed to the picture, and its Hide / Keys switch
      keysHelp: () => ({ device: kh.device, screen: kh.screen, hidden: kh.hidden, mode: document.body.dataset.keys || '', room: sideRoomNow(), list: kh.list, text: kh.list ? listText(kh.list) : '', help: G && G.help ? G.help() : null, note: kh.note }),
      setKeysHidden: (v) => khHide(v),
      audio: () => (audio ? audio.state() : null),
      anim: () => (anim ? anim.state() : null),
    });
    hook.debugParts = () => collectDebug();                            // THE DEBUG REPORT (tests): the parts a press would take now
    hook.debugRun = () => dbg.run().then((r) => ({ name: r.name, bytes: r.text.length }));
    Object.defineProperty(hook, 'renders', { get: () => renders, configurable: true });
  }

  /* ---- load ---- */
  const load = async (pre) => {
    hook.state = 'boot'; els.err.hidden = true; els.boot.hidden = false; canvas.hidden = true; els.bar.value = 0; els.status.textContent = '';
    document.body.dataset.state = 'boot';
    els.bootText.textContent = 'Fetching the ROM from this site...';
    try {
      const progress = (got, total) => { els.bar.value = got / total; els.bootText.textContent = 'Loading ROM  ' + mbs(got) + ' / ' + mbs(total) + ' MB'; };
      let loaded;
      if (pre) { if (early.total) progress(early.got, early.total); early.onProgress = progress; try { loaded = await pre; } finally { early.onProgress = null; } }
      else loaded = await loadVerifiedRom({ onProgress: progress, deferVerify: true });
      els.bar.value = 1; els.bootText.textContent = 'Checking the ROM and decoding its art...';
      if (!loaded.cached) await new Promise((r) => setTimeout(r, 0));
      return loaded;
    } catch (e) { showError(describeRomError(e)); return null; }
  };
  // a RECALLED copy whose SHA-256 fails the re-check: reload once through the full path (the Arena's rule), then show the error
  function recalledCopyFailed(e) {
    let tried = false; try { tried = session.getItem(RETRY_KEY) === '1'; session.setItem(RETRY_KEY, '1'); } catch (_e) { /* blocked: a first try */ }
    if (!tried) window.location.reload(); else showError(describeRomError(e));
  }
  const json = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(url + ': HTTP ' + r.status); return r.json(); };

  let manifest0 = null;
  /* ---- THE SECOND ROM (Pokemon Ultra Violet: the Kanto zone, RULES.md "Zones") ----
   * fetched from this site like SoulGold (rom_frlg.js loadUvRom: the pinned length, header and SHA-256; kept in Cache Storage) only when it is
   * needed: when the KANTO row of CHOOSE A STARTING ZONE is highlighted (campaign effect 'zoneList') or when a stored run (either slot) is in its zone. It joins the game with
   * G.addRom('uv'); if it cannot be had, G.failRom('uv') hides the zone (hook.uv says why) and everything else plays on. */
  let uvLoad = null;
  function ensureUv(onProgress = null) {
    if (uvLoad) return uvLoad;
    if (!G || !G.romsWanted().includes('uv')) return Promise.resolve(true);
    hook.uv = { state: 'loading' };
    if (G.romProgress) G.romProgress('uv', 0, 1);
    uvLoad = import('./rom_frlg.js').then((F) => F.loadUvRom({ onProgress: (got, total) => { hook.uv.got = got; hook.uv.total = total; if (G.romProgress) G.romProgress('uv', got, total); if (onProgress) onProgress(got, total); } }))
      .then((r) => {
        const ids = G.addRom('uv', r.bytes);
        hook.uv = { state: 'ready', sha256: r.sha256, cached: !!r.cached, zones: ids, errors: { ...G.regionErrors } };
        if (els.status.textContent && !/Ultra Violet/.test(els.status.textContent)) els.status.textContent += ' Kanto: Pokemon Ultra Violet verified (SHA-256 ' + r.sha256.slice(0, 8) + '...).';
        if (audio && audioMod0) { try { audio.setRom({ bytes: bytes0, pack: G.kit.pack, plan: audioMod0.buildSongPlan({ rom: bytes0, G, manifest: manifest0 }) }); } catch (_e) { /* the music plan of the new zone: silent on failure */ } }
        return true;
      }, (e) => { G.failRom('uv'); hook.uv = { state: 'failed', kind: (e && e.kind) || null, error: String((e && e.message) || e) }; console.warn('[tactics] Ultra Violet is unavailable; the Kanto zone is hidden:', e); return false; });
    return uvLoad;
  }
  let audioMod0 = null, bytes0 = null;
  async function start({ bytes, sha256, cached, verify }) {
    try {
      let [manifest, storyManifest, textManifest] = await Promise.all([json(new URL('../stage.manifest.json', import.meta.url)), json(new URL('../story.manifest.json', import.meta.url)), json(new URL('../../pokemonarena/text_manifest.json', import.meta.url)).catch(() => null)]);
      // (story) each zone's beat file (story.manifest.json regions[z].beats, e.g. story.beats.kanto-uv.json): a zone without one plays as before (the world
      // map only); ?story=0 loads none (tests)
      let beatFiles = {};
      if (!/[?&]story=0\b/.test(location.search)) await Promise.all(Object.entries(storyManifest.regions || {}).filter(([, r]) => r && typeof r.beats === 'string').map(([z, r]) => json(new URL('../' + r.beats, import.meta.url)).then((b) => { if (b) beatFiles[z] = b; }).catch(() => null)));
      // [story:parts] the zone's campaign written in parts (story.manifest.json regions[z].parts: story.part.<zone>.<part>.json or story.part.<name>.json,
      // story_parts.js): their stages and world nodes always join the region (the campaign order); their chapters join the zone's beat file when it has
      // one. A part that is missing or does not fit (its pinned seam is not the zone's end) is left out: the zone keeps the story it has
      const partNames = Object.values(storyManifest.regions || {}).flatMap((r) => (r && Array.isArray(r.parts) ? r.parts : [])).filter((f) => typeof f === 'string').filter((f) => PART_FILE.test(f));
      const parts = partNames.length ? (await Promise.all(partNames.map((f) => json(new URL('../' + f, import.meta.url)).catch(() => null)))).filter(Boolean) : [];
      { const ap = applyStoryParts(storyManifest, beatFiles, parts); ({ storyManifest, beatFiles } = ap); if (ap.errors.length) console.warn('story parts left out', ap.errors); }
      G = buildCampaignGame({ rom: bytes, manifest, storyManifest, textManifest, beatFiles }); manifest0 = manifest; bytes0 = bytes;
      game = G.quick; C = G.C; T = game.tactics;
      if (G.teachyHost) G.teachyHost.loadTips(readTips());                       // (teachy)
      { const zs = [savedZone(get(CAMP_KEY)), savedZone(get(HELD_KEY))]; if (zs.some((z) => z && G.romFor(z) === 'uv')) { els.bootText.textContent = 'Loading Pokemon Ultra Violet (your run is in Kanto)...'; await ensureUv((got, total) => { els.bar.value = got / total; els.bootText.textContent = 'Loading Ultra Violet  ' + mbs(got) + ' / ' + mbs(total) + ' MB'; }); } }
      const q = seedFromQuery(location.search);
      const seed = q !== null ? q : (() => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] >>> 0; })();
      arrangeSaves();
      camp = C.init({ seed, saved: readCampaign(), quick: readSave(), held: readHeld(), speed: get(SPEED_KEY) /* [genre:tempo] */, enc: get(ENC_KEY) /* [ow-wild] */, tspd: get(TSPD_KEY) /* [options] */, btn: get(BTN_KEY) /* [options] */, frame: get(FRAME_KEY) === null ? null : Number(get(FRAME_KEY)) /* [frame] */, auto: get(AUTO_KEY), mono: get(MONO_KEY) === '1' /* [optguide] */, dark: get(DARK_KEY) === '1' /* [bagdark] */, ows: get(OWS_KEY) === null ? null : Number(get(OWS_KEY)) /* [owspeed] */, surfMus: get(SURF_KEY), bintro: get(BINTRO_KEY) /* [surfmus] [bintro] */, uianim: get(UIANIM_KEY) /* [uianim] */, follow: get(FOLLOW_KEY) /* [follow] */, pstyle: get(PSTYLE_KEY) /* [party-styles] */, lvcap: get(LVCAP_KEY), tscale: get(TSCALE_KEY), wscale: get(WSCALE_KEY), diff: get(DIFF_KEY) /* [battleopts] */, anim: get(ANIM_KEY), tick: get(TICK_KEY) === '1' /* (tfix-4) [dpad-silent] CLICK is OFF unless turned on */, note: bootNote ? bootNote.map((k) => word(k)) : null });
      claim();
      model = null;
      makeHook(seed);
      openAcct();
    } catch (e) {
      if (!verify) { showError(describeRomError(e)); return; }
      let bad = null; try { await verify(); } catch (ve) { bad = ve; }
      if (bad) recalledCopyFailed(bad); else showError(describeRomError(e));
      return;
    }
    els.boot.hidden = true; els.err.hidden = true; canvas.hidden = false;
    document.body.dataset.state = 'ready';
    loadSaveLink().then((ok) => { if (ok) draw(); }, (e) => loopFault('save link', e));   // (the save-link patch) a save link opened here loads its save
    if (errNav) { try { errNav.disable(); } catch (_e) { /* ignore */ } }
    els.status.textContent = 'Pokemon Tactics ' + versionLabel() + '. ROM verified: Pokemon SoulGold v1.1.1 (SHA-256 ' + sha256.slice(0, 8) + '...). Everything on screen is drawn from it; nothing is uploaded.';
    if (hook.uv && hook.uv.state === 'ready') els.status.textContent += ' Kanto: Pokemon Ultra Violet verified (SHA-256 ' + hook.uv.sha256.slice(0, 8) + '...).';   // it arrived during the boot (a stored Kanto run)
    if (hook.uvSaveBlocked) {     // a Kanto run is kept but cannot be played: say so on the page (#note, under the picture) and why
      const msg = 'Your Kanto run is saved and kept, but it needs Pokemon Ultra Violet, which could not be loaded this visit. A NEW GAME will not replace it; reload to try again.';
      if (els.note) { els.note.textContent = msg; els.note.hidden = false; }
      hook.note = msg;
    }
    touchPad = coarse();
    kh.device = touchPad ? 'touch' : 'keyboard';                 // before any input: a touch screen's words, else the keyboard's (a PC player needs the keys first)
    khPaint(true); khApplyHelp();
    fit();
    wireInput();
    hook.state = 'ready'; hook.kind = null; hook.error = null; hook.sha256 = sha256;
    hook.rom = { cached: !!cached, verified: !cached };
    if (!cached) { try { session.removeItem(RETRY_KEY); } catch (_e) { /* ignore */ } }
    if (verify) window.requestAnimationFrame(() => window.setTimeout(() => verify().then(() => { hook.rom.verified = true; }, recalledCopyFailed), 0));
    focusCanvas();
    startSound(bytes, manifest0);
    runLoop();
    vsSha = sha256;
    const at = roomFromQuery(location.search);
    if (at) openVersus(at);           // a friend's VERSUS link (or a reload of a match): straight into the room
  }
  // SOUND: loaded after the game is up (a missing or failing engine leaves the game playable and silent)
  async function startSound(bytes, manifest) {
    try {
      const [soundMod, mapMod, audioMod] = await Promise.all([import('../../pokemonarena/js/sound_system.js'), import('../../pokemonarena/js/music_map.js'), import('./audio.js')]);
      const a = audioMod.createTacticsAudio({ soundMod, mapMod, input, storage: audioMod.tacticsStorage(store), enableDomNav: nav.enableDomNav,
        onPanelOpen: () => { dialogOpen = true; }, onPanelClose: () => { dialogOpen = false; } });
      a.setRom({ bytes, pack: G.kit.pack, plan: audioMod.buildSongPlan({ rom: bytes, G, manifest }) });
      audioMod0 = audioMod;
      audio = a; hook.sound = a.sys;
      // THE AUDIO BAR in the header, beside Fullscreen: the Arena's (pokemonarena/js/audiobar.js, unchanged) on this page's mixer, so its slider IS the SOUND
      // panel's Master (one stored setting; each moves the other at once). No music changer: the game picks every song (audio.js).
      try {
        const [ab, mixMod] = await Promise.all([import('../../pokemonarena/js/audiobar.js'), import('../../pokemonarena/js/audio_mixer.js')]);
        mixFns = mixMod;
        hook.bar = ab.mountAudioBar({ doc: document, win: window, sys: { mixer: a.sys.mixer, page: 'tactics', toast: a.sys.toast }, host: els.top });
      } catch (e) { console.warn('[tactics] the audio bar could not start:', e); hook.barError = String(e && e.message ? e.message : e); }
    } catch (e) { console.warn('[tactics] the sound could not start; the game plays silent:', e); hook.soundError = String(e && e.message ? e.message : e); }
    startAnim(bytes);
  }
  // (tfix-4) THE ROM MOVE ANIMATIONS: the Arena's move animator on the SoulGold ROM (anim.js). Loaded after the game is up; until it is (or if it
  // cannot load) the strikes play on the map only. ?anim=off turns the loading off (the cut-in tests turn it on).
  async function startAnim(bytes) {
    try {
      const [mod, am] = await Promise.all([import('../../pokemonarena/js/move_anim.js'), import('./anim.js')]);
      let coverage = null;
      try { const r = await fetch('../pokemonarena/js/anim_coverage.json'); if (r.ok) coverage = await r.json(); } catch (_e) { coverage = null; }
      const zoneOf = () => { const id = camp && camp.run && camp.run.region; return id && G.regions && G.regions[id] ? G.regions[id] : null; };
      const a = am.createTacticsAnim({ ui: G.kit.ui,
        sounds: { effect: (i, p) => { if (audio) audio.effectIndex(i, p); }, cry: (sp) => { if (audio) audio.cry(sp, 'normal'); } },
        speciesOf: (sp) => { const z = zoneOf(); if (z && z.rom === 'uv') { const r = z.pack.species[sp]; return (r && r.sgSpecies) || 0; } return sp; },
        nameOf: (sp) => { const z = zoneOf(), pk = z && z.pack ? z.pack : G.kit.pack, r = pk.species[sp]; return r ? r.label || r.name : ''; } });
      a.setAnimator(await mod.createMoveAnimator({ rom: bytes, coverage }));
      anim = a; hook.animReady = true;
    } catch (e) { console.warn('[tactics] the move animations could not load; strikes play on the map:', e); hook.animError = String(e && e.message ? e.message : e).slice(0, 160); }
  }

  const loaded = await load(earlyLoad);
  els.retry.addEventListener('click', async () => { const l = await load(); if (l) await start(l); });
  if (!loaded) return;
  await start(loaded);
}

if (hasDom) {
  main().catch((e) => {
    const err = document.getElementById('error');
    if (err) { err.hidden = false; document.getElementById('errTitle').textContent = 'Something went wrong'; document.getElementById('errMsg').textContent = String(e && e.message ? e.message : e); const b = document.getElementById('boot'); if (b) b.hidden = true; }
    if (window.__tacticsHub) { window.__tacticsHub.state = 'error'; window.__tacticsHub.kind = 'internal'; window.__tacticsHub.error = String(e && e.message ? e.message : e); }
    console.error(e);
  });
}
