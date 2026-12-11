// mtg/net.js - the byte pipe between the Wagic engine (WASM) and the other player's engine.
//
//   window.WagicNet = { send(u8), recv(), state(), role(), onData, cardImage(name), ... }
//
// The engine side (JSocket replacement) only ever sees four calls: send(Uint8Array) -> bool, recv() -> Uint8Array|null
// (the next message, in order, or null when none is waiting), state() -> 'idle'|'connecting'|'connected'|'lost',
// role() -> 'host'|'guest'|null. Message boundaries are preserved (one send = one recv).
//
// WIRE (rides on a lib/netplay.js Session as type 'lsmtg', the same road pokemonarena/js/online.js uses):
//   { t:'lsmtg', k:'d', s:<seq>, b:<base64> }   one engine message, numbered from 1
//   { t:'lsmtg', k:'a', a:<n> }                  "I have everything up to and including n"
// Ordering and loss: the receiver delivers seq in order, drops duplicates and holds early arrivals; the sender keeps every
// message in an unacked queue until it is acked and re-sends the whole queue when the link comes back and on a timer.
// The relay/direct channel may therefore drop, duplicate or reorder frames without the engine ever seeing it.
(function (root) {
  'use strict';

  function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function unb64(s) { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }

  const MAX_MSG = 256 * 1024;

  /** Pure reliable-ordered channel. `out(msg)` puts a JSON-able message on the wire (may drop it). */
  class Reliable {
    constructor(out, opts) {
      opts = opts || {};
      this.out = out; this.nextSeq = 1; this.unacked = []; this.expect = 1; this.held = new Map(); this.inbox = [];
      this.resendMs = opts.resendMs || 800; this.onData = null; this.stats = { sent: 0, resent: 0, dup: 0, early: 0, delivered: 0 };
      this._t = 0; this.linkUp = false;
    }
    send(u8) {
      if (!(u8 instanceof Uint8Array) || u8.length > MAX_MSG) return false;
      const m = { t: 'lsmtg', k: 'd', s: this.nextSeq++, b: b64(u8) };
      this.unacked.push(m); this.stats.sent++;
      if (this.linkUp) this.out(m);
      this._arm();
      return true;
    }
    receive(m) {
      if (!m || m.t !== 'lsmtg') return;
      if (m.k === 'a') { const a = +m.a || 0; while (this.unacked.length && this.unacked[0].s <= a) this.unacked.shift(); if (!this.unacked.length) this._disarm(); return; }
      if (m.k !== 'd' || !(m.s >= 1) || typeof m.b !== 'string') return;
      if (m.s < this.expect) this.stats.dup++;
      else if (m.s > this.expect) { if (!this.held.has(m.s)) { this.held.set(m.s, m.b); this.stats.early++; } }
      else { this._deliver(m.b); while (this.held.has(this.expect)) { const b = this.held.get(this.expect); this.held.delete(this.expect); this._deliver(b); } }
      this.out({ t: 'lsmtg', k: 'a', a: this.expect - 1 });          // always answer: a lost ack is repaired by the next frame
    }
    _deliver(b) { this.expect++; this.stats.delivered++; const u = unb64(b); if (this.onData) this.onData(u); else this.inbox.push(u); }
    recv() { return this.inbox.length ? this.inbox.shift() : null; }
    /** the link came up (or came back): everything not acked goes again, in order */
    linkChanged(up) {
      this.linkUp = !!up;
      if (up) { this.resend(); this.out({ t: 'lsmtg', k: 'a', a: this.expect - 1 }); }
    }
    resend() { if (!this.linkUp) return; for (const m of this.unacked) { this.stats.resent++; this.out(m); } }
    _arm() { if (this._t || typeof setInterval !== 'function') return; this._t = setInterval(() => { if (!this.unacked.length) this._disarm(); else this.resend(); }, this.resendMs); if (this._t && this._t.unref) this._t.unref(); }
    _disarm() { if (this._t) { clearInterval(this._t); this._t = 0; } }
    close() { this._disarm(); }
  }

  // ---- Scryfall images, fetched by the visitor's own browser at play time (nothing is hosted here) ----
  // Scryfall asks for >=50-100 ms between requests; this keeps >=100 ms. A browser fetch cannot set User-Agent, so none is set.
  const SCRY_GAP_MS = 100;
  function makeImages(fetchFn, mkUrl, now, sleep) {
    const cache = new Map(); let chain = Promise.resolve(); let last = 0; const times = [];
    function limited(url, init) {
      const run = async () => {
        const wait = Math.max(0, last + SCRY_GAP_MS - now()); if (wait) await sleep(wait);
        last = now(); times.push(last);
        return fetchFn(url, init);
      };
      const p = chain.then(run, run); chain = p.then(() => {}, () => {}); return p;
    }
    function cardImage(name) {
      name = String(name || '').trim(); if (!name) return Promise.reject(new Error('no card name'));
      const key = name.toLowerCase();
      if (!cache.has(key)) {
        const p = (async () => {
          const r = await limited('https://api.scryfall.com/cards/named?fuzzy=' + encodeURIComponent(name));
          if (!r.ok) throw new Error('scryfall ' + r.status);
          const j = await r.json();
          const iu = (j.image_uris || (j.card_faces && j.card_faces[0] && j.card_faces[0].image_uris) || {});
          const url = iu.normal || iu.small; if (!url) throw new Error('no image for ' + name);
          const ir = await limited(url);
          if (!ir.ok) throw new Error('image ' + ir.status);
          return mkUrl(await ir.blob());
        })();
        p.catch(() => cache.delete(key));        // a failure is retried next time, not remembered
        cache.set(key, p);
      }
      return cache.get(key);
    }
    return { cardImage, times, cache };
  }

  const api = { Reliable, makeImages, SCRY_GAP_MS, b64, unb64 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WagicNetLib = api;

  // ---- the page-level singleton ----
  if (typeof window !== 'undefined') {
    const imgs = makeImages((u, i) => window.fetch(u, i), (b) => URL.createObjectURL(b), () => performance.now(), (ms) => new Promise((r) => setTimeout(r, ms)));
    const W = {
      _rel: null, _state: 'idle', _role: null, _dropP: 0, _everUp: false, onData: null, onState: null,
      send(u8) { return W._rel ? W._rel.send(u8) : false; },
      recv() { return W._rel ? W._rel.recv() : null; },
      // WHAT THE ENGINE SEES. The engine (wagic_socket.cpp / the menu auto-start) treats ANY truthy state() as "connected" and any truthy role() as
      // "start the linked game now", and it reads its socket's state once, when it creates the socket. So until the link has come up for the FIRST
      // time both are empty: the engine can be downloaded, started and parked at its main menu while the friend is still on the way, and the duel
      // cannot begin before the peer is there. After the first connection they report the truth ('lost' is still truthy, as before, so engine
      // data written while the link is down goes into the unacked queue instead of being dropped).
      state() { return W._everUp ? W._state : ''; },
      role() { return W._everUp ? W._role : null; },
      /** the page's own view of the link: 'idle' | 'connecting' | 'connected' | 'lost' (state() is '' before the first connection) */
      phase() { return W._state; },
      cardImage: imgs.cardImage, _imgTimes: imgs.times,
      stats() { return W._rel ? Object.assign({ unacked: W._rel.unacked.length }, W._rel.stats) : null; },
      /** test seam (net=local only, see page.js): drop this fraction of outbound frames */
      _testDrop(p) { W._dropP = +p || 0; },
      /** page.js binds the session: wire(msg) puts a frame on the Session channel */
      _bind(role, wire) {
        if (W._rel) W._rel.close();
        W._role = role;
        W._rel = new Reliable((m) => { if (W._dropP > 0 && Math.random() < W._dropP) return; try { wire(m); } catch (_e) { /* link down: the unacked queue covers it */ } });
        W._rel.onData = (u) => { if (W.onData) W.onData(u); else W._rel.inbox.push(u); };
        return W._rel;
      },
      _setState(s) { if (W._state === s) return; W._state = s; if (s === 'connected') W._everUp = true; if (W._rel) W._rel.linkChanged(s === 'connected'); if (W.onState) try { W.onState(s); } catch (_e) { /* ignore */ } },
    };
    window.WagicNet = W;
  }
})(typeof self !== 'undefined' ? self : this);
