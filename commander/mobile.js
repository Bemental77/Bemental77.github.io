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

  // ---- permanent names: the battlefield is a scaled 3D scene, so a computed 10px label is drawn ~5px. Counter-scale it to 12px on screen ----
  function fitSceneText(row) {
    var k = parseFloat(row.getAttribute("data-scene-scale")); if (!(k > 0)) return;
    var sc = row.querySelector(".battlefield-scene"), z = 1;
    if (sc) { var m = /^matrix\(([^,]+),/.exec(getComputedStyle(sc).transform || ""); if (m) z = parseFloat(m[1]) || 1; }
    var px = Math.min(40, 12 / Math.max(0.05, k * z)).toFixed(2) + "px";
    if (row.style.getPropertyValue("--mob-bf-text") !== px) row.style.setProperty("--mob-bf-text", px);
  }
  function fitAllScenes() { var r = doc.querySelectorAll("[data-scene-scale]"); for (var i = 0; i < r.length; i++) fitSceneText(r[i]); }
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
