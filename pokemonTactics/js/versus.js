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
//   seedb   { b }          the guest's number, sent after the host's hello (which carried c = SHA-256('tactics-vs|' + a + '|' + s): the host's number a and
//                          a 128-bit secret s, so c cannot be brute-forced back to a). A hello with a DIFFERENT c after b was sent gets a FRESH b (the host
//                          cannot pick a after seeing b).
//   seedr   { a, s, h }    the host reveals a and s: seed = mixSeed(a, b); h = sim.hash of the new battle (both must agree before the first command)
//   cmd     { n, c, h }    command number n of the match and the sender's sim.hash after it: the receiver steps the SAME command through the SAME
//                          deterministic sim and compares; a different hash (or an illegal command) stops the match as OUT OF SYNC
//   ack     { n, h }       the receiver's hash after command n: the sender compares too (the hash is exchanged after EVERY command, both ways)
//   sync    { from }       "I am missing commands from `from`": the other resends them
//   resume  { seed, map, teams, names, cmds, h }   the host's whole match, sent to a guest who says hello mid-match (a rejoin by the same link): the
//                          guest replays the command list and must land on h
//   bad     { why }        your team was refused
//   forfeit {}             the sender gives up the match (the map menu's FORFEIT, confirmed): the other side wins
//   rematch {}             the sender wants another match in the same room with the same squads; when both have asked, the host sends a fresh hello
//                          (a new commitment) and the seed exchange runs again
// A command is applied only in the SENDER's phase (a modified peer cannot end your phase with { t: 'end' }); a resume must carry the match this side
// already has (seed, map and both squads), or, with none, this side's own squad; every number from the peer is range-checked.
// Host = side 0 and moves first; guest = side 1. Only the side whose phase it is can make a command, so the two command streams never interleave.
//
// Pure ES module apart from that state: no DOM, no clock, no storage, no network.

import { word } from './words.js';
import { RULES_VERSION, RULE_FEATURES, featKey } from './sim.js';   // [rules:features] the hello's `feat` = featKey(RULE_FEATURES): a peer on other features is refused   // [genre:versus] the handshake's `sim` is the combat RULES version (2: terrain), so a build of rules 1 refuses it and is refused   // [catch] 'catch' is in the key; a match has no bag, so no THROW and no ITEM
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
    salt: null, ended: null, resCur: 0, confirm: null, wantRematch: false, peerRematch: false,
  };
  const HEAD = () => pageOf().mons.length + 2;          // the squad header's cursor stop (LEFT / RIGHT change the page there)
  const CMD_T = new Set(['move', 'cancel', 'fight', 'wait', 'end', 'rescue', 'drop' /* [cx:versus] rule feature 'rescue' (both peers play the same features) */]);
  const CMD_K = new Set(['t', 'unit', 'to', 'move', 'target', 'face' /* [fh:versus] WAIT's facing (sim.js) */]);
  const smallInt = (v) => Number.isInteger(v) && v >= 0 && v < 65536;
  /** A command from the peer has the shape of a sim.js command (the sim then judges whether it is legal). */
  function cmdShape(c) {
    if (!c || typeof c !== 'object' || Array.isArray(c) || !CMD_T.has(c.t)) return false;
    for (const k of Object.keys(c)) if (!CMD_K.has(k)) return false;
    if (c.unit !== undefined && !(typeof c.unit === 'string' && c.unit.length <= 8)) return false;
    for (const k of ['to', 'move', 'target']) if (c[k] !== undefined && !smallInt(c[k])) return false;
    if (c.face !== undefined && !(c.t === 'wait' && Number.isInteger(c.face) && c.face >= 0 && c.face < 4)) return false;   // [fh:versus]
    return true;
  }
  const sameJson = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const mapOk = (i) => Number.isInteger(i) && i >= 0 && i < maps.length;
  const over = () => !!S.ended || !!(inner && inner.scene === 'result');
  const commitOf = (a, salt) => sha256hex('tactics-vs|' + (a >>> 0) + '|' + salt);
  const hex8 = (v) => (v >>> 0).toString(16).padStart(8, '0');
  let game = null, inner = null;
  const T = () => game.tactics;
  const msg = (k, o = {}) => ({ type: 'send', msg: { t: MSG_T, v: VS_VERSION, k, ...o } });
  const names = () => [word('player1'), word('player2')];
  const meSide = () => (S.role === 'host' ? 0 : 1);

  /* ---- the seat token (F170): the guest's random token, sent in every hello and kept in both records; once a match has a token, a hello with
   *      another one is refused ('bad', why 'seat') and cannot take the guest's seat (a stranger with the room code cannot replace the player) ---- */
  const TOK_RE = /^[0-9a-f]{16}$/;
  S.tok = null;
  const newTok = () => hex8(host.rng()) + hex8(host.rng());
  /* ---- equal squads (F104): a match starts with both squads cut to the smaller one's size (each side keeps its first members, in its order) ---- */
  //      ... and when the two differed, the battle opens with a note saying so (S.even: both counts; the first key or tap closes it and still acts), never a silent cut
  const equalTeams = (teams) => {
    const k = Math.min(teams[0].length, teams[1].length);
    S.even = teams[0].length !== teams[1].length ? { n: k, a: teams[0].length, b: teams[1].length } : null;
    return [teams[0].slice(0, k), teams[1].slice(0, k)];
  };
  /* ---- the address: a guest's link joins (after the squad), a reload resumes ---- */
  if (host.room) {
    S.room = String(host.room).toUpperCase(); S.role = host.role === 'host' ? 'host' : 'guest'; S.viaLink = true;
    if (host.resume && host.resume.room === S.room && host.resume.role === S.role && host.resume.rules === RULES_VERSION /* [genre:versus] a match saved under other rules does not replay */ && (host.resume.feat || '') === featKey(RULE_FEATURES) /* [rules:features] */) {
      try { startMatch(host.resume.seed, host.resume.map, host.resume.teams, host.resume.cmds); S.team = host.resume.teams[meSide()]; S.scene = 'battle'; } catch (_e) { S.match = null; game = null; inner = null; }
      const t = typeof host.resume.tok === 'string' && TOK_RE.test(host.resume.tok) ? host.resume.tok : null;
      if (S.match) { if (S.role === 'host') S.match.tok = t; else S.tok = t; }
    }
    if (S.role === 'guest' && !S.tok) S.tok = newTok();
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
    S.match = { seed: seed >>> 0, map: mapIdx, teams: clone(teams), names: names(), tok: S.role === 'host' && S.peer && S.peer.tok ? S.peer.tok : null };
    S.hashes = [];
    for (let i = 0; i < cmds.length; i++) S.hashes.push(i === cmds.length - 1 ? T().hash(inner) : game.replay(seed, cmds.slice(0, i + 1)).hash);
    S.scene = 'battle'; S.error = null;
  }
  const cmdsOf = () => (inner ? T().commands(inner) : []);
  function record() {
    if (!S.match) return [];
    return [{ type: 'record', rec: { v: 1, rules: RULES_VERSION /* [genre:versus] */, feat: featKey(RULE_FEATURES) /* [rules:features] */, room: S.room, role: S.role, seed: S.match.seed, map: S.match.map, teams: S.match.teams, cmds: cmdsOf(), tok: (S.role === 'host' ? S.match.tok : S.tok) || null } }];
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
    if (S.ended) return fx;
    if (!cmdShape(c)) { desync(n, 'illegal: shape'); return fx; }
    if (!inner.sim || inner.sim.over || inner.sim.phase !== 1 - meSide()) { desync(n, 'illegal: not-your-phase'); return fx; }
    try { inner = T().remote(inner, c).model; } catch (e) { desync(n, 'illegal: ' + (e && e.code ? e.code : e)); return fx; }
    const mine = T().hash(inner);
    S.hashes.push(mine);
    if (h && h !== mine) desync(n, 'hash');
    fx.push(msg('ack', { n, h: mine }), ...record());
    return fx;
  }

  /* ---- net ---- */
  function helloMsg() {
    const o = { sim: RULES_VERSION /* [genre:versus] */, feat: featKey(RULE_FEATURES) /* [rules:features] */, rom: host.romSha || '', team: S.team, name: names()[meSide()], role: S.role };
    if (S.role === 'host') {
      if (S.match) Object.assign(o, { inMatch: true, n: cmdsOf().length, h: T().hash(inner) });
      else {
        if (S.a === null) { S.a = host.rng() >>> 0; S.salt = hex8(host.rng()) + hex8(host.rng()) + hex8(host.rng()) + hex8(host.rng()); S.c = commitOf(S.a, S.salt); }
        Object.assign(o, { c: S.c, map: S.mapIdx });
      }
    } else if (S.match) Object.assign(o, { inMatch: true, n: cmdsOf().length });
    if (S.role === 'guest') { if (!S.tok) S.tok = newTok(); o.tok = S.tok; }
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
    try { if (JSON.stringify(m).length > 256 * 1024) return fx; } catch (_e) { return fx; }
    switch (m.k) {
      case 'hello': {
        if (m.sim !== RULES_VERSION /* [genre:versus] */ || (typeof m.feat === 'string' ? m.feat : '') !== featKey(RULE_FEATURES) /* [rules:features] */) return fail([word('refusedRules'), word('refusedRules2')]);   // (the rule set, not the team)
        if (host.romSha && m.rom && m.rom !== host.romSha) return fail([word('refusedRom')]);
        const j = judgeTeam(pack, m.team);
        if (!j.ok) { fx.push(msg('bad', { why: j.why })); return [...fx, ...fail([word('refused')])]; }
        if (m.map !== undefined && !mapOk(m.map)) return fail([word('refused')]);
        const c = typeof m.c === 'string' && /^[0-9a-f]{64}$/.test(m.c) ? m.c : null;
        const tok = typeof m.tok === 'string' && TOK_RE.test(m.tok) ? m.tok : null;
        // (F170) the guest's seat: a match that has a token takes a hello only with that token; the seated guest is not replaced
        if (S.role === 'host' && S.match && S.match.tok && tok !== S.match.tok) { fx.push(msg('bad', { why: 'seat', to: tok || '' })); return fx; }
        if (S.role === 'host' && S.match && !S.match.tok && tok) { S.match.tok = tok; fx.push(...record()); }
        // a NEW commitment after this guest already sent its number: a fresh number (the host committed to c before it could see it)
        if (S.role === 'guest' && !S.match && S.b !== null && S.peer && S.peer.c && c && c !== S.peer.c) S.b = null;
        S.peer = { team: clone(m.team), c, map: Number.isInteger(m.map) ? m.map : 0, inMatch: !!m.inMatch, tok };
        if (!S.helloSent) { S.helloSent = true; fx.push(helloMsg()); }
        if (S.role === 'host') {
          if (S.match) fx.push(msg('resume', { seed: S.match.seed, map: S.match.map, teams: S.match.teams, cmds: cmdsOf(), h: T().hash(inner) }));
        } else if (!m.inMatch && !S.match && c) {
          if (S.b === null) S.b = host.rng() >>> 0;
          fx.push(msg('seedb', { b: S.b }));
        }
        return fx;
      }
      case 'seedb': {
        if (S.role !== 'host' || !S.peer || !Number.isInteger(m.b)) return fx;
        if (S.a === null) return fx;
        if (!S.match) { S.b = m.b >>> 0; startMatch(mixSeed(S.a, S.b), S.mapIdx, equalTeams([S.team, S.peer.team])); fx.push(...record()); }
        fx.push(msg('seedr', { a: S.a, s: S.salt, h: game.replay(S.match.seed, []).hash }));
        return fx;
      }
      case 'seedr': {
        if (S.role !== 'guest' || !S.peer || S.match || S.b === null) return fx;
        if (!Number.isInteger(m.a) || typeof m.s !== 'string' || !/^[0-9a-f]{32}$/.test(m.s) || commitOf(m.a, m.s) !== S.peer.c) return fail([word('desync')]);
        try { startMatch(mixSeed(m.a, S.b), S.peer.map, equalTeams([S.peer.team, S.team])); } catch (_e) { return fail([word('desync')]); }
        if (game.replay(S.match.seed, []).hash !== m.h) desync(0, 'start');
        fx.push(...record());
        return fx;
      }
      case 'cmd': {
        if (!S.match || !smallInt(m.n) || S.ended) return fx;
        const have = cmdsOf().length;
        if (m.n < have) { if (S.hashes[m.n] !== m.h) desync(m.n, 'hash'); return fx; }
        if (m.n > have) { fx.push(msg('sync', { from: have })); return fx; }
        return applyRemote(m.n, m.c, m.h);
      }
      case 'ack': { if (S.match && Number.isInteger(m.n) && S.hashes[m.n] !== undefined && S.hashes[m.n] !== m.h) desync(m.n, 'ack'); return fx; }
      case 'sync': {
        if (!S.match || !Number.isInteger(m.from) || m.from < 0 || m.from > cmdsOf().length) return fx;
        const cmds = cmdsOf();
        for (let n = m.from; n < cmds.length; n++) fx.push(msg('cmd', { n, c: cmds[n], h: S.hashes[n] }));
        return fx;
      }
      case 'resume': {
        if (S.role !== 'guest' || !Array.isArray(m.cmds) || !Array.isArray(m.teams) || m.teams.length !== 2 || !Number.isInteger(m.seed) || !mapOk(m.map)) return fx;
        if (m.cmds.length > 20000 || !m.cmds.every(cmdShape)) return fail([word('desync')]);
        for (const t of m.teams) if (!judgeTeam(pack, t).ok) return fail([word('refused')]);
        if (S.match) {
          // a rejoin carries THIS match: the same seed, map and squads (a resume cannot swap the match or this side's squad)
          if (S.match.seed !== (m.seed >>> 0) || S.match.map !== m.map || !sameJson(S.match.teams, m.teams)) { desync(cmdsOf().length, 'resume'); return fx; }
        } else {
          // (F104) the squads are equal in size, and this side's is its own squad's first members
          if (m.teams[0].length !== m.teams[1].length || (S.team && !sameJson(S.team.slice(0, m.teams[1].length), m.teams[1]))) return fail([word('refused')]);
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
      case 'bad': {
        if (m.why === 'seat' && m.to !== (S.tok || '')) return fx;        // a refusal addressed to another seat token (a room may relay to everyone)
        return fail([word('refused')]);
      }
      case 'forfeit': {
        if (!S.match || over() || S.error) return fx;
        S.ended = { winner: meSide(), loser: 1 - meSide() }; S.confirm = null; S.resCur = 0;
        fx.push({ type: 'clearRecord' });
        return fx;
      }
      case 'rematch': {
        if (!S.match || !over() || S.error) return fx;
        S.peerRematch = true;
        if (S.wantRematch) fx.push(...doRematch());
        return fx;
      }
      default: return fx;
    }
  }

  /* ---- the squad ---- */
  const pageOf = () => S.pages[S.page] || { mons: [] };
  // the picks are { p, i } (page, index): a squad can mix pages (an Arena Pokemon and a rental); changing the page keeps them
  const picked = (p, i) => S.sel.findIndex((x) => x.p === p && x.i === i);
  function squadTeam() { return S.sel.map((x) => (S.pages[x.p] ? clone(S.pages[x.p].mons[x.i]) : null)).filter(Boolean).slice(0, VS_MAX); }
  function cyclePage(d, onHead) { if (S.pages.length < 2) return; S.page = (S.page + S.pages.length + d) % S.pages.length; S.cur = onHead ? HEAD() : 0; }
  function saveTeam() {
    const team = squadTeam();
    if (!team.length) return [];
    const saved = S.pages.filter((p) => p.kind === 'saved');
    const page = { kind: 'saved', name: word('teamNo', { n: saved.length + 1 }), mons: team };
    S.pages.splice(S.pages.findIndex((p) => p.kind === 'rental') >= 0 ? S.pages.findIndex((p) => p.kind === 'rental') : S.pages.length, 0, page);
    const all = S.pages.filter((p) => p.kind === 'saved').map((p) => ({ name: p.name, mons: p.mons }));
    S.page = S.pages.indexOf(page); S.sel = team.map((_, i) => ({ p: S.page, i })); S.cur = pageOf().mons.length;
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
  /* ---- the end of a match: REMATCH (same room, same squads, a new seed exchange) or TITLE; FORFEIT ---- */
  function askRematch() {
    if (S.wantRematch) return [];
    S.wantRematch = true;
    const fx = [msg('rematch')];
    if (S.peerRematch) fx.push(...doRematch());
    return fx;
  }
  function doRematch() {
    const keepMap = S.match ? S.match.map : S.mapIdx;
    S.match = null; game = null; inner = null; S.hashes = []; S.ended = null; S.error = null; S.confirm = null; S.resCur = 0;
    S.wantRematch = false; S.peerRematch = false; S.a = null; S.b = null; S.c = null; S.salt = null;
    if (S.peer) S.peer.c = null;
    S.scene = 'connecting'; S.cur = 0;
    const fx = [{ type: 'clearRecord' }];
    if (S.role === 'host') { S.mapIdx = keepMap; fx.push(helloMsg()); }   // a fresh commitment: the guest answers with a fresh number
    return fx;
  }
  function forfeit() {
    S.confirm = null;
    if (!S.match || over() || S.error) return [];
    S.ended = { winner: 1 - meSide(), loser: meSide() }; S.resCur = 0;
    return [msg('forfeit'), { type: 'clearRecord' }];
  }
  function endRows() { return [{ id: 'rematch', label: word(S.wantRematch ? 'rematchWait' : 'rematch'), disabled: false }, { id: 'title', label: word('toTitle'), disabled: false }]; }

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
        const n = pageOf().mons.length, total = n + 2, Gd = VGEOM.grid, head = n + 2;
        if (a === 'l' || a === 'select') { cyclePage(-1, S.cur === head); return []; }
        if (a === 'r') { cyclePage(1, S.cur === head); return []; }
        // the header is a cursor stop (UP from the top row): LEFT / RIGHT / A there change the page
        if (S.cur === head) {
          if (ud) { S.cur = ud > 0 ? 0 : n + 1; return []; }
          if (lr) { cyclePage(lr, true); return []; }
          if (a === 'a') { cyclePage(1, true); return []; }
        } else {
          if (ud) { S.cur = S.cur >= n ? (ud > 0 ? 0 : head) : S.cur + ud * Gd.cols < 0 ? head : Math.min(n - 1, S.cur + ud * Gd.cols); return []; }
          if (lr) { S.cur = Math.max(0, Math.min(total - 1, S.cur + lr)); return []; }
        }
        if (a === 'b') { if (S.viaLink) return [{ type: 'exit' }]; S.scene = 'menu'; S.cur = S.role === 'host' ? 0 : 1; return []; }
        if (a === 'start') return ready();
        if (a !== 'a') return [];
        if (S.cur === n) return saveTeam();
        if (S.cur === n + 1) return ready();
        const at = picked(S.page, S.cur);
        if (at >= 0) S.sel.splice(at, 1); else if (S.sel.length < VS_MAX) S.sel.push({ p: S.page, i: S.cur });
        return [];
      }
      case 'map': {
        if (ud) { S.cur = (S.cur + maps.length + ud) % maps.length; return []; }
        if (a === 'b') { S.scene = 'squad'; S.cur = 0; return []; }
        if (a !== 'a' && a !== 'start') return [];
        S.mapIdx = S.cur; S.scene = 'room'; S.cur = 0;
        // a host's reload (?room=CODE&host=1) opens THE SAME room again, so the link already given to the friend still works
        return [S.viaLink && S.room ? { type: 'create', room: S.room } : { type: 'create' }];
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
        if (S.error) { if (a === 'a') { const fx = leave(); reset(); return fx; } return []; }
        S.even = null;                                   // (F104) the squads-evened note: the first key closes it (and still acts: the note eats no input)
        if (over()) {
          if (ud) { S.resCur = (S.resCur + 1) % 2; return []; }
          if (a !== 'a') return [];
          if (endRows()[S.resCur].id === 'rematch') return askRematch();
          const fx = leave(); reset(); return fx;
        }
        if (S.confirm !== null) {                       // FORFEIT THE MATCH? YES / NO
          if (ud) { S.confirm = 1 - S.confirm; return []; }
          if (a === 'a') return S.confirm === 0 ? forfeit() : ((S.confirm = null), []);
          if (a === 'b') S.confirm = null;
          return [];
        }
        // START while the other player moves (or the link is lost): the same FORFEIT question the map menu asks on your own turn
        if (a === 'start' && inner.sim && inner.sim.phase !== meSide()) { S.confirm = 1; return []; }
        const r = T().press(inner, a); inner = r.model;
        if (r.effects.some((e) => e.type === 'forfeit')) S.confirm = 1;
        return sendNew();
      }
      default: return [];
    }
  }
  function reset() {
    S.scene = 'menu'; S.match = null; S.error = null; game = null; inner = null; S.cur = 0; S.a = null; S.b = null; S.c = null; S.salt = null; S.peer = null; S.room = null;
    S.ended = null; S.confirm = null; S.resCur = 0; S.wantRematch = false; S.peerRematch = false; S.even = null;
  }
  function hitAt(v, ev) { return (v.hits || []).find((r) => ev.x >= r.x && ev.y >= r.y && ev.x < r.x + r.w && ev.y < r.y + r.h); }
  function pointer(ev) {
    if (!ev || !Number.isFinite(ev.x) || !Number.isFinite(ev.y)) return [];
    if (S.scene === 'entry') return entry.pointer(ev) || [];
    if (S.scene === 'battle' && S.even && ev.kind === 'click') S.even = null;   // (F104) a tap closes the squads-evened note (and still acts)
    if (S.scene === 'battle' && !S.error && !over() && S.confirm === null) {
      const r = T().pointer(inner, ev); inner = r.model;
      if (r.effects.some((e) => e.type === 'forfeit')) S.confirm = 1;
      return sendNew();
    }
    const hit = hitAt(view(), ev);
    if (!hit) return [];
    if (hit.page) { if (ev.kind === 'click') cyclePage(hit.page, S.cur === HEAD()); return []; }
    if (S.scene !== 'battle') S.cur = hit.i;
    else if (S.confirm !== null) S.confirm = hit.i;
    else if (over()) S.resCur = hit.i;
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
        v.cells = p.mons.map((m, i) => ({ species: m.species, name: pack.species[m.species].name, level: 50, on: picked(S.page, i) >= 0 }));
        v.grid = Gd; v.cursor = S.cur; v.headOn = S.cur === p.mons.length + 2;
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
        const rows = endRows(), RG = T().GEOM.resultMenu;
        if (v.inner.result) { v.inner.result.menu = { ...v.inner.result.menu, rows, cursor: S.resCur }; v.hits = rowsHits(RG, rows.length); }
        if (S.error) v.overlay = { lines: [word('desync'), word('desyncAt', { n: S.error.n })], bad: true };
        else if (S.ended) {
          delete v.inner.turnTag; delete v.inner.cursor;   // the match is over: no 'whose turn' box, no cursor
          v.overlay = { lines: [word('vsForfeited', { n: S.ended.loser + 1 }), word('vsWinner', { n: S.ended.winner + 1 })], bad: false, menu: { rows, cursor: S.resCur, ...VGEOM.notice } };
          v.hits = rowsHits(VGEOM.notice, rows.length);
        } else if (S.confirm !== null) {
          const yn = [{ id: 'yes', label: word('yes') }, { id: 'no', label: word('no') }];
          v.overlay = { lines: [word('vsForfeitAsk')], bad: false, menu: { rows: yn, cursor: S.confirm, ...VGEOM.notice } };
          v.hits = rowsHits(VGEOM.notice, 2);
        } else if (S.even && !v.inner.result) v.overlay = { lines: [word('vsEven', { n: S.even.n }), word('vsEvenWhy', { a: S.even.a, b: S.even.b })], bad: false };   // (F104)
        else if (!S.link && !v.inner.result) v.overlay = { lines: [word('linkLost'), S.role === 'host' ? word('linkWait') : word('linkBack')], bad: false };
        if (v.inner.result && S.peerRematch && !S.wantRematch && !S.error) v.inner.result.lines = [word('rematchAsked', { n: 2 - meSide() })];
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
    state: () => ({ scene: S.scene, role: S.role, room: S.room, link: S.link, team: S.team, page: S.page, pages: S.pages.map((p) => ({ kind: p.kind, name: p.name, n: p.mons.length })),
      sel: S.sel.filter((x) => x.p === S.page).map((x) => x.i), picks: S.sel.map((x) => [x.p, x.i]), cur: S.cur, ended: S.ended, confirm: S.confirm, rematch: { me: S.wantRematch, peer: S.peerRematch },
      match: S.match ? { seed: S.match.seed, map: S.match.map, teams: S.match.teams, cmds: cmdsOf(), hashes: S.hashes.slice(), hash: T().hash(inner), over: inner && inner.sim ? inner.sim.over : null, phase: inner && inner.sim ? inner.sim.phase : null, tok: S.match.tok || null } : null,
      error: S.error, me: S.role ? meSide() : null, tok: S.tok }),
    model: () => inner,
    tactics: () => (game ? game.tactics : null),
    combat: () => G.kit.combat,
    replayHash: () => (S.match ? game.replay(S.match.seed, cmdsOf()).hash : ''),
    maps,
  };
}
