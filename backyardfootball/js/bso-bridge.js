// BSO bridge: replaces the BYOnline TCP lobby server and the DirectPlay ENet session server with
// logic that runs in the page, relaying everything between the two players over a peer session
//   session = { send(obj), onMessage(fn), onClose(fn), close() }   (see backyardsmash/online-core.js)
// Channel 0 = BYOnline lobby protocol (JSON lines the game thinks come from the BSO server)
// Channel 1 = DirectPlay (host/join session + remote_start_script / remote_array game packets)
// Usage:  BSOBridge.attach(Module, session, { slot:0|1, name:'Me', peerName:'Them', log:fn })
(function (root) {
  const CHUNK = 3000; // session limit is 4096 JSON chars
  function attach(Module, session, o) {
    o = o || {};
    const slot = o.slot | 0, myId = 1001 + slot, peerId = 1001 + (1 - slot);
    const myName = (o.name || 'Player' + (slot + 1)).slice(0, 14), peerName = (o.peerName || 'Player' + (2 - slot)).slice(0, 14);
    const log = o.log || (() => {});
    const q = [[], []];
    const st = { sent: { lobby: 0, dp: 0 }, recv: { lobby: 0, dp: 0 }, trace: [] };
    let msgId = 0; const parts = new Map();
    const push = (c, obj) => { q[c].push(typeof obj === 'string' ? obj : JSON.stringify(obj)); };
    const trace = (dir, c, s) => { st.trace.push(dir + c + ' ' + s.slice(0, 160)); if (st.trace.length > 400) st.trace.shift(); log(dir + c + ' ' + s.slice(0, 160)); };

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
    session.onClose(() => { push(1, { cmd: 'peer_drop' }); push(0, { cmd: 'disconnect', type: 901, message: 'Your opponent left.' }); });

    // ---- messages arriving from the opponent's game
    function onPeer(c, s) {
      let j; try { j = JSON.parse(s); } catch (e) { return; }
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
        case 'login': push(0, { cmd: 'login_resp', error_code: 0, id: myId, response: 'ok' }); break;
        case 'get_profile': push(0, { cmd: 'profile_info', profile: new Array(64).fill(0) }); break;
        case 'get_population': push(0, { cmd: 'population_resp', area: j.area, population: 2 }); break;
        case 'enter_area': case 'get_players': push(0, { cmd: 'players_list', players: players() }); break;
        case 'locate_player': push(0, { cmd: 'locate_resp', code: 1, areaId: 1, area: 'Online' }); break;
        case 'challenge_player': case 'receiver_busy': case 'considering_challenge': case 'counter_challenge':
        case 'decline_challenge': case 'accept_challenge': case 'challenge_timeout': case 'send_session': case 'send_relay':
          relay(0, s); break;
        default: break; // heartbeat, leave_area, set_phone_status, set_icon, game_results, game_started, game_finished, disconnect, hello
      }
    };
    Module.bsoRecv = function (c) { return q[c].length ? q[c].shift() : null; };
    Module.bsoStats = st;
    return { stats: st, myId, peerId };
  }
  root.BSOBridge = { attach };
})(typeof window !== 'undefined' ? window : globalThis);
