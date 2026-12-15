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
  const VIEWS = ['v-profile', 'v-hub', 'v-decks', 'v-online', 'v-iron', 'v-import'];
  function view(id) { for (const v of VIEWS) { const e = $(v); if (e) e.hidden = v !== id; } window.scrollTo(0, 0); }

  // an invite link, or a reload of a hosted game, is remembered while the player picks who they are
  const np = q.get('np');
  const ONLINE_COMMANDER = true;   // ON since the engine carries the command zone, the commander marking and the format over the link (wagic-wasm/PATCHES.md item 9; test hub_online_cmd_play.mjs). Set false to hide the Commander format from the online screens.
  const linkFmt = ONLINE_COMMANDER && q.get('fmt') === 'commander' ? 'commander' : '';                 // the format the host chose, carried in the invite link
  const cjoin = q.get('cjoin') || '';                                  // /magic.html?cjoin=<table id>: a friend's Commander table to join with a deck chosen here
  const pending = np && q.get('join') === '1' ? { kind: 'join', room: np, fmt: linkFmt } : (np && q.get('host') === '1' ? { kind: 'host', room: np, fmt: linkFmt } : null);

  let pedit = null;                                                   // the player card being renamed / deleted: { id, mode }
  // a name must be there, and not be another player's (same letters in any case); null when fine
  function nameProblem(raw, selfId) {
    const n = String(raw || '').trim().slice(0, 16); if (!n) return 'Type a name.';
    if (store.list.some((x) => x.id !== selfId && x.name.trim().toLowerCase() === n.toLowerCase())) return 'There is already a player called ' + n + '. Pick another name.';
    return null;
  }
  // deleting a player also deletes the decks saved for it (its profile files in the browser's engine storage) and its Commander table deck
  async function removePlayer(p) {
    store.list = store.list.filter((x) => x.id !== p.id); if (store.last === p.id) store.last = ''; save();
    try { localStorage.removeItem('mtg.ironDeck.v1.' + p.id); } catch (_e) { /* ignore */ }
    try {
      const db = await idbOpen(); const all = await idbAll(db); const tx = db.transaction('files', 'readwrite'), os = tx.objectStore('files');
      for (const k of Object.keys(all)) if (k.indexOf('/Res/profiles/' + p.id + '/') === 0) os.delete(k);
      await idbDone(tx); db.close();
    } catch (_e) { /* nothing stored */ }
    renderProfiles();
  }
  function renderProfiles() {
    const box = $('players'); box.innerHTML = '';
    const list = store.list.slice().sort((a, b) => (a.id === store.last ? -1 : b.id === store.last ? 1 : 0));
    for (const p of list) {
      const c = document.createElement('div'); c.className = 'card player pcard'; c.dataset.id = p.id;
      if (pedit && pedit.id === p.id && pedit.mode === 'rename') {
        c.innerHTML = '<div class="prow">' + pip(p.pip, esc((p.name[0] || '?').toUpperCase())) + '<input type="text" class="pname" maxlength="16" aria-label="New name for ' + esc(p.name) + '" autocomplete="off"></div><div class="perr" role="alert"></div><div class="pact"><button type="button" class="primary psave">Save name</button><button type="button" class="pcancel">Cancel</button></div>';
        const inp = c.querySelector('.pname'); inp.value = p.name;
        const doIt = () => { const r = nameProblem(inp.value, p.id); if (r) { c.querySelector('.perr').textContent = r; inp.focus(); return; } p.name = inp.value.trim().slice(0, 16); save(); pedit = null; renderProfiles(); };
        c.querySelector('.psave').addEventListener('click', doIt); c.querySelector('.pcancel').addEventListener('click', () => { pedit = null; renderProfiles(); });
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') doIt(); else if (e.key === 'Escape') { pedit = null; renderProfiles(); } });
        box.appendChild(c); setTimeout(() => { inp.focus(); inp.select(); }, 0); continue;
      }
      if (pedit && pedit.id === p.id && pedit.mode === 'delete') {
        c.innerHTML = '<div class="prow">' + pip(p.pip, esc((p.name[0] || '?').toUpperCase())) + '<span class="pn"><b>Delete ' + esc(p.name) + '?</b><small>Its record and every deck saved for it are removed. This cannot be undone.</small></span></div><div class="pact"><button type="button" class="pdelyes" style="background:#7a2a26;border-color:#c0443c;color:#fff">Delete ' + esc(p.name) + '</button><button type="button" class="pcancel">Keep</button></div>';
        c.querySelector('.pdelyes').addEventListener('click', () => { pedit = null; removePlayer(p); });
        c.querySelector('.pcancel').addEventListener('click', () => { pedit = null; renderProfiles(); });
        box.appendChild(c); continue;
      }
      c.innerHTML = '<button type="button" class="pmain">' + pip(p.pip, esc((p.name[0] || '?').toUpperCase())) + '<span class="pn"><b>' + esc(p.name) + '</b><small>' + (p.w | 0) + ' won, ' + (p.l | 0) + ' lost</small></span></button><div class="pact"><button type="button" class="prename">Rename</button><button type="button" class="pdel">Delete</button></div>';
      c.querySelector('.pmain').addEventListener('click', () => choose(p));
      c.querySelector('.prename').addEventListener('click', () => { pedit = { id: p.id, mode: 'rename' }; renderProfiles(); });
      c.querySelector('.pdel').addEventListener('click', () => { pedit = { id: p.id, mode: 'delete' }; renderProfiles(); });
      box.appendChild(c);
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
    const name = $('newname').value.trim().slice(0, 16); const bad = nameProblem(name, null); $('newerr').textContent = bad || '';
    if (bad) { $('newname').focus(); return; }
    const p = { id: slug(name), name, pip: newPip, w: 0, l: 0, deck: 0 };
    store.list.push(p); store.last = p.id; save(); $('newname').value = ''; $('newform').hidden = true; choose(p);
  }
  function choose(p) {
    cur = p; store.last = p.id; save();
    if (pending) { setPurpose(pending.kind === 'join' ? 'join' : 'host'); return; }
    if (cjoin && window.__mtgIron && window.__mtgIron.open({ join: cjoin })) return;
    renderHub();
  }

  // ---- the modes on the home screen. Each names the ENGINE that plays it, so a new game type is one entry here. ----
  // engine 'wagic' = the engine in this page (mtg/wagic.*); engine 'page' = a separate page of this site that is opened for the player.
  // `ready: false` entries are not shown to visitors.
  // Commander with friends is played on the Ironsmith table (a page of this site, real text, up to 4 players); Ironsmith has no computer opponent that
  // plays, so Commander against the computer is Wagic's one on one Commander on the card table (mtg/table.js), a full tile right after it (owner,
  // 2026-12-14: "Need to be able to play commander against the computer also"). The ids are kept: tests click #t-commander / #t-commander4.
  const MODES = [
    { id: 'commander4', engine: 'page', main: true, title: 'Commander', desc: '2 to 4 players on a table with real card text. Pick a ready-made deck, one of your own, or paste a list, then send a link to friends or practise alone. No computer opponent here - for that, use Commander against the computer.', ready: true, go: () => { if (window.__mtgIron) window.__mtgIron.open(); else location.href = '/commander/'; } },
    { id: 'commander', engine: 'wagic', main: true, title: 'Commander against the computer', desc: 'Your Commander deck - a ready-made one or one you imported - one on one against a computer Commander deck. 40 life, your commander waits in the command zone.', ready: true, go: () => setPurpose('commander') },
    { id: 'solo', engine: 'wagic', eng: true, title: 'Play the computer', desc: 'Pick one of the ready-made 60-card decks and play against a computer opponent.', ready: true, go: () => setPurpose('solo') },
    { id: 'online', engine: 'wagic', eng: true, title: 'Play a friend online', desc: 'Choose your deck, get a link, send it. Your friend opens it and you play in the browser.', ready: true, go: () => { onlineFmt = ''; setPurpose('online'); } },
    { id: 'editor', engine: 'wagic', title: 'Deck editor', desc: 'Build your own decks from the full card list. They are saved to your player.', ready: true, go: () => { document.body.dataset.mode = 'editor'; API().playLocal({ profile: cur.id, mode: 'editor' }); } },
  ];
  function renderTiles() {
    const box = $('tiles'); box.innerHTML = ''; const old = $('oldrow'); if (old) { for (const b of [...old.querySelectorAll('button')]) b.remove(); old.hidden = true; }
    for (const m of MODES) {
      if (!m.ready) continue;
      const b = document.createElement('button'); b.type = 'button'; b.id = 't-' + m.id; b.addEventListener('click', m.go);
      if (m.old && old) { b.className = 'oldbtn'; b.textContent = m.title; b.title = 'Old engine (Wagic): small picture, the computer plays the other side'; old.appendChild(b); old.hidden = false; continue; }
      b.className = 'card tile' + (m.main ? ' main' : '');
      b.innerHTML = '<b>' + esc(m.title) + '</b><span>' + esc(m.desc) + '</span>' + (m.eng ? '<em class="eng">Old engine</em>' : ''); box.appendChild(b);
    }
  }
  window.__mtgModes = MODES;
  window.__mtgHub = { view: view, home: () => renderHub(), cur: () => cur, save: save, decks: () => loadDecks(), mine: async () => { await loadMine(); return MINE; } };      // for mtg/ironsmith.js (the Commander table's deck screen) and mtg/deckimport.js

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
    for (const d of DECKS) { d.cmdN = d.fmt ? 1 : 0; d.lib = d.size - d.cmdN; }     // size is commander + library for the Commander decks
    const fp = $('fpips'); fp.innerHTML = '';
    for (const c of COLS) { const b = document.createElement('button'); b.type = 'button'; b.className = 'pipb'; b.title = NAMES[c]; b.innerHTML = pip(c); b.addEventListener('click', () => { fcols.has(c) ? fcols.delete(c) : fcols.add(c); b.classList.toggle('on', fcols.has(c)); drawDecks(); }); fp.appendChild(b); }
    return DECKS;
  }
  // The player's own decks: whatever they built in the editor is saved by page.js in IndexedDB ('wagic-userdata', one record per file of
  // /Res/profiles/<id>/). Those deckN.txt files that the hub did not write itself (it marks its own with a #HUB:1 line) are the player's.
  let MINE = [];
  const idbOpen = () => new Promise((res, rej) => { const r = indexedDB.open('wagic-userdata', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const idbAll = (db) => new Promise((res, rej) => { const o = {}; const c = db.transaction('files').objectStore('files').openCursor(); c.onsuccess = () => { const k = c.result; if (k) { o[k.key] = k.value; k.continue(); } else res(o); }; c.onerror = () => rej(c.error); });
  const idbDone = (tx) => new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
  // The engine lists a profile's decks from deck1 upwards and stops at the first missing number, so a deck after a gap (deck10 with no deck6) is in
  // the hub's list but not in the engine's editor. This closes the gaps: decks keep their order and move DOWN to the lowest free numbers, in one
  // IndexedDB transaction (a move is put-new then delete-old, ascending, so a target number is always free and nothing is overwritten or lost).
  // The hub's own deck1 (marked #HUB:1) stays where it is. Returns a map { oldSlot: newSlot } of what moved.
  async function compactSlots(db, all, id) {
    const re = new RegExp('^/Res/profiles/' + id + '/deck(\\d+)\\.txt$');
    const slots = []; for (const k of Object.keys(all)) { const m = re.exec(k); if (m && all[k]) slots.push({ k, n: +m[1] }); }
    slots.sort((a, b) => a.n - b.n);
    const moved = {}; let next = 1; const tx = db.transaction('files', 'readwrite'), os = tx.objectStore('files');
    for (const s of slots) {
      if (s.n === 1 && /^#HUB:1/m.test(new TextDecoder().decode(new Uint8Array(all[s.k])))) { next = 2; continue; }
      const t = next++; if (t === s.n) continue;
      const nk = '/Res/profiles/' + id + '/deck' + t + '.txt';
      os.put(all[s.k], nk); os.delete(s.k); all[nk] = all[s.k]; delete all[s.k]; moved[s.n] = t;
    }
    if (Object.keys(moved).length) await idbDone(tx); else { try { tx.abort(); } catch (_e) { /* nothing to do */ } }
    return moved;
  }
  async function loadMine() {
    MINE = [];
    try {
      const db = await idbOpen();
      const all = await idbAll(db);
      try {
        const moved = await compactSlots(db, all, cur.id);
        const mm = /^my(\d+)$/.exec(cur.deck || ''); if (mm && moved[mm[1]]) { cur.deck = 'my' + moved[mm[1]]; save(); }
      } catch (_e) { /* could not renumber: the decks are still listed under their own numbers */ }
      db.close();
      const re = new RegExp('^/Res/profiles/' + cur.id + '/deck(\\d+)\\.txt$');
      for (const k of Object.keys(all)) {
        const m = re.exec(k); if (!m || !all[k]) continue;
        const txt = new TextDecoder().decode(new Uint8Array(all[k])); if (/^#HUB:1/m.test(txt)) continue;
        const nm = /^#NAME:(.*)$/m.exec(txt); let n = 0, cn = 0; const cmds = [], desc = [];
        for (const ln0 of txt.split(/\r?\n/)) {
          const ln = ln0.trim(); if (!ln) continue;
          if (ln[0] !== '#') { const q2 = /\*\s*(\d+)\s*$/.exec(ln); n += q2 ? +q2[1] : 1; continue; }
          if (/^#CMD:/.test(ln)) {                                                     // the commander counts too, as it does for the ready-made Commander decks
            const q3 = /\*\s*(\d+)\s*$/.exec(ln); cn += q3 ? +q3[1] : 1;
            const c = ln.slice(5).replace(/\s*\*\s*\d+\s*$/, '').replace(/\s+\([A-Za-z0-9]{2,6}\)\s*$/, '').trim();
            if (c && !/^\d+$/.test(c)) cmds.push(c);                                   // the deck editor saves a commander as its card number: no name to show for that
          }
          const dm = /^#DESC:(.*)$/.exec(ln); if (dm && dm[1].trim()) desc.push(dm[1].trim());
        }
        const ds = desc.join(' '), imported = /\bimported from\b/i.test(ds);
        MINE.push({ n: 'my' + m[1], slot: +m[1], name: (nm && nm[1].trim()) || 'Deck ' + m[1], desc: ds || 'Built in the deck editor.', cols: '', sig: cmds[0] || '', cmd: cmds.join(' + '), cmdNames: cmds, imported, size: n + cn, cmdN: cn, lib: n, cards: [], raw: txt, mine: true, fmt: cn ? 'commander' : '' });
      }
      MINE.sort((a, b) => a.slot - b.slot);                                          // deck2 before deck10
    } catch (_e) { /* no saved decks yet */ }
    // the colours of a Commander deck of the player's are its commanders' colours (the engine's own card list, mtg/cardnames.json, via deckimport.js):
    // so the colour pips and the colour filter treat them like the ready-made ones
    const cmdMine = MINE.filter((d) => d.cmdNames.length);
    if (cmdMine.length && window.__mtgImport && window.__mtgImport.loadDB) {
      try {
        await window.__mtgImport.loadDB();
        for (const d of cmdMine) {
          let mask = 0; for (const c of d.cmdNames) { const h = window.__mtgImport.find(c); if (h) mask |= (h.k & 31); }
          d.cols = COLS.filter((c, i) => mask & (1 << i)).join('');
        }
      } catch (_e) { /* the card list did not load: the decks are listed without colours */ }
    }
  }
  // "100 cards" is ALWAYS the commander plus the library, and says so
  const countText = (d) => d.cmdN ? d.size + ' cards: ' + (d.cmdN === 1 ? 'commander' : d.cmdN + ' commanders') + ' + ' + d.lib + ' library' : d.size + ' cards';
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
    // the computer plays ready-made decks only (its deck is the engine's ai/baka/deck<n>.txt); in Commander each option names the commander it plays
    o.innerHTML = '<option value="0">' + (cm ? 'Random Commander deck' : 'Random computer deck') + '</option>' + DECKS.filter((d) => !!d.fmt === cm).map((d) => '<option value="' + d.n + '">' + esc(d.name) + (cm && d.cmd && d.name.indexOf(d.cmd) < 0 ? ' - ' + esc(d.cmd) : '') + '</option>').join('');
  }
  const COL = { W: '#e9dfb8', U: '#3b82f6', B: '#6b6180', R: '#ef4444', G: '#3f9f5f', C: '#9ca3af' };
  function baseArt(el, d) {
    const cs = d.cols ? [...d.cols].filter((c) => COL[c]) : []; const list = cs.length ? cs : ['C'];
    const stops = list.length === 1 ? [COL[list[0]], '#10141f'] : list.map((c) => COL[c]);
    el.style.backgroundImage = 'linear-gradient(135deg,' + stops.join(',') + ')'; el.style.opacity = '1';
    const t = document.createElement('span'); t.className = 'artname'; t.textContent = d.sig || d.name; el.appendChild(t);
  }
  function drawDecks() {
    const s = $('dsearch').value.trim().toLowerCase(); const g = $('deckgrid'); g.after($('deckinfo')); g.innerHTML = '';   // the preview panel is taken out of the grid before it is cleared
    const cm = isCmd(); const tiles = [];
    const list = pool().filter((d) => !!d.fmt === cm && (!s || (d.name + ' ' + d.sig + ' ' + (d.cmd || '')).toLowerCase().includes(s)) && [...fcols].every((c) => d.cols.includes(c)));
    $('dcount').textContent = list.length + ' deck' + (list.length === 1 ? '' : 's');
    // the player's own decks come first under their own heading, each with a tag saying where it came from (imported / built in the editor);
    // in a Commander list every tile names its commander
    const mineN = list.filter((d) => d.mine).length, head = (t) => { const h = document.createElement('h3'); h.className = 'step dsec'; h.style.gridColumn = '1 / -1'; h.style.margin = '6px 0 0'; h.textContent = t; g.appendChild(h); };
    list.forEach((d, i) => {
      if (mineN && i === 0) head('Your decks (' + mineN + ')');
      if (mineN && i === mineN) head('Ready-made decks (' + (list.length - mineN) + ')');
      const b = document.createElement('button'); b.type = 'button'; b.className = 'card dk' + (sel && sel.n === d.n ? ' sel' : '') + (d.mine ? ' mine' : '');
      const tag = d.mine ? (d.imported ? 'Imported by you' : 'Built by you') : 'Ready-made';
      const who = cm ? (d.cmd ? 'Commander: ' + esc(d.cmd) : (d.cmdN ? 'Commander deck' : '')) : (d.mine ? '' : esc(d.sig));
      b.innerHTML = '<div class="art" data-card="' + esc(d.sig) + '"></div><div class="meta"><b>' + esc(d.name) + '</b>' +
        '<span class="dtag" style="display:inline-block;margin:3px 0 2px;padding:1px 8px;border-radius:999px;font-size:12px;' + (d.mine ? 'background:#1d3a2a;border:1px solid #3f9f5f;color:#bff0cf' : 'background:#1c2333;border:1px solid var(--line);color:var(--dim)') + '">' + tag + '</span>' +
        '<small style="display:block">' + (who ? who + ' &middot; ' : '') + countText(d) + '</small><div class="pips">' + (d.cols ? [...d.cols].map((c) => pip(c)).join('') : pip('C')) + '</div></div>';
      b.addEventListener('click', () => pickDeck(d)); g.appendChild(b); tiles.push({ d, b });
      baseArt(b.querySelector('.art'), d);                                          // a colour wash of the deck's colours + the card name, until (or instead of) the real picture
      if (!d.sig) return; if (io) io.observe(b.querySelector('.art')); else wantArt(b.querySelector('.art'), d.sig);
    });
    placeInfo();
  }
  // the preview of the picked deck sits in the grid, full width, right under the row the picked tile is in (not at the very end of the list)
  function placeInfo() {
    const g = $('deckgrid'), info = $('deckinfo'); if (info.hidden || !sel) return;
    if (info.parentNode === g) g.after(info);                                          // measure the rows without the panel in them
    const tiles = [...g.querySelectorAll(':scope > .dk')]; const i = tiles.findIndex((t) => t.classList.contains('sel')); if (i < 0) { info.hidden = true; return; }
    // the last tile on the picked tile's row (rows are read from the layout: the "Your decks" / "Ready-made decks" headings break the plain index maths)
    const top = tiles[i].offsetTop; let last = i; while (last + 1 < tiles.length && tiles[last + 1].offsetTop === top) last++;
    info.style.gridColumn = '1 / -1'; info.style.marginTop = '0'; g.insertBefore(info, tiles[last].nextSibling);
  }
  window.addEventListener('resize', () => { if ($('v-decks') && !$('v-decks').hidden) placeInfo(); });
  function pickDeck(d, quiet) {
    sel = d; cur.deck = d.n; save();
    const cmdNames = d.mine ? d.cmdNames : (d.cmd ? [d.cmd] : []);
    $('deckinfo').hidden = false; $('dname').textContent = d.name;
    $('ddesc').textContent = (d.mine ? (d.imported ? 'Your deck, imported. ' : 'Your deck. ') : 'Ready-made deck. ') + countText(d) + (d.desc ? ' - ' + d.desc : '');
    $('dlist').textContent = (cmdNames.length ? 'Commander: ' + cmdNames.join(' + ') + '\n\nLibrary:\n' : (d.cmdN ? 'Commander deck\n\nLibrary:\n' : '')) + (d.mine ? d.raw.split(/\r?\n/).filter((l) => l && l[0] !== '#').join('\n') : d.cards.map((c) => c[1] + ' ' + c[0]).join('\n'));
    $('goBtn').disabled = false; $('goBtn').textContent = (purpose === 'solo' || purpose === 'commander') ? 'Play with ' + d.name : (purpose === 'join' ? 'Join the game with ' + d.name : 'Continue with ' + d.name);
    drawDecks();
    if (!quiet) { const info = $('deckinfo'); try { info.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_e) { info.scrollIntoView(); } }
  }
  function setPurpose(p) {
    purpose = p; sel = null; if ((p === 'join' || p === 'host') && pending) onlineFmt = pending.fmt || '';
    const net = p === 'online' || p === 'join' || p === 'host'; $('fmtwrap').hidden = !(net && ONLINE_COMMANDER); $('fmt').value = onlineFmt; $('fmt').disabled = p !== 'online'; $('deckinfo').hidden = true; $('goBtn').disabled = true; $('goBtn').textContent = 'Choose a deck';
    $('oppwrap').hidden = p !== 'solo' && p !== 'commander';
    $('deckTitle').textContent = p === 'solo' ? 'Choose your deck' : (isCmd() ? 'Choose your Commander deck' : 'Choose your deck for the match');
    $('deckSub').textContent = p === 'solo' ? 'Pick a ready-made deck, then who you play against.' : p === 'commander' ? 'Each deck has its commander in the command zone. Then pick who you play against.' : (p === 'join' ? (onlineFmt === 'commander' ? 'Your friend chose Commander. Pick a Commander deck, then you join the game.' : 'Your friend is waiting. Pick a deck, then you join the game.') : (onlineFmt === 'commander' ? 'Commander: each deck has its commander in the command zone, 40 life. Pick a deck, then you get a link to send.' : 'Pick a format and a deck, then you get a link to send.'));
    view('v-decks');
    loadDecks().then(loadMine).then(() => { fillOpp(); drawDecks(); const d = pool().find((x) => x.n === cur.deck && !!x.fmt === isCmd()); if (d) pickDeck(d, true); });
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
    $('cancelNew').addEventListener('click', () => { $('newform').hidden = true; $('newerr').textContent = ''; });
    $('newname').addEventListener('input', () => { $('newerr').textContent = ''; });
    $('newname').addEventListener('keydown', (e) => { if (e.key === 'Enter') create(); });
    $('switchBtn').addEventListener('click', () => { cur = null; renderProfiles(); view('v-profile'); });
    $('backHub').addEventListener('click', () => (pending ? view('v-profile') : renderHub()));
    $('backDecks').addEventListener('click', () => setPurpose(purpose));
    $('dsearch').addEventListener('input', () => DECKS && drawDecks());
    $('goBtn').addEventListener('click', go);
    $('fmt').addEventListener('change', () => { onlineFmt = $('fmt').value === 'commander' ? 'commander' : ''; setPurpose('online'); });
    $('leaveBtn').addEventListener('click', leave);
    $('resBtn').addEventListener('click', leave);
    const fs = document.createElement('button'); fs.type = 'button'; fs.textContent = 'Fullscreen'; if (!document.fullscreenEnabled) fs.hidden = true;                  // iPhone Safari cannot fullscreen a page: no dead button
    fs.addEventListener('click', () => { const s = matchMedia('(pointer:coarse)').matches ? document.documentElement : $('stage'); try { document.fullscreenElement ? document.exitFullscreen() : s.requestFullscreen(); } catch (_e) { /* ignore */ } }); $('hud').appendChild(fs);
    if (cjoin && !pending) { const b = $('invitebanner'); b.hidden = false; b.textContent = 'You have been invited to a Commander table. Pick your player, then your deck.'; }
    if (pending) { const b = $('invitebanner'); b.hidden = false; b.textContent = pending.kind === 'join' ? 'You have been invited to a game. Pick your player to continue.' : 'Pick your player to reopen your game.'; }
    renderProfiles(); view('v-profile');
    // test seam: ?player=Name picks (or makes) that player so a script can skip the first screen; a visitor never sees it
    const want = q.get('player');
    if (want) { let p = store.list.find((x) => x.name === want); if (!p) { p = { id: slug(want), name: want, pip: 'G', w: 0, l: 0, deck: 0 }; store.list.push(p); save(); } choose(p); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
