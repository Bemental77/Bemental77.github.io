// mtg/deckimport.js - "Import a deck" on the Magic hub: paste a decklist (Moxfield / Archidekt / MTGO / Arena / Scryfall text) or a Scryfall deck link,
// and it becomes a saved deck of the current player, listed under "Your decks" and in the deck editor.
//  * The text is read by IronsmithDeckImport.parse (commander/deck-import.js): sections, "1x Name (SET) 123" lines, // comments, tags.
//  * Every name is looked up in mtg/cardnames.json, the engine's own card list (tools/mtg_cardnames.mjs reads it out of mtg/wagic.data). A name it
//    does not know is REPORTED on screen, not dropped silently. Accents, curly quotes, "A / B" vs "A // B" and a double-faced card's front name are matched.
//  * The deck is written the way page.js persists decks: a file /Res/profiles/<player>/deckN.txt as a record in IndexedDB 'wagic-userdata'
//    (store 'files'); the engine puts it back before it boots. Slots already used (including the hub's own deck1) are never touched.
//  * The commander is saved as "#CMD:Name *1", the same as the 19 ready-made Commander decks (mtg/decks.json cmdRaw).
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var hub = function () { return window.__mtgHub; };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  // ---- the engine's card list ----
  var DB = null, DBP = null;
  function norm(s) {
    return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/æ/gi, 'ae').toLowerCase()
      .replace(/[‘’ʼ`´]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―]/g, '-')
      .replace(/'/g, '')                                              // Wayfarer's / Wayfarers: an apostrophe is never what tells two cards apart
      .replace(/\s*\/{1,3}\s*/g, ' // ').replace(/\s+/g, ' ').trim();
  }
  function loadDB() {
    if (DB) return Promise.resolve(DB);
    if (DBP) return DBP;
    DBP = fetch('/mtg/cardnames.json').then(function (r) { if (!r.ok) throw new Error('card list ' + r.status); return r.json(); }).then(function (j) {
      var exact = new Map(), front = new Map(), cmd = new Set(j.c);
      j.n.forEach(function (n, i) { var k = norm(n); if (!exact.has(k)) exact.set(k, { name: n, cmd: cmd.has(i), k: j.k ? parseInt(j.k[i], 36) : 0 }); });
      j.n.forEach(function (n) { var p = n.indexOf(' // '); if (p > 0) { var f = norm(n.slice(0, p)); if (!exact.has(f) && !front.has(f)) front.set(f, exact.get(norm(n))); } });
      DB = { exact: exact, front: front, count: j.n.length };
      return DB;
    });
    DBP.catch(function () { DBP = null; });
    return DBP;
  }
  // a name as written on a deck site -> { name: the engine's spelling, cmd: may be a commander } or null
  function find(raw) {
    var tries = [raw], s = String(raw);
    // "Sol Ring (CMM) 400", "Sol Ring (CMM)", "Sol Ring *F*", "Sol Ring #tag": strip what a printing adds
    for (var i = 0; i < 4; i++) {
      var t = s.replace(/\s+\*[a-z]\*\s*$/i, '').replace(/\s+\([A-Za-z0-9]{2,6}\)(?:\s+[\w★*-]+)?\s*$/, '').replace(/\s+#.*$/, '').replace(/\s*\[[^\]]*\]\s*$/, '').trim();
      if (t === s) break; s = t; tries.push(s);
    }
    for (var j = 0; j < tries.length; j++) {
      var k = norm(tries[j]), hit = DB.exact.get(k) || DB.front.get(k);
      if (!hit && k.indexOf(' // ') > 0) { var fr = k.slice(0, k.indexOf(' // ')); hit = DB.exact.get(fr) || DB.front.get(fr); }   // a double-faced card written with both faces
      if (hit) return hit;
    }
    return null;
  }
  function lines(txt) {                                                // "2 Sol Ring" lines of parse() output -> [{qty,name}]
    var out = []; String(txt || '').split('\n').forEach(function (l) { var m = /^(\d+) (.+)$/.exec(l); if (m) out.push({ qty: +m[1], name: m[2] }); });
    return out;
  }
  function resolve(list) {
    var got = new Map(), bad = new Map(), n = 0;
    list.forEach(function (e) {
      var h = find(e.name);
      if (h) { var g = got.get(h.name); if (g) g.qty += e.qty; else got.set(h.name, { name: h.name, qty: e.qty, cmd: h.cmd, k: h.k }); n += e.qty; }
      else bad.set(e.name, (bad.get(e.name) || 0) + e.qty);
    });
    return { cards: Array.from(got.values()), missing: Array.from(bad).map(function (a) { return { name: a[0], qty: a[1] }; }), count: n };
  }

  // "Commander" heading, the commander line(s), a blank line, then the 99 with no heading of their own: parse() would read the 99 as more commanders,
  // so a "Deck" heading is put in at that blank line.
  function addDeckHeading(text) {
    var L = String(text).replace(/\r\n?/g, '\n').split('\n'), HEAD = /^\s*(?:\/\/+|#+|=+|\*+|\[)?\s*(commanders?|cmdrs?|command\s*zone)\s*(?:\(\d+\))?\s*:?\s*(?:=+|\*+|\])?\s*$/i, CARD = /^\s*\d+\s*x?\s+\S/i;
    for (var i = 0; i < L.length; i++) {
      if (!HEAD.test(L[i])) continue;
      var j = i + 1; while (j < L.length && L[j].trim() && CARD.test(L[j])) j++;                        // the commander block
      if (j >= L.length || L[j].trim() || j === i + 1) return text;                                  // no blank line after the block: nothing to do
      var k = j; while (k < L.length && !L[k].trim()) k++;
      if (k < L.length && CARD.test(L[k])) { L.splice(k, 0, 'Deck'); return L.join('\n'); }          // a card line, not a heading, follows
      return text;
    }
    return text;
  }

  // ---- read + check what is in the boxes ----
  // returns { deck, report } ; deck is null when there is nothing to save
  function analyse(text, cmdName) {
    var I = window.IronsmithDeckImport;
    if (!I) throw new Error('The deck reader did not load. Reload the page.');
    var p = I.parse(addDeckHeading(text)), notes = p.notes.filter(function (x) { return !/^Commander has no sideboard/.test(x); });
    var main = lines(p.main), cmds = lines(p.commander), side = lines(p.sideboard);
    if (!cmds.length && cmdName && cmdName.trim()) {                    // the player named the commander because the list did not mark one
      cmds = [{ qty: 1, name: cmdName.trim() }]; notes = notes.filter(function (x) { return !/no commander marked/.test(x); });
      var f = find(cmdName.trim()), k = f ? f.name : null, taken = false;
      main = main.filter(function (e) { var g = find(e.name); if (!taken && g && k && g.name === k) { taken = true; if (e.qty > 1) { e.qty--; return true; } return false; } return true; });   // the commander is not also in the 99
    }
    var rm = resolve(main), rc = resolve(cmds), rs = resolve(side);
    var cm = [], problems = [];
    rc.cards.forEach(function (c) { if (c.cmd) cm.push(c); else problems.push(c.name + ' cannot be a commander in this engine (it must be a legendary creature, a Background, or say it can be your commander).'); });
    rc.missing.forEach(function (c) { problems.push('Commander "' + c.name + '" is not in the engine\'s card list.'); });
    if (cm.length > 2) { problems.push('A deck has at most two commanders (Partner or Background).'); cm = cm.slice(0, 2); }
    // What the engine does when a Commander game starts (MTGGameZones.cpp:75-125): a non-basic card with no colour in common with the commander is left
    // out of the library, and so is every copy after the first of a non-basic card. Only the cost colours are known here, so "off colour" is a likely
    // list, not a certain one (the engine also looks at mana symbols in the card's text, which can only let more cards through).
    var dupes = [], off = [];
    if (cm.length) {
      var cmask = cm.reduce(function (a, c) { return a | (c.k & 31); }, 0);
      rm.cards.forEach(function (c) { if (c.k & 32) return; if (c.qty > 1) dupes.push(c); if ((c.k & 31) && !((c.k & 31) & cmask)) off.push(c); });
    }
    if (problems.length > 4) problems = problems.slice(0, 4).concat(['... and ' + (problems.length - 4) + ' more like these.']);
    var rep = { dupes: dupes, off: off, mainFound: rm.count, mainMissing: rm.missing, sideFound: rs.count, sideMissing: rs.missing, commander: cm, problems: problems, notes: notes, asked: cmds.length > 0, db: DB.count };
    if (!rm.cards.length && !cm.length) return { deck: null, report: rep };
    return { deck: { main: rm.cards, side: rs.cards, cmd: cm }, report: rep };
  }

  function deckFile(name, d, source) {
    var o = ['#NAME:' + name, '#DESC:' + (d.cmd.length ? 'Commander deck' : 'Deck') + ' imported from ' + source];
    d.cmd.forEach(function (c) { o.push('#CMD:' + c.name + ' *1'); });
    d.main.forEach(function (c) { o.push(c.name + ' *' + c.qty); });
    if (!d.cmd.length) d.side.forEach(function (c) { o.push('#SB:' + c.name + ' *' + c.qty); });
    return o.join('\n') + '\n';
  }

  // ---- saving: IndexedDB 'wagic-userdata' / 'files' (the store page.js persists the engine's profile files in) ----
  function idb() {
    return new Promise(function (res, rej) { var r = indexedDB.open('wagic-userdata', 1); r.onupgradeneeded = function () { r.result.createObjectStore('files'); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; });
  }
  async function saveDeck(profile, text) {
    var db = await idb();
    try {
      // the engine lists a profile's decks from deck1 upwards and stops at the first gap, so the lowest free slot is used (a record whose value is null is a deletion note, so free)
      var used = await new Promise(function (res, rej) { var u = {}, c = db.transaction('files').objectStore('files').openCursor(); c.onsuccess = function () { var k = c.result; if (k) { if (k.value !== null) u[k.key] = 1; k.continue(); } else res(u); }; c.onerror = function () { rej(c.error); }; });
      var slot = 1; while (used['/Res/profiles/' + profile + '/deck' + slot + '.txt']) slot++;
      var bytes = new TextEncoder().encode(text);
      await new Promise(function (res, rej) { var tx = db.transaction('files', 'readwrite'); tx.objectStore('files').put(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '/Res/profiles/' + profile + '/deck' + slot + '.txt'); tx.oncomplete = res; tx.onerror = function () { rej(tx.error); }; tx.onabort = function () { rej(tx.error); }; });
      return slot;
    } finally { db.close(); }
  }

  // ---- the screen ----
  var last = null, saved = null, busy = false;
  function show(msg, kind) { var s = $('impStatus'); s.textContent = msg; s.style.color = kind === 'bad' ? '#ff9b94' : kind === 'ok' ? '#9ad1a0' : '#c9d3ea'; }
  function list(items, fmt) { return '<ul style="margin:4px 0 0;padding-left:20px">' + items.map(fmt).join('') + '</ul>'; }
  function render(r) {
    var h = '';
    if (r.commander.length) h += '<div>Commander: <b>' + r.commander.map(function (c) { return esc(c.name); }).join(' + ') + '</b></div>';
    h += '<div>' + r.mainFound + ' card' + (r.mainFound === 1 ? '' : 's') + ' found in the engine' + (r.sideFound && !r.commander.length ? ', ' + r.sideFound + ' in the sideboard' : '') + '.</div>';
    if (r.commander.length && r.mainFound !== 99 && r.mainFound !== 98) h += '<div style="color:#f0c674">A Commander deck is 99 cards plus the commander (98 with two); this one has ' + r.mainFound + '.</div>';
    var miss = r.mainMissing.concat(r.sideMissing.map(function (c) { return { name: c.name + ' (sideboard)', qty: c.qty }; }));
    if (miss.length) h += '<div style="color:#ff9b94;margin-top:6px"><b>' + miss.reduce(function (a, c) { return a + c.qty; }, 0) + ' card' + (miss.length === 1 && miss[0].qty === 1 ? '' : 's') + ' not in the engine, so NOT in the saved deck:</b>' + list(miss, function (c) { return '<li>' + (c.qty > 1 ? c.qty + ' ' : '') + esc(c.name) + '</li>'; }) + '</div>';
    if (r.off.length) h += '<div style="color:#f0c674;margin-top:6px"><b>' + r.off.length + ' card' + (r.off.length === 1 ? ' shares' : 's share') + ' no colour with the commander. The game leaves these out of the library when a Commander game starts:</b>' + list(r.off, function (c) { return '<li>' + esc(c.name) + '</li>'; }) + '</div>';
    if (r.dupes.length) h += '<div style="color:#f0c674;margin-top:6px"><b>Commander allows one copy of each card except basic lands. The game keeps one copy of:</b>' + list(r.dupes, function (c) { return '<li>' + c.qty + ' ' + esc(c.name) + '</li>'; }) + '</div>';
    if (r.problems.length) h += '<div style="color:#ff9b94;margin-top:6px">' + r.problems.map(esc).join('<br>') + '</div>';
    if (r.notes.length) h += '<div style="color:var(--dim)">' + r.notes.map(esc).join(' ') + '</div>';
    $('impReport').innerHTML = h;
  }
  async function check() {
    saved = null; $('impPlay').hidden = true; $('impDecks').hidden = true;
    var t = $('impText').value;
    if (!t.trim()) { last = null; $('impReport').innerHTML = ''; $('impGo').disabled = true; show('Paste a decklist, or a Scryfall deck link below.'); return; }
    try { await loadDB(); } catch (e) { last = null; $('impGo').disabled = true; show('The card list did not load (' + e.message + '). Reload the page.', 'bad'); return; }
    if ($('impText').value !== t) return;                                  // typed more while the list loaded: the later call answers
    try { last = analyse(t, $('impCmd').value); } catch (e) { last = null; $('impGo').disabled = true; show(e.message, 'bad'); return; }
    render(last.report); $('impGo').disabled = !last.deck;
    var r = last.report;
    if (!last.deck) show('Nothing in that text matches a card in the engine.', 'bad');
    else if (r.commander.length) show('Ready to import as a Commander deck.', 'ok');
    else if (r.asked || r.problems.length) show('No usable commander, so this would be saved as an ordinary deck. Fix the commander (see below) for a Commander deck.', 'bad');
    else show('No commander found, so this will be saved as an ordinary deck. For a Commander deck put the commander under a "Commander" heading, or type its name in the box above.', 'bad');
  }

  async function doImport() {
    if (!last || !last.deck || busy) return; busy = true; $('impGo').disabled = true;
    var p = hub().cur(), d = last.deck;
    var name = $('impName').value.trim().slice(0, 40) || (d.cmd.length ? d.cmd[0].name : 'Imported deck');
    try {
      var slot = await saveDeck(p.id, deckFile(name, d, 'a pasted list'));
      saved = { slot: slot, name: name, cmd: d.cmd.length > 0 };
      var skipped = last.report.mainMissing.length + last.report.sideMissing.length;
      show('Saved "' + name + '" to ' + p.name + '\'s decks (' + (d.cmd.length ? 'Commander' : 'ordinary') + ' deck, ' + (d.main.reduce(function (a, c) { return a + c.qty; }, 0) + d.cmd.length) + ' cards' + (skipped ? ', ' + skipped + ' name' + (skipped === 1 ? '' : 's') + ' left out, listed below' : '') + ').', 'ok');
      $('impPlay').textContent = d.cmd.length ? 'Play Commander with it' : 'Play the computer with it'; $('impPlay').hidden = false; $('impDecks').hidden = false;
    } catch (e) { show('The deck could not be saved: ' + (e && e.message || e), 'bad'); $('impGo').disabled = false; }
    busy = false;
  }
  function play() {
    if (!saved) return; var p = hub().cur(); p.deck = 'my' + saved.slot; hub().save();
    var m = (window.__mtgModes || []).filter(function (x) { return x.id === (saved.cmd ? 'commander' : 'solo'); })[0]; if (m) m.go();
  }
  // a deck title for the 40-character name box, never cut inside a word: "Savra, Queen of the Golgari - Aristocrats" (41) -> "Savra - Aristocrats"
  function shortTitle(t) {
    t = String(t).replace(/\s+/g, ' ').trim(); if (t.length <= 40) return t;
    var m = /^([^,]+),[^-]*? - (.+)$/.exec(t); if (m && (m[1] + ' - ' + m[2]).length <= 40) return m[1] + ' - ' + m[2];
    var cut = t.slice(0, 41), sp = cut.lastIndexOf(' '); return (sp > 10 ? cut.slice(0, sp) : t.slice(0, 40)).replace(/[\s,:-]+$/, '');
  }
  async function fromLink() {
    var I = window.IronsmithDeckImport, u = $('impLink').value.trim();
    if (!u) { show('Paste a deck link first.', 'bad'); return; }
    $('impFetch').disabled = true; show('Getting the deck...');
    // an Archidekt link goes through mtg/decklink.js (Archidekt's own API only lets localhost:3000 read it, so the page uses its relay chain:
    // the site's proxy if one is set, Archidekt directly, then the public reader r.jina.ai); every other link through the Ironsmith helper (Scryfall)
    var D = window.DeckLink, isArchidekt = !!(D && D.parseUrl(u));
    try {
      if (isArchidekt) {
        var r = await D.fetchDeckText(u);
        $('impText').value = r.text;
        if (!$('impName').value.trim() && r.title) $('impName').value = shortTitle(r.title);
      } else $('impText').value = await I.fetchLink(u);
      await check();
    }
    catch (e) { show(isArchidekt ? (e.message || 'Could not get that deck from Archidekt.') : e instanceof TypeError ? 'Could not reach Scryfall to get that deck (' + e.message + '). Check the connection, or copy the deck as text and paste it above.' : (e.message || 'Could not get that deck.'), 'bad'); }
    $('impFetch').disabled = false;
  }

  function open() {
    var p = hub() && hub().cur(); if (!p) return;
    $('impWho').textContent = p.name; $('impText').value = ''; $('impLink').value = ''; $('impName').value = ''; $('impCmd').value = '';
    $('impReport').innerHTML = ''; $('impGo').disabled = true; $('impPlay').hidden = true; $('impDecks').hidden = true; saved = null; last = null;
    show('Paste a decklist, or a Scryfall deck link below.');
    hub().view('v-import'); loadDB().catch(function () { /* check() reports it */ });
  }
  function init() {
    if (!$('v-import')) return;
    var t; var later = function () { clearTimeout(t); t = setTimeout(check, 250); };
    $('impText').addEventListener('input', later); $('impCmd').addEventListener('input', later);
    $('impBack').addEventListener('click', function () { hub().home(); });
    $('impFetch').addEventListener('click', fromLink);
    $('impLink').addEventListener('keydown', function (e) { if (e.key === 'Enter') fromLink(); });
    $('impGo').addEventListener('click', doImport);
    $('impPlay').addEventListener('click', play);
    $('impDecks').addEventListener('click', function () { var m = (window.__mtgModes || []).filter(function (x) { return x.id === 'editor'; })[0]; if (m) m.go(); });
  }
  // the tile on the home screen (before the deck editor's), added now so it is there when the hub first draws its home screen
  if (Array.isArray(window.__mtgModes)) {
    var at = window.__mtgModes.findIndex(function (m) { return m.id === 'editor'; });
    window.__mtgModes.splice(at < 0 ? window.__mtgModes.length : at, 0, { id: 'import', engine: 'wagic', title: 'Import a deck', desc: 'Paste a decklist from Moxfield, Archidekt, MTGO, Arena or Scryfall. It becomes one of your saved decks, with its commander.', ready: true, go: open });
  }
  window.__mtgImport = { analyse: analyse, find: find, norm: norm, loadDB: loadDB, open: open, deckFile: deckFile };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
