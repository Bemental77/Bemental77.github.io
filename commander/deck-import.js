/* commander/deck-import.js - added to the self-hosted Ironsmith table (not part of the upstream build).
 *
 * Two jobs, one parser:
 *  1. window.IronsmithDeckImport.parse(text): turn a pasted decklist (Moxfield / Archidekt / MTGO / Arena / Deckstats style) into
 *     { main, commander, sideboard, notes }. The commander is found from a "Commander" heading, a tag on the line
 *     ([Commander{top}], *CMDR*, # !Commander), or, failing that, a 1-2 card sideboard next to a 98/99-card main.
 *  2. On the /commander/ table, when a list is PASTED into the "Main Deck" box of the lobby, put the commander lines into the
 *     separate "Commander(s)" box. The upstream table keeps them in two boxes and ignores a "Commander" heading in the main box, so a
 *     list copied from a deck site arrived as 95/99 cards with 0 commanders.
 * The same file is loaded by /magic.html (the hub), which uses parse() for its own "paste a decklist" panel.
 * Licence of the surrounding folder: see LICENSE.md and NOTICE.txt in this directory.
 */
(function (root) {
  'use strict';

  var HEAD_MAIN = /^(?:deck|main\s*deck|mainboard|main)\s*(?:\(\d+\))?\s*:?\s*$/i;
  var HEAD_CMD = /^(?:commanders?|cmdrs?|command\s*zone)\s*(?:\(\d+\))?\s*:?\s*$/i;
  var HEAD_SIDE = /^(?:sideboard|side\s*board|sb|companion|maybeboard|maybe\s*board|considering|tokens?|stickers?)\s*(?:\(\d+\))?\s*:?\s*$/i;
  var CARD = /^(\d+)\s*x?\s+(.+)$/i;
  var CMD_TAG = /\s*(?:\*cmdr\*|\[\s*commanders?\b[^\]]*\]|#\s*!\s*commander\b.*|\(\s*commander\s*\))\s*$/i;

  function stripDecor(s) {
    // headings may be wrapped: "// Commander", "# Commander", "[Commander]", "== Commander ==", "**Commander**"
    return s.replace(/^\s*(?:\/\/+|#+|=+|\*+|\[)\s*/, '').replace(/\s*(?:=+|\*+|\])\s*$/, '').trim();
  }

  // trailing decoration that is not part of the card name: Archidekt categories "[Ramp,Removal]" or "[Maybeboard{noDeck}]", foil marks, *E* etc.
  function cleanName(n) {
    n = n.replace(/\s*\[[^\]]*[{},][^\]]*\]\s*$/, '');          // [Ramp{top}] / [Ramp,Removal]; a plain [SET] code has no { } ,
    n = n.replace(/\s*(?:\*[fe]\*|\*foil\*)\s*$/i, '');
    return n.trim();
  }

  function parse(text) {
    var out = { main: [], commander: [], sideboard: [], notes: [], sawHeading: false };
    var section = 'main', headingMode = false;
    var lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    var blankBefore = false;
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i].replace(/\t/g, ' ').trim();
      if (!raw) { blankBefore = true; continue; }
      if (/^(?:\/\/|#)\s*[^\s!]/.test(raw) && !CARD.test(stripDecor(raw))) {
        // "// Commander", "# Main" are headings; any other comment is skipped
        var h0 = stripDecor(raw);
        if (HEAD_CMD.test(h0)) { section = 'commander'; headingMode = true; out.sawHeading = true; }
        else if (HEAD_MAIN.test(h0)) { section = 'main'; headingMode = true; }
        else if (HEAD_SIDE.test(h0)) { section = 'side'; headingMode = true; }
        blankBefore = false; continue;
      }
      var h = stripDecor(raw);
      if (!CARD.test(h) && !CARD.test(raw)) {
        if (HEAD_CMD.test(h)) { section = 'commander'; headingMode = true; out.sawHeading = true; blankBefore = false; continue; }
        if (HEAD_MAIN.test(h)) { section = 'main'; headingMode = true; blankBefore = false; continue; }
        if (HEAD_SIDE.test(h)) { section = 'side'; headingMode = true; blankBefore = false; continue; }
      }
      // "SB: 1 Name" (MTGO .dek / Cockatrice)
      var sec = section, body = raw;
      var sb = /^sb:\s*(.*)$/i.exec(body);
      if (sb) { sec = 'side'; body = sb[1]; }
      var m = CARD.exec(body);
      var qty = 1, name;
      if (m) { qty = parseInt(m[1], 10); name = m[2]; } else { name = body; }          // "Sol Ring" with no count is one copy
      var tagged = false;
      if (CMD_TAG.test(name)) { tagged = true; name = name.replace(CMD_TAG, ''); }
      name = cleanName(name);
      if (!name) { blankBefore = false; continue; }
      if (tagged) sec = 'commander';
      // MTGO style without headings: the block after the first blank line is the sideboard
      if (!headingMode && !sb && !tagged && blankBefore && sec === 'main' && out.main.length) { section = 'side'; sec = 'side'; }
      var entry = { qty: qty, name: name };
      (sec === 'commander' ? out.commander : sec === 'side' ? out.sideboard : out.main).push(entry);
      blankBefore = false;
    }
    return finish(out);
  }

  var sum = function (a) { var n = 0; for (var i = 0; i < a.length; i++) n += a[i].qty; return n; };
  var toText = function (a) { return a.map(function (e) { return e.qty + ' ' + e.name; }).join('\n'); };

  function finish(o) {
    // no commander marked: a 1-2 card sideboard beside a 98/99 main is the commander (Moxfield / MTGO exports put it there)
    if (!o.commander.length && o.sideboard.length && sum(o.sideboard) <= 2 && (sum(o.main) === 99 || sum(o.main) === 98)) {
      o.commander = o.sideboard; o.sideboard = [];
      o.notes.push('Used the sideboard as the commander.');
    }
    // a heading-less list of exactly 100 cards has the commander inside it; we cannot know which, so say so rather than guess
    var res = { main: toText(o.main), commander: toText(o.commander), sideboard: toText(o.sideboard), notes: o.notes,
      mainCount: sum(o.main), commanderCount: sum(o.commander), sideboardCount: sum(o.sideboard), foundCommander: o.commander.length > 0 };
    if (!res.foundCommander && res.mainCount === 100) res.notes.push('This list has 100 cards and no commander marked. Put the commander in a "Commander" section.');
    if (res.sideboardCount) res.notes.push('Commander has no sideboard: ' + res.sideboardCount + ' side card(s) were left out.');
    return res;
  }

  // ---- from a link ---------------------------------------------------------------------------------------------------------
  // Only Scryfall's own API sends CORS headers for a deck export (checked with curl: api.scryfall.com answers
  // access-control-allow-origin: *). Archidekt answers access-control-allow-origin: http://localhost:3000 only and Moxfield answers 403 to a
  // non-browser client and sends no CORS header, so a browser page on another origin cannot read them: those links get a clear message.
  function describeLink(u) {
    u = String(u || '').trim();
    var m;
    if ((m = /scryfall\.com\/(?:@[^/]+\/)?decks\/([0-9a-f-]{36})/i.exec(u))) return { site: 'scryfall', id: m[1], url: 'https://api.scryfall.com/decks/' + m[1] + '/export/text' };
    if ((m = /moxfield\.com\/decks\/([A-Za-z0-9_-]+)/.exec(u))) return { site: 'moxfield', id: m[1] };
    if ((m = /archidekt\.com\/(?:decks|api\/decks)\/(\d+)/.exec(u))) return { site: 'archidekt', id: m[1] };
    if ((m = /tappedout\.net\/mtg-decks\/([^/?#]+)/.exec(u))) return { site: 'tappedout', id: m[1] };
    if ((m = /deckstats\.net\/decks\/\d+\/[^/?#]+/.exec(u))) return { site: 'deckstats', id: m[0] };
    if (/^https?:\/\//i.test(u)) return { site: 'other' };
    return null;
  }
  var HOW = {
    moxfield: 'Moxfield does not allow other websites to read its decks. On Moxfield open the deck, press the More button, choose Export, Copy for MTGO, and paste it here.',
    archidekt: 'Archidekt does not allow other websites to read its decks. On Archidekt open the deck, press Export, choose Text, copy it, and paste it here.',
    tappedout: 'TappedOut does not allow other websites to read its decks. On TappedOut press Export, then Text, copy it, and paste it here.',
    deckstats: 'Deckstats does not allow other websites to read its decks. Use its Export, copy the text, and paste it here.',
    other: 'This site does not allow other websites to read its decks. Copy the decklist as text and paste it here.'
  };
  function fetchLink(url, fetchImpl) {
    var d = describeLink(url);
    if (!d) return Promise.reject(new Error('That is not a link. Paste the full address of the deck, starting with https://'));
    if (d.site !== 'scryfall') return Promise.reject(Object.assign(new Error(HOW[d.site] || HOW.other), { site: d.site, blocked: true }));
    var f = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!f) return Promise.reject(new Error('This browser cannot fetch the deck.'));
    return f(d.url).then(function (r) {
      if (!r.ok) throw new Error('Scryfall did not give the deck (' + r.status + '). A private deck cannot be read; paste its text instead.');
      return r.text();
    });
  }

  var api = { parse: parse, describeLink: describeLink, fetchLink: fetchLink, HOW: HOW, version: 1 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.IronsmithDeckImport = api;

  // ---- the paste hook on the Ironsmith lobby -----------------------------------------------------------------------------
  if (typeof document === 'undefined' || !/\/commander\//.test(location.pathname)) return;

  var setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  function fill(ta, v) { setter.call(ta, v); ta.dispatchEvent(new Event('input', { bubbles: true })); }
  function isCommanderFormat() {
    var s = document.querySelector('select[aria-label=Official]');
    if (s) return s.value === 'commander';
    return /Format:\s*Commander/i.test(document.body.innerText || '');
  }
  function boxes(ta) {
    // the lobby has two stacked boxes: "Paste a ... main deck..." then Commander(s). Only a paste into the main box is handled.
    if (!/main deck/i.test(ta.placeholder || '')) return null;
    var all = Array.prototype.slice.call(document.querySelectorAll('textarea'));
    var cmd = all[all.indexOf(ta) + 1];
    return cmd ? { main: ta, cmd: cmd } : null;
  }
  function note(ta, msg) {
    var n = document.getElementById('ironsmith-deck-note');
    if (!n) { n = document.createElement('div'); n.id = 'ironsmith-deck-note'; n.setAttribute('role', 'status'); n.setAttribute('aria-live', 'polite'); n.style.cssText = 'font-size:12px;color:#9ad1a0;margin:4px 0'; }
    n.textContent = msg;
    if (ta.parentNode) ta.parentNode.insertBefore(n, ta.nextSibling);
    clearTimeout(n._t); n._t = setTimeout(function () { n.remove(); }, 9000);
  }
  document.addEventListener('paste', function (e) {
    var ta = e.target;
    if (!ta || ta.tagName !== 'TEXTAREA') return;
    var text = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
    if (text.split('\n').length < 8) return;                                   // a short snippet is just text
    var pair = boxes(ta);
    if (!pair) return;
    var whole = !ta.value.trim() || (ta.selectionStart === 0 && ta.selectionEnd === ta.value.length);
    if (!whole) return;
    var r = parse(text);
    // act only when this really is a commander list: a Commander heading/tag, or the Commander format is chosen
    if (!(r.foundCommander && (r.sawHeading || /commander|cmdr/i.test(text))) && !(isCommanderFormat() && r.foundCommander)) return;
    e.preventDefault();
    var msg = 'Pasted ' + r.mainCount + ' cards and moved ' + r.commanderCount + ' commander card(s) to the Commander(s) box.' + (r.sideboardCount ? ' ' + r.sideboardCount + ' sideboard card(s) left out (Commander has no sideboard).' : '');
    fill(pair.main, r.main);
    // Creating a lobby keeps both boxes on screen. A seat that JOINS folds the boxes into a read-only "Decklist" with an EDIT LIST button as soon
    // as the main box changes, so the commander is put in once the boxes are back (a second fill in the same tick would hit a removed node).
    var tries = 0;
    (function putCommander() {
      var all = document.querySelectorAll('textarea'), mainBox = null, cmdBox = null;
      for (var i = 0; i < all.length; i++) { if (/main deck/i.test(all[i].placeholder || '') || (all[i].value && all[i].value === r.main)) { mainBox = all[i]; cmdBox = all[i + 1]; break; } }
      if (cmdBox) { fill(cmdBox, r.commander); note(mainBox, msg); return; }
      var edit = Array.prototype.find.call(document.querySelectorAll('button'), function (b) { return /^edit list$/i.test((b.innerText || '').trim()); });
      if (edit && tries % 5 === 0) edit.click();
      if (++tries < 40) setTimeout(putCommander, 100);
    })();
  }, true);

  // ---- /commander/?table=commander[&seats=2..4]: arrive from the Magic hub with the lobby open and the Commander format chosen ----
  var qp = new URLSearchParams(location.search);
  if (qp.get('table') === 'commander') {
    var did = { lobby: false, fmt: false, seats: false }, lastLobbyClick = 0, lastNavClick = 0;
    var vis = function (e) { return e && e.offsetParent !== null; };
    var pick = function (sel, v) {
      var s = document.querySelector(sel);
      if (!s || !vis(s)) return false;
      if (!Array.prototype.some.call(s.options, function (o) { return o.value === v; })) return false;
      if (s.value !== v) { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, v); s.dispatchEvent(new Event('change', { bubbles: true })); }
      return true;
    };
    var tick = function () {
      var kb = document.querySelector('button[aria-label^="Close keyboard"]');
      if (vis(kb)) kb.click();                                                 // the first-visit shortcut list would cover the lobby
      if (!did.lobby) {
        if (vis(document.querySelector('select[aria-label=Official]'))) did.lobby = true;
        else {
          var byText = function (t) { return Array.prototype.find.call(document.querySelectorAll('button'), function (x) { return vis(x) && (x.innerText || '').trim().toLowerCase() === t; }); };
          var go = byText('lobby') || byText('create lobby');                     // desktop bottom bar / the phone's Table settings dialog
          var nav = document.querySelector('button[aria-label="Open navigation menu"]');   // phone landscape: the menu holds Table settings
          var now = Date.now();
          if (go && now - lastLobbyClick > 3000) { lastLobbyClick = now; go.click(); }          // never twice in a row: LOBBY toggles
          else if (!go && vis(nav) && now - lastNavClick > 5000) { lastNavClick = now; nav.click(); }
        }
      }
      if (!did.fmt && pick('select[aria-label=Official]', 'commander')) did.fmt = true;
      var n = qp.get('seats');
      if (did.fmt && !did.seats && (!n || pick('select[aria-label=Players]', n))) did.seats = true;
    };
    var mo = new MutationObserver(tick);
    mo.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(function () { mo.disconnect(); }, 90000);
    tick();
  }
})(typeof window !== 'undefined' ? window : globalThis);
