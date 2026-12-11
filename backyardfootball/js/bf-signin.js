'use strict';
// Backyard Football: the real game's ONLINE SIGN-IN, done for the player from their PROFILE.
// The game's own sign-in screen (JrSN) wants a coach name and a password. The Football page used to type a fixed name plus the literal 'pw' at fixed coordinates after
// fixed sleeps. On a slow phone a click landed too early, so 'pw' went into the coach name (or a click hit a screen that was not there yet and the game threw a script
// error into its debugger console). Now:
//   * the coach name and password come from the active PROFILE (backyardsmash/profiles.js onlineCreds(0): the profile's online coach name and its generated password);
//     with no onlineCreds, from the active profile's own fields; with nothing at all, from the lobby name and a stable generated password kept in this browser
//   * every step WAITS for the screen it needs (bf-screens.js looks at the game's canvas); Escape is pressed only while the screen is unknown (the intro)
//   * the CONNECT button of the game only lights up when both the name and the password are filled in, so a password typed into the wrong field is seen BEFORE connecting
//   * the game's login message is read back at the bridge ('login': user, pass) and compared with what was meant; a wrong one is refused (the game shows its own sign-in
//     error) and typed again; the result is shown as 'Signed in as NAME'
//   * a status bar with 'I will sign in myself' (stops everything; shows the name and password to type on the game's keyboard) and 'Retry'
//   BFSignIn.run({ lobbyName }) -> Promise<'ok'|'manual'|'failed'>   (called by autoPilot in bf.js)
//   BFSignIn.onLogin(j) / BFSignIn.onSync(m)    (called by the bridge)
//   BFSignIn.barrier(tag, ms)                   (waits until the opponent's page reached the same point)
//   BFSignIn.state                              (read it in tests)
(function (root) {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const PW_KEY = 'bf_signin_pw::';
  const coachOf = s => (String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'coach').slice(0, 8);
  const S = { phase: 'idle', creds: null, expect: null, attempt: 0, maxAttempts: 4, loginSeen: null, loginOK: false, manual: false, cancel: false, restart: false, steps: [], peerSync: {}, esc: 0, mismatches: 0, note: '' };
  let barEl = null, stEl = null, runId = 0, loggedIn = false; // loggedIn: the game's login was accepted on this page; after that no sign-in step ever runs again (no Escape, no clicks) unless Retry is pressed

  // ---------- who signs in ----------
  async function resolveCreds(lobbyName) {
    try {
      const m = await import('../../backyardsmash/profiles.js'); const P = m.profiles || m.default;
      if (P && typeof P.onlineCreds === 'function') {
        const c = P.onlineCreds(0);
        if (c && c.coach && c.pw) return { coach: String(c.coach), pw: String(c.pw), name: String(c.name || c.coach), source: c.guest ? 'the Guest profile' : 'profile ' + (c.name || c.coach), profile: true };
      } else if (P && typeof P.activeProfile === 'function') { // an older profile store without onlineCreds: its own coach name / password fields if it has them
        const a = P.activeProfile(0), o = a && (a.online || a.onlineCreds || {});
        const nm = (o && (o.coach || o.name)) || (a && !a.guest && a.name) || '', pw = o && (o.pw || o.password) || '';
        if (nm && pw) return { coach: coachOf(nm), pw: String(pw), name: String(nm), source: 'profile ' + nm, profile: true };
        if (nm && a && !a.guest) return { coach: coachOf(nm), pw: stablePw(coachOf(nm)), name: String(nm), source: 'profile ' + nm + ' (password made for this browser)', profile: true };
      }
    } catch (e) { S.profileError = String(e && e.message || e); }
    const coach = coachOf(lobbyName); return { coach, pw: stablePw(coach), name: lobbyName || coach, source: 'the lobby name (no profile)', profile: false };
  }
  function stablePw(coach) { // one fixed password per coach name in this browser, so the game's own coach list keeps recognising the coach
    let pw = ''; try { pw = localStorage.getItem(PW_KEY + coach) || ''; } catch (e) {}
    if (!/^[a-z0-9]{4,16}$/i.test(pw)) {
      const al = 'abcdefghjkmnpqrstuvwxyz23456789', b = new Uint8Array(8); try { crypto.getRandomValues(b); } catch (e) { for (let i = 0; i < 8; i++) b[i] = Math.floor(Math.random() * 256); }
      pw = Array.from(b, x => al[x % al.length]).join(''); try { localStorage.setItem(PW_KEY + coach, pw); } catch (e) {}
    }
    return pw;
  }

  // ---------- seed the game's coach list (called by bf.js BEFORE the engine's main() reads /saves) ----------
  // The game keeps its signed-in coach names in /saves/football-football.ini ([Football] _NetCoachNames=ARCO and a [ARCO] section); it keeps NO password. Pressing NEW with a name that is
  // already in that list makes the game print "ARCO is already in your list of coaches and will not be appended." and hang (it never sends get_profile). So the list is rewritten to
  // contain exactly the profile's coach: the sign-in screen then shows it as the first row and the page just taps it (no NEW, no name typing), on a first and on every repeat sign-in.
  async function seed(FS, lobbyName, opts) {
    opts = opts || {};
    const c = await resolveCreds(lobbyName), COACH = c.coach.toUpperCase(), path = '/saves/football-football.ini';
    let txt = '', buf = null; try { buf = FS.readFile(path); } catch (e) {}
    // ScummVM writes savefiles gzip-compressed (1f 8b); it reads plain text just as well, so the rewritten ini below is plain
    if (buf && buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b) { try { txt = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); } catch (e) { txt = ''; } } else if (buf) txt = new TextDecoder().decode(buf);
    const lines = txt ? txt.split(/\r?\n/) : [], out = []; let sec = '', sawFb = false, wrote = false, haveSec = false;
    const flush = () => { if (sec === 'Football' && !wrote) { out.push('_NetCoachNames=' + COACH); wrote = true; } };
    for (const ln of lines) {
      const m = /^\[(.*)\]\s*$/.exec(ln);
      if (m) { flush(); sec = m[1]; if (sec === 'Football') sawFb = true; if (sec === COACH) haveSec = true; out.push(ln); continue; }
      if (sec === 'Football' && /^_NetCoachNames\s*=/.test(ln)) { if (!wrote) { out.push('_NetCoachNames=' + COACH); wrote = true; } continue; }
      if (ln !== '' || out.length) out.push(ln);
    }
    flush();
    if (!sawFb) out.unshift('[Football]', '_NetCoachNames=' + COACH);
    if (!haveSec) out.push('[' + COACH + ']', '_DefaultController=1');
    FS.writeFile(path, out.join('\n').replace(/\n*$/, '\n'));
    // THE GAME'S OWN AUTO-LOGIN (found in the game's scripts helogo.scu + netgivename.scu): with EnterRoomOnStartUp=1 plus Name and Pswd in the config, the game goes straight to
    // its sign-in room, takes Name / Pswd as the coach name and password and runs the login itself ('Verifying Name And Password', 'Login Successful'): no typing, no clicks, no
    // coach list. /scummvm.ini is read by callMain, so the three keys are written here (the game clears them itself after a login).
    try {
      if (root.bf && root.bf.qs && root.bf.qs.get('autologin') === '0') throw new Error('autologin=0 in the address (test switch)');
      let ini = ''; try { ini = new TextDecoder().decode(FS.readFile('/scummvm.ini')); } catch (e) {}
      ini = ini.replace(/^(EnterRoomOnStartUp|Name|Pswd|CheatingEnabled)=.*\r?\n/gmi, '');
      if (!/^\[scummvm\]/m.test(ini)) ini = '[scummvm]\n' + ini;
      ini = ini.replace(/^\[scummvm\]\r?\n/m, '[scummvm]\nEnterRoomOnStartUp=1\n' + (opts.cheat ? 'CheatingEnabled=1\n' : '') + 'Name=' + COACH + '\nPswd=' + String(c.pw).toUpperCase().slice(0, 15) + '\n');
      FS.writeFile('/scummvm.ini', ini); S.autoLogin = true;
    } catch (e) { S.autoLogin = false; S.autoLoginError = String(e && e.message || e); }
    S.seeded = COACH; S.seedCreds = c; return COACH;
  }

  // ---------- status bar ----------
  function ui() {
    if (barEl) return barEl;
    barEl = document.createElement('div'); barEl.className = 'si'; barEl.hidden = true; barEl.setAttribute('role', 'status'); barEl.setAttribute('aria-live', 'polite');
    stEl = document.createElement('div'); stEl.className = 'si-t';
    const row = document.createElement('div'); row.className = 'si-r';
    const mk = (id, txt, fn) => { const b = document.createElement('button'); b.type = 'button'; b.id = id; b.className = 'si-b'; b.textContent = txt; b.onclick = fn; return b; };
    row.append(mk('siManual', 'I will sign in myself', () => manual()), mk('siRetry', 'Retry', () => retry()), mk('siHide', 'Hide', () => { barEl.hidden = true; }));
    barEl.append(stEl, row); document.body.append(barEl); return barEl;
  }
  function status(t, show) { S.note = t; ui(); stEl.textContent = t; if (show === true) barEl.hidden = false; S.steps.push(Math.round(performance.now()) + ' ' + t); if (S.steps.length > 80) S.steps.shift(); }
  function manual() {
    S.manual = true; S.cancel = true; S.phase = 'manual'; ui(); barEl.hidden = false;
    const c = S.creds || { coach: '?', pw: '?' };
    stEl.textContent = 'You are signing in yourself. Tap NEW, then type the coach name ' + String(c.coach).toUpperCase() + ' on the game\'s keyboard, tap the PASSWORD box, type ' + String(c.pw).toUpperCase() + ', then tap CONNECT.';
    S.note = stEl.textContent; document.getElementById('siManual').hidden = true;
    try { root.bf.toast && root.bf.toast('Auto sign-in stopped. You are in control.'); } catch (e) {}
  }
  function retry() { loggedIn = false; S.manual = false; S.cancel = false; S.restart = true; ui(); document.getElementById('siManual').hidden = false; status('Trying the sign-in again...', true); if (S.phase === 'manual' || S.phase === 'failed') { S.phase = 'idle'; run({ lobbyName: S.lobbyName }); } }

  // ---------- input helpers (the same synthetic mouse / keys the player's own input uses) ----------
  const B = () => root.bf;
  const key = async (k, code, kc, hold = 60) => { B().key('keydown', k, code, kc); await sleep(hold); B().key('keyup', k, code, kc); await sleep(40); };
  const esc = () => key('Escape', 'Escape', 27, 40);
  async function bksp(n) { for (let i = 0; i < n; i++) { await key('Backspace', 'Backspace', 8, 40); await sleep(70); } }
  async function type(s) { for (const ch of s.toLowerCase()) { const dig = /[0-9]/.test(ch), up = ch.toUpperCase(); await key(ch, dig ? 'Digit' + ch : 'Key' + up, up.charCodeAt(0), 60); await sleep(130); } } // digits need code 'DigitN' (the old 'Key1' was dropped by the game)
  async function click(x, y, hold = 160) { B().moveTo(x, y); await sleep(380); B().fire('mousedown', 0); await sleep(hold); B().fire('mouseup', 0); await sleep(120); B().moveTo(5, 470); await sleep(60); }
  const connectLit = () => { const r = root.BFScreens.region(500, 400, 70, 40); return !!r && r.g > 170; }; // the CONNECT button is dim (g about 115) until the name AND password are filled, bright (g about 229) after
  const POS = { phone: [315, 190], newBtn: [170, 105], pw: [360, 341], connect: [535, 421], row1: [247, 109] }; // row1 = the first coach in the sign-in list (the only one: seed() writes just the profile coach)

  // ---------- one attempt: from wherever the game is to 'login sent' ----------
  async function attempt(id) {
    const dead = () => id !== runId || S.cancel || S.loginOK || loggedIn;
    const t0 = Date.now(), DEADLINE = 150000; let lastPhone = 0, unknown = 0, lastEsc = 0, lastNew = 0, scr = '', same = 0, prev = '', viaList = false;
    S.phase = 'finding the sign-in screen';
    if (S.rejected) { status('The game refused that sign-in; waiting for its sign-in screen...'); await root.BFScreens.waitFor(['signin', 'club'], 12000); S.rejected = false; } // the game still shows the old screen for a moment after a refused login
    while (!dead()) { // 1. get to the sign-in screen (reg = after NEW: where the coach name is typed)
      if (Date.now() - t0 > DEADLINE) throw new Error('the game never reached its sign-in screen');
      scr = root.BFScreens.now().name; S.screen = scr; same = scr === prev ? same + 1 : 1; prev = scr;
      if (scr && same < 5) { await sleep(250); continue; } // act only on a screen that has stayed for about a second (the game is still sliding / answering otherwise)
      if (scr === 'reg') break;
      if (scr === 'jrsn') { if (S.loginSeen) return; scr = ''; }
      if (scr === 'club') { if (Date.now() - lastPhone > 9000) { status('Opening the JrSN phone...'); await click(POS.phone[0], POS.phone[1]); lastPhone = Date.now(); } unknown = 0; }
      else if (scr === 'signin' && S.seeded && S.creds && S.seeded === String(S.creds.coach).toUpperCase()) { status('Choosing coach ' + S.seeded + ' from the list...'); await click(POS.row1[0], POS.row1[1]); await sleep(500); viaList = true; break; }
      else if (scr === 'signin') { if (Date.now() - lastNew > 7000) { status('Pressing NEW...'); await click(POS.newBtn[0], POS.newBtn[1]); lastNew = Date.now(); } unknown = 0; }
      else { unknown++; if (unknown >= 6 && Date.now() - lastEsc > 2600 && S.esc < 14) { lastEsc = Date.now(); S.esc++; status('Skipping the intro (Escape)...'); await esc(); } }
      await sleep(250);
    }
    if (dead()) return;
    const cr = S.creds; S.phase = 'typing the name';
    await sleep(500);
    // 2. the coach name (the name box has the cursor after NEW). A retry first empties it.
    const onForm = () => { const n = root.BFScreens.now().name; return n === 'reg' || (viaList && n === 'signin'); };
    if (!viaList) {
      if (S.attempt > 1) { status('Clearing the fields...'); await bksp(20); }
      if (root.BFScreens.now().name !== 'reg') throw new Error('the game left the sign-in screen before the name was typed');
      status('Typing the coach name ' + cr.coach.toUpperCase() + '...'); await type(cr.coach); await sleep(300);
    }
    // 3. the password: click its box, type, and check that CONNECT lit up (name AND password filled)
    let lit = false;
    for (let k = 0; k < 3 && !lit && !dead(); k++) {
      S.phase = 'typing the password'; status('Typing the password' + (k ? ' (try ' + (k + 1) + ')' : '') + '...');
      if (!onForm()) throw new Error('the game left the sign-in screen before the password was typed');
      if (k) await bksp(cr.pw.length); // a password that went into the NAME box is taken out of it again
      await click(POS.pw[0], POS.pw[1], 200); await sleep(250);
      await type(cr.pw); await sleep(500);
      for (let w = 0; w < 10 && !(lit = connectLit()); w++) await sleep(200);
      if (!lit) S.mismatches++;
    }
    if (dead()) return;
    if (!lit) throw new Error('CONNECT did not light up: the name or password did not go into its box');
    // 4. CONNECT, then the bridge reads the game's login message (onLogin) back
    S.phase = 'connecting'; status('Connecting as ' + cr.coach.toUpperCase() + '...');
    S.loginSeen = null; await click(POS.connect[0], POS.connect[1], 200);
    for (let w = 0; w < 100 && !S.loginSeen && !dead(); w++) await sleep(200);
    if (!S.loginSeen && !dead()) throw new Error('the game did not send its login after CONNECT');
  }

  // ---------- the bridge asks: is this the login we meant? ----------
  function onLogin(j) {
    const e = S.expect; const rec = { user: j && j.user, pass: j && j.pass, at: Date.now() };
    S.loginSeen = rec; S.logins = (S.logins || []).concat([rec]).slice(-8);
    if (S.manual || !e) { S.loginOK = loggedIn = true; rec.accepted = 'manual'; status('Signed in as ' + String(j && j.user || '?') + '.'); return null; }
    const goodU = String(j.user || '') === e.user, goodP = String(j.pass || '') === e.pass; rec.goodU = goodU; rec.goodP = goodP;
    if (goodU && goodP) { S.loginOK = loggedIn = true; rec.accepted = true; status('Signed in as ' + e.user + ' (the game received the right coach name and password).'); return null; }
    S.mismatches++;
    if (S.attempt < S.maxAttempts) { rec.accepted = false; S.rejected = true; status('The game received "' + rec.user + '" instead of "' + e.user + '" - trying again (' + S.attempt + ').'); return { reject: true, code: 1, reason: 'Wrong coach name or password' }; }
    S.loginOK = loggedIn = true; rec.accepted = 'forced'; status('Signed in as ' + rec.user + ' (not exactly ' + e.user + '; use "I will sign in myself" if that matters).'); return null;
  }
  function onSync(m) { if (m && m.tag) S.peerSync[m.tag] = Date.now(); }

  async function run(o) {
    o = o || {}; if (loggedIn && !o.force) { S.phase = 'signed in'; S.skippedRun = (S.skippedRun || 0) + 1; return 'ok'; }
    const id = ++runId; S.lobbyName = o.lobbyName; S.cancel = false; S.manual = false; S.loginOK = false; S.loginSeen = null; S.attempt = 0; S.esc = 0; S.mismatches = 0; S.restart = false;
    S.phase = 'starting'; S.creds = await resolveCreds(o.lobbyName); const c = S.creds;
    S.expect = { user: c.coach.toUpperCase(), pass: c.pw.toUpperCase() };
    root.bf.signin = S; if (typeof root.__bfSignInTest === 'function') { try { root.__bfSignInTest(S, POS); } catch (e) {} } // test hook (a rig makes the first try go wrong on purpose)
    status('Signing in as ' + c.coach.toUpperCase() + ' from ' + c.source + '...');
    S.startedAt = Date.now(); S.hubAt = 0;
    if (S.autoLogin) { // the game signs itself in from the config (see seed); the page only waits, and falls back to the old typing only if the game's own sign-in screen stays up without a login
      status('Signing in as ' + c.coach.toUpperCase() + ' (the game fills in the name and password and connects)...');
      let stuck = 0; const t0 = Date.now();
      while (!S.loginOK && !S.cancel && id === runId && Date.now() - t0 < 180000) {
        const n = root.BFScreens.now().name; stuck = (n === 'signin' || n === 'reg') ? stuck + 1 : 0; S.screen = n;
        if (stuck > 80) { S.autoLoginFellBack = true; status('The game did not sign in by itself; doing it by typing...'); break; } // about 20 s on its normal sign-in screen
        await sleep(250);
      }
      if (S.loginOK) S.loginAt = Date.now();
    }
    for (;;) {
      while (!S.loginOK && S.attempt < S.maxAttempts && !S.loginOK && !S.cancel && id === runId) {
        S.attempt++;
        try { await attempt(id); } catch (e) {
          S.lastError = String(e && e.message || e); status('Sign-in step failed: ' + S.lastError + (S.attempt < S.maxAttempts ? ' - retrying.' : ''), S.attempt >= S.maxAttempts);
          if (S.attempt < S.maxAttempts) { try { await bksp(24); } catch (x) {} await sleep(800); }
        }
      }
      if (S.restart && !S.cancel && id === runId) { S.restart = false; S.attempt = 0; S.loginOK = false; S.loginSeen = null; continue; }
      break;
    }
    if (id !== runId) return 'manual';
    if (S.manual || S.cancel) return 'manual';
    if (!S.loginOK) { S.phase = 'failed'; status('Could not sign in automatically (' + (S.lastError || 'unknown') + '). Press Retry, or "I will sign in myself".', true); return 'failed'; }
    S.phase = 'signed in';
    let hub = await root.BFScreens.waitFor(['jrsn'], 20000); // the game answers the login by loading its hub screen
    if (!hub) { // a returning coach's hub (own profile card, record, customised face) does not look like the reference: the game accepted the login, so if it has left its sign-in screens, count that as the hub
      let n = {}; try { n = root.BFScreens.now(); } catch (e) {} S.hubScores = n.all || null; S.hubScreen = n.name || '';
      if (n.name !== 'signin' && n.name !== 'reg') { hub = 'guess'; S.hubGuess = true; }
    }
    if (!hub) { S.phase = 'failed'; S.lastError = 'the game did not reach the JrSN hub'; status('The game did not reach the JrSN hub. Press Retry.', true); return 'failed'; }
    S.hubAt = Date.now(); status('Signed in as ' + S.expect.user + '.'); setTimeout(() => { if (barEl && S.phase === 'signed in') barEl.hidden = true; }, 6000);
    return 'ok';
  }
  async function barrier(tag, ms) { // both players reached the same point before the next fixed-timing steps start (page-level messages; the game never sees them)
    // The opponent is ready when ITS GAME is in the lobby room: its bridge says so (channel 2 'room', once a second, bso-bridge.js). Only a page from an older build (no room messages) falls back to the 'sync' message of its flow,
    // and then only a FRESH one (a message from a page that has since gone away does not count). Returns false when the time ran out: the caller must NOT go on as if it had worked.
    const br = root.bf && root.bf.bridge; if (!br || !br.sendSync) return false; const st = br.stats || {}, t0 = Date.now(); let n = 0;
    while (Date.now() - t0 < (ms || 60000) && !S.cancel) {
      br.sendSync(tag);
      const fresh = !!S.peerSync[tag] && Date.now() - S.peerSync[tag] < 3500, roomOK = st.peerRoom === true && Date.now() - st.peerRoomAt < 3500;
      S.barrier = { tag, roomOK, fresh, peerV2: !!st.peerV2, peerRoom: st.peerRoom, at: Date.now(), waitedMs: Date.now() - t0 };
      if (roomOK || (!st.peerV2 && fresh)) { if (++n >= 3) return true; } else n = 0; // answer a few more times so the peer (who may have started waiting later) sees ours too
      await sleep(400);
    }
    return false;
  }
  root.BFSignIn = { seed, run, onLogin, onSync, barrier, state: S, resolveCreds, coachOf, manual, retry };
})(window);

// redeploy marker: aae38ccf run failed on GitHub (artifact error)
