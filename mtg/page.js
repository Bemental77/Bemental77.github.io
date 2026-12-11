// mtg/page.js - pairing for magic.html: host gets a link, a friend opens it, both engines are joined by WagicNet.
// Pairing/approval/relay are lib/netplay.js (Netplay.Session), used exactly as pokemonarena/js/online.js uses it:
// our frames are type 'lsmtg', sent with session._send() and received by wrapping session._onRoomMsg.
(function () {
  'use strict';
  const q = new URLSearchParams(location.search);
  const transport = q.get('net') === 'local' ? 'local' : 'peerjs';
  const $ = (id) => document.getElementById(id);
  const N = () => window.Netplay;
  const W = window.WagicNet;
  const GAME_KEY = 'Wagic MTG';
  const st = { session: null, role: null, room: null, admitted: false, admittedId: null, engineLoaded: false };
  window.__mtg = st;

  function say(t) { $('status').textContent = t; }
  function show(id, on) { $(id).hidden = !on; }
  function inviteLink(room) { return location.origin + '/magic.html?np=' + encodeURIComponent(room) + '&join=1' + (transport === 'local' ? '&net=local' : ''); }

  function loadEngine() {
    if (st.engineLoaded) return; st.engineLoaded = true;
    const s = document.createElement('script');
    s.src = q.get('fake') === '1' ? '/mtg/fake_engine.js' : '/mtg/wagic.js';
    s.onerror = () => say('The Wagic engine file (/mtg/wagic.js) is not on this site yet. The link to your friend is working.');
    document.body.appendChild(s);
  }

  async function start(role, room) {
    if (st.session) { try { st.session.close(); } catch (_e) { /* ignore */ } }
    st.role = role; st.room = room;
    const session = new (N().Session)({ game: role === 'host' ? GAME_KEY : null, host: role === 'host', code: room, portCount: 2, transport, ui: false });
    st.session = session;
    W._bind(role, (m) => session._send(m));
    W._setState('connecting');
    // the first player to knock is let in; a third is told the game is taken (the Arena's admission(), reduced to what two players need)
    if (role === 'host') {
      session.on('join-request', (req) => {
        if (st.admittedId && st.admittedId !== req.id) { req.deny('this game already has a player'); return; }
        st.admitted = true; st.admittedId = req.id; req.approve();
      });
    }
    const orig = session._onRoomMsg;
    session._onRoomMsg = function (m) {
      if (m && m.t === 'lsmtg') { if (session === st.session) W._rel.receive(m); return true; }
      return orig.apply(this, arguments);
    };
    session.on('status', (e) => {
      if (session !== st.session) return;
      if (e.state === 'connected') { W._setState('connected'); say(role === 'host' ? 'Your friend is in. Starting the game.' : 'Connected to the host. Starting the game.'); show('setup', false); loadEngine(); }
      else if (e.state === 'failed' || e.state === 'closed' || e.state === 'signalling') {
        if (W.state() === 'connected') { W._setState('lost'); say('Connection lost. Waiting for the other player...'); }
        else if (e.state === 'failed') say('Could not connect: ' + (session.lastError || e.detail || 'unknown'));
      }
    });
    session.on('peer-left', () => { if (session === st.session && W.state() === 'connected') { W._setState('lost'); say('The other player left.'); } });
    session.on('kicked', (e) => say((e && e.why) || 'You were removed from the room.'));
    let ok = false;
    try { ok = await session.start(); } catch (e) { session.lastError = String(e && e.message ? e.message : e); }
    if (!ok) { if (W.state() !== 'connected') say('Could not open the room: ' + (session.lastError || 'unknown')); return; }
    if (role === 'host' && W.state() !== 'connected') {                   // shown only after start() resolves
      $('invite').value = inviteLink(room); show('inviteRow', true);
      say('Send this link to your friend. The game starts when they open it.');
      try { history.replaceState(null, '', '/magic.html?np=' + encodeURIComponent(room) + '&host=1' + (transport === 'local' ? '&net=local' : '') + (q.get('fake') === '1' ? '&fake=1' : '')); } catch (_e) { /* ignore */ }
    }
  }

  function hostNew(room) { $('hostBtn').disabled = true; say('Opening your game...'); start('host', room || N().makeCode(5, 'mtg')); }

  function init() {
    $('hostBtn').addEventListener('click', () => hostNew());
    $('copyBtn').addEventListener('click', () => { const i = $('invite'); i.select(); try { navigator.clipboard.writeText(i.value); } catch (_e) { document.execCommand('copy'); } say('Link copied.'); });
    const np = q.get('np');
    if (np && q.get('join') === '1') { show('hostRow', false); say('Joining ' + np + '...'); start('guest', np); }
    else if (np && q.get('host') === '1') hostNew(np);
    // test seams (net=local only): a lossy link, and a fast resend timer
    if (transport === 'local' && q.get('drop')) W._testDrop(parseFloat(q.get('drop')));
    window.__mtgReady = true;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
