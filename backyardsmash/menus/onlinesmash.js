// menus/onlinesmash.js - ONLINE SMASH setup + results (screen id 'onlinesmash'), phone-first.
//
//   app.go('onlinesmash', { session, slot, seed, peer: { id, name }, opts, me: { id, name }? })
//     session  a CONNECTED { send, onMessage, onClose, close } (online.js)         slot  0 = host, 1 = guest
//     seed     any int, both sides get the same one (the first match uses a seed derived from it)
//     opts     { delay?, stocks?, time?, keepSession? }  delay = minimum input delay in ticks; keepSession = do NOT close the session on leave
//
// Flow (over the session, JSON messages): both players pick FIGHTER + COSTUME and press READY -> the HOST picks the stage (+ stocks / time) while the guest
// sees "Host is choosing the stage..." -> the host sends { t:'cfg', ... } and BOTH machines start the same lockstep battle (menus/battle.js with config.net)
// -> results (REMATCH needs both players, LEAVE goes back to the lobby). A peer that leaves at any time shows "<name> left" + BACK; a player who is not
// ready 30 s after the other one is, times out.
//
// Messages (everything except lockstep in/need/hash): hello pick ready unready cfg rematch ping pong bye forfeit. Nothing is trusted: kid and stage ids are
// checked against this build's data, names are cleaned.
import { app, h } from '../app.js';
import { SessionLink, buildOnlineConfig, chooseDelay, describeResult } from '../smashnet.js';
import { onlineMatchId, calloutText, onlineRecord } from '../records.js';

const KEY_KID = 'bys.online.kid.v1';
const READY_TIMEOUT_MS = 30000;
const PREVIEW_DIRS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'];

// the stylesheet normally comes from index.html (smashnet.css, once version.json lists it); load it ourselves if it is not there
(function ensureCss() {
  try {
    if (typeof document === 'undefined' || document.querySelector('link[href*="smashnet.css"]')) return;
    const v = window.__bysVer && window.__bysVer.files && window.__bysVer.files['smashnet.css'];
    document.head.append(h('link', { rel: 'stylesheet', href: new URL('../smashnet.css', import.meta.url).href.split('?')[0] + (v ? '?v=' + v : '') }));
  } catch (e) { /* ignore */ }
})();

let OS = null;   // the online session: outlives the screen (battle and results re-mount it)
let V = null;    // the mounted view

// ---------------------------------------------------------------- helpers
const cleanName = (s, d) => { const t = typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 20) : ''; return t || d; };
const buildId = () => { try { return (window.__bysVer && window.__bysVer.build) || null; } catch (e) { return null; } };
const kidOk = id => typeof id === 'string' && !!app.kid(id);
const setCount = id => Math.max(1, app.colorSets(id).length);
const kidName = id => { const k = app.kid(id); return k ? app.kidName(k) : '?'; };
const kidLabel = id => { const k = app.kid(id); return k ? (k.label || app.kidName(k)) : '?'; };
const myCtrl = () => { try { return app.defaultCtrl(); } catch (e) { return 'kb0'; } };
const tapJumpFor = ctrl => app.settings && app.settings.tapJump === false ? false : (/^(pad|touch)/.test(ctrl));
const median = a => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
function rememberKid() { try { localStorage.setItem(KEY_KID, JSON.stringify({ kidId: OS.mine.kidId, colorSet: OS.mine.colorSet })); } catch (e) { /* ignore */ } }
function recallKid() {
  let k = null; try { k = JSON.parse(localStorage.getItem(KEY_KID) || 'null'); } catch (e) { k = null; }
  const list = app.kidList();
  if (k && kidOk(k.kidId)) return { kidId: k.kidId, colorSet: Math.max(0, Math.min(setCount(k.kidId) - 1, k.colorSet | 0)) };
  const r = list.length ? list[Math.floor(Math.random() * list.length)].id : null;
  return { kidId: r, colorSet: 0 };
}
function swatches(kidId, set) {
  const sets = app.colorSets(kidId), cs = sets[set] || sets[0];
  const ck = app.assets.colors && app.assets.colors.kids && app.assets.colors.kids[kidId];
  if (!cs || !cs.rgb) return h('div', { class: 'sw' });
  const roles = (ck && ck.roles) || [], out = [];
  for (const role of ['jersey', 'helmet', 'pants', 'hair', 'skin', 'jerseyTrim']) { const slot = roles.indexOf(role); const c = slot > 0 && cs.rgb[slot]; if (c) out.push(h('i', { title: role, style: { background: 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')' } })); }
  return h('div', { class: 'sw' }, out);
}
function drawFighter(canvas, kidId, colorSet, mode, now) {
  if (!canvas) return;
  const g = canvas.getContext('2d'); g.clearRect(0, 0, canvas.width, canvas.height); g.imageSmoothingEnabled = false;
  const sp = app.mods.sprites; if (!sp || !kidId) return;
  try {
    const kid = sp.getKidSync(kidId);
    if (!kid) { sp.loadKid(kidId); return; }
    const canv = sp.getColored(kid, sp.colorsFor(kidId, colorSet || 0));
    const dir = mode === 'idle' ? 'S' : PREVIEW_DIRS[Math.floor(now / 1100) % 8];
    const f = sp.frameFor(kid, mode === 'ready' ? 'taunt' : 'idle', dir, Math.floor(now / 16.67));
    sp.drawFrame(g, kid, canv, f.frameIdx, canvas.width / 2, canvas.height * 0.92, { flip: f.flip });
  } catch (e) { /* preview only */ }
}

// ---------------------------------------------------------------- RECORDING (records.js / profiles.js): every finished online match is folded once, by match id
/** the id both machines agree on: lobby seed + match number + the match seed (the host's cfg), so a replayed results screen or a second tab cannot count it twice */
function matchIdNow() { const c = OS && OS.cfgMsg; return onlineMatchId({ game: 'smash', lobbySeed: OS ? OS.seed : 0, mid: c ? c.mid | 0 : (OS ? OS.mid : 0), seed: c ? c.seed | 0 : 0 }); }
function publishRecord() { try { const P = app.profiles, o = window.bysOnline; if (P && o && typeof o.setRecord === 'function' && P.onlineLine) { const l = P.onlineLine(); if (l) o.setRecord(l.w, l.l + l.f); } } catch (e) { /* display only */ } }
/**
 * res: 'w' | 'l' | 'd' | 'f'. info = the battle's finish info (results...) or null (a forfeit / a conceded win has no results).
 * A match that was stopped (desync, a closed connection, a plain leave) is NOT recorded; only a finished match, my own forfeit and the opponent's explicit forfeit are.
 */
function recordOnline(res, info, extra = {}) {
  try {
    const P = app.profiles; if (!OS || !P || typeof P.recordResult !== 'function' || P.stub) return null;
    const pid = P.onlineProfileId && P.onlineProfileId(); if (!pid) return null;
    if (window.__snDesync) return null;
    const rows = (info && info.results) || [], mine = rows.find(r => r.slot === OS.slot) || null, theirs = rows.find(r => r.slot !== OS.slot) || null;
    const cfg = (info && info.config) || app.lastConfig || {};
    const secs = info ? info.durationSec | 0 : Math.max(0, Math.round((Date.now() - (OS.playStart || Date.now())) / 1000));
    const m = {
      id: matchIdNow(), game: 'smash', mode: 'online', res, durationSec: secs, kidId: OS.mine.kidId, colorSet: OS.mine.colorSet, stage: cfg.stage ? (cfg.stage.name || cfg.stage.id || '') : '', players: 2,
      placement: mine ? mine.placement : (res === 'w' ? 1 : 2), kos: mine ? mine.kos : 0, falls: mine ? mine.falls : 0, damage: mine ? Math.round(mine.damageDealt || 0) : 0, stocksLeft: mine ? mine.stocksLeft : 0,
      startStocks: OS.cfgMsg ? OS.cfgMsg.stocks | 0 : 0, opp: OS.peer.name, conceded: !!extra.conceded,
      opponents: [{ kidId: OS.theirs.kidId, name: OS.peer.name, cpu: false, placement: theirs ? theirs.placement : (res === 'w' ? 2 : 1) }],
    };
    const row = P.recordResult(pid, m);
    if (row && !row.duplicate) {
      (row.newBadges || []).forEach(b => app.toast('Badge unlocked for ' + row.name + ': ' + b.name, 4200));
      (row.newTrophies || []).forEach(t => app.toast('Trophy for ' + row.name + ': ' + t.name, 4200));
      (row.callouts || []).forEach(c => app.toast(row.name + ': ' + calloutText(c), 4200));
    }
    publishRecord();
    return row;
  } catch (e) { console.error('[onlinesmash] record', e); return null; }
}

// ---------------------------------------------------------------- the online session state
function startSession(p) {
  if (OS && OS.link) { try { OS.link.close(); } catch (e) { /* ignore */ } }
  const link = new SessionLink(p.session);
  const slot = (p.slot | 0) === 1 ? 1 : 0, opts = { ...(p.opts || {}) };
  if (opts.delay == null && p.delay) opts.delay = p.delay | 0;                     // lobby.js passes the delay at the top level of the params
  const lobbyMe = (typeof window !== 'undefined' && window.bysOnline && window.bysOnline.me) || null;   // my own lobby name when the caller gave no `me`
  const mine = Object.assign({ ready: false }, recallKid());
  OS = {
    link, slot, host: slot === 0, seed: (p.seed >>> 0) || ((Math.random() * 0x7fffffff) | 0) + 1, opts,
    peer: { id: p.peer && p.peer.id, name: cleanName(p.peer && p.peer.name, 'Opponent') }, peerNamed: !!(p.peer && p.peer.name),
    me: { id: (p.me && p.me.id) || (lobbyMe && lobbyMe.id), name: cleanName((p.me && p.me.name) || (lobbyMe && lobbyMe.name), 'You') },
    mine, theirs: { kidId: null, colorSet: 0, ready: false, tapJump: false, build: null, hello: false },
    phase: 'pick', mid: 0, rematch: { me: false, them: false }, rtt: [], pingN: 0, gone: false, goneWhy: '', dead: false,
    deadline: 0, stageId: null, stocks: opts.stocks | 0 || app.settings.stocks || 3, time: opts.time !== undefined ? opts.time : (app.settings.time == null ? null : app.settings.time),
    lastInfo: null, cfgMsg: null, buildBad: false, launching: false,
  };
  link.onMessage(m => onMsg(m));
  link.onClose(() => { if (!OS || OS.link !== link) return; OS.gone = true; OS.goneWhy = OS.goneWhy || 'closed'; refresh(); });
  announce();
  OS.pingTimer = setInterval(() => { if (!OS || OS.link !== link || OS.gone) return; if (!OS.theirs.hello) announce(); link.send({ t: 'ping', n: ++OS.pingN, ts: Date.now() }); }, 2000);
  link.send({ t: 'ping', n: ++OS.pingN, ts: Date.now() });
  window.__snOS = () => OS; window.__snFinish = (info) => onMatchFinished(info); window.__snLeave = (why) => leave(why);
}
/** tell the peer where I am (also re-sent until the peer's hello arrives: its page may have mounted a moment after mine, and nothing is buffered on the wire) */
function announce() {
  if (!OS) return;
  OS.link.send({ t: 'hello', name: OS.me.name, build: buildId() });
  sendPick();
  if (OS.mine.ready) OS.link.send({ t: 'ready', kidId: OS.mine.kidId, colorSet: OS.mine.colorSet, tapJump: tapJumpFor(myCtrl()), build: buildId() });
}
function endSession(why) {
  const o = OS; if (!o) return;
  o.dead = true; clearInterval(o.pingTimer);
  try { o.link.send({ t: why === 'forfeit' ? 'forfeit' : 'bye' }); } catch (e) { /* ignore */ }
  if (o.opts.keepSession) { try { o.link.detach ? o.link.detach() : null; } catch (e) { /* ignore */ } } else { try { o.link.close(); } catch (e) { /* ignore */ } }
  OS = null;
}
function leave(why) {
  if (OS && why === 'forfeit' && OS.phase === 'playing') recordOnline('f', null);       // I gave up a running match: my own count (not a loss), never a stopped one
  if (V && V.timer) { clearInterval(V.timer); }
  endSession(why);
  app.go('lobby', {}, { noPush: true });
}
function sendPick() { if (OS) OS.link.send({ t: 'pick', kidId: OS.mine.kidId, colorSet: OS.mine.colorSet }); }
function derivePhase() { if (OS && (OS.phase === 'pick' || OS.phase === 'stage')) OS.phase = OS.mine.ready && OS.theirs.ready ? 'stage' : 'pick'; }
function updateDeadline() {
  if (!OS) return;
  const one = OS.mine.ready !== OS.theirs.ready;
  if (OS.phase === 'pick' && one) { if (!OS.deadline) OS.deadline = Date.now() + READY_TIMEOUT_MS; } else OS.deadline = 0;
}
function setReady(on) {
  if (!OS || OS.gone || OS.launching) return;
  if (on && OS.buildBad) { app.toast('Different game versions: reload the page on both devices', 3500); return; }
  if (on && !kidOk(OS.mine.kidId)) { app.toast('Pick a fighter first'); return; }
  OS.mine.ready = !!on;
  if (on) { rememberKid(); OS.link.send({ t: 'ready', kidId: OS.mine.kidId, colorSet: OS.mine.colorSet, tapJump: tapJumpFor(myCtrl()), build: buildId() }); app.sfx('uiSelect'); try { app.audio.playVoice && app.audio.playVoice(OS.mine.kidId, { card: true }); } catch (e) { /* ignore */ } }
  else { OS.link.send({ t: 'unready' }); app.sfx('uiBack'); }
  derivePhase(); updateDeadline(); refresh();
}
function pickKid(id) {
  if (!OS || OS.mine.ready || !kidOk(id)) return;
  OS.mine.kidId = id; OS.mine.colorSet = Math.min(OS.mine.colorSet, setCount(id) - 1); sendPick(); app.sfx('uiMove');
  try { app.audio.playVoice && app.audio.playVoice(id, { card: true }); } catch (e) { /* ignore */ }
  refresh();
}
function costume(d) {
  if (!OS || OS.mine.ready) return;
  const n = setCount(OS.mine.kidId); OS.mine.colorSet = (OS.mine.colorSet + d + n) % n; sendPick(); app.sfx('uiMove'); refresh();
}

// ---------------------------------------------------------------- messages
function onMsg(m) {
  if (!OS || !m || typeof m !== 'object') return;
  const T = OS.theirs;
  switch (m.t) {
    case 'hello': { const first = !T.hello; T.hello = true; if (first && OS.phase !== 'playing') setTimeout(() => announce(), 0); } T.build = typeof m.build === 'string' ? m.build : null; if (typeof m.name === 'string' && !OS.peerNamed) OS.peer.name = cleanName(m.name, OS.peer.name); checkBuild(); break;
    case 'pick': if (kidOk(m.kidId)) { T.kidId = m.kidId; T.colorSet = Math.max(0, Math.min(setCount(m.kidId) - 1, m.colorSet | 0)); } break;
    case 'ready':
      if (!kidOk(m.kidId)) break;
      T.kidId = m.kidId; T.colorSet = Math.max(0, Math.min(setCount(m.kidId) - 1, m.colorSet | 0)); T.tapJump = !!m.tapJump; T.ready = true; if (typeof m.build === 'string') T.build = m.build; checkBuild();
      derivePhase(); updateDeadline(); break;
    case 'unready': T.ready = false; derivePhase(); updateDeadline(); break;
    case 'cfg': if (!OS.host) onCfg(m); return;
    case 'rematch': OS.rematch.them = !!m.v; maybeRematch(); break;
    case 'ping': OS.link.send({ t: 'pong', n: m.n, ts: m.ts }); return;
    case 'pong': { const d = Date.now() - (+m.ts || 0); if (m.n > 1 && d >= 0 && d < 10000) {   /* the very first round trip also waits for the other page to mount */ OS.rtt.push(d); if (OS.rtt.length > 7) OS.rtt.shift(); } break; }
    case 'bye': case 'forfeit':
      if (m.t === 'forfeit' && OS.phase === 'playing') { OS.lastRec = recordOnline('w', null, { conceded: true }); }   // an explicit forfeit hands me the win; a plain leave / closed connection is not recorded
      OS.gone = true; OS.goneWhy = m.t; break;
    default: return;
  }
  refresh();
}
function checkBuild() { const a = buildId(), b = OS.theirs.build; OS.buildBad = !!(a && b && a !== b); }

// ---------------------------------------------------------------- starting a match (host decides, both launch the same cfg)
async function engineStage(id) { const m = await app.stageData(); return m && m.getStage ? m.getStage(id) : null; }
function hostSeed() { return ((OS.seed + Math.imul(OS.mid + 1, 0x9E3779B1)) >>> 0) & 0x7fffffff || 1; }
async function hostStart(stageId) {
  if (!OS || !OS.host || OS.launching || OS.gone) return;
  if (!OS.mine.ready || !OS.theirs.ready || !kidOk(OS.theirs.kidId)) return;
  const msg = {
    t: 'cfg', mid: OS.mid, seed: hostSeed(), delay: Math.max(OS.opts.delay | 0, chooseDelay(median(OS.rtt))), stageId, stocks: Math.max(1, Math.min(99, OS.stocks | 0 || 3)), time: OS.time || null,
    players: [{ kidId: OS.mine.kidId, colorSet: OS.mine.colorSet, name: OS.me.name, tapJump: tapJumpFor(myCtrl()) }, { kidId: OS.theirs.kidId, colorSet: OS.theirs.colorSet, name: OS.peer.name, tapJump: OS.theirs.tapJump }],
  };
  OS.link.send(msg);
  await launch(msg);
}
async function onCfg(m) {
  if (!OS || OS.launching) return;
  const okPhase = OS.phase === 'stage' || (OS.phase === 'results' && OS.rematch.me && OS.rematch.them);
  const P = Array.isArray(m.players) ? m.players : [];
  const good = okPhase && P.length === 2 && kidOk(P[0].kidId) && kidOk(P[1].kidId) && P[1].kidId === OS.mine.kidId && (P[1].colorSet | 0) === OS.mine.colorSet && typeof m.stageId === 'string';
  if (!good) { console.warn('[onlinesmash] ignored cfg', m, OS.phase); app.toast('The host sent a match setup that does not fit yours', 3500); return; }
  await launch(m);
}
async function launch(m) {
  if (!OS || OS.launching) return;
  OS.launching = true;
  const stage = await engineStage(m.stageId);
  if (!OS) return;
  if (!stage) { app.toast('Unknown stage "' + m.stageId + '": are you on the same game version?', 4000); OS.launching = false; return; }
  const P = m.players;
  const net = OS.link.makeLockstep(m.mid | 0, { localSlot: OS.slot, delay: Math.max(2, Math.min(12, m.delay | 0 || 5)) });
  const ctrl = myCtrl();
  const mk = (p, d) => ({ kidId: p.kidId, colorSet: Math.max(0, Math.min(setCount(p.kidId) - 1, p.colorSet | 0)), name: cleanName(p.name, d), tapJump: !!p.tapJump });
  const cfg = buildOnlineConfig({
    host: mk(P[0], 'P1'), guest: mk(P[1], 'P2'), stage, stocks: Math.max(1, Math.min(99, m.stocks | 0 || 3)), time: m.time > 0 ? +m.time : null, seed: m.seed | 0,
    localSlot: OS.slot, localCtrl: ctrl, net, link: OS.link,
    online: { peer: OS.peer, finish: onMatchFinished, leave: (why) => leave(why === 'forfeit' ? 'forfeit' : 'bye') },
  });
  OS.cfgMsg = m; OS.phase = 'playing'; OS.rematch = { me: false, them: false }; OS.mid = (m.mid | 0); OS.playStart = Date.now(); OS.lastRec = null; window.__snDesync = null;
  app.lastConfig = cfg;
  try { if (app.touchMode() && app.canFullscreen && app.canFullscreen() && !app.isFullscreen()) app.enterFullscreen(); } catch (e) { /* ignore */ }
  app.go('battle', { config: cfg });
  setTimeout(() => { if (OS) OS.launching = false; }, 500);
}
function onMatchFinished(info) {
  if (!OS) { app.go('lobby', {}, { noPush: true }); return; }
  try {
    const rows = (info && info.results) || [], me = rows.find(r => r.slot === OS.slot), other = rows.find(r => r.slot !== OS.slot);
    if (me) OS.lastRec = recordOnline(me.placement === 1 && other && other.placement === 1 ? 'd' : me.placement === 1 ? 'w' : 'l', info);
  } catch (e) { console.error('[onlinesmash] finish record', e); }
  OS.lastInfo = info; OS.phase = 'results'; OS.launching = false; OS.mid = OS.mid + 1;
  app.go('onlinesmash', { resume: true }, { noPush: true });
}
function wantRematch(v) {
  if (!OS || OS.gone) return;
  OS.rematch.me = !!v; OS.link.send({ t: 'rematch', v: !!v }); app.sfx(v ? 'uiSelect' : 'uiBack');
  maybeRematch(); refresh();
}
function maybeRematch() {
  if (!OS || OS.phase !== 'results' || !OS.rematch.me || !OS.rematch.them || !OS.host || OS.launching || OS.gone) return;
  const c = OS.cfgMsg; if (!c) return;
  const msg = { ...c, t: 'cfg', mid: OS.mid, seed: hostSeed(), delay: Math.max(OS.opts.delay | 0, chooseDelay(median(OS.rtt))) };
  OS.link.send(msg); launch(msg);
}

// ---------------------------------------------------------------- the view
function refresh() { if (V && V.render) V.render(); }

function topBar(title) {
  V.pingEl = h('div', { class: 'sn-chip', text: '...' });
  updateTop();
  return h('div', { class: 'sn-top' },
    h('div', { class: 'btn small', 'data-nav': true, text: 'Leave', onclick: () => leave('bye') }),
    h('h2', { text: title }),
    h('div', { class: 'grow' }), V.pingEl);
}
function updateTop() {
  if (!V || !V.pingEl || !OS) return;
  const ping = OS.rtt.length ? Math.round(median(OS.rtt)) : null;
  V.pingEl.textContent = 'vs ' + OS.peer.name + ' - ' + (ping == null ? '...' : ping + ' ms');
  V.pingEl.className = 'sn-chip ' + (ping == null ? '' : ping < 80 ? 'good' : ping < 180 ? 'warn' : 'bad');
}
function goneBox() {
  return h('div', { class: 'sn-gone' }, h('div', { class: 'panel' },
    h('h2', { text: OS.peer.name + (OS.goneWhy === 'forfeit' ? ' forfeited' : ' left') }),
    h('p', { class: 'hint', text: OS.peer.name + (OS.goneWhy === 'forfeit' ? ' forfeited the match.' : ' left the online match.') }),
    h('div', { class: 'btn big go', 'data-nav': true, 'data-nav-default': true, text: 'Back', onclick: () => leave('bye') })));
}
function timeoutBox() {
  return h('div', { class: 'sn-gone' }, h('div', { class: 'panel' },
    h('h2', { text: 'Still waiting' }),
    h('p', { class: 'hint', text: OS.peer.name + ' did not get ready in 30 seconds.' }),
    h('div', { class: 'row' },
      h('div', { class: 'btn big', 'data-nav': true, text: 'Keep waiting', onclick: () => { OS.deadline = Date.now() + READY_TIMEOUT_MS; V.timedOut = false; refresh(); } }),
      h('div', { class: 'btn big go', 'data-nav': true, 'data-nav-default': true, text: 'Back', onclick: () => leave('bye') }))));
}

// ---- pick phase
function buildPick(root) {
  const list = app.kidList();
  const meCanvas = h('canvas', { class: 'sn-prev', width: 72, height: 72 }), oppCanvas = h('canvas', { class: 'sn-prev small', width: 72, height: 72 });
  const grid = h('div', { class: 'kid-grid' });
  const cells = new Map();
  list.forEach(k => {
    const pin = h('div', { class: 'pins' });
    const cell = h('div', { class: 'kcell', 'data-nav': true, 'data-kid': k.id, title: app.kidName(k), onclick: () => pickKid(k.id) },
      app.imgEl(k.portrait, { alt: app.kidName(k), short: '?' }), pin, k.isNflPro ? h('div', { class: 'pro-tag', text: 'PRO' }) : null, h('div', { class: 'kn', text: k.label || app.kidName(k) }));
    cells.set(k.id, { cell, pin }); grid.append(cell);
  });
  const nameEl = h('div', { class: 'sn-name' }), subEl = h('div', { class: 'sn-sub' });
  const cosV = h('span', { class: 'v' });
  const cosRow = h('div', { class: 'srow sn-cos' }, h('b', { text: 'Costume' }), h('span', { class: 'ar', text: '<', onclick: e => { e.stopPropagation(); costume(-1); } }), cosV, h('span', { class: 'ar', text: '>', onclick: e => { e.stopPropagation(); costume(1); } }));
  const rnd = h('div', { class: 'btn small', 'data-nav': true, text: 'Random', onclick: () => { if (OS.mine.ready || !list.length) return; pickKid(list[Math.floor(Math.random() * list.length)].id); } });
  const readyBtn = h('div', { class: 'btn big go sn-ready', 'data-nav': true, 'data-nav-default': true, onclick: () => setReady(!OS.mine.ready) });
  const meCard = h('div', { class: 'sn-card sn-me' }, h('div', { class: 'sn-cardtitle', text: 'YOU' }), h('div', { class: 'sn-cardbody' }, meCanvas, h('div', { class: 'sn-info' }, nameEl, subEl, cosRow, rnd)));
  const oName = h('div', { class: 'sn-name' }), oSub = h('div', { class: 'sn-sub' }), oState = h('div', { class: 'sn-state' });
  const oppCard = h('div', { class: 'sn-card sn-opp' }, h('div', { class: 'sn-cardtitle' }), h('div', { class: 'sn-cardbody' }, oppCanvas, h('div', { class: 'sn-info' }, oName, oSub, oState)));
  const hint = h('div', { class: 'sn-hint' });   // not the shared .hint.grow: style.css hides that one on phones and this line carries the READY countdown
  const wrap = h('div', { class: 'kid-grid-wrap' }, grid);
  root.append(h('div', { class: 'sn-body' }, h('div', { class: 'sn-side' }, meCard, oppCard), wrap), h('div', { class: 'sel-foot sn-foot' }, readyBtn, hint));
  V.pick = { cells, meCanvas, oppCanvas, nameEl, subEl, cosV, cosRow, rnd, readyBtn, oName, oSub, oState, oppCard, hint, meCard };
}
function updatePick() {
  const p = V.pick, M = OS.mine, T = OS.theirs;
  for (const [id, c] of p.cells) {
    c.cell.classList.toggle('cur', id === M.kidId);
    const pins = [];
    if (id === M.kidId) pins.push(h('span', { class: 'pin', style: { background: app.slotColors[OS.slot] }, text: 'YOU' }));
    if (id === T.kidId) pins.push(h('span', { class: 'pin', style: { background: app.slotColors[OS.slot ? 0 : 1] }, text: 'OPP' }));
    c.pin.replaceChildren(...pins);
  }
  p.nameEl.textContent = M.kidId ? kidName(M.kidId) : 'Pick a fighter';
  p.subEl.replaceChildren(h('span', { text: (app.colorSets(M.kidId)[M.colorSet] || {}).name || '' }), swatches(M.kidId, M.colorSet));
  p.cosV.textContent = (M.colorSet + 1) + ' / ' + setCount(M.kidId);
  p.cosRow.classList.toggle('dis', M.ready); p.rnd.classList.toggle('disabled', M.ready);
  p.readyBtn.textContent = OS.buildBad ? 'VERSION MISMATCH' : M.ready ? 'READY - tap to change' : 'READY';
  p.readyBtn.classList.toggle('on', M.ready); p.readyBtn.classList.toggle('disabled', OS.buildBad);
  p.oppCard.querySelector('.sn-cardtitle').textContent = OS.peer.name.toUpperCase();
  p.oName.textContent = T.kidId ? kidName(T.kidId) : 'choosing...';
  p.oSub.replaceChildren(T.kidId ? h('span', { text: (app.colorSets(T.kidId)[T.colorSet] || {}).name || '' }) : null, T.kidId ? swatches(T.kidId, T.colorSet) : null);
  p.oState.textContent = T.ready ? 'READY' : 'not ready'; p.oState.classList.toggle('ready', T.ready);
  p.meCard.classList.toggle('ready', M.ready); p.oppCard.classList.toggle('ready', T.ready);
  let msg = 'Pick your fighter and costume, then tap READY.';
  if (OS.buildBad) msg = 'You and ' + OS.peer.name + ' are on different game versions (' + buildId() + ' / ' + T.build + '). Reload the page on both devices.';
  else if (OS.deadline) { const s = Math.max(0, Math.ceil((OS.deadline - Date.now()) / 1000)); msg = M.ready ? 'Waiting for ' + OS.peer.name + ' to get ready... ' + s + 's' : OS.peer.name + ' is ready: tap READY within ' + s + 's'; }
  else if (M.ready) msg = 'Ready. Waiting for ' + OS.peer.name + '...';
  p.hint.textContent = msg;
}

// ---- stage phase
function buildStage(root) {
  const grid = h('div', { class: 'stage-grid sn-stages' });
  const info = h('div', { class: 'sn-hint', text: 'Pick a stage to start the match' });
  const mkStepper = (label, get, set, fmt) => {
    const v = h('span', { class: 'v' });
    const paint = () => { v.textContent = fmt(get()); };
    const ch = d => { set(d); paint(); app.sfx('uiMove'); };
    const r = h('div', { class: 'stepper', 'data-nav': true, 'data-nav-adjust': true }, h('b', { text: label }), h('span', { class: 'ar', text: '<', onclick: e => { e.stopPropagation(); ch(-1); } }), v, h('span', { class: 'ar', text: '>', onclick: e => { e.stopPropagation(); ch(1); } }));
    r.addEventListener('nav-adjust', e => ch(e.detail.dir));
    r.addEventListener('click', e => { if (!e.target.classList.contains('ar')) ch(1); });
    paint(); return r;
  };
  const TIMES = [null, 60, 120, 180, 240, 300, 420, 600];
  const opts = h('div', { class: 'opt-bar' },
    mkStepper('Stocks', () => OS.stocks, d => { OS.stocks = Math.max(1, Math.min(99, OS.stocks + d)); }, v => String(v)),
    mkStepper('Time', () => OS.time, d => { const i = TIMES.indexOf(OS.time); OS.time = TIMES[(Math.max(0, i) + d + TIMES.length) % TIMES.length]; }, v => (v == null ? 'Off' : (v / 60) + ' min')),
    info);
  root.append(opts, grid, h('div', { class: 'sel-foot sn-foot' }, h('div', { class: 'btn', 'data-nav': true, text: 'Change fighter', onclick: () => setReady(false) }), h('div', { class: 'sn-hint', text: 'You are the host: you pick the stage' })));
  (async () => {
    const data = await app.stageData();
    const draw = app.mods.stagedraw || await app.softImport('engine/stagedraw.js', 'stagedraw');
    if (!V || V.phase !== 'stage' || !V.stageGrid || V.stageGrid !== grid) return;
    grid.replaceChildren();
    if (!data) { grid.append(h('div', { class: 'missing-note', text: 'engine/stagedata.js is not available: no match can start.' })); return; }
    const start = (st, random) => { if (!OS || OS.launching) return; app.sfx('uiSelect'); if (random) app.toast('Random stage: ' + st.name); hostStart(st.id); };
    const rand = h('div', { class: 'stage-card', 'data-nav': true, 'data-nav-default': true, onclick: () => start(data.STAGES[Math.floor(Math.random() * data.STAGES.length)], true) },
      h('div', { class: 'thumb' }, h('div', { class: 'title-text', style: { fontSize: '48px' }, text: '?' })), h('div', { class: 'nm', text: 'Random' }), h('div', { class: 'blurb', text: 'Any of the ' + data.STAGES.length + ' stages' }));
    grid.append(rand);
    for (const st of data.STAGES) {
      let th = null; try { th = draw && draw.makeThumb ? draw.makeThumb(st, 256, 144) : null; } catch (e) { th = null; }
      grid.append(h('div', { class: 'stage-card', 'data-nav': true, onclick: () => start(st), title: st.name },
        h('div', { class: 'thumb' }, th || h('div', { class: 'title-text', text: st.name })), h('div', { class: 'nm', text: st.name }), h('div', { class: 'blurb', text: st.blurb || '' })));
    }
    if (app.nav) { const d = grid.querySelector('[data-nav-default]'); if (d) app.nav.focus(d, { scroll: false }); }
  })();
  V.stageGrid = grid;
}
function vsStrip() {
  const card = (side, kidId, set, name, you) => h('div', { class: 'sn-vscard' + (you ? ' you' : '') }, kidId ? app.imgEl((app.kid(kidId) || {}).portrait, { cls: 'portrait', alt: kidName(kidId) }) : h('div', { class: 'img-missing portrait', text: '?' }), h('div', { class: 'nm', text: name }), h('div', { class: 'hint', text: kidLabel(kidId) }));
  const host = OS.host;
  const a = card(0, host ? OS.mine.kidId : OS.theirs.kidId, 0, host ? OS.me.name : OS.peer.name, host), b = card(1, host ? OS.theirs.kidId : OS.mine.kidId, 0, host ? OS.peer.name : OS.me.name, !host);
  return h('div', { class: 'sn-vs' }, a, h('div', { class: 'vs', text: 'VS' }), b);
}
function buildWait(root) {
  root.append(h('div', { class: 'sn-wait' }, vsStrip(), h('div', { class: 'sn-waittxt' }, h('h2', { text: 'Host is choosing the stage' }), h('div', { class: 'dots', text: '...' }), h('div', { class: 'hint', text: OS.peer.name + ' picks the stage, stocks and time, then the match starts for both of you.' }))));
}

// ---- results
function buildResults(root) {
  const info = OS.lastInfo || {};
  const cfg = info.config || app.lastConfig || { players: [] };
  const players = cfg.players || [];
  const d = describeResult(info.results, players);
  const title = !d.rows.length ? 'Match over' : d.tie ? 'Draw!' : d.winnerSlot === OS.slot ? 'You win!' : (d.winnerName || 'Opponent') + ' wins!';
  const sc = i => app.slotColors[i] || '#7c767b';
  const cards = d.rows.map(r => {
    const p = players.find(x => x.slot === r.slot) || {}, kid = app.kid(r.kidId || p.kidId);
    const card = h('div', { class: 'res-card' + (r.placement === 1 ? ' first' : '') },
      h('div', { class: 'place', text: r.placement === 1 ? '1st' : '2nd' }),
      kid ? app.imgEl(kid.portrait, { cls: 'portrait', alt: app.kidName(kid) }) : h('div', { class: 'img-missing portrait', text: '?' }),
      h('div', { class: 'nm', text: (p.name || 'P' + (r.slot + 1)) + (r.slot === OS.slot ? ' (you)' : '') }),
      h('table', null, h('tbody', null, ...[['KOs', r.kos], ['Damage dealt', Math.round(r.damageDealt || 0) + '%'], ['Stocks left', r.stocksLeft], ['Final damage', Math.round(r.percent || 0) + '%']].map(([a, b]) => h('tr', null, h('td', { text: a }), h('td', { text: b == null ? '-' : String(b) }))))));
    card.style.setProperty('--sc', sc(r.slot)); return card;
  });
  const secs = info.durationSec || 0;
  const sync = info.hash != null ? 'sync check ' + (info.hash >>> 0).toString(16).padStart(8, '0') + ' @ tick ' + info.frames : '';
  const rem = OS.rematch;
  const rbtn = h('div', { class: 'btn big go' + (rem.me ? ' on' : '') + (OS.gone ? ' disabled' : ''), 'data-nav': true, 'data-nav-default': true, text: OS.gone ? 'Rematch' : rem.me ? 'Waiting for ' + OS.peer.name + '...' : rem.them ? OS.peer.name + ' wants a rematch!' : 'Rematch', onclick: () => { if (!OS.gone) wantRematch(!rem.me); } });
  const rr = OS.lastRec, P = app.profiles, line = P && P.onlineLine ? P.onlineLine() : null;
  const recTxt = rr ? (rr.duplicate ? 'This match is already in your record.' : 'Recorded for ' + rr.name + ' (' + ({ w: 'win', l: 'loss', d: 'draw', f: 'forfeit' }[rr.res] || '') + ').') + (line ? '  Online record ' + line.w + 'W - ' + line.l + 'L' + (line.f ? ' - ' + line.f + ' forfeit' + (line.f === 1 ? '' : 's') : '') : '')
    : line === null ? 'No profile is set to record online matches (Profiles > Online).' : 'This match was not recorded.';
  root.append(
    h('div', { class: 'res-head' }, h('h1', { text: title }), h('div', { class: 'hint', text: (cfg.stage ? cfg.stage.name + ' - ' : '') + 'match length ' + Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0') + (sync ? ' - ' + sync : '') })),
    h('div', { class: 'res-list sn-res' }, cards),
    h('div', { class: 'hint', style: { textAlign: 'center', padding: '4px' }, text: recTxt }),
    rr && !rr.duplicate && (rr.callouts || []).length ? h('div', { style: { textAlign: 'center', color: 'var(--accent, #f8f000)', fontWeight: '900' } }, rr.callouts.map(c => h('div', { text: calloutText(c) }))) : null,
    h('div', { class: 'sel-foot sn-foot center' }, rbtn, h('div', { class: 'btn big', 'data-nav': true, text: 'Leave', onclick: () => leave('bye') })));
}

// ---------------------------------------------------------------- the screen
app.registerScreen('onlinesmash', {
  title: 'Online Smash',
  noHistory: true,
  mount(el, params) {
    params = params || {};
    if (params.session) startSession(params);
    V = { el, phase: null, timer: 0, raf: 0, pick: null, stageGrid: null, timedOut: false, body: null };
    if (!OS) {
      el.append(h('div', { class: 'panel', style: { margin: 'auto', textAlign: 'center' } }, h('h2', { text: 'Online Smash' }), h('p', { class: 'hint', text: 'There is no online session. Open Online from the main menu and pick an opponent.' }), h('div', { class: 'btn big go', 'data-nav': true, 'data-nav-default': true, text: 'Back', onclick: () => app.go('lobby', {}, { noPush: true }) })));
      return;
    }
    if (params.resume && OS.phase !== 'results') OS.phase = 'results';
    V.render = () => render();
    V.timer = setInterval(() => { if (!V || !OS) return; if (OS.deadline && Date.now() > OS.deadline && !V.timedOut && !OS.gone) { V.timedOut = true; if (!OS.mine.ready) { app.toast('You took too long to get ready', 3000); leave('bye'); return; } } if (V.phase === 'pick' || V.timedOut) render(true); }, 500);
    const loop = now => { if (!V) return; V.raf = requestAnimationFrame(loop); if (V.pick && V.phase === 'pick' && OS) { drawFighter(V.pick.meCanvas, OS.mine.kidId, OS.mine.colorSet, OS.mine.ready ? 'ready' : 'spin', now); drawFighter(V.pick.oppCanvas, OS.theirs.kidId, OS.theirs.colorSet, OS.theirs.ready ? 'ready' : 'idle', now); } };
    V.raf = requestAnimationFrame(loop);
    V.offAssets = [app.on('assets', () => { V.phase = null; render(); }), app.on('modules', () => { if (V && V.phase === 'pick') drawNow(); })];
    app.music('menu');
    render();
  },
  onBack() { if (OS && OS.gone) { leave('bye'); return true; } if (V && V.phase === 'stage' && OS && OS.host) { setReady(false); return true; } leave('bye'); return true; },
  unmount() {
    if (V) { clearInterval(V.timer); cancelAnimationFrame(V.raf); (V.offAssets || []).forEach(f => f()); }
    V = null;
  },
});
function drawNow() { /* the rAF loop redraws previews every frame */ }

function render(soft) {
  if (!V || !V.el) return;
  const el = V.el;
  if (!OS) return;
  derivePhase();
  const phase = OS.phase === 'results' ? 'results' : OS.phase === 'playing' ? 'playing' : OS.phase === 'stage' ? (OS.host ? 'stage' : 'wait') : 'pick';
  const timedOut = !!(V.timedOut && OS.deadline && Date.now() > OS.deadline && OS.mine.ready && !OS.theirs.ready);
  if (phase !== V.phase) {
    V.phase = phase; V.pick = null; V.stageGrid = null; V.timedOut = false; V.over = null;
    el.replaceChildren();
    V.top = topBar(phase === 'results' ? 'Results' : phase === 'stage' || phase === 'wait' ? 'Pick stage' : 'Pick fighter');
    V.body = h('div', { class: 'sn-main sn-' + phase });
    el.append(V.top, V.body);
    if (phase === 'pick') buildPick(V.body);
    else if (phase === 'stage') buildStage(V.body);
    else if (phase === 'wait') buildWait(V.body);
    else if (phase === 'results') buildResults(V.body);
    app.nav.ensureFocus && app.nav.ensureFocus();
  }
  if (phase === 'pick' && V.pick) updatePick();
  if (phase === 'results' && !soft) { V.body.replaceChildren(); buildResults(V.body); }
  if (phase === 'wait' && !soft) { V.body.replaceChildren(); buildWait(V.body); }
  updateTop();
  // overlays
  let ov = el.querySelector(':scope > .sn-gone');
  if (OS.gone) { if (!ov || ov.dataset.k !== 'gone') { if (ov) ov.remove(); ov = goneBox(); ov.dataset.k = 'gone'; el.append(ov); app.nav.ensureFocus && app.nav.ensureFocus(); } }
  else if (timedOut) { if (!ov || ov.dataset.k !== 'to') { if (ov) ov.remove(); ov = timeoutBox(); ov.dataset.k = 'to'; el.append(ov); app.nav.ensureFocus && app.nav.ensureFocus(); } }
  else if (ov) ov.remove();
}
