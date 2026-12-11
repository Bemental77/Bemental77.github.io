// BSO bridge: replaces the BYOnline TCP lobby server and the DirectPlay ENet session server with
// logic that runs in the page, relaying everything between the two players over a peer session
//   session = { send(obj), onMessage(fn), onClose(fn), close() }   (see backyardsmash/online-core.js)
// Channel 0 = BYOnline lobby protocol (JSON lines the game thinks come from the BSO server)
// Channel 1 = DirectPlay (host/join session + remote_start_script / remote_array game packets)
// Usage:  BSOBridge.attach(Module, session, { slot:0|1, name:'Me', peerName:'Them', log:fn, onGameStarted:fn(j), onGameResults:fn(j), onGameFinished:fn(j), onPeerLeft:fn(), meta:{...}, onPeerMeta:fn(obj), onLogin:fn(j)->{reject,code,reason}|void, onSync:fn(obj) })
//   onGameResults gets the game's own 'game_results' JSON ({cmd, user, fields:[32 ints]}): the real end-of-match numbers (see bf.js for the field meaning).
//   ROOM GATE (why the engine died on a slow phone: 'Local script 2093 is not in room 30!'): the game's lobby command handlers (receive_challenge, accept, decline ... = script 2093 and friends) only exist in the lobby room.
//     Handing one to an engine that is still on the sign-in / hub screens kills it. So (a) every command that comes from the opponent's game is HELD until THIS game has sent enter_area (it is in the lobby room) and is delivered then,
//     in order, stale ones dropped; (b) the opponent's page tells this page every second whether ITS game is in the lobby room (channel 2 'room'); a call / answer that leaves this game is HELD until the opponent is in the room.
//     Module.bsoStats: inLobby, peerRoom (null = not heard yet), heldIn[], heldOut[], seq[] (lobby command timeline), gate{} counters.
//   Channel 2 = page-level meta (the player's record) exchanged once when the session opens; the game never sees it.
(function (root) {
  const CHUNK = 3000; // session limit is 4096 JSON chars
  function attach(Module, session, o) {
    o = o || {};
    const slot = o.slot | 0, myId = 1001 + slot, peerId = 1001 + (1 - slot);
    const myName = (o.name || 'Player' + (slot + 1)).slice(0, 14), peerName = (o.peerName || 'Player' + (2 - slot)).slice(0, 14);
    const log = o.log || (() => {});
    const q = [[], []];
    const st = { sent: { lobby: 0, dp: 0 }, recv: { lobby: 0, dp: 0 }, trace: [], cmds: {}, inLobby: false, lobbyReadyAt: 0, peerRoom: null, peerRoomAt: 0, heldIn: [], heldOut: [], seq: [], gate: { heldIn: 0, deliveredIn: 0, droppedIn: 0, heldOut: 0, releasedOut: 0, droppedOut: 0 }, t0: Date.now() }; // cmds['>game0:challenge_player'] = { n, t }: how many times, and when last, each command crossed the bridge (dir '>game' = from my game, '<peer' = from the opponent's game; c = channel) - the page waits for these instead of guessing with timers
    let msgId = 0; const parts = new Map();
    // NEVER hand the engine a lobby 'disconnect' command: this build of the engine (the Prince Rupert fork) answers it with writeVar(747, 0) after the alert, and Backyard Football has only
    // variables 0..599, so the engine dies with "variable (writing) 747 is out of bounds (0,599)" + "program exited (with status: 1)". The real server never sends it to the player who stays.
    const push = (c, obj) => { const t = typeof obj === 'string' ? obj : JSON.stringify(obj); if (c === 0 && /"cmd"\s*:\s*"disconnect"/.test(t)) { st.blocked = (st.blocked | 0) + 1; log('blocked lobby disconnect (would kill the engine)'); return; } q[c].push(t); };
    const trace = (dir, c, s) => { { const m = /"cmd"\s*:\s*"([A-Za-z_]+)"/.exec(s), k = dir + c + ':' + (m ? m[1] : '?'), e = st.cmds[k] || (st.cmds[k] = { n: 0, t: 0 }); e.n++; e.t = Date.now(); if (c === 0) { st.seq.push([Date.now() - st.t0, dir + ':' + (m ? m[1] : '?')]); if (st.seq.length > 120) st.seq.shift(); } } st.trace.push(dir + c + ' ' + s.slice(0, 160)); if (st.trace.length > 400) st.trace.shift(); log(dir + c + ' ' + s.slice(0, 160)); };

    function relay(c, str) { // reliable ordered; chunked to stay under the session size limit
      const id = ++msgId, n = Math.max(1, Math.ceil(str.length / CHUNK));
      for (let i = 0; i < n; i++) session.send({ bso: 1, c, id, i, n, d: str.slice(i * CHUNK, (i + 1) * CHUNK) });
    }
    session.onMessage(m => {
      if (!m || !m.bso) return;
      let s;
      if (m.n === 1) s = m.d; else {
        let p = parts.get(m.id); if (!p) parts.set(m.id, p = { a: [], got: 0 });
        p.a[m.i] = m.d; if (++p.got < m.n) return; parts.delete(m.id); s = p.a.join('');
      }
      trace('<peer', m.c, s); onPeer(m.c, s);
    });
    const sendRoom = () => relay(2, JSON.stringify({ cmd: 'room', in: st.inLobby ? 1 : 0 }));   // page-level: is MY game in the lobby room (heard by the opponent's page: it holds a call until this is 1)
    const sendMeta = () => { if (o.meta) relay(2, JSON.stringify(Object.assign({ cmd: 'hello', v: 2 }, o.meta))); sendRoom(); };   // sent at attach and again at the game's login / enter_area (the peer may not have attached yet the first time)
    sendMeta();
    // the opponent's session ended (they closed the page, lost the link, or went silent): tell the game's DirectPlay layer the peer dropped and show an empty lobby list, and let the page know.
    // Do NOT push a lobby 'disconnect' (type 901): that kills the engine (see push above).
    session.onClose(() => { st.peerGone = Date.now(); clearInterval(roomTimer); push(1, { cmd: 'peer_drop' }); push(0, { cmd: 'players_list', players: [] }); try { o.onPeerLeft && o.onPeerLeft(); } catch (e) {} });

    // ---- the room gate (see the header)
    const inRoom = () => st.inLobby && Date.now() >= st.lobbyReadyAt;
    const toEngine = obj => { // a lobby command from the opponent's game, for MY engine: only when my engine is in the lobby room
      const c = obj.cmd, g = st.gate;
      if (c === 'decline_challenge') { const i = st.heldIn.findIndex(h => h.obj.cmd === 'receive_challenge'); if (i >= 0) { st.heldIn.splice(i, 1); g.droppedIn++; log('held call withdrawn by the caller before my game was ready: dropped'); return; } }
      if (inRoom() && !st.heldIn.length) { push(0, obj); g.deliveredIn++; return; }
      st.heldIn.push({ t: Date.now(), obj }); g.heldIn++; log('HELD for my game (not in the lobby room yet): ' + c);
    };
    const flushIn = () => { // called every frame from bsoRecv: hand over what was held, as soon as my game is in the lobby room
      if (!st.heldIn.length || !inRoom()) return; const now = Date.now(), items = st.heldIn.splice(0);
      for (const h of items) { const age = now - h.t; if ((h.obj.cmd === 'receive_challenge' && age > 32000) || age > 150000) { st.gate.droppedIn++; log('dropped stale held ' + h.obj.cmd + ' (' + Math.round(age / 1000) + ' s)'); continue; } push(0, h.obj); st.gate.deliveredIn++; log('delivered held ' + h.obj.cmd + ' after ' + Math.round(age / 1000) + ' s'); }
    };
    const peerReady = () => st.peerRoom === true || (st.peerLegacy && !st.peerV2); // an old page (no room messages) cannot be waited for
    const toPeer = (s, cmd) => { // a lobby command from MY game for the opponent's engine: only when the opponent's game is in the lobby room
      if (peerReady() && !st.heldOut.length) { relay(0, s); return; }
      st.heldOut.push({ t: Date.now(), s, cmd }); st.gate.heldOut++; log('HELD for the opponent (not in the lobby room yet): ' + cmd);
    };
    function flushOut() {
      if (!st.heldOut.length) return; const now = Date.now();
      if (peerReady()) { const items = st.heldOut.splice(0); for (const h of items) { if (now - h.t > 90000) { st.gate.droppedOut++; continue; } relay(0, h.s); st.gate.releasedOut++; log('released held ' + h.cmd + ' after ' + Math.round((now - h.t) / 1000) + ' s'); } return; }
      while (st.heldOut.length && now - st.heldOut[0].t > 90000) { const h = st.heldOut.shift(); st.gate.droppedOut++; log('opponent never reached the lobby room: gave up ' + h.cmd); if (h.cmd === 'challenge_player' && st.inLobby) push(0, { cmd: 'decline_challenge', not_responding: 1 }); } // my game shows its own "not answering" message
    }
    const roomTimer = setInterval(() => { try { sendRoom(); flushOut(); } catch (e) {} }, 1000);

    // ---- messages arriving from the opponent's game
    function onPeer(c, s) {
      let j; try { j = JSON.parse(s); } catch (e) { return; }
      if (c === 2) { try {
        if (j && j.cmd === 'hello') { if (j.v >= 2) st.peerV2 = true; else st.peerLegacy = true; if (o.onPeerMeta) o.onPeerMeta(j); }
        else if (j && j.cmd === 'room') { st.peerV2 = true; const was = st.peerRoom; st.peerRoom = !!j.in; st.peerRoomAt = Date.now(); if (st.peerRoom && was !== true) { log('opponent is in the lobby room'); flushOut(); } else if (!st.peerRoom && was === true) log('opponent left the lobby room'); }
        else if (j && j.cmd === 'restart') { st.peerRestart = { at: Date.now(), why: String(j.why || '').slice(0, 200) }; if (o.onPeerRestart) o.onPeerRestart(j); }
        else if (o.onSync && j && j.cmd === 'sync') o.onSync(j);
      } catch (e) {} return; }
      if (c === 1) { // DirectPlay traffic
        st.recv.dp++;
        if (j.cmd === 'peer_join') push(1, { cmd: 'peer_join', host: '', port: 0 });
        else if (j.cmd === 'end_session') push(1, { cmd: 'peer_drop' });
        else push(1, s); // remote_start_script / remote_array -> straight to the engine
        return;
      }
      st.recv.lobby++;
      switch (j.cmd) { // the "server" would translate these
        case 'challenge_player': toEngine({ cmd: 'receive_challenge', user: peerId, stadium: j.stadium, name: peerName }); break;
        case 'receiver_busy': toEngine({ cmd: 'receiver_busy' }); break;
        case 'considering_challenge': toEngine({ cmd: 'considering_challenge' }); break;
        case 'counter_challenge': toEngine({ cmd: 'counter_challenge', stadium: j.stadium }); break;
        case 'decline_challenge': toEngine({ cmd: 'decline_challenge', not_responding: 0 }); break;
        case 'challenge_timeout': toEngine({ cmd: 'decline_challenge', not_responding: 1 }); break;
        case 'accept_challenge': toEngine({ cmd: 'accept_challenge' }); break;
        case 'send_session': toEngine({ cmd: 'game_session', session: j.session }); break;
        case 'send_relay': break;
      }
    }

    const players = () => [[peerName, peerId, 1, 0, 0, 0, 0]];
    // ---- messages leaving the local game
    Module.bsoSend = function (c, s) {
      trace('>game', c, s);
      let j; try { j = JSON.parse(s); } catch (e) { return; }
      if (c === 1) {
        st.sent.dp++;
        switch (j.cmd) {
          case 'host_session': push(1, { cmd: 'host_resp', session: 7, host: '', port: 0 }); break;
          case 'join_session': relay(1, JSON.stringify({ cmd: 'peer_join' })); push(1, { cmd: 'join_resp', host: '', port: 0, host_port: 0 }); break;
          case 'end_session': relay(1, s); break;
          default: relay(1, s);
        }
        return;
      }
      st.sent.lobby++;
      switch (j.cmd) {
        case 'login': { // the game's own sign-in. Fields: user (the coach name, upper case) and pass (the password, upper case). Logged so a wrong name / password can be seen; onLogin may refuse it (the page then retypes)
          log('login user=' + JSON.stringify(j.user) + ' pass=' + JSON.stringify(j.pass)); let v = null; try { v = o.onLogin && o.onLogin(j); } catch (e) {}
          if (v && v.reject) { push(0, { cmd: 'login_resp', error_code: v.code || 1, response: v.reason || 'Wrong coach name or password' }); break; }
          sendMeta(); push(0, { cmd: 'login_resp', error_code: 0, id: myId, response: 'ok' }); break; }
        case 'get_profile': push(0, { cmd: 'profile_info', profile: new Array(64).fill(0) }); break;
        case 'get_population': push(0, { cmd: 'population_resp', area: j.area, population: 2 }); break;
        case 'enter_area': case 'get_players': if (j.cmd === 'enter_area') { st.inLobby = true; st.lobbyReadyAt = Date.now() + 800; st.lobbyAt = Date.now(); sendMeta(); } push(0, { cmd: 'players_list', players: players() }); break; // the room is entered: the opponent's commands may come in (after the game has taken the list)
        case 'leave_area': st.inLobby = false; sendRoom(); break;
        case 'locate_player': push(0, { cmd: 'locate_resp', code: 1, areaId: 1, area: 'Online' }); break;
        case 'challenge_player': case 'receiver_busy': case 'considering_challenge': case 'counter_challenge':
        case 'decline_challenge': case 'accept_challenge': case 'challenge_timeout': case 'send_session': case 'send_relay':
          toPeer(s, j.cmd); break;
        case 'game_started': try { o.onGameStarted && o.onGameStarted(j); } catch (e) {} break;
        case 'game_results': try { o.onGameResults && o.onGameResults(j, { myId, peerId }); } catch (e) {} break;
        case 'game_finished': try { o.onGameFinished && o.onGameFinished(j); } catch (e) {} break;
        default: break; // heartbeat, leave_area, set_phone_status, set_icon, disconnect, hello
      }
    };
    const sendSync = tag => relay(2, JSON.stringify({ cmd: 'sync', tag: String(tag) })); // page-level barrier message to the peer (never reaches the game)
    Module.bsoRecv = function (c) { if (c === 0 && st.heldIn.length) flushIn(); return q[c].length ? q[c].shift() : null; };
    Module.bsoStats = st;
    const sendPage = obj => { try { relay(2, JSON.stringify(obj)); } catch (e) {} }; // any other page-level message (the game never sees it)
    return { stats: st, myId, peerId, sendSync, sendPage, sendRoom };
  }
  root.BSOBridge = { attach };
})(typeof window !== 'undefined' ? window : globalThis);
