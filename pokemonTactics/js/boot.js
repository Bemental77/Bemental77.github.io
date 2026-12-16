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
//   hash(), commands(), replayHash(), frameHash(), canvasHash(), words(), said() }

import { loadVerifiedRom } from '../../pokemonarena/js/romfetch.js';
import { describeRomError, showRomError } from '../../pokemonarena/js/rom_error.js';
import { fitPicture, createFullscreen, stackBelow } from '../../pokemonarena/js/screenfit.js';
import { createControlsDialog } from '../../pokemonarena/js/controls_dialog.js';
import { hintFor } from '../../pokemonarena/js/hints.js';
import { buildGame } from './game.js';
import { fallbacks } from './words.js';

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
  const els = { boot: $('boot'), bar: $('bar'), bootText: $('bootText'), err: $('error'), errTitle: $('errTitle'), errMsg: $('errMsg'), errDetail: $('errDetail'), retry: $('retry'), status: $('romStatus'), top: $('top'), padA: $('dpad'), padB: $('ab'), controls: $('controlsBtn'), live: $('live'), dialog: $('controlsDialog'), keys: $('keys') };
  const hook = window.__tacticsHub = { state: 'boot', kind: null, error: null };
  const input = typeof inputMod.createInput === 'function' ? inputMod.createInput({ storageKey: BINDINGS_KEY }) : null;
  const session = (() => { try { return window.sessionStorage; } catch (_e) { return null; } })();
  let game = null, T = null, model = null, touchPad = false, dialogOpen = false, errNav = null;
  const mbs = (n) => (n / 1048576).toFixed(1);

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
  function fit() {
    hook.scale = fitPicture({ doc: document, win: window, canvas, top: els.top, padA: els.padA, padB: els.padB, touchPad, hint: document.body.dataset.state === 'ready' ? (touchPad ? 44 : stackBelow(window, [els.status, els.keys])) : 0 });
  }
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', fit);
  hook.fullscreen = createFullscreen({ doc: document, win: window, buttons: [$('fullBtn'), $('fullExit')], onChange: () => fit(), storage: session, key: FULL_KEY });
  document.addEventListener('fullscreenchange', () => setTimeout(fit, 120)); document.addEventListener('webkitfullscreenchange', () => setTimeout(fit, 120));
  const focusCanvas = () => { try { if (!canvas.hidden) canvas.focus({ preventScroll: true }); } catch (_e) { /* ignore */ } };

  /* ---- the Controls panel (the Arena's shared dialog) ---- */
  const ctlDlg = input ? createControlsDialog({
    input, enableDomNav: nav.enableDomNav, el: els.dialog,
    onOpen: () => { dialogOpen = true; },
    onClose: () => { dialogOpen = false; setTimeout(() => { if (!dialogOpen) focusCanvas(); }, 0); },
  }) : null;
  async function openControls() { if (dialogOpen || !ctlDlg) return; await ctlDlg.open(); }
  els.controls.addEventListener('click', (e) => { openControls(); if (e.detail > 0 && !dialogOpen) focusCanvas(); });

  /* ---- the suspend save: the seed + every sim command so far (sim.js replays them exactly), in localStorage, written after each command ---- */
  const SAVE_KEY = 'tactics.suspend.v1';
  const store = (() => { try { const s = window.localStorage; s.getItem(SAVE_KEY); return s; } catch (_e) { return null; } })();
  let savedLen = -1;
  function readSave() {
    if (!store) return null;
    try { const s = JSON.parse(store.getItem(SAVE_KEY) || 'null'); return s && s.v === 1 && Number.isInteger(s.seed) && Array.isArray(s.commands) && s.commands.length ? s : null; } catch (_e) { return null; }
  }
  function clearSave() { savedLen = -1; if (store) try { store.removeItem(SAVE_KEY); } catch (_e) { /* storage refused: nothing to clear */ } }
  function writeSave() {
    if (!store || !model || model.scene !== 'map' || !model.sim) return;
    if (model.sim.over) { clearSave(); return; }
    const cmds = T.commands(model);
    if (cmds.length === savedLen || !cmds.length) return;
    try { store.setItem(SAVE_KEY, JSON.stringify({ v: 1, seed: model.seed >>> 0, commands: cmds, at: Date.now() })); savedLen = cmds.length; hook.saved = savedLen; } catch (_e) { /* quota / private mode: the game goes on unsaved */ }
  }

  /* ---- the model ---- */
  function run(r) {
    model = r.model;
    for (const e of r.effects || []) {
      if (e.type === 'controls') openControls();
      if (e.type === 'start' || e.type === 'badSave') clearSave();
      if (e.type === 'continue') savedLen = T.commands(model).length;
    }
    writeSave();
  }
  const press = (a) => { if (!model) return; run(T.press(model, a)); };
  const pointer = (ev) => { if (!model) return; run(T.pointer(model, ev)); };

  /* ---- drawing ---- */
  const img = new ImageData(SCREEN_W, SCREEN_H);
  let lastSpoken = '', renders = 0;
  function draw() {
    const v = T.view(model);
    const f = game.screen.render(v);
    img.data.set(f.rgba); ctx.putImageData(img, 0, 0); renders++;
    speak(v);
  }
  // a plain-text mirror of the picture for screen readers (the canvas itself has only a static label)
  function speak(v) {
    let s = '';
    if (v.scene === 'title') s = 'Pokemon Tactics. ' + v.title.menu.rows[v.title.menu.cursor].label + '.';
    else if (v.result) s = v.result.lines.join(' ') + ' ' + v.result.menu.rows[v.result.menu.cursor].label + '.';
    else if (v.banner) s = v.banner.lines.join(', ') + '.';
    else if (v.msg) s = v.msg.join(' ');
    else if (v.forecast) s = v.forecast.left.name + ' uses ' + v.forecast.move + ' on ' + v.forecast.right.name + '. Damage ' + v.forecast.left.dmg.join(' to ') + ', hit ' + v.forecast.left.hit + ' percent.';
    else if (v.moves) s = v.moves.rows[v.moves.cursor].label + ', PP ' + v.moves.pp + ' of ' + v.moves.maxPp + '.';
    else if (v.menu) s = v.menu.rows[v.menu.cursor].label + '.';
    else if (v.info) s = v.info.name + ', level ' + v.info.level + ', HP ' + v.info.hp + ' of ' + v.info.maxHp + '.';
    if (s !== lastSpoken) { lastSpoken = s; els.live.textContent = s; }
  }

  /* ---- input ---- */
  function wireInput() {
    if (!input) {
      window.addEventListener('keydown', (e) => { if (dialogOpen || e.ctrlKey || e.metaKey || e.altKey) return; const a = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'a', m: 'a', n: 'b', z: 'a', x: 'b', Backspace: 'b', Escape: 'b' }[e.key]; if (a) { e.preventDefault(); press(a); } });
      return;
    }
    hook.input = input;
    let padTimer = null;
    const padTo = (on) => { touchPad = on; clearTimeout(padTimer); padTimer = setTimeout(() => { padTimer = null; fit(); }, 450); };
    input.on('source', (e) => { if (e.source === 'touch' && !touchPad) padTo(true); else if (e.source === 'mouse' && touchPad) padTo(false); });
    if (els.keys) {
      // the Arena's device hint (hints.js hintFor, as its watchHints paints it), plus what this game adds: END TURN and a foe's range, in the
      // words of the device the player last used (input.glyph follows rebinding)
      const keysEl = els.keys, first = keysEl.textContent;
      const tail = (src) => {
        const g = (a) => { try { return input.glyph(a, src) || ''; } catch (_e) { return ''; } };
        if (src === 'keyboard' || src === 'gamepad') return g('a') + ' on an empty cell or ' + g('start') + ': END TURN' + ' \u00b7 ' + g('a') + ' on a foe: its range' + ' \u00b7 ' + g('l') + ' / ' + g('r') + ': next ready unit';
        if (src === 'mouse' || src === 'touch') return 'an empty cell: END TURN \u00b7 a foe: its range';
        return '';
      };
      const paint = (src) => { const t = hintFor(input, src, { menu: false, pad: () => touchPad }), x = t ? tail(src) : ''; keysEl.textContent = t ? t + (x ? ' \u00b7 ' + x : '') : first; keysEl.dataset.hintSource = t ? src : ''; };
      input.on('source', (e) => paint(e.source));
      input.on('bindings', () => { if (input.sourceKnown) paint(input.lastSource); });
    }
    const toLocal = input.mapClientToLogical(canvas, SCREEN_W, SCREEN_H);
    input.registerPointerTarget(canvas, { toLocal });
    for (const b of document.querySelectorAll('[data-btn]')) input.bindPad(b, b.dataset.btn);
    input.on('action', (e) => {
      if (!e.pressed || e.native || dialogOpen) return;
      press(e.action);
    });
    input.on('pointer', (e) => {
      if (dialogOpen || e.el !== canvas || !e.inside) return;
      if (e.kind === 'move' || (e.kind === 'down' && e.source === 'touch')) pointer({ kind: 'move', x: e.x, y: e.y });
      else if (e.kind === 'click') pointer({ kind: 'click', x: e.x, y: e.y });
    });
  }

  /* ---- the clock: a fixed 59.7275 Hz step whatever the display rate; nothing that throws in a frame stops it ---- */
  function loopFault(where, e) { const msg = where + ': ' + String(e && e.message ? e.message : e); if (hook.loopError !== msg) { hook.loopError = msg; console.error('[tactics] a frame failed (' + where + ')', e); } }
  function runLoop() {
    let last = performance.now(), acc = 0;
    const loop = (now) => {
      requestAnimationFrame(loop);
      try {
        const dt = Math.min(250, now - last); last = now;
        if (!document.hidden && !hook.paused) { acc += dt; let n = 0; while (acc >= STEP_MS && n < 8) { acc -= STEP_MS; n++; run(T.tick(model)); } if (n >= 8) acc = 0; }
      } catch (e) { loopFault('tick', e); }
      try { draw(); } catch (e) { loopFault('draw', e); }
    };
    try { draw(); } catch (e) { loopFault('draw', e); }
    requestAnimationFrame(loop);
  }

  /* ---- the test hook ---- */
  function fnv(u8) { let h = 0x811c9dc5; for (let i = 0; i < u8.length; i++) h = Math.imul(h ^ u8[i], 0x01000193) >>> 0; return h.toString(16).padStart(8, '0'); }
  function makeHook(seed) {
    Object.assign(hook, {
      seed,
      model: () => model,
      view: () => T.view(model),
      press: (a) => { press(a); return T.view(model).mode; },
      pointer: (ev) => { pointer(ev); return T.view(model).mode; },
      tick: (n = 1) => { for (let i = 0; i < n; i++) run(T.tick(model)); draw(); return T.view(model).mode; },
      pause: (v) => { hook.paused = !!v; },
      busy: () => T.busy(model),
      hash: () => T.hash(model),
      commands: () => T.commands(model),
      replayHash: () => (model.sim ? game.replay(model.seed, T.commands(model)).hash : ''),
      frameHash: () => fnv(game.screen.render(T.view(model)).rgba),
      canvasHash: () => fnv(ctx.getImageData(0, 0, SCREEN_W, SCREEN_H).data),
      words: () => fallbacks(),
      said: () => game.screen.said(),
      dialogOpen: () => dialogOpen,
      openControls,
    });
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

  async function start({ bytes, sha256, cached, verify }) {
    try {
      const [manifest, textManifest] = await Promise.all([json(new URL('../stage.manifest.json', import.meta.url)), json(new URL('../../pokemonarena/text_manifest.json', import.meta.url)).catch(() => null)]);
      game = buildGame({ rom: bytes, manifest, textManifest });
      T = game.tactics;
      const q = seedFromQuery(location.search);
      const seed = q !== null ? q : (() => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] >>> 0; })();
      model = T.init(seed, readSave());
      makeHook(seed);
    } catch (e) {
      if (!verify) { showError(describeRomError(e)); return; }
      let bad = null; try { await verify(); } catch (ve) { bad = ve; }
      if (bad) recalledCopyFailed(bad); else showError(describeRomError(e));
      return;
    }
    els.boot.hidden = true; els.err.hidden = true; canvas.hidden = false;
    document.body.dataset.state = 'ready';
    if (errNav) { try { errNav.disable(); } catch (_e) { /* ignore */ } }
    els.status.textContent = 'ROM verified: Pokemon SoulGold v1.1.1 (SHA-256 ' + sha256.slice(0, 8) + '...). Everything on screen is drawn from it; nothing is uploaded.';
    touchPad = coarse();
    fit();
    wireInput();
    hook.state = 'ready'; hook.kind = null; hook.error = null; hook.sha256 = sha256;
    hook.rom = { cached: !!cached, verified: !cached };
    if (!cached) { try { session.removeItem(RETRY_KEY); } catch (_e) { /* ignore */ } }
    if (verify) window.requestAnimationFrame(() => window.setTimeout(() => verify().then(() => { hook.rom.verified = true; }, recalledCopyFailed), 0));
    focusCanvas();
    runLoop();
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
