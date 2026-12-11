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
  function paintArm() { const on = !!(B() && B().armRight); bRight.classList.toggle('on', on); bRight.setAttribute('aria-pressed', on ? 'true' : 'false'); bRight.querySelector('small').textContent = on ? 'NEXT TAP' : 'right-click'; }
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
  function update() {
    const on = enabled() && running(); st.shown = on && !st.collapsed;
    if (on && !st.wasOn && uiPref === null && coarse()) { uiOff = true; } st.wasOn = on; // first game start on a phone: bars hidden
    if (uiOff) st.shown = false;
    L.hidden = R.hidden = !st.shown; tcShow.hidden = !(on && st.collapsed && !uiOff);
    const ub = $('uiShow'); if (ub) ub.hidden = !uiOff;
    document.documentElement.classList.toggle('ui-off', uiOff);
    if (on) place();
    { const lwid = on ? Math.floor(cv.getBoundingClientRect().left) : 0, side = on && !uiOff && lwid >= 150 && coarse(); document.documentElement.classList.toggle('ui-side', side); if (side) document.documentElement.style.setProperty('--sidew', lwid + 'px'); } // a phone in landscape: the top bar is moved into the black area at the left of the picture, so it never covers the field
    document.documentElement.classList.toggle('tc-on', st.shown); document.documentElement.classList.toggle('tc-over', st.shown && st.mode === 'over');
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
  let legendEl = null, legendT = null;
  function legend() {
    if (!enabled()) return; if (!legendEl) { legendEl = el('div', 'tc-legend'); legendEl.setAttribute('role', 'note'); legendEl.addEventListener('pointerdown', legendHide); document.body.append(legendEl); }
    legendEl.replaceChildren(); const l = (a, b) => { const d = el('div'); d.append(el('b', '', a), document.createTextNode(' ' + b)); legendEl.append(d); };
    l('Tap', 'click   ·   Drag  move the pointer   ·   Hold or 2nd finger  right-click');
    l('SKIP', 'skips cutscenes and dialog   ·   MENU  the game menu   ·   HIDE  clears the buttons and volume');
    legendEl.hidden = false; // under the top button bar, and under the "rotate your phone" hint when that is showing
    { const rt = $('rotate'), rb = rt && !rt.hidden ? rt.getBoundingClientRect().bottom : 0, ub = $('ui') ? $('ui').getBoundingClientRect().bottom : 52; legendEl.style.top = Math.ceil(Math.max(rb, ub) + 6) + 'px'; }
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

  root.BFTouch = { state: st, show() { st.collapsed = false; st.touchSeen = true; update(); }, hide() { setUiOff(true); }, showAll() { setUiOff(false); }, get uiOff() { return uiOff; }, sheet, legend, update, sendEsc, sendMenu, sendClick };
})(window);
