// menus/select.js — 4-slot Profile & Character Select.
// Each slot: join (press any button / keyboard / gamepad) or CPU -> profile -> fighter (grid of ALL kids) -> costume/team/level -> ready.
// Start when >= 2 slots are ready. Every control is also clickable with the mouse.
import { app, h } from '../app.js';

const TEAMS = [{ name: 'Red', c: '#fc0000' }, { name: 'Blue', c: '#7c7cfc' }, { name: 'Green', c: '#00a700' }, { name: 'Yellow', c: '#f8f000' }];
const BTN = ['atk', 'spc', 'jump', 'shield', 'grab', 'taunt', 'start', 'confirm', 'back'];
const PREVIEW_DIRS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'];

function newSlot(i) { return { i, kind: 'none', ctrl: null, phase: 'idle', profileId: 'guest', kidId: null, colorSet: 0, team: null, level: 5, row: 0, cursor: 0 }; }
function lobby() {
  if (!app.lobby) app.lobby = { slots: [0, 1, 2, 3].map(newSlot), stageId: null };
  return app.lobby;
}

let st = null; // per-mount state

// ---------------------------------------------------------------- profile helpers (profiles.js API; Guest-only until it exists)
function profileList() {
  let l = [];
  try { const P = app.profiles; l = P && P.listProfiles ? P.listProfiles() : (P && P.list ? P.list() : []); } catch (e) { l = []; }
  return [{ id: 'guest', name: 'Guest', avatarKid: null, guest: true }, ...l.filter(p => p && p.id && p.id !== 'guest')];
}
function profileById(id) { return profileList().find(p => p.id === id) || profileList()[0]; }
function prefSet(profileId, kidId) {
  try { const P = app.profiles; if (P && P.kidPrefs) return P.kidPrefs(profileId, kidId).colorSet || 0; } catch (e) { /* ignore */ }
  return 0;
}
function usedProfiles(except) { return new Set(lobby().slots.filter(s => s !== except && s.kind === 'human').map(s => s.profileId)); }

// ---------------------------------------------------------------- state helpers
const kids = () => app.kidList();
const kidIdx = id => kids().findIndex(k => k.id === id);
const setCount = id => Math.max(1, app.colorSets(id).length);
function activeSlots() { return lobby().slots.filter(s => s.kind !== 'none'); }
function readySlots() { return lobby().slots.filter(s => s.kind !== 'none' && s.phase === 'ready'); }
function slotName(s) { if (s.kind === 'cpu') return 'CPU'; const p = profileById(s.profileId); return p && !p.guest ? p.name : 'P' + (s.i + 1); }

function chooseSet(s, want) {
  const n = setCount(s.kidId);
  const others = lobby().slots.filter(o => o !== s && o.kind !== 'none' && o.kidId === s.kidId);
  for (let k = 0; k < n; k++) { const c = (want + k) % n; if (!others.some(o => o.colorSet === c)) return c; }
  return want % n;
}
function setKid(s, kidId, keepSet) {
  if (!kidId) return;
  s.kidId = kidId; s.cursor = Math.max(0, kidIdx(kidId));
  if (!keepSet) s.colorSet = chooseSet(s, s.kind === 'human' ? prefSet(s.profileId, kidId) : s.colorSet % setCount(kidId));
}
function randomKid() { const l = kids(); return l.length ? l[Math.floor(Math.random() * l.length)].id : null; }

/** the first controller id nobody has taken yet: the touch screen first on a touch device, then the two keyboards */
function freeCtrl() {
  const order = [app.defaultCtrl(), ...(app.touchMode() ? ['touch0'] : []), 'kb0', 'kb1'];
  return order.find(c => !lobby().slots.some(x => x.ctrl === c));
}
const joinLabel = () => { const c = freeCtrl(); return c === 'touch0' ? 'Join (touch)' : c && c.startsWith('pad') ? 'Join (gamepad)' : 'Join (keyboard)'; };
/** You must be in your own match: if nobody has joined yet, put the player in (touch / gamepad / Keyboard 1) before a CPU is added. */
function ensureHuman(avoidIdx) {
  const L = lobby();
  if (L.slots.some(s => s.kind === 'human')) return true;
  const ctrl = freeCtrl(), slot = L.slots.find(s => s.kind === 'none' && s.i !== avoidIdx);
  if (!ctrl || !slot) return false;
  const j = joinHuman(ctrl, slot.i);
  if (j) { st.mouse = j.i; app.toast('You are P' + (j.i + 1) + ' on ' + app.ctrlName(ctrl) + ': pick your fighter, then READY', 3200); }
  return !!j;
}

function joinHuman(ctrl, idx) {
  const L = lobby();
  const s = idx != null ? L.slots[idx] : L.slots.find(x => x.kind === 'none');
  if (!s || s.kind !== 'none') return null;
  Object.assign(s, { kind: 'human', ctrl, phase: 'profile', team: null, row: 0, level: app.settings.cpuLevel });
  const used = usedProfiles(s);
  let pid = 'guest';
  try { const a = app.profiles && app.profiles.getActive && app.profiles.getActive(s.i); if (a && a !== 'cpu' && a !== 'guest' && !used.has(a) && profileById(a).id === a) pid = a; } catch (e) { /* ignore */ }
  s.profileId = pid;
  const p = profileById(pid);
  s._kidSeeded = false; enterKidPhase(s);
  s.phase = profileList().length <= 1 ? 'kid' : 'profile';
  app.sfx('uiSelect');
  return s;
}
function enterKidPhase(s) {
  const p = profileById(s.profileId);
  const want = p && !p.guest ? (p.lastKid || p.favKid || p.avatarKid) : null;
  if (want && kidIdx(want) >= 0 && !s._kidSeeded) setKid(s, want);
  else if (!s.kidId && kids().length) setKid(s, kids()[0].id);
  s._kidSeeded = true;
}
function addCpu(idx) {
  const L = lobby();
  const s = idx != null ? L.slots[idx] : L.slots.find(x => x.kind === 'none');
  if (!s || s.kind !== 'none') { app.toast('No empty slot for a CPU'); return null; }
  Object.assign(s, { kind: 'cpu', ctrl: 'cpu', phase: 'ready', team: null, row: 0, level: app.settings.cpuLevel, profileId: null, colorSet: Math.floor(Math.random() * 6) });
  setKid(s, randomKid(), false);
  s.colorSet = chooseSet(s, Math.floor(Math.random() * setCount(s.kidId)));
  app.sfx('uiSelect');
  return s;
}
function clearSlot(s) {
  for (const k in st.adopt) if (st.adopt[k] === s.i) delete st.adopt[k];
  const keep = s.i; Object.assign(s, newSlot(keep));
}

// ---------------------------------------------------------------- slot actions (shared by controllers and mouse)
function rowsFor(s) { return ['costume', 'team'].concat(s.kind === 'cpu' ? ['level'] : []); }
function changeRow(s, name, d) {
  if (name === 'profile') {
    const l = profileList().filter(p => p.id === s.profileId || p.guest || !usedProfiles(s).has(p.id));
    let i = l.findIndex(p => p.id === s.profileId); i = (i + d + l.length) % l.length;
    s.profileId = l[i].id; s._kidSeeded = false; enterKidPhase(s);
    try { app.profiles && app.profiles.setActive && app.profiles.setActive(s.i, s.profileId); } catch (e) { /* ignore */ }
  } else if (name === 'costume') {
    const n = setCount(s.kidId); s.colorSet = (s.colorSet + d + n) % n;
  } else if (name === 'team') {
    let i = s.team == null ? 0 : s.team + 1; i = (i + d + 5) % 5; s.team = i === 0 ? null : i - 1;
  } else if (name === 'level') {
    s.level = Math.max(1, Math.min(9, s.level + d));
  }
  app.sfx('uiMove');
}
function gotoKid(s) { s.phase = 'kid'; s.ready = false; enterKidPhase(s); }
function makeReady(s) {
  if (!s.kidId) { app.toast('Pick a fighter first'); return; }
  s.phase = 'ready';
  if (s.kind === 'human') { try { app.profiles && app.profiles.setKidPrefs && s.profileId !== 'guest' && app.profiles.setKidPrefs(s.profileId, s.kidId, { colorSet: s.colorSet }); } catch (e) { /* ignore */ } }
  for (const k in st.adopt) if (st.adopt[k] === s.i) delete st.adopt[k];
  app.sfx('uiSelect'); try { app.audio.playVoice && app.audio.playVoice(s.kidId, { card: true }); } catch (e) { /* ignore */ }
}
function moveCursor(s, dx, dy) {
  const n = kids().length; if (!n) return;
  const cols = st.cols(); let c = s.cursor;
  if (dx) c = Math.max(0, Math.min(n - 1, c + dx));
  if (dy) { const t = c + dy * cols; if (t >= 0 && t < n) c = t; else if (dy > 0 && Math.floor(c / cols) < Math.floor((n - 1) / cols)) c = n - 1; }
  if (c !== s.cursor) { setKid(s, kids()[c].id); app.sfx('uiMove'); }
}
/** one logical action on a slot */
function act(s, a, ctrl) {
  switch (s.phase) {
    case 'profile':
      if (a === 'left') changeRow(s, 'profile', -1); else if (a === 'right') changeRow(s, 'profile', 1);
      else if (a === 'confirm') { s.phase = 'kid'; s._kidSeeded = false; enterKidPhase(s); app.sfx('uiSelect'); }
      else if (a === 'back') { clearSlot(s); app.sfx('uiBack'); }
      break;
    case 'kid':
      if (a === 'left') moveCursor(s, -1, 0); else if (a === 'right') moveCursor(s, 1, 0);
      else if (a === 'up') moveCursor(s, 0, -1); else if (a === 'down') moveCursor(s, 0, 1);
      else if (a === 'confirm') { s.phase = 'setup'; s.row = 0; app.sfx('uiSelect'); try { app.audio.playVoice && app.audio.playVoice(s.kidId, { card: true }); } catch (e) { /* ignore */ } }
      else if (a === 'back') {
        if (s.kind === 'cpu') { s.phase = 'ready'; for (const k in st.adopt) if (st.adopt[k] === s.i) delete st.adopt[k]; app.sfx('uiBack'); }
        else if (profileList().length > 1) { s.phase = 'profile'; app.sfx('uiBack'); }
        else { clearSlot(s); app.sfx('uiBack'); }
      }
      break;
    case 'setup': {
      const rows = rowsFor(s);
      if (a === 'up') s.row = (s.row + rows.length - 1) % rows.length;
      else if (a === 'down') s.row = (s.row + 1) % rows.length;
      else if (a === 'left') changeRow(s, rows[s.row], -1);
      else if (a === 'right') changeRow(s, rows[s.row], 1);
      else if (a === 'confirm') makeReady(s);
      else if (a === 'back') { gotoKid(s); app.sfx('uiBack'); }
      break;
    }
    case 'ready':
      if (a === 'back') { s.phase = 'setup'; s.row = 0; app.sfx('uiBack'); }
      else if (a === 'addcpu') addCpu();
      else if (a === 'editcpu') {
        const cpus = lobby().slots.filter(x => x.kind === 'cpu');
        if (!cpus.length) { addCpu(); break; }
        const cur = st.adopt[ctrl] != null ? st.adopt[ctrl] : -1;
        const nxt = cpus.find(c => c.i > cur) || cpus[0];
        st.adopt[ctrl] = nxt.i; nxt.phase = 'kid'; nxt._kidSeeded = true; nxt.cursor = Math.max(0, kidIdx(nxt.kidId));
        app.sfx('uiSelect');
      }
      break;
    default: break;
  }
  if (a === 'taunt-del' && s.kind === 'cpu') { clearSlot(s); }
  st.dirty = true;
}

function tryStart() {
  const hum = lobby().slots.filter(s => s.kind === 'human');
  if (!hum.length) { app.toast('You are not in this match yet: tap Join (or press a button on your controller) first'); app.sfx('uiBack'); return false; }
  if (!hum.some(s => s.phase === 'ready')) { app.toast('You are in as P' + (hum[0].i + 1) + ': pick your fighter, then READY'); app.sfx('uiBack'); return false; }
  const r = readySlots();
  if (r.length < 2) { app.toast('Need at least 2 ready players (' + r.length + ' ready)'); app.sfx('uiBack'); return false; }
  if (!app.kidList().length) { app.toast('asset missing: kids.json'); return false; }
  const teams = r.map(s => s.team);
  if (teams.every(t => t != null) && new Set(teams).size === 1) app.toast('Everyone is on the same team: nobody to fight!');
  app.sfx('uiSelect');
  app.go('stages');
  return true;
}

// ---------------------------------------------------------------- rendering
function swatchEls(s) {
  const sets = app.colorSets(s.kidId), set = sets[s.colorSet] || sets[0];
  const ck = app.assets.colors && app.assets.colors.kids && app.assets.colors.kids[s.kidId];
  if (!set || !set.rgb) return h('div', { class: 'sw dim', text: app.assets.colors ? 'no colour set' : 'asset missing: colors.json' });
  const roles = (ck && ck.roles) || [];
  const out = [];
  for (const role of ['jersey', 'helmet', 'pants', 'hair', 'skin', 'jerseyTrim']) {
    const slot = roles.indexOf(role); const c = slot > 0 && set.rgb[slot];
    if (c) out.push(h('i', { title: role, style: { background: 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')' } }));
  }
  if (!out.length) for (let k = 1; k <= 6; k++) { const c = set.rgb[k]; if (c) out.push(h('i', { style: { background: 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')' } })); }
  return h('div', { class: 'sw' }, out);
}
function rowEl(label, valueNode, on, handlers) {
  const r = h('div', { class: 'srow' + (on ? ' on' : '') }, h('b', { text: label }));
  if (handlers) {
    r.append(h('span', { class: 'ar', text: '<', onclick: e => { e.stopPropagation(); handlers(-1); } }), h('span', { class: 'v' }, valueNode), h('span', { class: 'ar', text: '>', onclick: e => { e.stopPropagation(); handlers(1); } }));
  } else r.append(h('span', { class: 'v' }, valueNode));
  return r;
}
function renderSlot(i) {
  const s = lobby().slots[i], ref = st.refs[i], sc = app.slotColors[i];
  ref.root.classList.toggle('active', st.mouse === i);
  const head = h('div', { class: 'slot-head' }, h('span', { text: 'P' + (i + 1) }),
    h('span', { class: 'ctl', text: s.kind === 'none' ? 'empty' : s.kind === 'cpu' ? 'CPU (computer)' : app.ctrlName(s.ctrl) }),
    s.kind !== 'none' ? h('span', { class: 'x', title: 'remove player', text: 'x', onclick: e => { e.stopPropagation(); clearSlot(s); st.dirty = true; } }) : null);
  let body;
  if (s.kind === 'none') {
    // a touch device has ONE touch screen: once a slot uses it the other empty slots offer no Join button (it used to say "Join (keyboard)" there); they take a CPU, or a gamepad button press
    const touchTaken = app.touchMode() && freeCtrl() !== 'touch0';
    body = h('div', { class: 'slot-empty' },
      h('div', { class: 'join', text: touchTaken ? 'Touch plays another slot' : app.touchMode() ? 'Tap Join to play' : 'Press any button to join' }),
      h('div', { class: 'hint', text: touchTaken ? 'add a CPU, or press a button on a gamepad' : app.touchMode() ? 'or press a button on a gamepad' : 'gamepad / WASD+J / arrows+,' }),
      h('div', { class: 'row' },
        touchTaken ? null : h('div', { class: 'btn small', text: joinLabel(), onclick: e => { e.stopPropagation(); const free = freeCtrl(); if (free) { const j = joinHuman(free, i); if (j) st.mouse = i; } else app.toast(app.touchMode() ? 'The touch screen and both keyboards are in use' : 'Both keyboards are in use'); st.dirty = true; } }),
        h('div', { class: 'btn small', text: '+ CPU', onclick: e => { e.stopPropagation(); ensureHuman(i); addCpu(i); st.dirty = true; } })));
  } else {
    const kid = app.kid(s.kidId), p = s.kind === 'human' ? profileById(s.profileId) : null;
    const rows = s.phase === 'setup' ? rowsFor(s) : null;
    const nameTxt = kid ? app.kidName(kid) : (s.kidId ? s.kidId : '(no fighter yet)');
    const info = h('div', { class: 'slot-info' },
      h('div', { class: 'name', text: nameTxt }),
      h('div', { class: 'sub' }, h('span', { text: (app.colorSets(s.kidId)[s.colorSet] || {}).name || '' }), swatchEls(s)),
      s.kind === 'human' ? rowEl('Player', p ? p.name : 'Guest', s.phase === 'profile', d => { changeRow(s, 'profile', d); st.dirty = true; }) : rowEl('Player', 'CPU', false),
      rowEl('Fighter', kid ? (kid.name ? kid.label || kid.name : kid.label) : '-', s.phase === 'kid', null),
      rowEl('Costume', `${(s.colorSet || 0) + 1} / ${setCount(s.kidId)}`, rows && rows[s.row] === 'costume', d => { changeRow(s, 'costume', d); st.dirty = true; }),
      rowEl('Team', s.team == null ? 'Off' : TEAMS[s.team].name, rows && rows[s.row] === 'team', d => { changeRow(s, 'team', d); st.dirty = true; }),
      s.kind === 'cpu' ? rowEl('Level', String(s.level), rows && rows[s.row] === 'level', d => { changeRow(s, 'level', d); st.dirty = true; }) : null,
      h('div', { class: 'slot-state' + (s.phase === 'ready' ? ' ready' : '') + (s.kind === 'human' ? ' tappable' : ''), text: s.phase === 'ready' ? 'READY' : s.phase === 'profile' ? (app.touchMode() ? 'tap to choose' : 'choose profile') : s.phase === 'kid' ? (st.adoptedBy(s) ? 'editing CPU: pick fighter' : 'pick a fighter') : (app.touchMode() ? 'TAP WHEN READY' : 'costume / team: press OK when done'),
        onclick: e => { if (s.kind !== 'human') return; e.stopPropagation(); st.mouse = s.i; if (s.phase === 'setup') makeReady(s); else if (s.phase === 'ready') { s.phase = 'setup'; s.row = 0; app.sfx('uiBack'); } else if (s.phase === 'profile') { s.phase = 'kid'; s._kidSeeded = false; enterKidPhase(s); app.sfx('uiSelect'); } st.dirty = true; } }),
    );
    if (s.team != null) head.style.background = TEAMS[s.team].c;
    body = h('div', { class: 'slot-body' }, h('div', { class: 'slot-art' }, ref.canvas), info);
  }
  ref.root.replaceChildren(head, body);
  ref.root.style.setProperty('--sc', sc);
  head.style.background = s.team != null ? TEAMS[s.team].c : sc;
}
function renderGrid() {
  const grid = st.grid; if (!grid) return;
  const L = lobby();
  grid.querySelectorAll('.kcell').forEach(cell => {
    const id = cell.dataset.kid, pins = cell.querySelector('.pins');
    pins.replaceChildren(...L.slots.filter(s => s.kind !== 'none' && s.kidId === id).map(s => h('span', { class: 'pin', style: { background: app.slotColors[s.i] }, text: s.kind === 'cpu' ? 'CPU' : 'P' + (s.i + 1) })));
    cell.classList.toggle('cur', L.slots.some(s => s.kind !== 'none' && s.kidId === id && s.phase === 'kid'));
  });
  const cur = grid.querySelector('.kcell.cur'); if (cur && st.followCursor) { cur.scrollIntoView({ block: 'nearest' }); st.followCursor = false; }
}
function renderFoot() {
  const n = readySlots().length, a = activeSlots().length;
  const hum = lobby().slots.filter(s => s.kind === 'human'), humReady = hum.some(s => s.phase === 'ready'), can = n >= 2 && humReady;
  st.startBtn.textContent = can ? `START (${n} ready)` : !hum.length ? 'JOIN FIRST' : !humReady ? 'READY UP FIRST' : `NEED 2 READY (${n})`;
  st.startBtn.classList.toggle('disabled', !can);
  st.status.textContent = `${a} player${a === 1 ? '' : 's'} in, ${n} ready. Not-ready players sit out.`;
}
function renderAll() { for (let i = 0; i < 4; i++) renderSlot(i); renderGrid(); renderFoot(); st.dirty = false; }

function buildGrid() {
  st.gridWrap.replaceChildren();
  const list = kids();
  if (!list.length) {
    st.gridWrap.append(h('div', { class: 'missing-note' }, h('div', { text: 'asset missing: ' + (app.assets.kids ? 'kids.json has no kids' : 'kids.json') }), h('div', { class: 'hint', text: 'The game data (kids.json) could not be loaded.' })));
    st.grid = null; return;
  }
  const grid = h('div', { class: 'kid-grid' });
  list.forEach((k, idx) => {
    const cell = h('div', { class: 'kcell', 'data-kid': k.id, title: app.kidName(k), onclick: () => clickCell(idx) },
      app.imgEl(k.portrait, { alt: app.kidName(k), short: '?' }), h('div', { class: 'pins' }), k.isNflPro ? h('div', { class: 'pro-tag', text: 'PRO' }) : null, h('div', { class: 'kn', text: k.label || app.kidName(k) }));
    grid.append(cell);
  });
  st.gridWrap.append(grid); st.grid = grid;
}
function mouseSlotIdx() {
  const L = lobby();
  if (st.mouse != null && L.slots[st.mouse].kind !== 'none') return st.mouse;
  const s = L.slots.find(x => x.kind !== 'none' && x.phase !== 'ready') || L.slots.find(x => x.kind !== 'none');
  return s ? s.i : null;
}
function clickCell(idx) {
  let si = mouseSlotIdx();
  if (si == null) { const free = freeCtrl(); const j = free ? joinHuman(free) : null; if (!j) { app.toast(app.touchMode() ? 'Tap Join first, or tap + CPU' : 'Join a slot first (press a button) or click + CPU'); return; } si = j.i; }
  const s = lobby().slots[si]; st.mouse = si;
  if (s.phase === 'profile') { s.phase = 'kid'; s._kidSeeded = true; }
  setKid(s, kids()[idx].id);
  if (s.kind === 'human' && (s.phase === 'kid' || s.phase === 'ready')) { s.phase = 'setup'; s.row = 0; }
  app.sfx('uiSelect'); try { app.audio.playVoice && app.audio.playVoice(s.kidId, { card: true }); } catch (e) { /* ignore */ }
  st.dirty = true;
}

// ---------------------------------------------------------------- previews
function drawPreviews(now) {
  const sp = app.mods.sprites;
  lobby().slots.forEach(s => {
    const ref = st.refs[s.i]; if (!ref || s.kind === 'none' || !s.kidId) return;
    const c = ref.canvas, g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); g.imageSmoothingEnabled = false;
    if (!sp) return;   // nothing is painted until sprites.js is up (no placeholder text)
    try {
      const kid = sp.getKidSync(s.kidId);
      if (!kid) { sp.loadKid(s.kidId); return; }
      const rgb = sp.colorsFor(s.kidId, s.colorSet || 0), canvas = sp.getColored(kid, rgb);
      const dir = s.phase === 'setup' || s.phase === 'ready' ? PREVIEW_DIRS[Math.floor(now / 1100) % 8] : 'S';
      const f = sp.frameFor(kid, s.phase === 'ready' ? 'taunt' : 'idle', dir, Math.floor(now / 16.67));
      sp.drawFrame(g, kid, canvas, f.frameIdx, 36, 66, { flip: f.flip });
    } catch (e) { if (!st.warned) { st.warned = true; console.warn('[select] preview', e); } }
  });
}

// ---------------------------------------------------------------- input loop
function loop(now) {
  st.raf = requestAnimationFrame(loop);
  processInputs(now, false);
  if (!st) return; // a press may have left the screen (start / back)
  if (st.dirty) renderAll();
  drawPreviews(now);
}
// edge-detect every controller; also called straight from keydown/keyup so very short key taps are not missed between frames
function processInputs(now, force) {
  let polled; try { polled = app.input.poll(force); } catch (e) { return; }
  const L = lobby();
  for (const ctrl of Object.keys(polled)) {
    if (!st) return;
    const stt = polled[ctrl]; if (!stt) continue;
    const isKb = ctrl.startsWith('kb');
    const t = st.trk[ctrl] || (st.trk[ctrl] = { prev: null, since: {}, last: {} });
    if (t.prev === null) { t.prev = { ...stt }; continue; }       // baseline: ignore keys held on entry
    const press = n => !!stt[n] && !t.prev[n];
    const rep = n => {
      if (!stt[n]) return false;
      if (!t.prev[n]) { t.since[n] = now; t.last[n] = now; return true; }
      if (now - t.since[n] > 380 && now - t.last[n] > 105) { t.last[n] = now; return true; }
      return false;
    };
    // which slot does this controller drive?
    let slot = null;
    if (st.adopt[ctrl] != null) slot = L.slots[st.adopt[ctrl]];
    else slot = L.slots.find(s => s.kind === 'human' && s.ctrl === ctrl) || null;
    const anyPress = BTN.some(press) || (isKb && (press('up') || press('down') || press('left') || press('right')));
    if (!slot) {
      if (!isKb && (press('back') || press('spc')) && !press('atk') && !L.slots.some(s => s.kind === 'human')) { app.back(); return; } // B / Select on a pad while nobody has joined = leave the screen
      if (anyPress) { const j = joinHuman(ctrl); if (j) { st.mouse = j.i; st.dirty = true; } }
    } else {
      const wasReady = slot.phase === 'ready';
      const startP = press('start');
      if (wasReady && startP && readySlots().length >= 2) { tryStart(); }
      else {
        const confirm = press('confirm') || press('atk'), back = press('back') || press('spc');
        const addKey = isKb ? press('taunt') : press('jump'), editKey = press('grab');
        if (rep('left')) act(slot, 'left', ctrl);
        else if (rep('right')) act(slot, 'right', ctrl);
        if (rep('up')) act(slot, 'up', ctrl);
        else if (rep('down')) act(slot, 'down', ctrl);
        if (confirm) act(slot, 'confirm', ctrl);
        else if (back) act(slot, 'back', ctrl);
        else if (wasReady && addKey) act(slot, 'addcpu', ctrl);
        else if (wasReady && editKey) act(slot, 'editcpu', ctrl);
        else if (slot.kind === 'cpu' && (isKb ? press('taunt') : press('jump'))) act(slot, 'taunt-del', ctrl);
        if (slot.phase === 'kid') st.followCursor = true;
        if (startP && !wasReady && slot.phase !== 'ready') { /* start before ready: ignored */ }
      }
    }
    t.prev = { ...stt };
  }
}

// ---------------------------------------------------------------- screen
app.registerScreen('select', {
  title: 'Select',
  nav: false,
  mount(el) {
    const L = lobby();
    st = { refs: [], trk: {}, adopt: {}, mouse: null, dirty: true, offs: [], cols: () => 12, adoptedBy: s => Object.values(st.adopt).includes(s.i) };
    // fresh entry: slots that were ready stay ready; adoption cleared
    L.slots.forEach(s => { if (s.kind !== 'none' && s.phase !== 'ready' && s.phase !== 'idle') { if (s.phase === 'profile' && !s.kidId) { /* stay */ } } });
    const slotsEl = h('div', { class: 'slots' });
    for (let i = 0; i < 4; i++) {
      const root = h('div', { class: 'slot', onclick: () => { if (lobby().slots[i].kind !== 'none') { st.mouse = i; st.dirty = true; } } });
      const canvas = h('canvas', { width: 72, height: 72 });
      st.refs.push({ root, canvas }); slotsEl.append(root);
    }
    st.gridWrap = h('div', { class: 'kid-grid-wrap' });
    st.startBtn = h('div', { class: 'btn big go', onclick: () => tryStart() });
    st.status = h('div', { class: 'hint grow' });
    // .sel-tools (Back, CPUs, Pros, Random) and .sel-go (status + START) sit in one row on wide screens; on a phone held upright .sel-tools is a normal row above the fighter grid and .sel-go is a solid bar that sticks above the audio bar (style.css)
    const tools = h('div', { class: 'sel-tools' },
      h('div', { class: 'btn', text: 'Back', onclick: () => app.back() }),
      h('div', { class: 'btn', text: '+ CPU', onclick: () => { ensureHuman(); addCpu(); st.dirty = true; } }),
      h('div', { class: 'btn', text: 'Fill with CPUs', onclick: () => { ensureHuman(); let n = 0; while (lobby().slots.some(s => s.kind === 'none')) { addCpu(); n++; } if (!n) app.toast('All 4 slots are taken'); st.dirty = true; } }),
      h('div', { class: 'btn', text: 'Clear CPUs', onclick: () => { lobby().slots.filter(s => s.kind === 'cpu').forEach(clearSlot); st.dirty = true; } }),
      h('div', { class: 'btn', text: 'Pros', title: 'Jump to the pro players (Dan Marino, Barry Sanders, ...)', onclick: () => { const c = st.grid && st.grid.querySelector('.pro-tag'); if (c) c.parentElement.scrollIntoView({ block: 'center' }); } }),
      h('div', { class: 'btn', text: 'Random fighter', onclick: () => { const si = mouseSlotIdx(); if (si == null) { app.toast('Join a slot first'); return; } setKid(lobby().slots[si], randomKid()); st.dirty = true; } }),
    );
    const go = h('div', { class: 'sel-go' }, st.status, st.startBtn);
    const foot = h('div', { class: 'sel-foot' }, tools, go);
    el.append(
      h('div', { class: 'sel-top' }, h('h2', { text: 'Choose your fighters' }),
        h('div', { class: 'hint', html: app.touchMode() ? 'Tap <b>Join (touch)</b>, tap a fighter, then tap <b>TAP WHEN READY</b>. Tap <b>START</b> when 2 or more are ready. Gamepads join with any button.' : 'Join with any button. <kbd>A</kbd>/<kbd>J</kbd>/<kbd>,</kbd> OK &nbsp; <kbd>B</kbd>/<kbd>K</kbd>/<kbd>.</kbd> back &nbsp; <kbd>Y</kbd>/<kbd>I</kbd>/<kbd>\'</kbd> add CPU &nbsp; <kbd>RB</kbd>/<kbd>U</kbd>/<kbd>;</kbd> edit CPU (while ready) &nbsp; <kbd>Start</kbd>/<kbd>Enter</kbd>/<kbd>Backspace</kbd> go &nbsp; <kbd>Esc</kbd> menu' })),
      slotsEl, st.gridWrap, foot);
    st.cols = () => { const g = st.grid; if (!g) return 12; return Math.max(1, getComputedStyle(g).gridTemplateColumns.split(' ').length); };
    buildGrid();
    // slots restored from a previous visit: make sure each active slot has a kid
    L.slots.forEach(s => { if (s.kind !== 'none' && !s.kidId && kids().length) setKid(s, randomKid()); });
    renderAll();
    st.offs.push(app.on('assets', () => { buildGrid(); L.slots.forEach(s => { if (s.kind !== 'none' && !s.kidId && kids().length) setKid(s, randomKid()); }); st.dirty = true; }));
    st.offs.push(app.on('modules', () => { st.dirty = true; }));
    st.onKey = e => {
      if (e.key === 'Escape' && !(app.input && !app.input.mini && lobby().slots.some(s => s.kind === 'human' && s.ctrl === 'kb0'))) { e.preventDefault(); app.back(); }
    };
    addEventListener('keydown', st.onKey);
    st.onKeyEdge = () => { if (st) { processInputs(performance.now(), true); if (st && st.dirty) renderAll(); } };
    addEventListener('keydown', st.onKeyEdge); addEventListener('keyup', st.onKeyEdge);
    st.raf = requestAnimationFrame(loop);
    app.music('menu');
  },
  unmount() {
    if (!st) return;
    cancelAnimationFrame(st.raf); removeEventListener('keydown', st.onKey); removeEventListener('keydown', st.onKeyEdge); removeEventListener('keyup', st.onKeyEdge); st.offs.forEach(f => f());
    st = null;
  },
});

export { lobby, readySlots, slotName, TEAMS };
