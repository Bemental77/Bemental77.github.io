// mtg/table.js - the DOM table for Wagic duels.
// Wagic draws its whole game into a 480x272 canvas (PSP size): baked-in bitmap text, small card art. While a duel runs this page layer shows the
// same game as real HTML instead: real fonts, Scryfall's picture of each card, big tap targets. The engine canvas stays alive but parked off-screen
// as the driver (it runs the rules); everything the player does here is turned into the same clicks the canvas would have received.
//
//   engine -> table : window.WagicUI.state   (JSON built by wagic-wasm/wagic_ui.h, whenever it changed; WagicUI.onState is called)
//   table -> engine : window.WagicUI.q.push('c 0 h 3')  ...  (command grammar at the top of wagic_ui.h)
//
// ?table=0 turns the layer off (the canvas shows as before); the "Classic view" button does the same for one game.
(function () {
  'use strict';
  const q = new URLSearchParams(location.search);
  if (q.get('table') === '0') return;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const U = (window.WagicUI = window.WagicUI || { rev: 0, q: [] });
  const S = { s: null, zoom: null, zone: null, busy: false };       // s = newest engine state; zoom = { seat, z, u }; zone = { seat, z } list open
  window.__tbl = S;

  // ---- Scryfall pictures: one request per card name (format=image), spaced, kept in the browser's Cache API so a card is fetched once ever ----
  const Img = (function () {
    const mem = new Map(), failed = new Map(); let chain = Promise.resolve(), lastAt = 0, blockedUntil = 0;
    const CACHE = 'wagic-cardimg-v1', BASE = window.__tblImgBase || (q.get('tblstub') ? '/__stubimg/' : null);
    const key = (n) => 'https://wagic.card/' + encodeURIComponent(n.toLowerCase());
    async function fromCache(n) { try { const c = await caches.open(CACHE), r = await c.match(key(n)); if (r) return URL.createObjectURL(await r.blob()); } catch (_e) { /* no cache */ } return null; }
    async function toCache(n, b) { try { const c = await caches.open(CACHE); await c.put(key(n), new Response(b, { headers: { 'content-type': b.type || 'image/jpeg' } })); } catch (_e) { /* quota */ } }
    function paced(fn) { const run = async () => { const w = Math.max(0, lastAt + 170 - performance.now()); if (w) await sleep(w); lastAt = performance.now(); return fn(); }; const p = chain.then(run, run); chain = p.then(() => {}, () => {}); return p; }
    async function net(n) {
      if (BASE) { const r = await fetch(BASE + encodeURIComponent(n)); if (!r.ok) throw new Error('stub ' + r.status); return r.blob(); }
      if (performance.now() < blockedUntil) throw new Error('backoff');
      for (const kind of ['exact', 'fuzzy']) {
        const r = await paced(() => fetch('https://api.scryfall.com/cards/named?' + kind + '=' + encodeURIComponent(n) + '&format=image&version=normal'));
        if (r.ok) return r.blob();
        if (r.status === 429) { blockedUntil = performance.now() + 60000; throw new Error('429'); }
        if (r.status !== 404) throw new Error('scryfall ' + r.status);
      }
      throw new Error('no such card');
    }
    function get(name) {
      if (!name) return Promise.resolve(null);
      const k = name.toLowerCase(); if (mem.has(k)) return mem.get(k);
      if (failed.has(k) && performance.now() - failed.get(k) < 60000) return Promise.resolve(null);
      const p = (async () => {
        const hit = await fromCache(name); if (hit) return hit;
        const b = await net(name); toCache(name, b); return URL.createObjectURL(b);
      })().catch(() => { mem.delete(k); failed.set(k, performance.now()); return null; });
      mem.set(k, p); return p;
    }
    return { get };
  })();

  // ---- small helpers ----
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const COL = [['W', 32], ['U', 4], ['B', 16], ['R', 8], ['G', 2]];
  function colorKey(c) { const hit = COL.filter((x) => c.col & x[1]); return hit.length > 1 ? 'M' : (hit[0] ? hit[0][0] : ''); }
  function manaNodes(str) {
    const f = document.createDocumentFragment(); if (!str) return f;
    str.replace(/\{([^}]+)\}/g, (_m, t) => { const u = t.toUpperCase().replace(/[^A-Z0-9]/g, ''); const s = el('span', 'ms' + (/^[WUBRG]$/.test(u) ? ' ' + u : ''), u || '?'); f.appendChild(s); return ''; });
    return f;
  }
  const setMana = (host, str) => { if (host._m === str) return; host._m = str; host.textContent = ''; host.appendChild(manaNodes(str)); };
  const PH = ['Start', 'Untap', 'Upkeep', 'Draw', 'Main 1', 'Combat', 'Attackers', 'Blockers', 'Damage', 'End of combat', 'Main 2', 'End step', 'Cleanup', 'After end'];
  const STEPS = [[2, 'Upkeep'], [3, 'Draw'], [4, 'Main 1'], [6, 'Attack'], [7, 'Block'], [8, 'Damage'], [10, 'Main 2'], [11, 'End']];
  const NEXT = { 0: 'Start', 1: 'Next', 2: 'To draw', 3: 'To main', 4: 'To combat', 5: 'Declare attackers', 6: 'Confirm attackers', 7: 'Confirm blockers', 8: 'Continue', 9: 'Continue', 10: 'End turn', 11: 'Continue', 12: 'Continue', 13: 'Continue' };
  const send = (c) => { U.q.push(c); };
  const me = () => (S.s && S.s.players[S.s.loc]) || null;
  const mySide = (seat) => S.s && seat === S.s.loc;
  const actingMe = () => S.s && S.s.act === S.s.loc;
  const myTurn = () => S.s && S.s.cur === S.s.loc;
  function nameOf(p) {
    if (p.local) { try { const c = window.__mtgHub && window.__mtgHub.cur && window.__mtgHub.cur(); if (c && c.name) return c.name; } catch (_e) { /* ignore */ } return 'You'; }
    return p.ai ? 'Computer' : 'Opponent';
  }
  function cardTypeLine(c) { return c.ty || ''; }
  function counterText(c) { return (c.ct || []).map((k) => (k.n && !/^\d+\/\d+$/.test(k.n) ? k.n : ((k.p >= 0 ? '+' : '') + k.p + '/' + (k.t >= 0 ? '+' : '') + k.t)) + (k.k > 1 ? ' x' + k.k : '')).join(', '); }
  const zoneOf = (p, z) => ({ h: p.hand, b: p.bf, g: p.gy, x: p.ex, m: p.cmd }[z] || []);

  // ---- DOM ----
  let R = null;
  function build() {
    const root = el('div'); root.id = 'tbl';
    root.innerHTML = '' +
      '<div class="tb-top"><button id="tbLeave" type="button">Leave</button><div class="tb-phase"><b id="tbTurn"></b><span class="who" id="tbWho"></span><span class="steps" id="tbSteps"></span></div><button id="tbAuto" type="button" title="Skip the steps where you have nothing to do"></button><button id="tbClassic" type="button" title="Show the original game picture">Classic view</button></div>' +
      '<div class="side opp"><div class="pl opp" id="plO"></div><div class="bf" id="bfO"></div></div>' +
      '<div class="mid" id="tbMid"><div class="stack" id="tbStack"></div></div>' +
      '<div class="side me"><div class="bf" id="bfM"></div><div class="pl me" id="plM"></div></div>' +
      // the dock sits right above the hand, in thumb reach on a phone: what to do next + the buttons that do it
      '<div class="dock" id="tbDock"><div class="prompt" id="tbPrompt"></div><div class="acts" id="tbActs"></div></div>' +
      '<div class="hand" id="tbHand"></div>' +
      '<div class="mod" id="tbZoom" hidden></div><div class="mod" id="tbMenu" hidden></div><div class="mod" id="tbZone" hidden></div><div class="toast" id="tbToast" hidden></div><div class="tbBanner" id="tbBanner" aria-live="polite"></div>';
    document.body.appendChild(root);
    R = { root, turn: root.querySelector('#tbTurn'), who: root.querySelector('#tbWho'), steps: root.querySelector('#tbSteps'), plO: root.querySelector('#plO'), plM: root.querySelector('#plM'), bfO: root.querySelector('#bfO'), bfM: root.querySelector('#bfM'),
      stack: root.querySelector('#tbStack'), mid: root.querySelector('#tbMid'), prompt: root.querySelector('#tbPrompt'), acts: root.querySelector('#tbActs'), hand: root.querySelector('#tbHand'), zoom: root.querySelector('#tbZoom'), menu: root.querySelector('#tbMenu'), zone: root.querySelector('#tbZone'), toast: root.querySelector('#tbToast'), banner: root.querySelector('#tbBanner') };
    R.acts.addEventListener('click', (e) => { const b = e.target.closest('button[data-c]'); if (b && !b.disabled) send(b.dataset.c); });
    root.querySelector('#tbLeave').addEventListener('click', () => { const b = document.getElementById('leaveBtn'); if (b) b.click(); });
    root.querySelector('#tbClassic').addEventListener('click', () => { document.body.classList.toggle('tbl-classic'); root.querySelector('#tbClassic').textContent = document.body.classList.contains('tbl-classic') ? 'Table view' : 'Classic view'; });
    const ab = root.querySelector('#tbAuto'), abTxt = () => { ab.textContent = autoOn() ? 'Auto-pass on' : 'Full control'; ab.classList.toggle('on', autoOn()); };
    abTxt(); ab.addEventListener('click', () => { try { localStorage.setItem('mtg.autopass', autoOn() ? '0' : '1'); } catch (_e) { /* private mode */ } S.autoOff = !S.autoOff; abTxt(); R.acts._k = ''; render(); });
    for (const m of [R.zoom, R.zone]) m.addEventListener('click', (e) => { if (e.target === m) closeMods(); });
    root.addEventListener('click', onClick);
    root.addEventListener('contextmenu', (e) => { const t = e.target.closest('[data-z]'); if (t && t._c) { e.preventDefault(); openZoom(t._c, +t.dataset.seat, t.dataset.z); } });
    let lp = null;
    // after a long-press Chrome on Android fires contextmenu and often no click, so the "swallow the click" flag is cleared on the next press
    root.addEventListener('pointerdown', (e) => { const t = e.target.closest('[data-z]'); if (!t || !t._c) return; t._lp = false; if (e.target.closest('button.info')) return; lp = setTimeout(() => { lp = null; t._lp = true; openZoom(t._c, +t.dataset.seat, t.dataset.z); }, 520); });
    for (const ev of ['pointerup', 'pointercancel', 'pointermove']) root.addEventListener(ev, (e) => { if (lp && (ev !== 'pointermove' || Math.abs(e.movementX) + Math.abs(e.movementY) > 6)) { clearTimeout(lp); lp = null; } });
  }

  // ---- cards ----
  function paintArt(node, name, asBg) {
    if (node._art === name) return; node._art = name;
    Img.get(name).then((u) => { if (node._art !== name || !u) return; if (asBg) node.style.backgroundImage = 'url(' + u + ')'; else { node.src = u; node.classList.add('on'); } });
  }
  function mkChip() {
    const c = el('div', 'chip'); c.innerHTML = '<div class="art"></div><div class="nb"><div class="cn"></div><div class="ct"></div></div><div class="bd"></div><div class="cts" hidden></div><div class="pt" hidden></div><button class="info" type="button" aria-label="Show card">i</button>';
    c._a = c.querySelector('.art'); c._n = c.querySelector('.cn'); c._t = c.querySelector('.ct'); c._b = c.querySelector('.bd'); c._k = c.querySelector('.cts'); c._p = c.querySelector('.pt'); return c;
  }
  function updChip(e, c, seat, z, i) {
    e._c = c; e.dataset.seat = seat; e.dataset.z = z; e.dataset.i = c.i;
    const col = colorKey(c), land = c.k === 'l';
    const can = z === 'm' ? playState(c, seat) === 'can' : (z === 'b' && combatReady(c, seat));
    const cls = 'chip' + (land ? ' land' : '') + (col ? ' col-' + col : '') + (c.tp ? ' tapped' : '') + (c.vt ? ' vt' : '') + (c.sel ? ' sel' : '') + (c.at ? ' atk' : '') + (c.bl ? ' blk' : '') + (S.s && S.s.tc && mySide(S.s.loc) && actingMe() && !c.vt && !c.sel ? ' dim' : '') + (can ? ' can' : '');
    if (e.className !== cls) e.className = cls;
    if (e._n.textContent !== c.n) e._n.textContent = c.n;
    const ty = cardTypeLine(c); if (e._t.textContent !== ty) e._t.textContent = ty;
    if (!c.tk) paintArt(e._a, c.n, true);
    const bd = (c.cm ? 'C' : '') + (c.at ? 'A' : '') + (c.bl ? 'B' : '') + (c.ss ? 'S' : '') + (c.tp ? 'T' : '');
    if (e._bd !== bd) { e._bd = bd; e._b.textContent = ''; if (c.cm) e._b.appendChild(el('i', 'cmd', 'CMD')); if (c.at) e._b.appendChild(el('i', 'atk', 'ATK')); if (c.bl) e._b.appendChild(el('i', 'blk', 'BLK')); if (c.tp) e._b.appendChild(el('i', 'tp', 'TAP')); if (c.ss) e._b.appendChild(el('i', 'ss', 'NEW')); }
    const ct = counterText(c); e._k.hidden = !ct; if (e._k.textContent !== ct) e._k.textContent = ct;
    if (c.k === 'c' && c.p != null) {
      const t = c.p + '/' + (c.t - (c.dm || 0)); e._p.hidden = false; if (e._p.textContent !== t) e._p.textContent = t;
      e._p.classList.toggle('dmg', !!c.dm);
    } else e._p.hidden = true;
  }
  function mkHand() {
    const h = el('div', 'hc'); h.innerHTML = '<div class="face"><div class="cdface"><div class="h"></div><div class="ty"></div><div class="tx"></div></div><img class="im" alt=""><div class="mc"></div><div class="pt3" hidden></div></div><div class="cap"><span class="t"></span></div><button class="info" type="button" aria-label="Read card">i</button>';
    h._h = h.querySelector('.h'); h._ty = h.querySelector('.ty'); h._tx = h.querySelector('.tx'); h._im = h.querySelector('.im'); h._pt = h.querySelector('.pt3'); h._t = h.querySelector('.cap .t'); h._mc = h.querySelector('.mc'); return h;
  }
  function updHand(e, c, seat, z, i) {
    e._c = c; e.dataset.seat = seat; e.dataset.z = z; e.dataset.i = c.i;
    const ps = playState(c, seat), why = ps === 'no' ? whyNot(c, seat) : '';
    const cls = 'hc' + (c.vt ? ' vt' : '') + (c.sel ? ' sel' : '') + (ps ? ' ' + ps : ''); if (e.className !== cls) e.className = cls;
    if (why) { if (e.dataset.why !== why) e.dataset.why = why; } else if (e.dataset.why != null) delete e.dataset.why;
    if (e._h.textContent !== c.n) { e._h.textContent = c.n; e._ty.textContent = c.ty || ''; e._tx.textContent = c.tx || ''; e._t.textContent = c.n; }
    setMana(e._mc, c.m || ''); paintArt(e._im, c.n, false);
    if (c.k === 'c' && c.p != null) { e._pt.hidden = false; e._pt.textContent = c.p + '/' + c.t; } else e._pt.hidden = true;
  }
  // keyed list: reuse the element of each card (so its picture does not reload), in engine order
  function syncList(host, cards, seat, z, mk, upd, keyPrefix) {
    const old = host._m || (host._m = new Map()), seen = new Set(); let prev = null;
    cards.forEach((c, i) => {
      const k = keyPrefix + c.u; seen.add(k); let e = old.get(k);
      if (!e) { e = mk(); old.set(k, e); }
      upd(e, c, seat, z, i);
      const want = prev ? prev.nextSibling : host.firstChild;
      if (want !== e) host.insertBefore(e, want);
      prev = e;
    });
    for (const [k, e] of old) if (!seen.has(k)) { Fx.leave(e); e.remove(); old.delete(k); }
  }

  // ---- zoom / zone list / menu ----
  function closeMods() { S.zoom = null; S.zone = null; R.zoom.hidden = true; R.zone.hidden = true; }
  function findCard(seat, z, u) { const p = S.s && S.s.players[seat]; if (!p) return null; const l = zoneOf(p, z); for (let i = 0; i < l.length; i++) if (l[i].u === u) return { c: l[i], i }; return null; }
  function openZoom(c, seat, z) { S.zoom = { seat, z, u: c.u }; S.zone = S.zone; renderZoom(); }
  function faceInto(host, c) {
    host.textContent = '';
    const f = el('div', 'cdface'); f.appendChild(el('div', 'h', c.n)); f.appendChild(el('div', 'ty', c.ty || '')); f.appendChild(el('div', 'tx', c.tx || '')); if (c.k === 'c' && c.p != null) f.appendChild(el('div', 'pt2', c.p + '/' + c.t)); host.appendChild(f);
    const im = el('img', 'im'); im.alt = c.n; host.appendChild(im); paintArt(im, c.n, false);
  }
  function renderZoom() {
    if (!S.zoom) { R.zoom.hidden = true; return; }
    const f = findCard(S.zoom.seat, S.zoom.z, S.zoom.u); if (!f) { S.zoom = null; R.zoom.hidden = true; return; }
    const c = f.c, seat = S.zoom.seat, z = S.zoom.z, mine = mySide(seat);
    const ps = (z === 'h' || z === 'm') ? playState(c, seat) : '';
    const key = JSON.stringify([c.u, c.tp, c.p, c.t, c.at, c.bl, c.dm, c.ct, S.s.ph, S.s.act, !!S.s.tc, !!c.vt, ps, ps === 'no' && whyNot(c)]);
    if (R.zoom._k === key && !R.zoom.hidden) return; R.zoom._k = key;
    R.zoom.hidden = false; R.zoom.textContent = '';
    const wrap = el('div', 'card-z'), big = el('div', 'big'); faceInto(big, c); wrap.appendChild(big);
    const info = el('div', 'info'); info.appendChild(el('h3', null, c.n));
    const mr = el('div', 'mc'); mr.appendChild(manaNodes(c.m || '')); if (c.m) info.appendChild(mr);
    info.appendChild(el('div', 'ty2', (c.ty || '') + (c.k === 'c' && c.p != null ? '   ' + c.p + '/' + c.t : '')));
    if (c.tx) info.appendChild(el('div', 'rules', c.tx));
    const stt = []; if (c.tp) stt.push('Tapped'); if (c.ss) stt.push('Summoning sick'); if (c.at) stt.push('Attacking'); if (c.bl) stt.push('Blocking'); if (c.dm) stt.push(c.dm + ' damage'); const ctx = counterText(c); if (ctx) stt.push('Counters: ' + ctx); if (c.tk) stt.push('Token'); if (c.cm) stt.push('Commander');
    if (stt.length) info.appendChild(el('div', 'st', stt.join('  -  ')));
    if (ps === 'no') info.appendChild(el('div', 'why', whyNot(c)));      // why this card is not glowing
    const btns = el('div', 'btns'), add = (txt, cls, fn) => { const b = el('button', cls, txt); b.type = 'button'; b.addEventListener('click', fn); btns.appendChild(b); return b; };
    const can = actingMe() && mine && !S.s.tc;
    if (can && z === 'h') add(c.k === 'l' ? 'Play land' : 'Cast', 'pri', () => { closeMods(); castCard(seat, z, c.u); });
    if (can && z === 'm') add('Cast commander', 'pri', () => { closeMods(); castCard(seat, z, c.u); });
    if (can && z === 'b') {
      if (S.s.ph === 6 && myTurn() && c.k === 'c') add(c.at ? 'Remove from attack' : 'Attack with this', 'pri', () => { closeMods(); send('c ' + seat + ' b ' + f.i); });
      else add(c.k === 'l' ? 'Tap for mana' : 'Tap / use ability', 'pri', () => { closeMods(); send('c ' + seat + ' b ' + f.i); });
    }
    if (S.s.tc && actingMe() && (c.vt || c.sel)) add(c.sel ? 'Unselect' : 'Choose as target', 'pri', () => { closeMods(); send('c ' + seat + ' ' + z + ' ' + f.i); });
    add('Close', null, closeMods);
    info.appendChild(btns); wrap.appendChild(info); R.zoom.appendChild(wrap);
  }
  // an offer to respond with nothing on the stack is answered "let it resolve"; repeated while the engine keeps asking (it asks again each step)
  function autoAsk() {
    const s = S.s; if (!s || s.ask == null || s.ask !== s.loc || s.stack.length) return;
    const now = performance.now(); if (now - (S.autoAskAt || 0) < 350) return; S.autoAskAt = now; send('k ok');
  }
  setInterval(autoAsk, 300);
  const stackLabel = (it) => (/^StackAbility/.test(it.n) ? ((/Source: ([^)]*)\)/.exec(it.n) || [])[1] || it.src || 'A permanent') + ' ability' : it.n + (it.src && it.src !== it.n ? ' (' + it.src + ')' : ''));
  const ZN = { g: 'Graveyard', x: 'Exile', m: 'Command zone' };
  function openZone(seat, z) { S.zone = { seat, z }; renderZone(); }
  function renderZone() {
    if (!S.zone) { R.zone.hidden = true; return; }
    const p = S.s.players[S.zone.seat]; const list = zoneOf(p, S.zone.z);
    R.zone.hidden = false; R.zone.textContent = '';
    const box = el('div', 'box'); box.appendChild(el('h3', null, nameOf(p) + ': ' + ZN[S.zone.z] + ' (' + list.length + ')'));
    const zl = el('div', 'zl'); box.appendChild(zl);
    if (!list.length) zl.appendChild(el('div', 'emp', 'Empty'));
    list.forEach((c, i) => { const ch = mkChip(); updChip(ch, c, S.zone.seat, S.zone.z, i); zl.appendChild(ch); });
    const b = el('button', null, 'Close'); b.type = 'button'; b.addEventListener('click', closeMods); box.appendChild(b); R.zone.appendChild(box);
  }
  function renderMenu() {
    const s = S.s;
    // the engine offers a chance to respond at some steps even with nothing on the stack; with nothing to respond to that offer is answered "let it resolve"
    autoAsk();
    const askMe = s.ask != null && s.ask === s.loc && s.stack.length > 0, menu = s.menu && actingMe() ? s.menu : null;
    const key = JSON.stringify([!!menu && menu, askMe]);
    if (!menu && !askMe) { R.menu.hidden = true; R.menu._k = ''; return; }
    if (R.menu._k === key && !R.menu.hidden) return; R.menu._k = key;
    R.menu.hidden = false; R.menu.textContent = '';
    const box = el('div', 'box');
    if (menu) {
      box.appendChild(el('h3', null, menu.title || 'Choose'));
      menu.items.forEach((t, i) => { const b = el('button', /^cancel$/i.test(t) ? 'bad' : (i === 0 ? 'pri' : null), t); b.type = 'button'; b.addEventListener('click', () => send('m ' + i)); box.appendChild(b); });
    } else {
      box.appendChild(el('h3', null, 'Respond?'));
      const names = s.stack.map(stackLabel).join(', '); if (names) box.appendChild(el('div', 'emp', 'On the stack: ' + names));
      const mk = (t, k, cls) => { const b = el('button', cls, t); b.type = 'button'; b.addEventListener('click', () => send('k ' + k)); box.appendChild(b); };
      mk('Respond (I want to cast something)', 'sec', 'pri'); mk('Let it resolve', 'ok'); mk('Let everything resolve this turn', 'pri');
    }
    R.menu.appendChild(box);
  }
  function toast(t, ms) { R.toast.textContent = t; R.toast.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => { R.toast.hidden = true; }, ms || 2200); }

  // ---- actions ----
  let waiter = null;
  const nextState = (ms) => new Promise((r) => { const t = setTimeout(() => { waiter = null; r(false); }, ms || 500); waiter = () => { clearTimeout(t); waiter = null; r(true); }; });
  const tappedCount = (p) => p.bf.filter((c) => c.tp).length;
  // Wagic does not tap lands for a spell: the player taps lands (each adds mana to the pool), then clicks the card. This does the same, in that order.
  const BASIC = { plains: 'W', island: 'U', swamp: 'B', mountain: 'R', forest: 'G' };
  function landColors(c) {
    const b = BASIC[(c.n || '').toLowerCase()]; if (b) return b;
    let out = ''; const t = c.tx || ''; if (/any color|any one color/i.test(t)) return 'WUBRG';
    t.replace(/(^|[^A-Za-z])([WUBRG])(?![a-z])/g, (_m, _p, k) => { if (out.indexOf(k) < 0) out += k; return ''; }); return out;
  }
  function parseCost(str) {                                               // "{1}{w}{w}" -> { W:2, gen:1, hyb:[['R','G']] }
    const need = { W: 0, U: 0, B: 0, R: 0, G: 0, gen: 0, hyb: [] };
    (str || '').replace(/\{([^}]+)\}/g, (_m, t) => {
      const u = t.toUpperCase();
      if (/^\d+$/.test(u)) need.gen += +u; else if (/^[WUBRG]$/.test(u)) need[u]++; else if (/^[WUBRG](\/[WUBRG])+$/.test(u)) need.hyb.push(u.split('/')); else if (u === 'X') { /* X is paid as 0 */ } else need.gen++;
      return '';
    });
    return need;
  }
  function planTaps(p, cost) {                                            // indices of untapped lands to tap, [] when the pool already covers it
    const need = parseCost(cost), pool = parseCost(p.pool);
    for (const k of ['W', 'U', 'B', 'R', 'G']) { const use = Math.min(need[k], pool[k]); need[k] -= use; pool[k] -= use; }
    let gen = need.gen; const spare = pool.W + pool.U + pool.B + pool.R + pool.G + pool.gen; gen = Math.max(0, gen - spare);
    const lands = p.bf.map((c, i) => ({ c, i, col: landColors(c) })).filter((x) => x.c.k === 'l' && !x.c.tp);
    const taken = new Set(), plan = [];
    const take = (pred, want) => { const x = lands.filter((l) => !taken.has(l.i) && pred(l)).sort((a, b) => a.col.length - b.col.length)[0]; if (!x) return false; taken.add(x.i); plan.push({ i: x.i, want: want || '' }); return true; };
    for (const k of ['W', 'U', 'B', 'R', 'G']) for (let n = 0; n < need[k]; n++) if (!take((l) => l.col.indexOf(k) >= 0, k)) return null;
    for (const h of need.hyb) if (!take((l) => h.some((k) => l.col.indexOf(k) >= 0), h[0])) return null;
    for (let n = 0; n < gen; n++) if (!take(() => true)) return null;
    return plan;
  }
  // ---- what the local player can do right now (drives the glow, the dimming and the next-step prompt) ----
  // "pl" is the engine's own timing/restriction verdict (wagic_ui.h wuiTimingOk), sent only to the seat that must act with no prompt open; mana is
  // the page's side: the pool already pays ("af"), or planTaps finds untapped lands that do (the same plan castCard will tap).
  const respondOffer = () => S.s && S.s.ask != null && S.s.ask === S.s.loc && S.s.stack.length > 0;
  const deciding = () => { const s = S.s; return !!s && actingMe() && !s.tc && !s.pay && !s.menu && !s.combat && !s.over && !respondOffer(); };
  // "pl" does not look at targets (wuiTimingOk stops at timing + restrictions), so an Exile-target-creature instant glowed on an empty table, the tap
  // tapped lands for it and the engine then refused the card (seen in a real duel: Swords to Plowshares, turn 1). The page rules out the plain cases:
  // an instant/sorcery whose text needs "target <kind>" or an Aura that says "Enchant <kind>", when no such permanent (or spell) exists. Modal spells
  // ("Choose one") and anything it cannot read are left to the engine.
  const TKIND = { creature: /creature/i, artifact: /artifact/i, enchantment: /enchantment/i, land: /land/i, planeswalker: /planeswalker/i, permanent: /./ };
  const KINDS = 'creature|artifact|enchantment|land|planeswalker|permanent|spell|player';
  function lacksTarget(c) {
    const s = S.s; if (!s || !(c.k === 'i' || c.k === 's' || c.k === 'e')) return false;
    const tx = c.tx || ''; if (/choose (one|two|any)/i.test(tx)) return false;
    let m, mods = '';
    if (c.k === 'e') { m = new RegExp('^\\s*Enchant (' + KINDS + ')\\b(?! card)([^.\\n]*)', 'i').exec(tx); if (!m) return false; }
    else {
      m = /\btarget ((?:(?:attacking|blocking|tapped|untapped|nonblack|nonwhite|nonartifact|nonland|non-\w+|white|blue|black|red|green|artifact|enchantment|creature) )*)(creature|artifact|enchantment|land|planeswalker|permanent|spell)\b(?! card)([^.]*)/i.exec(tx);
      if (!m) return false;
      mods = m[1].toLowerCase(); m = [m[0], m[2], m[3]];
      if (/ or any target/i.test(m[0])) return false;
    }
    // "target artifact or enchantment", "creature or land", "creature, artifact, or planeswalker": every listed kind counts, not just the first
    const kinds = [m[1].toLowerCase()]; let rest = (m[2] || '').toLowerCase(), k2;
    const LIST = new RegExp('^(?:\\s*,\\s*(?:and\\/or\\s+|or\\s+)?|\\s+and\\/or\\s+|\\s+or\\s+)(' + KINDS + ')\\b');
    while ((k2 = LIST.exec(rest))) { kinds.push(k2[1]); rest = rest.slice(k2[0].length); }
    if (kinds.indexOf('player') >= 0) return false;                       // a player is always there
    if (kinds.indexOf('spell') >= 0) return !s.stack.length && kinds.length === 1;
    const meP = s.players[s.loc], others = s.players.filter((p) => p.seat !== s.loc);
    const pools = / you control/.test(rest) && !/ you don.t control/.test(rest) ? [meP] : (/ (an opponent|you don.t) control/.test(rest) ? others : s.players);
    // combat / tap qualifiers: "target blocking creature" has no target outside combat
    const qual = (x) => (!/\battacking\b/.test(mods) || x.at) && (!/\bblocking\b/.test(mods) || x.bl) && (!/(^|\s)tapped\b/.test(mods) || x.tp) && (!/\buntapped\b/.test(mods) || !x.tp);
    const isKind = (x, kind) => kind === 'creature' ? x.k === 'c' : (kind === 'land' ? x.k === 'l' : (kind === 'permanent' || (TKIND[kind] || /./).test(x.ty || '')));
    return !pools.some((p) => p.bf.some((x) => qual(x) && kinds.some((kind) => isKind(x, kind))));
  }
  function playState(c, seat) {                                          // 'can' | 'no' | '' ('' = not the local player's decision: dim nothing)
    if (!mySide(seat) || !deciding()) return '';
    if (!c.pl) return 'no';
    if (lacksTarget(c)) return 'no';
    if (c.k === 'l' || c.af) return 'can';
    const p = me(); return p && planTaps(p, c.m || '') !== null ? 'can' : 'no';
  }
  function whyNot(c) {                                                   // best guess at the reason; the engine only says yes/no
    const s = S.s, sorcery = !myTurn() || !(s.ph === 4 || s.ph === 10) || s.stack.length > 0;
    if (c.pl && lacksTarget(c)) return 'No legal target';
    if (c.pl) return 'Not enough mana';
    if (c.k === 'l') return sorcery ? 'Lands: your main phase only' : 'Land already played this turn';
    if (c.k === 'i') return 'Cannot be cast right now';
    return sorcery ? 'Main phase only' : 'Cannot be cast right now';
  }
  function combatReady(c, seat) {                                        // can be declared as an attacker / blocker now (rules the engine checks on the click)
    const s = S.s; if (!s || !mySide(seat) || !actingMe() || s.tc || c.k !== 'c' || c.tp) return false;
    if (s.ph === 6 && myTurn()) return !c.ss && !c.at;
    if (s.ph === 7 && !myTurn()) return !c.bl;
    return false;
  }
  // ---- auto-pass (like Arena): when the local player must act and there is nothing they can do, the step is passed for them ----
  function autoOn() { if (S.autoOff == null) { let v = null; try { v = localStorage.getItem('mtg.autopass'); } catch (_e) { /* private mode */ } S.autoOff = v === '0'; } return !S.autoOff; }
  // castable now; "loose" is for the respond offer, where the engine may not send "pl": an instant / flash card the lands can pay counts as castable
  function canNow(c, loose) {
    if (!c.pl) { if (!loose || !(c.k === 'i' || /\bflash\b/i.test(c.tx || ''))) return false; }
    if (lacksTarget(c)) return false;
    if (c.k === 'l' || c.af) return true;
    const p = me(); return !!p && planTaps(p, c.m || '') !== null;
  }
  // an untapped permanent with an activated ability that is not just mana ("{2}, {T}: Draw a card", "Sacrifice X: ...", Equip)
  function hasAbility(p) {
    return p.bf.some((x) => {
      if (x.tp) return false; const t = x.tx || ''; if (/\bEquip\b/.test(t) || /planeswalker/i.test(x.ty || '')) return true;
      const re = /(?:^|[\n.]\s*)([^:.\n]{1,80}):\s*([^\n.]*)/g; let m;
      while ((m = re.exec(t))) {
        const cost = m[1], eff = m[2];
        if (!/\{|\b(sacrifice|pay|discard|exile|remove|tap)\b/i.test(cost) || /^\s*add\b/i.test(eff)) continue;
        if (/\{T\}/i.test(cost) && x.k === 'c' && x.ss) continue;       // a summoning-sick creature cannot use a {T} ability
        return true;
      }
      return false;
    });
  }
  function autoDecide() {                                                // { cmd, key } when the step should be passed for the player, else null
    const s = S.s; if (!s || !R || !autoOn() || S.busy || s.over || s.menu || s.tc || s.pay || s.combat || s.mull || S.zoom || S.zone) return null;
    if (document.body.classList.contains('tbl-classic')) return null;
    const loc = s.players[s.loc]; if (!loc) return null;
    const key = JSON.stringify([s.turn, s.ph, s.cur, s.act, s.ask, s.stack.map((it) => it.n)]), cards = loc.hand.concat(loc.cmd);
    if (s.ask != null && s.ask === s.loc) {                                 // "respond?" offer: empty stack is autoAsk's; otherwise let it resolve if nothing answers it
      if (!s.stack.length || cards.some((c) => canNow(c, true))) return null;
      return { cmd: 'k ok', key };
    }
    if (s.act !== s.loc) return null;
    const my = s.cur === s.loc, ready = loc.bf.some((c) => combatReady(c, loc.seat));
    // a castable card stops only where Arena's default stops do: my main phases, a spell on the stack, and combat once creatures attack;
    // an instant held in hand does not stop upkeep / draw / end step / the opponent's main phases
    const fight = (s.ph === 6 || s.ph === 7) && s.players.some((p) => p.bf.some((c) => c.at));
    if ((s.stack.length || fight || (my && (s.ph === 4 || s.ph === 10))) && cards.some((c) => canNow(c, false))) return null;
    if (s.ph === 6 && my && (ready || loc.bf.some((c) => c.at))) return null;          // the player decides the attack
    if (s.ph === 7 && !my && (loc.bf.some((c) => c.bl) || (ready && s.players.some((p) => p.seat !== s.loc && p.bf.some((c) => c.at))))) return null;
    if (my && (s.ph === 4 || s.ph === 10) && hasAbility(loc)) return null;
    return { cmd: 'n', key };
  }
  let autoT = 0, autoKey = '';
  function autoTick() {                                                  // paced: the pass goes out ~330 ms after the state settles, once per state
    const d = autoDecide();
    if (!d) { if (autoT) { clearTimeout(autoT); autoT = 0; } autoKey = ''; return null; }
    if (d.key === S.autoSent) {                                          // sent, and the state has not moved on: the engine dropped it (seen in the damage step) - send it again
      if (performance.now() - (S.autoSentAt || 0) >= 1500 && !autoT) { S.autoSentAt = performance.now(); send(d.cmd); }
      return d;
    }
    if (autoKey !== d.key) {
      clearTimeout(autoT); autoKey = d.key;
      autoT = setTimeout(() => { autoT = 0; const d2 = autoDecide(); if (d2 && d2.key === autoKey && d2.key !== S.autoSent) { S.autoSent = d2.key; S.autoSentAt = performance.now(); send(d2.cmd); } autoKey = ''; }, 330);
    }
    return d;
  }
  setInterval(() => { if (R && S.s && document.body.classList.contains('dom-table')) autoTick(); }, 300);
  S.autoDecide = autoDecide; S.hasAbility = hasAbility;                     // read by the test harnesses
  const COLW = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
  async function answerMana(want) {
    const m = S.s.menu; if (!m) return;
    let idx = want ? m.items.findIndex((t) => new RegExp('\\b' + COLW[want] + '\\b', 'i').test(t)) : -1;
    if (idx < 0) idx = m.items.findIndex((t) => !/^cancel$/i.test(t));
    send('m ' + idx); await nextState(450); await sleep(150);
  }
  async function castCard(seat, z, u) {
    if (S.busy) return; S.busy = true;
    try {
      let f = findCard(seat, z, u); if (!f) return;
      const isLand = f.c.k === 'l';
      if (!isLand) {
        const plan = planTaps(S.s.players[seat], f.c.m || '');
        if (plan === null) { toast('Not enough mana for ' + f.c.n + ' (' + (f.c.m ? f.c.m.replace(/[{}]/g, ' ').toUpperCase().trim() : 'free') + ')'); return; }
        for (const t of plan) {
          send('c ' + seat + ' b ' + t.i); await nextState(450); await sleep(140);
          if (S.s.menu) await answerMana(t.want);                          // a land that makes any colour asks which ("Add 1 red mana")
        }
      }
      // click the card; if the engine did not take it (a commander's tax, a cost the plan missed) tap one more land and try again
      for (let tries = 0; tries < 8; tries++) {
        f = findCard(seat, z, u); if (!f) return;                          // it left the zone: played / cast
        const before = JSON.stringify([S.s.stack.length, S.s.players[seat].hand.length, S.s.players[seat].cmd.length]);
        send('c ' + seat + ' ' + z + ' ' + f.i); await nextState(500); await sleep(260);
        if (!findCard(seat, z, u)) return;
        if (S.s.menu || S.s.tc || S.s.pay) return;                           // the engine asks something: the prompt takes over
        if (JSON.stringify([S.s.stack.length, S.s.players[seat].hand.length, S.s.players[seat].cmd.length]) !== before) return;
        // only a commander gets more lands after a refusal (its tax is not in c.m); any other refusal is a target / rule the page cannot see, and
        // tapping on would burn the player's lands for nothing
        const more = S.s.players[seat].bf.map((c, i) => [c, i]).find(([c]) => c.k === 'l' && !c.tp);
        if (!more || isLand || z !== 'm') { toast('Cannot ' + (isLand ? 'play ' : 'cast ') + f.c.n + ' now' + (isLand ? '' : ' (no legal target, or a rule blocks it)')); return; }
        send('c ' + seat + ' b ' + more[1]); await nextState(450); await sleep(140); if (S.s.menu) await answerMana('');
      }
      toast('Cannot cast ' + (f ? f.c.n : 'that') + ' now');
    } finally { S.busy = false; }
  }
  function onClick(e) {
    if (e.target.closest('button.info')) { const t = e.target.closest('[data-z]'); if (t && t._c) openZoom(t._c, +t.dataset.seat, t.dataset.z); return; }
    const cnt = e.target.closest('[data-zone]'); if (cnt) { openZone(+cnt.dataset.seat, cnt.dataset.zone); return; }
    const pl = !e.target.closest('[data-z]') && e.target.closest('.pl[data-seat]'); if (pl && !e.target.closest('button')) { if (S.s && S.s.tc && pl.classList.contains('vt')) send('p ' + pl.dataset.seat); return; }
    const t = e.target.closest('[data-z]'); if (!t || !t._c || !S.s) return;
    if (t._lp) { t._lp = false; return; }
    const seat = +t.dataset.seat, z = t.dataset.z, c = t._c, i = +t.dataset.i, s = S.s;
    if (S.zone) { if (s.tc && actingMe() && (c.vt || c.sel)) send('c ' + seat + ' ' + z + ' ' + i); else openZoom(c, seat, z); return; }
    // one tap plays a glowing card ('can' is never set while a target prompt is open, so target picking below is untouched)
    if ((z === 'h' || z === 'm') && !s.tc && playState(c, seat) === 'can') { castCard(seat, z, c.u); return; }
    if (directMode() && actingMe()) {                                     // a prompt that is answered by tapping cards: targets, attackers, blockers
      if (s.tc) { if (c.vt || c.sel) send('c ' + seat + ' ' + z + ' ' + i); else openZoom(c, seat, z); return; }
      send('c ' + seat + ' ' + z + ' ' + i); return;
    }
    openZoom(c, seat, z);
  }
  function directMode() {
    const s = S.s; if (!s) return false;
    if (s.tc) return true;
    if (s.ph === 6 && s.cur === s.loc) return true;                      // declare attackers: tap a creature to send it
    if (s.ph === 7 && s.cur !== s.loc) return true;                      // declare blockers: tap yours, then the attacker
    return false;
  }

  // ---- motion: every change on the table moves instead of jumping ----
  // FLIP: positions are read before a render and after it; a card whose place changed slides from the old place (the 'translate' property, so it
  // adds to the lift of a glowing hand card instead of replacing it). A new card fades/scales in; a card that left fades out as a ghost - and if a
  // card of the same name arrived elsewhere in the same render (hand -> battlefield) the ghost flies there first.
  const Fx = (function () {
    const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
    const EASE = 'cubic-bezier(.2,.8,.2,1)';
    let snap = null, gone = [];
    const off = () => mq.matches || document.hidden || !R || document.body.classList.contains('tbl-classic') || !Element.prototype.animate;
    const hosts = () => [R.bfO, R.bfM, R.hand, R.plO, R.plM];
    function each(fn) { for (const h of hosts()) for (const e of h.querySelectorAll('.chip, .hc')) fn(e); }
    function pos(e) { const r = e.getBoundingClientRect(), h = e.parentElement === R.hand ? R.hand.scrollLeft : 0; return { x: r.left + h, y: r.top, r }; }
    function before() { for (const x of gone) x.g.remove(); snap = null; gone = []; if (off()) return; snap = new Map(); each((e) => { if (e._fx) { e._fx.cancel(); e._fx = null; } }); each((e) => snap.set(e, pos(e))); }
    function leave(e) {
      const p = snap && snap.get(e); if (!p || p.r.width <= 0) return;
      const g = e.cloneNode(true); g.classList.add('fx-ghost'); g.removeAttribute('data-z'); g.removeAttribute('data-seat');
      Object.assign(g.style, { position: 'fixed', left: p.r.left + 'px', top: p.r.top + 'px', width: p.r.width + 'px', height: p.r.height + 'px', margin: '0', zIndex: 40, pointerEvents: 'none' });
      R.root.appendChild(g); gone.push({ n: e._c && e._c.n, g, r: p.r });
    }
    function after() {
      if (!snap) { for (const x of gone) x.g.remove(); gone = []; return; }
      const fresh = [];
      each((e) => {
        const o = snap.get(e);
        if (!o) { fresh.push(e); return; }
        const p = pos(e), dx = o.x - p.x, dy = o.y - p.y;
        if (Math.abs(dx) + Math.abs(dy) > 1) e._fx = e.animate([{ translate: dx + 'px ' + dy + 'px' }, { translate: '0px 0px' }], { duration: 320, easing: EASE });
      });
      for (const e of fresh) {
        const r = e.getBoundingClientRect(), gi = gone.findIndex((x) => x.n && e._c && x.n === e._c.n);
        if (gi >= 0 && r.width > 0) {                                       // the same card moved zones: fly the ghost onto the new card, then show it
          const x = gone.splice(gi, 1)[0], sx = r.width / x.r.width, sy = r.height / x.r.height;
          x.g.style.transformOrigin = '0 0';
          x.g.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(' + (r.left - x.r.left) + 'px,' + (r.top - x.r.top) + 'px) scale(' + sx + ',' + sy + ')', opacity: .35 }], { duration: 380, easing: EASE }).onfinish = () => x.g.remove();
          e._fx = e.animate([{ opacity: 0 }, { opacity: 0, offset: .6 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
        } else e._fx = e.animate([{ opacity: 0, scale: '.82' }, { opacity: 1, scale: '1' }], { duration: 280, easing: EASE });
      }
      for (const x of gone) x.g.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-10px) scale(.92)' }], { duration: 260, easing: 'ease-in' }).onfinish = () => x.g.remove();
      gone = []; snap = null;
    }
    function pop(node, kf, ms) { if (!off() && node) node.animate(kf, { duration: ms || 260, easing: EASE }); }
    let bannerT = 0;
    function banner(text, cls) {
      if (off()) return; const b = R.banner; b.textContent = text; b.className = 'tbBanner on ' + cls;
      clearTimeout(bannerT); bannerT = setTimeout(() => { b.className = 'tbBanner ' + cls; }, 1100);
    }
    return { before, leave, after, pop, banner, off };
  })();

  // ---- render ----
  function renderPlayer(host, p, bf) {
    if (!host._built) {
      host._built = true; host.dataset.seat = p.seat;
      host.innerHTML = '<span class="nm"></span><span class="life"></span><span class="cnt"><span>Library</span><b class="lib"></b></span><span class="cnt"><span>Hand</span><b class="hn"></b></span>' +
        '<button class="cnt" data-zone="g" type="button"><span>Graveyard</span><b class="gy"></b></button><button class="cnt" data-zone="x" type="button"><span>Exile</span><b class="ex"></b></button><span class="cnt pz" hidden><span>Poison</span><b class="po"></b></span>' +
        '<span class="pool" title="Mana in the pool"></span><span class="grow"></span><span class="cmdrow"></span>';
      host._r = { nm: host.querySelector('.nm'), life: host.querySelector('.life'), lib: host.querySelector('.lib'), hn: host.querySelector('.hn'), gy: host.querySelector('.gy'), ex: host.querySelector('.ex'), po: host.querySelector('.po'), pz: host.querySelector('.pz'), pool: host.querySelector('.pool'), cmd: host.querySelector('.cmdrow') };
    }
    host.dataset.seat = p.seat; for (const b of host.querySelectorAll('button.cnt')) b.dataset.seat = p.seat;
    const r = host._r, cls = (host.classList.contains('me') ? 'pl me' : 'pl opp') + (p.vt ? ' vt' : '') + (p.sel ? ' sel' : ''); if (host.className !== cls) host.className = cls;
    const nm = nameOf(p); if (r.nm.textContent !== nm) r.nm.textContent = nm;
    if (host._life != null && host._life !== p.life) {
      const d = p.life - host._life, f = el('span', 'lifefx ' + (d < 0 ? 'down' : 'up'), (d > 0 ? '+' : '') + d); r.life.appendChild(f); setTimeout(() => f.remove(), 1200);
      Fx.pop(r.life, [{ scale: '1.45', color: d < 0 ? '#ff6b5e' : '#7dffa8' }, { scale: '1' }], 520);
    }
    host._life = p.life;
    if (r.life.firstChild && r.life.firstChild.nodeType === 3) { if (r.life.firstChild.data !== String(p.life)) r.life.firstChild.data = String(p.life); } else r.life.insertBefore(document.createTextNode(String(p.life)), r.life.firstChild);
    r.life.className = 'life' + (p.life <= 5 ? ' low' : '');
    r.lib.textContent = p.lib; r.hn.textContent = p.handN; r.gy.textContent = p.gyN; r.ex.textContent = p.exN;
    r.pz.hidden = !p.poison; r.po.textContent = p.poison;
    setMana(r.pool, p.pool);
    syncList(r.cmd, p.cmd, p.seat, 'm', mkChip, updChip, 'm');
  }
  function renderField(host, p) {
    if (!host._rows) { host._rows = { c: el('div', 'row'), o: el('div', 'row'), l: el('div', 'row') }; host.appendChild(host._rows.c); host.appendChild(host._rows.o); host.appendChild(host._rows.l); host._emp = el('div', 'emp', 'No permanents yet'); host.appendChild(host._emp); }
    const g = { c: [], o: [], l: [] }; p.bf.forEach((c) => g[c.k === 'c' ? 'c' : (c.k === 'l' ? 'l' : 'o')].push(c));
    for (const k of ['c', 'o', 'l']) syncList(host._rows[k], g[k], p.seat, 'b', mkChip, updChip, 'b');
    host._emp.hidden = p.bf.length > 0;
  }
  // the hand scrolls sideways on a phone: when the set of glowing cards changes and none of them is in view, slide the first one into view
  // (only on a change, so it never fights the player's own scrolling)
  function revealPlayable() {
    const cans = [...R.hand.querySelectorAll('.hc.can')], key = cans.map((e) => e._c.u).join(',');
    const sw = R.hand.scrollWidth; if (sw > 0) { if (R.hand._sw != null && sw < R.hand._sw) R.hand._shrank = true; R.hand._sw = sw; }
    if (key === R.hand._canK) return;
    const hr = R.hand.getBoundingClientRect(); if (hr.width <= 0) return;   // hidden (Classic view): keep the change for when the table shows again
    R.hand._canK = key; const shrank = !!R.hand._shrank; R.hand._shrank = false;
    // nothing glows any more: only when the hand got shorter (a card was just played, which leaves the scroll clamped mid-card) go back to the start;
    // a plain hand-off of priority leaves the player's own scroll alone
    if (!cans.length) { if (shrank && R.hand.scrollLeft > 0) R.hand.scrollTo({ left: 0, behavior: 'smooth' }); return; }
    if (cans.some((e) => { const r = e.getBoundingClientRect(); return r.left >= hr.left - 1 && r.right <= hr.right + 1; })) return;
    const pad = parseFloat(getComputedStyle(R.hand).paddingLeft) || 0;
    R.hand.scrollTo({ left: Math.max(0, R.hand.scrollLeft + cans[0].getBoundingClientRect().left - hr.left - pad), behavior: 'smooth' });
  }
  function render() {
    const s = S.s; if (!s || !R) return;
    const loc = s.players[s.loc], opp = s.players.find((p) => p.seat !== s.loc) || s.players[1 - s.loc] || loc;
    Fx.before();
    R.root.classList.toggle('direct', directMode() && actingMe());
    const tk = s.turn + ':' + s.cur;
    if (R._tk !== tk) { if (R._tk != null && !s.over) Fx.banner(s.cur === s.loc ? 'Your turn' : (opp.ai ? "Computer's turn" : "Opponent's turn"), s.cur === s.loc ? 'me' : 'opp'); R._tk = tk; }
    // the engine counts from 0 (GameObserver::startGame sets turn = 0; nextPlayer() adds 1 at each end of turn), people count from 1
    const tt = 'Turn ' + (s.turn + 1) + '  -  ' + (PH[s.ph] || s.phn);
    if (R.turn.textContent !== tt) { R.turn.textContent = tt; Fx.pop(R.turn, [{ opacity: .35, translate: '0 3px' }, { opacity: 1, translate: '0 0' }], 220); }
    R.who.textContent = myTurn() ? 'Your turn' : (s.cur === opp.seat ? (opp.ai ? "Computer's turn" : "Opponent's turn") : ''); R.who.className = 'who ' + (myTurn() ? 'me' : 'opp');
    if (!R.steps._b) { R.steps._b = true; for (const [id, t] of STEPS) { const i = el('i', null, t); i.dataset.ph = id; R.steps.appendChild(i); } }
    for (const i of R.steps.children) i.classList.toggle('on', +i.dataset.ph === s.ph);
    renderPlayer(R.plO, opp, true); renderPlayer(R.plM, loc, false);
    renderField(R.bfO, opp); renderField(R.bfM, loc);
    syncList(R.hand, loc.hand, loc.seat, 'h', mkHand, updHand, 'h');
    revealPlayable();
    // stack
    const sk = JSON.stringify(s.stack); R.mid.classList.toggle('on', !!s.stack.length); if (R.stack._k !== sk) { R.stack._k = sk; R.stack.textContent = ''; if (s.stack.length) { R.stack.appendChild(el('span', 'sl', 'Stack')); for (const it of s.stack.slice().reverse()) R.stack.appendChild(el('span', 'si', stackLabel(it))); } }
    // ---- next step (the dock): always say what to do now, like Arena does; the forward button is loud only when nothing else is worth doing ----
    const mine = actingMe(), my = myTurn(), phase = PH[s.ph] || s.phn || '';
    let landN = 0, spellN = 0; for (const c of loc.hand.concat(loc.cmd)) if (playState(c, loc.seat) === 'can') { if (c.k === 'l') landN++; else spellN++; }
    let readyN = 0, atkN = 0, blkN = 0; for (const c of loc.bf) { if (combatReady(c, loc.seat)) readyN++; if (c.at) atkN++; if (c.bl) blkN++; }
    const castN = landN + spellN, attackStep = s.ph === 6 && my, blockStep = s.ph === 7 && !my;
    R.root.classList.toggle('my-turn', !!my); R.root.classList.toggle('acting', !!mine);
    R.root.classList.toggle('has-plays', castN > 0 || ((attackStep || blockStep) && readyN > 0));
    const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const B = (t) => '<b>' + esc(t) + '</b>', pc = (n) => '<span class="pc">' + n + '</span>', pl = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
    const top = s.stack.length ? stackLabel(s.stack[s.stack.length - 1]) : '', oppWho = opp.ai ? 'the computer' : 'your opponent';
    const lab = (my ? NEXT[s.ph] : (s.ph === 7 ? 'Confirm blockers' : 'Pass')) || 'Next';
    let prompt = '', acts = [];
    if (s.tc && mine) {
      const need = s.tc.max >= 1000 ? 'any number' : (s.tc.n + ' of ' + s.tc.max);
      prompt = 'Choose a target' + (s.tc.src ? ' for ' + B(s.tc.src) : '') + ' (' + need + '): tap a ringed card or player';
      acts.push(['Done', 'go pri', 'done', s.tc.n < 1 && s.tc.max < 1000]); acts.push(['Cancel', 'bad', 'cancel']);
    } else if (s.pay && mine) { prompt = 'Pay the extra cost: tap the cards you pay with, or Cancel'; acts.push(['Cancel', 'bad', 'cancel']); }
    else if (s.combat && mine) { prompt = 'Combat damage: assign damage / order blockers, then tap ' + B('OK'); acts.push(['OK', 'go pri', 'cok']); }
    else {
      if (s.mull) acts.push(['Mulligan', null, 'mull']);
      let soft = false;
      if (s.over) prompt = 'The game is over';
      else if (!mine) {                                                   // not our decision: say who we are waiting for and on what
        if (s.stack.length) prompt = 'Waiting for ' + oppWho + ' - ' + B(top) + ' is on the stack';
        else if (my) prompt = s.ph === 7 ? 'Waiting for ' + oppWho + ' to declare blockers' : 'Your turn - skipping to your next decision';   // same line as auto-pass: priority flips every step
        else prompt = (opp.ai ? "Computer's turn" : "Opponent's turn") + ' - nothing for you to do yet';   // no step name: it changed the line every step (the top bar has it)
      } else if (s.menu) prompt = 'Make a choice' + (s.menu.title ? ': ' + B(s.menu.title) : '');
      else if (respondOffer()) prompt = B(top) + ' is on the stack - respond or let it resolve';
      else if (s.mull) {
        // the engine also offers it in the upkeep of the second player's first turn (wagic_ui.h: turn 1, before DRAW), when no land can be played yet
        if (loc.hand.some((c) => c.k === 'l')) { prompt = 'Keep this hand? ' + (landN ? 'Play a land to keep it' : 'Tap ' + B(lab) + ' to keep it') + ', or ' + B('Mulligan'); soft = landN > 0; }
        else { prompt = 'No lands in this hand - tap ' + B('Mulligan') + ' for a new one'; soft = true; }   // keeping a landless hand is never the obvious tap
      }
      else if (attackStep) {
        // outside a main phase an instant in hand still glows, but it does not make passing the quiet option: passing is almost always right there
        if (atkN) prompt = pc(atkN) + ' attacking - tap more, or ' + B(lab);
        else if (readyN) { prompt = pc(readyN) + ' ready - tap creatures to attack, then ' + B(lab); soft = true; }
        else prompt = 'No creature can attack - ' + B(lab) + ' skips combat';
      } else if (blockStep) {
        const inc = opp.bf.filter((c) => c.at).length;
        if (blkN) prompt = pc(blkN) + ' blocking - block with more, or ' + B(lab);
        else if (readyN) { prompt = pl(inc, 'attacker') + ', ' + pc(readyN) + ' can block - tap yours, then the attacker'; soft = true; }
        else prompt = 'No creature can block - ' + B(lab) + ' takes the damage';
      } else if (s.stack.length) {
        prompt = B(top) + ' on the stack - ' + (spellN ? 'respond (' + pc(spellN) + ') or ' : '') + B(lab) + ' lets it resolve'; soft = spellN > 0;
      } else if (my && (s.ph === 4 || s.ph === 10)) {
        if (castN) { prompt = 'Your move: ' + (landN && spellN ? 'play a land or cast a spell' : (landN ? 'play a land' : 'cast a spell')) + ' - ' + pc(castN) + ' ready'; soft = true; }
        else prompt = 'Nothing else to play - tap ' + B(lab);
      } else if (castN) prompt = pc(castN) + ' glowing card' + (castN === 1 ? '' : 's') + ' can be cast now, or tap ' + B(lab);
      else prompt = (my ? 'Your ' : (opp.ai ? "Computer's " : "Opponent's ")) + esc(phase) + ' - tap ' + B(lab) + ' to continue';
      acts.push([lab, 'go ' + (soft ? 'soft' : 'pri'), 'n', !mine]);
    }
    // while steps pass by themselves the line stays the same for the whole run (a new sentence every 330 ms read as flicker); the top bar shows the step
    const ad = autoTick(); if (ad) prompt = my ? 'Your turn - skipping to your next decision' : (opp.ai ? "Computer's turn" : "Opponent's turn") + ' - nothing for you to do yet';
    const ak = JSON.stringify([prompt, acts]); if (R.acts._k !== ak) {
      R.acts._k = ak;
      if (R.prompt._p !== prompt) { R.prompt._p = prompt; R.prompt.innerHTML = prompt; Fx.pop(R.prompt, [{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], 240); }
      // the buttons are kept and updated in place (rebuilding them flashed the dock on every step); a click reads data-c
      const bs = R.acts.children;
      while (bs.length > acts.length) R.acts.lastChild.remove();
      acts.forEach(([t, cls, c, dis], i) => {
        let b = bs[i]; if (!b) { b = el('button'); b.type = 'button'; R.acts.appendChild(b); }
        const cn = cls || ''; if (b.className !== cn) b.className = cn;
        if (b.textContent !== t) { b.textContent = t; Fx.pop(b, [{ opacity: .4 }, { opacity: 1 }], 200); }
        b.dataset.c = c; b.disabled = !!dis;
      });
    }
    Fx.after();
    renderMenu(); renderZoom(); if (S.zone) renderZone();
  }
  let raf = 0;
  function onState(st) {
    // ActionStack keeps resolved / fizzled items in mObjects until its garbage collection (ActionStack.cpp:922-926, :1335), and wagic_ui.h sends them
    // with their state "st"; only NOT_RESOLVED (-2) is really on the stack. Without this a resolved spell stayed in the stack strip and the prompt said
    // "<spell> is on the stack - let it resolve" for the rest of the turn.
    if (st && Array.isArray(st.stack) && st.stack.some((it) => it.st != null && it.st !== -2)) st = Object.assign({}, st, { stack: st.stack.filter((it) => it.st == null || it.st === -2) });
    S.s = st; if (waiter) waiter();
    const active = !!st && !(window.__tblOff);
    document.body.classList.toggle('dom-table', active);
    if (!active) { if (R) closeMods(); return; }
    if (!R) build();
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; try { render(); } catch (e) { U.tblErr = String(e && e.stack || e); console.log('wagic:table render error ' + U.tblErr); } });
  }
  U.onState = onState; if (U.state) onState(U.state);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && R && (S.zoom || S.zone)) closeMods(); });
})();
