// menus/lobby.js -- ONLINE LOBBY screen (screen id: 'lobby'). Phone first. The transport, the board and challenge/accept are online.js.
// Step 1 (every time the page has not joined yet): name + the disclosure + ENTER LOBBY -- nothing connects before that button is pressed.
// Step 2: connection chip, name, game selector, QUICK MATCH, the players list with CHALLENGE buttons, the incoming-challenge dialog, a message line, BACK.
// A match starting ('start' from online.js) routes to  football-game  { online: { net, slot, seed, peer, opts } }  or  onlinesmash  { session, slot, seed, peer, opts, delay }.
// Those screens return here with app.go('lobby'): mounting calls online.setBusy(false).
import { app, h } from '../app.js';
import { online } from '../online.js';
import { Lockstep } from '../lockstep.js';

export const DISCLOSURE = 'Your display name, your online record (wins-losses) and a random id are visible to everyone in the lobby. Nothing else is shared.';
const ALL_GAMES = [{ id: 'football', label: 'FOOTBALL', name: 'Football' }, { id: 'smash', label: 'SMASH VS', name: 'Smash VS' }];
// a game is offered only when its match screen is installed (Football appears as soon as menus/football.js is shipped)
const gamesOffered = () => ALL_GAMES.filter(g => g.id === 'smash' ? !!(app.screens && app.screens.onlinesmash) : !!(app.screens && app.screens['football-game']));
const GAME_NAME = { football: 'Football', smash: 'Smash VS' };
/** the options a challenge from the lobby carries; the match screen reads them from `opts` (host's choice). Change here if a mode needs other settings. */
export const LOBBY_OPTS = { football: { quarterSecs: 120 }, smash: {} };
const GAME_KEY = 'bys.online.game';
const REASONS = {
  declined: n => n + ' declined', busy: n => n + ' is busy', timeout: n => n + ' did not answer (timed out)', gone: n => n + ' left the lobby',
  cooldown: () => 'Wait a few seconds before the next challenge', pending: () => 'You already have a challenge open', offline: () => 'You are offline. Press RETRY.',
  game: n => n + ' cannot play that game', cancelled: () => 'Challenge cancelled', crossed: n => n + ' challenged you at the same moment',
};

// the profile that signs in and records my online matches (profiles.js): its coach name is the lobby name, its online record shows beside the name
const PF = () => (app.profiles && typeof app.profiles.onlineLine === 'function' && !app.profiles.stub ? app.profiles : null);
const recText = l => (l ? l.w + '-' + (l.l + l.f) : '');
function syncRecord() { try { const P = PF(), l = P && P.onlineLine(); if (typeof online.setRecord === 'function') { if (l) online.setRecord(l.w, l.l + l.f); else online.setRecord(0, 0); } } catch (e) { /* display only */ } }

app.registerScreen('lobby', {
  title: 'Online Lobby',
  backTo: 'main',
  mount(el, params) {
    const offs = [];
    let routing = false, handle = null, pendingTo = null, dlg = null, msgEl = null, listEl = null, chipEl = null, quickEl = null, countEl = null, emptyEl = null, nameEl = null, youEl = null;
    const GAMES = gamesOffered(); let game = GAMES.length ? GAMES[0].id : 'smash'; try { const g = localStorage.getItem(GAME_KEY); if (g && GAME_NAME[g] && GAMES.some(x => x.id === g)) game = g; } catch (e) { /* ignore */ }
    const rows = new Map();
    // the lobby name comes from the profile (its coach name) so the sign-in lives in Profiles; a name typed here lasts for this visit
    const applyProfileName = () => { try { const P = PF(), c = P && P.onlineCreds(); if (c && !c.guest && !online.me._typed) online.setName(c.name); } catch (e) { /* ignore */ } };
    applyProfileName(); syncRecord();
    try { const P = PF(); if (P) { const f = () => { syncRecord(); if (youEl && nameEl) paintYou(); }; P.addEventListener('change', f); offs.push(() => P.removeEventListener('change', f)); } } catch (e) { /* ignore */ }
    const root = h('div', { class: 'lb-root', style: { display: 'flex', flexDirection: 'column', flex: '1', minHeight: '0' } });
    el.append(root);
    online.setBusy(false);

    const locked = () => !!dlg;
    const setMsg = (text, cls, extra) => { if (!msgEl) return; msgEl.className = 'lb-msg' + (cls ? ' ' + cls : ''); msgEl.replaceChildren(...[h('span', { text: text || '' }), extra].filter(Boolean)); };
    const btn = (text, fn, attrs = {}) => h('div', { class: 'btn', 'data-nav': true, role: 'button', tabindex: -1, onclick: fn, text, ...attrs });

    // ------------------------------------------------------------ step 1
    function renderEntry() {
      root.replaceChildren();
      const input = h('input', { class: 'lb-input', type: 'text', maxlength: 16, value: online.me.name, autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Your name', 'data-nav': true });
      input.value = online.me.name;
      const enter = () => { if (input.value.trim() && input.value.trim() !== online.me.name) online.me._typed = true; online.setName(input.value); online.start(); syncRecord(); renderBoard(); };
      input.addEventListener('click', () => input.focus());
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); enter(); } });
      root.append(
        h('div', { class: 'lb-head' }, h('h1', { text: 'Online Lobby' })),
        h('div', { class: 'panel lb-enter' },
          profileRow(() => { input.value = online.me.name; }),
          h('label', { text: 'Your name' }), input,
          h('div', { class: 'lb-disc', text: DISCLOSURE }),
          btn('Enter lobby', enter, { class: 'btn go big', 'data-nav-default': true })),
        h('div', { class: 'lb-foot' }, btn('Back', () => app.back())),
      );
    }

    // the profile that signs in: cycles through the profiles and 'nobody' (not recorded)
    function profileRow(after) {
      const P = PF(); if (!P) return h('div', { class: 'hint', text: 'Profiles are not loaded: matches will not be recorded.' });
      const wrap = h('div', { class: 'lb-prof' });
      const paint = () => {
        const l = P.onlineLine(), list = P.listProfiles();
        wrap.replaceChildren(
          h('span', { class: 'hint', text: 'Playing as' }),
          h('b', { class: 'lb-profname', text: l ? l.name : 'nobody (not recorded)' }),
          ...(l ? [h('span', { class: 'lb-rec', text: 'online ' + l.w + 'W-' + l.l + 'L' + (l.f ? ' ' + l.f + 'F' : '') })] : []),
          list.length ? btn(l ? 'Change profile' : 'Pick a profile', () => { const ids = ['none', ...list.map(p => p.id)]; const i = ids.indexOf(l ? l.profileId : 'none'); const nx = ids[(i + 1) % ids.length]; P.setOnlineProfile(nx); online.me._typed = false; applyProfileName(); syncRecord(); paint(); if (after) after(); }, { class: 'btn small' }) : h('span', { class: 'hint', text: 'Create a profile (Profiles) to keep an online record.' }));
      };
      paint();
      return wrap;
    }
    function paintYou() { const l = PF() && PF().onlineLine(); if (nameEl) nameEl.textContent = online.me.name + (l ? '  ' + recText(l) : ''); }

    // ------------------------------------------------------------ step 2
    function renderBoard() {
      rows.clear(); root.replaceChildren();
      chipEl = h('div', { class: 'lb-chip connecting' }, h('i'), h('span', { text: 'Connecting…' }));
      quickEl = btn('Find a match', toggleQuick, { class: 'btn lb-quick', 'data-nav-default': true });
      nameEl = h('div', { class: 'nm', text: online.me.name });
      paintYou();
      youEl = h('div', { class: 'lb-you' }, h('span', { class: 'hint', text: 'You:' }), nameEl, btn('Change', editName, { class: 'btn small' }));
      msgEl = h('div', { class: 'lb-msg', 'aria-live': 'polite' });
      const seg = h('div', { class: 'lb-seg', role: 'radiogroup', 'aria-label': 'Game' }, GAMES.map(g => h('div', { class: 'btn' + (g.id === game ? ' on' : ''), 'data-nav': true, role: 'radio', 'aria-checked': g.id === game ? 'true' : 'false', 'data-game': g.id, text: g.label, onclick: () => pickGame(g.id) })));
      countEl = h('span', { class: 'dim', text: '' });
      emptyEl = h('div', { class: 'lb-empty', text: 'Nobody else is here yet. Ask a friend to open the lobby, or press Find a match and wait.' });
      listEl = h('div', { class: 'lb-rows' });
      root.append(
        h('div', { class: 'lb-head' }, h('h1', { text: 'Online Lobby' }), chipEl),
        h('div', { class: 'lb-body' },
          h('div', { class: 'lb-side' }, youEl, h('div', { class: 'lb-lbl', text: 'Game' }), seg, h('div', { class: 'lb-lbl', text: 'Quick match' }), quickEl, msgEl),
          h('div', { class: 'panel lb-list' }, h('h3', null, h('span', { text: 'Players online' }), countEl), listEl, emptyEl)),
        h('div', { class: 'lb-foot' }, btn('Back', leave)),
      );
      updateChip(); updateList(); updateQuick();
      if (pendingTo) showPending();
      else setMsg(online.status === 'error' ? 'Offline: could not reach the board.' : 'Pick a game, then challenge a player or press Find a match.');
      if (app.nav && app.nav.ensureFocus) requestAnimationFrame(() => { try { app.nav.focus(quickEl, { scroll: false }); } catch (e) { /* ignore */ } });
    }

    function leave() { online.stop(); app.back(); }
    function pickGame(id) {
      if (id === game) return;
      game = id; try { localStorage.setItem(GAME_KEY, id); } catch (e) { /* ignore */ }
      root.querySelectorAll('.lb-seg .btn').forEach(b => { const on = b.dataset.game === id; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
      if (handle) { handle.cancel(); handle = online.findMatch(game, LOBBY_OPTS[game]); }
      updateQuick(); updateList();
    }
    function editName() {
      const input = h('input', { class: 'lb-input', type: 'text', maxlength: 16, autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Your name', 'data-nav': true });
      input.value = online.me.name;
      const done = () => { online.setName(input.value); online.me._typed = true; youEl.replaceChildren(h('span', { class: 'hint', text: 'You:' }), nameEl = h('div', { class: 'nm', text: online.me.name }), btn('Change', editName, { class: 'btn small' })); paintYou(); };
      input.addEventListener('click', () => input.focus());
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); done(); } });
      youEl.replaceChildren(input, btn('Save', done, { class: 'btn small go' }));
      input.focus(); try { input.select(); } catch (e) { /* ignore */ }
    }
    function toggleQuick() {
      if (online.status !== 'ready') { setMsg('Not connected yet. Wait for Online, or press RETRY.', 'bad'); return; }
      if (handle) { handle.cancel(); handle = null; setMsg('Search cancelled.'); }
      else { handle = online.findMatch(game, LOBBY_OPTS[game]); setMsg('Searching for another ' + GAME_NAME[game] + ' player…'); }
      updateQuick(); updateList();
    }
    function updateQuick() {
      if (!quickEl) return;
      quickEl.textContent = handle ? 'Searching… CANCEL' : 'Find a match';
      quickEl.classList.toggle('on', !!handle);
    }
    function updateChip() {
      if (!chipEl) return;
      const st = online.status, n = online.players().length + 1;
      chipEl.className = 'lb-chip ' + (st === 'ready' ? 'ready' : st === 'error' ? 'error' : 'connecting');
      const kids = [h('i')];
      if (st === 'ready') kids.push(h('span', { text: 'Online — ' + n + (n === 1 ? ' player' : ' players') }));
      else if (st === 'error') kids.push(h('span', { text: 'Offline: could not reach the board' }), btn('Retry', retry, { class: 'btn small', style: { marginLeft: '6px' } }));
      else kids.push(h('span', { text: 'Connecting…' }));
      chipEl.replaceChildren(...kids);
    }
    function retry() { online.stop(); online.start(); setMsg('Connecting…'); updateChip(); }

    // ------------------------------------------------------------ the list (rows are kept and updated in place so the focus does not jump)
    const subText = p => (p.game === 'football' || p.game === 'smash') ? 'In a ' + GAME_NAME[p.game] + ' match' : p.busy ? 'Connecting…' : p.searching ? 'Searching: ' + GAME_NAME[p.searching] : 'In the lobby';
    function updateList() {
      if (!listEl) return;
      const list = online.players(), ids = new Set(list.map(p => p.id));
      for (const [id, r] of rows) if (!ids.has(id)) { r.el.remove(); rows.delete(id); }
      list.forEach((p, i) => {
        let r = rows.get(p.id);
        if (!r) {
          const name = h('div', { class: 'pn' }), sub = h('div', { class: 'ps' });
          const b = h('div', { class: 'btn', 'data-nav': true, role: 'button', tabindex: -1, onclick: () => { const q = rows.get(p.id); if (q && !q.b.hasAttribute('data-nav-disabled')) challenge(q.p); } });
          r = { el: h('div', { class: 'lb-row' }, h('div', { class: 'who' }, name, sub), b), name, sub, b, p };
          rows.set(p.id, r);
        }
        r.p = p;
        r.name.textContent = p.name; if (p.record) r.name.append(h('span', { class: 'lb-rec', title: 'online record: wins-losses', text: '  ' + p.record }));
        r.sub.textContent = subText(p);
        r.el.classList.toggle('busy', p.busy);
        const dis = p.busy || !!pendingTo || locked() || online.status !== 'ready';
        r.b.textContent = 'Challenge';
        r.b.classList.toggle('disabled', dis);
        if (dis) r.b.setAttribute('data-nav-disabled', ''); else r.b.removeAttribute('data-nav-disabled');
        const at = listEl.children[i]; if (at !== r.el) listEl.insertBefore(r.el, at || null);
      });
      emptyEl.hidden = list.length > 0;
      emptyEl.textContent = online.status === 'error' ? 'Not connected. Press RETRY.' : online.status !== 'ready' ? 'Connecting\u2026' : 'Nobody else is here yet. Ask a friend to open the lobby, or press Find a match and wait.';
      countEl.textContent = list.length ? String(list.length) : '';
      updateChip();
    }

    // ------------------------------------------------------------ challenging
    function showPending() {
      if (!pendingTo) return;
      setMsg('Waiting for ' + pendingTo.name + ' to answer…', '', btn('Cancel', () => online.cancelChallenge(), { class: 'btn small' }));
    }
    async function challenge(p) {
      if (pendingTo || online.status !== 'ready') return;
      const g = game;
      if (handle) { handle.cancel(); handle = null; updateQuick(); }
      pendingTo = p; showPending(); updateList();
      let r; try { r = await online.challenge(p.id, g, LOBBY_OPTS[g]); } catch (e) { r = { accepted: false, reason: 'offline' }; }
      pendingTo = null;
      if (routing || !msgEl || !el.isConnected) return;
      if (r.accepted) setMsg('Connecting to ' + p.name + '…', 'good');
      else setMsg((REASONS[r.reason] || (() => p.name + ': ' + r.reason))(p.name), r.reason === 'declined' || r.reason === 'busy' || r.reason === 'timeout' ? '' : 'bad');
      updateList();
    }

    // ------------------------------------------------------------ the incoming-challenge dialog
    function closeDialog() {
      if (!dlg) return;
      dlg.remove(); dlg = null;
      el.querySelectorAll('[data-nav-disabled="lock"]').forEach(x => { x.removeAttribute('data-nav-disabled'); });
      updateList();
    }
    function openDialog(c) {
      closeDialog();
      const bar = h('i');
      const accept = () => { const id = c.id; closeDialog(); setMsg('Connecting to ' + c.from.name + '…', 'good'); online.accept(id); };
      const decline = () => { const id = c.id; closeDialog(); online.decline(id); setMsg('You declined ' + c.from.name + '.'); };
      const decl = btn('Decline', decline, { class: 'btn danger', 'data-nav-default': true });
      dlg = h('div', { class: 'lb-dlg', role: 'alertdialog', 'aria-label': 'Challenge' },
        h('div', { class: 'lb-dlg-box' },
          h('div', { class: 'q' }, h('b', { text: c.from.name }), ' wants to play ', GAME_NAME[c.game] || c.game),
          h('div', { class: 'lb-bar' }, bar),
          h('div', { class: 'lb-dlg-btns' }, btn('Accept', accept, { class: 'btn go' }), decl)));
      dlg.dataset.id = c.id;
      el.querySelectorAll('[data-nav]:not([data-nav-disabled])').forEach(x => x.setAttribute('data-nav-disabled', 'lock'));
      el.append(dlg);
      bar.style.transitionDuration = '25s';
      requestAnimationFrame(() => { void bar.offsetWidth; bar.style.width = '0%'; });
      try { app.nav.focus(decl, { scroll: false }); } catch (e) { /* ignore */ }
    }
    el.addEventListener('nav-back', e => { if (dlg) { e.preventDefault(); const id = dlg.dataset.id; closeDialog(); online.decline(id); setMsg('You declined the challenge.'); } });

    // ------------------------------------------------------------ events from online.js
    offs.push(online.on('players', () => { updateList(); }));
    offs.push(online.on('status', () => { if (!listEl) return; updateChip(); updateList(); if (online.status === 'error') { if (handle) { handle.cancel(); handle = null; updateQuick(); } setMsg('Offline: could not reach the board.', 'bad'); } else if (online.status === 'ready' && msgEl && /Offline|Connecting/.test(msgEl.textContent)) setMsg('Pick a game, then challenge a player or press Find a match.'); }));
    offs.push(online.on('challenge', c => { if (listEl) openDialog(c); else online.decline(c.id); }));
    offs.push(online.on('cancelled', c => { if (dlg && dlg.dataset.id === c.id) { closeDialog(); setMsg('The challenge was withdrawn or timed out.'); } }));
    offs.push(online.on('connecting', c => { handle = null; updateQuick(); if (c && c.peer) setMsg('Connecting to ' + c.peer.name + '…', 'good'); }));
    offs.push(online.on('error', e => { if (!msgEl) return; if (handle && /could not|did not|cancelled/i.test(String(e))) { handle = null; updateQuick(); } setMsg(String(e), 'bad'); updateList(); }));
    offs.push(online.on('start', ev => {
      const target = ev.game === 'football' ? 'football-game' : 'onlinesmash';
      handle = null; closeDialog();
      if (!app.screens[target]) { try { ev.session.close(); } catch (e) { /* ignore */ } online.setBusy(false); updateQuick(); setMsg('The ' + GAME_NAME[ev.game] + ' online screen (' + target + ') is not installed yet.', 'bad'); return; }
      routing = true; online.setBusy(true, ev.game);
      if (ev.game === 'football') app.go('football', { online: { net: new Lockstep(ev.session, { localSlot: ev.slot, delay: ev.delay || 4 }), slot: ev.slot, seed: ev.seed, peer: ev.peer, opts: ev.opts } });
      else app.go('onlinesmash', { session: ev.session, slot: ev.slot, seed: ev.seed, peer: ev.peer, opts: ev.opts, delay: ev.delay || 4 });
    }));

    if (online.status === 'off') renderEntry(); else renderBoard();
    app.music && app.music('menu');
    this._cleanup = () => {
      offs.forEach(f => f());
      if (!routing) online.stop();            // leaving the lobby any other way than into a match leaves the board
    };
  },
  unmount() { if (this._cleanup) { const f = this._cleanup; this._cleanup = null; f(); } },
});
