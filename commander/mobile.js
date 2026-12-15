/* commander/mobile.js - added to the self-hosted Ironsmith table (not part of the upstream build). Licence: see NOTICE.txt.
 *
 * Touch support that the upstream table lacks on a phone:
 *  - tapping a card shows it LARGE in a sheet with real text (name, type, rules) and a Play / Cast / Use button for a card you can act on.
 *    Upstream only enlarges a card on mouse hover, and a tapped hand card is drawn tilted and half off the screen.
 *  - the "Landscape Required" gate is switched off (mobile.css hides it; here it is also made inert so it cannot hold focus or
 *    announce itself as a modal). It existed only because the portrait layout was never finished; mobile.css finishes it.
 * Nothing here runs for a mouse: the sheet only opens for a touch/pen tap, so the desktop table is untouched.
 */
(function () {
  'use strict';
  if (window.__mobTeardown) window.__mobTeardown();
  var doc = document, W = window;
  var off = [];
  function on(t, ev, fn, opt) { t.addEventListener(ev, fn, opt); off.push(function () { t.removeEventListener(ev, fn, opt); }); }

  // ---- landscape gate: never block, never announce ------------------------------------------------------------------------
  function defuseGate() {
    var g = doc.querySelectorAll('.mobile-landscape-gate');
    for (var i = 0; i < g.length; i++) {
      if (!g[i].hasAttribute('inert')) { g[i].setAttribute('inert', ''); g[i].setAttribute('aria-hidden', 'true'); g[i].removeAttribute('aria-modal'); }
    }
  }
  var mo = new MutationObserver(defuseGate);
  mo.observe(doc.documentElement, { childList: true, subtree: true });
  off.push(function () { mo.disconnect(); });
  defuseGate();

  // ---- the phone top bar's phase chip says "None" in a main phase (the engine has no step there): hide that word, keep "Turn N" ----
  function phaseChip() {
    var l = doc.querySelector('.topbar-phase-chip-label'); if (!l) return;
    var none = /^\s*none\s*$/i.test(l.textContent || '');
    if (none !== l.hasAttribute('data-mob-none')) { if (none) l.setAttribute('data-mob-none', ''); else l.removeAttribute('data-mob-none'); }
  }
  // ---- another player's pending choice is mirrored into my action strip ("Waiting for Bob"): on a phone that must not take the decision sheet over my board ----
  function waitingFlag() {
    var st = doc.querySelector('.my-zone-action-strip-shell .action-strip-decision-stack'), wait = false;
    if (st && /waiting for/i.test(st.textContent || '')) {
      var act = Array.prototype.some.call(st.querySelectorAll('button'), function (b) { return !b.disabled && b.getAttribute('aria-disabled') !== 'true' && !/hide options|show options/i.test(b.textContent || '') && b.offsetParent; });
      wait = !act;
    }
    var sh = st && st.closest('.my-zone-action-strip-shell');
    if (wait && sh) { var m = /waiting for [^\n.]*?(?=hide options|show options|cancel|$)/i.exec((st.textContent || '').replace(/\s+/g, ' ')); var t = m ? m[0].trim() : 'Waiting for another player'; if (sh.getAttribute('data-mob-wait-text') !== t) sh.setAttribute('data-mob-wait-text', t); }
    var r = doc.documentElement; if (wait !== r.hasAttribute('data-mob-waiting')) { if (wait) r.setAttribute('data-mob-waiting', ''); else r.removeAttribute('data-mob-waiting'); }
  }
  var pcT = setInterval(function () { phaseChip(); waitingFlag(); fitAllScenes(); }, 400); off.push(function () { clearInterval(pcT); });

  // ---- permanent names: the battlefield is a scaled 3D scene, so a computed 10px label is drawn ~5px. Counter-scale it to 12px on screen ----
  function fitSceneText(row) {
    var k = parseFloat(row.getAttribute("data-scene-scale")); if (!(k > 0)) return;
    var sc = row.querySelector(".battlefield-scene"), z = laneZoom(row);
    if (sc) { var m = /^matrix\(([^,]+),/.exec(getComputedStyle(sc).transform || ""); if (m) z = (parseFloat(m[1]) || 1) * laneZoom(row); }   // (times the lane's zoom, phone landscape)
    // (on a phone mobile.css also draws each card larger around its centre; its name rule divides this size by that card scale itself)
    var px = Math.min(40, 12 / Math.max(0.05, k * z)).toFixed(2) + "px";
    if (row.style.getPropertyValue("--mob-bf-text") !== px) row.style.setProperty("--mob-bf-text", px);
  }
  // On a phone mobile.css draws each card larger (--mob-cs). Fit the whole scene, grown cards included, into the row's width so no column is off
  // the screen: the engine's scene is never narrower than six columns and gets wider than the row when a board needs more.
  // The growth is for the engine's small phone tiles (about 44px): a card is grown only up to about 70px wide, so a board of one or two cards,
  // which the engine already draws large, is not doubled (and its name stays at 12px).
  function cardScale(row) {
    var panel = row.closest(".battlefield-panel"); if (!panel) return;
    var base = parseFloat(getComputedStyle(panel).getPropertyValue("--mob-cs")), lbase = parseFloat(getComputedStyle(panel).getPropertyValue("--mob-ls"));
    if (!(base > 1)) { row.style.removeProperty("--mob-cs"); row.style.removeProperty("--mob-ls"); return; }
    var cw = parseFloat(getComputedStyle(row).getPropertyValue("--bf-card-width")) || 44;
    var cs = Math.min(base, Math.max(1, 70 / cw)), ls = cs > 1 ? Math.min(lbase || 1, cs) : 1;
    if (row.style.getPropertyValue("--mob-cs") !== cs.toFixed(3)) row.style.setProperty("--mob-cs", cs.toFixed(3));
    if (row.style.getPropertyValue("--mob-ls") !== ls.toFixed(3)) row.style.setProperty("--mob-ls", ls.toFixed(3));
  }
  function fitSceneWidth(row) {
    cardScale(row);
    var cs = parseFloat(getComputedStyle(row).getPropertyValue("--mob-cs"));
    if (!(cs >= 1)) return;
    var sc = row.querySelector(".battlefield-scene"); if (!sc) return;
    var cw = parseFloat(getComputedStyle(row).getPropertyValue("--bf-card-width")) || 44;
    var need = sc.offsetWidth + (cs - 1) * cw + 6, have = row.clientWidth;
    var fit = need > 0 && have > 0 ? Math.min(1, have / need).toFixed(3) : "1";
    if (row.style.getPropertyValue("--mob-fit") !== fit) row.style.setProperty("--mob-fit", fit);
  }
  // The scene clips what crosses its own edge, so a grown card in the first or last column is moved inwards just enough (--mob-dx, in the card's
  // own px, read by the "translate" rules in mobile.css)
  function keepCardsInside(row) {
    var sc = row.querySelector(".battlefield-scene"); if (!sc) return;
    if (!(parseFloat(getComputedStyle(row).getPropertyValue("--mob-cs")) > 1)) {
      var st = sc.querySelectorAll(".game-card"); for (var j = 0; j < st.length; j++) st[j].style.removeProperty("--mob-dx"); return;
    }
    var k = parseFloat(row.getAttribute("data-scene-scale")) || 1, fit = parseFloat(row.style.getPropertyValue("--mob-fit")) || 1, f = k * fit * laneZoom(row);
    var s = sc.getBoundingClientRect(), cards = sc.querySelectorAll(".game-card");
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i], r = c.getBoundingClientRect(); if (!r.width) continue;
      var dx = parseFloat(c.style.getPropertyValue("--mob-dx")) || 0, bl = r.left - dx * f, br = r.right - dx * f;
      var shift = Math.max(0, s.left + 2 - bl) - Math.max(0, br - (s.right - 2)), nd = Math.round(shift / f) + "px";
      if ((c.style.getPropertyValue("--mob-dx") || "0px") !== nd) c.style.setProperty("--mob-dx", nd);
    }
  }
  // Phone landscape: the engine sizes each battlefield lane for its own peeking hand (a 57px land lane + an 83px creature lane in what mobile.css
  // makes a 108px band), so one player's creatures were drawn over the other's. mobile.css sets the rows to fit the band; each lane is drawn at its
  // row's height with CSS zoom (row height / the lane's own inline height, never above 1). The name counter-scale and the edge nudge include it.
  var LAND = W.matchMedia ? W.matchMedia("(max-width: 1023px) and (max-height: 540px) and (orientation: landscape)") : null;
  function fitLanes() {
    var ls = doc.querySelectorAll(".mobile-mtga-battlefield-band .mobile-mtga-battlefield-lane");
    for (var i = 0; i < ls.length; i++) {
      var l = ls[i], z = "";
      if (LAND && LAND.matches) {
        var h = parseFloat(l.style.height), row = l.parentElement, rh = row ? row.clientHeight : 0;
        if (h > 0 && rh > 0 && rh < h - 0.5) z = (rh / h).toFixed(4);
      }
      if (l.style.zoom !== z) l.style.zoom = z;
    }
  }
  function laneZoom(el) { var l = el.closest(".mobile-mtga-battlefield-lane"); var z = l ? parseFloat(l.style.zoom) : NaN; return z > 0 ? z : 1; }
  function fitAllScenes() { fitLanes(); var r = doc.querySelectorAll("[data-scene-scale]"); for (var i = 0; i < r.length; i++) { fitSceneWidth(r[i]); fitSceneText(r[i]); keepCardsInside(r[i]); } }
  on(W, "ironsmith:battlefield-layout-fitted", function () { requestAnimationFrame(fitAllScenes); });
  on(W, "resize", function () { requestAnimationFrame(fitAllScenes); });
  var fitQueued = false;
  var mo2 = new MutationObserver(function () { if (fitQueued) return; fitQueued = true; requestAnimationFrame(function () { fitQueued = false; fitAllScenes(); }); });
  mo2.observe(doc.documentElement, { attributes: true, attributeFilter: ["data-scene-scale"], subtree: true, childList: true });
  off.push(function () { mo2.disconnect(); });
  fitAllScenes();

  // ---- the card sheet -----------------------------------------------------------------------------------------------------
  var sheet = null, lastDown = null, passNext = false, openedAt = 0;
  var SKIP = /\b(target-legal|attack-candidate|blocker-candidate|attack-selected|action-link|selectable-target|decision-option)\b/;

  on(doc, 'pointerdown', function (e) { lastDown = { x: e.clientX, y: e.clientY, type: e.pointerType, t: Date.now() }; }, true);

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // {T} {R} {2} {W/U} -> small round symbols with a plain-text label
  function sym(text) {
    return esc(text).replace(/\{([^}]+)\}/g, function (_, s) {
      var k = s.replace(/\//g, '').toUpperCase();
      var cls = /^[WUBRGC]$/.test(k) ? 'c' + k : k === 'T' ? 'cT' : /^\d+$|^X$/.test(k) ? 'cN' : 'cH';
      return '<span class="mob-sym ' + cls + '" aria-label="' + (k === 'T' ? 'tap' : s) + '">' + (k === 'T' ? '↷' : s.replace(/\//g, '')) + '</span>';
    });
  }
  function describe(card) {
    var cv = card.querySelector('canvas[aria-label]');
    var label = cv ? cv.getAttribute('aria-label') : '';
    var name = (card.getAttribute('aria-label') || '').replace(/,\s*(playable|tapped|untapped|selected)\b.*$/i, '');
    var type = '', rules = '';
    if (label) {
      var i = label.indexOf(': ');
      if (i > 0) { name = label.slice(0, i); label = label.slice(i + 2); }
      var j = label.search(/\.\s|\.$|\n/);
      if (j >= 0) { type = label.slice(0, j); rules = label.slice(j + 1).replace(/^\s+/, ''); } else type = label;
    }
    return { name: name, type: type, rules: rules };
  }
  function isHand(card) {
    return !!card.closest('.mobile-hand-rail-list, [class*="hand"]') || /(^|\s)hand-card(\s|$)/.test(card.className || '');
  }
  function canAct(card) {
    return /,\s*playable\b/i.test(card.getAttribute('aria-label') || '') || /card-action-available/.test(card.className || '');
  }
  function closeSheet() {
    if (!sheet) return;
    sheet.remove(); sheet = null;
    doc.documentElement.classList.remove('mob-sheet-open');
  }
  function openSheet(card) {
    closeSheet();
    var d = describe(card), src = card.querySelector('canvas');
    var hand = isHand(card), act = canAct(card);
    var el = doc.createElement('div');
    el.className = 'mob-sheet'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Card: ' + d.name);
    var rulesHtml = d.rules ? d.rules.split(/\n+/).map(function (p) { return '<p>' + sym(p) + '</p>'; }).join('') : '<p class="mob-none">No rules text.</p>';
    el.innerHTML =
      '<div class="mob-sheet-panel">' +
        '<div class="mob-sheet-art"></div>' +
        '<div class="mob-sheet-info">' +
          '<h2 class="mob-sheet-name">' + esc(d.name) + '</h2>' +
          (d.type ? '<div class="mob-sheet-type">' + esc(d.type) + '</div>' : '') +
          '<div class="mob-sheet-rules">' + rulesHtml + '</div>' +
          '<div class="mob-sheet-buttons">' +
            (act ? '<button type="button" class="mob-btn mob-btn-go">' + (hand ? 'Play / cast' : 'Use') + '</button>' : '') +
            '<button type="button" class="mob-btn mob-btn-close">Close</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    var holder = el.querySelector('.mob-sheet-art');
    if (src && src.width > 8) {
      var c = doc.createElement('canvas'); c.width = src.width; c.height = src.height; c.setAttribute('role', 'img'); c.setAttribute('aria-label', d.name);
      try { c.getContext('2d').drawImage(src, 0, 0); } catch (_) { /* a tainted source cannot be read back, but drawing it is allowed */ }
      holder.appendChild(c);
    } else holder.classList.add('mob-noart');
    on(el, 'click', function (e) {
      // the click that ends the very tap which opened the sheet lands on the sheet (it is under the finger by then): not a dismissal
      if (Date.now() - openedAt < 500) return;
      if (e.target === el) { closeSheet(); return; }
      var b = e.target.closest && e.target.closest('button');
      if (!b) return;
      if (b.classList.contains('mob-btn-close')) closeSheet();
      else if (b.classList.contains('mob-btn-go')) {
        closeSheet();
        // the table plays a hand card on double-click and opens an ability menu on click; send the same events it listens for
        setTimeout(function () {
          if (!card.isConnected) return;
          passNext = true;
          if (hand) { card.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })); card.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2 })); }
          else card.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
          passNext = false;
        }, 60);
      }
    });
    doc.body.appendChild(el); sheet = el; openedAt = Date.now();
    doc.documentElement.classList.add('mob-sheet-open');
    var cl = el.querySelector('.mob-btn-close'); if (cl) cl.focus({ preventScroll: true });
  }

  on(doc, 'keydown', function (e) { if (e.key === 'Escape' && sheet) { closeSheet(); e.stopPropagation(); } }, true);

  // A tap is a touch/pen pointerup close to its pointerdown, in time and place. Click is not used: the hand fan swallows it.
  on(doc, 'pointerup', function (e) {
    if (passNext || sheet) return;
    var d = lastDown; lastDown = null;
    if (!d || d.type === 'mouse' || e.pointerType === 'mouse') return;                    // desktop: leave it alone
    if (Date.now() - d.t > 600 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return;   // a drag or a long press, not a tap
    var t = e.target; if (!(t instanceof Element)) return;
    var card = t.closest('.game-card');
    if (!card || card.closest('.mob-sheet, .floating-card-preview')) return;
    if (!isHand(card) && SKIP.test(card.className || '')) return;               // targeting / combat: the tap belongs to the game
    openSheet(card);
  }, true);

  W.__mobTeardown = function () { closeSheet(); off.forEach(function (f) { f(); }); off = []; W.__mobTeardown = null; };
})();
