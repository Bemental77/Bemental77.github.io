// pokemonTactics/js/versus_boot.js -- the page side of VERSUS: it reads the squads a player owns, loads the Arena's transport (lib/netplay.js
// Netplay.Session, exactly as pokemonarena/js/online.js uses it: ui:false, first player in is admitted, 'ls*' messages through a wrapped _onRoomMsg),
// carries out versus.js's effects (send, copy the link, share, save a team, keep the match for a rejoin) and feeds it the link's events.
//
//   const vh = createVersusHost({ G, win, romSha, onExit });
//   await vh.open({ room, role })      // the title's VERSUS row (no room), or an address ?room=CODE[&host=1] (a friend's link, a reload)
//   vh.active()  vh.press(a)  vh.pointer(ev)  vh.tick()  vh.render() -> { rgba }  vh.type(input)  vh.wantsText()  vh.said()
//
// STORAGE (localStorage, read here, written only by the effects):
//   tactics.campaign.v1  read-only: the campaign roster (progress.js decodeSave) is one page of the squad picker
//   tactics.teams.v1     the saved Tactics squads: { v: 1, teams: [{ name, mons: [{ species, moves }] }] }
//   tactics.versus.v1    the match in progress: { v, room, role, seed, map, teams, cmds } -- a reload, or the same link opened again, replays it
//   IndexedDB 'pokemonarena' READ-ONLY: the Arena account's saved teams (profiles[].teams -> box). It is opened only if it already exists
//   (indexedDB.databases()), with no version, so this page can never create or upgrade the Arena's database.
// Browser-only (imported by boot.js only when VERSUS is used).

import { createVersus } from './versus.js';
import { createVersusScreen } from './versus_screen.js';
import { decodeSave } from './progress.js';
import { word } from './words.js';
import { rentalPages } from './versus_sets.js';   // [vsmodes]

export const TEAMS_KEY = 'tactics.teams.v1';
export const MATCH_KEY = 'tactics.versus.v1';
const GAME_KEY = 'Pokemon Tactics';

export { roomFromQuery } from './versus_link.js';

/** The Arena account's teams as squad-picker pages (pure: from the stored profile documents). */
export function arenaPages(profiles) {
  const out = [];
  for (const p of profiles || []) {
    if (!p || !Array.isArray(p.teams) || !Array.isArray(p.box)) continue;
    for (const t of p.teams) {
      const mons = (t.monIds || []).map((id) => p.box.find((b) => b && b.id === id)).filter(Boolean).map((b) => ({ species: b.species, moves: (b.moves || []).map((m) => (m && typeof m === 'object' ? m.id : m)) }));
      if (mons.length) out.push({ kind: 'arena', name: String(t.name || word('arena')).slice(0, 16), mons });
    }
  }
  return out;
}
async function readArenaProfiles(win) {
  try {
    const idb = win.indexedDB;
    if (!idb || typeof idb.databases !== 'function') return [];
    const dbs = await idb.databases();
    if (!dbs.some((d) => d && d.name === 'pokemonarena')) return [];
    const db = await new Promise((res, rej) => { const rq = idb.open('pokemonarena'); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); rq.onupgradeneeded = () => { try { rq.transaction.abort(); } catch (_e) { /* ignore */ } }; });
    try {
      if (!db.objectStoreNames.contains('profiles')) return [];
      return await new Promise((res, rej) => { const rq = db.transaction('profiles', 'readonly').objectStore('profiles').getAll(); rq.onsuccess = () => res(rq.result || []); rq.onerror = () => rej(rq.error); });
    } finally { db.close(); }
  } catch (_e) { return []; }
}

function loadNetplay(win) {
  if (win.Netplay) return Promise.resolve(win.Netplay);
  return new Promise((res, rej) => {
    const s = win.document.createElement('script');
    s.src = '/lib/netplay.js';
    s.onload = () => (win.Netplay ? res(win.Netplay) : rej(new Error('lib/netplay.js did not define Netplay')));
    s.onerror = () => rej(new Error('lib/netplay.js could not be loaded'));
    win.document.head.appendChild(s);
  });
}

export function createVersusHost({ G, win, romSha, onExit }) {
  const ls = (() => { try { return win.localStorage; } catch (_e) { return null; } })();
  const get = (k) => { try { return ls ? ls.getItem(k) : null; } catch (_e) { return null; } };
  const put = (k, v) => { try { if (ls) ls.setItem(k, v); } catch (_e) { /* full or blocked */ } };
  const drop = (k) => { try { if (ls) ls.removeItem(k); } catch (_e) { /* ignore */ } };
  const screen = createVersusScreen({ ui: G.kit.ui });
  const q = new URLSearchParams(win.location.search);
  const transport = q.get('net') === 'local' ? 'local' : 'peerjs';
  // test-only parameters ride along on the links this page makes (a rig's broker / signalling); a visitor's address has none of them
  const passOn = ['net', 'signal', 'wsbroker'].filter((k) => q.get(k)).map((k) => '&' + k + '=' + encodeURIComponent(q.get(k))).join('');
  let V = null, session = null, room = null, role = null, closed = true, admittedId = null, peerIn = false, rebuildTimer = 0;
  const hook = win.__tacticsVersus = { state: () => (V ? V.state() : null), view: () => (V ? V.view() : null), events: [], sent: 0, received: 0 };
  const note = (s) => { hook.events.push(s); if (hook.events.length > 200) hook.events.shift(); };

  function pages() {
    const out = [];
    try {
      const raw = get('tactics.campaign.v1');
      const s = raw ? decodeSave(G.kit.pack, raw, G.story.stages.length, G.saveWorld) : null;
      if (s && s.run && s.run.roster.length) out.push({ kind: 'campaign', name: word('campaign'), mons: s.run.roster.map((m) => ({ species: m.species, moves: [] })) });
    } catch (_e) { /* no campaign */ }
    return out;
  }
  function savedPages() {
    try {
      const s = JSON.parse(get(TEAMS_KEY) || 'null');
      if (s && s.v === 1 && Array.isArray(s.teams)) return s.teams.filter((t) => t && Array.isArray(t.mons)).map((t) => ({ kind: 'saved', name: String(t.name || '').slice(0, 16), mons: t.mons }));
    } catch (_e) { /* bad save: ignored */ }
    return [];
  }
  /** [vsmodes] the RENTAL SETS (versus_sets.js): ready squads of 4 with their moves set; READY on one with nothing picked takes the whole set. The
   *  old single RENTAL page (the story's starters and a few more, with their L50 level-up moves) stays last. */
  function rental() {
    const sp = [...new Set([...G.story.starters.map((s) => s.species), ...G.quick.stage.squad.species, 25, 133, 147, 246])];
    return [...rentalPages(G.kit.pack), { kind: 'rental', name: word('rental'), mons: sp.map((s) => ({ species: s, moves: [] })) }];
  }
  const inviteLink = () => win.location.origin + '/pokemonTactics/?room=' + encodeURIComponent(room) + passOn;

  /* ---- the session (the Arena's transport, unchanged) ---- */
  async function startSession(r, asHost) {
    const N = await loadNetplay(win);
    room = r; role = asHost ? 'host' : 'guest'; closed = false;
    const s = new N.Session({ game: asHost ? GAME_KEY : null, host: asHost, code: room, portCount: 2, transport, ui: false });
    session = s;
    if (asHost) {
      s.on('join-request', (req) => { if (!peerIn || !admittedId || req.id === admittedId) { admittedId = req.id || admittedId; req.approve(); note('admit'); } else { req.deny('this game already has a player'); note('deny'); } });
      s.on('peer-joined', (e) => { if (e && typeof e.peer === 'string') admittedId = e.peer; peerIn = true; });
      try { win.history.replaceState(null, '', '/pokemonTactics/?room=' + encodeURIComponent(room) + '&host=1' + passOn); } catch (_e) { /* the address stays */ }
    }
    const orig = s._onRoomMsg;
    s._onRoomMsg = function (m) {
      if (m && m.t === 'lstactics') { if (s === session) { hook.received++; run(V.net({ k: 'msg', msg: m })); } return true; }
      return orig.apply(this, arguments);
    };
    let ever = false;
    s.on('status', (e) => {
      if (closed || s !== session) return;
      note('status ' + e.state);
      if (e.state === 'connected') { ever = true; run(V.net({ k: 'up' })); }
      else if (e.state === 'failed') { run(V.net({ k: ever || V.state().match ? 'down' : 'fail' })); rebuild(); }
      else if ((e.state === 'closed' || e.state === 'signalling') && ever) run(V.net({ k: 'down' }));
    });
    s.on('peer-left', () => { if (closed || s !== session) return; peerIn = false; note('peer-left'); run(V.net({ k: 'down' })); });
    let ok = false;
    try { ok = await s.start(); } catch (e) { s.lastError = String(e && e.message ? e.message : e); }
    note('start ' + ok);
    if (s !== session || closed) return;
    if (asHost && ok) run(V.net({ k: 'room', code: room }));
    if (!ok) { if (V.state().match) rebuild(); else run(V.net({ k: 'fail', why: s.lastError || '' })); }
  }
  /** A session that failed while a match exists is replaced by a fresh one under the same code (the Arena's 2.5 s rule). */
  function rebuild() {
    if (closed || rebuildTimer || !V.state().match) return;
    rebuildTimer = win.setTimeout(() => {
      rebuildTimer = 0;
      if (closed) return;
      try { session.close(); } catch (_e) { /* ignore */ }
      startSession(room, role === 'host');
    }, 2500);
  }
  function closeSession() {
    closed = true; win.clearTimeout(rebuildTimer); rebuildTimer = 0;
    if (session) { try { session.close(); } catch (_e) { /* ignore */ } }
    session = null; peerIn = false; admittedId = null;
    try { win.history.replaceState(null, '', '/pokemonTactics/' + (passOn ? '?' + passOn.slice(1) : '')); } catch (_e) { /* ignore */ }
  }

  /* ---- effects ---- */
  function run(fx) {
    for (const e of fx || []) {
      switch (e.type) {
        case 'send': { let ok = false; try { ok = !!(session && session._send(e.msg)); } catch (_e) { ok = false; } if (ok) hook.sent++; note('send ' + e.msg.k + (ok ? '' : ' (no link)')); break; }
        case 'create': {
          const N0 = win.Netplay;
          const go = (N) => startSession(e.room || N.makeCode(5, 'pokemonTactics'), true);
          if (N0) go(N0); else loadNetplay(win).then(go, (err) => run(V.net({ k: 'fail', why: String(err.message) })));
          break;
        }
        case 'join': startSession(e.room, false).catch((err) => run(V.net({ k: 'fail', why: String(err && err.message) }))); break;
        case 'close': closeSession(); break;
        case 'copyLink': try { win.navigator.clipboard.writeText(inviteLink()).catch(() => {}); } catch (_e) { /* refused: the code is on the screen */ } break;
        case 'copyCode': try { win.navigator.clipboard.writeText(room).catch(() => {}); } catch (_e) { /* refused */ } break;
        case 'share': try { win.navigator.share({ title: 'Pokemon Tactics', text: 'Battle me in Pokemon Tactics! Room ' + room, url: inviteLink() }).catch(() => {}); } catch (_e) { /* no share */ } break;
        case 'saveTeams': put(TEAMS_KEY, JSON.stringify({ v: 1, teams: e.teams })); break;
        case 'record': put(MATCH_KEY, JSON.stringify(e.rec)); break;
        case 'clearRecord': drop(MATCH_KEY); break;
        case 'exit': V = null; if (onExit) onExit(); break;
        default: break;
      }
    }
  }

  async function open({ room: r = null, role: ro = null } = {}) {
    let resume = null;
    try { resume = JSON.parse(get(MATCH_KEY) || 'null'); } catch (_e) { resume = null; }
    const arena = arenaPages(await readArenaProfiles(win));
    const all = [...pages(), ...arena, ...savedPages(), ...rental()];
    const u = new Uint32Array(1);
    V = createVersus({ G, pages: all, rng: () => { win.crypto.getRandomValues(u); return u[0]; }, romSha, room: r, role: ro, resume, canShare: !!(win.navigator && typeof win.navigator.share === 'function') });
    hook.inviteLink = () => inviteLink();
    run(V.boot());
  }

  return {
    open,
    active: () => !!V,
    press: (a) => { if (V) run(V.press(a)); },
    pointer: (ev) => { if (V) run(V.pointer(ev)); },
    tick: () => { if (V) run(V.tick()); },
    type: (input) => { if (V) run(V.type(input)); },
    wantsText: () => !!(V && V.wantsText()),
    render: () => (V ? screen.render(V.view(), V.stageScreen()) : null),
    view: () => (V ? V.view() : null),
    said: () => screen.said(),
    V: () => V,
  };
}
