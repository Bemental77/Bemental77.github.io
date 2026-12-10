// menus/testlab.js - TEST LAB: browse and test ALL kids, animations, directions, costumes, stages, audio and asset health.
// (PROFILES/LAB agent). Registered by the shell via register(app).
import { Nav } from './nav.js';
import { h, ensureCss, kidList, findKid, kidName, kidIdOf, portrait, colorChip, colorSetsOf, colorSetName, assetUrl, toast, storeOf } from './profiles.js';

const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const REQUIRED_ANIMS = ['idle', 'run', 'jump', 'fall', 'attack1', 'attack2', 'throw', 'hurt', 'knockdown', 'getup', 'celebrate', 'taunt', 'shield'];
const SPEEDS = [0, 0.1, 0.25, 0.5, 1, 2];
const ZOOMS = [1, 2, 3, 4, 5, 6, 8];
const BGS = ['checker', 'dark', 'light', 'grass', 'stage'];
const STAT_KEYS = ['weight', 'run', 'air', 'jump', 'fall', 'power', 'speed'];

function register(app) {
  if (app.screens && app.screens.testlab && app.screens.testlab._pf) return;
  ensureCss();

  // ---- module state (reset in mount)
  let rootEl = null, closed = true, raf = 0, offs = [];
  let sprites = null, spritesErr = '';
  let kidId = 'kid01', kidObj = null, loadingKid = null;
  let animMode = 'named', namedAnims = [], rawKeys = [], animIdx = 0, rawIdx = 0;
  let dirIdx = 4, speedIdx = 4, zoomIdx = 3, bgIdx = 0, stageIdx = 0, setIdx = 0, showAnchor = true, manual = 0;
  let t0 = 0, holdUntil = 0, tab = 'kid', audioView = 'music', audioKey = null;
  let canvas, capEl, warnEl, rows = [], animListEl, chipsEl, panelEl, kidCells = {}, tabBtns = {};
  let movesets = null, movesetsLoading = false;
  const stageImgs = new Map();
  let health = null, healthRunning = false, labMusic = false;

  const stages = () => (typeof app.stageList === 'function' ? app.stageList() : []);
  const colorCount = () => Math.max(1, colorSetsOf(app, kidId).length);

  // ------------------------------------------------------------------ sprites
  async function loadSprites() {
    try {
      sprites = await import('../engine/sprites.js');
      if (app.assets && app.assets.colors && sprites.setColorsData) sprites.setColorsData(app.assets.colors);
      spritesErr = '';
    } catch (e) { sprites = null; spritesErr = 'engine/sprites.js could not be loaded (' + (e && e.message || e) + ')'; }
  }
  async function selectKid(id, opts = {}) {
    if (!id) return;
    kidId = id;
    updateCells();
    const keepAnim = namedAnims[animIdx];
    const want = id;
    loadingKid = want;
    if (sprites) {
      try { kidObj = await sprites.loadKid(id); } catch (e) { kidObj = null; }
    } else kidObj = null;
    if (closed || loadingKid !== want) return;
    buildAnimLists(keepAnim);
    if (setIdx >= colorCount()) setIdx = 0;
    manual = 0; t0 = performance.now(); holdUntil = 0;
    if (!opts.quiet) ensureMovesets();
    refreshAll();
  }
  function buildAnimLists(keepName) {
    namedAnims = []; rawKeys = [];
    if (kidObj && kidObj.anims) {
      const names = Object.keys(kidObj.anims);
      const first = REQUIRED_ANIMS.filter((n) => names.includes(n));
      namedAnims = [...first, ...names.filter((n) => !first.includes(n)).sort()];
    }
    const ak = kidObj && kidObj.json && kidObj.json.akosAnims;
    if (ak) rawKeys = Object.keys(ak).sort((a, b) => (+a) - (+b));
    const at = keepName ? namedAnims.indexOf(keepName) : -1;
    animIdx = at >= 0 ? at : 0;
    rawIdx = Math.min(rawIdx, Math.max(0, rawKeys.length - 1));
    if (animMode === 'named' && !namedAnims.length && rawKeys.length) animMode = 'raw';
    if (animMode === 'raw' && !rawKeys.length && namedAnims.length) animMode = 'named';
  }
  const curName = () => (animMode === 'named' ? namedAnims[animIdx] : rawKeys[rawIdx]);
  const curDir = (now) => (dirIdx === 8 ? DIRS[Math.floor((now || performance.now()) / 700) % 8] : DIRS[dirIdx]);
  const speed = () => SPEEDS[speedIdx];
  function missingAnims() { return kidObj && kidObj.anims && !kidObj.placeholder ? REQUIRED_ANIMS.filter((n) => !kidObj.anims[n]) : []; }

  // current frame (for drawing + caption)
  function currentFrame(now) {
    if (!kidObj || !sprites) return null;
    const sp = speed();
    if (animMode === 'named') {
      const name = namedAnims[animIdx];
      if (!name) return null;
      const dir = curDir(now);
      const info = sprites.animInfo(kidObj, name, dir);
      if (sp === 0) {
        const n = Math.max(1, info.count);
        const i = ((manual % n) + n) % n;
        const f = sprites.frameForProgress(kidObj, name, dir, (i + 0.01) / n);
        return { frameIdx: f.frameIdx, flip: f.flip, i, n, name, dir, fps: info.fps };
      }
      if (holdUntil && now > holdUntil) { t0 = now; holdUntil = 0; }
      const tick = holdUntil ? 1e9 : ((now - t0) / 1000) * 60 * sp;
      const f = sprites.frameFor(kidObj, name, dir, tick);
      if (f.done && !holdUntil && info.loop === false) holdUntil = now + 500;
      const n = Math.max(1, info.count);
      const i = info.loop === false ? Math.min(n - 1, Math.floor((Math.max(0, tick) * (info.fps || 12)) / 60)) : Math.floor((Math.max(0, tick) * (info.fps || 12)) / 60) % n;
      return { frameIdx: f.frameIdx, flip: f.flip, i, n, name, dir, fps: info.fps };
    }
    const key = rawKeys[rawIdx];
    const ak = kidObj.json && kidObj.json.akosAnims && kidObj.json.akosAnims[key];
    if (!ak || !ak.frames || !ak.frames.length) return { frameIdx: 0, flip: false, i: 0, n: 0, name: '#' + key, dir: ak ? ak.dir : '?', empty: true };
    const n = ak.frames.length, fps = ak.fps || 12;
    const i = sp === 0 ? ((manual % n) + n) % n : Math.floor((((now - t0) / 1000) * fps * sp)) % n;
    return { frameIdx: ak.frames[i], flip: false, i, n, name: '#' + key + (ak.name ? ' ' + ak.name : ''), dir: ak.dir || '?', fps };
  }

  // ------------------------------------------------------------------ drawing
  function stageImg(st) {
    if (!st || !st.bg) return null;
    let e = stageImgs.get(st.id);
    if (!e) { e = { img: new Image(), ok: false, err: false }; e.img.onload = () => { e.ok = true; }; e.img.onerror = () => { e.err = true; }; e.img.src = assetUrl(app, st.bg); stageImgs.set(st.id, e); }
    return e.ok ? e.img : (e.err ? false : null);
  }
  function drawBg(ctx, W, H, ax, ay, z) {
    const bg = BGS[bgIdx];
    if (bg === 'checker') {
      const s = 12;
      for (let y = 0; y < H; y += s) for (let x = 0; x < W; x += s) { ctx.fillStyle = ((x / s + y / s) & 1) ? '#26352b' : '#1d2a21'; ctx.fillRect(x, y, s, s); }
    } else if (bg === 'dark') { ctx.fillStyle = '#0b0f0c'; ctx.fillRect(0, 0, W, H); }
    else if (bg === 'light') { ctx.fillStyle = '#d9e2dc'; ctx.fillRect(0, 0, W, H); }
    else if (bg === 'grass') { ctx.fillStyle = '#3c8d3c'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#ffffff22'; ctx.fillRect(0, ay, W, 2); }
    else {
      const st = stages()[stageIdx];
      const img = stageImg(st);
      ctx.fillStyle = '#111'; ctx.fillRect(0, 0, W, H);
      if (img) {
        const ar = st.arena || { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
        const wx = ar.x + ar.w / 2, wy = ar.y + ar.h * 0.55;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, ax - wx * z, ay - wy * z, img.naturalWidth * z, img.naturalHeight * z);
        ctx.strokeStyle = '#ffd23f88'; ctx.lineWidth = 1;
        ctx.strokeRect(ax - wx * z + ar.x * z, ay - wy * z + ar.y * z, ar.w * z, ar.h * z);
      } else {
        ctx.fillStyle = '#9db8a3'; ctx.font = '13px sans-serif';
        ctx.fillText(st ? (img === false ? 'stage image missing: ' + st.bg : 'loading ' + st.bg + ' ...') : 'no stages.json yet', 12, 24);
      }
    }
  }
  function draw(now) {
    if (closed) return;
    raf = requestAnimationFrame(draw);
    if (!canvas || !canvas.isConnected) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) return;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    const z = ZOOMS[zoomIdx];
    const ax = Math.round(W / 2), ay = Math.round(H * 0.78);
    drawBg(ctx, W, H, ax, ay, z);
    // ground shadow
    ctx.fillStyle = '#0005'; ctx.beginPath(); ctx.ellipse(ax, ay, 10 * z, 3.5 * z, 0, 0, 6.3); ctx.fill();
    const f = currentFrame(now);
    let cap = kidId + '  ' + kidName(app, kidId);
    if (!sprites) cap += '\n' + (spritesErr || 'loading engine/sprites.js ...');
    else if (!kidObj) cap += '\nloading sprites ...';
    else if (f) {
      try {
        const rgb = sprites.colorsFor(kidId, setIdx);
        const colored = sprites.getColored(kidObj, rgb);
        sprites.drawFrame(ctx, kidObj, colored, f.frameIdx, ax, ay, { flip: f.flip, scale: z });
        const fr = kidObj.frames[f.frameIdx];
        if (showAnchor) {
          if (fr) {
            ctx.strokeStyle = '#4cf0ff'; ctx.lineWidth = 1;
            const bx = f.flip ? ax - (fr.ox + fr.w) * z : ax + fr.ox * z;
            ctx.strokeRect(Math.round(bx) + 0.5, Math.round(ay + fr.oy * z) + 0.5, fr.w * z, fr.h * z);
          }
          ctx.strokeStyle = '#ff3d6e'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(ax - 14, ay + 0.5); ctx.lineTo(ax + 14, ay + 0.5); ctx.moveTo(ax + 0.5, ay - 14); ctx.lineTo(ax + 0.5, ay + 14); ctx.stroke();
          ctx.fillStyle = '#ff3d6e'; ctx.fillRect(ax - 2, ay - 2, 5, 5);
        }
        cap += '\n' + (animMode === 'raw' ? 'raw akos ' : '') + f.name + '  dir ' + f.dir + (dirIdx === 8 ? ' (auto)' : '') + '  frame ' + (f.n ? (f.i + 1) + '/' + f.n : '-') + ' (atlas #' + f.frameIdx + (fr ? ', ' + fr.w + 'x' + fr.h + ', ox ' + fr.ox + ' oy ' + fr.oy : ', no such frame') + ')';
        cap += '\ncostume ' + setIdx + ': ' + colorSetName(app, kidId, setIdx) + '   x' + z + '   ' + (speed() === 0 ? 'paused' : speed() + 'x speed');
      } catch (e) { cap += '\ndraw error: ' + (e && e.message || e); }
    } else cap += '\nno animation';
    if (capEl.textContent !== cap) capEl.textContent = cap;
    let warn = '';
    if (kidObj && kidObj.placeholder) warn = 'Sprite data for ' + kidId + ' is missing - showing the engine placeholder.';
    else if (kidObj && !namedAnims.length && animMode === 'named') warn = 'This kid has no named animations yet (only raw akosAnims: ' + rawKeys.length + ').';
    if (warnEl.textContent !== warn) warnEl.textContent = warn;
  }

  // ------------------------------------------------------------------ controls
  function cyc(label, text, step, key) {
    const el = h('button', { class: 'pf-cycle', type: 'button', 'data-nav': true, 'data-nav-adjust': true, 'data-key': key },
      h('b', { text: label }), h('span', { class: 'ar', 'data-d': '-1', text: '<' }), h('span', { class: 'v' }), h('span', { class: 'ar', 'data-d': '1', text: '>' }));
    const v = el.querySelector('.v');
    el.refresh = () => { v.textContent = text(); };
    el.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('.ar'); step(a ? +a.dataset.d : 1); refreshAll(); });
    el.addEventListener('nav-adjust', (e) => { e.stopPropagation(); step(e.detail.dir); refreshAll(); });
    rows.push(el);
    el.refresh();
    return el;
  }
  const wrap = (i, d, n) => (n ? ((i + d) % n + n) % n : 0);
  function animCount() { return animMode === 'named' ? namedAnims.length : rawKeys.length; }
  function stepAnim(d) {
    if (animMode === 'named') animIdx = wrap(animIdx, d, namedAnims.length); else rawIdx = wrap(rawIdx, d, rawKeys.length);
    manual = 0; t0 = performance.now(); holdUntil = 0;
  }
  function frameCountNow() { const f = currentFrame(performance.now()); return f ? f.n : 0; }
  function buildControls() {
    rows = [];
    return h('div', { class: 'tl-ctl' },
      cyc('Kid', () => kidId + ' ' + kidName(app, kidId), (d) => stepKid(d), 'cy-kid'),
      cyc('Anim set', () => (animMode === 'named' ? 'Named (' + namedAnims.length + ')' : 'Raw akos (' + rawKeys.length + ')'), () => {
        animMode = animMode === 'named' ? 'raw' : 'named';
        if (animMode === 'raw' && !rawKeys.length) animMode = 'named';
        if (animMode === 'named' && !namedAnims.length) animMode = 'raw';
        manual = 0; t0 = performance.now();
      }, 'cy-mode'),
      cyc('Animation', () => (animCount() ? (animMode === 'named' ? namedAnims[animIdx] : '#' + rawKeys[rawIdx] + (kidObj.json.akosAnims[rawKeys[rawIdx]].name ? ' ' + kidObj.json.akosAnims[rawKeys[rawIdx]].name : '')) + '  (' + ((animMode === 'named' ? animIdx : rawIdx) + 1) + '/' + animCount() + ')' : 'none'), stepAnim, 'cy-anim'),
      cyc('Direction', () => (dirIdx === 8 ? 'Auto-rotate' : DIRS[dirIdx] + (animMode === 'raw' ? ' (raw uses its own)' : '')), (d) => { dirIdx = wrap(dirIdx, d, 9); manual = 0; }, 'cy-dir'),
      cyc('Speed', () => (speed() === 0 ? 'Paused (step frames)' : speed() + 'x'), (d) => { speedIdx = wrap(speedIdx, d, SPEEDS.length); t0 = performance.now(); holdUntil = 0; }, 'cy-speed'),
      cyc('Frame', () => (speed() === 0 ? 'manual ' + (frameCountNow() ? ((manual % frameCountNow()) + frameCountNow()) % frameCountNow() + 1 : 0) + '/' + frameCountNow() : 'auto (pause to step)'), (d) => { if (speed() === 0) { const n = frameCountNow() || 1; manual = wrap(manual, d, n); } else { speedIdx = 0; manual = 0; } }, 'cy-frame'),
      cyc('Costume', () => setIdx + '/' + (colorCount() - 1) + '  ' + colorSetName(app, kidId, setIdx), (d) => { setIdx = wrap(setIdx, d, colorCount()); }, 'cy-set'),
      cyc('Zoom', () => 'x' + ZOOMS[zoomIdx], (d) => { zoomIdx = wrap(zoomIdx, d, ZOOMS.length); }, 'cy-zoom'),
      cyc('Background', () => BGS[bgIdx] === 'stage' ? 'Stage: ' + (stages()[stageIdx] ? stages()[stageIdx].name : 'none') : BGS[bgIdx], (d) => {
        if (BGS[bgIdx] === 'stage' && stages().length > 1 && ((d > 0 && stageIdx < stages().length - 1) || (d < 0 && stageIdx > 0))) stageIdx += d;
        else { bgIdx = wrap(bgIdx, d, BGS.length); if (BGS[bgIdx] === 'stage') stageIdx = d < 0 ? Math.max(0, stages().length - 1) : 0; }
      }, 'cy-bg'),
      cyc('Anchor', () => (showAnchor ? 'Shown (feet point + frame box)' : 'Hidden'), () => { showAnchor = !showAnchor; }, 'cy-anchor'));
  }
  function stepKid(d) {
    const l = kidList(app); if (!l.length) return;
    const i = Math.max(0, l.findIndex((k) => k.id === kidId));
    const nk = l[wrap(i, d, l.length)];
    selectKid(nk.id);
    const c = kidCells[nk.id]; if (c) c.scrollIntoView({ block: 'nearest' });
  }
  function refreshAnimList() {
    if (!animListEl) return;
    animListEl.replaceChildren();
    if (animMode === 'named') {
      namedAnims.forEach((n, i) => animListEl.append(h('button', { class: 'btn' + (i === animIdx ? ' on' : ''), type: 'button', 'data-nav': true, text: n, onclick: () => { animIdx = i; manual = 0; t0 = performance.now(); holdUntil = 0; refreshAll(); } })));
      const miss = missingAnims();
      if (miss.length) animListEl.append(h('span', { class: 'tl-note', style: { color: 'var(--accent)' }, text: ' missing: ' + miss.join(', ') }));
    } else {
      const page = 40, start = Math.floor(rawIdx / page) * page;
      if (start > 0) animListEl.append(h('span', { class: 'tl-note', text: '...' + start + ' earlier  ' }));
      rawKeys.slice(start, start + page).forEach((k, j) => {
        const a = kidObj.json.akosAnims[k];
        animListEl.append(h('button', { class: 'btn' + (start + j === rawIdx ? ' on' : ''), type: 'button', 'data-nav': true, title: (a.name || 'unnamed') + ' dir ' + a.dir + ' frames ' + (a.frames ? a.frames.length : 0), text: '#' + k + (a.name ? ' ' + a.name : '') + ' ' + (a.dir || ''), onclick: () => { rawIdx = start + j; manual = 0; t0 = performance.now(); refreshAll(); } }));
      });
      if (start + page < rawKeys.length) animListEl.append(h('span', { class: 'tl-note', text: '  ' + (rawKeys.length - start - page) + ' more (use the Animation arrows)' }));
    }
  }
  function refreshChips() {
    if (!chipsEl) return;
    chipsEl.replaceChildren();
    const n = colorCount();
    for (let i = 0; i < n; i++) chipsEl.append(colorChip(app, kidId, i, { selected: i === setIdx, onclick: () => { setIdx = i; refreshAll(); } }));
  }
  function refreshAll() {
    if (closed) return;
    rows.forEach((r) => r.refresh());
    refreshAnimList(); refreshChips(); updateCells(); renderPanel();
  }

  // ------------------------------------------------------------------ left: kid grid
  function buildKidGrid() {
    kidCells = {};
    const g = h('div', { class: 'pf-kids' });
    for (const k of kidList(app)) {
      const c = h('button', { class: 'pf-kcell', type: 'button', 'data-nav': true, 'data-kid': k.id, 'data-key': 'kid-' + k.id, title: k.id + ' ' + kidName(app, k.id), onclick: () => selectKid(k.id) },
        portrait(app, k.id, '100%'), h('span', { class: 'kn', text: k.name || k.label || k.id }));
      kidCells[k.id] = c; g.append(c);
    }
    return g;
  }
  function updateCells() { for (const id in kidCells) kidCells[id].classList.toggle('sel', id === kidId); }

  // ------------------------------------------------------------------ right panel
  function kvTable(pairs) { return h('div', { class: 'tl-kv' }, pairs.flatMap(([k, v]) => [h('span', { text: k }), h('span', { text: v == null || v === '' ? '-' : String(v) })])); }
  function ensureMovesets() {
    if (movesets !== null || movesetsLoading) return;
    movesetsLoading = true;
    fetch(assetUrl(app, 'movesets.json'), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : false)).catch(() => false).then((j) => { movesets = j || false; movesetsLoading = false; if (!closed && tab === 'kid') renderPanel(); });
  }
  function renderKidTab() {
    const k = findKid(app, kidId) || { id: kidId };
    const n = kidIdNum(kidId);
    const out = [];
    out.push(h('div', { class: 'pf-row' }, portrait(app, kidId, 84), h('div', {}, h('h3', { text: kidName(app, kidId) }), h('div', { class: 'tl-note', text: k.synthetic ? 'kids.json not loaded - placeholder entry' : (k.nameSource ? 'name: ' + k.nameSource : 'name not verified') }))));
    out.push(kvTable([
      ['id', kidId], ['costume #', n], ['label', k.label], ['nickname', k.nickname], ['birthday', k.birthday], ['name', k.name], ['rosterId', k.rosterId], ['nameSource', k.nameSource], ['card costume', k.cardCostume],
      ['portrait', k.portrait], ['sprite', k.sprite],
      ['frames', kidObj && !kidObj.placeholder ? kidObj.frames.length + ' (atlas ' + kidObj.w + 'x' + kidObj.h + ')' : (kidObj ? 'PLACEHOLDER (no sprite data)' : '...')],
      ['named anims', kidObj ? namedAnims.length + (missingAnims().length ? ' (missing ' + missingAnims().join(', ') + ')' : '') : '...'],
      ['raw akos anims', kidObj ? rawKeys.length : '...'],
      ['colour sets', colorSetsOf(app, kidId).length ? colorSetsOf(app, kidId).length + ' (default + ' + (colorSetsOf(app, kidId).length - 1) + ')' : 'colors.json missing/no entry'],
    ]));
    if (k.stats) {
      if (k.bio) out.push(h('div', { class: 'tl-note', text: k.bio }));
    out.push(h('h3', { text: 'Stats' }));
      out.push(h('div', { class: 'pf-col', style: { gap: '3px' } }, STAT_KEYS.filter((s) => k.stats[s] != null).map((s) => h('div', { class: 'tl-stat' }, h('span', { text: s }), h('div', { class: 'bar' }, h('i', { style: { width: Math.min(100, (k.stats[s] / 2) * 100) + '%' } })), h('span', { text: Number(k.stats[s]).toFixed(2) })))));
    }
    out.push(h('h3', { text: 'Move list' }));
    const ms = movesets && k.rosterId ? movesets[k.rosterId] : null;
    if (ms && ms.m) {
      out.push(h('div', { class: 'tl-note', text: (ms.nick ? '"' + ms.nick + '" - ' : '') + (ms.arch || '') }));
      out.push(h('div', { class: 'tl-moves' }, Object.entries(ms.m).map(([slot, m]) => h('div', { title: m.c || '' }, h('b', { text: slot }), h('span', { text: (m.n || '?') + (m.d != null ? '  dmg ' + m.d : '') + (m.s != null ? '  startup ' + m.s : '') })))));
    } else {
      out.push(h('div', { class: 'tl-note', text: k.rosterId ? (movesets === null ? 'loading movesets ...' : 'No move data for ' + k.rosterId + ' (assets/movesets.json missing?).') : 'No design moveset for this kid (no verified rosterId): it uses the shared archetype with its stats.' }));
    }
    out.push(h('h3', { text: 'Voice clips' }));
    const voices = (k.voice && k.voice.length ? k.voice : (app.assets.audio && app.assets.audio.voice && app.assets.audio.voice[kidId]) || []);
    if (voices.length) {
      out.push(h('div', { class: 'tl-voices' }, h('button', { class: 'btn go', type: 'button', 'data-nav': true, text: 'Random', onclick: () => { try { app.audio.playVoice(kidId); } catch (e) { /* ignore */ } } }),
        voices.slice(0, 40).map((src, i) => h('button', { class: 'btn', type: 'button', 'data-nav': true, title: src, text: String(i + 1), onclick: () => { try { app.audio.playSrc(src); } catch (e) { /* ignore */ } } }))));
      if (k.voiceLines && k.voiceLines.length) out.push(h('div', { class: 'tl-note', text: 'Captioned lines (and more clips) are in the Music / SFX tab, "voice".' }));
    } else out.push(h('div', { class: 'tl-note', text: 'No voice clips listed for this kid (kids.json voice).' }));
    return out;
  }
  const kidIdNum = (id) => +String(id).replace(/\D/g, '') || 0;

  function renderStagesTab() {
    const l = stages();
    if (!l.length) return [h('div', { class: 'pf-empty', text: 'stages.json is not available yet (no stages to preview).' })];
    return [h('div', { class: 'tl-note', text: l.length + ' stages. Click one to use it as the Test Lab background.' }),
      h('div', { class: 'tl-stages' }, l.map((s, i) => h('button', { class: 'tl-stage' + (BGS[bgIdx] === 'stage' && stageIdx === i ? ' sel' : ''), type: 'button', 'data-nav': true, title: s.id + '  ' + s.w + 'x' + s.h + (s.music ? '  music ' + s.music : ''),
        onclick: () => { stageIdx = i; bgIdx = BGS.indexOf('stage'); refreshAll(); if (s.music) { try { labMusic = true; app.audio.playMusic(s.music, { loop: true }); } catch (e) { /* ignore */ } } } },
      h('div', { class: 'th' }, app.imgEl ? app.imgEl(s.thumb || s.bg, { alt: s.name, short: 'thumb missing' }) : h('span', { text: 'thumb' })), h('span', { text: s.name || s.id })))),
      h('div', { class: 'tl-note', text: 'Choosing a stage also plays its suggested music. Stop it in the Audio tab.' })];
  }

  function audioData() { return app.assets && app.assets.audio; }
  const base = (src) => String(src).split('/').pop();
  const srcOf = (x) => (typeof x === 'string' ? x : (x && x.src) || '');
  const noteOf = (x) => (x && typeof x === 'object' ? [x.dur ? Number(x.dur).toFixed(1) + 's' : '', x.note || ''].filter(Boolean).join('  ') : '');
  function playSrc(src, music) {
    if (!src) return;
    try { if (music) { labMusic = true; app.audio.playMusic(src, { loop: false }); } else app.audio.playSrc(src); } catch (e) { toast(app, 'Audio error: ' + (e && e.message || e)); }
  }
  const pickRandom = (list) => srcOf(list[Math.floor(Math.random() * list.length)]);
  function audBtn(item, music, label) {
    const src = srcOf(item);
    return h('button', { class: 'btn', type: 'button', 'data-nav': true, title: src + (noteOf(item) ? '  ' + noteOf(item) : ''), onclick: () => playSrc(src, music) }, label || base(src), noteOf(item) ? h('small', { text: noteOf(item) }) : null);
  }
  function renderAudioTab() {
    const a = audioData();
    const out = [];
    out.push(h('div', { class: 'pf-row' },
      ['music', 'sfx', 'announcer', 'voice'].map((v) => h('button', { class: 'btn small' + (audioView === v ? ' go' : ''), type: 'button', 'data-nav': true, text: v, onclick: () => { audioView = v; audioKey = null; renderPanel(); } })),
      h('button', { class: 'btn small danger', type: 'button', 'data-nav': true, text: 'Stop music', onclick: () => { try { app.audio.stopMusic(); } catch (e) { /* ignore */ } } })));
    if (audioView === 'voice') {
      const k = findKid(app, kidId) || {};
      const voices = (k.voice && k.voice.length ? k.voice : (a && a.voice && a.voice[kidId]) || []);
      out.push(h('div', { class: 'tl-note', text: 'Voice clips of ' + kidName(app, kidId) + ' (pick another kid on the left). ' + voices.length + ' clips' + (k.voiceLines ? ', ' + k.voiceLines.length + ' captioned lines' : '') }));
      if (voices.length) out.push(h('div', { class: 'tl-voices' }, h('button', { class: 'btn go', type: 'button', 'data-nav': true, text: 'Random', onclick: () => { try { app.audio.playVoice(kidId); } catch (e) { /* ignore */ } } }), voices.map((s, i) => h('button', { class: 'btn', type: 'button', 'data-nav': true, title: s, text: String(i + 1), onclick: () => playSrc(s) }))));
      if (k.voiceLines && k.voiceLines.length) out.push(h('div', { class: 'tl-aud' }, k.voiceLines.map((l) => h('button', { class: 'btn', type: 'button', 'data-nav': true, title: l.src, onclick: () => playSrc(l.src) }, '"' + l.text + '"', h('small', { text: base(l.src) + (l.durSec ? '  ' + l.durSec + 's' : '') })))));
      if (!voices.length && !(k.voiceLines && k.voiceLines.length)) out.push(h('div', { class: 'pf-empty', text: 'No voice clips listed for this kid in kids.json.' }));
      return out;
    }
    if (!a) { out.push(h('div', { class: 'pf-empty', text: 'audio.json is not available yet (nothing to play).' })); return out; }
    if (audioView === 'music') {
      const m = a.music || {};
      const cats = Object.keys(m).filter((c) => c !== 'all' && Array.isArray(m[c]) && m[c].length);
      out.push(h('div', { class: 'tl-note', text: 'Category buttons play a random track of that kind.' }));
      out.push(h('div', { class: 'pf-row' }, cats.map((c) => h('button', { class: 'btn small' + (audioKey === c ? ' on' : ''), type: 'button', 'data-nav': true, text: c + ' (' + m[c].length + ')', title: 'Play a random ' + c + ' track; click again to list them', onclick: () => { playSrc(pickRandom(m[c]), true); audioKey = audioKey === c ? null : c; renderPanel(); } }))));
      if (audioKey && Array.isArray(m[audioKey])) { out.push(h('h3', { text: audioKey }), h('div', { class: 'tl-aud' }, m[audioKey].map((x) => audBtn(x, true)))); }
      const all = m.all || [];
      out.push(h('h3', { text: 'All music (' + all.length + ')' }));
      out.push(h('div', { class: 'tl-aud' }, all.map((t) => audBtn(t, true))));
    } else {
      const group = audioView === 'sfx' ? a.sfx : a.announcer;
      const keys = group ? Object.keys(group) : [];
      if (!keys.length) { out.push(h('div', { class: 'pf-empty', text: 'No "' + audioView + '" entries in audio.json.' })); return out; }
      out.push(h('div', { class: 'tl-note', text: 'Click a key: plays a random one and lists its files. EMPTY = nothing classified for that key.' }));
      out.push(h('div', { class: 'tl-aud' }, keys.map((key) => {
        const list = group[key] || [];
        return h('button', { class: 'btn' + (audioKey === key ? ' on' : ''), type: 'button', 'data-nav': true,
          onclick: () => { audioKey = audioKey === key ? null : key; if (audioKey && list.length) playSrc(pickRandom(list)); renderPanel(); } }, key, h('small', { text: list.length ? list.length + ' file' + (list.length === 1 ? '' : 's') : 'EMPTY' }));
      })));
      if (audioKey && group[audioKey]) {
        out.push(h('h3', { text: audioKey + ' files' }));
        out.push(h('div', { class: 'tl-aud' }, group[audioKey].slice(0, 300).map((x) => audBtn(x, false))));
        if (group[audioKey].length > 300) out.push(h('div', { class: 'tl-note', text: '+' + (group[audioKey].length - 300) + ' more not listed' }));
      }
    }
    return out;
  }

  // ---- assets health
  function collectStrings(o, out, depth = 0) {
    if (depth > 6 || o == null) return;
    if (typeof o === 'string') { if (/\.(png|jpg|jpeg|gif|webp|wav|ogg|mp3)$/i.test(o)) out.add(o); return; }
    if (Array.isArray(o)) { o.forEach((x) => collectStrings(x, out, depth + 1)); return; }
    if (typeof o === 'object') for (const k in o) collectStrings(o[k], out, depth + 1);
  }
  async function pool(items, n, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: n }, async () => { while (i < items.length && !closed) { const it = items[i++]; await fn(it); } }));
  }
  async function exists(rel) {
    try { const r = await fetch(assetUrl(app, rel), { method: 'HEAD', cache: 'no-store' }); return r.ok; } catch (e) { return false; }
  }
  async function runHealth() {
    if (healthRunning) return;
    healthRunning = true;
    const cats = [];
    const add = (name, files) => { const c = { name, files, ok: 0, missing: [], done: 0 }; cats.push(c); return c; };
    const nn = (i) => String(i).padStart(2, '0');
    const ids = Array.from({ length: 67 }, (_, i) => i + 1);
    add('index json (kids, colors, stages, ui, audio)', ['kids.json', 'colors.json', 'stages.json', 'ui.json', 'audio.json']);
    add('kid sprite json  kids/kidNN.json (1..67)', ids.map((i) => 'kids/kid' + nn(i) + '.json'));
    add('kid sprite atlas kids/kidNN.png (1..67)', ids.map((i) => 'kids/kid' + nn(i) + '.png'));
    add('portraits/kidNN.png (1..67)', ids.map((i) => 'portraits/kid' + nn(i) + '.png'));
    const sl = stages();
    const stageFiles = new Set(); sl.forEach((s) => { if (s.bg) stageFiles.add(s.bg); if (s.thumb) stageFiles.add(s.thumb); });
    add('stages (bg + thumb from stages.json)', [...stageFiles]);
    const uiFiles = new Set(); collectStrings(app.assets && app.assets.ui, uiFiles);
    add('ui images (from ui.json)', [...uiFiles]);
    const audFiles = new Set(); collectStrings(app.assets && app.assets.audio, audFiles);
    add('audio files (from audio.json)', [...audFiles]);
    health = { cats, kidIssues: [], total: cats.reduce((s, c) => s + c.files.length, 0), done: 0, finished: false };
    renderPanel();
    let lastPaint = 0;
    const paint = (force) => { const t = performance.now(); if (force || t - lastPaint > 250) { lastPaint = t; if (!closed && tab === 'health') renderPanel(); } };
    const work = [];
    for (const c of cats) for (const f of c.files) work.push([c, f]);
    await pool(work, 12, async ([c, f]) => {
      const ok = await exists(f);
      if (ok) c.ok++; else c.missing.push(f);
      c.done++; health.done++; paint(false);
    });
    // deeper check of every kid's sprite json (needs the json to parse and to contain frames/anims)
    const jsonCat = cats[1];
    await pool(ids, 5, async (i) => {
      const id = 'kid' + nn(i);
      if (jsonCat.missing.includes('kids/' + id + '.json')) { health.kidIssues.push({ id, text: 'sprite json missing' }); return; }
      try {
        const r = await fetch(assetUrl(app, 'kids/' + id + '.json'), { cache: 'no-store' });
        const j = await r.json();
        const frames = (j.frames || []).length, named = Object.keys(j.anims || {}), raw = Object.keys(j.akosAnims || {}).length;
        const miss = REQUIRED_ANIMS.filter((n) => !named.includes(n));
        if (!frames) health.kidIssues.push({ id, text: 'no frames' });
        else if (!named.length) health.kidIssues.push({ id, text: 'no named anims (raw ' + raw + ')' });
        else if (miss.length) health.kidIssues.push({ id, text: 'missing anims: ' + miss.join(', ') });
      } catch (e) { health.kidIssues.push({ id, text: 'sprite json unreadable: ' + (e && e.message || e) }); }
    });
    health.kidIssues.sort((a, b) => (a.id < b.id ? -1 : 1));
    health.finished = true; healthRunning = false;
    paint(true);
  }
  function renderHealthTab() {
    const out = [h('div', { class: 'pf-row' },
      h('button', { class: 'btn go small', type: 'button', 'data-nav': true, text: health ? 'Re-run check' : 'Run check', onclick: () => { health = null; runHealth(); } }),
      h('span', { class: 'tl-note', text: 'Checks every expected file with a HEAD request.' }))];
    if (!health) { out.push(h('div', { class: 'tl-note', text: 'Not run yet.' })); return out; }
    out.push(h('div', { class: 'tl-prog' }, h('i', { style: { width: health.total ? Math.round((health.done / health.total) * 100) + '%' : '100%' } })));
    out.push(h('div', { class: 'tl-note', text: health.finished ? 'Finished.' : 'Checking ' + health.done + ' / ' + health.total + ' ...' }));
    const box = h('div', { class: 'tl-health' });
    for (const c of health.cats) {
      const bad = c.missing.length;
      box.append(h('div', { class: 'row' }, h('b', { text: c.name }), h('span', { class: bad ? 'bad' : 'ok', text: c.ok + ' / ' + c.files.length + (bad ? '  (' + bad + ' MISSING)' : '  ok') })));
      if (bad) box.append(h('div', { class: 'tl-miss' }, c.missing.slice(0, 80).join('\n') + (c.missing.length > 80 ? '\n... +' + (c.missing.length - 80) + ' more' : '')));
    }
    out.push(box);
    if (health.finished) {
      out.push(h('h3', { text: 'Kid sprite data quality' }));
      out.push(health.kidIssues.length ? h('div', { class: 'tl-miss', style: { color: 'var(--accent)' } }, health.kidIssues.map((k) => k.id + ': ' + k.text).join('\n')) : h('div', { class: 'tl-health' }, h('span', { class: 'ok', text: 'All 67 kids have frames and every required named animation.' })));
    }
    return out;
  }

  function renderPanel() {
    if (!panelEl) return;
    for (const t in tabBtns) tabBtns[t].classList.toggle('go', t === tab);
    const scroll = panelEl.scrollTop;
    const content = tab === 'kid' ? renderKidTab() : tab === 'stages' ? renderStagesTab() : tab === 'audio' ? renderAudioTab() : renderHealthTab();
    panelEl.replaceChildren(...content);
    panelEl.scrollTop = scroll;
    if (tab === 'health' && !health && !healthRunning) runHealth();
  }

  // ------------------------------------------------------------------ quick fight
  function quickFight() {
    const kids = kidList(app);
    const stageList = stages();
    if (!stageList.length) { toast(app, 'Cannot start: stages.json is not available yet.'); return; }
    if (typeof app.startMatch !== 'function') { toast(app, 'Cannot start: the shell has no startMatch.'); return; }
    const others = kids.filter((k) => k.id !== kidId).map((k) => k.id);
    for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; }
    let ctrl = 'kb0';
    try { const c = app.input && app.input.connected ? app.input.connected() : []; const pad = c.find((x) => /^pad\d$/.test(x)); if (pad) ctrl = pad; } catch (e) { /* ignore */ }
    const prof = (() => { try { return storeOf(app).activeProfile(0); } catch (e) { return null; } })();
    const stage = BGS[bgIdx] === 'stage' && stageList[stageIdx] ? stageList[stageIdx] : stageList[Math.floor(Math.random() * stageList.length)];
    const players = [{ slot: 0, kidId, colorSet: setIdx, controller: ctrl, cpuLevel: 5, team: null, name: prof && !prof.guest ? prof.name : 'Test Lab' }];
    for (let s = 1; s < 4; s++) {
      const id = others[s - 1] || kidId;
      players.push({ slot: s, kidId: id, colorSet: Math.floor(Math.random() * Math.max(1, colorSetsOf(app, id).length)), controller: 'cpu', cpuLevel: (app.settings && app.settings.cpuLevel) || 5, team: null, name: 'CPU ' + s });
    }
    const config = { stage, stocks: (app.settings && app.settings.stocks) || 3, time: app.settings ? app.settings.time ?? null : null, items: false, noStats: true, startedAt: Date.now(), players };
    toast(app, 'Quick fight: ' + kidName(app, kidId) + ' vs ' + players.slice(1).map((p) => kidName(app, p.kidId)).join(', '));
    app.startMatch(config);
  }

  // ------------------------------------------------------------------ build
  function build() {
    canvas = h('canvas');
    capEl = h('div', { class: 'tl-cap' });
    warnEl = h('div', { class: 'tl-warn' });
    animListEl = h('div', { class: 'tl-animlist' });
    chipsEl = h('div', { class: 'pf-chips', style: { maxHeight: '64px', overflowY: 'auto', flex: 'none' } });
    panelEl = h('div', { class: 'tl-panel' });
    tabBtns = {};
    const tabs = [['kid', 'Kid'], ['stages', 'Stages'], ['audio', 'Music / SFX'], ['health', 'Assets health']];
    const tabBar = h('div', { class: 'tl-tabs' }, tabs.map(([id, label]) => (tabBtns[id] = h('button', { class: 'btn' + (tab === id ? ' go' : ''), type: 'button', 'data-nav': true, 'data-key': 'tab-' + id, text: label, onclick: () => { tab = id; renderPanel(); } }))));
    const left = h('div', { class: 'tl-left' }, h('div', { class: 'tl-note', text: kidList(app).length + ' kids' }), buildKidGrid());
    const center = h('div', { class: 'tl-center' },
      h('div', { class: 'tl-canvaswrap' }, canvas, capEl, warnEl),
      animListEl,
      buildControls(),
      chipsEl);
    const right = h('div', { class: 'tl-right' }, tabBar, panelEl);
    return [
      h('div', { class: 'pf-top' },
        h('h1', { text: 'Test Lab' }),
        h('span', { class: 'tl-note', text: 'Every kid, animation, direction, costume, stage and sound.' }),
        h('div', { class: 'pf-grow' }),
        h('button', { class: 'btn go', type: 'button', 'data-nav': true, 'data-key': 'quick', onclick: () => quickFight(), text: 'Quick fight with this kid' }),
        h('button', { class: 'btn', type: 'button', 'data-nav': true, 'data-key': 'back', onclick: () => app.back(), text: 'Back' })),
      h('div', { class: 'tl-main' }, left, center, right),
      h('div', { class: 'pf-foot' },
        h('span', {}, h('b', { text: '[ ] / PgUp PgDn / Q E / X Y' }), ' previous / next kid'),
        h('span', {}, h('b', { text: 'Left / Right on a row' }), ' change value'),
        h('span', {}, h('b', { text: 'Esc / B' }), ' back')),
    ];
  }

  function onKey(e) {
    if (closed || !rootEl || e.ctrlKey || e.altKey || e.metaKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (rootEl.querySelector('.pf-modal-back')) return;
    if (e.code === 'BracketLeft' || e.code === 'PageUp' || e.code === 'KeyQ') { e.preventDefault(); stepKid(-1); }
    else if (e.code === 'BracketRight' || e.code === 'PageDown' || e.code === 'KeyE') { e.preventDefault(); stepKid(1); }
  }

  app.registerScreen('testlab', {
    _pf: true,
    title: 'Test Lab',
    mount(el, params = {}) {
      rootEl = el; closed = false;
      const kids = kidList(app);
      kidId = params.kid && kids.some((k) => k.id === params.kid) ? params.kid : (kidId && kids.some((k) => k.id === kidId) ? kidId : (kids[0] ? kids[0].id : 'kid01'));
      kidObj = null; health = health && health.finished ? health : null; healthRunning = false;
      el.replaceChildren(...build());
      window.addEventListener('keydown', onKey);
      offs.push(() => window.removeEventListener('keydown', onKey));
      el.addEventListener('nav-x', () => { if (!el.querySelector('.pf-modal-back')) stepKid(-1); });
      el.addEventListener('nav-y', () => { if (!el.querySelector('.pf-modal-back')) stepKid(1); });
      if (typeof app.on === 'function') offs.push(app.on('assets', () => { if (closed) return; const keep = Nav.current && Nav.current.getAttribute('data-key'); el.replaceChildren(...build()); updateCells(); refreshAll(); const t = keep && [...el.querySelectorAll('[data-key]')].find((x) => x.getAttribute('data-key') === keep); if (t) Nav.focus(t, { scroll: false }); }));
      updateCells(); refreshAll();
      const kc = kidCells[kidId]; if (kc) { kc.setAttribute('data-nav-default', ''); kc.scrollIntoView({ block: 'nearest' }); }
      raf = requestAnimationFrame(draw);
      loadSprites().then(() => { if (!closed) selectKid(kidId); });
    },
    unmount() {
      closed = true; cancelAnimationFrame(raf);
      offs.forEach((f) => { try { f(); } catch (e) { /* ignore */ } }); offs = [];
      if (labMusic) { try { app.audio.stopMusic(); app._music = null; } catch (e) { /* ignore */ } labMusic = false; }
      rootEl = null; canvas = null; panelEl = null;
    },
  });
}

export { register };
export default register;
void kidIdOf;
