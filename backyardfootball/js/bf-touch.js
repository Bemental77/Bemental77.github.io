'use strict';
// Backyard Football: TOUCH CONTROLS for the real game (ScummVM WebAssembly), and the CONTROLS sheet.
// The real game is a point-and-click game: its cutscenes and dialog are skipped with Escape and its own menu (save / load / options / quit) opens with F5. A phone has
// neither key, so this adds a bar of big buttons (44 px and more) that send them, plus a way to right click and click, a legend, and a Controls sheet with every control.
//   SKIP       Escape (press and hold = repeats, to skip a chain of cutscenes and dialog)        MENU    F5: the game's own menu
//   RIGHT      arms a right click: the NEXT tap is a right click (the same as holding a finger down, or touching with a second finger)
//   CLICK      a left click where the pointer is now (advances a dialog without moving the pointer)       ?     the Controls sheet
// Tapping the black area beside the picture also clicks where the pointer is (tap anywhere to advance); tapping the picture clicks at that point (bf.js).
// Shown on touch devices (pointer: coarse), after the first touch, or with ?touch=1; ?touch=0 hides it. Desktop keys added here: F1 = Controls sheet, F10 = the game's menu.
//   BFTouch.show() / hide() / sheet(open) / state
(function (root) {
  const $ = id => document.getElementById(id), qs = new URLSearchParams(location.search);
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
  let legendEl = null, legendT = null; // (declared here: stage() reads legendEl when update() first runs in mount())
  const st = { shown: false, collapsed: false, touchSeen: false, mode: '', skipSent: 0, menuSent: 0, clickSent: 0, legendAt: 0, sheetOpen: false };
  try { st.collapsed = localStorage.getItem('bf_tc_collapsed') === '1'; } catch (e) {}
  // HIDE ALL: one switch hides the top bar (menu, volume, saves, reload, full) AND the touch buttons, so nothing is in the way of the picture; a small BAR tab brings them back.
  // On a phone the bars start hidden the first time a game starts (until the player has chosen); the choice is kept.
  let uiOff = false, uiPref = null; try { uiPref = localStorage.getItem('bf_ui_off'); } catch (e) {} uiOff = uiPref === '1';
  const setUiOff = v => { uiOff = !!v; try { localStorage.setItem('bf_ui_off', uiOff ? '1' : '0'); } catch (e) {} uiPref = uiOff ? '1' : '0'; if (!uiOff) { st.collapsed = false; try { localStorage.setItem('bf_tc_collapsed', '0'); } catch (e) {} } update(); back(); };
  const cv = $('canvas'), gate = $('gate');
  const B = () => root.bf;
  const coarse = () => { try { return matchMedia('(pointer:coarse)').matches; } catch (e) { return false; } };
  const enabled = () => qs.get('touch') === '0' ? false : (qs.get('touch') === '1' || coarse() || st.touchSeen || (navigator.maxTouchPoints > 0 && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)));
  const running = () => gate && gate.style.display === 'none';

  // ---- the keys the buttons send (synthetic, the same path the gamepad uses in bf.js)
  const pressKey = async (k, code, kc, hold) => { try { B().key('keydown', k, code, kc); await new Promise(r => setTimeout(r, hold || 50)); B().key('keyup', k, code, kc); } catch (e) {} };
  const sendEsc = () => { st.skipSent++; return pressKey('Escape', 'Escape', 27, 40); };
  const sendMenu = () => { st.menuSent++; return pressKey('F5', 'F5', 116, 60); };
  const sendClick = () => { st.clickSent++; try { B().fire('mousedown', 0); setTimeout(() => B().fire('mouseup', 0), 90); } catch (e) {} };
  const back = () => { try { if (running()) cv.focus(); } catch (e) {} };

  // ---- the bar
  const L = el('div', 'tc l'), R = el('div', 'tc r'), tcShow = el('button', 'tc-show', 'CONTROLS'); tcShow.type = 'button'; tcShow.hidden = true; tcShow.setAttribute('aria-label', 'Show the touch controls');
  L.id = 'tcL'; R.id = 'tcR'; tcShow.id = 'tcShow'; L.hidden = R.hidden = true;
  L.setAttribute('role', 'group'); L.setAttribute('aria-label', 'Touch controls: skip and menu'); R.setAttribute('role', 'group'); R.setAttribute('aria-label', 'Touch controls: clicks and help');
  function mk(id, main, sub, title) { const b = el('button', 'tc-b'); b.type = 'button'; b.id = id; b.title = title; b.setAttribute('aria-label', title); b.append(el('b', '', main), el('small', '', sub)); return b; }
  const bSkip = mk('tcSkip', 'SKIP', 'Esc', 'Skip the cutscene or dialog (Escape). Hold to keep skipping.'), bMenu = mk('tcMenu', 'MENU', 'F5', 'The game menu: save, load, options, quit (F5)');
  const bRight = mk('tcRight', 'RIGHT', 'right-click', 'Right click: the next tap is a right click'), bClick = mk('tcClick', 'CLICK', 'at pointer', 'Left click where the pointer is (advances a dialog)');
  const bHelp = mk('tcHelp', '?', 'controls', 'Show all the controls'), bHide = mk('tcHide', 'HIDE', 'all', 'Hide all the buttons and the volume (the BAR tab brings them back)');
  bRight.setAttribute('aria-pressed', 'false'); bRight.classList.add('toggle');
  L.append(bSkip, bMenu); R.append(bRight, bClick, bHelp, bHide);

  // SKIP: pointerdown = at once (no 300 ms tap delay); held = repeats
  let rep = null;
  const stopRep = () => { clearInterval(rep); rep = null; bSkip.classList.remove('down'); };
  bSkip.addEventListener('pointerdown', e => { e.preventDefault(); bSkip.classList.add('down'); sendEsc(); clearInterval(rep); rep = setInterval(sendEsc, 260); try { bSkip.setPointerCapture(e.pointerId); } catch (x) {} });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) bSkip.addEventListener(t, () => { stopRep(); back(); });
  bSkip.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); sendEsc(); } });
  bMenu.addEventListener('pointerdown', e => { e.preventDefault(); sendMenu(); back(); });
  bMenu.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); sendMenu(); } });
  bClick.addEventListener('pointerdown', e => { e.preventDefault(); sendClick(); back(); });
  bClick.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); sendClick(); } });
  function paintArm() { const on = !!(B() && B().armRight); bRight.classList.toggle('on', on); bRight.setAttribute('aria-pressed', on ? 'true' : 'false'); bRight.querySelector('small').textContent = on ? 'NEXT TAP' : 'right-click'; bRight.querySelector('b').textContent = on ? 'NEXT TAP' : 'RIGHT'; }
  bRight.addEventListener('click', () => { B().armRight = !B().armRight; paintArm(); back(); });
  const hookArm = () => { if (B()) B().onArm = paintArm; };
  bHelp.addEventListener('click', () => sheet(true));
  bHide.addEventListener('click', () => setUiOff(true));
  tcShow.addEventListener('click', () => { st.collapsed = false; try { localStorage.setItem('bf_tc_collapsed', '0'); } catch (e) {} update(); back(); });

  // ---- placement: in the black side areas when there are any (a phone in landscape), else a row over the bottom corners of the picture
  function place() {
    const r = cv.getBoundingClientRect(), vv = root.visualViewport, vw = vv ? vv.width : innerWidth, lw = r.left, rw = vw - r.right, side = lw >= 84 && rw >= 84;
    st.mode = side ? 'side' : 'over';
    for (const [c, w] of [[L, lw], [R, rw]]) { c.classList.toggle('side', side); c.classList.toggle('over', !side); c.style.width = side ? Math.floor(w) + 'px' : ''; }
    tcShow.classList.toggle('side', side);
    // over the picture: when the left group (SKIP, MENU) and the right group (RIGHT, CLICK, ?, HIDE) do not fit side by side across the screen (a phone held upright, 390 px),
    // the right group goes on a second row above the left one, so no button sits on top of another (MENU used to be half hidden behind RIGHT)
    let stack = false, rows = 0;
    const grp = c => { let w = 0, n = 0; for (const b of c.children) { w += b.offsetWidth; n++; } return w + 8 * Math.max(0, n - 1); };
    if (!side) {
      const lh = L.offsetHeight || 56;
      stack = grp(L) + grp(R) + 8 + 12 + 16 > vw;
      R.style.setProperty('--tcl', lh + 'px'); rows = stack ? lh + 6 + (R.offsetHeight || lh) : lh;
    }
    R.classList.toggle('stack', stack); document.documentElement.style.setProperty('--tcrows', (rows || 56) + 'px');
  }
  // the picture's rectangle for the CSS (status bar, toast, notices stay inside it, never over the black side columns)
  function stage() { const r = cv.getBoundingClientRect(), de0 = document.documentElement, de = de0.style; de.setProperty('--sx', Math.round(r.left) + 'px'); de.setProperty('--sw', Math.round(r.width) + 'px'); de.setProperty('--sh', Math.round(r.height) + 'px'); const si = document.querySelector('.si'); de.setProperty('--sib', si && !si.hidden ? Math.ceil(si.offsetHeight) + 6 + 'px' : '0px');
    // the notices under the top bar stack in ONE column (debug chip, then the rotate hint, then the legend), each below the one before, so none covers another or a button;
    // on a landscape phone the chip sits in the black column at the left (its own place) and does not push the others down
    const ui = $('ui'), ch = $('bfdbgStat'), rt = $('rotate'), ub = ui ? ui.getBoundingClientRect() : null, side = de0.classList.contains('ui-side');
    let y = (ub && ub.height ? Math.ceil(ub.bottom) : 0) + 6;
    if (ch && !ch.hidden) { // desktop with the bar on ONE row: the chip shares that row at the left (left of the bar, never over it); else it gets its own row under the bar
      const phone = de0.classList.contains('ui-phone'), inRow = !phone && ub && ub.height > 0 && ub.height < 70 && ub.left > 140;
      de.setProperty('--chiptop', (inRow ? 6 : y) + 'px'); de.setProperty('--chipmax', (inRow ? Math.floor(ub.left - 12) : Math.floor((root.innerWidth || 600) - 12)) + 'px'); if (!side && !inRow) y += Math.ceil(ch.offsetHeight) + 6; }
    if (rt && !rt.hidden) { de.setProperty('--rottop', y + 'px'); y += Math.ceil(rt.offsetHeight) + 6; }
    const ts = $('toast'), siOn = !!(si && !si.hidden), tsOn = !!(ts && !ts.hidden);
    if (ts) { ts.classList.toggle('toast-top', siOn); if (siOn) de.setProperty('--toasttop', (side ? 6 : y) + 'px'); } // toast and sign-in bar both showing: the toast goes to the top of the picture (a 364 px tall phone has no room for both at the bottom)
    if (legendEl && !legendEl.hidden) { if (siOn || tsOn) legendHide(); else legendEl.style.top = y + 'px'; } } // the legend gives way to a sign-in bar or a toast
  function update() {
    stage();
    const on = enabled() && running(); st.shown = on && !st.collapsed;
    if (on && !st.wasOn && uiPref === null && coarse()) { uiOff = true; } st.wasOn = on; // first game start on a phone: bars hidden
    if (uiOff) st.shown = false;
    L.hidden = R.hidden = !st.shown; tcShow.hidden = !(on && st.collapsed && !uiOff);
    const ub = $('uiShow'); if (ub) ub.hidden = !uiOff;
    document.documentElement.classList.toggle('ui-off', uiOff);
    if (on) place();
    { const lwid = on ? Math.floor(cv.getBoundingClientRect().left) : 0, side = on && lwid >= 150 && coarse(); document.documentElement.classList.toggle('ui-side', side); if (side) document.documentElement.style.setProperty('--sidew', lwid + 'px'); } // a phone in landscape: the top bar is moved into the black area at the left of the picture, so it never covers the field
    document.documentElement.classList.toggle('bf-run', running()); document.documentElement.classList.toggle('tc-on', st.shown); document.documentElement.classList.toggle('tc-over', st.shown && st.mode === 'over');
  }
  const mount = () => { document.body.append(L, R, tcShow); hookArm(); const hb = $('uiHide'), sb = $('uiShow'); if (hb) hb.addEventListener('click', () => setUiOff(true)); if (sb) sb.addEventListener('click', () => setUiOff(false)); update(); };
  if (document.body) mount(); else addEventListener('DOMContentLoaded', mount);
  addEventListener('resize', update); if (root.visualViewport) root.visualViewport.addEventListener('resize', update); addEventListener('orientationchange', () => setTimeout(update, 250));
  addEventListener('touchstart', () => { if (!st.touchSeen) { st.touchSeen = true; update(); } }, { passive: true, capture: true });
  let wasRunning = false;
  setInterval(() => { const r = running(); if (r !== wasRunning) { wasRunning = r; if (r) { legend(); } else legendHide(); } update(); if (B() && !B().onArm) hookArm(); }, 400);

  // ---- desktop (mouse): while a game runs the top bar (menu, volume, saves, reload) fades out after 3 s without the mouse moving, so it never sits on the picture; any mouse move / key / tap brings it back.
  // Never while the mouse is over the bar, a bar control has the keyboard focus, or a panel is open. A phone keeps the HIDE / BAR tab behaviour above.
  let idleT = 0; const fine = () => { try { return matchMedia('(hover:hover) and (pointer:fine)').matches; } catch (e) { return false; } };
  const wake = () => { const r = document.documentElement; if (r.classList.contains('ui-idle')) r.classList.remove('ui-idle'); clearTimeout(idleT); if (!fine() || !running()) return;
    idleT = setTimeout(() => { const ui = $('ui'), p = $('panel'); if (!ui || uiOff) return; if ((ui.matches && ui.matches(':hover')) || ui.contains(document.activeElement) && document.activeElement !== document.body && document.activeElement !== cv || (p && !p.hidden) || (sh && !sh.hidden)) return wake(); r.classList.add('ui-idle'); }, 3000); };
  for (const t of ['mousemove', 'keydown', 'pointerdown', 'touchstart']) addEventListener(t, wake, { passive: true, capture: true });
  setInterval(() => { if (running() && !idleT) wake(); }, 1000);

  // ---- the legend: shown for a few seconds when the game starts (tap it to close)
  function legend() {
    if (!enabled()) return; if (!legendEl) { legendEl = el('div', 'tc-legend'); legendEl.setAttribute('role', 'note'); legendEl.addEventListener('pointerdown', legendHide); document.body.append(legendEl); }
    legendEl.replaceChildren(); const l = (...p) => { const d = el('div'); for (let i = 0; i < p.length; i += 2) d.append(el('b', '', p[i]), document.createTextNode(' ' + p[i + 1] + (i + 2 < p.length ? '   ' : ''))); legendEl.append(d); };
    l('Tap', 'clicks', 'Drag', 'moves the pointer');
    l('SKIP', 'skips', 'MENU', 'game menu');
    legendEl.hidden = false; // under the top button bar, and under the "rotate your phone" hint when that is showing
    stage();
    st.legendAt = Date.now(); clearTimeout(legendT); legendT = setTimeout(legendHide, 9000);
  }
  function legendHide() { if (legendEl) legendEl.hidden = true; clearTimeout(legendT); }

  // ---- the Controls sheet
  let sh = null;
  function buildSheet() {
    sh = el('div', 'panel tcsheet'); sh.id = 'ctlSheet'; sh.hidden = true; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true'); sh.setAttribute('aria-label', 'Controls');
    const box = el('div', 'pbox'), head = el('div', 'ptabs'); head.append(el('b', 'sh-h', 'Controls'), Object.assign(el('button', 'ptab x', 'Close'), { type: 'button', id: 'ctlClose' }));
    box.append(head);
    const sec = (t, rows) => { box.append(el('h3', 'sh-s', t)); const g = el('div', 'sh-g'); for (const [k, v] of rows) { g.append(el('div', 'sh-k', k), el('div', 'sh-v', v)); } box.append(g); };
    sec('Touch (phone or tablet)', [
      ['Tap', 'Left click where you tap (press buttons, pick things, advance dialog).'],
      ['Drag', 'Moves the pointer without clicking (hover, drag-and-drop).'],
      ['Hold 0.5 s, or a 2nd finger', 'Right click.'],
      ['RIGHT button', 'The very next tap is a right click (then it switches off).'],
      ['CLICK button', 'A left click where the pointer already is (advances a dialog).'],
      ['Tap the black side area', 'Also a click where the pointer is: tap anywhere to advance.'],
      ['SKIP button', 'Escape: skips the cutscene or dialog. Hold it to keep skipping.'],
      ['MENU button', 'F5: the game\'s own menu (save, load, options, quit).'],
      ['HIDE button', 'Hides every button and the volume so nothing is over the picture. The small BAR tab (top right) brings them back.'],
    ]);
    sec('Mouse', [['Click', 'Left click.'], ['Right click', 'Right click.']]);
    sec('Keyboard', [
      ['Arrows or W A S D', 'Move the pointer (hold to speed up).'], ['Enter or Space', 'Left click.'], ['X or Q', 'Right click.'],
      ['Esc', 'Skip the cutscene or dialog.'], ['F10', 'The game\'s menu (save, load, options, quit). F5 refreshes the page.'], ['M', 'Mute.'], ['F', 'Fullscreen.'],
      ['K', 'Send arrows, Enter and Space straight to the game (K again for the pointer keys).'], ['F1', 'This sheet.'], ['Letters, digits, Backspace', 'Typing names and passwords in the game.'],
    ]);
    sec('Gamepad', [['Stick or D-pad', 'Move the pointer.'], ['A', 'Left click.'], ['B', 'Right click.'], ['X', 'Enter.'], ['Start', 'The game\'s menu.'], ['Back / Select', 'Escape (skip).']]);
    sec('Sound', [['Volume slider and speaker (top right)', 'Volume and mute. The same volume is used in Backyard Kids Smash.']]);
    sec('Online sign-in', [['Automatic', 'Online games sign in to the game for you with the coach name and password of your profile; the status shows at the bottom left. "I will sign in myself" stops it and shows what to type.']]);
    sh.append(box); document.body.append(sh);
    sh.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') sheet(false); }); sh.addEventListener('keyup', e => e.stopPropagation());
    sh.addEventListener('pointerdown', e => { if (e.target === sh) sheet(false); });
    box.querySelector('#ctlClose').addEventListener('click', () => sheet(false));
  }
  function sheet(open) {
    if (!sh) buildSheet(); st.sheetOpen = open === undefined ? sh.hidden : !!open; sh.hidden = !st.sheetOpen;
    if (st.sheetOpen) { try { sh.querySelector('#ctlClose').focus(); } catch (e) {} } else back();
  }
  // gate button (before the game starts)
  function gateButton() {
    const g = $('gate'); if (!g || $('gateCtl')) return; const b = el('button', 'lbtn2', 'Controls'); b.id = 'gateCtl'; b.type = 'button'; b.addEventListener('click', () => sheet(true));
    const anchor = $('gateSaves'); if (anchor && anchor.parentNode) anchor.parentNode.append(b); else g.append(b);
  }
  if (document.body) gateButton(); else addEventListener('DOMContentLoaded', gateButton);
  addEventListener('keydown', e => {
    if (e.key === 'F1') { if (e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); sheet(); } return; }
    if (e.key === 'F10' && e.isTrusted && running()) { e.preventDefault(); e.stopImmediatePropagation(); sendMenu(); }
  }, true);

  // ---- phone: the Tools button opens / closes the sheet that holds the top-bar buttons (Hide, Menu, volume, Saves, Start screen, Debug log, Reload, FULL)
  const uiMore = $('uiMore'), uiBox = $('ui'), de = document.documentElement, isOpen = () => de.classList.contains('ui-open');
  function toolsOpen(v) { const on = (v === undefined ? !isOpen() : !!v) && de.classList.contains('ui-phone'); de.classList.toggle('ui-open', on); if (uiMore) { uiMore.textContent = on ? 'Close' : 'Tools'; uiMore.setAttribute('aria-expanded', String(on)); } if (!on) back(); }
  if (uiMore) uiMore.addEventListener('click', () => toolsOpen());
  if (uiBox) uiBox.addEventListener('click', e => { if (!isOpen()) return; const b = e.target.closest && e.target.closest('button,a'); if (b && b !== uiMore && !b.closest('.vol')) toolsOpen(false); }); // a sheet button closes the sheet (not the volume controls)
  addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen()) { e.preventDefault(); e.stopImmediatePropagation(); toolsOpen(false); } }, true);
  // the 'turn your phone sideways' hint: OK is remembered (until the browser data is cleared), so it never comes back
  { const rx = $('rotx'); if (rx) rx.addEventListener('click', () => { try { localStorage.setItem('bf_rot_off', '1'); } catch (e) {} }); try { if (localStorage.getItem('bf_rot_off') === '1' && B()) { B().rotDismissed = true; dispatchEvent(new Event('resize')); } } catch (e) {} }
  try { new ResizeObserver(() => stage()).observe(cv); } catch (e) {}

  // ---- pixel snap: a bitmap glyph must START on a whole device pixel. A centred label starts on a half pixel when (box width - text width) is odd, and every 1-px stem then paints as two
  // grey columns (measured on the desktop start screen: 70% of the ink pixels of the small captions were mid-grey). The page measures each text run and nudges its element by the missing
  // fraction with the 'translate' property (composes with any transform); k device pixels per ISO pixel (--u) and line heights in whole ISO pixels keep everything after the start on the grid.
  const snapped = new Set(); let snapT = 0, snapBusy = false;
  function snapText() {
    if (snapBusy || !document.body) return; snapBusy = true;
    try {
      const d = root.devicePixelRatio || 1, els = new Map(), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeValue.trim() && n.parentElement && !/^(SCRIPT|STYLE|CANVAS|TEXTAREA|OPTION)$/.test(n.parentElement.tagName) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
      for (const e of snapped) e.style.translate = ''; snapped.clear();
      for (let n = w.nextNode(); n; n = w.nextNode()) { const e = n.parentElement; if (els.has(e)) continue; els.set(e, n); }
      const rng = document.createRange(), todo = [];
      for (const [e, n] of els) { rng.selectNodeContents(n); const r = rng.getClientRects()[0]; if (!r || !r.width) continue; const dx = Math.round(r.left * d) / d - r.left, dy = Math.round(r.top * d) / d - r.top; if (Math.abs(dx) > 0.004 || Math.abs(dy) > 0.004) todo.push([e, dx, dy]); }
      for (const [e, dx, dy] of todo) { e.style.translate = dx.toFixed(4) + 'px ' + dy.toFixed(4) + 'px'; snapped.add(e); }
    } catch (e) {} snapBusy = false;
  }
  const snapSoon = () => { clearTimeout(snapT); snapT = setTimeout(snapText, 120); };
  addEventListener('resize', snapSoon); setInterval(snapSoon, 1500);
  try { new MutationObserver(snapSoon).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class'] }); } catch (e) {}
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(snapSoon); snapSoon();

  root.BFTouch = { state: st, show() { st.collapsed = false; st.touchSeen = true; update(); }, hide() { setUiOff(true); }, showAll() { setUiOff(false); }, get uiOff() { return uiOff; }, tools: toolsOpen, stage, snap: snapText, sheet, legend, update, sendEsc, sendMenu, sendClick };
})(window);
