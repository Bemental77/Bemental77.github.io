// mtg/ironsmith.js - the hub's way into the Ironsmith table (/commander/, up to 4 players): who you are, which deck you bring.
// The table is a separate self-hosted app on the same origin, so the hub can hand it two things through localStorage before it opens:
//   ironsmith-player-name-v1       = the player's name (the lobby's "Your Name" box)
//   ironsmith.defaultLobbyDeck.v1  = { deckText, commanderText, updatedAt } (the lobby's Main Deck and Commander(s) boxes)
// (the key names and the shape are read from the table's own code, commander/assets/index-D-T_zLM3.js, and were checked in a headless run.)
// It also remembers the last deck per player here, so "Open the table" is one tap the next time.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var NAME_KEY = 'ironsmith-player-name-v1', DECK_KEY = 'ironsmith.defaultLobbyDeck.v1', MINE = 'mtg.ironDeck.v1.';
  var hub = function () { return window.__mtgHub; };
  var imp = function () { return window.IronsmithDeckImport; };
  var last = null;                                                        // the last parse() result of what is in the box

  function status(msg, kind) { var s = $('ironStatus'); s.textContent = msg; s.style.color = kind === 'bad' ? '#ff9b94' : kind === 'ok' ? '#9ad1a0' : '#c9d3ea'; }
  function read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_e) { return null; } }
  function write(k, v) { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); return true; } catch (_e) { return false; } }

  // the box holds text exactly as pasted; this reads it and says what it found
  function check() {
    var I = imp(), t = $('ironDeck').value;
    if (!I) { status('The deck reader did not load. Reload the page.', 'bad'); last = null; $('ironGo').disabled = true; return null; }
    if (!t.trim()) { last = null; status('Paste a decklist, or a Scryfall deck link below.'); $('ironGo').disabled = true; return null; }
    var r = I.parse(t); last = r;
    var bits = [];
    if (r.foundCommander) bits.push('Commander: ' + r.commander.replace(/^\d+ /gm, '').split('\n').join(' + '));
    else bits.push('No commander found');
    bits.push(r.mainCount + ' cards in the main deck');
    var ok = deckOk(r);
    if (r.foundCommander && !ok) bits.push('a Commander deck is 99 cards plus the commander (98 with two commanders), so this one cannot be used yet');
    if (!r.foundCommander) bits.push('put the commander under a "Commander" heading, on its own line after a blank line, or in the sideboard');
    status(bits.join('. ') + '.', ok ? 'ok' : 'bad');
    for (var i = 0; i < r.notes.length; i++) $('ironStatus').textContent += ' ' + r.notes[i];
    $('ironGo').disabled = !ok;                                           // only a commander and exactly 99 cards (98 with two commanders) opens the table with this deck
    return r;
  }
  function deckOk(r) { return !!r && r.foundCommander && ((r.commanderCount === 1 && r.mainCount === 99) || (r.commanderCount === 2 && r.mainCount === 98)); }

  function open() {
    var p = hub() && hub().cur();
    if (!p) { location.href = '/commander/'; return; }
    $('ironName').textContent = p.name;
    var mine = read(MINE + p.id), dd = read(DECK_KEY);
    var seed = (mine && mine.text) || (dd && (dd.commanderText || dd.deckText) ? ('Commander\n' + (dd.commanderText || '') + '\n\nDeck\n' + (dd.deckText || '')) : '');
    $('ironDeck').value = seed; $('ironLink').value = '';
    hub().view('v-iron'); check();
  }

  async function fromLink() {
    var I = imp(), u = $('ironLink').value.trim();
    if (!u) { status('Paste a deck link first.', 'bad'); return; }
    $('ironFetch').disabled = true; status('Getting the deck...');
    try {
      var txt = await I.fetchLink(u);
      $('ironDeck').value = txt; check();
    } catch (e) {
      // two different failures: the request never got an answer the page may read (a TypeError: offline, blocked, or Scryfall refusing without
      // the headers a browser needs, which it does when it rate-limits), or Scryfall answered and said no (its message names the status)
      if (e instanceof TypeError) status(navigator.onLine === false ? 'You are offline, so the deck link cannot be fetched. Connect, or paste the deck text above.' : 'Could not reach Scryfall (no reply the browser could read: the connection failed, or Scryfall is limiting requests and refused). Try again in a minute, or copy the deck as text and paste it above.', 'bad');
      else status(e.message || 'Could not get that deck.', 'bad');
    }
    $('ironFetch').disabled = false;
  }

  // hand the deck and the name to the table, then open it with the Commander format already chosen
  function go(withDeck) {
    var p = hub().cur(), r = withDeck ? (last || check()) : null;
    if (withDeck && !deckOk(r)) return;                                   // never hand the table a deck that is not a full Commander deck
    write(NAME_KEY, p.name);
    if (r && (r.mainCount || r.commanderCount)) {
      write(DECK_KEY, { deckText: r.main, commanderText: r.commander, updatedAt: Date.now() });
      write(MINE + p.id, { text: $('ironDeck').value, at: Date.now() });
    }
    location.href = '/commander/?table=commander';
  }

  function init() {
    if (!$('v-iron')) return;
    $('ironBack').addEventListener('click', function () { hub().home(); });
    $('ironDeck').addEventListener('input', check);
    $('ironDeck').addEventListener('paste', function () { setTimeout(check, 0); });
    $('ironFetch').addEventListener('click', fromLink);
    $('ironLink').addEventListener('keydown', function (e) { if (e.key === 'Enter') fromLink(); });
    $('ironGo').addEventListener('click', function () { go(true); });
    $('ironSkip').addEventListener('click', function () { go(false); });
  }
  window.__mtgIron = { open: open, check: check, go: go };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
