// menus/profile-edit.js - create / edit a profile: name (keyboard OR on-screen keyboard for gamepads),
// avatar (any of the 67 kid portraits), favourite kid + preferred colour set, per-kid costume picks,
// controller preference and per-profile match settings. (PROFILES/LAB agent)
import { Nav } from './nav.js';
import { drawShadow as drawIsoShadow } from '../engine/isofx.js';
import { MAX_NAME, KID_COUNT, CONTROLLER_CHOICES, cleanName, makeOnlinePassword, ONLINE_PW_RE, ONLINE_PW_MIN, ONLINE_PW_MAX, gameCoachName } from '../profiles.js';
import { h, ensureCss, storeOf, portrait, kidList, kidName, kidIdOf, colorChip, colorSetsOf, colorSetName, toast, confirmBox } from './profiles.js';

const OSK_ROWS = ['ABCDEFGHIJ', 'KLMNOPQRST', 'UVWXYZ0123', "456789-_.'"];

function register(app) {
  if (app.screens && app.screens['profile-edit'] && app.screens['profile-edit']._pf) return;
  ensureCss();
  let rootEl = null, offs = [], raf = 0, sprites = null, closed = true;
  const P = () => storeOf(app);

  // ---- per-screen state
  let editId = null, draft = null, initial = null, mode = 'avatar', costumeKid = null, shift = true;
  let target = 'name', coachInput = null, pwInput = null, pwShown = false;
  let nameInput, errEl, gridEl, infoEl, avatarPrevEl, modeBtns = {}, cellByKid = {}, oskBtns = [], previewCanvas = null, prev = { kid: null, set: 0, obj: null };

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const dirty = () => JSON.stringify(draft) !== JSON.stringify(initial);

  function startDraft(params) {
    const p = params && params.id ? P().get(params.id) : null;
    if (p) {
      editId = p.id;
      draft = { name: p.name, avatarKid: p.avatarKid, favKid: p.favKid, favColorSet: p.favColorSet, controller: p.controller, settings: clone(p.settings || {}), kidPrefs: clone(p.kidPrefs || {}), coach: (p.online && p.online.coach) || '', pw: (p.online && p.online.pw) || makeOnlinePassword() };
    } else {
      editId = null;
      const kids = kidList(app);
      const rnd = kids[Math.floor(Math.random() * kids.length)];
      draft = { name: '', avatarKid: rnd ? rnd.id : 'kid01', favKid: null, favColorSet: 0, controller: 'auto', settings: {}, kidPrefs: {}, coach: '', pw: makeOnlinePassword() };
    }
    initial = clone(draft);
    costumeKid = draft.favKid || draft.avatarKid;
    mode = 'avatar'; shift = draft.name ? false : 'once'; target = 'name'; pwShown = !p;
  }

  // ---- name entry
  function setName(v, fromInput) {
    draft.name = String(v).replace(/\s+/g, ' ').slice(0, MAX_NAME);
    if (!fromInput && nameInput) nameInput.value = draft.name;
    errEl.textContent = '';
    updateOskLabels();
  }
  function setOnline(key, v, fromInput) {
    draft[key] = key === 'pw' ? String(v).replace(/[^A-Za-z0-9]/g, '').slice(0, ONLINE_PW_MAX) : String(v).replace(/\s+/g, ' ').slice(0, MAX_NAME);
    const el = key === 'pw' ? pwInput : coachInput;
    if (!fromInput && el) el.value = draft[key];
    errEl.textContent = '';
  }
  function typeChar(c) {
    if (target === 'coach' || target === 'pw') {
      if (target === 'pw' && !/[A-Za-z0-9]/.test(c)) { errEl.textContent = 'The password is letters and digits only.'; return; }
      if ((draft[target] || '').length >= (target === 'pw' ? ONLINE_PW_MAX : MAX_NAME)) { errEl.textContent = 'That is the longest it can be.'; return; }
      setOnline(target, (draft[target] || '') + c); if (shift === 'once' && /[A-Za-z]/.test(c)) shift = false; updateOskLabels(); return;
    }
    if (draft.name.length >= MAX_NAME) { errEl.textContent = 'Names are at most ' + MAX_NAME + ' characters.'; return; }
    setName(draft.name + c);
    if (shift && /[A-Za-z]/.test(c) && shift === 'once') shift = false;
    updateOskLabels();
  }
  function backspace() { if (target === 'coach' || target === 'pw') setOnline(target, (draft[target] || '').slice(0, -1)); else setName(draft.name.slice(0, -1)); }
  function updateOskLabels() {
    for (const b of oskBtns) {
      const base = b.dataset.ch;
      if (/[A-Za-z]/.test(base)) b.textContent = shift ? base.toUpperCase() : base.toLowerCase();
    }
    const sb = rootEl && rootEl.querySelector('[data-key="osk-shift"]');
    if (sb) sb.classList.toggle('go', !!shift);
  }
  function oskKey(label, cls, fn, key, ch) {
    const b = h('button', { class: 'btn ' + (cls || ''), type: 'button', 'data-nav': true, 'data-key': key || 'osk-' + label, 'data-ch': ch || null, text: label, onclick: fn });
    if (ch) oskBtns.push(b);
    return b;
  }
  function buildOsk() {
    oskBtns = [];
    const keys = [];
    for (const row of OSK_ROWS) for (const ch of row) keys.push(oskKey(ch, '', () => typeChar(/[A-Za-z]/.test(ch) ? (shift ? ch.toUpperCase() : ch.toLowerCase()) : ch), 'osk-' + ch, ch));
    keys.push(oskKey('Shift', 'wide2', () => { shift = shift ? false : 'once'; updateOskLabels(); }, 'osk-shift'));
    keys.push(oskKey('Space', 'wide3', () => typeChar(' '), 'osk-space'));
    keys.push(oskKey('Del', 'wide2', () => backspace(), 'osk-del'));
    keys.push(oskKey('Clear', 'wide3', () => { if (target === 'coach' || target === 'pw') setOnline(target, ''); else setName(''); shift = 'once'; updateOskLabels(); }, 'osk-clear'));
    return h('div', { class: 'pf-osk' }, keys);
  }

  // ---- kid grid
  function buildGrid() {
    cellByKid = {};
    const cells = kidList(app).map((k) => {
      const c = h('button', { class: 'pf-kcell', type: 'button', 'data-nav': true, 'data-kid': k.id, 'data-key': 'kid-' + k.id, title: kidName(app, k.id), onclick: () => pickKid(k.id) },
        portrait(app, k.id, '100%'), h('span', { class: 'kn', text: k.name || k.label || k.id }));
      cellByKid[k.id] = c;
      return c;
    });
    gridEl = h('div', { class: 'pf-kids' }, cells);
    return gridEl;
  }
  function selectedKid() { return mode === 'avatar' ? draft.avatarKid : mode === 'fav' ? draft.favKid : costumeKid; }
  function updateCells() {
    const sel = selectedKid();
    for (const id in cellByKid) {
      const c = cellByKid[id];
      c.classList.toggle('sel', id === sel);
      c.classList.toggle('fav', id === draft.favKid);
    }
  }
  function pickKid(id) {
    if (mode === 'avatar') draft.avatarKid = id;
    else if (mode === 'fav') { if (draft.favKid !== id) { draft.favKid = id; draft.favColorSet = (draft.kidPrefs[id] && draft.kidPrefs[id].colorSet) || 0; } }
    else costumeKid = id;
    updateCells(); updateInfo();
  }
  function setMode(m) {
    mode = m;
    if (m === 'costume' && !costumeKid) costumeKid = draft.favKid || draft.avatarKid;
    for (const k in modeBtns) modeBtns[k].classList.toggle('go', k === m);
    updateCells(); updateInfo();
    const c = cellByKid[selectedKid()];
    if (c) c.scrollIntoView({ block: 'nearest' });
  }

  // ---- colour set / info panel
  function currentSet(kidId) {
    if (mode === 'costume') return (draft.kidPrefs[kidId] && draft.kidPrefs[kidId].colorSet) || (kidId === draft.favKid ? draft.favColorSet : 0);
    return kidId === draft.favKid ? draft.favColorSet : ((draft.kidPrefs[kidId] && draft.kidPrefs[kidId].colorSet) || 0);
  }
  function pickSet(kidId, idx) {
    if (mode === 'fav' || kidId === draft.favKid) draft.favColorSet = idx;
    if (mode === 'costume' || draft.kidPrefs[kidId]) draft.kidPrefs[kidId] = { colorSet: idx };
    if (mode === 'costume' && idx === 0 && kidId !== draft.favKid) delete draft.kidPrefs[kidId];
    updateInfo();
  }
  function updateInfo() {
    infoEl.replaceChildren();
    const kid = mode === 'avatar' ? draft.avatarKid : (mode === 'fav' ? draft.favKid : costumeKid);
    const set = kid ? (mode === 'avatar' ? 0 : currentSet(kid)) : 0;
    prev.kid = kid; prev.set = set;
    previewCanvas = h('canvas', { width: 112, height: 128 });
    const title = mode === 'avatar' ? 'Avatar' : mode === 'fav' ? 'Favourite kid' : 'Costume pick';
    const lines = [h('b', { text: title + ': ' + (kid ? kidName(app, kid) : 'none') })];
    if (mode === 'avatar') lines.push(h('div', { class: 'tl-note', text: 'Your avatar shows on your profile card and in the player slot. Pick any of the ' + KID_COUNT + ' kids.' }));
    if (mode === 'fav') {
      lines.push(h('div', { class: 'tl-note', text: 'Your favourite kid is pre-selected when you join a match. Choose its colours below.' }));
      lines.push(h('button', { class: 'btn small', type: 'button', 'data-nav': true, 'data-key': 'fav-none', text: 'No favourite', onclick: () => { draft.favKid = null; draft.favColorSet = 0; updateCells(); updateInfo(); } }));
    }
    if (mode === 'costume') lines.push(h('div', { class: 'tl-note', text: 'Pick the costume this profile uses for ' + (kid ? kidName(app, kid) : 'a kid') + '. It is remembered per kid.' }));
    if (kid && mode !== 'avatar') {
      const sets = colorSetsOf(app, kid);
      const n = Math.max(1, sets.length);
      const chips = h('div', { class: 'pf-chips' });
      for (let i = 0; i < n; i++) chips.append(colorChip(app, kid, i, { selected: i === set, onclick: () => pickSet(kid, i) }));
      if (!sets.length) chips.append(h('span', { class: 'tl-note', text: 'colors.json is not available yet: only the default costume can be shown.' }));
      lines.push(chips, h('div', { class: 'tl-note', text: 'Colours: ' + colorSetName(app, kid, set) }));
    }
    if (avatarPrevEl) avatarPrevEl.replaceChildren(portrait(app, draft.avatarKid, 44));
    infoEl.append(portrait(app, kid || null, 96), previewCanvas, h('div', { class: 'pf-col', style: { flex: '1', minWidth: '0', gap: '6px' } }, lines));
  }

  // ---- sprite preview (optional: engine/sprites.js)
  async function loadSprites() {
    try {
      sprites = await import('../engine/sprites.js');
      if (app.assets && app.assets.colors && sprites.setColorsData) sprites.setColorsData(app.assets.colors);
    } catch (e) { sprites = null; }
  }
  function frame(now) {
    if (closed) return;
    raf = requestAnimationFrame(frame);
    if (!sprites || !previewCanvas || !prev.kid || !previewCanvas.isConnected) return;
    if (!prev.obj || prev.obj.id !== prev.kid) {
      const want = prev.kid; prev.obj = { id: want, loading: true };
      sprites.loadKid(want).then((k) => { if (prev.obj && prev.obj.id === want) prev.obj = { id: want, kid: k }; }).catch(() => { prev.obj = { id: want, failed: true }; });
      return;
    }
    const k = prev.obj.kid;
    if (!k) return;
    try {
      const ctx = previewCanvas.getContext('2d');
      ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
      ctx.imageSmoothingEnabled = false;
      const f = sprites.frameFor(k, 'idle', 'S', (now / 1000) * 60);
      const rgb = sprites.colorsFor(prev.kid, prev.set);
      const fr = k.frames[f.frameIdx];
      const sc = fr ? Math.max(1, Math.min(4, Math.floor(100 / Math.max(1, fr.h)))) : 2;
      drawIsoShadow(ctx, 56, 118, 52, 14, 0.4);   // the ISO kid-stuff ground-shadow oval (fx68)
      sprites.drawFrame(ctx, k, sprites.getColored(k, rgb), f.frameIdx, 56, 118, { flip: f.flip, scale: sc });
    } catch (e) { /* never break the screen for a preview */ }
  }

  // ---- cycle rows (controller + per-profile settings)
  function cycleRow(label, options, getValue, setValue, key) {
    const el = h('button', { class: 'pf-cycle', type: 'button', 'data-nav': true, 'data-nav-adjust': true, 'data-key': key },
      h('b', { text: label }), h('span', { class: 'ar', 'data-d': '-1', text: '<' }), h('span', { class: 'v' }), h('span', { class: 'ar', 'data-d': '1', text: '>' }));
    const vEl = el.querySelector('.v');
    const idx = () => Math.max(0, options.findIndex((o) => o.v === getValue()));
    const show = () => { vEl.textContent = options[idx()].label; };
    const step = (d) => { setValue(options[(idx() + d + options.length) % options.length].v); show(); };
    el.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('.ar'); step(a ? +a.dataset.d : 1); });
    el.addEventListener('nav-adjust', (e) => { e.stopPropagation(); step(e.detail.dir); });
    show();
    return el;
  }
  const setSetting = (k, v) => { if (v === 'inherit') delete draft.settings[k]; else draft.settings[k] = v; };
  function buildCycles() {
    const ctrl = CONTROLLER_CHOICES.map((c) => ({ v: c, label: c === 'auto' ? 'Auto (first free)' : (app.ctrlName ? app.ctrlName(c) : c) }));
    const inh = (arr, fmt) => [{ v: 'inherit', label: 'Global option' }, ...arr.map((v) => ({ v, label: fmt ? fmt(v) : String(v) }))];
    return h('div', { class: 'pf-cycles' },
      cycleRow('Controller', ctrl, () => draft.controller, (v) => { draft.controller = v; }, 'cy-ctrl'),
      cycleRow('Stocks', inh([1, 2, 3, 4, 5, 7, 10]), () => (draft.settings.stocks == null ? 'inherit' : draft.settings.stocks), (v) => setSetting('stocks', v), 'cy-stocks'),
      cycleRow('CPU level', inh([1, 2, 3, 4, 5, 6, 7, 8, 9]), () => (draft.settings.cpuLevel == null ? 'inherit' : draft.settings.cpuLevel), (v) => setSetting('cpuLevel', v), 'cy-cpu'),
      cycleRow('Time limit', inh([null, 120, 180, 300, 480], (v) => (v === null ? 'None' : v / 60 + ' min')), () => (!('time' in draft.settings) ? 'inherit' : draft.settings.time), (v) => setSetting('time', v), 'cy-time'));
  }

  // ---- save / cancel
  function validate() {
    const name = cleanName(draft.name, '');
    if (!name) return 'Enter a name first (type it, or use the on-screen keyboard).';
    const clash = P().listProfiles().find((p) => p.id !== editId && p.name.toLowerCase() === name.toLowerCase());
    if (clash) return 'Another profile is already called "' + clash.name + '".';
    if (!editId && !P().canCreate()) return 'Profile limit reached. Delete a profile first.';
    if (!ONLINE_PW_RE.test(draft.pw || '')) { target = 'pw'; return 'The online password is ' + ONLINE_PW_MIN + ' to ' + ONLINE_PW_MAX + ' letters and digits (or press New password).'; }
    return '';
  }
  function save() {
    const err = validate();
    if (err) { errEl.textContent = err; Nav.focus(nameInput); return; }
    const name = cleanName(draft.name, '');
    try {
      const patch = { name, avatarKid: draft.avatarKid, favKid: draft.favKid, favColorSet: draft.favColorSet, controller: draft.controller, settings: {}, online: { coach: cleanName(draft.coach, ''), pw: draft.pw } };
      // settings: send explicit values, and 'inherit' for keys that were cleared
      const was = initial.settings || {};
      for (const k of Object.keys(draft.settings)) patch.settings[k] = draft.settings[k];
      for (const k of Object.keys(was)) if (!(k in draft.settings)) patch.settings[k] = 'inherit';
      let id = editId;
      if (id) P().update(id, patch);
      else { const p = P().create(name, patch); id = p.id; P().update(id, { settings: patch.settings, online: patch.online }); }
      for (const kid of Object.keys(draft.kidPrefs)) {
        const a = draft.kidPrefs[kid], b = initial.kidPrefs[kid];
        if (!b || b.colorSet !== a.colorSet) P().setKidPrefs(id, kid, { colorSet: a.colorSet });
      }
      toast(app, (editId ? 'Saved ' : 'Created ') + name);
      initial = clone(draft);
      app.back();
    } catch (e) { errEl.textContent = e && e.message ? e.message : String(e); }
  }
  async function cancel() {
    if (dirty()) {
      const ok = await confirmBox(rootEl, { title: 'Discard changes?', text: 'You changed this profile. Leave without saving?', ok: 'Discard', cancel: 'Keep editing', danger: true });
      if (!ok) return;
    }
    initial = clone(draft);
    app.back();
  }

  // ---- online sign-in: the coach name (default = the profile name) and the auto-generated password
  function buildOnlineFields() {
    coachInput = h('input', { type: 'text', maxlength: String(MAX_NAME), placeholder: draft.name || 'Same as the profile name', 'data-nav': true, 'data-key': 'coach', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Online coach name' });
    coachInput.value = draft.coach || '';
    coachInput.addEventListener('input', () => setOnline('coach', coachInput.value, true));
    coachInput.addEventListener('focus', () => { target = 'coach'; });
    coachInput.addEventListener('click', () => { target = 'coach'; });
    pwInput = h('input', { type: pwShown ? 'text' : 'password', maxlength: String(ONLINE_PW_MAX), 'data-nav': true, 'data-key': 'pw', spellcheck: 'false', autocomplete: 'new-password', autocapitalize: 'off', 'aria-label': 'Online password' });
    pwInput.value = draft.pw || '';
    pwInput.addEventListener('input', () => setOnline('pw', pwInput.value, true));
    pwInput.addEventListener('focus', () => { target = 'pw'; });
    pwInput.addEventListener('click', () => { target = 'pw'; });
    nameInput && nameInput.addEventListener('focus', () => { target = 'name'; });
    nameInput && nameInput.addEventListener('click', () => { target = 'name'; });
    return h('div', { class: 'pf-field pf-online' },
      h('b', { text: 'Online sign-in (for the lobby and the Football coach screen)' }),
      h('div', { class: 'pf-orow' }, h('label', { text: 'Coach name' }), coachInput),
      h('div', { class: 'pf-orow' }, h('label', { text: 'Password' }), pwInput,
        h('button', { class: 'btn small', type: 'button', 'data-nav': true, 'data-key': 'pw-show', text: pwShown ? 'Hide' : 'Show', onclick: (e) => { pwShown = !pwShown; pwInput.type = pwShown ? 'text' : 'password'; e.currentTarget.textContent = pwShown ? 'Hide' : 'Show'; } }),
        h('button', { class: 'btn small', type: 'button', 'data-nav': true, 'data-key': 'pw-new', text: 'New password', onclick: () => { setOnline('pw', makeOnlinePassword()); pwShown = true; pwInput.type = 'text'; } })),
      h('div', { class: 'tl-note', text: 'The coach name starts as the profile name. The password is made for you; it stays with this profile in an export and an import. In the Football game the coach name is cut to ' + 8 + ' letters and digits (' + gameCoachName(draft.coach || draft.name) + ').' }));
  }

  // ---- screen
  function build() {
    nameInput = h('input', { type: 'text', maxlength: String(MAX_NAME), placeholder: 'Name', 'data-nav': true, 'data-nav-default': true, 'data-key': 'name', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Profile name' });
    nameInput.value = draft.name;
    nameInput.addEventListener('input', () => setName(nameInput.value, true));
    nameInput.addEventListener('click', () => { nameInput.focus(); nameInput.select(); });
    nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nameInput.blur(); const sv = rootEl.querySelector('[data-key="save"]'); if (sv) Nav.focus(sv); } });
    errEl = h('div', { class: 'pf-err', role: 'alert' });
    avatarPrevEl = h('span', { class: 'pf-prev' });
    const modes = [['avatar', 'Avatar'], ['fav', 'Favourite kid'], ['costume', 'Costume picks']];
    modeBtns = {};
    const modeBar = h('div', { class: 'pf-modes' }, modes.map(([m, label]) => (modeBtns[m] = h('button', { class: 'btn' + (m === mode ? ' go' : ''), type: 'button', 'data-nav': true, 'data-key': 'mode-' + m, onclick: () => setMode(m), text: label }))));
    infoEl = h('div', { class: 'pf-prevbox' });
    const left = h('div', { class: 'pf-col pf-scroll' },
      h('div', { class: 'pf-field' }, h('b', { text: 'Name' }), h('div', { class: 'pf-namebox' }, avatarPrevEl, nameInput)),
      errEl,
      buildOnlineFields(),
      h('div', { class: 'pf-field' }, h('b', { text: 'On-screen keyboard (gamepad friendly): types into the box you touched last' }), buildOsk()),
      h('div', { class: 'pf-field' }, h('b', { text: 'Preferences' }), buildCycles()));
    const right = h('div', { class: 'pf-col pf-scroll' },
      h('div', { class: 'pf-field' }, h('b', { text: 'Pick from all ' + KID_COUNT + ' kids' }), modeBar),
      infoEl, buildGrid());
    return [
      h('div', { class: 'pf-top' },
        h('h1', { text: editId ? 'Edit profile' : 'New profile' }),
        h('div', { class: 'pf-grow' }),
        h('button', { class: 'btn go', type: 'button', 'data-nav': true, 'data-key': 'save', onclick: () => save(), text: 'Save' }),
        h('button', { class: 'btn', type: 'button', 'data-nav': true, 'data-key': 'cancel', onclick: () => cancel(), text: 'Cancel' })),
      h('div', { class: 'pf-edit' }, left, right),
      h('div', { class: 'pf-foot' },
        h('span', {}, h('b', { text: 'Enter / A' }), ' press a key'), h('span', {}, h('b', { text: 'X' }), ' backspace'), h('span', {}, h('b', { text: 'Y' }), ' space'),
        h('span', {}, h('b', { text: 'Esc / B' }), ' cancel'), h('span', { class: 'tl-note', text: 'Keyboard: press Enter on the name box, then type.' })),
    ];
  }

  app.registerScreen('profile-edit', {
    _pf: true,
    title: 'Edit profile',
    mount(el, params = {}) {
      rootEl = el; closed = false;
      const m = P().get(params.id) ? params : {};
      startDraft(m);
      // kids / colours can arrive after the screen opened
      const onAssets = () => { if (!closed && cellByKid) { const keep = Nav.current && Nav.current.getAttribute('data-key'); rebuild(keep); } };
      const rebuild = (keepKey) => {
        el.replaceChildren(...build());
        updateCells(); setModeUi();
        const t = keepKey && [...el.querySelectorAll('[data-key]')].find((x) => x.getAttribute('data-key') === keepKey);
        if (t) Nav.focus(t, { scroll: false });
      };
      const setModeUi = () => { for (const k in modeBtns) modeBtns[k].classList.toggle('go', k === mode); updateInfo(); updateCells(); };
      if (typeof app.on === 'function') offs.push(app.on('assets', onAssets));
      el.addEventListener('nav-back', (e) => { if (el.querySelector('.pf-modal-back')) return; e.preventDefault(); cancel(); });
      el.addEventListener('nav-x', () => { if (!el.querySelector('.pf-modal-back') && Nav.current !== nameInput && Nav.current !== coachInput && Nav.current !== pwInput) backspace(); });
      el.addEventListener('nav-y', () => { if (!el.querySelector('.pf-modal-back') && Nav.current !== nameInput && Nav.current !== coachInput && Nav.current !== pwInput) typeChar(' '); });
      rebuild(null);
      loadSprites();
      raf = requestAnimationFrame(frame);
    },
    unmount() { closed = true; cancelAnimationFrame(raf); offs.forEach((f) => { try { f(); } catch (e) { /* ignore */ } }); offs = []; rootEl = null; prev = { kid: null, set: 0, obj: null }; },
  });
}

export { register };
export default register;
void kidIdOf;
