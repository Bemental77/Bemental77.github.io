// mtg/ironsmith.js - the hub's Commander screen: Commander is played on the Ironsmith table (/commander/, 2 to 4 players, real card text), and this screen
// is how a player gets there with the right deck: pick a ready-made deck (mtg/decks.json, the 19 "#CMD:" decks), one of their own saved decks (the editor's
// and imported ones, from IndexedDB through hub.js) or paste a list / Scryfall link; then make a table, practise alone, or join a friend's table.
// The table is a separate self-hosted app on the same origin, so the hub hands it things through localStorage before it opens:
//   ironsmith-player-name-v1       = the player's name (the lobby's "Your Name" box)
//   ironsmith.defaultLobbyDeck.v1  = { deckText, commanderText, updatedAt } (the lobby's Main Deck and Commander(s) boxes)
// (the key names and the shape are read from the table's own code, commander/assets/index-D-T_zLM3.js, and were checked in a headless run.)
// and one query string: /commander/?table=commander[&seats=N][&solo=1]  (commander/deck-import.js opens the lobby, picks the format and seats, or starts
// the Goldfish practice table) or /commander/?lobby=<id> (join a friend's table).
// It also remembers the last deck per player here, so the next visit is one tap.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var NAME_KEY = 'ironsmith-player-name-v1', DECK_KEY = 'ironsmith.defaultLobbyDeck.v1', MINE = 'mtg.ironDeck.v1.';
  var hub = function () { return window.__mtgHub; };
  var imp = function () { return window.IronsmithDeckImport; };
  var COLS = { W: 'W', U: 'U', B: 'B', R: 'R', G: 'G' };
  var src = 'ready';                                                      // which tab: ready | mine | paste
  var sel = null;                                                         // { src, key, name } the deck picked from a list
  var last = null;                                                        // the last parse() result of the deck text
  var readyDecks = [], mineDecks = [], joinId = '', fitNote = '';
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  function read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_e) { return null; } }
  function write(k, v) { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); return true; } catch (_e) { return false; } }
  function deckOk(r) { return !!r && r.foundCommander && ((r.commanderCount === 1 && r.mainCount === 99) || (r.commanderCount === 2 && r.mainCount === 98)); }
  function cmdNames(r) { return r.commander.replace(/^\d+ /gm, '').split('\n').filter(Boolean); }

  // ---- decks from the hub's two lists -> the text the table reads ----
  var BASIC = /^(?:Snow-Covered )?(?:Plains|Island|Swamp|Mountain|Forest)$|^Wastes$/;
  var BASIC_OF = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };
  // A Commander deck on the table is the commander plus EXACTLY 99. Ten of the ready-made decks list 90 to 105 library cards, so they are brought to 99 with
  // basic lands only (and the player is told which): extra lands come off the biggest basic stack, missing ones are added to the basics the deck already runs.
  // Cards the table's Commander check REFUSED for these decks (read off the lobby's own messages for each of the 19 decks, in a headless run on the table's
  // card-legality snapshot 2026-12-11): five are banned in Commander, six it does not know by that name, five Myr are outside Graaz's colour identity.
  // The table will not start a match while a deck is refused, so these are swapped for basic lands, and the player is told which.
  var REFUSED = { 'Dockside Extortionist': 'banned', 'Primeval Titan': 'banned', 'Prophet of Kruphix': 'banned', 'Upheaval': 'banned', 'Mox Jet': 'banned',
    "Lim-Dul's Hex": 'not on the table', 'Phylath, World Sculpture': 'not on the table', 'Wing-Scarred Crag': 'not on the table', 'Grishnakh, Brash Instigator': 'not on the table',
    'Mauhur, Uruk-hai Captain': 'not on the table', 'Unlicenced Disintergration': 'not on the table', 'Copper Myr': 'outside the commander\'s colours', 'Gold Myr': 'outside the commander\'s colours',
    'Iron Myr': 'outside the commander\'s colours', 'Silver Myr': 'outside the commander\'s colours', 'Leaden Myr': 'outside the commander\'s colours' };
  function fitReady(d) {
    var cards = d.cards.map(function (c) { return { n: c[0], q: c[1] }; }), total = 0, dropped = [];
    cards = cards.filter(function (c) { if (REFUSED[c.n] && !(d.cmd === c.n)) { dropped.push(c.n + ' (' + REFUSED[c.n] + ')'); return false; } return true; });
    cards.forEach(function (c) { total += c.q; });
    var listed = d.cards.reduce(function (a, c) { return a + c[1]; }, 0), changed = {};
    var basics = cards.filter(function (c) { return BASIC.test(c.n); });
    while (total > 99) {
      basics.sort(function (a, b) { return b.q - a.q; });
      if (!basics.length || basics[0].q < 2) break;
      basics[0].q--; total--; changed[basics[0].n] = (changed[basics[0].n] || 0) - 1;
    }
    var k = 0;
    if (total < 99 && !basics.length) {                                   // no basics to grow: add the deck's own colours
      var cs = (d.cols || '').split('').filter(function (c) { return COLS[c]; });
      (cs.length ? cs : ['W']).forEach(function (c) { var e = { n: BASIC_OF[c], q: 0 }; cards.push(e); basics.push(e); });
    }
    while (total < 99 && basics.length) { var b = basics[k++ % basics.length]; b.q++; total++; changed[b.n] = (changed[b.n] || 0) + 1; }
    var bits = Object.keys(changed).filter(function (n) { return changed[n]; }).map(function (n) { return (changed[n] > 0 ? 'added ' : 'took out ') + Math.abs(changed[n]) + ' ' + n; });
    var note = (dropped.length ? 'The table refuses ' + dropped.join(', ') + ', so ' + (dropped.length === 1 ? 'it was' : 'they were') + ' swapped for basic lands. ' : '') + (bits.length ? 'A Commander deck is exactly 99 cards and this one lists ' + listed + (dropped.length ? ' (before the swaps)' : '') + ', so it was brought to 99 with basic lands: ' + bits.join(', ') + '.' : '');
    return { text: 'Commander\n1 ' + d.cmd + '\n\nDeck\n' + cards.filter(function (c) { return c.q > 0; }).map(function (c) { return c.q + ' ' + c.n; }).join('\n'), note: note };
  }
  // the editor's file: "#CMD:Name *1" lines for the commander(s), "Name *3" (or a bare name) for the library, other # lines are labels
  function mineText(d) {
    var cmd = [], lib = [];
    String(d.raw || '').split(/\r?\n/).forEach(function (l) {
      if (!l) return;
      var q = /\*\s*(\d+)\s*$/.exec(l), n = q ? +q[1] : 1;
      if (/^#CMD:/.test(l)) cmd.push(n + ' ' + l.replace(/^#CMD:/, '').replace(/\s*\*\s*\d+\s*$/, '').replace(/\s*\([A-Za-z0-9]{2,6}\)\s*$/, '').trim());
      else if (l[0] !== '#') lib.push(n + ' ' + l.replace(/\s*\*\s*\d+\s*$/, '').trim());
    });
    return 'Commander\n' + cmd.join('\n') + '\n\nDeck\n' + lib.join('\n');
  }

  function status(msg, kind) { var s = $('ironStatus'); s.textContent = msg; s.style.color = kind === 'bad' ? '#ff9b94' : kind === 'ok' ? '#9ad1a0' : '#c9d3ea'; }
  function pips(cols) { return (cols ? cols.split('') : ['C']).map(function (c) { return '<span class="pip ' + (COLS[c] ? c : 'C') + '">' + (COLS[c] ? c : '') + '</span>'; }).join(''); }

  // the deck text is in the box (#ironDeck, shown on the paste tab); this reads it, says what it found, and arms the buttons
  function check() {
    var I = imp(), t = $('ironDeck').value, nm = $('ironPickName');
    var arm = function (ok) {
      $('ironGo').disabled = !ok; $('ironSolo').disabled = !ok;
      $('ironJoin').disabled = !ok || !parseInvite($('ironInvite').value);
    };
    $('ironListBox').hidden = !t.trim() || src === 'paste';
    if (!I) { status('The deck reader did not load. Reload the page.', 'bad'); last = null; arm(false); return null; }
    if (!t.trim()) { last = null; nm.textContent = 'No deck chosen yet'; status(src === 'paste' ? 'Paste a decklist, or a Scryfall deck link.' : 'Pick a deck above.'); arm(false); return null; }
    var r = I.parse(t); last = r;
    nm.textContent = sel ? sel.name : (r.foundCommander ? 'Pasted list: ' + cmdNames(r).join(' + ') : 'Pasted list');
    var ok = deckOk(r), bits = [];
    if (ok) bits.push('Right size: ' + r.mainCount + '/' + (r.commanderCount === 2 ? 98 : 99) + ' cards plus the commander' + (r.commanderCount === 2 ? 's' : '') + ' ' + cmdNames(r).join(' + ') + '. The table then checks banned cards and colours, and says so in the lobby.');
    else {
      bits.push(r.foundCommander ? 'Commander: ' + cmdNames(r).join(' + ') + '.' : 'No commander found.');
      bits.push(r.mainCount + ' cards in the main deck.');
      if (r.foundCommander) bits.push('A Commander deck is 99 cards plus the commander (98 with two commanders), so this one cannot be used yet.');
      else bits.push('Put the commander under a "Commander" heading, on its own line after a blank line, or in the sideboard.');
    }
    var extra = (fitNote ? ' ' + fitNote : '') + (r.notes.length ? ' ' + r.notes.join(' ') : '');
    status(bits.join(' ') + extra, ok ? 'ok' : 'bad');
    $('ironListText').textContent = (r.commander ? 'Commander:\n' + r.commander + '\n\n' : '') + r.main;
    arm(ok);
    return r;
  }

  function setText(text, note) { fitNote = note || ''; $('ironDeck').value = text; check(); }

  // ---- the three tabs ----
  function drawTabs() {
    ['ready', 'mine', 'paste'].forEach(function (k) { var b = $('ironTab' + k[0].toUpperCase() + k.slice(1)); b.setAttribute('aria-selected', src === k ? 'true' : 'false'); });
    $('ironList').hidden = src === 'paste'; $('ironPaste').hidden = src !== 'paste';
  }
  function drawList() {
    var box = $('ironList'); box.innerHTML = '';
    var list = src === 'ready' ? readyDecks : mineDecks;
    if (!list.length) { var e = document.createElement('div'); e.className = 'cempty'; e.textContent = src === 'mine' ? 'No saved Commander decks yet. Import one from the home screen (Import a deck), build one in the deck editor, or paste a list on the next tab.' : 'Loading the ready-made decks...'; box.appendChild(e); return; }
    list.forEach(function (d) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'card cdk'; b.setAttribute('role', 'listitem'); b.dataset.key = d.n;
      b.setAttribute('aria-pressed', sel && sel.src === src && sel.key === d.n ? 'true' : 'false');
      b.innerHTML = '<b>' + esc(d.name) + '</b><small>' + esc(d.cmd || '') + '</small><div class="pips">' + pips(d.cols) + '</div>';
      b.addEventListener('click', function () { choose(d); });
      box.appendChild(b);
    });
  }
  function choose(d) {
    sel = { src: src, key: d.n, name: d.name };
    if (src === 'ready') { var f = fitReady(d); setText(f.text, f.note); } else setText(mineText(d));
    drawList();
    try { $('ironPick').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_e) { /* ignore */ }
  }
  function setSrc(k) {
    src = k; drawTabs();
    if (k === 'paste') { sel = null; fitNote = ''; check(); return; }
    drawList();
    var d = sel && sel.src === k ? (k === 'ready' ? readyDecks : mineDecks).filter(function (x) { return x.n === sel.key; })[0] : null;
    if (d) choose(d); else { sel = null; setText(''); }
  }

  // ---- invite links ----
  function parseInvite(v) {
    v = String(v || '').trim(); if (!v) return '';
    var m = /[?&]lobby=([^&#\s]+)/i.exec(v); if (m) return decodeURIComponent(m[1]);
    return /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(v) ? v : '';
  }
  function inviteInput() {
    var v = $('ironInvite').value.trim(), id = parseInvite(v);
    $('ironInviteMsg').textContent = v && !id ? 'That is not a table link. It should look like https://caseybement.com/commander/?lobby=...' : '';
    $('ironJoin').disabled = !(id && deckOk(last));
  }

  async function fromLink() {
    var I = imp(), u = $('ironLink').value.trim();
    if (!u) { status('Paste a deck link first.', 'bad'); return; }
    $('ironFetch').disabled = true; status('Getting the deck...');
    try {
      var txt = await I.fetchLink(u);
      sel = null; fitNote = ''; $('ironDeck').value = txt; check();
    } catch (e) {
      // two different failures: the request never got an answer the page may read (a TypeError: offline, blocked, or Scryfall refusing without
      // the headers a browser needs, which it does when it rate-limits), or Scryfall answered and said no (its message names the status)
      if (e instanceof TypeError) status(navigator.onLine === false ? 'You are offline, so the deck link cannot be fetched. Connect, or paste the deck text above.' : 'Could not reach Scryfall (no reply the browser could read: the connection failed, or Scryfall is limiting requests and refused). Try again in a minute, or copy the deck as text and paste it above.', 'bad');
      else status(e.message || 'Could not get that deck.', 'bad');
    }
    $('ironFetch').disabled = false;
  }

  // hand the deck and the name to the table, then open it. mode: 'table' (make a lobby), 'solo' (Goldfish practice), 'join' (a friend's lobby), 'none' (no deck)
  function go(mode) {
    var p = hub().cur(), r = mode === 'none' ? null : (last || check());
    if (mode !== 'none' && !deckOk(r)) return;                            // never hand the table a deck that is not a full Commander deck
    var id = mode === 'join' ? (joinId || parseInvite($('ironInvite').value)) : '';
    if (mode === 'join' && !id) return;
    write(NAME_KEY, p.name);
    if (r) {
      write(DECK_KEY, { deckText: r.main, commanderText: r.commander, updatedAt: Date.now() });
      write(MINE + p.id, { text: $('ironDeck').value, src: src, key: sel ? sel.key : '', name: sel ? sel.name : '', at: Date.now() });
    }
    // a friend who first opened the bare invite link has a saved seat for that table (name Alice, no deck) that the table would resume: drop it so the chosen name and deck apply
    if (mode === 'join') { try { localStorage.removeItem('ironsmith-peerjs-resume-v1:' + id); } catch (_e) { /* ignore */ } }
    location.href = mode === 'join' ? '/commander/?lobby=' + encodeURIComponent(id) + '&from=magic'
      : mode === 'solo' ? '/commander/?table=commander&solo=1'
      : '/commander/?table=commander' + (mode === 'table' ? '&seats=' + (+$('ironSeats').value || 4) : '');
  }

  // opts.join = a table id: the screen is for choosing a deck and joining that table. Returns true when it opened (hub.js then leaves the home screen alone).
  function open(opts) {
    var p = hub() && hub().cur();
    if (!p) { location.href = '/commander/'; return false; }
    joinId = opts && opts.join ? String(opts.join) : '';
    $('ironName').textContent = p.name;
    $('v-iron').classList.toggle('joining', !!joinId);
    var jb = $('ironJoinBanner'); jb.hidden = !joinId; jb.textContent = joinId ? 'You are joining a friend\'s Commander table. Pick your deck, then press Join with this deck.' : '';
    $('ironInvite').value = joinId ? location.origin + '/commander/?lobby=' + joinId : ''; $('ironInviteMsg').textContent = '';
    $('ironLink').value = ''; $('ironDeck').value = ''; sel = null; fitNote = '';
    var saved = read(MINE + p.id) || {}, seed = saved.text || '';
    if (!seed) { var dd = read(DECK_KEY); if (dd && (dd.commanderText || dd.deckText)) seed = 'Commander\n' + (dd.commanderText || '') + '\n\nDeck\n' + (dd.deckText || ''); }
    src = saved.src === 'mine' || saved.src === 'paste' ? saved.src : (seed && !saved.src ? 'paste' : 'ready');
    drawTabs(); drawList(); hub().view('v-iron'); check();
    Promise.all([hub().decks(), hub().mine()]).then(function (res) {
      readyDecks = (res[0] || []).filter(function (d) { return d.fmt; }); mineDecks = (res[1] || []).filter(function (d) { return d.cmdN; });
      $('ironNReady').textContent = readyDecks.length; $('ironNMine').textContent = mineDecks.length;
      if (src === 'paste') { $('ironDeck').value = seed; check(); return; }
      var list = src === 'ready' ? readyDecks : mineDecks, d = list.filter(function (x) { return x.n === saved.key; })[0];
      drawList();
      if (d) { sel = { src: src, key: d.n, name: d.name }; if (src === 'ready') { var f = fitReady(d); setText(f.text, f.note); } else setText(mineText(d)); drawList(); } else check();
    });
    return true;
  }

  // Ironsmith has no computer player (its Goldfish seat only passes and answers its own choices: commander/assets/index-D-T_zLM3.js, function cSe), so a
  // game of Commander against the computer is the hub's other Commander tile (#t-commander, Wagic). Say so here and make it one tap away.
  function aboutComputer() {
    var a = $('ironAbout'); if (!a || a.querySelector('#ironVsCpu')) return;
    a.innerHTML = 'Play with friends: pick your deck, make a table, send the link. Nobody else yet? Practise alone. This table has <b>no computer opponent</b>: '
      + 'an empty seat only passes. To play Commander against the computer, use <button type="button" id="ironVsCpu" style="background:none;border:0;padding:0;margin:0;min-height:0;font:inherit;font-weight:700;color:#ffd978;text-decoration:underline;cursor:pointer">Commander against the computer</button>.';
    $('ironVsCpu').addEventListener('click', function () { hub().home(); var t = $('t-commander'); if (t) t.click(); });
  }
  function init() {
    if (!$('v-iron')) return;
    aboutComputer();
    $('ironBack').addEventListener('click', function () { hub().home(); });
    $('ironTabs').addEventListener('click', function (e) { var b = e.target.closest('button[data-src]'); if (b) setSrc(b.dataset.src); });
    $('ironDeck').addEventListener('input', function () { sel = null; fitNote = ''; check(); });
    $('ironDeck').addEventListener('paste', function () { setTimeout(function () { sel = null; fitNote = ''; check(); }, 0); });
    $('ironFetch').addEventListener('click', fromLink);
    $('ironLink').addEventListener('keydown', function (e) { if (e.key === 'Enter') fromLink(); });
    $('ironGo').addEventListener('click', function () { go('table'); });
    $('ironSolo').addEventListener('click', function () { go('solo'); });
    $('ironJoin').addEventListener('click', function () { go('join'); });
    $('ironInvite').addEventListener('input', inviteInput);
    $('ironSkip').addEventListener('click', function (e) { e.preventDefault(); go('none'); });
  }
  window.__mtgIron = { open: open, check: check, go: go, fitReady: fitReady, mineText: mineText };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
