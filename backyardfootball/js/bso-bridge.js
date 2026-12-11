// BSO bridge: replaces the BYOnline TCP lobby server and the DirectPlay ENet session server with
// logic that runs in the page, relaying everything between the two players over a peer session
//   session = { send(obj), onMessage(fn), onClose(fn), close() }   (see backyardsmash/online-core.js)
// Channel 0 = BYOnline lobby protocol (JSON lines the game thinks come from the BSO server)
// Channel 1 = DirectPlay (host/join session + remote_start_script / remote_array game packets)
// Usage:  BSOBridge.attach(Module, session, { slot:0|1, name:'Me', peerName:'Them', log:fn, onGameStarted:fn(j), onGameResults:fn(j), onGameFinished:fn(j), onPeerLeft:fn(), meta:{...}, onPeerMeta:fn(obj), onLogin:fn(j)->{reject,code,reason}|void, onSync:fn(obj) })
//   onGameResults gets the game's own 'game_results' JSON ({cmd, user, fields:[32 ints]}): the real end-of-match numbers (see bf.js for the field meaning).
//   Channel 2 = page-level meta (the player's record) exchanged once when the session opens; the game never sees it.
(function (root) {
  const CHUNK = 3000; // session limit is 4096 JSON chars
  function attach(Module, session, o) {
    o = o || {};
    const slot = o.slot | 0, myId = 1001 + slot, peerId = 1001 + (1 - slot);
    const myName = (o.name || 'Player' + (slot + 1)).slice(0, 14), peerName = (o.peerName || 'Player' + (2 - slot)).slice(0, 14);
    const log = o.log || (() => {});
    const q = [[], []];
    const st = { sent: { lobby: 0, dp: 0 }, recv: { lobby: 0, dp: 0 }, trace: [], cmds: {} }; // cmds['>game0:challenge_player'] = { n, t }: how many times, and when last, each command crossed the bridge (dir '>game' = from my game, '<peer' = from the opponent's game; c = channel) - the page waits for these instead of guessing with timers
    let msgId = 0; const parts = new Map();
    // NEVER hand the engine a lobby 'disconnect' command: this build of the engine (the Prince Rupert fork) answers it with writeVar(747, 0) after the alert, and Backyard Football has only
    // variables 0..599, so the engine dies with "variable (writing) 747 is out of bounds (0,599)" + "program exited (with status: 1)". The real server never sends it to the player who stays.
    const push = (c, obj) => { const t = typeof obj === 'string' ? obj : JSON.stringify(obj); if (c === 0 && /"cmd"\s*:\s*"disconnect"/.test(t)) { st.blocked = (st.blocked | 0) + 1; log('blocked lobby disconnect (would kill the engine)'); return; } q[c].push(t); };
    const trace = (dir, c, s) => { { const m = /"cmd"\s*:\s*"([A-Za-z_]+)"/.exec(s), k = dir + c + ':' + (m ? m[1] : '?'), e = st.cmds[k] || (st.cmds[k] = { n: 0, t: 0 }); e.n++; e.t = Date.now(); } st.trace.push(dir + c + ' ' + s.slice(0, 160)); if (st.trace.length > 400) st.trace.shift(); log(dir + c + ' ' + s.slice(0, 160)); };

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
    const sendMeta = () => { if (o.meta) relay(2, JSON.stringify(Object.assign({ cmd: 'hello' }, o.meta))); };   // sent at attach and again at the game's login / enter_area (the peer may not have attached yet the first time)
    sendMeta();
    // the opponent's session ended (they closed the page, lost the link, or went silent): tell the game's DirectPlay layer the peer dropped and show an empty lobby list, and let the page know.
    // Do NOT push a lobby 'disconnect' (type 901): that kills the engine (see push above).
    session.onClose(() => { st.peerGone = Date.now(); push(1, { cmd: 'peer_drop' }); push(0, { cmd: 'players_list', players: [] }); try { o.onPeerLeft && o.onPeerLeft(); } catch (e) {} });

    // ---- messages arriving from the opponent's game
    function onPeer(c, s) {
      let j; try { j = JSON.parse(s); } catch (e) { return; }
      if (c === 2) { try { if (o.onPeerMeta && j && j.cmd === 'hello') o.onPeerMeta(j); else if (o.onSync && j && j.cmd === 'sync') o.onSync(j); } catch (e) {} return; }
      if (c === 1) { // DirectPlay traffic
        st.recv.dp++;
        if (j.cmd === 'peer_join') push(1, { cmd: 'peer_join', host: '', port: 0 });
        else if (j.cmd === 'end_session') push(1, { cmd: 'peer_drop' });
        else push(1, s); // remote_start_script / remote_array -> straight to the engine
        return;
      }
      st.recv.lobby++;
      switch (j.cmd) { // the "server" would translate these
        case 'challenge_player': push(0, { cmd: 'receive_challenge', user: peerId, stadium: j.stadium, name: peerName }); break;
        case 'receiver_busy': push(0, { cmd: 'receiver_busy' }); break;
        case 'considering_challenge': push(0, { cmd: 'considering_challenge' }); break;
        case 'counter_challenge': push(0, { cmd: 'counter_challenge', stadium: j.stadium }); break;
        case 'decline_challenge': push(0, { cmd: 'decline_challenge', not_responding: 0 }); break;
        case 'challenge_timeout': push(0, { cmd: 'decline_challenge', not_responding: 1 }); break;
        case 'accept_challenge': push(0, { cmd: 'accept_challenge' }); break;
        case 'send_session': push(0, { cmd: 'game_session', session: j.session }); break;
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
        case 'enter_area': case 'get_players': if (j.cmd === 'enter_area') sendMeta(); push(0, { cmd: 'players_list', players: players() }); break;
        case 'locate_player': push(0, { cmd: 'locate_resp', code: 1, areaId: 1, area: 'Online' }); break;
        case 'challenge_player': case 'receiver_busy': case 'considering_challenge': case 'counter_challenge':
        case 'decline_challenge': case 'accept_challenge': case 'challenge_timeout': case 'send_session': case 'send_relay':
          relay(0, s); break;
        case 'game_started': try { o.onGameStarted && o.onGameStarted(j); } catch (e) {} break;
        case 'game_results': try { o.onGameResults && o.onGameResults(j, { myId, peerId }); } catch (e) {} break;
        case 'game_finished': try { o.onGameFinished && o.onGameFinished(j); } catch (e) {} break;
        default: break; // heartbeat, leave_area, set_phone_status, set_icon, disconnect, hello
      }
    };
    const sendSync = tag => relay(2, JSON.stringify({ cmd: 'sync', tag: String(tag) })); // page-level barrier message to the peer (never reaches the game)
    Module.bsoRecv = function (c) { return q[c].length ? q[c].shift() : null; };
    Module.bsoStats = st;
    return { stats: st, myId, peerId, sendSync };
  }
  root.BSOBridge = { attach };
})(typeof window !== 'undefined' ? window : globalThis);
