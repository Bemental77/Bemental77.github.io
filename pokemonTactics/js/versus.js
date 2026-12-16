// pokemonTactics/js/versus.js -- VERSUS: the lobby (create / join a room), the squad picker (campaign roster, Arena teams, saved Tactics teams), the map
// pick, and the LOCKSTEP MATCH between two machines, all drawn in the 240x160 picture by versus_screen.js.
//
//   const V = createVersus(host);       // host: see below. A CONTROLLER (mutable state inside), not a pure reducer: the text entry it embeds is an object.
//   V.press(a) / V.pointer(ev) / V.tick() / V.net(ev) -> effects[]      V.view() -> what versus_screen.js draws      V.state() -> JSON for tests
//
// host = {
//   G,                         campaign_game.js buildCampaignGame(...) (the kit, the quick stage, the story)
//   pages: [{ kind, name, mons: [{ species, moves }] }],   the squads a player can pick from (versus_boot.js reads the saves; RENTAL is always last)
//   rng() -> u32,              the page's crypto random (the host's committed number, the guest's number)
//   romSha,                    the ROM's SHA-256 (both machines must run the same ROM)
//   room, role,                from the address: ?room=CODE (a guest's link) [&host=1 (a host's reload)]
//   resume,                    a saved match record of this room and role (localStorage) or null
//   canShare                   navigator.share exists
// }
//
// EFFECTS (versus_boot.js carries them out): { type: 'exit' } back to the title; { type: 'create' } open a room as host (the code comes back as
// net({ k: 'room', code })); { type: 'join', room }; { type: 'send', msg }; { type: 'copyLink' | 'share' | 'copyCode' }; { type: 'close' } the session;
// { type: 'saveTeams', teams }; { type: 'record', rec } (the match so far, for a rejoin) and { type: 'clearRecord' }.
// NET EVENTS (from versus_boot.js): { k: 'room', code } { k: 'up' } { k: 'down' } { k: 'fail', why } { k: 'msg', msg }.
//
// THE PROTOCOL ({ t: 'lstactics', v: VS_VERSION, k, ... } over lib/netplay.js's session, the Arena's transport):
//   hello   { sim, rom, team, name, role, c?, map?, inMatch?, n?, h? }  both send it when the link comes up; each JUDGES the other's team (versus_rules.js)
//   seedb   { b }          the guest's number, sent after the host's hello (which carried c = SHA-256 of the host's number a)
//   seedr   { a, h }       the host reveals a: seed = mixSeed(a, b); h = sim.hash of the new battle (both must agree before the first command)
//   cmd     { n, c, h }    command number n of the match and the sender's sim.hash after it: the receiver steps the SAME command through the SAME
//                          deterministic sim and compares; a different hash (or an illegal command) stops the match as OUT OF SYNC
//   ack     { n, h }       the receiver's hash after command n: the sender compares too (the hash is exchanged after EVERY command, both ways)
//   sync    { from }       "I am missing commands from `from`": the other resends them
//   resume  { seed, map, teams, names, cmds, h }   the host's whole match, sent to a guest who says hello mid-match (a rejoin by the same link): the
//                          guest replays the command list and must land on h
//   bad     { why }        your team was refused
// Host = side 0 and moves first; guest = side 1. Only the side whose phase it is can make a command, so the two command streams never interleave.
//
// Pure ES module apart from that state: no DOM, no clock, no storage, no network.

import { word } from './words.js';
import { SIM_VERSION } from './sim.js';
import { VS_MAX, VS_VERSION, cleanMon, judgeTeam, mixSeed, sha256hex } from './versus_rules.js';
import { buildVersusStage, versusMaps } from './versus_game.js';
import { createEntrySlot } from '../../pokemonarena/js/textentry.js';

export const MSG_T = 'lstactics';
export const VGEOM = Object.freeze({
  menu: Object.freeze({ x: 64, y: 60, w: 112, pitch: 16 }),
  grid: Object.freeze({ x: 4, y: 28, w: 114, h: 20, pitch: 21, cols: 2, rows: 6 }),
  head: Object.freeze({ x: 8, y: 6, w: 100, h: 14 }),
  save: Object.freeze({ x: 116, y: 6, w: 50, h: 18 }),
  ready: Object.freeze({ x: 172, y: 6, w: 62, h: 18 }),
  maps: Object.freeze({ x: 40, y: 34, w: 160, pitch: 16 }),
  roomRows: Object.freeze({ x: 64, y: 56, w: 112, pitch: 16 }),
  notice: Object.freeze({ x: 160, y: 118, w: 64, pitch: 16 }),
});
const clone = (v) => JSON.parse(JSON.stringify(v));

export function createVersus(host) {
  const G = host.G, pack = G.kit.pack;
  const maps = versusMaps(G);
  const entry = createEntrySlot();
  const S = {
    scene: 'menu', cur: 0, tick: 0, role: null, room: null, pages: (host.pages || []).map((p) => ({ ...p, mons: p.mons.map((m) => cleanMon(pack, m)).filter(Boolean).slice(0, 12) })).filter((p) => p.mons.length),
    page: 0, sel: [], mapIdx: 0, team: null, link: false, helloSent: false, peer: null, a: null, b: null, c: null,
    match: null, hashes: [], notice: null, error: null, copied: null, copiedUntil: 0, viaLink: false,
  };
  let game = null, inner = null;
  const T = () => game.tactics;
  const msg = (k, o = {}) => ({ type: 'send', msg: { t: MSG_T, v: VS_VERSION, k, ...o } });
  const names = () => [word('player1'), word('player2')];
  const meSide = () => (S.role === 'host' ? 0 : 1);

  /* ---- the address: a guest's link joins (after the squad), a reload resumes ---- */
  if (host.room) {
    S.room = String(host.room).toUpperCase(); S.role = host.role === 'host' ? 'host' : 'guest'; S.viaLink = true;
    if (host.resume && host.resume.room === S.room && host.resume.role === S.role) {
      try { startMatch(host.resume.seed, host.resume.map, host.resume.teams, host.resume.cmds); S.team = host.resume.teams[meSide()]; S.scene = 'battle'; } catch (_e) { S.match = null; game = null; inner = null; }
    }
    if (!S.match) { S.scene = 'squad'; S.cur = 0; }
  }
  /** The effects to run when the page comes up with an address (the room, or a rejoin). */
  function boot() {
    if (S.match) return S.role === 'host' ? [{ type: 'create', room: S.room }] : [{ type: 'join', room: S.room }];
    return [];
  }

  /* ---- the match ---- */
  function startMatch(seed, mapIdx, teams, cmds = []) {
    const map = maps[mapIdx];
    if (!map) throw new Error('no map ' + mapIdx);
    game = buildVersusStage(G.kit, { stage: map.load(), teams, names: names(), me: meSide() });
    inner = game.tactics.begin(seed >>> 0, cmds.length ? { seed: seed >>> 0, commands: cmds } : null);
    S.match = { seed: seed >>> 0, map: mapIdx, teams: clone(teams), names: names() };
    S.hashes = [];
    for (let i = 0; i < cmds.length; i++) S.hashes.push(i === cmds.length - 1 ? T().hash(inner) : game.replay(seed, cmds.slice(0, i + 1)).hash);
    S.scene = 'battle'; S.error = null;
  }
  const cmdsOf = () => (inner ? T().commands(inner) : []);
  function record() {
    if (!S.match) return [];
    return [{ type: 'record', rec: { v: 1, room: S.room, role: S.role, seed: S.match.seed, map: S.match.map, teams: S.match.teams, cmds: cmdsOf() } }];
  }
  function desync(n, why) { if (!S.error) S.error = { kind: 'desync', n, why: why || '' }; }
  /** After a local press: every new command is sent with the hash after it. */
  function sendNew() {
    const fx = [], cmds = cmdsOf();
    while (S.hashes.length < cmds.length) {
      const n = S.hashes.length;
      const h = n === cmds.length - 1 ? T().hash(inner) : game.replay(S.match.seed, cmds.slice(0, n + 1)).hash;
      S.hashes.push(h);
      fx.push(msg('cmd', { n, c: cmds[n], h }));
    }
    if (fx.length) fx.push(...record());
    return fx;
  }
  function applyRemote(n, c, h) {
    const fx = [];
    try { inner = T().remote(inner, c).model; } catch (e) { desync(n, 'illegal: ' + (e && e.code ? e.code : e)); return fx; }
    const mine = T().hash(inner);
    S.hashes.push(mine);
    if (h && h !== mine) desync(n, 'hash');
    fx.push(msg('ack', { n, h: mine }), ...record());
    return fx;
  }

  /* ---- net ---- */
  function helloMsg() {
    const o = { sim: SIM_VERSION, rom: host.romSha || '', team: S.team, name: names()[meSide()], role: S.role };
    if (S.role === 'host') {
      if (S.match) Object.assign(o, { inMatch: true, n: cmdsOf().length, h: T().hash(inner) });
      else { if (S.a === null) { S.a = host.rng() >>> 0; S.c = sha256hex('tactics-vs|' + S.a); } Object.assign(o, { c: S.c, map: S.mapIdx }); }
    } else if (S.match) Object.assign(o, { inMatch: true, n: cmdsOf().length });
    return msg('hello', o);
  }
  function fail(lines) { S.notice = { lines, cur: 0 }; S.scene = 'notice'; return [{ type: 'close' }]; }
  function net(ev) {
    const fx = [];
    if (!ev) return fx;
    if (ev.k === 'room') { S.room = ev.code; return fx; }
    if (ev.k === 'up') { S.link = true; S.helloSent = true; fx.push(helloMsg()); return fx; }
    if (ev.k === 'down') { S.link = false; S.helloSent = false; return fx; }
    if (ev.k === 'fail') { if (!S.match) return fail([word('noRoom'), S.room || '']); S.link = false; return fx; }
    if (ev.k !== 'msg') return fx;
    const m = ev.msg;
    if (!m || m.t !== MSG_T || m.v !== VS_VERSION || typeof m.k !== 'string') return fx;
    switch (m.k) {
      case 'hello': {
        if (m.sim !== SIM_VERSION || (host.romSha && m.rom && m.rom !== host.romSha)) return fail([word('refused')]);
        const j = judgeTeam(pack, m.team);
        if (!j.ok) { fx.push(msg('bad', { why: j.why })); return [...fx, ...fail([word('refused')])]; }
        S.peer = { team: clone(m.team), c: m.c || null, map: Number.isInteger(m.map) ? m.map : 0, inMatch: !!m.inMatch };
        if (!S.helloSent) { S.helloSent = true; fx.push(helloMsg()); }
        if (S.role === 'host') {
          if (S.match) fx.push(msg('resume', { seed: S.match.seed, map: S.match.map, teams: S.match.teams, cmds: cmdsOf(), h: T().hash(inner) }));
        } else if (!m.inMatch && !S.match) {
          if (S.b === null) S.b = host.rng() >>> 0;
          fx.push(msg('seedb', { b: S.b }));
        }
        return fx;
      }
      case 'seedb': {
        if (S.role !== 'host' || !S.peer || !Number.isInteger(m.b)) return fx;
        if (!S.match) { S.b = m.b >>> 0; startMatch(mixSeed(S.a, S.b), S.mapIdx, [S.team, S.peer.team]); fx.push(...record()); }
        fx.push(msg('seedr', { a: S.a, h: game.replay(S.match.seed, []).hash }));
        return fx;
      }
      case 'seedr': {
        if (S.role !== 'guest' || !S.peer || S.match) return fx;
        if (sha256hex('tactics-vs|' + (m.a >>> 0)) !== S.peer.c) return fail([word('desync')]);
        startMatch(mixSeed(m.a, S.b), S.peer.map, [S.peer.team, S.team]);
        if (game.replay(S.match.seed, []).hash !== m.h) desync(0, 'start');
        fx.push(...record());
        return fx;
      }
      case 'cmd': {
        if (!S.match || !Number.isInteger(m.n)) return fx;
        const have = cmdsOf().length;
        if (m.n < have) { if (S.hashes[m.n] !== m.h) desync(m.n, 'hash'); return fx; }
        if (m.n > have) { fx.push(msg('sync', { from: have })); return fx; }
        return applyRemote(m.n, m.c, m.h);
      }
      case 'ack': { if (S.match && Number.isInteger(m.n) && S.hashes[m.n] !== undefined && S.hashes[m.n] !== m.h) desync(m.n, 'ack'); return fx; }
      case 'sync': {
        if (!S.match || !Number.isInteger(m.from)) return fx;
        const cmds = cmdsOf();
        for (let n = m.from; n < cmds.length; n++) fx.push(msg('cmd', { n, c: cmds[n], h: S.hashes[n] }));
        return fx;
      }
      case 'resume': {
        if (S.role !== 'guest' || !Array.isArray(m.cmds) || !Array.isArray(m.teams)) return fx;
        for (const t of m.teams) if (!judgeTeam(pack, t).ok) return fail([word('refused')]);
        if (!S.match || S.match.seed !== (m.seed >>> 0)) {
          try { startMatch(m.seed, m.map, m.teams, m.cmds); } catch (e) { return fail([word('desync')]); }
          if (T().hash(inner) !== m.h) desync(m.cmds.length, 'resume');
          S.team = clone(m.teams[1]);
          fx.push(...record());
          return fx;
        }
        const have = cmdsOf().length;
        if (have < m.cmds.length) { for (let n = have; n < m.cmds.length && !S.error; n++) fx.push(...applyRemote(n, m.cmds[n], n === m.cmds.length - 1 ? m.h : null)); }
        else if (have > m.cmds.length) { const cmds = cmdsOf(); for (let n = m.cmds.length; n < have; n++) fx.push(msg('cmd', { n, c: cmds[n], h: S.hashes[n] })); }
        else if (T().hash(inner) !== m.h) desync(have, 'resume');
        return fx;
      }
      case 'bad': return fail([word('refused')]);
      default: return fx;
    }
  }

  /* ---- the squad ---- */
  const pageOf = () => S.pages[S.page] || { mons: [] };
  function squadTeam() { return S.sel.map((i) => clone(pageOf().mons[i])).filter(Boolean).slice(0, VS_MAX); }
  function cyclePage(d) { if (S.pages.length < 2) return; S.page = (S.page + S.pages.length + d) % S.pages.length; S.sel = []; S.cur = 0; }
  function saveTeam() {
    const team = squadTeam();
    if (!team.length) return [];
    const saved = S.pages.filter((p) => p.kind === 'saved');
    const page = { kind: 'saved', name: word('teamNo', { n: saved.length + 1 }), mons: team };
    S.pages.splice(S.pages.findIndex((p) => p.kind === 'rental') >= 0 ? S.pages.findIndex((p) => p.kind === 'rental') : S.pages.length, 0, page);
    const all = S.pages.filter((p) => p.kind === 'saved').map((p) => ({ name: p.name, mons: p.mons }));
    S.page = S.pages.indexOf(page); S.sel = team.map((_, i) => i); S.cur = pageOf().mons.length;
    return [{ type: 'saveTeams', teams: all }];
  }
  function ready() {
    const team = squadTeam();
    if (!team.length || !judgeTeam(pack, team).ok) return [];
    S.team = team;
    if (S.role === 'host') { S.scene = 'map'; S.cur = S.mapIdx; return []; }
    if (S.room) { S.scene = 'connecting'; S.cur = 0; return [{ type: 'join', room: S.room }]; }
    S.scene = 'entry';
    entry.open({ id: 'room', title: word('roomCode'), value: '', max: 8, min: 4, charset: 'code' }, (r) => {
      if (!r.ok) { S.scene = 'squad'; return []; }
      S.room = r.value; S.scene = 'connecting'; S.cur = 0;
      return [{ type: 'join', room: S.room }];
    });
    return [];
  }
  const roomRows = () => [{ id: 'link', label: word('copyLink') }, ...(host.canShare ? [{ id: 'share', label: word('share') }] : []), { id: 'code', label: word('copyCode') }, { id: 'close', label: word('closeRoom') }];
  function leave() { const fx = [{ type: 'close' }]; if (S.match) fx.push({ type: 'clearRecord' }); fx.push({ type: 'exit' }); return fx; }

  /* ---- input ---- */
  function press(a) {
    const ud = a === 'up' ? -1 : a === 'down' ? 1 : 0, lr = a === 'left' ? -1 : a === 'right' ? 1 : 0;
    switch (S.scene) {
      case 'menu': {
        if (ud) { S.cur = (S.cur + 3 + ud) % 3; return []; }
        if (a === 'b') return [{ type: 'exit' }];
        if (a !== 'a' && a !== 'start') return [];
        if (S.cur === 2) return [{ type: 'exit' }];
        S.role = S.cur === 0 ? 'host' : 'guest'; S.room = null; S.scene = 'squad'; S.cur = 0; S.sel = [];
        return [];
      }
      case 'squad': {
        const n = pageOf().mons.length, total = n + 2, Gd = VGEOM.grid;
        if (a === 'l' || a === 'select') { cyclePage(-1); return []; }
        if (a === 'r') { cyclePage(1); return []; }
        if (ud) { S.cur = S.cur >= n ? (ud > 0 ? 0 : S.cur) : S.cur + ud * Gd.cols < 0 ? n + 1 : Math.min(n - 1, S.cur + ud * Gd.cols); return []; }
        if (lr) { S.cur = Math.max(0, Math.min(total - 1, S.cur + lr)); return []; }
        if (a === 'b') { if (S.viaLink) return [{ type: 'exit' }]; S.scene = 'menu'; S.cur = S.role === 'host' ? 0 : 1; return []; }
        if (a === 'start') return ready();
        if (a !== 'a') return [];
        if (S.cur === n) return saveTeam();
        if (S.cur === n + 1) return ready();
        const at = S.sel.indexOf(S.cur);
        if (at >= 0) S.sel.splice(at, 1); else if (S.sel.length < VS_MAX) S.sel.push(S.cur);
        return [];
      }
      case 'map': {
        if (ud) { S.cur = (S.cur + maps.length + ud) % maps.length; return []; }
        if (a === 'b') { S.scene = 'squad'; S.cur = 0; return []; }
        if (a !== 'a' && a !== 'start') return [];
        S.mapIdx = S.cur; S.scene = 'room'; S.cur = 0;
        return [{ type: 'create' }];
      }
      case 'entry': return entry.press(a) || [];
      case 'room': {
        const rows = roomRows();
        if (ud) { S.cur = (S.cur + rows.length + ud) % rows.length; return []; }
        if (a !== 'a') return [];                    // (B never closes a room: the Arena's rule)
        const id = rows[S.cur].id;
        if (id === 'close') { S.scene = 'menu'; S.cur = 0; S.a = null; S.c = null; return [{ type: 'close' }]; }
        if (id === 'link') { S.copied = 'link'; S.copiedUntil = S.tick + 120; return [{ type: 'copyLink' }]; }
        if (id === 'code') { S.copied = 'code'; S.copiedUntil = S.tick + 120; return [{ type: 'copyCode' }]; }
        return [{ type: 'share' }];
      }
      case 'connecting': { if (a === 'a' || a === 'b') { S.scene = 'menu'; S.cur = 1; return [{ type: 'close' }]; } return []; }
      case 'notice': { if (a === 'a' || a === 'b') { const fx = leave(); S.scene = 'menu'; S.notice = null; S.match = null; game = null; inner = null; S.cur = 0; return fx.filter((e) => e.type !== 'exit'); } return []; }
      case 'battle': {
        if (S.error || inner.scene === 'result') { if (a === 'a') { const fx = leave(); reset(); return fx; } return []; }
        inner = T().press(inner, a).model;
        return sendNew();
      }
      default: return [];
    }
  }
  function reset() { S.scene = 'menu'; S.match = null; S.error = null; game = null; inner = null; S.cur = 0; S.a = null; S.b = null; S.c = null; S.peer = null; S.room = null; }
  function hitAt(v, ev) { return (v.hits || []).find((r) => ev.x >= r.x && ev.y >= r.y && ev.x < r.x + r.w && ev.y < r.y + r.h); }
  function pointer(ev) {
    if (!ev || !Number.isFinite(ev.x) || !Number.isFinite(ev.y)) return [];
    if (S.scene === 'entry') return entry.pointer(ev) || [];
    if (S.scene === 'battle' && !S.error && inner.scene !== 'result') { inner = T().pointer(inner, ev).model; return sendNew(); }
    const hit = hitAt(view(), ev);
    if (!hit) return [];
    if (hit.page) { if (ev.kind === 'click') cyclePage(hit.page); return []; }
    if (S.scene !== 'battle') S.cur = hit.i;
    return ev.kind === 'click' ? press('a') : [];
  }
  function tick() {
    S.tick = (S.tick + 1) >>> 0;
    if (S.copied && S.tick >= S.copiedUntil) S.copied = null;
    if (S.scene === 'battle' && inner) inner = T().tick(inner).model;
    return [];
  }

  /* ---- the view ---- */
  function rowsHits(g, n) { return Array.from({ length: n }, (_, i) => ({ i, x: g.x, y: g.y + i * g.pitch, w: g.w, h: g.pitch })); }
  function view() {
    const v = { scene: S.scene, tick: S.tick, link: S.link };
    switch (S.scene) {
      case 'menu': {
        const rows = [{ id: 'create', label: word('createRoom') }, { id: 'join', label: word('joinRoom') }, { id: 'back', label: word('back') }];
        v.header = word('versus'); v.sub = word('lvFifty', { n: 50 });
        v.menu = { rows, cursor: S.cur, ...VGEOM.menu }; v.hits = rowsHits(VGEOM.menu, rows.length);
        return v;
      }
      case 'squad': {
        const p = pageOf(), Gd = VGEOM.grid;
        v.header = p.name || ''; v.pages = S.pages.length;
        v.cells = p.mons.map((m, i) => ({ species: m.species, name: pack.species[m.species].name, level: 50, on: S.sel.indexOf(i) >= 0 }));
        v.grid = Gd; v.cursor = S.cur;
        v.save = { label: word('save'), ...VGEOM.save, on: S.cur === p.mons.length };
        v.ready = { label: word('squadReady', { a: S.sel.length, b: VS_MAX }), ...VGEOM.ready, on: S.cur === p.mons.length + 1 };
        v.hits = [...v.cells.map((_, i) => ({ i, x: Gd.x + (i % Gd.cols) * (Gd.w + 4), y: Gd.y + ((i / Gd.cols) | 0) * Gd.pitch, w: Gd.w, h: Gd.h })),
          { i: p.mons.length, ...VGEOM.save }, { i: p.mons.length + 1, ...VGEOM.ready }, { page: 1, ...VGEOM.head }];
        return v;
      }
      case 'map': {
        v.header = word('pickMap');
        v.menu = { rows: maps.map((m) => ({ id: m.id, label: m.name })), cursor: S.cur, ...VGEOM.maps }; v.hits = rowsHits(VGEOM.maps, maps.length);
        return v;
      }
      case 'entry': v.entry = entry.view(); return v;
      case 'room': {
        const rows = roomRows();
        v.header = word('room'); v.code = S.room || ''; v.status = word('waiting'); v.copied = S.copied;
        v.menu = { rows: rows.map((r) => ({ ...r, label: S.copied && ((S.copied === 'link' && r.id === 'link') || (S.copied === 'code' && r.id === 'code')) ? word('copied') : r.label })), cursor: S.cur, ...VGEOM.roomRows };
        v.hits = rowsHits(VGEOM.roomRows, rows.length);
        return v;
      }
      case 'connecting': {
        v.header = word('room'); v.code = S.room || ''; v.status = word('connecting');
        v.menu = { rows: [{ id: 'back', label: word('back') }], cursor: 0, ...VGEOM.roomRows }; v.hits = rowsHits(VGEOM.roomRows, 1);
        return v;
      }
      case 'notice': {
        v.msg = S.notice.lines.filter(Boolean).slice(0, 2);
        v.menu = { rows: [{ id: 'back', label: word('back') }], cursor: 0, ...VGEOM.notice }; v.hits = rowsHits(VGEOM.notice, 1);
        return v;
      }
      case 'battle': {
        v.inner = T().view(inner);
        if (v.inner.result) v.inner.result.menu = { ...v.inner.result.menu, rows: [{ id: 'title', label: word('toTitle'), disabled: false }], cursor: 0 };
        if (S.error) v.overlay = { lines: [word('desync'), word('desyncAt', { n: S.error.n })], bad: true };
        else if (!S.link && !v.inner.result) v.overlay = { lines: [word('linkLost'), S.role === 'host' ? word('linkWait') : word('linkBack')], bad: false };
        v.mode = v.inner.mode;
        return v;
      }
      default: return v;
    }
  }

  /** A real keyboard's text or key while the room-code entry is open (textentry.js type()). */
  function type(input) { return S.scene === 'entry' ? entry.type(input) || [] : []; }
  const wantsText = () => S.scene === 'entry' && entry.isOpen();

  return {
    press, pointer, tick, net, view, boot, type, wantsText,
    stageScreen: () => (game ? game.screen : null),
    /** JSON for the tests: the scene, the role, the room, the match (seed, commands, hashes), the error. */
    state: () => ({ scene: S.scene, role: S.role, room: S.room, link: S.link, team: S.team, page: S.page, pages: S.pages.map((p) => ({ kind: p.kind, name: p.name, n: p.mons.length })), sel: S.sel.slice(), cur: S.cur,
      match: S.match ? { seed: S.match.seed, map: S.match.map, teams: S.match.teams, cmds: cmdsOf(), hashes: S.hashes.slice(), hash: T().hash(inner), over: inner && inner.sim ? inner.sim.over : null, phase: inner && inner.sim ? inner.sim.phase : null } : null,
      error: S.error, me: S.role ? meSide() : null }),
    model: () => inner,
    tactics: () => (game ? game.tactics : null),
    combat: () => G.kit.combat,
    replayHash: () => (S.match ? game.replay(S.match.seed, cmdsOf()).hash : ''),
    maps,
  };
}
