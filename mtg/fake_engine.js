// Test engine (?fake=1): talks through WagicNet only, as the real engine's socket layer will.
// Each side sends N numbered messages; both record what arrives so a test can prove ordered, complete delivery.
(function () {
  'use strict';
  const W = window.WagicNet, N = +(new URLSearchParams(location.search).get('n') || 200);
  const me = W.role() === 'host' ? 'H' : 'G';
  const got = []; window.__fake = { me, N, got, sent: 0 };
  W.onData = (u) => got.push(new TextDecoder().decode(u));
  { let u; while ((u = W.recv())) got.push(new TextDecoder().decode(u)); }   // anything that arrived before this script did
  let i = 0;
  (function pump() { for (let k = 0; k < 20 && i < N; k++, i++) { W.send(new TextEncoder().encode(me + i)); window.__fake.sent++; } if (i < N) setTimeout(pump, 5); })();
})();
