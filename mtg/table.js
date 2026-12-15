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
    const ready = new Map();                                              // name -> object URL once known, so a rebuilt node shows its picture at once
    function get(name) {
      if (!name) return Promise.resolve(null);
      const k = name.toLowerCase(); if (mem.has(k)) return mem.get(k);
      if (failed.has(k) && performance.now() - failed.get(k) < 60000) return Promise.resolve(null);
      const p = (async () => {
        const hit = await fromCache(name); if (hit) return hit;
        const b = await net(name); toCache(name, b); return URL.createObjectURL(b);
      })().then((u) => { if (u) ready.set(k, u); return u; }).catch(() => { mem.delete(k); failed.set(k, performance.now()); return null; });
      mem.set(k, p); return p;
    }
    const peek = (name) => (name && ready.get(name.toLowerCase())) || null;
    const bad = (name) => { if (!name) return; const k = name.toLowerCase(), u = ready.get(k); if (u) { try { URL.revokeObjectURL(u); } catch (_e) { /* gone */ } } ready.delete(k); mem.delete(k); failed.set(k, performance.now()); };
    return { get, peek, bad };
  })();

  // ---- small helpers ----
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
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
  // "tx" is the card's rules text (a string). The engine's commander-tax field may arrive under the same name as a NUMBER (or as "tax"):
  // each is read by its type, so neither is ever shown as the other
  const rulesOf = (c) => (typeof c.tx === 'string' ? c.tx : '');
  const taxOf = (c) => (typeof c.tx === 'number' ? c.tx : (typeof c.tax === 'number' ? c.tax : 0));
  // the engine joins abilities with " -- ": one line each. A token's text can be only the engine's note "() source: <card>": said in words
  const rulesLines = (c) => rulesOf(c).replace(/^\s*\(\)\s*source:\s*(.+)$/i, 'Made by $1').replace(/\s+--\s+/g, '\n');
  const isCmdrGame = () => !!S.s && S.s.players.some((p) => p.cmd.length || ['bf', 'gy', 'ex', 'hand'].some((z) => (p[z] || []).some((c) => c.cm)));
  // combat damage dealt to player p by one commander (the most from any single one: 21 from ONE commander loses)
  function cmdDamageTaken(p) {
    let n = null;
    for (const o of S.s.players) if (o.seat !== p.seat) for (const z of ['bf', 'cmd', 'gy', 'ex', 'hand']) for (const c of (o[z] || [])) if (typeof c.cdm === 'number') n = Math.max(n || 0, c.cdm);
    return n;
  }
  // a named counter reads "1 charge counter" / "3 charge counters" (a bare "charge" under the name read as part of it); P/T counters "+1/+1 x2"
  function counterText(c) { return (c.ct || []).map((k) => (k.n && !/^\d+\/\d+$/.test(k.n) ? (k.k || 1) + ' ' + k.n + ' counter' + ((k.k || 1) > 1 ? 's' : '') : ((k.p >= 0 ? '+' : '') + k.p + '/' + (k.t >= 0 ? '+' : '') + k.t) + (k.k > 1 ? ' x' + k.k : ''))).join(', '); }
  // the choices of an open target prompt that the state shows nowhere else (engine "tc.cands": a library, another player's hidden hand)
  const candsOf = (seat, z) => ((S.s && S.s.tc && Array.isArray(S.s.tc.cands)) ? S.s.tc.cands.filter((x) => x.seat === seat && x.z === z) : []);
  const zoneOf = (p, z) => (z === 'l' || z === 'r' || (z === 'h' && !p.local && !(p.hand || []).length) ? candsOf(p.seat, z) : ({ h: p.hand, b: p.bf, g: p.gy, x: p.ex, m: p.cmd }[z] || []));

  // ---- DOM ----
  let R = null;
  function build() {
    const root = el('div'); root.id = 'tbl';
    root.innerHTML = '' +
      '<div class="tb-top"><button id="tbLeave" type="button">Leave</button><div class="tb-phase"><b id="tbTurn"></b><span class="clock" id="tbClock" title="Game time"></span><span class="who" id="tbWho"></span><span class="steps" id="tbSteps"></span></div><button id="tbAuto" type="button" title="Skip the steps where you have nothing to do"></button><button id="tbClassic" type="button" title="Show the original game picture">Classic view</button></div>' +
      '<div class="side opp"><div class="pl opp" id="plO"></div><div class="bf" id="bfO"></div></div>' +
      '<div class="mid" id="tbMid"><div class="stack" id="tbStack"></div></div>' +
      '<div class="side me"><div class="bf" id="bfM"></div><div class="pl me" id="plM"></div></div>' +
      // the dock sits right above the hand, in thumb reach on a phone: what to do next + the buttons that do it
      // #tbLog: recent events (shown only where the dock has room: the right column of a sideways phone)
      '<div class="dock" id="tbDock"><div class="prompt" id="tbPrompt"></div><div class="log" id="tbLog" aria-live="off"></div><div class="acts" id="tbActs"></div></div>' +
      '<div class="hand" id="tbHand"></div>' +
      // big screens: the last spell cast (its picture, who cast it) and the recent events, on the felt at the right (table.css .lastp)
      '<div class="lastp" id="tbLast" aria-live="off" hidden><div class="lph">Last played</div><div class="lpc"><div class="lpi"></div></div><div class="lpw"></div><div class="lpl"></div></div>' +
      '<div class="mod" id="tbPick" hidden></div><div class="mod" id="tbZoom" hidden></div><div class="mod" id="tbMenu" hidden></div><div class="mod" id="tbZone" hidden></div><div class="toast" id="tbToast" hidden></div><div class="tbBanner" id="tbBanner" aria-live="polite"></div>';
    document.body.appendChild(root);
    R = { root, turn: root.querySelector('#tbTurn'), who: root.querySelector('#tbWho'), steps: root.querySelector('#tbSteps'), plO: root.querySelector('#plO'), plM: root.querySelector('#plM'), bfO: root.querySelector('#bfO'), bfM: root.querySelector('#bfM'),
      stack: root.querySelector('#tbStack'), mid: root.querySelector('#tbMid'), prompt: root.querySelector('#tbPrompt'), log: root.querySelector('#tbLog'), acts: root.querySelector('#tbActs'), hand: root.querySelector('#tbHand'), last: root.querySelector('#tbLast'), clock: root.querySelector('#tbClock'), zoom: root.querySelector('#tbZoom'), menu: root.querySelector('#tbMenu'), zone: root.querySelector('#tbZone'), pick: root.querySelector('#tbPick'), toast: root.querySelector('#tbToast'), banner: root.querySelector('#tbBanner') };
    // "!..." are the page's own buttons (no engine command): "!pick" shows the choices list again
    R.acts.addEventListener('click', (e) => { const b = e.target.closest('button[data-c]'); if (!b || b.disabled) return; if (b.dataset.c === '!pick') { S.pickOff = null; render(); return; } if (b.dataset.c === 'cancel') return cancelTc(); if (b.dataset.c === 'n' && S.s) { S.passedKey = passKey(S.s); S.passedAt = performance.now(); onState(S.s); } send(b.dataset.c); });
    root.querySelector('#tbLeave').addEventListener('click', () => { const b = document.getElementById('leaveBtn'); if (b) b.click(); });
    root.querySelector('#tbClassic').addEventListener('click', () => { document.body.classList.toggle('tbl-classic'); root.querySelector('#tbClassic').textContent = document.body.classList.contains('tbl-classic') ? 'Table view' : 'Classic view'; });
    const ab = root.querySelector('#tbAuto'), abTxt = () => { ab.textContent = autoOn() ? 'Auto-pass on' : 'Full control'; ab.classList.toggle('on', autoOn()); };
    abTxt(); ab.addEventListener('click', () => { try { localStorage.setItem('mtg.autopass', autoOn() ? '0' : '1'); } catch (_e) { /* private mode */ } S.autoOff = !S.autoOff; abTxt(); R.acts._k = ''; render(); });
    for (const m of [R.zoom, R.zone]) m.addEventListener('click', (e) => { if (e.target === m) closeMods(); });
    root.addEventListener('click', onClick);
    // pointing at a stack item (a mouse) shows its target arrows; leaving the stack goes back to the top item's. A scrolled stack redraws them
    // (only the arrows move: every item's text already shows where there is a mouse)
    R.stack.addEventListener('mouseover', (e) => { const si = e.target.closest('.si'); if (si && si._fid != null && S.stkHover !== si._fid) { S.stkHover = S.stkFocus = si._fid; drawArrows(); } });
    R.stack.addEventListener('mouseleave', () => { if (S.stkHover != null) { S.stkHover = null; S.stkFocus = null; drawArrows(); } });
    R.stack.addEventListener('scroll', () => drawArrows(), { passive: true });
    // the arrows also follow the cards they point at: a battlefield that scrolls (.more), a turned phone, any box that changes size
    for (const h of [R.bfO, R.bfM]) h.addEventListener('scroll', arrowsFrame, { passive: true });
    if (window.ResizeObserver) { const ro = new ResizeObserver(arrowsFrame); for (const n of [R.root, R.bfO, R.bfM, R.stack]) ro.observe(n); }
    root.addEventListener('contextmenu', (e) => { const t = e.target.closest('[data-z]'); if (t && t._c) { e.preventDefault(); openZoom(t._c, +t.dataset.seat, t.dataset.z); } });
    let lp = null;
    // after a long-press Chrome on Android fires contextmenu and often no click, so the "swallow the click" flag is cleared on the next press
    root.addEventListener('pointerdown', (e) => { const t = e.target.closest('[data-z]'); if (!t || !t._c) return; t._lp = false; if (e.target.closest('button.info')) return; lp = setTimeout(() => { lp = null; t._lp = true; openZoom(t._c, +t.dataset.seat, t.dataset.z); }, 520); });
    for (const ev of ['pointerup', 'pointercancel', 'pointermove']) root.addEventListener(ev, (e) => { if (lp && (ev !== 'pointermove' || Math.abs(e.movementX) + Math.abs(e.movementY) > 6)) { clearTimeout(lp); lp = null; } });
  }

  // ---- cards ----
  // a picture <img> shows only once it has really decoded ("on"); a failed one loses its src, so no broken-image icon and no alt text
  // (alt is always "": its system-font text would break the card-fonts rule) - the card's text face stays underneath instead. onPic(true|false) follows it.
  function paintArt(node, name, asBg, onPic) {
    if (node._art === name) return; node._art = name;
    if (asBg) { node.style.backgroundImage = ''; const u0 = Img.peek(name); if (u0) node.style.backgroundImage = 'url(' + u0 + ')'; else Img.get(name).then((u) => { if (node._art === name && u) node.style.backgroundImage = 'url(' + u + ')'; }); return; }
    const off = () => { node.classList.remove('on'); node.removeAttribute('src'); if (onPic) onPic(false); };
    node.onload = () => { if (node._art !== name) return; node.classList.add('on'); if (onPic) onPic(true); };
    node.onerror = () => { if (node._art !== name || !node.getAttribute('src')) return; Img.bad(name); off(); };
    const u0 = Img.peek(name);
    if (u0) { node.src = u0; if (node.complete && node.naturalWidth) { node.classList.add('on'); if (onPic) onPic(true); } return; }
    off();
    Img.get(name).then((u) => { if (node._art === name && u) node.src = u; });
  }
  function mkChip() {
    // the name and a group's count share one line (the count never covers the art, the TAP badge or the read button). P/T and the read button are in
    // that line too: positioned on the chip's corners in the roomy layouts, and placed after the name in the dense ones (table.css .bf.d1-d3)
    const c = el('div', 'chip'); c.innerHTML = '<div class="art"><div class="bd"></div></div><div class="nb"><div class="nl"><span class="cn"></span><b class="gn" hidden></b><div class="pt" hidden></div><button class="info" type="button" aria-label="Show card">i</button></div><div class="ct"></div></div>';
    c._a = c.querySelector('.art'); c._n = c.querySelector('.cn'); c._t = c.querySelector('.ct'); c._b = c.querySelector('.bd'); c._p = c.querySelector('.pt'); c._g = c.querySelector('.gn'); return c;
  }
  // the chip's short type line: no supertypes, and no "Creature" on a creature (its P/T badge says that); the zoom shows the whole type line
  function chipType(c) {
    let t = cardTypeLine(c).replace(/\b(Legendary|Basic|Snow|World|Ongoing|Host)\s+/g, '');
    if (c.k === 'c') t = t.replace(/\bCreature\b\s*/, '').trim() || 'Creature';
    return t.trim();
  }
  // attacking / blocking flags mean something only in combat (the engine can keep "at" on a creature after combat: seen as a red ring in the next untap)
  const inCombat = () => !!S.s && S.s.ph >= 5 && S.s.ph <= 9;
  // colours carry ONE meaning each: green = you can act with it, red = attacking / danger, gold = valid target (solid gold = chosen), blue = blocking.
  // Nothing else is coloured (no colour-identity borders, no gold on new cards).
  function updChip(e, c, seat, z, i) {
    e._c = c; e.dataset.seat = seat; e.dataset.z = z; e.dataset.i = c.i;
    const land = c.k === 'l', gn = c.gn || 1, atk = !!c.at && inCombat(), blk = !!c.bl && inCombat();
    // SICK only matters on the turn of the creature's controller (it cannot attack or tap then); on the other player's turn it would mean nothing
    const sick = !!c.ss && !!S.s && S.s.cur === seat;
    const can = z === 'm' ? playState(c, seat) === 'can' : (z === 'b' && combatReady(c, seat));
    const ctr = counterText(c);
    const haspt = c.k === 'c' && c.p != null;
    const cls = 'chip' + (land ? ' land' : '') + (c.tk ? ' tok' : '') + (gn > 1 ? ' grp' : '') + (haspt ? ' haspt' : '') + (c.tp ? ' tapped' : '') + (c.vt ? ' vt' : '') + (c.sel ? ' sel' : '') + (atk ? ' atk' : '') + (blk ? ' blk' : '') + (ctr ? ' hasctr' : '') + (S.s && (S.s.tc || S.s.pay) && mySide(S.s.loc) && actingMe() && !c.vt && !c.sel ? ' dim' : '') + (can ? ' can' : '');
    if (e.className !== cls) e.className = cls;
    const nm = c.n || c.ty || (c.tk ? 'Token' : 'Card');                 // a nameless engine object still gets a readable label
    if (e._n.textContent !== nm) { e._n.textContent = nm; e._n.title = nm; }
    // counters take the type line's place (the type is in the zoom): nothing is drawn over the chip's text. In the command zone the type line says
    // the commander tax instead (a badge there covered the name)
    const tax = z === 'm' ? taxOf(c) : 0;
    const ty = ctr || (tax > 0 ? 'Tax +' + tax + ' to cast' : chipType(c)); if (e._t.textContent !== ty) e._t.textContent = ty; e._t.classList.toggle('ctr', !!ctr || tax > 0);
    if (!c.tk) paintArt(e._a, c.n, true);
    // a group of identical lands: one chip, a count after the name; a card that joins the group flies onto it (Fx)
    if (e._gnv != null && gn > e._gnv) e._grew = true; e._gnv = gn;
    e._g.hidden = gn < 2; const gt = 'x' + gn; if (e._g.textContent !== gt) e._g.textContent = gt;
    const bd = (c.cm ? 'C' : '') + (atk ? 'A' : '') + (blk ? 'B' : '') + (sick ? 'S' : '') + (c.tp ? 'T' : '') + (c.sel ? 'L' : '');
    if (e._bd !== bd) {
      e._bd = bd; e._b.textContent = '';
      // in order of importance; the badges live in the art strip (never over the name or the P/T): the 2nd is .b2 (hidden on a dense chip), the rest .b3 (hidden)
      const bs = [];
      if (c.sel) bs.push(['chosen', '']);                                  // a drawn check mark (a word did not fit a narrow art strip)
      if (atk) bs.push(['atk', 'ATK']); if (blk) bs.push(['blk', 'BLK']);
      if (c.tp && !atk && !blk) bs.push(['tp', 'TAP']);                   // an attacker / blocker is tapped anyway
      if (sick) bs.push(['ss', 'SICK']);
      if (c.cm && z !== 'm') bs.push(['cmd', 'CMD']);                     // in the command zone it says itself
      bs.forEach(([k, t], j) => { const b = el('i', k + (j === 1 ? ' b2' : (j > 1 ? ' b3' : '')), t); if (!t) { b.setAttribute('role', 'img'); b.setAttribute('aria-label', 'Chosen'); } e._b.appendChild(b); });
    }
    if (haspt) {
      const t = c.p + '/' + (c.t - (c.dm || 0)); e._p.hidden = false; if (e._p.textContent !== t) e._p.textContent = t;
      e._p.classList.toggle('dmg', !!c.dm);
    } else e._p.hidden = true;
  }
  // hand card: the card picture, and over its own title bar (printed at a size nobody can read in a hand) a band with the name whole in real
  // type, the cost as symbols and the read button - so the button never covers anything printed on the card.
  // Without a picture the text face is under the band: type, rules (one line per ability), P/T
  function mkHand() {
    const h = el('div', 'hc'); h.innerHTML = '<div class="face"><img class="im" alt="" draggable="false"><div class="hb"><span class="hbn"></span><span class="hbr"><span class="mc"></span><button class="info" type="button" aria-label="Read card">i</button></span></div><div class="cdface"><div class="ty"></div><div class="tx"></div><div class="pt3" hidden></div></div></div>';
    h._h = h.querySelector('.hbn'); h._ty = h.querySelector('.ty'); h._tx = h.querySelector('.tx'); h._im = h.querySelector('.im'); h._pt = h.querySelector('.pt3'); h._mc = h.querySelector('.mc'); return h;
  }
  function updHand(e, c, seat, z, i) {
    e._c = c; e.dataset.seat = seat; e.dataset.z = z; e.dataset.i = c.i;
    const ps = playState(c, seat), why = ps === 'no' ? whyNot(c, seat) : '';
    if (e._nm !== c.n) { e._nm = c.n; e._pic = false; e._h.textContent = c.n; }
    const ty = c.ty || ''; if (e._ty.textContent !== ty) e._ty.textContent = ty;
    const tx = rulesLines(c); if (e._tx.textContent !== tx) e._tx.textContent = tx;
    setMana(e._mc, c.m || '');
    paintArt(e._im, c.n, false, (ok) => { e._pic = ok; e.classList.toggle('pic', ok); });
    const cls = 'hc' + (e._pic ? ' pic' : '') + (c.vt ? ' vt' : '') + (c.sel ? ' sel' : '') + (ps ? ' ' + ps : ''); if (e.className !== cls) e.className = cls;
    if (why) { if (e.dataset.why !== why) e.dataset.why = why; } else if (e.dataset.why != null) delete e.dataset.why;
    if (c.k === 'c' && c.p != null) { e._pt.hidden = false; const t = c.p + '/' + c.t; if (e._pt.textContent !== t) e._pt.textContent = t; } else e._pt.hidden = true;
  }
  // identical lands (same name, same tapped state, nothing marking one of them: no target ring, no selection, no combat, no counters / damage,
  // not a commander) on one battlefield become ONE chip with a count. The chip stands for its LAST member (c.i is that card's real index, so a tap
  // acts on one real untapped land); a member that becomes a target candidate or is selected drops out as its own chip at once.
  // The key is name + tapped state, so the group keeps its element (and its FLIP motion) while lands join and leave it.
  // tokensOnly: the same for identical non-creature tokens (Treasure, Clue, Food...) in the other-permanents row.
  // Tokens (creature tokens too, row 'c'; artifact and other tokens, row 'o') group the same way when they are alike in everything the chip shows:
  // name, P/T, damage, counters, tapped, summoning sick. A token that attacks / blocks / is a target / is chosen leaves its group like a land does.
  function groupKey(c, row) {
    if (c.vt || c.sel || c.at || c.bl || c.cm) return null;
    if (row === 'l') return c.dm || (c.ct && c.ct.length) ? null : 'L' + (c.tp ? 't' : 'u') + (c.tk ? 'k' : '') + ':' + c.n;
    if (!c.tk) return null;
    return (row === 'c' ? 'C' : 'O') + (c.tp ? 't' : 'u') + (c.ss ? 's' : '') + ':' + c.n + ':' + (c.p != null ? c.p + '/' + c.t : '') + ':' + (c.dm || 0) + ':' + counterText(c);
  }
  const rowOf = (c) => (c.k === 'c' ? 'c' : (c.k === 'l' ? 'l' : 'o'));
  function groupLands(list, row) {
    const out = [], at = new Map();
    for (const c of list) {
      const k = groupKey(c, row); if (!k) { out.push(c); continue; }
      let g = at.get(k); if (!g) { g = { grpKey: k, members: [] }; at.set(k, g); out.push(g); }
      g.members.push(c);
    }
    // (a group record must not reuse card field names: a card's own "m" is its mana cost)
    // (gus: every member's "u", so a stack target arrow finds the group tile of the land it aims at)
    return out.map((x) => (x.members ? Object.assign({}, x.members[x.members.length - 1], { gk: x.grpKey, gn: x.members.length, gus: x.members.map((m) => m.u) }) : x));
  }
  // keyed list: reuse the element of each card (so its picture does not reload), in engine order
  function syncList(host, cards, seat, z, mk, upd, keyPrefix) {
    const old = host._m || (host._m = new Map()), seen = new Set(); let prev = null;
    cards.forEach((c, i) => {
      const k = c.gk || (keyPrefix + c.u); seen.add(k); let e = old.get(k);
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
  // i = the card's index in its engine zone ("i"; for a library / hidden-hand choice the list is only the choices, so its position is not the index)
  function findCard(seat, z, u) { const p = S.s && S.s.players[seat]; if (!p) return null; const l = zoneOf(p, z); for (let i = 0; i < l.length; i++) if (l[i].u === u) return { c: l[i], i: l[i].i != null ? l[i].i : i }; return null; }
  function openZoom(c, seat, z) { S.zoom = { seat, z, u: c.u }; renderZoom(); }
  // why a card in my hand / command zone cannot be played when the decision is not mine right now (playState '')
  function waitWhy() {
    const s = S.s, opp = s.players.find((p) => p.seat !== s.loc);
    if (s.over) return 'The game is over';
    if (!actingMe()) return 'Waiting for ' + (opp && opp.ai ? 'the computer' : 'your opponent');
    if (s.tc) return 'Finish choosing targets first'; if (s.menu) return 'Answer the open choice first'; if (s.pay) return 'Finish paying the cost first';
    if (s.combat) return 'Finish combat damage first'; if (respondOffer()) return 'Tap Respond first, then cast';
    return 'Not now';
  }
  // a mana ability ("{T}: Add {G}") of an untapped land or permanent that can use it now
  const manaSource = (c) => !c.tp && (c.k === 'l' || (/\{T\}[^:\n]*:\s*Add\b/i.test(rulesOf(c)) && !(c.k === 'c' && c.ss)));
  // the zoom's actions, truthful: an enabled, highlighted button only for what really works now; otherwise a grey one with the reason
  function zoomActions(c, seat, z, idx, ps) {
    const s = S.s, mine = mySide(seat), out = [], click = () => send('c ' + seat + ' ' + z + ' ' + idx);
    if (s.tc && actingMe() && (c.vt || c.sel)) { out.push({ t: c.sel ? 'Unselect' : 'Choose as target', fn: click }); return out; }
    if (s.pay && actingMe() && c.vt) { out.push({ t: 'Pay with this', fn: click }); return out; }
    if (!mine) return out;
    if (z === 'h' || z === 'm') {
      const t = c.k === 'l' ? 'Play land' : (z === 'm' ? 'Cast commander' : 'Cast');
      if (ps === 'can') out.push({ t, fn: () => castCard(seat, z, c.u) }); else out.push({ t, why: ps === 'no' ? whyNot(c) : waitWhy() });
      return out;
    }
    if (z !== 'b') return out;
    const free = actingMe() && !s.tc && !s.menu && !s.pay && !s.combat && !s.over;
    if (s.ph === 6 && myTurn() && c.k === 'c') {
      // every button here is bright only while the click is really mine to make; otherwise grey with the reason
      if (c.at) out.push(free ? { t: 'Remove from attack', fn: click } : { t: 'Remove from attack', why: waitWhy() });
      else if (combatReady(c, seat) && free) out.push({ t: 'Attack with this', fn: click });
      else out.push({ t: 'Attack with this', why: c.tp ? 'It is tapped' : (c.ss ? 'Summoning sick: it came in this turn' : (free ? 'It cannot attack' : waitWhy())) });
      return out;
    }
    if (s.ph === 7 && !myTurn() && c.k === 'c') {
      if (c.bl) out.push(free ? { t: 'Change block', fn: click } : { t: 'Change block', why: waitWhy() });
      else if (combatReady(c, seat) && free) out.push({ t: 'Block with this', fn: click });
      else out.push({ t: 'Block with this', why: c.tp ? 'It is tapped' : (free ? 'It cannot block' : waitWhy()) });
      return out;
    }
    if (!free) return out;
    if (cardAbility(c)) out.push({ t: 'Tap / use ability', fn: click });
    else if (manaSource(c) && deciding()) {
      // mana does something only when there is something to spend it on: a card I may cast now (timing ok) or a mana ability cost
      const p = me(), useful = !!p && (p.hand.concat(p.cmd).some((x) => x.k !== 'l' && x.pl) || hasAbility(p));
      if (useful) out.push({ t: c.k === 'l' ? 'Tap for mana' : 'Tap / use ability', fn: click });
    }
    return out;
  }
  function renderZoom() {
    if (!S.zoom) { R.zoom.hidden = true; return; }
    const f = findCard(S.zoom.seat, S.zoom.z, S.zoom.u); if (!f) { S.zoom = null; R.zoom.hidden = true; return; }
    const c = f.c, seat = S.zoom.seat, z = S.zoom.z;
    const ps = (z === 'h' || z === 'm') ? playState(c, seat) : '';
    const acts = zoomActions(c, seat, z, f.i, ps);
    // "N alike": counted live (lands join and leave a group while the zoom is open), the same rule as the battlefield's groups
    const gk0 = z === 'b' ? groupKey(c, rowOf(c)) : null;
    const alike = gk0 ? S.s.players[seat].bf.filter((x) => groupKey(x, rowOf(x)) === gk0).length : 1;
    const key = JSON.stringify([c.u, c.n, c.tp, c.p, c.t, c.at, c.bl, c.dm, c.ct, c.ss, taxOf(c), c.cdm, !!c.vt, !!c.sel, alike, inCombat(), acts.map((a) => [a.t, !!a.fn && !a.dis, a.why || ''])]);
    if (R.zoom._k === key && !R.zoom.hidden) return; R.zoom._k = key;
    R.zoom.hidden = false; R.zoom.textContent = '';
    // with the card's picture: the picture + the actions only, on a solid panel; the text block (name / cost / type / rules) only without one.
    // A token has no card picture of its own (a name search would find some other card): its text block always shows
    const wrap = el('div', 'card-z'), big = el('div', 'big'), im = el('img', 'im'); im.alt = ''; im.draggable = false; big.appendChild(im); wrap.appendChild(big);
    if (!c.tk) { if (Img.peek(c.n)) wrap.classList.add('pic'); paintArt(im, c.n, false, (ok) => wrap.classList.toggle('pic', ok)); }
    const info = el('div', 'info'), txt = el('div', 'txt'); txt.appendChild(el('h3', null, c.n));
    const mr = el('div', 'mc'); mr.appendChild(manaNodes(c.m || '')); if (c.m) txt.appendChild(mr);
    txt.appendChild(el('div', 'ty2', (c.ty || '') + (c.k === 'c' && c.p != null ? '   ' + c.p + '/' + c.t : '')));
    const rl = rulesLines(c); if (rl) txt.appendChild(el('div', 'rules', rl));
    info.appendChild(txt);
    const stt = []; if (alike > 1) stt.push(alike + ' alike on the battlefield'); if (c.tp) stt.push('Tapped'); if (c.ss) stt.push('Summoning sick: cannot attack or use {T} yet (it can block)'); if (c.at && inCombat()) stt.push('Attacking'); if (c.bl && inCombat()) stt.push('Blocking'); if (c.dm) stt.push(c.dm + ' damage');
    const ctx = counterText(c); if (ctx) stt.push('Counters: ' + ctx); if (c.tk) stt.push('Token'); if (c.cm) stt.push('Commander');
    const tax = taxOf(c); if (c.cm && tax > 0) stt.push('Commander tax +' + tax); if (typeof c.cdm === 'number' && c.cdm > 0) stt.push('Commander damage dealt ' + c.cdm);
    if (stt.length) info.appendChild(el('div', 'st', stt.join('  -  ')));     // the card's live state: not printed on the picture
    for (const a of acts) if (a.why) info.appendChild(el('div', 'why', a.t + ': ' + a.why));
    const btns = el('div', 'btns'), add = (txt2, cls, fn, dis) => { const b = el('button', cls, txt2); b.type = 'button'; b.disabled = !!dis; if (fn && !dis) b.addEventListener('click', fn); btns.appendChild(b); return b; };
    for (const a of acts) { const on = !!a.fn && !a.dis; add(a.t, on ? 'pri' : 'off', on ? () => { closeMods(); a.fn(); } : null, !on); }
    add('Close', null, closeMods);                                        // always the last button (test harnesses close the zoom with it)
    info.appendChild(btns); wrap.appendChild(info); R.zoom.appendChild(wrap);
  }
  // an offer to respond with nothing on the stack is answered "let it resolve"; repeated while the engine keeps asking (it asks again each step)
  function autoAsk() {
    const s = S.s; if (!s || s.ask == null || s.ask !== s.loc || s.stack.length) return;
    const now = performance.now(); if (now - (S.autoAskAt || 0) < 350) return; S.autoAskAt = now; send('k ok');
  }
  setInterval(autoAsk, 300);
  // an ability whose source has no name ("StackAbility.  (Source: )") is named by its controller ("own" = seat) instead of a made-up card
  const ownerAbility = (it) => { const s = S.s; if (!s || it.own == null || it.own < 0) return 'An ability'; if (it.own === s.loc) return 'Your ability'; const p = s.players[it.own]; return (p && p.ai ? "The computer's" : "Your opponent's") + ' ability'; };
  const stackLabel = (it) => { if (/^StackAbility/.test(it.n)) { const src = ((/Source: ([^)]*)\)/.exec(it.n) || [])[1] || it.src || '').trim(); return src ? src + ' ability' : ownerAbility(it); } return it.n + (it.src && it.src !== it.n ? ' (' + it.src + ')' : ''); };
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
    fitNames(R.zone);                                                      // (opened by a tap, between renders: its names are fitted now, not at the next state)
  }
  function renderMenu() {
    const s = S.s;
    // the engine offers a chance to respond at some steps even with nothing on the stack; with nothing to respond to that offer is answered "let it resolve"
    autoAsk();
    // a respond offer that auto-pass answers by itself (nothing in hand could be cast in answer) shows no dialog: it would flash for 330 ms
    const canAnswer = respondCastable(), askMe = respondOffer() && !(autoOn() && !canAnswer), menu = s.menu && actingMe() ? s.menu : null;
    const key = JSON.stringify([!!menu && menu, askMe, canAnswer]);
    if (!menu && !askMe) { R.menu.hidden = true; R.menu._k = ''; return; }
    if (R.menu._k === key && !R.menu.hidden) return; R.menu._k = key;
    R.menu.hidden = false; R.menu.textContent = '';
    const box = el('div', 'box');
    // the card the choice is about, as on Arena: its picture at the top of the box (a title that is not a card name finds no picture: nothing shows)
    const top = s.stack.length ? s.stack[s.stack.length - 1] : null, pn = menu ? (menu.cmdr || menu.src || menu.title) : (top && (/^StackAbility/.test(top.n) ? ((/Source: ([^)]*)\)/.exec(top.n) || [])[1] || top.src || '').trim() : top.n));
    if (pn) { const pic = el('div', 'mpic'); paintArt(pic, pn, true); box.appendChild(pic); }
    if (menu && menu.cmdr) {
      // the Commander rule's "may" ability (rules/Commander.txt: "@movedTo(*[iscommander]|mygraveyard):may name(Put back to command zone)"): Cancel declines it
      const where = { g: 'graveyard', x: 'exile', h: 'hand', l: 'library' }[menu.from] || '';
      box.appendChild(el('h3', null, 'Put ' + menu.cmdr + ' back in the command zone?'));
      if (where) box.appendChild(el('div', 'emp', 'It went to your ' + where + '. From the command zone you can cast it again (each cast costs {2} more).'));
      menu.items.forEach((t, i) => {
        const no = /^cancel$/i.test(t), lab = no ? 'No, leave it in your ' + (where || 'zone') : (/command zone/i.test(t) ? 'Yes, put it back in the command zone' : t.charAt(0).toUpperCase() + t.slice(1));
        const b = el('button', no ? 'bad' : (i === 0 ? 'pri' : null), lab); b.type = 'button'; b.addEventListener('click', () => send('m ' + i)); box.appendChild(b);
      });
    } else if (menu) {
      box.appendChild(el('h3', null, menu.title || (menu.src ? menu.src + ': choose' : 'Choose')));
      menu.items.forEach((t, i) => { const b = el('button', /^cancel$/i.test(t) ? 'bad' : (i === 0 ? 'pri' : null), t ? t.charAt(0).toUpperCase() + t.slice(1) : t); b.type = 'button'; b.addEventListener('click', () => send('m ' + i)); box.appendChild(b); });
    } else {
      box.appendChild(el('h3', null, 'Respond?'));
      const names = s.stack.map(stackLabel).join(', '); if (names) box.appendChild(el('div', 'emp', 'On the stack: ' + names));
      const mk = (t, k, cls) => { const b = el('button', cls, t); b.type = 'button'; b.addEventListener('click', () => send('k ' + k)); box.appendChild(b); };
      // the same three buttons in the same order every time; the bright one is the sensible one: Respond only when a card in hand can really
      // answer (it glows), otherwise Let it resolve
      if (!canAnswer) box.appendChild(el('div', 'emp', 'Nothing in your hand can be cast in answer right now.'));
      mk('Respond (I want to cast something)', 'sec', canAnswer ? 'pri' : null); mk('Let it resolve', 'ok', canAnswer ? null : 'pri');
      mk('Let everything resolve this turn', 'pri');
    }
    R.menu.appendChild(box);
  }
  // ---- the choices list: a target prompt over cards the table does not show (a library search, the other player's hand, a graveyard / exile) ----
  // Without it a search (Path to Exile's land, Rampant Growth, a tutor) left nothing to tap, Done disabled, and the engine refusing Cancel: the game stood still.
  const ZW = { l: 'library', h: 'hand', g: 'graveyard', x: 'exile', r: 'revealed cards' };
  const doneOff = () => { const tc = S.s && S.s.tc; return !!tc && tc.max < 1000 && tc.n < Math.max(1, tc.min || 0); };
  function pickItems() {
    const s = S.s, out = []; if (!s || !s.tc || !actingMe()) return out;
    for (const x of (Array.isArray(s.tc.cands) ? s.tc.cands : [])) out.push({ c: x, seat: x.seat, z: x.z });
    for (const p of s.players) for (const [k, z] of [['gy', 'g'], ['ex', 'x']]) for (const c of (p[k] || [])) if (c.vt || c.sel) out.push({ c, seat: p.seat, z });
    return out;
  }
  function renderPick() {
    const s = S.s, items = pickItems();
    // a hidden list keeps no chips: its old ringed cards (still in the DOM, out of sight) were found by element searches as if they were choices
    const hide = () => { R.pick.hidden = true; R.pick._k = ''; if (R.pick.firstChild) R.pick.textContent = ''; };
    if (!items.length) { hide(); S.pickOff = null; return; }
    const id = JSON.stringify([s.tc.src, s.tc.max, s.turn]);                // this chooser; "Back to the table" hides it until the next one
    if (S.pickOff === id) { hide(); return; }
    const key = JSON.stringify([id, s.tc.n, s.tc.min, items.map((x) => [x.seat, x.z, x.c.u, x.c.i, !!x.c.sel, !!x.c.vt])]);
    if (R.pick._k === key && !R.pick.hidden) return; R.pick._k = key;
    R.pick.hidden = false; R.pick.textContent = '';
    const box = el('div', 'box pickbox'), need = s.tc.max >= 1000 ? 'any number' : (s.tc.n + ' of ' + s.tc.max);
    // a scry puts the top cards in the reveal zone and asks "Place on top" for them (wagic_ui.h cands "r"): say so
    // ...but the reveal zone is also where a search shows its finds (Land Tax: "up to three basic lands ... into your hand"), so the scry words
    // are used only when the source card's own rules say scry
    const srcCard = s.tc.src ? s.players.flatMap((p) => ['bf', 'hand', 'gy', 'ex', 'cmd'].flatMap((z) => p[z] || [])).find((c) => c.n === s.tc.src) : null;
    const scry = items.every((x) => x.z === 'r') && !!srcCard && /\bscry\b/i.test(rulesOf(srcCard));
    box.appendChild(el('h3', null, (s.tc.src ? s.tc.src + ': ' : '') + (scry ? 'choose the cards to place on top of your library' : 'choose') + ' (' + need + ')'));
    // the cards not chosen go to the bottom: MTGScryCards::initDisplay puts what is left in the reveal zone under the library (AALibraryBottom)
    if (scry) box.appendChild(el('div', 'sub', 'Tap a card to keep it on top. Done puts the cards you did not choose on the bottom.'));
    // one list per place; identical cards that are not chosen share one chip with a count (20 Plains in a library are one choice), a tap picks one of them
    const secs = new Map();
    for (const x of items) { const sk = x.seat + x.z; if (!secs.has(sk)) secs.set(sk, { seat: x.seat, z: x.z, list: [] }); secs.get(sk).list.push(x.c); }
    for (const sec of secs.values()) {
      const p = s.players[sec.seat]; box.appendChild(el('div', 'sub', (p && p.local ? 'Your ' : (p && p.ai ? "The computer's " : "Your opponent's ")) + ZW[sec.z]));
      const groups = [], at = new Map();
      for (const c of sec.list) {
        if (c.sel) { groups.push(c); continue; }
        const g = at.get(c.n); if (g) { g.gn++; continue; }
        const g2 = Object.assign({}, c, { gn: 1 }); at.set(c.n, g2); groups.push(g2);
      }
      const zl = el('div', 'zl'); for (const c of groups) { const ch = mkChip(); updChip(ch, c, sec.seat, sec.z, c.i); zl.appendChild(ch); } box.appendChild(zl);
    }
    const bt = el('div', 'pbtns'), add = (t, cls, fn, dis) => { const b = el('button', cls, t); b.type = 'button'; b.disabled = !!dis; b.addEventListener('click', fn); bt.appendChild(b); };
    add('Done', 'pri', () => send('done'), doneOff());
    add('Back to the table', null, () => { S.pickOff = id; R.pick.hidden = true; R.pick._k = ''; R.pick.textContent = ''; });
    add('Cancel', 'bad', () => cancelTc());
    box.appendChild(bt); R.pick.appendChild(box);
  }
  // Cancel on a choice the engine will not drop (it refuses while a valid choice exists - e.g. Mox Diamond after "Discard" with lands in hand):
  // the button would do nothing at all, so say so and point at the ringed cards
  function cancelTc() { const t0 = S.s && S.s.tc, k = t0 && JSON.stringify([t0.src, t0.ab, t0.n]); send('cancel');
    if (k) setTimeout(() => { const t1 = S.s && S.s.tc; if (t1 && JSON.stringify([t1.src, t1.ab, t1.n]) === k) toast('This choice cannot be cancelled - tap a ringed card', 3200); }, 900); }
  function toast(t, ms) { R.toast.textContent = t; R.toast.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => { R.toast.hidden = true; }, ms || 2200); }

  // ---- actions ----
  let waiter = null;
  const nextState = (ms) => new Promise((r) => { const t = setTimeout(() => { waiter = null; r(false); }, ms || 500); waiter = () => { clearTimeout(t); waiter = null; r(true); }; });
  // waits for the engine to show the RESULT of a command (pred true), not just for the next state: a state can arrive for another reason (the computer's
  // spell, a stack change), and the engine can take longer than one fixed wait (frames of 400-550 ms were measured while the computer thinks). A land
  // whose "which colour?" menu had not arrived within the old 450 ms wait was left unanswered, the next land tap and the card tap went into that open
  // menu, and the cast was refused ("Cannot cast Arcane Denial now", tr4/suite/tstack.log).
  async function waitFor(pred, ms) { const end = performance.now() + (ms || 2500); while (!pred()) { const left = end - performance.now(); if (left <= 0) return false; await nextState(Math.min(left, 500)); } return true; }
  const tappedCount = (p) => p.bf.filter((c) => c.tp).length;
  // Wagic does not tap lands for a spell: the player taps lands (each adds mana to the pool), then clicks the card. This does the same, in that order.
  const BASIC = { plains: 'W', island: 'U', swamp: 'B', mountain: 'R', forest: 'G' };
  function landColors(c) {
    const b = BASIC[(c.n || '').toLowerCase()]; if (b) return b;
    let out = ''; const t = rulesOf(c); if (/any color|any one color/i.test(t)) return 'WUBRG';
    t.replace(/(^|[^A-Za-z])([WUBRG])(?![a-z])/g, (_m, _p, k) => { if (out.indexOf(k) < 0) out += k; return ''; }); return out;
  }
  // only a land whose rules add mana pays: a fetch land (Evolving Wilds, Bloodstained Mire) or Urza's Saga tapped for a spell opened its library search
  // instead and the cast was lost (tr4/suite/tstack_cmd.log, tr2_eng/tpay run 2)
  const makesMana = (c) => { const t = rulesOf(c); return !!BASIC[(c.n || '').toLowerCase()] || !t.trim() || /\badd\b/i.test(t); };   // text unknown (some lands arrive with none): may make mana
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
    const lands = p.bf.map((c, i) => ({ c, i, col: landColors(c) })).filter((x) => x.c.k === 'l' && !x.c.tp && makesMana(x.c));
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
    const tx = rulesOf(c); if (/choose (one|two|any)/i.test(tx)) return false;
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
    // "target spell": only a SPELL on the stack counts (a triggered / activated ability is not a spell; the engine marks spells "sp")
    if (kinds.indexOf('spell') >= 0) return kinds.length === 1 && !s.stack.some((it) => it.sp);
    const meP = s.players[s.loc], others = s.players.filter((p) => p.seat !== s.loc);
    const pools = / you control/.test(rest) && !/ you don.t control/.test(rest) ? [meP] : (/ (an opponent|you don.t) control/.test(rest) ? others : s.players);
    // combat / tap qualifiers: "target blocking creature" has no target outside combat
    const qual = (x) => (!/\battacking\b/.test(mods) || x.at) && (!/\bblocking\b/.test(mods) || x.bl) && (!/(^|\s)tapped\b/.test(mods) || x.tp) && (!/\buntapped\b/.test(mods) || !x.tp);
    const isKind = (x, kind) => kind === 'creature' ? x.k === 'c' : (kind === 'land' ? x.k === 'l' : (kind === 'permanent' || (TKIND[kind] || /./).test(x.ty || '')));
    return !pools.some((p) => p.bf.some((x) => qual(x) && kinds.some((kind) => isKind(x, kind))));
  }
  // extra costs and graveyard targets the engine's "pl" does not check: Trash for Treasure ("As an additional cost ..., sacrifice an artifact" +
  // "target artifact card from your graveyard") glowed with no artifact anywhere and the tap ended in a pay prompt nothing could pay (tr4/suite_fix)
  const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5 };
  function lacksExtra(c) {
    const s = S.s, meP = s && s.players[s.loc]; if (!meP) return '';
    const tx = rulesOf(c), kindOk = (x, kind) => kind === 'creature' ? x.k === 'c' : (kind === 'land' ? x.k === 'l' : (kind === 'permanent' || new RegExp(kind, 'i').test(x.ty || '')));
    let m = /additional cost to cast [^.]*?,\s*sacrifice (a|an|one|two|three|four|five) (?:other )?(creature|artifact|enchantment|land|permanent)s?\b/i.exec(tx);
    if (m && meP.bf.filter((x) => kindOk(x, m[2].toLowerCase())).length < NUM[m[1].toLowerCase()]) return 'Nothing to sacrifice';
    m = /additional cost to cast [^.]*?,\s*discard (a|an|one|two|three) cards?\b/i.exec(tx);
    if (m && ((meP.hand || []).length - 1) < NUM[m[1].toLowerCase()]) return 'No card to discard';
    if (/choose (one|two|any)/i.test(tx) || !(c.k === 'i' || c.k === 's')) return '';
    m = /\btarget (creature|artifact|enchantment|land|planeswalker|permanent|instant|sorcery) card from your graveyard\b/i.exec(tx);
    if (m && !/ or /i.test(tx.slice(m.index, m.index + m[0].length + 4)) && !(meP.gy || []).some((x) => x !== c && new RegExp(m[1] === 'permanent' ? '.' : m[1], 'i').test(x.ty || ''))) return 'No legal target';
    return '';
  }
  // a "respond?" offer is a decision too: a card that can answer it glows, and a tap on it says "respond" first (castCard)
  const answering = () => { const s = S.s; return !!s && respondOffer() && actingMe() && !s.tc && !s.pay && !s.menu && !s.combat && !s.over; };
  function playState(c, seat) {                                          // 'can' | 'no' | '' ('' = not the local player's decision: dim nothing)
    if (!mySide(seat) || !(deciding() || answering())) return '';
    if (!c.pl) return 'no';
    if (lacksTarget(c) || lacksExtra(c)) return 'no';
    if (c.k === 'l' || c.af) return 'can';
    const p = me(); return p && planTaps(p, c.m || '') !== null ? 'can' : 'no';
  }
  function whyNot(c) {                                                   // best guess at the reason; the engine only says yes/no
    const s = S.s, sorcery = !myTurn() || !(s.ph === 4 || s.ph === 10) || s.stack.length > 0;
    if (c.pl && lacksTarget(c)) return 'No legal target';
    if (c.pl && lacksExtra(c)) return lacksExtra(c);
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
  // castable now. The engine sends "pl" during a respond offer too (gWuiCaster = the seat asked, wagic_ui.h), so "pl" is the only timing test
  // (a looser "any instant / flash text" test held 32 of 32 offers for a flash enchantment the engine said could not be cast)
  function canNow(c) {
    if (!c.pl) return false;
    if (lacksTarget(c) || lacksExtra(c)) return false;
    if (c.k === 'l' || c.af) return true;
    const p = me(); return !!p && planTaps(p, c.m || '') !== null;
  }
  // an untapped permanent with an activated ability that is not just mana ("{2}, {T}: Draw a card", "Sacrifice X: ...", Equip)
  function cardAbility(x) {
    if (x.tp) return false; const t = rulesOf(x).replace(/\s+--\s+/g, '\n'); if (/\bEquip\b/.test(t) || /planeswalker/i.test(x.ty || '')) return true;
    const re = /(?:^|[\n.]\s*)([^:.\n]{1,80}):\s*([^\n.]*)/g; let m;
    while ((m = re.exec(t))) {
      const cost = m[1], eff = m[2];
      if (!/\{|\b(sacrifice|pay|discard|exile|remove|tap)\b/i.test(cost) || /^\s*add\b/i.test(eff)) continue;
      if (/\{T\}/i.test(cost) && x.k === 'c' && x.ss) continue;       // a summoning-sick creature cannot use a {T} ability
      return true;
    }
    return false;
  }
  function hasAbility(p) { return p.bf.some(cardAbility); }
  function respondCastable() { const p = me(); return !!p && respondOffer() && p.hand.concat(p.cmd).some((c) => canNow(c)); }
  function autoDecide() {                                                // { cmd, key } when the step should be passed for the player, else null
    const s = S.s; if (!s || !R || !autoOn() || S.busy || s.over || s.menu || s.tc || s.pay || s.combat || s.mull || S.zoom || S.zone) return null;
    if (document.body.classList.contains('tbl-classic')) return null;
    const loc = s.players[s.loc]; if (!loc) return null;
    const key = JSON.stringify([s.turn, s.ph, s.cur, s.act, s.ask, s.stack.map((it) => it.n)]), cards = loc.hand.concat(loc.cmd);
    if (s.ask != null && s.ask === s.loc) {                                 // "respond?" offer: empty stack is autoAsk's; otherwise let it resolve if nothing answers it
      if (!s.stack.length || cards.some((c) => canNow(c))) return null;
      return { cmd: 'k ok', key };
    }
    if (s.act !== s.loc) return null;
    const my = s.cur === s.loc, ready = loc.bf.some((c) => combatReady(c, loc.seat));
    // a castable card stops only where Arena's default stops do: my main phases, a spell on the stack, and combat once creatures attack;
    // an instant held in hand does not stop upkeep / draw / end step / the opponent's main phases
    const fight = (s.ph === 6 || s.ph === 7) && s.players.some((p) => p.bf.some((c) => c.at));
    if ((s.stack.length || fight || (my && (s.ph === 4 || s.ph === 10))) && cards.some((c) => canNow(c))) return null;
    if (s.ph === 6 && my && (ready || loc.bf.some((c) => c.at))) return null;          // the player decides the attack
    if (s.ph === 7 && !my && (loc.bf.some((c) => c.bl) || (ready && s.players.some((p) => p.seat !== s.loc && p.bf.some((c) => c.at))))) return null;
    if (my && (s.ph === 4 || s.ph === 10) && hasAbility(loc)) return null;
    return { cmd: 'n', key };
  }
  // the state a pass was sent from: until the engine moves on, the dock already shows the run (one frame of the old stop's line flashed after a tap)
  const passKey = (s) => JSON.stringify([s.turn, s.ph, s.cur, s.act, s.ask, s.stack.length]);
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
      // the first pass after a stop the player sat on waits 330 ms (the state settles, they see where they are); inside a run of steps (the dock was
      // in its waiting state moments ago: my pass, the computer's step, a tap on Next) the next pass goes after 40 ms, so my own steps move at about
      // the computer's pace (~120 ms a step) instead of 540 ms each (tr6/skipprobe.mjs timelines)
      const wait = R && R._skipAt && performance.now() - R._skipAt < 1200 ? 40 : 330;
      autoT = setTimeout(() => { autoT = 0; const d2 = autoDecide(); if (d2 && d2.key === autoKey && d2.key !== S.autoSent) { S.autoSent = d2.key; S.autoSentAt = performance.now(); send(d2.cmd); } autoKey = ''; }, wait);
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
    // "said" = this tap answered "respond?" with yes (the player now holds the interruption); "went" = the card was played or the engine asks
    // something about it. A yes that ends in no cast is taken back with the same key (ActionStack::CheckUserInput: SEC while interrupting =
    // endOfInterruption), or the player kept the hold and the engine ignored Next / Pass: the game stood still (tr5/tinterrupt.mjs, 0 of 3 on dist_d)
    let said = false, went = false;
    try {
      let f = findCard(seat, z, u); if (!f) return;
      const isLand = f.c.k === 'l';
      if (respondOffer()) {                                                // the engine is asking "respond?": say yes first, then cast
        send('k sec'); said = true; await nextState(600); await sleep(200);
        if (respondOffer()) { toast('Tap Respond first, then cast ' + f.c.n); return; }
        f = findCard(seat, z, u); if (!f) return;
      }
      if (!isLand) {
        const plan = planTaps(S.s.players[seat], f.c.m || '');
        if (plan === null) { toast('Not enough mana for ' + f.c.n + ' (' + (f.c.m ? f.c.m.replace(/[{}]/g, ' ').toUpperCase().trim() : 'free') + ')'); return; }
        for (const t of plan) {
          const lu = S.s.players[seat].bf[t.i] && S.s.players[seat].bf[t.i].u, landDone = () => { const l = findCard(seat, 'b', lu); return !l || !!l.c.tp || !!S.s.menu; };
          send('c ' + seat + ' b ' + t.i); await waitFor(landDone, 2500); await sleep(80);
          if (!S.s) return;
          if (S.s.menu) { await answerMana(t.want); await waitFor(() => !S.s || !S.s.menu, 2500); if (!S.s) return; }   // a land that makes any colour asks which ("Add 1 red mana")
        }
      }
      // click the card, once. A commander's "m" already includes its tax (the engine adds {2} per cast when it returns to the command zone,
      // MTGGameZones.cpp:607), so the plan above paid it; a refusal is a target / rule the page cannot see, and tapping more lands would only burn them
      f = findCard(seat, z, u); if (!f) { went = true; return; }           // it left the zone: played / cast
      const before = JSON.stringify([S.s.stack.length, S.s.players[seat].hand.length, S.s.players[seat].cmd.length]);
      const moved = () => !S.s || !findCard(seat, z, u) || !!(S.s.menu || S.s.tc || S.s.pay) || JSON.stringify([S.s.stack.length, S.s.players[seat].hand.length, S.s.players[seat].cmd.length]) !== before;
      send('c ' + seat + ' ' + z + ' ' + f.i); await waitFor(moved, 2500);
      if (moved()) { went = true; return; }                                  // played / cast, or the engine asks something: the prompt takes over
      toast('Cannot ' + (isLand ? 'play ' : 'cast ') + f.c.n + ' now' + (isLand ? '' : ' (no legal target, or a rule blocks it)'));
    } finally {
      const s = S.s;
      if (said && !went && s && s.ask !== s.loc && !s.tc && !s.menu && !s.pay && !s.over) send('k sec');
      S.busy = false;
    }
  }
  function onClick(e) {
    const sk = e.target.closest('.si[data-k]'); if (sk) { if (S.s && S.s.tc && actingMe()) send('s ' + sk.dataset.k); return; }
    // a tap on any other stack item shows ITS target arrows (again: back to the top item's)
    const si = e.target.closest('#tbStack .si'); if (si) { S.stkFocus = si._fid != null && S.stkFocus !== si._fid ? si._fid : null; stackFocus(); render(); return; }
    if (e.target.closest('button.info')) { const t = e.target.closest('[data-z]'); if (t && t._c) openZoom(t._c, +t.dataset.seat, t.dataset.z); return; }
    // a player who is a valid target takes the tap ANYWHERE on their bar: the middle of the opponent's bar is the 'Grave 1' / 'Exile 1' counter, and a
    // tap there opened the graveyard list instead of choosing the player - the target choice then never moved (Lightning Bolt, hub_autopass TARGET STUCK)
    const plT = !e.target.closest('[data-z]') && !e.target.closest('button.info') && e.target.closest('.pl.vt[data-seat]');   // incl. the counters (they are buttons)
    if (plT && S.s && S.s.tc && actingMe()) { send('p ' + plT.dataset.seat); return; }
    const cnt = e.target.closest('[data-zone]'); if (cnt) { openZone(+cnt.dataset.seat, cnt.dataset.zone); return; }
    const pl = !e.target.closest('[data-z]') && e.target.closest('.pl[data-seat]'); if (pl && !e.target.closest('button')) { if (S.s && S.s.tc && pl.classList.contains('vt')) send('p ' + pl.dataset.seat); return; }
    const t = e.target.closest('[data-z]'); if (!t || !t._c || !S.s) return;
    if (t._lp) { t._lp = false; return; }
    const seat = +t.dataset.seat, z = t.dataset.z, c = t._c, i = +t.dataset.i, s = S.s;
    if (s.pay && !s.tc && actingMe() && (c.vt || (s.pay.mana && z === 'b' && mySide(seat) && manaSource(c)))) { send('c ' + seat + ' ' + z + ' ' + i); return; }
    if (t.closest('#tbPick')) { if (s.tc && actingMe() && (c.vt || c.sel)) send('c ' + seat + ' ' + z + ' ' + i); else openZoom(c, seat, z); return; }
    if (S.zone) { if (s.tc && actingMe() && (c.vt || c.sel)) send('c ' + seat + ' ' + z + ' ' + i); else openZoom(c, seat, z); return; }
    // one tap plays a glowing card ('can' is never set while a target prompt is open, so target picking below is untouched)
    if ((z === 'h' || z === 'm') && !s.tc && playState(c, seat) === 'can') { castCard(seat, z, c.u); return; }
    if (directMode() && actingMe()) {                                     // a prompt that is answered by tapping cards: targets, attackers, blockers
      if (s.tc) { if (c.vt || c.sel) send('c ' + seat + ' ' + z + ' ' + i); else openZoom(c, seat, z); return; }
      // attackers / blockers are creatures (and a planeswalker can be attacked); a tap on a land or a card in hand here would be a stray mana
      // tap or cast, so it opens the card instead (its zoom has the right buttons)
      if (z === 'b' && (c.k === 'c' || /planeswalker/i.test(c.ty || ''))) { send('c ' + seat + ' ' + z + ' ' + i); return; }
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
      let g = e.cloneNode(true); g.classList.add('fx-ghost'); g.removeAttribute('data-z'); g.removeAttribute('data-seat');
      Object.assign(g.style, { position: 'fixed', left: p.r.left + 'px', top: p.r.top + 'px', width: p.r.width + 'px', height: p.r.height + 'px', margin: '0', zIndex: 40, pointerEvents: 'none' });
      const host = e.closest('.bf');
      if (host && host.classList.contains('d0')) {
        // a card tile is drawn by its battlefield's level styles (table.css .bf.d0): the ghost goes in a wrapper with that level, sized to the tile.
        // A turned (tapped) tile keeps its own box, centred where the turned picture was (the bounding rectangle is the turned one)
        const w = e.offsetWidth || p.r.width, h = e.offsetHeight || p.r.height, wr = document.createElement('div');
        wr.className = host.className + ' fx-ghost';
        Object.assign(wr.style, { position: 'fixed', left: p.r.left + 'px', top: p.r.top + 'px', width: p.r.width + 'px', height: p.r.height + 'px', margin: '0', padding: '0', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'visible', zIndex: 40, pointerEvents: 'none' });
        wr.style.setProperty('--tw', w + 'px'); wr.style.setProperty('--th', h + 'px'); wr.style.setProperty('--lw', w + 'px'); wr.style.setProperty('--lh', h + 'px');
        Object.assign(g.style, { position: 'static', left: '', top: '', width: '', height: '', flex: 'none' }); wr.appendChild(g); g = wr;
      }
      R.root.appendChild(g); gone.push({ n: e._c && e._c.n, g, r: p.r });
    }
    function after() {
      if (!snap) { for (const x of gone) x.g.remove(); gone = []; each((e) => { e._grew = false; }); return; }
      const fresh = [], grew = [];
      each((e) => {
        const o = snap.get(e);
        if (!o) { fresh.push(e); return; }
        if (e._grew) { e._grew = false; grew.push(e); }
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
      for (const e of grew) {                                             // a land joined a group: its ghost flies onto the group's chip, the count pops
        const r = e.getBoundingClientRect(), gi = gone.findIndex((x) => x.n && e._c && x.n === e._c.n);
        if (gi >= 0 && r.width > 0) {
          const x = gone.splice(gi, 1)[0], sx = r.width / x.r.width, sy = r.height / x.r.height;
          x.g.style.transformOrigin = '0 0';
          x.g.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(' + (r.left - x.r.left) + 'px,' + (r.top - x.r.top) + 'px) scale(' + sx + ',' + sy + ')', opacity: .2 }], { duration: 380, easing: EASE }).onfinish = () => x.g.remove();
        }
        if (e._g) e._g.animate([{ scale: '1.6' }, { scale: '1' }], { duration: 360, easing: EASE });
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
      // the life total is the biggest thing in the strip (a medallion); name, whose turn and commander damage beside it; the zone counts are a small second row
      // the mana pool sits on the name line: on a line of its own it pushed the command zone under the strip and the battlefield down
      host.innerHTML = '<span class="life"></span><span class="pinfo"><span class="ptop"><span class="nm"></span><span class="who" hidden></span><span class="pool" title="Mana in the pool"></span><span class="cnt cdmg" hidden></span><span class="cnt pz" hidden><span>Poison</span><b class="po"></b></span></span>' +
        '<span class="prow"><span class="cnt"><span>Library</span><b class="lib"></b></span><span class="cnt"><span>Hand</span><b class="hn"></b></span>' +
        '<button class="cnt" data-zone="g" type="button"><span>Graveyard</span><b class="gy"></b></button><button class="cnt" data-zone="x" type="button"><span>Exile</span><b class="ex"></b></button></span></span>' +
        '<span class="grow"></span><span class="cmdrow"></span>';
      host._r = { nm: host.querySelector('.nm'), who: host.querySelector('.who'), cd: host.querySelector('.cdmg'), life: host.querySelector('.life'), lib: host.querySelector('.lib'), hn: host.querySelector('.hn'), gy: host.querySelector('.gy'), ex: host.querySelector('.ex'), po: host.querySelector('.po'), pz: host.querySelector('.pz'), pool: host.querySelector('.pool'), cmd: host.querySelector('.cmdrow') };
    }
    host.dataset.seat = p.seat; for (const b of host.querySelectorAll('button.cnt')) b.dataset.seat = p.seat;
    const cmdr = isCmdrGame(), active = S.s.cur === p.seat;
    const r = host._r, cls = (host.classList.contains('me') ? 'pl me' : 'pl opp') + (active ? ' active' : '') + (p.vt ? ' vt' : '') + (p.sel ? ' sel' : ''); if (host.className !== cls) host.className = cls;
    const nm = nameOf(p); if (r.nm.textContent !== nm) r.nm.textContent = nm;
    r.who.hidden = !active; const wt = p.local ? 'Your turn' : 'Their turn'; if (r.who.textContent !== wt) r.who.textContent = wt;
    // commander damage (engine field "cdm" on the commanders of the other player): 21 from one commander loses
    const cd = cmdDamageTaken(p); r.cd.hidden = !(cd > 0);
    if (cd > 0) { const t = cd + '/21'; if (r.cd._t !== t) { r.cd._t = t; r.cd.innerHTML = '<span class="cdl">Commander damage </span><span class="cds">Cmdr damage </span>' + t; } r.cd.classList.toggle('danger', cd >= 15); }
    if (host._life != null && host._life !== p.life) {
      const d = p.life - host._life, f = el('span', 'lifefx ' + (d < 0 ? 'down' : 'up'), (d > 0 ? '+' : '') + d); r.life.appendChild(f); setTimeout(() => f.remove(), 1200);
      Fx.pop(r.life, [{ scale: '1.45', color: d < 0 ? '#ff6b5e' : '#7dffa8' }, { scale: '1' }], 520);
    }
    host._life = p.life;
    if (r.life.firstChild && r.life.firstChild.nodeType === 3) { if (r.life.firstChild.data !== String(p.life)) r.life.firstChild.data = String(p.life); } else r.life.insertBefore(document.createTextNode(String(p.life)), r.life.firstChild);
    // the medallion shows the player's commander behind the number (found wherever it is: command zone, battlefield, graveyard, exile, hand)
    if (cmdr && !host._avn) { const cc = (p.cmd || []).concat(p.bf || [], p.gy || [], p.ex || [], p.hand || []).find((c) => c.cm || (p.cmd || []).includes(c)); if (cc && cc.n) { host._avn = cc.n; Img.get(cc.n).then((u) => { if (u && host._avn === cc.n) { host._avu = u; r.life.style.setProperty('--ava', 'url("' + u + '")'); r.life.classList.add('ava'); } }); } }
    r.life.className = 'life' + (p.life <= (cmdr ? 10 : 5) ? ' low' : '') + (host._avu ? ' ava' : '');
    r.lib.textContent = p.lib; r.hn.textContent = p.handN; r.gy.textContent = p.gyN; r.ex.textContent = p.exN;
    r.pz.hidden = !p.poison; r.po.textContent = p.poison;
    setMana(r.pool, p.pool);
    syncList(r.cmd, p.cmd, p.seat, 'm', mkChip, updChip, 'm');
  }
  function renderField(host, p) {
    if (!host._rows) { host._rows = { c: el('div', 'row'), o: el('div', 'row'), l: el('div', 'row') }; host.appendChild(host._rows.c); host.appendChild(host._rows.o); host.appendChild(host._rows.l); }
    const g = { c: [], o: [], l: [] }; p.bf.forEach((c) => g[c.k === 'c' ? 'c' : (c.k === 'l' ? 'l' : 'o')].push(c));
    for (const k of ['c', 'o', 'l']) syncList(host._rows[k], groupLands(g[k], k), p.seat, 'b', mkChip, updChip, 'b');
  }
  // a crowded battlefield gets denser chips instead of a scroll bar that cuts a row in half (d1: one-line chips / two per row on a phone,
  // d2: smaller, the lands fill the line after the other permanents, d3: smallest).
  // The two halves share one height (the grid's two flexible rows). Each half is measured at every density level (the chips' wrapping depends on the
  // width only), then the least dense pair of levels whose two heights fit together is used - so a sparse half gives its room to a crowded one instead
  // of leaving an empty band while the other half's names shrink. The rows are then sized to what each half needs; the spare height is split between
  // them (opp's chips sit at the top of its half, mine at the bottom of mine: the spare room is the open felt in the middle).
  // The stack pill floats in a zero-height row, so it never changes these heights.
  // d4 = the last resort before a scroll bar: art-only card tiles (table.css "mini") - every permanent stays in view, its name is one tap away
  // (the zoom); no name is drawn, so none is cut. Used only when no level with names fits, even with the smaller hand
  const DENS = ['d1', 'd2', 'd3', 'd4'];
  // levels 0 and 1 = card tiles (table.css "the Arena look"; 1 = .flat: the lands on the same line as the other permanents when there is width),
  // 2-4 = the chips d1-d3
  const LVMAX = DENS.length + 1, isTile = (lv) => lv <= 1, NAMETOL = 6;
  const setLv = (host, lv) => { host.classList.toggle('d0', lv <= 1); host.classList.toggle('flat', lv === 1); for (let j = 0; j < DENS.length; j++) host.classList.toggle(DENS[j], j + 2 === lv); host.dataset.fit = String(lv); };
  function fieldNeed(host) {                                              // the height this battlefield's content needs at its current level
    const cs = getComputedStyle(host), pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    let t = Infinity, b = -Infinity;
    // (a positive margin counts: a stack of lands has 7px above it for the edges of the cards under it; a turned tile's negative margins do not)
    for (const e of host.querySelectorAll('.chip, .emp')) { const r = e.getBoundingClientRect(); if (r.height <= 0) continue; const cs2 = getComputedStyle(e); t = Math.min(t, r.top - Math.max(0, parseFloat(cs2.marginTop) || 0)); b = Math.max(b, r.bottom + Math.max(0, parseFloat(cs2.marginBottom) || 0)); }
    return Math.ceil(pad + (b > t ? b - t : 0));
  }
  function layoutSides() {
    const sO = R.bfO.parentElement, sM = R.bfM.parentElement;
    // (a chip is as wide as its text on a landscape screen: the name, count, P/T and counters are in the signature, and so is the read button of .direct)
    const sig = (h) => [...h.querySelectorAll('.chip')].map((e) => (e._c ? e._c.u : '') + (e.classList.contains('hasctr') ? 'c' : '') + (e.classList.contains('land') ? 'l' : '') + ':' + e.textContent).join(',');
    // the stack pill floats on the open felt between the halves (where it is not in a side column): while it shows, that felt must be at least its
    // height, so it never covers a card
    const pillH = R.mid.parentElement === R.root && R.mid.classList.contains('on') && !(window.matchMedia && matchMedia('(orientation: landscape) and (min-width: 1200px) and (min-height: 700px)').matches) ? R.stack.offsetHeight + 6 : 0;
    const k = [pillH, R.root.classList.contains('direct'), R.root.clientWidth, R.root.clientHeight, R.root.classList.contains('nohand'), R.hand.childElementCount, R.prompt.parentElement.offsetHeight, R.root.firstElementChild.offsetHeight, R.plO.offsetHeight, R.plM.offsetHeight, sig(R.bfO), sig(R.bfM)].join('|');
    if (S.layK === k) return;
    if (sO.offsetHeight <= 0) return;                    // hidden (Classic view): measured when the table shows again
    S.layK = k;
    const hosts = [R.bfO, R.bfM], keepTop = hosts.map((h) => h.scrollTop);   // (measuring at each level reset a scrolled board to its top)
    sO._bx = sM._bx = 0; sO.style.borderBottom = sM.style.borderTop = '';  // measured on the whole area, then shared out below
    // a board that does not fit even at the densest level first takes height from the hand (smaller hand cards, .hand-s), then from the paddings
    // around the halves (.tight), and only then scrolls
    // Card tiles beat chips: when the full-size hand leaves room only for chips but the smaller hand lets both halves be tiles, the smaller hand wins.
    let H = 0, need = null, best = null, pick = null;
    for (const h of hosts) h.style.removeProperty('--tz');
    R.bfO.style.marginBottom = R.bfM.style.marginTop = '';               // (the pill's room in a scrolling table, set below)
    const cfgs = [[false, false], [true, false], [true, true]];
    for (let ci = 0; ci < cfgs.length; ci++) {
      const [small, tight] = cfgs[ci];
      if (tight && pick && pick.rank <= 1) break;                           // (.tight only when nothing with names fits)
      R.root.classList.toggle('hand-s', small); R.root.classList.toggle('tight', tight);
      H = sO.offsetHeight; need = [[], []];                                 // (both halves span the whole play area, see below)
      hosts.forEach((h, n) => {
        h.classList.remove('more'); h.style.overflowY = 'hidden';          // no scroll bar while measuring: it would change the width the chips wrap in
        const fixed = h.parentElement.offsetHeight - h.offsetHeight;        // player strip, paddings, gap
        // a big landscape screen puts the player strip in a column beside the battlefield (table.css): then the half is at least that column's height
        const side = h.parentElement, cs = getComputedStyle(side), pl = side.querySelector('.pl');
        let colMin = 0; if (/^row/.test(cs.flexDirection) && pl) { pl.style.alignSelf = 'flex-start'; colMin = pl.offsetHeight + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom); pl.style.alignSelf = ''; }   // (its own height: stretched, it is the whole area's)
        h._colMin = colMin;
        for (let lv = 0; lv <= LVMAX; lv++) { setLv(h, lv); fitNames(h); need[n][lv] = Math.max(colMin, fixed + fieldNeed(h)); }
        h.style.overflowY = '';
      });
      best = null;
      for (let a = 0; a <= LVMAX; a++) for (let b = 0; b <= LVMAX; b++) {
        if (need[0][a] + need[1][b] > H - 2 - pillH) continue;
        if (isTile(a) !== isTile(b)) continue;                              // one look for the whole table: both halves card tiles, or both chips
        // least dense first: the denser of the two; then as few art-only halves as can be (one side's bare pictures beside the other side's roomy
        // chips was lopsided: z_stack on a sideways phone); then the most balanced pair (both halves the same size of chip where possible); then the
        // sum; then my side the less dense one (it is the side the player works with)
        const sc = Math.max(a, b) * 100000 + ((a === LVMAX) + (b === LVMAX)) * 10000 + Math.abs(a - b) * 1000 + (a + b) * 10 + (b > a ? 1 : 0);
        if (!best || sc < best.sc) best = { a, b, sc };
      }
      // a fit's rank: 0 card tiles, 1 chips with names, 2 the art-only level; the best rank wins, the earliest (roomiest) config among equals
      let rank = !best ? 9 : (isTile(best.a) ? 0 : (Math.max(best.a, best.b) === LVMAX ? 2 : 1));
      // the densest level WITH names that misses by a few px (its halves' paddings) beats the art-only level: a blockers step on a sideways phone
      // missed by 1px and drew every attacker as a bare picture (x_mid_combat). Rank 1.5: a real fit with names, in a later config, still wins
      if (rank >= 2) { const d = LVMAX - 1; if (need[0][d] + need[1][d] - (H - 2 - pillH) <= NAMETOL) { best = { a: d, b: d, sc: d * 200 }; rank = 1.5; } }
      if (best && (!pick || rank < pick.rank)) pick = { small, tight, H, need, best, rank };
      if (rank === 0) break;
    }
    if (pick) { ({ H, need, best } = pick); R.root.classList.toggle('hand-s', pick.small); R.root.classList.toggle('tight', pick.tight); }
    // a wide screen with room to spare: the tiles grow (the largest step at which both halves still fit).
    // Each step is tried with the hand as it is, then with the smaller hand (bigger cards on the table beat bigger cards in the hand). The lands keep a
    // line of their own (Arena's back row) unless putting them on the creatures' line (.flat) lets the tiles grow a fifth more - a short laptop table
    // that fits ~90px tiles with two lines fits ~150px tiles with one
    if (best && isTile(best.a) && isTile(best.b) && R.root.clientWidth > R.root.clientHeight) {
      const small0 = R.root.classList.contains('hand-s'), ZS = [2.2, 2, 1.9, 1.75, 1.6, 1.45, 1.3, 1.15];
      const tryZ = (z, la, lb) => {
        setLv(R.bfO, la); setLv(R.bfM, lb);
        for (const sm of small0 ? [true] : [false, true]) {
          R.root.classList.toggle('hand-s', sm);
          for (const h of hosts) h.style.setProperty('--tz', String(z));
          const Hz = sO.offsetHeight;
          const nz = hosts.map((h) => { h.style.overflowY = 'hidden'; fitNames(h); const v = Math.max(h._colMin || 0, h.parentElement.offsetHeight - h.offsetHeight + fieldNeed(h)); h.style.overflowY = ''; return v; });
          if (nz[0] + nz[1] <= Hz - 2 - pillH) return { z, la, lb, sm, Hz, nz };
        }
        return null;
      };
      // (--tz caps: clamp() keeps a tile at most 136px * tz, so steps past what the height allows are skipped quickly)
      let sep = null, flat = null;
      for (const z of ZS) if ((sep = tryZ(z, best.a, best.b))) break;
      if (best.a === 0 || best.b === 0) for (const z of ZS) { if (sep && z < sep.z * 1.2) break; if ((flat = tryZ(z, 1, 1))) break; }
      const g = flat || sep;
      if (g) {
        setLv(R.bfO, g.la); setLv(R.bfM, g.lb); R.root.classList.toggle('hand-s', g.sm); for (const h of hosts) h.style.setProperty('--tz', String(g.z));
        best = Object.assign({}, best, { a: g.la, b: g.lb }); H = g.Hz; need = [need[0].slice(), need[1].slice()]; need[0][g.la] = g.nz[0]; need[1][g.lb] = g.nz[1];
      } else { setLv(R.bfO, best.a); setLv(R.bfM, best.b); for (const h of hosts) h.style.removeProperty('--tz'); R.root.classList.toggle('hand-s', small0); }
    }
    const room = H - 2;
    S.layDbg = { H, need, best, small: R.root.classList.contains('hand-s') };
    let hO, hM;
    if (best) { setLv(R.bfO, best.a); setLv(R.bfM, best.b); const spare = room - need[0][best.a] - need[1][best.b]; hO = need[0][best.a] + spare / 2; hM = H - hO; }
    else {                                                                 // more than fits even at the densest level: each half scrolls, sized by its share
      setLv(R.bfO, LVMAX); setLv(R.bfM, LVMAX); const nO = need[0][LVMAX], nM = need[1][LVMAX];
      hO = Math.max(Math.min(nO, H * .3), H * nO / (nO + nM)); hM = H - hO;
    }
    // Both halves span the whole play area (table.css): each keeps the other's share as a transparent border on its inner edge (opp: bottom, mine:
    // top). So my half's box - its top edge - never moves, whatever either board does, the stack pill included; only the line between the two
    // boards moves, and that line is open felt. The grid rows (fr factors, so they keep sharing exactly what the grid leaves them) only place the
    // stack pill on that line.
    hM = Math.round(hM); hO = H - hM;
    sO._bx = hM; sO.style.borderBottom = hM + 'px solid transparent'; sM._bx = hO; sM.style.borderTop = hO + 'px solid transparent';
    R.root.style.setProperty('--ro', Math.max(1, Math.round(hO * 10)) + 'fr'); R.root.style.setProperty('--rm', Math.max(1, Math.round(hM * 10)) + 'fr');
    // a table that scrolls has no open felt between the halves: the stack pill gets its room from both fields' inner edges (it covered cards)
    if (!best && pillH) { const hp = Math.ceil(pillH / 2) + 'px'; R.bfO.style.marginBottom = hp; R.bfM.style.marginTop = hp; }
    // still more than fits: the field scrolls (overflow-y), and a pill at its bottom edge says so, so no permanent is out of sight unannounced
    for (const h of hosts) h.classList.toggle('more', h.clientHeight > 0 && h.scrollHeight > h.clientHeight + 1);
    // a board the player scrolled stays where it was (a drawn card changes the hand and lays the table out again; it jumped back to the top)
    hosts.forEach((h, i) => { if (keepTop[i] && h.classList.contains('more')) h.scrollTop = keepTop[i]; });
    arrowsFrame();                                                         // the tiles moved: the arrows go where the cards are now
  }
  // a card name is never cut and never broken inside a word: a word wider than its box (a tile, a hand band, a commander chip) first gets tighter
  // letter spacing (.nfit1 / .nfit2), and only a word that still does not fit may break (.nfit3). Measured where the name wraps by itself
  // A compact chip whose name or type line does not fit its fixed height / width grows (.fitgrow: at least its old height, the name wrapping whole) -
  // it is never cut with an ellipsis. Reads are batched before writes (this runs at every density level layoutSides measures)
  function fitNames(scope) {
    const root = scope || R.root, cut = (x) => !!x && (x.scrollWidth > x.clientWidth || x.scrollHeight > x.clientHeight + 1);   // (width strictly: a 0.6px overflow already draws the ellipsis)
    const chips = [...root.querySelectorAll('.chip')], names = [...root.querySelectorAll('.chip .cn, .hc .hbn, .stack .stx')];
    for (const c of chips) if (c.classList.contains('fitgrow')) { c.classList.remove('fitgrow'); c.style.minHeight = ''; }
    for (const e of names) { if (e.classList.contains('nfit3')) e.textContent = e.textContent.replace(/\u00ad/g, ''); e.classList.remove('nfit1', 'nfit2', 'nfit3'); }
    const grow = chips.filter((c) => c._n && c.offsetParent && !c.closest('.bf.d0') && !c.closest('.bf.d4') && (cut(c._n) || (c._t && getComputedStyle(c._t).display !== 'none' && cut(c._t)))).map((c) => [c, c.offsetHeight]);
    for (const [c, h] of grow) { c.style.minHeight = h + 'px'; c.classList.add('fitgrow'); }   // (not 'grow': that is the player strip's spacer, hidden in portrait / big landscape - a commander chip given it vanished)
    let todo = names.filter((e) => e.offsetParent && getComputedStyle(e).whiteSpace !== 'nowrap');
    for (const k of ['nfit1', 'nfit2', 'nfit3']) {
      todo = todo.filter((e) => e.scrollWidth > e.clientWidth); if (!todo.length) break;
      for (const e of todo) { e.classList.remove('nfit1', 'nfit2'); e.classList.add(k); if (k === 'nfit3') e.textContent = hyphenate(e.textContent); }
    }
  }
  // the last resort for a word wider than its box: soft hyphens between syllables (two consonants that are not one sound: "Blood-soaked",
  // "Con-fluence", "Jugger-naut"), so the word breaks with a hyphen, never at a random letter
  function hyphenate(t) {
    const V = 'aeiouy', KEEP = /^(bl|br|ch|ck|cl|cr|dr|fl|fr|gh|gl|gr|kn|ng|ph|pl|pr|qu|sc|sh|sk|sl|sm|sn|sp|st|sw|th|tr|tw|wh|wr)$/;
    const split = (w, rule) => {
      const lo = w.toLowerCase(), isV = (i) => V.indexOf(lo[i]) >= 0 || (lo[i] === 'w' && i > 0 && V.indexOf(lo[i - 1]) >= 0);
      const out = []; let from = 0;
      for (let i = 2; i <= lo.length - 3; i++) {
        if (!rule(isV, lo, i)) continue;
        if (!/[aeiouy]/.test(lo.slice(from, i)) || !/[aeiouy]/.test(lo.slice(i))) continue;
        out.push(w.slice(from, i)); from = i;
      }
      out.push(w.slice(from)); return out;
    };
    // (in a run of three consonants the break goes before the pair that starts a syllable: "Hell-kite", "Chain-whirler", not "Hel-lkite")
    // (and a ch / ck / gh / ph / sh / th / wh followed by another consonant closes the syllable before it: "Earth-shaker", "Arch-mage", "Witch-stalker",
    // not "Ear-thshaker", "Ar-chmage", "Wit-chstalker")
    // a compound's first word ending in a silent e closes its own syllable ("Fire-shrieker", "Grave-born", "Life-crafter", "Shape-shifter"), and
    // "Arch-angel": these heads are split off first when what follows can start a syllable
    const HEAD = /^(fire|grave|life|shape|stone|blade|flame|spike|bone|smoke|scale|snake|horse|rage|sage|tide|wave|gate|rune|dune(?!dain)|whale|plate|spire|glade|shade|game|home|time|lore|wise|mage|fate|hope|bile|hive|vine|wire|wake(?!n)|lake|maze|haze|blaze|forge|edge|ridge|bridge|glare|flare|slime|brine|shore|rose|cave|dawn|dusk|soul|blood|storm|death|night|thorn|iron|mind|dread|shadow|frost|spell|sword|heart|ghost|gold|hell|earth|battle|wolf|doom|wild|light|dark|dream|steel|thunder|cloud|mist(?!ral)|ember|sky|moon|wind|star|war|sun|arch(?=angel))/;
    const onset = (r) => r.length >= 3 && /[aeiouy]/.test(r) && !/^[aeiou]/.test(r) && (/^.[aeiouy]/.test(r) || KEEP.test(r.slice(0, 2)) || /^(str|spr|scr|shr|thr|spl|squ|sch)/.test(r)) || /^angel/.test(r);
    const heads = (w) => { const m = HEAD.exec(w.toLowerCase()); if (!m || !onset(w.slice(m[0].length).toLowerCase())) return [w]; return [w.slice(0, m[0].length)].concat(heads(w.slice(m[0].length))); };
    // a consonant pair right before an ending stays together in a piece after a compound split (the word already breaks there) ("Shape-shifter", "Life-crafter", "Grave-digger", not "shif-ter", "craf-ter", "dig-ger")
    const tail = (lo, i) => /^[^aeiouy][^aeiouy](er|ers|ed|ing|est)$/.test(lo.slice(i - 1));
    const DIG = /^(ch|ck|gh|ph|sh|th|wh)$/;
    const cc = (isV, lo, i) => !isV(i - 1) && !isV(i) && !KEEP.test(lo[i - 1] + lo[i]) && !(i + 1 < lo.length && !isV(i + 1) && !KEEP.test(lo[i] + lo[i + 1])) && !(i + 2 < lo.length && DIG.test(lo[i] + lo[i + 1]) && !isV(i + 2));
    const cct = (isV, lo, i) => !tail(lo, i) && cc(isV, lo, i);
    // a piece still longer than 8 letters (one-word names: "Asmoranomardicadaistinaculdacar") also splits before a lone consonant between vowels
    // ("Asmo-ra-no-mar-di-ca-..."), so overflow-wrap:anywhere (.nfit3) never has to break it at a random letter without a hyphen
    const vcv = (isV, lo, i) => isV(i - 1) && !isV(i) && lo[i] !== 'x' && isV(i + 1);
    return t.replace(/[A-Za-z]{7,}/g, (w0) => heads(w0).map((w, _i, hs) => split(w, hs.length > 1 ? cct : cc).map((x) => (x.length > 8 ? split(x, vcv).join('\u00ad') : x)).join('\u00ad')).join('\u00ad'));
  }
  window.addEventListener('resize', () => { if (!R) return; S.layK = ''; render(); });
  // a turned phone: some browsers report the new size a little after the event - laid out (and the arrows drawn) again once it has settled
  window.addEventListener('orientationchange', () => { if (!R) return; arrowsFrame(); setTimeout(() => { if (!R) return; S.layK = ''; render(); }, 350); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', arrowsFrame);
  // the card fonts arrive after the first render: names are measured again with the real type (a fallback font measured narrower)
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { if (!R || !S.s) return; S.layK = ''; render(); });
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
  // ---- recent events (state diffs): lands played, spells cast, creatures dying / leaving, life changes. Newest first, last 6. ----
  // Wagic gives a card a new id when it changes zone, so cards are followed by NAME counts per zone, not by id.
  const Log = { items: [], prev: null, casts: [], turn: -1, last: null, t0: 0 };
  S.log = Log;
  function zSnap(s) {
    const cnt = (l) => { const m = new Map(); for (const c of l || []) m.set(c.n, (m.get(c.n) || 0) + 1); return m; };
    return { stack: s.stack.filter((it) => it.sp).map((it) => it.n), players: s.players.map((p) => ({ seat: p.seat, life: p.life, handN: p.handN,
      bf: (p.bf || []).map((c) => ({ n: c.n, k: c.k, tk: !!c.tk })), hand: cnt(p.hand), gy: cnt(p.gy), ex: cnt(p.ex), cmd: cnt(p.cmd) })) };
  }
  function logEvents(s) {
    const now = zSnap(s), prev = Log.prev; Log.prev = now;
    // a new game (the first state, or the turn count went back): start empty and diff from here on - never against the last game's table
    if (!prev || s.turn < Log.turn || prev.players.length !== now.players.length) { Log.items = []; Log.casts = []; Log.last = null; Log.t0 = Date.now(); Log.turn = s.turn; return true; }
    Log.turn = s.turn;
    const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const who = (seat) => { const p = s.players.find((x) => x.seat === seat); return p ? (p.local ? 'You' : (p.ai ? 'Computer' : 'Opponent')) : '?'; };
    const B = (t) => '<b>' + esc(t) + '</b>', ev = [];
    const grew = (z, n) => now.players.findIndex((p, i) => (p[z].get(n) || 0) > (prev.players[i][z].get(n) || 0));
    // spells put on the stack: the caster is whoever held it in hand / command zone (the other side's hand is hidden: then it was them)
    const ps = prev.stack.slice();
    for (const n of now.stack) {
      const j = ps.indexOf(n); if (j >= 0) { ps.splice(j, 1); continue; }
      let seat = -1; now.players.forEach((p, i) => { const a = prev.players[i]; if (seat < 0 && ((a.hand.get(n) || 0) > (p.hand.get(n) || 0) || (a.cmd.get(n) || 0) > (p.cmd.get(n) || 0))) seat = p.seat; });
      if (seat < 0) { const o = s.players.find((p) => !p.local); seat = o ? o.seat : s.cur; }
      ev.push(B(who(seat)) + ' cast ' + B(n)); Log.casts.push(n); Log.last = { n, who: who(seat) };
    }
    now.players.forEach((b, i) => {
      const a = prev.players[i], seat = b.seat, W = B(who(seat));
      const left = a.bf.slice(), came = [];
      for (const c of b.bf) { const j = left.findIndex((x) => x.n === c.n && x.k === c.k); if (j >= 0) left.splice(j, 1); else came.push(c); }
      for (const c of came) {
        if (c.k === 'l') { ev.push(W + ' played ' + B(c.n)); continue; }
        const j = Log.casts.indexOf(c.n); if (j >= 0) { Log.casts.splice(j, 1); continue; }   // already said when it went on the stack
        if (c.tk) ev.push(W + ' got a token: ' + B(c.n));
        else if ((a.gy.get(c.n) || 0) > (b.gy.get(c.n) || 0)) ev.push(B(c.n) + ' returned from the graveyard');
        else { ev.push(W + ' cast ' + B(c.n)); Log.last = { n: c.n, who: who(seat) }; }
      }
      for (const c of left) {
        if (grew('gy', c.n) >= 0 || c.tk) ev.push(B(c.n) + (c.k === 'c' ? ' died' : ' went to the graveyard'));
        else if (grew('ex', c.n) >= 0) ev.push(B(c.n) + ' was exiled');
        else if (grew('cmd', c.n) >= 0) ev.push(B(c.n) + ' went back to the command zone');
        else if (grew('hand', c.n) >= 0 || b.handN > a.handN) ev.push(B(c.n) + ' returned to hand');
      }
      if (b.life !== a.life) { const d = b.life - a.life; ev.push(W + (d < 0 ? ' lost ' + -d : ' gained ' + d) + ' life <b class="lv' + (d < 0 ? ' dn' : '') + '">(' + b.life + ')</b>'); }
    });
    if (!now.stack.length) Log.casts = [];
    if (!ev.length) return false;
    for (const h of ev) Log.items.unshift(h);
    Log.items.length = Math.min(Log.items.length, 6);
    return true;
  }
  function renderLog() {
    const k = Log.items.join('|'); if (R.log._k === k) return; R.log._k = k;
    R.log.textContent = '';
    if (!Log.items.length) return;
    R.log.appendChild(el('b', 'lh', 'Recent'));
    Log.items.forEach((h, i) => { const d = el('div', 'li' + (i === 0 ? ' new' : '')); d.innerHTML = h; R.log.appendChild(d); });
  }
  // the last spell cast and the recent events beside it (shown by table.css only where the felt has room: a big landscape screen)
  function renderLast() {
    const L = Log.last, k = (L ? L.who + ':' + L.n : '') + '|' + Log.items.join('|'); if (R.last._k === k) return; R.last._k = k;
    R.last.hidden = !L && !Log.items.length;
    const pic = R.last.querySelector('.lpi'), who = R.last.querySelector('.lpw'), list = R.last.querySelector('.lpl');
    R.last.querySelector('.lpc').hidden = !L;
    if (L) { paintArt(pic, L.n, true); who.textContent = ''; who.appendChild(el('b', null, L.who)); who.appendChild(document.createTextNode(' cast ')); who.appendChild(el('b', null, L.n)); }
    else who.textContent = '';
    list.textContent = ''; Log.items.slice(0, 5).forEach((h, i) => { const d = el('div', 'li' + (i === 0 ? ' new' : '')); d.innerHTML = h; list.appendChild(d); });
  }
  // the last-played panel stays on the felt between the opponent's side and the dock: it never covers the dock's buttons.
  // Recent lines that do not fit are hidden from the bottom (the oldest first); if even the picture does not fit, the picture goes too.
  function fitLast() {
    const L = R.last; if (L.hidden || getComputedStyle(L).display === 'none') return;
    const rr = R.root.getBoundingClientRect(), t = R.plO.parentElement.getBoundingClientRect().top - rr.top, b = R.prompt.parentElement.getBoundingClientRect().top - rr.top;
    const room = Math.max(0, b - t - 16), lis = [...L.querySelectorAll('.lpl .li')], pc = L.querySelector('.lpc');
    lis.forEach((d) => { d.hidden = false; }); pc.style.display = '';
    L.style.transform = 'none'; L.style.top = (t + 8) + 'px'; L.style.maxHeight = room + 'px'; L.style.overflow = 'hidden';
    for (let i = lis.length - 1; i >= 0 && L.scrollHeight > L.clientHeight + 1; i--) lis[i].hidden = true;
    if (L.scrollHeight > L.clientHeight + 1) pc.style.display = 'none';
    L.style.top = (t + 8 + Math.max(0, (room - L.offsetHeight) / 2)) + 'px';
  }
  // a big screen with a mouse (table.css "the hand fan"): the hand is a fan at the bottom edge, as on Arena - the cards overlap when they do not fit
  // side by side, turn a little away from the middle and sit lower toward the ends; the lower part of each card is under the screen's edge, and the
  // card under the pointer rises whole. Sets per card --rot / --arc, and the overlap --ov on the hand
  const FAN = '(orientation: landscape) and (min-width: 1200px) and (min-height: 700px)', COARSE = '(pointer: coarse)';   // (table.css: not on a touch tablet)
  function fanHand() {
    const h = R.hand, on = !!(window.matchMedia && matchMedia(FAN).matches && !matchMedia(COARSE).matches); R.root.classList.toggle('fan', on);
    const cs = [...h.children].filter((e) => e.classList.contains('hc'));
    if (!on || !cs.length) { if (h._fan) { h._fan = ''; h.style.removeProperty('--ov'); for (const e of cs) { e.style.removeProperty('--rot'); e.style.removeProperty('--arc'); } } return; }
    const n = cs.length, w = cs[0].offsetWidth || 1, W = h.clientWidth - 48;
    // the fan's width: side by side with a small gap while that fits in 4/5 of the screen (Arena's hand never spans the whole width), else overlapping
    const room = Math.max(w * 2, Math.min(W, Math.max(w * 5.2, W * .8))), gap = 10;
    const ov = n < 2 ? 0 : (n * w + (n - 1) * gap <= room ? -gap : Math.min(w * .72, (n * w - room) / (n - 1)));   // (margin-left = -ov)
    // (the cards' identities are in the key: a card played and one drawn keep the count, and the new card had no angle - the others kept their old ones)
    const k = JSON.stringify([n, w, W, cs.map((e) => (e._c ? e._c.u : ''))]); if (h._fan === k) return; h._fan = k;
    h.style.setProperty('--ov', ov.toFixed(1) + 'px');
    const mid = (n - 1) / 2, deg = Math.min(3.2, 22 / Math.max(n, 1));
    cs.forEach((e, i) => { const d = i - mid; e.style.setProperty('--rot', (d * deg).toFixed(2) + 'deg'); e.style.setProperty('--arc', (Math.abs(d) * Math.abs(d) * Math.min(2.4, 30 / (n * n / 4 + 1)) + Math.abs(d) * 1.5).toFixed(1) + 'px'); });
  }
  // a big landscape screen: the stack is a column on the felt at the right (table.css), between the opponent's side and the dock - never over the top
  // bar or the dock (a long stack ran up under "Classic view"). Taller than that room: it scrolls (and redraws its arrows)
  const DESK = '(orientation: landscape) and (min-width: 1200px) and (min-height: 700px)';
  function fitStack() {
    const st = R.stack;
    if (!(window.matchMedia && matchMedia(DESK).matches) || R.mid.parentElement !== R.root) { if (st.style.top) { st.style.top = ''; st.style.maxHeight = ''; } return; }
    if (!S.s || !S.s.stack.length) return;                                // (an emptied stack keeps its place while it fades out)
    const t = R.plO.parentElement.getBoundingClientRect().top + 8, b = R.prompt.parentElement.getBoundingClientRect().top - 8, room = Math.max(120, b - t);
    st.style.maxHeight = room + 'px'; st.style.top = (t + Math.max(0, (room - st.offsetHeight) / 2)) + 'px';
  }
  // the game clock (SpellTable's timer): minutes:seconds since this game's first state, ticking once a second while the table shows
  setInterval(() => { if (!R || !Log.t0 || !document.body.classList.contains('dom-table')) return; const t = Math.max(0, Math.floor((Date.now() - Log.t0) / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60;
    const txt = (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(sec).padStart(2, '0'); if (R.clock && R.clock.textContent !== txt) R.clock.textContent = txt; }, 1000);
  // ---- the stack: one item per object, newest first. Each item: the card's picture, its name, an ability's own text (engine "txt"), and what it
  // aims at (engine "tg") - as a line "Target: ..." and as an arrow on the table (drawArrows).
  // When the stack empties the pill keeps its last items while it fades out (clearing it first showed an empty pill for the fade).
  // Only EXACT duplicates share an item with a count ("x3"): same source card (engine "su"), same ability text and same targets - e.g. three
  // "Urza's Saga" chapter triggers. Two Soul Wardens' triggers are two items (two sources); an entry that is a target choice is always its own item
  // (it is tapped by its own index). An engine without "su" (before PATCHES.md item 17) groups alike neighbours by name, as before.
  const isAb = (it) => /^StackAbility/.test(it.n);
  const stackSrc = (it) => (isAb(it) ? ((/Source: ([^)]*)\)/.exec(it.n) || [])[1] || it.src || '').trim() : it.n);
  function sameEntry(a, b) {
    if (a.vt || a.sel || b.vt || b.sel || a.n !== b.n || !!a.sp !== !!b.sp) return false;
    if (a.su != null || b.su != null) return a.su === b.su && (a.txt || '') === (b.txt || '') && JSON.stringify(a.tg || []) === JSON.stringify(b.tg || []);
    return a.src === b.src && a.own === b.own;
  }
  // a target in words: a card / spell by its name, a player as "you" / "the computer" / "your opponent"
  function targetWords(t) {
    const s = S.s;
    if (t.p != null) { if (t.p === s.loc) return 'you'; const p = s.players[t.p]; return p ? (p.ai ? 'the computer' : 'your opponent') : 'a player'; }
    return (t.n || 'a card') + (t.k != null ? ' (on the stack)' : '');
  }
  function renderStack(s) {
    R.mid.classList.toggle('on', !!s.stack.length);
    if (!s.stack.length) { if (R.arrows) R.arrows.textContent = ''; S.stkFocus = S.stkHover = null; return; }
    const sk = JSON.stringify([s.stack, s.loc]); if (R.stack._k === sk) return; R.stack._k = sk;
    R.stack.textContent = ''; R.stack.scrollTop = 0; R.stack.appendChild(el('span', 'sl', 'Stack'));   // (a new stack starts at its top item)
    const grp = [];
    for (const it of s.stack.slice().reverse()) { const g = grp[grp.length - 1]; if (g && sameEntry(g.it, it)) { g.n++; g.ks.push(it.k); } else grp.push({ it, n: 1, ks: [it.k] }); }
    for (const { it, n, ks } of grp) {
      const ab = isAb(it), pn = stackSrc(it), e = el('span', 'si' + (it.vt ? ' vt' : '') + (it.sel ? ' sel' : '') + (ab ? ' isab' : ''));
      const th = el('span', 'sth' + (ab ? ' ab' : '')); if (pn) paintArt(th, pn, true); e.appendChild(th);
      const body = el('span', 'sbd');
      const head = el('span', 'shd'); head.appendChild(el('span', 'stx', ab ? (pn || ownerAbility(it)) : stackLabel(it))); if (n > 1) head.appendChild(el('b', 'sn', 'x' + n)); body.appendChild(head);
      // the ability's text in the engine's words ("Deal 4 Damage"); a spell's own text is on its card (the zoom)
      if (ab) body.appendChild(el('span', 'sab', 'Ability' + (it.txt ? ': ' + it.txt : '')));
      const tg = (it.tg || []).map(targetWords); if (tg.length) body.appendChild(el('span', 'stg', 'Target: ' + tg.join(', ')));
      e.appendChild(body);
      e._tg = it.tg || []; e._ks = ks;                                    // (ks: the engine indices this item stands for - a target "k" points at one)
      e._fid = it.id != null ? 'i' + it.id : 'k' + it.k;                 // (the focus follows the OBJECT: an index is reused by the next object once this one resolves)
      if (it.vt || it.sel) e.dataset.k = it.k;
      R.stack.appendChild(e);
    }
    stackFocus();
  }
  // the element on the table that stands for a target: a permanent's tile (a group of lands counts for each of its members), a commander chip,
  // a player's strip, or another item on the stack
  function targetEl(t) {
    if (t.p != null) { const s = S.s; return t.p === s.loc ? R.plM : (s.players[t.p] ? R.plO : null); }
    if (t.k != null) { for (const e of R.stack.querySelectorAll('.si')) if (e._ks && e._ks.indexOf(t.k) >= 0) return e; return null; }
    if (t.u == null) return null;
    for (const h of [R.bfO, R.bfM, R.plO, R.plM]) for (const e of h.querySelectorAll('[data-z]')) if (e._c && (e._c.u === t.u || (e._c.gus && e._c.gus.indexOf(t.u) >= 0))) return e;
    return null;
  }
  // target arrows (gold = target, the colour rule), as on Arena: from ONE stack item - the one about to resolve (the top), or the one the player points
  // at (hover) or taps - to what it aims at. All items at once crossed the whole board with lines. Drawn over the felt; nothing to tap (taps go through).
  // The arrow starts at the item's edge that faces the target and its head stops at the target's edge, so it never lies on the target's name.
  // the item whose text and arrows show: the one the player points at / tapped, else the top one (.open: on a phone held upright the other items are
  // only their pictures - a row of whole texts ran off the screen - and a tap opens one; .aim: its arrows are drawn)
  function stackFocus() {
    const items = [...R.stack.querySelectorAll('.si')];
    let foc = items.find((e) => S.stkFocus != null && e._fid === S.stkFocus) || null;
    if (!foc && S.stkFocus != null) S.stkFocus = null;                     // (that object left the stack)
    foc = foc || items[0] || null;
    for (const e of items) { e.classList.toggle('open', e === foc); e.classList.toggle('aim', e === foc && !!(e._tg && e._tg.length)); }
    return foc;
  }
  function drawArrows() {
    if (!R) return;
    if (!R.arrows) { R.arrows = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); R.arrows.setAttribute('class', 'tbarrows'); R.arrows.setAttribute('aria-hidden', 'true'); R.root.appendChild(R.arrows); }
    const svg = R.arrows; svg.textContent = '';
    const foc = stackFocus();
    if (!foc || !S.s || !S.s.stack.length || !R.mid.classList.contains('on') || document.body.classList.contains('tbl-classic')) return;
    // an item scrolled out of the stack's own view draws nothing (its arrow came out of nowhere)
    const a = foc.getBoundingClientRect(), box = R.stack.getBoundingClientRect(); if (a.width <= 0 || a.bottom < box.top + 8 || a.top > box.bottom - 8 || a.right < box.left + 8 || a.left > box.right - 8) return;
    const NS = 'http://www.w3.org/2000/svg', mk = (tag, at) => { const n = document.createElementNS(NS, tag); for (const k in at) n.setAttribute(k, at[k]); return n; };
    const vis = { l: Math.max(a.left, box.left), r: Math.min(a.right, box.right), t: Math.max(a.top, box.top), b: Math.min(a.bottom, box.bottom) };
    // what the arrow must not lie on: every name, P/T, type line and count drawn on the table (a wrapped name: one box per line), and the player strips' text
    const OBS = '.chip .cn, .chip .pt, .chip .ct, .chip .gn, .hc .hbn, .pl .nm, .pl .cnt, .pl .life, .tb-top b, .tb-top .who, .tb-top .clock, .tb-top .steps i, .tb-top button';   // (the top bar too: an arc over the board ran through the step names)
    const obs = []; for (const n of R.root.querySelectorAll(OBS)) { if (!n.offsetParent || n.closest('.fx-ghost')) continue; for (const r of n.getClientRects()) if (r.width > 0 && r.height > 0) obs.push({ n, l: r.left - 3, r: r.right + 3, t: r.top - 3, b: r.bottom + 3 }); }
    const W0 = window.innerWidth, H0 = window.innerHeight;
    const aimK = String(foc._fid) + '|' + JSON.stringify(foc._tg || []), aimNew = R._aimK !== aimK;   // (taken once a target's board was seen scrolling: the first draws come before the layout sets the heights)
    for (const t of foc._tg || []) {
      const te = targetEl(t); if (!te || te === foc) continue;
      let b = te.getBoundingClientRect(); if (b.width <= 0) continue;
      // a target in a battlefield that scrolls (.more) and is out of its view: the arrow stops at the board's edge on the target's side (where
      // "Scroll for more" is), not on a card scrolled out of sight; a target half in view: at the part in view
      const sc = te.closest('.bf'); let off = false;
      if (sc && sc.scrollHeight > sc.clientHeight + 1) {
        let v = sc.getBoundingClientRect(), vt = v.top + sc.clientTop, vb = vt + sc.clientHeight;
        // a NEW aim (another item focused, or its targets changed) whose target is scrolled out of view, or shows only a sliver at the edge, scrolls
        // that board to it once: an arrow to a sliver at the edge was mostly hidden under the stack pill (z_crowdstack, portrait). After that the
        // player's own scrolling wins
        if (aimNew) R._aimK = aimK;
        if (aimNew && Math.min(b.bottom, vb) - Math.max(b.top, vt) < Math.min(24, (b.bottom - b.top) / 2)) {   // (out of view, or a sliver of it)
          sc.scrollTop += (b.top + b.bottom) / 2 - (vt + vb) / 2;
          b = te.getBoundingClientRect(); v = sc.getBoundingClientRect(); vt = v.top + sc.clientTop; vb = vt + sc.clientHeight;
        }
        if (b.bottom <= vt + 4) { b = { left: b.left, right: b.right, top: vt, bottom: vt + 2 }; off = true; }
        else if (b.top >= vb - 4) { b = { left: b.left, right: b.right, top: vb - 2, bottom: vb }; off = true; }
        else b = { left: b.left, right: b.right, top: Math.max(b.top, vt), bottom: Math.min(b.bottom, vb) };
      }
      const bx = (b.left + b.right) / 2, by = (b.top + b.bottom) / 2;
      // start: the middle of the item's side that faces the target
      let sx, sy;
      if (bx < vis.l) { sx = vis.l; sy = (vis.t + vis.b) / 2; } else if (bx > vis.r) { sx = vis.r; sy = (vis.t + vis.b) / 2; } else if (by < vis.t) { sx = (vis.l + vis.r) / 2; sy = vis.t; } else { sx = (vis.l + vis.r) / 2; sy = vis.b; }
      // end: where the line from the start to the target's centre enters the target's box, a few px outside it
      let dx = bx - sx, dy = by - sy; const d = Math.hypot(dx, dy); if (d < 30) continue;
      const hw = (b.right - b.left) / 2 + 3, hh = (b.bottom - b.top) / 2 + 3, f = Math.min(Math.abs(dx) > .01 ? hw / Math.abs(dx) : Infinity, Math.abs(dy) > .01 ? hh / Math.abs(dy) : Infinity, 1);
      const ex0 = bx - dx * f, ey0 = by - dy * f; if (Math.hypot(ex0 - sx, ey0 - sy) < 12) continue;
      // the curve's bend is chosen so the arrow crosses as little printed text as it can (Arena's arrows arc over the cards; a name under a gold
      // line was unreadable): each bend is sampled along its length; every name / P/T it touches counts once, the share of it off the screen counts
      // 4 per 40th; among equals the gentle default bend wins. The target's own text is not in the way (the head stops at its edge)
      const own = (n) => te.contains(n) || foc.contains(n), mine = obs.filter((o) => !own(o.n));
      const dbg = S.arrowDbg = [];                                         // (read by the test renders: every candidate's score and what it crosses)
      const choose = (ex, ey, pen0) => {
        const dx = ex - sx, dy = ey - sy, mx = (sx + ex) / 2, my = (sy + ey) / 2;
        // (one sample every ~6 px of chord: at a fixed 40 a desktop-long arrow stepped ~37 px and walked over a turned tile's 30 px name unseen)
        const ns = Math.max(40, Math.min(400, Math.ceil(Math.hypot(dx, dy) / 6)));
        // a candidate curve = its control points (1: quadratic, 2: cubic); its score = names it touches + its share off screen + its own penalty
        const score = (c, pen) => {
          const hit = new Set(); let offN = 0;
          for (let i = 1; i < ns; i++) {
            const u = i / ns, v = 1 - u; let px, py;
            if (c.length === 2) { px = v * v * v * sx + 3 * v * v * u * c[0][0] + 3 * v * u * u * c[1][0] + u * u * u * ex; py = v * v * v * sy + 3 * v * v * u * c[0][1] + 3 * v * u * u * c[1][1] + u * u * u * ey; }
            else { px = v * v * sx + 2 * v * u * c[0][0] + u * u * ex; py = v * v * sy + 2 * v * u * c[0][1] + u * u * ey; }
            if (px < 2 || py < 2 || px > W0 - 2 || py > H0 - 2) { offN++; continue; }
            for (const o of mine) if (px >= o.l && px <= o.r && py >= o.t && py <= o.b) { hit.add(o); break; }
          }
          dbg.push([Math.round(ey), +(pen0 + pen + hit.size + offN * 160 / ns).toFixed(2), [...hit].map((o) => o.n.textContent.slice(0, 16))]);
          return pen0 + pen + hit.size + offN * 160 / ns;
        };
        let best = [[mx - dy * .16, my + dx * .16]], bestS = Infinity;
        for (const k of [.16, -.16, .3, -.3, .45, -.45, 0, .6, -.6]) { const c = [[mx - dy * k, my + dx * k]], sc = score(c, Math.abs(k - .16) * 2); if (sc < bestS) { bestS = sc; best = c; } }
        // still over a name (a long desktop arrow across a whole board, past a turned tile's name): an S-shaped curve whose middle runs along one
        // height (or one column) - the gap between two rows of cards - is tried at 29 heights (a row gap is ~30 px); it wins only by crossing fewer names
        if (bestS - pen0 >= 1) {
          const across = Math.abs(dx) >= Math.abs(dy);
          for (let j = 1; j <= 29; j++) {
            const at = (across ? H0 : W0) * (j / 30);
            const c = across ? [[sx + dx / 3, at], [sx + 2 * dx / 3, at]] : [[at, sy + dy / 3], [at, sy + 2 * dy / 3]];
            const sc = score(c, .9); if (sc < bestS) { bestS = sc; best = c; }
          }
        }
        return { best, bestS, ex, ey };
      };
      let pick = choose(ex0, ey0, 0);
      // a tall target (a player's strip, 400 px high on a desktop) does not have to be hit in its middle: when the middle cannot be reached without
      // crossing a name (a turned tile's name stands across the way), other points along the side it is approached from are tried (+.5: the middle wins a tie)
      if (pick.bestS >= 1) {
        const side = Math.abs(ex0 - (b.left - 3)) < 1 || Math.abs(ex0 - (b.right + 3)) < 1, tall = b.bottom - b.top > 120, wide = b.right - b.left > 120;
        for (const fr of [.12, .25, .38, .62, .75, .88]) {
          if (side && tall) { const p2 = choose(ex0, b.top + (b.bottom - b.top) * fr, .5); if (p2.bestS < pick.bestS) pick = p2; }
          else if (!side && wide) { const p2 = choose(b.left + (b.right - b.left) * fr, ey0, .5); if (p2.bestS < pick.bestS) pick = p2; }
        }
      }
      const { best, ex, ey } = pick;
      const cub = best.length === 2, cx = best[best.length - 1][0], cy = best[best.length - 1][1];
      const path = 'M' + sx.toFixed(1) + ',' + sy.toFixed(1) + (cub ? ' C' + best[0][0].toFixed(1) + ',' + best[0][1].toFixed(1) + ' ' : ' Q') + cx.toFixed(1) + ',' + cy.toFixed(1) + ' ' + ex.toFixed(1) + ',' + ey.toFixed(1);
      // the shaft is see-through (a dark edge so it still reads on gold art, a gold core at 60%): a name it has to cross stays readable through it.
      // The head and the start dot are solid - they say where it points
      svg.appendChild(mk('path', { d: path, fill: 'none', stroke: '#000', 'stroke-opacity': '.38', 'stroke-width': '6.5', 'stroke-linecap': 'round' }));
      // (a target scrolled out of its board's view: the shaft is dashed - the head marks the edge it is past, not the card drawn there)
      svg.appendChild(mk('path', Object.assign({ d: path, fill: 'none', stroke: '#f3c64a', 'stroke-opacity': '.6', 'stroke-width': '3.5', 'stroke-linecap': 'round' }, off ? { 'stroke-dasharray': '7 7' } : {})));
      let ux = ex - cx, uy = ey - cy; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
      const tx = ex + ux * 3, ty = ey + uy * 3, hx = tx - ux * 15, hy = ty - uy * 15, nx = -uy * 7.5, ny = ux * 7.5;
      svg.appendChild(mk('path', { d: 'M' + tx.toFixed(1) + ',' + ty.toFixed(1) + ' L' + (hx + nx).toFixed(1) + ',' + (hy + ny).toFixed(1) + ' L' + (hx + ux * 4).toFixed(1) + ',' + (hy + uy * 4).toFixed(1) + ' L' + (hx - nx).toFixed(1) + ',' + (hy - ny).toFixed(1) + ' z', fill: '#f3c64a', stroke: '#1c1503', 'stroke-width': '1.5', 'stroke-linejoin': 'round' }));
      svg.appendChild(mk('circle', { cx: sx.toFixed(1), cy: sy.toFixed(1), r: '4', fill: '#f3c64a', stroke: '#1c1503', 'stroke-width': '1.5' }));
    }
  }
  // drawn again every frame while the pill grows in and the cards slide to their new places (Fx, ~320-420 ms), so the arrow rides with its target
  let arrowT = 0, arrowRaf = 0;
  function arrowsSoon() {
    drawArrows(); cancelAnimationFrame(arrowT); const end = performance.now() + 480;
    const step = () => { drawArrows(); arrowT = performance.now() < end ? requestAnimationFrame(step) : 0; }; arrowT = requestAnimationFrame(step);
  }
  function arrowsFrame() { if (!arrowRaf && R) arrowRaf = requestAnimationFrame(() => { arrowRaf = 0; drawArrows(); }); }   // (scroll / resize: once a frame)
  function render() {
    const s = S.s; if (!s || !R) return;
    logEvents(s); renderLog(); renderLast();
    const loc = s.players[s.loc], opp = s.players.find((p) => p.seat !== s.loc) || s.players[1 - s.loc] || loc;
    Fx.before();
    R.root.classList.toggle('direct', directMode() && actingMe());
    const tk = s.turn + ':' + s.cur;
    if (R._tk !== tk) { if (R._tk != null && !s.over) Fx.banner(s.cur === s.loc ? 'Your turn' : (opp.ai ? "Computer's turn" : "Opponent's turn"), s.cur === s.loc ? 'me' : 'opp'); R._tk = tk; }
    // the engine counts from 0 (GameObserver::startGame sets turn = 0; nextPlayer() adds 1 at each end of turn), people count from 1
    const tt = 'Turn ' + (s.turn + 1) + '  -  ' + (PH[s.ph] || s.phn);
    if (R.turn.textContent !== tt) { R.turn.textContent = tt; if (!S.skipping) Fx.pop(R.turn, [{ opacity: .35, translate: '0 3px' }, { opacity: 1, translate: '0 0' }], 220); }
    R.who.textContent = myTurn() ? 'Your turn' : (s.cur === opp.seat ? (opp.ai ? "Computer's turn" : "Opponent's turn") : ''); R.who.className = 'who ' + (myTurn() ? 'me' : 'opp');
    if (!R.steps._b) { R.steps._b = true; for (const [id, t] of STEPS) { const i = el('i', null, t); i.dataset.ph = id; R.steps.appendChild(i); } }
    const stripPh = { 1: 2, 5: 6, 9: 8, 12: 11, 13: 11 }[s.ph] || s.ph;   // (the highlight vanished on those four steps: the strip blinked as turns went by)
    for (const i of R.steps.children) i.classList.toggle('on', +i.dataset.ph === stripPh);
    renderPlayer(R.plO, opp, true); renderPlayer(R.plM, loc, false);
    renderField(R.bfO, opp); renderField(R.bfM, loc);
    syncList(R.hand, loc.hand, loc.seat, 'h', mkHand, updHand, 'h');
    // an empty hand gives its row back to the battlefields (a sideways phone kept 36% of its height for no cards)
    R.root.classList.toggle('nohand', !loc.hand.length);
    fanHand(); revealPlayable();
    // stack. A sideways phone has no free felt between the two rows of tiles: the stack goes into the right column, under the prompt (table.css)
    { const side = !!(window.matchMedia && matchMedia('(max-height: 460px) and (orientation: landscape)').matches);
      if (side && R.mid.parentElement !== R.acts.parentElement) R.acts.parentElement.insertBefore(R.mid, R.log);
      else if (!side && R.mid.parentElement !== R.root) R.root.insertBefore(R.mid, R.bfM.parentElement); }
    renderStack(s);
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
    // "Confirm blockers" only while the block is really mine to confirm (a greyed "Confirm blockers" beside "waiting" said two things at once)
    const lab = (my ? NEXT[s.ph] : (s.ph === 7 && mine ? 'Confirm blockers' : 'Pass')) || 'Next';
    // the line while the game is not waiting on me - the same line whichever player holds priority inside the step (the auto-pass answers mine), or the
    // dock swapped two sentences every time priority went to the computer and back
    const waitLine = () => {
      const inc = opp.bf.filter((c) => c.at).length;
      if (s.stack.length && !my) return 'Waiting for ' + oppWho + ' - ' + B(top) + ' is on the stack';
      if (my && s.ph === 7) return 'Waiting for ' + oppWho + ' to declare blockers';
      // (with auto-pass off nothing is skipped: "skipping to your next decision" was untrue there - Full control says who it waits for and on what)
      if (my) return autoOn() ? 'Your turn - skipping to your next decision' : 'Waiting for ' + oppWho + (s.stack.length ? ' - ' + B(top) + ' is on the stack' : '');
      if (inCombat() && inc) return (opp.ai ? 'The computer' : 'Your opponent') + ' attacks with ' + pl(inc, 'creature') + ' - waiting for ' + (opp.ai ? 'it' : 'them');
      return (opp.ai ? "Computer's turn" : "Opponent's turn") + ' - nothing for you to do yet';   // no step name: it changed the line every step (the top bar has it)
    };
    let prompt = '', acts = [];
    if (s.tc && mine) {
      const need = s.tc.max >= 1000 ? 'any number' : (s.tc.n + ' of ' + s.tc.max), pk = pickItems().length;
      const onTable = s.stack.some((x) => x.vt || x.sel) || s.players.some((p) => p.vt || p.sel || ['bf', 'cmd', 'hand'].some((z) => (p[z] || []).some((c) => c.vt || c.sel)));
      // only cards in my own hand ringed (e.g. a "discard a card" made me choose): say where, not "a card or player"
      const stackOnly = s.stack.some((x) => x.vt || x.sel) && !s.players.some((p) => p.vt || p.sel || ['bf', 'cmd', 'hand'].some((z) => (p[z] || []).some((c) => c.vt || c.sel)));
      const lp = s.players[s.loc], handOnly = onTable && !pk && lp && lp.hand.some((c) => c.vt || c.sel) && !s.players.some((p) => p.vt || p.sel || ['bf', 'cmd'].some((z) => (p[z] || []).some((c) => c.vt || c.sel)) || (p.seat !== s.loc && (p.hand || []).some((c) => c.vt || c.sel)));
      prompt = 'Choose' + (s.tc.src ? ' for ' + B(s.tc.src) : '') + ' (' + need + '): ' + (handOnly ? 'tap a ringed card in your hand' : stackOnly ? 'tap the ringed spell on the stack' : (pk && !onTable ? 'pick from the list' : (pk ? 'tap a ringed card or player, or ' + B('Show choices') : (onTable ? 'tap a ringed card or player' : 'nothing can be chosen - tap ' + B('Done') + ' or ' + B('Cancel')))));
      // Done needs at least one choice unless the chooser takes "any number" (as before). Enabling it at 0 when "min" is 0 was tried: in a
      // Steelshaper's Gift library search the game then stood still for ~500 harness taps on Done, so "min" 0 is not taken as "Done with nothing works"
      if (pk) acts.push(['Show choices', null, '!pick']);
      acts.push(['Done', 'go pri', 'done', doneOff()]); acts.push(['Cancel', 'bad', 'cancel']);
    } else if (s.pay && mine) {
      // wagic_ui.h "pay": what = each cost's own name (ExtraCost::mCostRenderString), mana = a mana part paid by tapping lands; the cards that pay are "vt"
      const P = s.pay, VERB = { 'Discard': 'discard a card', 'Discard Random': 'discard a card at random', 'Sacrifice': 'sacrifice a permanent', 'Tap Target': 'tap a permanent', 'Untap Target': 'untap a permanent', 'Exile Target': 'exile a card', 'Move to Hand': 'return a permanent to your hand', 'Move to Library': 'put a card on your library', 'Move to Graveyard': 'put a card into your graveyard', 'Choose Cards To Tap': 'tap creatures to convoke', 'Choose Artifacts to Tap': 'tap artifacts to improvise', 'Choose Cards To Exile': 'exile cards from your graveyard (delve)', 'Choose Creature to Offer': 'sacrifice a creature to offer', 'Counters': 'remove a counter', 'Life': 'pay life' };
      const todo = (P.what || []).filter((x) => !x.ok).map((x) => VERB[x.k] || String(x.k).toLowerCase()), lp = s.players[s.loc];
      const ringed = s.players.some((p) => ['bf', 'cmd', 'hand', 'gy', 'ex'].some((z) => (p[z] || []).some((c) => c.vt)));
      const where = lp && lp.hand.some((c) => c.vt) && !s.players.some((p) => ['bf', 'cmd', 'gy', 'ex'].some((z) => (p[z] || []).some((c) => c.vt))) ? 'tap a ringed card in your hand' : 'tap a ringed card';
      // a permanent already on my battlefield asks for an ability's (or an optional trigger's, Flameblast Dragon "may pay {X}{R}") cost, not a cast
      const abil = !!P.src && lp && lp.bf.some((c) => c.n === P.src);
      prompt = (P.src ? B(P.src) + ': ' : '') + (abil ? 'for its ability, ' : 'to cast it, ') + (todo.length ? esc(todo.join(', then ')) : (P.mana ? '' : 'pay the cost')) + (P.mana ? (todo.length ? ' and ' : '') + 'pay ' + esc(P.mana.toUpperCase()) + ' (tap lands)' : '') + ' - ' + (ringed ? where : (P.mana ? 'tap your lands' : 'nothing can pay it')) + ', or ' + B('Cancel');
      acts.push(['Cancel', 'bad', 'cancel']);
    }
    else if (s.combat && mine) { prompt = 'Combat damage: assign damage / order blockers, then tap ' + B('OK'); acts.push(['OK', 'go pri', 'cok']); }
    else {
      if (s.mull && mine) acts.push(['Mulligan', null, 'mull']);
      let soft = false;
      if (s.over) prompt = s.won != null && s.won >= 0 ? (s.won === s.loc ? 'You won the game' : 'You lost the game') : 'The game is over';
      else if (!mine) prompt = waitLine();                              // not our decision: say who we are waiting for and on what
      else if (s.menu) prompt = 'Make a choice' + (s.menu.title ? ': ' + B(s.menu.title) : '');
      else if (respondOffer()) prompt = B(top) + ' is on the stack - respond or let it resolve';
      else if (s.mull) {
        // the engine also offers it in the upkeep of the second player's first turn (wagic_ui.h: turn 1, before DRAW), when no land can be played yet
        if (loc.hand.some((c) => c.k === 'l')) { prompt = 'Keep this hand? ' + (landN ? 'Play a land to keep it' : 'Tap ' + B(lab) + ' to keep it') + ', or ' + B('Mulligan') + ' for a new one'; soft = landN > 0; }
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
    // while steps pass by themselves the line stays the same for the whole run (a new sentence every 330 ms read as flicker); the top bar shows the step.
    // An empty-stack "respond?" offer is answered by autoAsk() at once: it is part of the run too (its own line flashed for ~50 ms)
    const ad = autoTick(), autoAnswer = s.ask != null && s.ask === s.loc && !s.stack.length, passed = S.passedKey === passKey(s) && performance.now() - S.passedAt < 1500;
    if (ad || autoAnswer || passed) prompt = waitLine();
    // during a run the button stays one greyed "Next" (my turn) / "Pass" (theirs): priority goes to the other player and back inside every step, and
    // the button changed label and greyed/lit 2-3 times a step ("Declare attackers", "Confirm attackers", "Continue"...)
    const hard = s.over || (mine && (s.tc || s.pay || s.combat || s.menu));
    const skipping = !hard && (!!ad || autoAnswer || passed || !mine);
    if (skipping && !s.over) acts = [[my ? 'Next' : 'Pass', 'go pri', 'n', true]];
    // a real stop right after a run shows once it has held for 160 ms: the engine passes through states that last one frame (a priority flip, an
    // offer answered at once) and each of them redrew the dock
    const now = performance.now(); if (skipping) R._skipAt = now;
    const holdMs = !skipping && !hard && R._skipAt ? 160 - (now - R._skipAt) : 0;
    S.skipping = skipping || holdMs > 0;
    const later = (ms) => { clearTimeout(R._holdT); R._holdT = setTimeout(() => { R._holdT = 0; if (S.s) onState(S.s); }, ms); };
    if (holdMs > 0) later(holdMs + 10);
    else if (passed) later(1510 - (now - S.passedAt));                     // a pass the engine dropped gives the button back (it is never greyed for good)
    // inside a run a new line shows once it has held for 120 ms (the computer's spell: "on the stack" -> "nothing to do" -> "on the stack" in 60 ms)
    if (skipping && R._wasSkip && R.prompt._p && prompt !== R.prompt._p) {
      if (R._pendP !== prompt) { R._pendP = prompt; R._pendAt = now; }
      if (now - R._pendAt < 120) { prompt = R.prompt._p; later(130 - (now - R._pendAt)); }
    } else R._pendP = null;
    R._wasSkip = skipping;
    const ak = JSON.stringify([prompt, acts]); if (holdMs <= 0 && R.acts._k !== ak) {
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
    // the halves are sized last, once every other row (the dock's prompt and buttons too) has its height for this state
    fitNames(); layoutSides(); fitNames(); fitLast();
    if (s.stack.length) fitNames(R.mid);
    fitStack();
    arrowsSoon();                                                          // (before Fx.after: the rectangles are the cards' final places, not mid-slide)
    Fx.after();
    renderPick(); renderMenu(); renderZoom(); if (S.zone) renderZone();
    for (const m of [R.pick, R.zone]) if (!m.hidden) fitNames(m);
    if (s.stack.length) fitNames(R.mid);
  }
  let raf = 0;
  function onState(st) {
    // ActionStack keeps resolved / fizzled items in mObjects until its garbage collection (ActionStack.cpp:922-926, :1335), and wagic_ui.h sends them
    // with their state "st"; only NOT_RESOLVED (-2) is really on the stack. Without this a resolved spell stayed in the stack strip and the prompt said
    // "<spell> is on the stack - let it resolve" for the rest of the turn.
    if (st && Array.isArray(st.stack) && st.stack.some((it) => it.st != null && it.st !== -2)) st = Object.assign({}, st, { stack: st.stack.filter((it) => it.st == null || it.st === -2) });
    S.s = st; if (waiter) waiter();
    if (!st) { Log.prev = null; Log.items = []; Log.casts = []; Log.turn = -1; }   // the duel ended (wagicUiReset): the next one starts a fresh log
    const active = !!st && !(window.__tblOff);
    document.body.classList.toggle('dom-table', active);
    if (!active) { if (R) closeMods(); return; }
    if (!R) build();
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; try { render(); } catch (e) { U.tblErr = String(e && e.stack || e); console.log('wagic:table render error ' + U.tblErr); } });
  }
  U.onState = onState; if (U.state) onState(U.state);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && R && (S.zoom || S.zone)) closeMods(); });
})();
