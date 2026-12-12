'use strict';
// Backyard Football: START THE ONLINE MATCH WITH NO CLICKS. Replaces the old timed autoPilot (a fixed list of clicks after fixed sleeps, which landed on the wrong screen on a slow phone).
// Every step here is CLOSED-LOOP: it acts, then waits for the game's own answer, and only then goes on (or tries again):
//   * what the game SENT or RECEIVED over the BSO bridge (bso-bridge.js counts every command: Module.bsoStats.cmds, e.g. '>game0:challenge_player' = the game sent it, '<peer0:...' = the opponent's game sent it)
//   * the game's own print-debug lines (the engine runs with --debuglevel=0, see bf.js): 'sending home playbook array' = my play choice was accepted, 'RUNNING-PLAY' = a play is running
//   * what is on screen (js/bf-screens.js reference thumbnails; the play-select screen by the colour of its two bottom strips; the HIKE! sign by looking for a white box)
// The sequence (both players run it; slot 0 is the CALLER, slot 1 the ANSWERER):
//   1. sign in (js/bf-signin.js: the game signs itself in from scummvm.ini)
//   2. hub -> Junior Sports World map -> Easy Streets -> Mountain Aire (the lobby room)   [both]
//   3. caller: pick the opponent's row, press the phone WITH SHIFT HELD (the game's own cheat: with CheatingEnabled=1 in the ini, Shift + the phone makes the call a PRESET-TEAMS call, stadium + 1000; the
//      answering game turns that into preset teams by itself, so nobody drafts) ; answerer: pick up the phone, press PLAY FOOTBALL
//   4. Escape through the JrSN broadcast, press PLAY FOOTBALL on Today's Game
//   5. play select (kickoff, then first down): click the first play on the panel of the team this player coaches (the game drops a click on the other panel); the offense presses HIKE!
// WATCHDOGS: every step says what it is waiting for (bf.auto.waiting, shown by the status line in bf-debug.js, e.g. 'waiting for your friend to get to the lobby (25 s)') and has a time limit. When a limit is passed the flow does NOT sit
//   there for ever: the page reloads into the same friend link by itself (bf.autoRecover in bf.js: once; the second time ONE message with a RETRY button).
//   BFFlow.run(ev, { lobbyName }) ; BFFlow.state (read it in tests) ; bf.auto (the status line in bf-debug.js reads it)
(function (root) {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const T = { over: 0, running: 0, runAt: 0, sendPB: 0, pbAt: 0, kick: 0, esc: 0, btn66: 0, played: 0, recvCh: 0, lines: 0 };
  const F = { T, log: [], phase: '', hikes: 0, selects: 0, sel: [] };
  let hooked = false;
  // the engine's print-debug lines arrive through bf.onEngineText (bf.js); remember the few that tell where the game is
  function hookText() {
    if (hooked) return; hooked = true; const bf = root.bf, prev = bf.onEngineText;
    bf.onEngineText = t => {
      if (prev) { try { prev(t); } catch (e) {} }
      const s = String(t); if (s.charCodeAt(0) !== 68) return; T.lines++; // 'DEBUG: ...'
      if (s.startsWith('DEBUG: RUNNING-PLAY')) { T.running++; T.runAt = Date.now(); }
      else if (s.startsWith('DEBUG: PLAY-OVER')) { if (T.patPending) { T.patPending = 0; T.patOver = (T.patOver || 0) + 1; T.overAt = Date.now(); } else { T.over++; T.overAt = Date.now(); } } // a kick play (type 55: point after / field goal) is not the first snap
      else if (/^DEBUG: sending (home|away) playbook array/.test(s)) { T.sendPB++; T.pbAt = Date.now(); }
      else if (s.startsWith('DEBUG: setting up kickoff')) T.kick++;
      else if (s.startsWith('DEBUG: Hit Esc')) T.esc++;
      else if (s.startsWith('DEBUG: Playing button sound 66')) T.btn66++;
      else if (s.startsWith('DEBUG: play name ')) { T.played++; const m = /type (\d+)/.exec(s); if (m && +m[1] === 55) { T.patPending = 1; T.patAt = Date.now(); } }
      else if (s.startsWith('DEBUG: Received challenge')) T.recvCh++;
    };
  }
  const SHIFT = ['Shift', 'ShiftLeft', 16];

  async function run(ev, o) {
    o = o || {}; const bf = root.bf, B = root.BFScreens; hookText();
    const caller = ev.slot === 0;
    const S = bf.auto = { me: caller ? 'a' : 'b', caller, step: 0, total: 6, done: false, abort: null, log: F.log, t0: Date.now(), label: 'Connecting...', waiting: '', waitTxt: '', waitAt: Date.now(), deadline: 0, stalls: [] };
    const L = t => { F.log.push(((Date.now() - S.t0) / 1000).toFixed(1) + 's ' + t); if (F.log.length > 200) F.log.shift(); try { (bf.blog = bf.blog || []).push('flow ' + t); } catch (e) {} };
    const mark = (i, label, note, waitTxt, limitMs) => { S.step = i; S.label = label; F.phase = note; S.waitTxt = waitTxt || ''; S.waitAt = Date.now(); S.deadline = limitMs ? Date.now() + limitMs : 0; L(note + (waitTxt ? ' [waiting for ' + waitTxt + ', limit ' + Math.round(limitMs / 1000) + ' s]' : '')); };
    const dead = () => !!(S.abort || bf.peerLeft || bf.engineDied || bf.error);
    const C = k => { const c = bf.bridge && bf.bridge.stats && bf.bridge.stats.cmds[k]; return c ? c.n : 0; };
    const scr = () => { try { return B.now().name; } catch (e) { return ''; } };
    const until = async (cond, ms, step = 120) => { const t0 = Date.now(); for (;;) { if (dead()) return false; let v = false; try { v = cond(); } catch (e) {} if (v) return true; if (Date.now() - t0 > ms) return false; await sleep(step); } };
    // a click is a move, a pause (the game reads the mouse once per frame), the press and the release
    const click = async (x, y, hold = 170) => { bf.moveTo(x - 22, y); await sleep(180); bf.moveTo(x, y); await sleep(260); bf.fire('mousedown', 0); await sleep(hold); bf.fire('mouseup', 0); await sleep(60); };
    const fail = why => { if (!S.abort) { S.abort = why; L('STOPPED: ' + why); } };
    // a step took longer than its limit: say so in the log, then let the page start over by itself (see the top of this file)
    const stalled = why => { if (S.abort || S.done) return; S.stalls.push([Math.round((Date.now() - S.t0) / 1000), why]); L('WATCHDOG: stuck on ' + why); fail('stalled: ' + why); try { if (!bf.autoRecover || !bf.autoRecover('the start-up stopped, waiting for ' + why, 'stall')) bf.toast('Start-up stopped: ' + why + '. Press Reload.'); } catch (e) {} };
    const ticker = setInterval(() => {
      if (S.done || S.abort || bf.engineDied) { S.waiting = ''; clearInterval(ticker); return; }
      const secs = Math.floor((Date.now() - S.waitAt) / 5000) * 5; S.waiting = S.waitTxt ? 'waiting for ' + S.waitTxt + (secs >= 5 ? ' (' + secs + ' s)' : '') : '';
      if (S.deadline && Date.now() > S.deadline && !dead()) stalled(S.waitTxt || F.phase);
    }, 500);

    // ---------- 1. sign in ----------
    mark(0, 'Connecting...', 'sign-in', 'the game to sign in', 150000);
    const EXP0 = +(bf.qs.get('exp') || 0); let escOn = !!(EXP0 & 4); (async () => { while (escOn && !dead()) { await sleep(1500); if (!escOn) break; bf.key('keydown', 'Escape', 'Escape', 27); await sleep(40); bf.key('keyup', 'Escape', 'Escape', 27); } })();
    const r = window.BFSignIn ? await BFSignIn.run({ lobbyName: o.lobbyName }) : 'failed'; escOn = false;
    if (r !== 'ok') { fail(r === 'manual' ? 'manual' : 'sign-in'); try { bf.toast(r === 'manual' ? 'Auto sign-in stopped: you are in control.' : 'Auto sign-in did not finish: use Retry in the sign-in bar, or sign in yourself.'); } catch (e) {} return; }
    F.signedAt = Date.now(); L('signed in');

    // ---------- 2. the map: hub -> world -> Easy Streets -> Mountain Aire (the game sends enter_area) ----------
    mark(1, 'Connecting...', 'map', 'the game map to open', 120000);
    { let lastClick = 0, lastScr = '', since = 0, clickedOn = ''; const e0 = C('>game0:enter_area'), t0 = Date.now();
      while (!dead() && C('>game0:enter_area') === e0) {
        const s = scr(), t = Date.now(); if (s !== lastScr) { lastScr = s; since = t; }
        if (t - since > 600 && (s !== clickedOn || t - lastClick > 6500)) { // act on a screen that has stayed for a moment; the same screen again only after 6.5 s (the click did not take), a new screen at once
          if (s === 'jrsn' || (s === '' && window.BFSignIn && BFSignIn.state.hubGuess)) { L('click hub' + (s ? '' : ' (screen not recognised, signed in)')); await click(575, 438); lastClick = Date.now(); clickedOn = s; }
          else if (s === 'world') { L('click Easy Streets'); await click(195, 162); lastClick = Date.now(); clickedOn = s; }
          else if (s === 'easy') { L('click Mountain Aire'); await click(250, 186); lastClick = Date.now(); clickedOn = s; }
        }
        if (t - t0 > 110000) return stalled('the game map to open');
        await sleep(200);
      }
      if (dead()) return; await sleep(700); // the player list of the room (a row click that comes too early is repeated anyway)
    }
    L('in the lobby room'); F.lobbyAt = Date.now();
    // both players are in the room before anybody calls (the bridge lists the opponent at once, so the page has to know)
    mark(2, 'Connecting...', 'waiting for the opponent', 'your friend to get to the lobby', 150000);
    { const ok = await BFSignIn.barrier('lobby', 140000); if (dead()) return; if (!ok) return stalled('your friend to get to the lobby'); L('opponent is in the lobby room'); } // the opponent's GAME is in the lobby room (bridge 'room' message): from here a call can be placed and answered

    // ---------- 3. the call ----------
    if (caller) {
      mark(2, 'Connecting...', 'calling', 'your friend to pick up the phone', 200000);
      for (let attempt = 0; attempt < 5 && !dead() && !C('<peer0:considering_challenge'); attempt++) {
        const gp = C('>game0:get_profile'); // pick the opponent's row (the game asks for his profile)
        for (let k = 0; k < 8 && C('>game0:get_profile') === gp && !dead(); k++) { await click(500, 195); await until(() => C('>game0:get_profile') > gp, 4000); }
        if (C('>game0:get_profile') === gp) continue;
        await sleep(700);
        const ch = C('>game0:challenge_player'), cc = C('<peer0:considering_challenge');
        bf.key('keydown', SHIFT[0], SHIFT[1], SHIFT[2]); // Shift held for the phone press = a preset-teams call
        try { for (let k = 0; k < 5 && C('>game0:challenge_player') === ch && !dead(); k++) { await click(215, 440); await until(() => C('>game0:challenge_player') > ch, 4000); } }
        finally { bf.key('keyup', SHIFT[0], SHIFT[1], SHIFT[2]); }
        if (C('>game0:challenge_player') === ch) continue;
        L('called (attempt ' + (attempt + 1) + ')'); F.calledAt = Date.now();
        await until(() => C('<peer0:considering_challenge') > cc, 45000); // the game gives the answerer 30 s
        if (C('<peer0:considering_challenge') <= cc) L('no answer: calling again');
      }
      if (dead()) return; if (!C('<peer0:considering_challenge')) return fail('call');
      await until(() => C('<peer0:accept_challenge') > 0, 120000);
    } else {
      mark(2, 'Connecting...', 'waiting for the call', 'the call from your friend', 200000);
      let handled = 0, recvSeen = 0;
      for (let attempt = 0; attempt < 5 && !dead() && !C('>game0:accept_challenge'); attempt++) {
        if (!await until(() => C('<peer0:challenge_player') > handled, 600000)) break;
        handled = C('<peer0:challenge_player'); L('call received'); F.ringAt = Date.now();
        { const hs = () => { const h = bf.bridge && bf.bridge.stats && bf.bridge.stats.heldIn; return h ? h.length : 0; }; if (hs()) L('call held until my game is in the lobby room'); await until(() => !hs() && T.recvCh > recvSeen, 20000, 150); recvSeen = T.recvCh; L('call reached my game (' + T.recvCh + ' received)'); } // my game has taken the call (it prints 'Received challenge') before the phone is picked up
        const cc = C('>game0:considering_challenge');
        for (let k = 0; k < 8 && C('>game0:considering_challenge') === cc && !dead(); k++) { await click(215, 440); await until(() => C('>game0:considering_challenge') > cc, 3500); } // pick up the phone
        if (C('>game0:considering_challenge') === cc) continue;
        L('answered'); const ac = C('>game0:accept_challenge');
        await until(() => scr() === 'matchup', 25000, 150); await sleep(500); // PLAY FOOTBALL is on the next screen
        for (let k = 0; k < 10 && C('>game0:accept_challenge') === ac && !dead(); k++) {
          if (C('<peer0:decline_challenge')) break;
          await click(590, 438); await until(() => C('>game0:accept_challenge') > ac, 4000);
        }
      }
      if (dead()) return; if (!C('>game0:accept_challenge')) return fail('answer');
    }
    L('call accepted'); F.acceptAt = Date.now();

    // ---------- 4. Today's Game ----------
    mark(3, 'Starting match...', 'starting', 'the match to start', 150000);
    await until(() => C('>game1:remote_array') > 0 || C('>game1:remote_start_script') > 0, 120000); if (dead()) return;
    L('game packets flowing'); F.dpAt = Date.now();

    // ---------- 5. play select, HIKE ----------
    // The coached side: its bottom strip holds the flip / time out / chat buttons (colourful), the other strip is plain green. The game ignores a click on the other team's panel.
    const strip = x => { const r = B.region(x, 455, 140, 22); return r ? { r: r.r, g: r.g, b: r.b } : null; };
    const plain = c => !!c && c.r < 12 && c.b < 12 && c.g > 105 && c.g < 145, busy = c => !!c && (c.r + c.b) > 100;
    const side = () => { const l = strip(12), r = strip(490); return (plain(l) && busy(r)) ? 'R' : (plain(r) && busy(l)) ? 'L' : ''; };
    const EXP = +(bf.qs.get('exp') || 0); let escSel = 0, lastEsc = 0, lastPF = 0, psSince = 0, psSide = '', gone = 0, episodeSent = 0, lastSel = 0, lastHike = 0, tries = 0, pfClicks = 0, coach = '';
    // the HIKE! sign sits at a fixed spot on the coached side (x 84 left / 556 right, y 81; the same x the play-select clicks use). Used when findHike's black-frame search misses it (the sign can sit on the scoreboard's border): a mostly white 30 x 10 box there.
    const hikeSpot = () => { if (!coach) return null; const gx = coach === 'R' ? 556 : 84, c = B.crop(gx - 15, 76, 30, 10); if (!c) return null; let n = 0; const m = c.rgb.length / 3; for (let i = 0; i < c.rgb.length; i += 3) { const r = c.rgb[i], g = c.rgb[i + 1], b = c.rgb[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mn >= 225 && mx - mn <= 20) n++; } return n / m >= 0.6 ? { x: gx, y: 81, spot: 1 } : null; };
    const t0 = Date.now(); mark(4, 'Starting match...', 'kickoff', 'the kickoff', 420000);
    while (!dead() && Date.now() - t0 < 600000) {
      // the ball was in play: the kickoff is over and the first snap (the HIKE!) has been played to its end (PLAY-OVER twice, counted from the game's own print-debug): the game is theirs from here
      if (T.over >= 2 && F.selects >= 1) break;
      const now = Date.now(), s = scr(), sd = side();
      if (sd) { // ---- a play-select screen
        gone = 0; coach = sd; if (sd !== psSide) { psSide = sd; psSince = now; }
        if ((EXP & 1) && now - psSince > 300 && !escSel && !episodeSent) { escSel = 1; bf.key('keydown', 'Escape', 'Escape', 27); await sleep(40); bf.key('keyup', 'Escape', 'Escape', 27); L('esc at play select'); }
        if (now - psSince > 900 && !episodeSent && now - lastSel > 2500) {
          const pb0 = T.sendPB; if (side() !== sd) { await sleep(150); continue; }
          L('play select (coach ' + (sd === 'R' ? 'right' : 'left') + ')'); await click(sd === 'R' ? 556 : 84, 82); lastSel = Date.now();
          if (await until(() => T.sendPB > pb0, 3500)) { episodeSent = 1; F.selects++; F.sel.push([Math.round((Date.now() - S.t0) / 1000), sd]); tries = 0; L('play chosen'); if (F.selects >= 2) { F.readyAt = F.readyAt || Date.now(); mark(5, 'Starting match...', 'snap', 'the first snap', 300000); } }
          else if (++tries > 12) return fail('play select');
        }
      } else {
        if (++gone >= 3) { psSide = ''; episodeSent = 0; escSel = 0; } // off the play-select screen for a moment: the next one is a new choice
        if (s === 'todays' && !T.btn66) { // Today's Game: Escape skips the broadcast, then PLAY FOOTBALL
          if (now - lastPF > 4200) { await click(590, 438); lastPF = Date.now(); pfClicks++; L('PLAY FOOTBALL'); await sleep(900); if (scr() === 'todays' && !T.btn66) { bf.key('keydown', 'Escape', 'Escape', 27); await sleep(40); bf.key('keyup', 'Escape', 'Escape', 27); } }
        } else if (s === 'todays') { if (now - lastPF > 14000) { await click(590, 438); lastPF = Date.now(); } } // waiting for the other coach's PLAY FOOTBALL
        else if ((!F.selects || ((EXP & 2) && F.selects === 1 && !episodeSent)) && now - lastEsc > 1800) { lastEsc = now; bf.key('keydown', 'Escape', 'Escape', 27); await sleep(40); bf.key('keyup', 'Escape', 'Escape', 27); } // the JrSN broadcast (Escape skips it)
        if (!F.readyAt && F.selects >= 1 && T.over >= 1) { F.readyAt = now; mark(5, 'Starting match...', 'snap', 'the first snap', 300000); }
        if (T.patPending && T.patDone !== T.patAt && now - T.patAt > 2500) { T.patDone = T.patAt; L('kick play (point after / field goal): press 1 starts the kick meter'); await click(320, 240, 120); await sleep(1100); L('kick play: press 2 kicks'); await click(320, 240, 120); } // the kick is human driven in the game scripts (overview.scu:13949-13957): first press starts the meter, second kicks
        if ((F.selects >= 2 || (F.selects >= 1 && T.over >= 1)) && now - lastHike > 2500 && bf.qs.get('hike') !== '0') { // the offense presses HIKE!: a small white sign with a black frame on the right of the field (BFScreens.findHike)
          const hb = B.findHike() || hikeSpot();
          if (hb) { F.hike = hb; L('HIKE at ' + Math.round(hb.x) + ',' + Math.round(hb.y) + (hb.spot ? ' (fixed spot)' : '')); await click(hb.x, hb.y, 200); lastHike = Date.now(); F.hikes++; }
          else if (!F.hikes && !F.noHikeLogged && F.readyAt && now - F.readyAt > 20000) { F.noHikeLogged = 1; L('no HIKE sign found 20 s after the first snap was due (screen ' + (s || 'none') + ', play-select side ' + (sd || 'none') + ', play-overs ' + T.over + ')'); }
        }
      }
      await sleep(250);
    }
    if (dead()) return; if (!(T.over >= 2)) return fail('field');
    F.fieldAt = Date.now(); S.waitTxt = ''; S.waiting = ''; S.deadline = 0; try { bf.recoverReset && bf.recoverReset(); } catch (e) {} S.done = true; S.doneAt = Date.now(); S.step = 6; S.label = 'Match in progress'; L('ball in play: the game is yours');
  }
  root.BFFlow = { run, state: F };
})(window);
