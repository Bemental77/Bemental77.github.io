'use strict';
// Backyard Football start screen extras: kid roster strip, "Start screen" button (forget the in-game memory + reload), sound-resume hint after a refresh.
(function () {
  const $ = id => document.getElementById(id), bf = window.bf || {};
  // roster: 8 random kid heads from the 14 shipped (art/heads, the game's own 48x48 head icons from the Cards screen)
  const HEADS = [2110, 2111, 2113, 2120, 2123, 2126, 2128, 2130, 2134, 2136, 2137, 2141, 2143, 2147];
  const R = $('roster');
  if (R) for (const n of HEADS.slice().sort(() => Math.random() - .5).slice(0, 8)) { const i = new Image(); i.src = 'art/heads/head48_' + n + '.png'; i.alt = ''; i.width = 48; i.height = 48; i.decoding = 'async'; R.append(i); }

  // Start screen button: forget "I was in a game" for this tab, make sure the game's saves are written, then load the page again with no query (so it lands on the start screen)
  const tg = $('toGate');
  if (tg) tg.onclick = () => {
    try { bf.sess && bf.sess.clear(); } catch (e) {}
    let done = false; const go = () => { if (done) return; done = true; location.replace(location.pathname); };
    try { Promise.resolve(window.BFSave && BFSave.flush && BFSave.flush()).then(go, go); } catch (e) { go(); }
    setTimeout(go, 1500);
  };

  // sound after a refresh: browsers keep the AudioContext suspended until the first tap / key, so say so (the existing pointerdown/keydown listener in bf.js resumes it)
  const hint = document.createElement('div'); hint.id = 'sndhint'; hint.className = 'sndhint'; hint.hidden = true; hint.textContent = 'Tap anywhere or press a key to turn the sound on';
  document.body.appendChild(hint);
  const suspended = () => ((bf.audio && bf.audio.ctxs) || []).some(c => c.ctx.state === 'suspended');
  bf.soundHint = () => { const s = !!bf.started && suspended() && !bf.muted; hint.hidden = !s; return s; };
  setInterval(bf.soundHint, 400);
  const clear = () => setTimeout(() => { try { bf.resumeAudio && bf.resumeAudio(); } catch (e) {} bf.soundHint(); }, 60);
  addEventListener('pointerdown', clear, true); addEventListener('keydown', clear, true); addEventListener('touchend', clear, true);
})();
