/* mtg/decklink.js - paste an Archidekt deck LINK and get the deck as a plain list the existing parsers accept.
 *
 * Why a chain of routes: archidekt.com/api/decks/<id>/ answers 200 JSON but sends access-control-allow-origin: http://localhost:3000 only, so a
 * browser page on caseybement.com is not allowed to read it. Routes tried in this order (first that returns a deck wins):
 *   proxy   an owner-deployed relay, only if configured: window.DECKLINK_PROXY or localStorage 'decklink.proxy', "https://host/path?id={id}"
 *           (source in mtg/decklink-worker/, NOT deployed by default)
 *   direct  the Archidekt API itself (fails today because of the CORS header above; kept so it starts working if Archidekt allows it)
 *   jina    https://r.jina.ai/<api url>, a public reader that sends access-control-allow-origin: <the asking origin>, needs no account,
 *           and is limited to 20 requests/minute per IP (x-ratelimit-limit: 20, 20;w=60). With Accept: application/json it returns
 *           {data:{content:"<the Archidekt JSON as text>", httpStatus:N}}.
 * Plain-list output:  "Commander\n1 <name>\n\nDeck\n<qty> <name>...". The commander is the entry in Archidekt's own premier category "Commander"
 * (deck.categories[].isPremier). A user-made category that is merely NAMED "COMMANDER" (this deck has one on 70 cards) is NOT the commander.
 * Sideboard / Maybeboard cards are left out. Set codes and collector numbers are never written.
 * Also wraps IronsmithDeckImport.fetchLink (commander/deck-import.js) so BOTH import places (Magic hub "Import a deck", Ironsmith panel) get it.
 */
(function (root) {
  'use strict';

  var JINA = 'https://r.jina.ai/';
  var API = function (id) { return 'https://archidekt.com/api/decks/' + id + '/'; };
  var EXCLUDED = /^(?:sideboard|maybeboard|maybe board|side board)$/i;

  function parseUrl(u) {
    var m = /^\s*(?:https?:\/\/)?(?:www\.)?archidekt\.com\/(?:decks|api\/decks)\/(\d+)(?:[/?#]|$)/i.exec(String(u || ''));
    return m ? { site: 'archidekt', id: m[1] } : null;
  }

  // ---- JSON -> plain list --------------------------------------------------------------------------------------------------
  function archidektToText(j) {
    if (!j || !Array.isArray(j.cards)) throw new Error('That is not an Archidekt deck (no card list in the reply).');
    var cats = Array.isArray(j.categories) ? j.categories : [];
    var premierCmd = cats.filter(function (c) { return c && c.isPremier && /^commander$/i.test(c.name); }).map(function (c) { return c.name; });
    var hiddenCats = cats.filter(function (c) { return c && (c.includedInDeck === false || EXCLUDED.test(c.name)); }).map(function (c) { return c.name; });
    var cmd = [], main = [], skipped = [], ev = { commanderBy: '', premierCategory: premierCmd.join(','), excludedCategories: hiddenCats };
    function nameOf(e) { var o = e && e.card && e.card.oracleCard; return o && o.name ? String(o.name) : ''; }
    j.cards.forEach(function (e) {
      var n = nameOf(e), q = Math.max(1, e && e.quantity | 0), c = (e && e.categories) || [];
      if (!n) return;
      if (c.some(function (k) { return EXCLUDED.test(k) || hiddenCats.indexOf(k) >= 0; })) { skipped.push({ qty: q, name: n, cats: c }); return; }
      if (premierCmd.length && c.some(function (k) { return premierCmd.indexOf(k) >= 0; })) cmd.push({ qty: q, name: n });
      else main.push({ qty: q, name: n });
    });
    if (cmd.length) ev.commanderBy = 'in Archidekt\'s own "' + premierCmd[0] + '" category (isPremier=true)';
    else {
      // no premier Commander category: the quantity-1 creature whose name begins the deck title ("Savra, Queen of the Golgari - Aristocrats")
      var title = String(j.name || '').toLowerCase();
      var hit = main.filter(function (e) { return e.qty === 1 && title.indexOf(e.name.toLowerCase()) === 0; });
      if (hit.length === 1) { cmd.push(hit[0]); main.splice(main.indexOf(hit[0]), 1); ev.commanderBy = 'its name starts the deck title (no Commander category in the deck)'; }
      else ev.commanderBy = 'none found';
    }
    var tot = function (a) { return a.reduce(function (s, e) { return s + e.qty; }, 0); };
    var lines = function (a) { return a.map(function (e) { return e.qty + ' ' + e.name; }).join('\n'); };
    var text = (cmd.length ? 'Commander\n' + lines(cmd) + '\n\nDeck\n' : '') + lines(main) + '\n';
    return { text: text, title: String(j.name || ''), commander: cmd.map(function (e) { return e.name; }), commanderCount: tot(cmd), mainCount: tot(main),
      skipped: skipped, customCards: Array.isArray(j.customCards) ? j.customCards.length : 0, evidence: ev };
  }

  // ---- routes --------------------------------------------------------------------------------------------------------------
  function withTimeout(f, url, init, ms) {
    var ac = typeof AbortController === 'function' ? new AbortController() : null, t, timedOut = false;
    var p = new Promise(function (res, rej) {
      t = setTimeout(function () { timedOut = true; if (ac) ac.abort(); rej(Object.assign(new Error('no answer in ' + ms / 1000 + ' s'), { timeout: true })); }, ms);
      f(url, Object.assign({}, init || {}, ac ? { signal: ac.signal } : {})).then(res, function (e) { rej(timedOut ? Object.assign(new Error('no answer in ' + ms / 1000 + ' s'), { timeout: true }) : e); });
    });
    return p.then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }
  function proxyTemplate() {
    try { if (root.DECKLINK_PROXY) return String(root.DECKLINK_PROXY); if (root.localStorage) return root.localStorage.getItem('decklink.proxy') || ''; } catch (_e) { /* ignore */ }
    return '';
  }
  // a definitive answer from Archidekt (not a transport failure): stop the chain, another route would hear the same
  function archidektSaid(status) {
    var m = status === 404 ? 'Archidekt says there is no deck with that number.' : status === 403 || status === 401 ? 'Archidekt says that deck is private. Make it public or unlisted, or copy it as text.'
      : 'Archidekt answered ' + status + ' for that deck.';
    return Object.assign(new Error(m), { definitive: true, status: status });
  }
  function routes(id, opts) {
    var f = opts.fetch, ms = opts.timeoutMs, out = [], tpl = opts.proxy != null ? opts.proxy : proxyTemplate();
    if (tpl) out.push({ name: 'proxy', run: function () {
      return withTimeout(f, tpl.replace('{id}', encodeURIComponent(id)), {}, ms).then(function (r) { if (r.status === 404 || r.status === 403) throw archidektSaid(r.status); if (!r.ok) throw new Error('answered ' + r.status); return r.json(); });
    } });
    out.push({ name: 'direct', run: function () {
      return withTimeout(f, API(id), {}, Math.min(ms, 6000)).then(function (r) { if (r.status === 404 || r.status === 403) throw archidektSaid(r.status); if (!r.ok) throw new Error('answered ' + r.status); return r.json(); });
    } });
    out.push({ name: 'jina', run: function () {
      return withTimeout(f, JINA + API(id), { headers: { Accept: 'application/json' } }, ms).then(function (r) {
        if (r.status === 429) throw new Error('rate limited (r.jina.ai allows 20 requests a minute per connection)');
        if (!r.ok) throw new Error('answered ' + r.status);
        return r.json();
      }).then(function (env) {
        var d = env && env.data;
        if (!d || typeof d.content !== 'string') throw new Error('the reply had no content');
        if (d.httpStatus && d.httpStatus !== 200) throw archidektSaid(d.httpStatus);
        try { return JSON.parse(d.content); } catch (_e) { throw new Error('the reply was not the deck JSON'); }
      });
    } });
    return out;
  }
  function why(e) {
    if (e && e.timeout) return e.message;
    if (e instanceof TypeError) return 'no reply the browser may read (blocked by CORS, offline, or refused)';
    return (e && e.message) || String(e);
  }

  // resolves { json, route, attempts[] }; rejects Error with .attempts and a message that names every failure
  function fetchArchidekt(id, o) {
    o = o || {};
    var opts = { fetch: o.fetch || (typeof fetch === 'function' ? fetch.bind(root) : null), timeoutMs: o.timeoutMs || 12000, proxy: o.proxy }, attempts = [];
    if (!opts.fetch) return Promise.reject(new Error('This browser cannot fetch the deck.'));
    var list = routes(id, opts);
    return list.reduce(function (p, r) {
      return p.then(function (got) {
        if (got) return got;
        return r.run().then(function (json) { attempts.push({ route: r.name, ok: true }); return { json: json, route: r.name, attempts: attempts }; }, function (e) {
          attempts.push({ route: r.name, ok: false, why: why(e) });
          if (e && e.definitive) { e.attempts = attempts; throw e; }
          return null;
        });
      });
    }, Promise.resolve(null)).then(function (got) {
      if (got) return got;
      var names = { proxy: 'the site\'s own relay', direct: 'Archidekt directly', jina: 'the public reader r.jina.ai' };
      var e = new Error('Could not get that deck from Archidekt. ' + attempts.map(function (a) { return names[a.route] + ': ' + a.why; }).join('; ') +
        '. Instead: on Archidekt open the deck, press Export, then Copy (text), and paste it into the big box.');
      e.attempts = attempts; e.failed = true; throw e;
    });
  }

  function fetchDeckText(url, o) {
    var d = parseUrl(url);
    if (!d) return Promise.reject(new Error('That is not an Archidekt deck link.'));
    return fetchArchidekt(d.id, o).then(function (g) {
      var r = archidektToText(g.json); r.route = g.route; r.attempts = g.attempts; api.last = r; return r;
    });
  }

  var api = { parseUrl: parseUrl, archidektToText: archidektToText, fetchArchidekt: fetchArchidekt, fetchDeckText: fetchDeckText, last: null, version: 1 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DeckLink = api;

  // ---- hook: both import panels call IronsmithDeckImport.fetchLink(url) ----------------------------------------------------------
  var I = root.IronsmithDeckImport;
  if (I && typeof I.fetchLink === 'function' && !I.__deckLinkWrapped) {
    var orig = I.fetchLink;
    I.fetchLink = function (url, fetchImpl) {
      if (!parseUrl(url)) return orig.apply(this, arguments);
      return fetchDeckText(url, fetchImpl ? { fetch: fetchImpl } : {}).then(function (r) { return r.text; });
    };
    I.__deckLinkWrapped = true;
  }
})(typeof window !== 'undefined' ? window : globalThis);
