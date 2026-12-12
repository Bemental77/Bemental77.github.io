// mtg/hub.js - the screens around the engine: who is playing -> home -> choose a deck -> (online link | the game).
// Everything the player sees before a duel is plain HTML in the site's own style, so it is crisp and consistent; the engine (Wagic) only draws the duel
// and the deck editor. Players are kept in localStorage; each one is also a Wagic "profile" of the same id, so decks built in the editor are theirs.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const q = new URLSearchParams(location.search);
  const API = () => window.__mtgApi;
  const KEY = 'mtg.players.v1';
  const COLS = ['W', 'U', 'B', 'R', 'G'];
  const NAMES = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---- players ----
  let store = { list: [], last: '' };
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && Array.isArray(s.list)) store = s; } catch (_e) { /* fresh */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (_e) { /* private mode: not saved */ } };
  let cur = null;
  const slug = (n) => (n.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'player').slice(0, 10) + Math.random().toString(36).slice(2, 5);
  const pip = (c, txt) => '<span class="pip ' + c + '">' + (txt || (c === 'C' ? '' : c)) + '</span>';

  // ---- the screens ----
  const VIEWS = ['v-profile', 'v-hub', 'v-decks', 'v-online'];
  function view(id) { for (const v of VIEWS) $(v).hidden = v !== id; window.scrollTo(0, 0); }

  // an invite link, or a reload of a hosted game, is remembered while the player picks who they are
  const np = q.get('np');
  const ONLINE_COMMANDER = false;   // OFF: over a link the engine does not carry the commander marking (the guest sees the host's deck as lib=93 cmd=0) and the guest's own deck is replaced, then the host aborts in checkSynchro. Needs an engine change.
  const linkFmt = ONLINE_COMMANDER && q.get('fmt') === 'commander' ? 'commander' : '';                 // the format the host chose, carried in the invite link
  const pending = np && q.get('join') === '1' ? { kind: 'join', room: np, fmt: linkFmt } : (np && q.get('host') === '1' ? { kind: 'host', room: np, fmt: linkFmt } : null);

  function renderProfiles() {
    const box = $('players'); box.innerHTML = '';
    const list = store.list.slice().sort((a, b) => (a.id === store.last ? -1 : b.id === store.last ? 1 : 0));
    for (const p of list) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'card player';
      b.innerHTML = pip(p.pip, esc((p.name[0] || '?').toUpperCase())) + '<span><b>' + esc(p.name) + '</b><small>' + (p.w | 0) + ' won, ' + (p.l | 0) + ' lost</small></span>';
      b.addEventListener('click', () => choose(p));
      box.appendChild(b);
    }
    const nb = document.createElement('button'); nb.type = 'button'; nb.className = 'card player'; nb.innerHTML = '<span class="pip C" style="font-size:24px">+</span><span><b>New player</b><small>Create your own</small></span>';
    nb.addEventListener('click', () => openNew()); box.appendChild(nb);
    box.hidden = !store.list.length; if (!store.list.length) openNew();
  }
  let newPip = 'U';
  function openNew() {
    $('newform').hidden = false; const pk = $('picks'); pk.innerHTML = '';
    for (const c of COLS) { const b = document.createElement('button'); b.type = 'button'; b.title = NAMES[c]; b.className = c === newPip ? 'on' : ''; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', c === newPip); b.innerHTML = pip(c); b.addEventListener('click', () => { newPip = c; openNew(); }); pk.appendChild(b); }
    $('newname').focus();
  }
  function create() {
    const name = $('newname').value.trim().slice(0, 16); if (!name) { $('newname').focus(); return; }
    const p = { id: slug(name), name, pip: newPip, w: 0, l: 0, deck: 0 };
    store.list.push(p); store.last = p.id; save(); $('newname').value = ''; $('newform').hidden = true; choose(p);
  }
  function choose(p) {
    cur = p; store.last = p.id; save();
    if (pending) { setPurpose(pending.kind === 'join' ? 'join' : 'host'); return; }
    renderHub();
  }

  // ---- the modes on the home screen. Each names the ENGINE that plays it, so a new game type is one entry here. ----
  // engine 'wagic' = the engine in this page (mtg/wagic.*); engine 'page' = a separate page of this site that is opened for the player.
  // `ready: false` entries are not shown to visitors.
  const MODES = [
    { id: 'solo', engine: 'wagic', title: 'Play the computer', desc: 'Pick one of the ready-made decks and play against a computer opponent.', ready: true, go: () => setPurpose('solo') },
    { id: 'commander', engine: 'wagic', title: 'Commander, one on one', desc: 'Pick a Commander deck (100 cards, 40 life, your commander waits in the command zone) and play the computer.', ready: true, go: () => setPurpose('commander') },
    { id: 'online', engine: 'wagic', title: 'Play a friend online', desc: 'Choose your deck, get a link, send it. Your friend opens it and you play in the browser.', ready: true, go: () => { onlineFmt = ''; setPurpose('online'); } },
    { id: 'editor', engine: 'wagic', title: 'Deck editor', desc: 'Build your own decks from the full card list. They are saved to your player.', ready: true, go: () => API().playLocal({ profile: cur.id, mode: 'editor' }) },
    { id: 'commander4', engine: 'page', title: 'Commander, up to 4 players', desc: 'Free-for-all Commander with friends, two to four players, on the Ironsmith table. One of you makes a lobby and sends the link.', ready: true, go: () => { location.href = '/commander/'; } },
  ];
  function renderTiles() {
    const box = $('tiles'); box.innerHTML = '';
    for (const m of MODES) {
      if (!m.ready) continue;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'card tile'; b.id = 't-' + m.id;
      b.innerHTML = '<b>' + esc(m.title) + '</b><span>' + esc(m.desc) + '</span>'; b.addEventListener('click', m.go); box.appendChild(b);
    }
  }
  window.__mtgModes = MODES;

  function renderHub() {
    renderTiles();
    $('hubpip').className = 'pip ' + cur.pip; $('hubpip').textContent = (cur.name[0] || '?').toUpperCase();
    $('hubname').textContent = cur.name; $('hubrec').textContent = (cur.w | 0) + ' won, ' + (cur.l | 0) + ' lost';
    view('v-hub');
  }

  // ---- decks ----
  let DECKS = null, purpose = 'solo', sel = null, onlineFmt = ''; const fcols = new Set();
  async function loadDecks() {
    if (DECKS) return DECKS;
    try { DECKS = await (await fetch('/mtg/decks.json')).json(); } catch (_e) { DECKS = []; }
    const fp = $('fpips'); fp.innerHTML = '';
    for (const c of COLS) { const b = document.createElement('button'); b.type = 'button'; b.className = 'pipb'; b.title = NAMES[c]; b.innerHTML = pip(c); b.addEventListener('click', () => { fcols.has(c) ? fcols.delete(c) : fcols.add(c); b.classList.toggle('on', fcols.has(c)); drawDecks(); }); fp.appendChild(b); }
    return DECKS;
  }
  // The player's own decks: whatever they built in the editor is saved by page.js in IndexedDB ('wagic-userdata', one record per file of
  // /Res/profiles/<id>/). Those deckN.txt files that the hub did not write itself (it marks its own with a #HUB:1 line) are the player's.
  let MINE = [];
  async function loadMine() {
    MINE = [];
    try {
      const db = await new Promise((res, rej) => { const r = indexedDB.open('wagic-userdata', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const all = await new Promise((res, rej) => { const o = {}; const c = db.transaction('files').objectStore('files').openCursor(); c.onsuccess = () => { const k = c.result; if (k) { o[k.key] = k.value; k.continue(); } else res(o); }; c.onerror = () => rej(c.error); });
      db.close();
      const re = new RegExp('^/Res/profiles/' + cur.id + '/deck(\\d+)\\.txt$');
      for (const k of Object.keys(all).sort()) {
        const m = re.exec(k); if (!m || !all[k]) continue;
        const txt = new TextDecoder().decode(new Uint8Array(all[k])); if (/^#HUB:1/m.test(txt)) continue;
        const nm = /^#NAME:(.*)$/m.exec(txt); let n = 0; for (const ln of txt.split(/\r?\n/)) { if (!ln || ln[0] === '#') continue; const q2 = /\*\s*(\d+)\s*$/.exec(ln); n += q2 ? +q2[1] : 1; }
        MINE.push({ n: 'my' + m[1], slot: +m[1], name: (nm && nm[1].trim()) || 'Deck ' + m[1], desc: 'Built in the deck editor.', cols: '', sig: '', size: n, cards: [], raw: txt, mine: true, fmt: /^#CMD:/m.test(txt) ? 'commander' : '' });
      }
    } catch (_e) { /* no saved decks yet */ }
  }
  const pool = () => MINE.concat(DECKS || []);
  // Commander is played by 'commander' (against the computer) and by the online modes when the host picked the Commander format
  const isCmd = () => purpose === 'commander' || (onlineFmt === 'commander' && (purpose === 'online' || purpose === 'host' || purpose === 'join'));

  // card pictures for the deck tiles: Scryfall's art crop, one at a time with a gap (their API asks for >= 100 ms), only for tiles on screen
  const artQ = []; let artBusy = false, artLast = 0, artHold = 0;
  const ART_KEY = 'mtg.art.v1'; let artMap = {}; try { artMap = JSON.parse(localStorage.getItem(ART_KEY) || '{}') || {}; } catch (_e) { artMap = {}; }
  const artAsked = {}, artRetried = {};                                                   // names already queued this visit
  const artSave = () => { try { localStorage.setItem(ART_KEY, JSON.stringify(artMap)); } catch (_e) { /* full: fine */ } };
  // the page is cross-origin isolated, so a plain <img> of Scryfall's picture is refused; fetching it (CORS) and showing the blob is allowed
  function showArt(el, u) { fetch(u).then((r) => (r.ok ? r.blob() : Promise.reject(new Error('img')))).then((b) => { el.style.backgroundImage = 'url("' + URL.createObjectURL(b) + '")'; const n = el.querySelector('.artname'); if (n) n.remove(); }).catch(() => { /* plain tile */ }); }
  function wantArt(el, name) {
    if (artMap[name]) { showArt(el, artMap[name]); return; }          // remembered from an earlier visit: no request at all
    (artAsked[name] = artAsked[name] || []).push(el);
    if (artAsked[name].length === 1) { artQ.push(name); artPump(); }
  }
  function artPump() {
    if (artBusy || !artQ.length) return; artBusy = true;
    const name = artQ.shift();
    const wait = Math.max(0, artLast + 220 - performance.now(), artHold - performance.now());
    setTimeout(() => {
      artLast = performance.now();
      fetch('https://api.scryfall.com/cards/named?fuzzy=' + encodeURIComponent(name)).then((r) => {
        if (r.status === 429) { artHold = performance.now() + ((+r.headers.get('retry-after') || 30) * 1000); artQ.unshift(name); throw new Error('wait'); }
        return r.ok ? r.json() : Promise.reject(new Error(String(r.status)));
      }).then((j) => {
        const iu = j.image_uris || (j.card_faces && j.card_faces[0] && j.card_faces[0].image_uris) || {}; const u = iu.art_crop || iu.normal; if (!u) throw new Error('no art');
        artMap[name] = u; artSave(); for (const el of artAsked[name] || []) showArt(el, u);   // the picture itself comes from Scryfall's image server (not rate limited)
      }).catch((e) => {
        // a rate-limited reply carries no CORS headers, so the browser reports it as a failed fetch: back off, and ask again once
        if (!/no art|^4/.test(String(e && e.message)) && (artRetried[name] || 0) < 3) { artRetried[name] = (artRetried[name] || 0) + 1; artHold = performance.now() + 20000 * artRetried[name]; if (!artQ.includes(name)) artQ.push(name); }
      }).then(() => { artBusy = false; artPump(); });
    }, wait);
  }
  const io = ('IntersectionObserver' in window) ? new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); if (e.target.dataset.card) wantArt(e.target, e.target.dataset.card); } }, { rootMargin: '200px' }) : null;

  // the opponent list belongs to the format being played: Commander decks face Commander decks, the rest face the rest
  function fillOpp() {
    const cm = isCmd(), o = $('opp');
    o.innerHTML = '<option value="0">Random computer deck</option>' + DECKS.filter((d) => !!d.fmt === cm).map((d) => '<option value="' + d.n + '">' + esc(d.name) + '</option>').join('');
  }
  const COL = { W: '#e9dfb8', U: '#3b82f6', B: '#6b6180', R: '#ef4444', G: '#3f9f5f', C: '#9ca3af' };
  function baseArt(el, d) {
    const cs = d.cols ? [...d.cols].filter((c) => COL[c]) : []; const list = cs.length ? cs : ['C'];
    const stops = list.length === 1 ? [COL[list[0]], '#10141f'] : list.map((c) => COL[c]);
    el.style.backgroundImage = 'linear-gradient(135deg,' + stops.join(',') + ')'; el.style.opacity = '1';
    const t = document.createElement('span'); t.className = 'artname'; t.textContent = d.sig || d.name; el.appendChild(t);
  }
  function drawDecks() {
    const s = $('dsearch').value.trim().toLowerCase(); const g = $('deckgrid'); g.innerHTML = '';
    const cm = isCmd();
    const list = pool().filter((d) => !!d.fmt === cm && (!s || (d.name + ' ' + d.sig).toLowerCase().includes(s)) && [...fcols].every((c) => d.cols.includes(c)));
    $('dcount').textContent = list.length + ' deck' + (list.length === 1 ? '' : 's');
    for (const d of list) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'card dk' + (sel && sel.n === d.n ? ' sel' : '');
      b.innerHTML = '<div class="art" data-card="' + esc(d.sig) + '"></div><div class="meta"><b>' + esc(d.name) + '</b><small>' + (d.mine ? 'Your deck' : esc(d.sig)) + ' &middot; ' + d.size + ' cards</small><div class="pips">' + (d.cols ? [...d.cols].map((c) => pip(c)).join('') : pip('C')) + '</div></div>';
      b.addEventListener('click', () => pickDeck(d)); g.appendChild(b);
      baseArt(b.querySelector('.art'), d);                                          // a colour wash of the deck's colours + the card name, until (or instead of) the real picture
      if (!d.sig) continue; if (io) io.observe(b.querySelector('.art')); else wantArt(b.querySelector('.art'), d.sig);
    }
  }
  function pickDeck(d) {
    sel = d; cur.deck = d.n; save();
    $('deckinfo').hidden = false; $('dname').textContent = d.name; $('ddesc').textContent = d.desc || '';
    $('dlist').textContent = d.mine ? d.raw.split(/\r?\n/).filter((l) => l && l[0] !== '#').join('\n') : (d.cmd ? 'Commander: ' + d.cmd + '\n\n' : '') + d.cards.map((c) => c[1] + ' ' + c[0]).join('\n');
    $('goBtn').disabled = false; $('goBtn').textContent = (purpose === 'solo' || purpose === 'commander') ? 'Play with ' + d.name : (purpose === 'join' ? 'Join the game with ' + d.name : 'Continue with ' + d.name);
    drawDecks();
  }
  function setPurpose(p) {
    purpose = p; sel = null; if ((p === 'join' || p === 'host') && pending) onlineFmt = pending.fmt || '';
    const net = p === 'online' || p === 'join' || p === 'host'; $('fmtwrap').hidden = !(net && ONLINE_COMMANDER); $('fmt').value = onlineFmt; $('fmt').disabled = p !== 'online'; $('deckinfo').hidden = true; $('goBtn').disabled = true; $('goBtn').textContent = 'Choose a deck';
    $('oppwrap').hidden = p !== 'solo' && p !== 'commander';
    $('deckTitle').textContent = p === 'solo' ? 'Choose your deck' : (isCmd() ? 'Choose your Commander deck' : 'Choose your deck for the match');
    $('deckSub').textContent = p === 'solo' ? 'Pick a ready-made deck, then who you play against.' : p === 'commander' ? 'Each deck has its commander in the command zone. Then pick who you play against.' : (p === 'join' ? (onlineFmt === 'commander' ? 'Your friend chose Commander. Pick a Commander deck, then you join the game.' : 'Your friend is waiting. Pick a deck, then you join the game.') : (onlineFmt === 'commander' ? 'Commander: each deck has its commander in the command zone, 40 life. Pick a deck, then you get a link to send.' : 'Pick a format and a deck, then you get a link to send.'));
    view('v-decks');
    loadDecks().then(loadMine).then(() => { fillOpp(); drawDecks(); const d = pool().find((x) => x.n === cur.deck && !!x.fmt === isCmd()); if (d) pickDeck(d); });
  }
  // the deck in the format Wagic reads for a player's deck
  const deckText = (d) => d.mine ? '#HUB:1\n' + d.raw : '#HUB:1\n#NAME:' + d.name + '\n#DESC:' + (d.desc || '').replace(/\n/g, ' ') + '\n' + (d.cmdRaw ? '#CMD:' + d.cmdRaw + '\n' : '') + d.cards.map((c) => c[0] + ' *' + c[1]).join('\n') + '\n';

  function go() {
    if (!sel) return; const cfg = { profile: cur.id, deckText: deckText(sel), keepSlot1: !!(sel.mine && sel.slot === 1) };
    if (purpose === 'solo') { cfg.mode = 'solo'; cfg.opp = +$('opp').value || 0; API().playLocal(cfg); return; }
    if (purpose === 'commander') {
      cfg.mode = 'solo'; cfg.rules = 'Commander.txt'; cfg.opp = +$('opp').value || 0;
      if (!cfg.opp) { const pool = DECKS.filter((d) => d.fmt && d.n !== sel.n); cfg.opp = pool[Math.floor(Math.random() * pool.length)].n; }   // Random would pick a 60-card deck
      API().playLocal(cfg); return;
    }
    if (onlineFmt === 'commander') { cfg.rules = 'Commander.txt'; cfg.fmt = 'commander'; }
    API().setPlay(cfg); view('v-online'); $('onSub').textContent = 'Your deck: ' + sel.name;
    if (purpose === 'join') { $('hostRow').hidden = true; API().joinGuest(pending.room); }
    else if (pending && pending.kind === 'host') { API().hostNew(pending.room); }
    else { $('hostRow').hidden = false; $('inviteRow').hidden = true; $('hostBtn').disabled = false; $('status').textContent = 'Press the button to open your game.'; }
  }

  // ---- end of a game ----
  function leave() { const f = () => { location.href = '/magic.html'; }; try { Promise.resolve(API().saveNow()).then(f, f); } catch (_e) { f(); } setTimeout(f, 1500); }
  let counted = false;                                              // one game is one result, however many times the engine reports it
  window.__mtgOnOver = function (kind, res) {
    if (!cur) return;
    if (kind === 'duel' && (res === 'win' || res === 'lose')) {
      if (counted) return; counted = true;
      if (res === 'win') cur.w = (cur.w | 0) + 1; else cur.l = (cur.l | 0) + 1; save();
      $('resText').textContent = res === 'win' ? 'You won!' : 'You lost.'; $('result').hidden = false; try { API().saveNow(); } catch (_e) { /* ignore */ }
    } else leave();
  };

  function init() {
    $('createBtn').addEventListener('click', create);
    $('cancelNew').addEventListener('click', () => { $('newform').hidden = true; });
    $('newname').addEventListener('keydown', (e) => { if (e.key === 'Enter') create(); });
    $('switchBtn').addEventListener('click', () => { cur = null; renderProfiles(); view('v-profile'); });
    $('backHub').addEventListener('click', () => (pending ? view('v-profile') : renderHub()));
    $('backDecks').addEventListener('click', () => setPurpose(purpose));
    $('dsearch').addEventListener('input', () => DECKS && drawDecks());
    $('goBtn').addEventListener('click', go);
    $('fmt').addEventListener('change', () => { onlineFmt = $('fmt').value === 'commander' ? 'commander' : ''; setPurpose('online'); });
    $('leaveBtn').addEventListener('click', leave);
    $('resBtn').addEventListener('click', leave);
    const fs = document.createElement('button'); fs.type = 'button'; fs.textContent = 'Fullscreen'; fs.addEventListener('click', () => { const s = $('stage'); try { document.fullscreenElement ? document.exitFullscreen() : s.requestFullscreen(); } catch (_e) { /* ignore */ } }); $('hud').appendChild(fs);
    if (pending) { const b = $('invitebanner'); b.hidden = false; b.textContent = pending.kind === 'join' ? 'You have been invited to a game. Pick your player to continue.' : 'Pick your player to reopen your game.'; }
    renderProfiles(); view('v-profile');
    // test seam: ?player=Name picks (or makes) that player so a script can skip the first screen; a visitor never sees it
    const want = q.get('player');
    if (want) { let p = store.list.find((x) => x.name === want); if (!p) { p = { id: slug(want), name: want, pip: 'G', w: 0, l: 0, deck: 0 }; store.list.push(p); save(); } choose(p); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
