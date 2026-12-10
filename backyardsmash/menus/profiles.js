// menus/profiles.js - Profiles screen (list + detail/stats/history/badges) and shared UI helpers
// used by menus/profile-edit.js and menus/testlab.js (PROFILES/LAB agent).
// Registered by the shell via `register(app)` (also the default export).
import { Nav } from './nav.js';
import defaultStore, { ACHIEVEMENTS, MAX_PROFILES, GUEST_ID, KID_COUNT, formatPlayTime } from '../profiles.js';

// ------------------------------------------------------------------ tiny DOM helper (same semantics as app.h)
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const sk in v) { if (sk.startsWith('--')) el.style.setProperty(sk, v[sk]); else el.style[sk] = v[sk]; } }
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) { if (c == null || c === false) continue; el.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return el;
}

export function ensureCss() {
  if (document.querySelector('link[href*="profiles.css"]')) return;
  document.head.append(h('link', { rel: 'stylesheet', href: new URL('../profiles.css', import.meta.url).href }));
}

// ------------------------------------------------------------------ assets / kids
export function assetUrl(app, rel) {
  if (!rel) return '';
  return app && typeof app.url === 'function' ? app.url(rel) : new URL('../assets/' + String(rel).replace(/^\/+/, ''), import.meta.url).href;
}
export const kidIdOf = (n) => 'kid' + String(n).padStart(2, '0');
export const kidNum = (id) => { const m = /^kid(\d+)$/.exec(id || ''); return m ? +m[1] : 0; };

let synth = null;
/** all kids: from kids.json when loaded, else 67 synthetic entries so every screen still works. */
export function kidList(app) {
  const l = app && typeof app.kidList === 'function' ? app.kidList() : [];
  if (l.length) return l;
  if (!synth) synth = Array.from({ length: KID_COUNT }, (_, i) => ({ id: kidIdOf(i + 1), num: i + 1, name: null, label: 'Kid ' + String(i + 1).padStart(2, '0'), rosterId: null, portrait: 'portraits/' + kidIdOf(i + 1) + '.png', sprite: 'kids/' + kidIdOf(i + 1) + '.json', voice: [], synthetic: true }));
  return synth;
}
export function findKid(app, id) { return kidList(app).find((k) => k.id === id) || null; }
export function kidName(app, id) { const k = findKid(app, id); return k ? (k.name || k.label || k.id) : (id || '?'); }

export function portrait(app, kidId, size = 48, opts = {}) {
  const k = findKid(app, kidId);
  const el = h('span', { class: 'pf-portrait' + (opts.round ? ' round' : '') + (opts.cls ? ' ' + opts.cls : ''), style: { '--s': typeof size === 'number' ? size + 'px' : size }, title: opts.title || (kidId ? kidName(app, kidId) : '') });
  if (!kidId) { el.classList.add('pf-missing'); el.append(h('b', { text: '?' })); return el; }
  const img = new Image();
  img.alt = ''; img.draggable = false; img.decoding = 'async';
  img.onerror = () => { img.remove(); el.classList.add('pf-missing'); el.append(h('b', { text: String(kidNum(kidId) || '?') })); };
  img.src = assetUrl(app, (k && k.portrait) || 'portraits/' + kidId + '.png');
  el.append(img);
  return el;
}

// ------------------------------------------------------------------ colour sets
/** CSS colours for the 4 swatch bars of a colour table (jersey, trim, pants, helmet). */
export function swatchColors(app, rgb, kidId) {
  // colors.json: kids[id].roles[k] = role of slot k for that kid (slot order differs per costume)
  const roles = ['jersey', 'jerseyTrim', 'helmet', 'hair'];
  const col = app && app.assets && app.assets.colors;
  const per = col && kidId && col.kids && col.kids[kidId] && col.kids[kidId].roles;
  const slots = (col && col.slots) || [];
  const fall = [3, 4, 5, 2];
  return roles.map((r, i) => {
    let slot = per ? per.indexOf(r) : -1;
    if (slot < 1) { const s = slots.find((x) => x.role === r); slot = s ? s.slot : fall[i]; }
    const c = rgb && rgb[slot];
    return c ? 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')' : '#555';
  });
}
export function colorSetsOf(app, kidId) { return app && typeof app.colorSets === 'function' ? app.colorSets(kidId) : []; }
export function colorSetName(app, kidId, idx) { const s = colorSetsOf(app, kidId)[idx]; return s ? (idx === 0 ? (s.name || 'Default') : (s.name || 'Set ' + idx)) : (idx === 0 ? 'Default' : 'Set ' + idx); }
export function colorChip(app, kidId, idx, opts = {}) {
  const sets = colorSetsOf(app, kidId);
  const set = sets[idx];
  const name = colorSetName(app, kidId, idx);
  const el = h('button', { class: 'pf-chip' + (opts.selected ? ' sel' : ''), 'data-nav': opts.nav === false ? null : true, title: name + (idx ? ' (set ' + idx + ')' : ''), type: 'button', onclick: opts.onclick || null },
    set && set.rgb ? swatchColors(app, set.rgb, kidId).map((c) => h('i', { style: { background: c } })) : h('span', { text: idx ? String(idx) : 'Default' }));
  if (set && set.rgb && idx) el.append(h('span', { text: String(idx) }));
  return el;
}

// ------------------------------------------------------------------ formatting
export const pct = (x) => Math.round((x || 0) * 100) + '%';
export const ordinal = (n) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : n + 'th');
export function fmtDate(t) {
  if (!t) return '-';
  try { return new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return '-'; }
}
export const num = (n) => Number(n || 0).toLocaleString();

/** profile store: the shell's instance when it is the real one, else the imported singleton. */
export function storeOf(app) { return app && app.profiles && typeof app.profiles.listProfiles === 'function' ? app.profiles : defaultStore; }

export function toast(app, text) { try { app.toast(text); } catch (e) { console.log('[toast]', text); } }

export function downloadText(filename, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ------------------------------------------------------------------ in-page modal (no window.alert/confirm)
/** buttons: [{label, value, primary?, danger?, focus?}]. cancel = value returned by Esc / B. */
export function modal(hostEl, { title, body, buttons, cancel = null }) {
  return new Promise((resolve) => {
    const prev = Nav.current && hostEl.contains(Nav.current) ? Nav.current : null;
    let done = false;
    const close = (v) => {
      if (done) return; done = true;
      back.remove();
      Nav.mount(hostEl);
      if (prev && hostEl.contains(prev)) Nav.focus(prev, { scroll: false });
      resolve(v);
    };
    const btnEls = (buttons || [{ label: 'OK', value: true, focus: true }]).map((b) => h('button', {
      class: 'btn' + (b.primary ? ' go' : '') + (b.danger ? ' danger' : ''), type: 'button', 'data-nav': true, 'data-nav-default': b.focus ? true : null,
      onclick: () => close(b.value), text: b.label,
    }));
    if (!btnEls.some((b) => b.hasAttribute('data-nav-default'))) btnEls[btnEls.length - 1].setAttribute('data-nav-default', '');
    const box = h('div', { class: 'pf-modal', role: 'dialog', 'aria-modal': 'true' },
      h('h2', { text: title || '' }),
      typeof body === 'string' ? h('p', { text: body }) : body,
      h('div', { class: 'pf-mbtns' }, btnEls));
    const back = h('div', { class: 'pf-modal-back', onclick: (e) => { if (e.target === back) close(cancel); } }, box);
    back.addEventListener('nav-back', (e) => { e.preventDefault(); e.stopPropagation(); close(cancel); });
    hostEl.append(back);
    Nav.mount(back);
    Nav.focus(btnEls.find((b) => b.hasAttribute('data-nav-default')), { scroll: false });
  });
}
export const confirmBox = (hostEl, { title, text, ok = 'OK', cancel = 'Cancel', danger = false }) => modal(hostEl, {
  title, body: text, cancel: false,
  buttons: [{ label: cancel, value: false, focus: true }, { label: ok, value: true, danger, primary: !danger }],
});

// ------------------------------------------------------------------ the Profiles screen
function register(app) {
  if (app.screens && app.screens.profiles && app.screens.profiles._pf) return;
  ensureCss();
  let rootEl = null, view = 'list', detailId = null, tab = 'overview', offs = [], busy = false;

  const P = () => storeOf(app);
  const offAll = () => { offs.forEach((f) => { try { f(); } catch (e) { /* ignore */ } }); offs = []; };

  function focusKey() { return Nav.current && rootEl && rootEl.contains(Nav.current) ? Nav.current.getAttribute('data-key') : null; }
  const modalOpen = () => !!(rootEl && rootEl.querySelector('.pf-modal-back'));
  function render(keepKey) {
    if (!rootEl || modalOpen()) return;
    const key = keepKey === undefined ? focusKey() : keepKey;
    const scrollEl = rootEl.querySelector('.pf-tabbody, .pf-grid-wrap');
    const st = scrollEl ? scrollEl.scrollTop : 0;
    rootEl.replaceChildren(...(view === 'detail' && P().get(detailId) ? buildDetail(P().get(detailId)) : (view = 'list', buildList())));
    const sc = rootEl.querySelector('.pf-tabbody, .pf-grid-wrap');
    if (sc) sc.scrollTop = st;
    const target = key ? [...rootEl.querySelectorAll('[data-key]')].find((e) => e.getAttribute('data-key') === key) : null;
    if (target) Nav.focus(target, { scroll: false });
    else if (Nav.root === rootEl) Nav.ensureFocus();
  }

  // ---------------- list view
  function badgeIcons(p, max = 5) {
    const earned = ACHIEVEMENTS.filter((a) => p.badges && p.badges[a.id]);
    return h('div', { class: 'pf-badgerow', title: earned.length + ' of ' + ACHIEVEMENTS.length + ' badges' },
      earned.slice(0, max).map((a) => h('span', { class: 'pf-badge', title: a.name, text: a.icon })),
      h('span', { class: 'pf-rec', text: earned.length + '/' + ACHIEVEMENTS.length }));
  }
  function recordLine(p) {
    const s = p.stats;
    return h('div', { class: 'pf-rec' }, h('b', { text: s.wins + 'W - ' + s.losses + 'L' }), s.matches ? '  (' + pct(p.derived.winRate) + ' of ' + s.matches + ')' : '  no matches yet');
  }
  function profileCard(p, isDefault) {
    const slots = P().activeSlots().map((id, i) => (id === p.id ? i : -1)).filter((i) => i >= 0);
    return h('button', { class: 'pf-card', type: 'button', 'data-nav': true, 'data-nav-default': isDefault ? true : null, 'data-key': 'p:' + p.id, 'data-pid': p.id, onclick: () => openDetail(p.id) },
      portrait(app, p.avatarKid, 72),
      h('div', { class: 'pf-info' },
        h('div', { class: 'pf-name', text: p.name }),
        recordLine(p),
        p.favKid ? h('div', { class: 'pf-fav' }, portrait(app, p.favKid, 22), 'Fav: ' + kidName(app, p.favKid)) : h('div', { class: 'pf-fav', text: 'No favourite kid yet' }),
        badgeIcons(p)),
      slots.length ? h('div', { class: 'pf-tags' }, slots.map((i) => h('span', { class: 'pf-tag s' + i, text: 'P' + (i + 1) }))) : null);
  }
  function buildList() {
    const list = P().listProfiles();
    const can = list.length < MAX_PROFILES;
    const grid = h('div', { class: 'pf-grid' },
      list.map((p, i) => profileCard(p, i === 0)),
      can ? h('button', { class: 'pf-card pf-new', type: 'button', 'data-nav': true, 'data-nav-default': list.length === 0 ? true : null, 'data-key': 'new', onclick: () => newProfile() }, '+ New profile') : null,
      h('button', { class: 'pf-card pf-guest', type: 'button', 'data-nav': true, 'data-key': 'guest', onclick: () => guestInfo() },
        portrait(app, null, 72, { round: true }),
        h('div', { class: 'pf-info' }, h('div', { class: 'pf-name', text: 'Guest' }), h('div', { class: 'pf-rec', text: 'Play without a profile. Nothing is saved.' }))));
    return [
      h('div', { class: 'pf-top' },
        h('h1', { text: 'Profiles' }), h('span', { class: 'pf-count', text: list.length + ' / ' + MAX_PROFILES }),
        h('div', { class: 'pf-grow' }),
        h('button', { class: 'btn go', type: 'button', 'data-nav': true, 'data-key': 'btn-new', onclick: () => newProfile(), text: 'New profile' }),
        h('button', { class: 'btn', type: 'button', 'data-nav': true, 'data-key': 'btn-export', onclick: () => doExport(), text: 'Export' }),
        h('button', { class: 'btn', type: 'button', 'data-nav': true, 'data-key': 'btn-import', onclick: () => doImport(), text: 'Import' }),
        h('button', { class: 'btn', type: 'button', 'data-nav': true, 'data-key': 'btn-back', onclick: () => app.back(), text: 'Back' })),
      h('div', { class: 'pf-grid-wrap pf-scroll', style: { flex: '1' } }, grid),
      footer(['Enter / A', 'open'], ['Esc / B', 'back'], ['X', 'edit'], ['Y', 'new profile']),
    ];
  }
  function footer(...pairs) { return h('div', { class: 'pf-foot' }, pairs.map(([k, t]) => h('span', {}, h('b', { text: k }), ' ' + t))); }

  // ---------------- detail view
  const TABS = [['overview', 'Overview'], ['history', 'History'], ['kids', 'Kids'], ['badges', 'Badges']];
  function tile(label, value, sub, wide) {
    return h('div', { class: 'pf-tile' + (wide ? ' wide' : '') }, h('b', { text: label }), h('div', { class: 'v' }, value), sub != null ? h('div', { class: 's' }, sub) : null);
  }
  function buildDetail(p) {
    const slots = P().activeSlots();
    const head = h('div', { class: 'pf-dhead' },
      portrait(app, p.avatarKid, 84),
      h('div', {}, h('div', { class: 'pf-bigname', text: p.name }),
        h('div', { class: 'pf-sub' }, p.favKid ? h('span', { class: 'pf-row' }, 'Favourite:', portrait(app, p.favKid, 22), kidName(app, p.favKid)) : h('span', { text: 'No favourite kid' }), h('span', { text: 'Created ' + fmtDate(p.created) }))),
      h('div', { class: 'pf-dact' },
        h('button', { class: 'btn go', type: 'button', 'data-nav': true, 'data-nav-default': true, 'data-key': 'd-edit', onclick: () => goEdit(p.id), text: 'Edit' }),
        [0, 1, 2, 3].map((s) => h('button', { class: 'btn small' + (slots[s] === p.id ? ' on' : ''), type: 'button', 'data-nav': true, 'data-key': 'd-slot' + s, title: slots[s] === p.id ? 'Active in player ' + (s + 1) + ' (click to clear)' : 'Use in player slot ' + (s + 1),
          onclick: () => { P().setActive(s, slots[s] === p.id ? null : p.id); }, text: 'P' + (s + 1) })),
        h('button', { class: 'btn', type: 'button', 'data-nav': true, 'data-key': 'd-reset', onclick: () => resetStats(p), text: 'Reset stats' }),
        h('button', { class: 'btn danger', type: 'button', 'data-nav': true, 'data-key': 'd-del', onclick: () => deleteProfile(p), text: 'Delete' }),
        h('button', { class: 'btn', type: 'button', 'data-nav': true, 'data-key': 'd-back', onclick: () => showList(), text: 'All profiles' })));
    const tabs = h('div', { class: 'pf-tabs' }, TABS.map(([id, label]) => h('button', { class: 'btn' + (tab === id ? ' go' : ''), type: 'button', 'data-nav': true, 'data-key': 'tab-' + id, onclick: () => { tab = id; render('tab-' + id); }, text: label })));
    const body = h('div', { class: 'pf-tabbody' }, tab === 'history' ? tabHistory(p) : tab === 'kids' ? tabKids(p) : tab === 'badges' ? tabBadges(p) : tabOverview(p));
    return [head, tabs, body, footer(['Enter / A', 'select'], ['Esc / B', 'all profiles'], ['X', 'edit'])];
  }
  function tabOverview(p) {
    const s = p.stats, d = p.derived;
    const most = d.mostPlayedKid ? d.kidRows[0] : null;
    const settings = Object.entries(p.settings || {}).map(([k, v]) => k + ': ' + (v === null ? 'off' : v)).join('   ') || 'default (uses the global Options)';
    return [
      h('div', { class: 'pf-tiles' },
        tile('Matches', num(s.matches)), tile('Wins', num(s.wins)), tile('Losses', num(s.losses)), tile('Win rate', pct(d.winRate)),
        tile('KOs', num(s.kos)), tile('Falls', num(s.falls)), tile('Damage dealt', num(s.damageDealt) + '%'),
        tile('Win streak', num(s.winStreak), 'Best: ' + s.bestStreak), tile('Play time', formatPlayTime(s.playTimeSec)),
        most ? tile('Most played', most.matches + ' matches', [portrait(app, most.kidId, 26), kidName(app, most.kidId)], true) : tile('Most played', '-', 'Play a match to find out', true),
        tile('Badges', Object.keys(p.badges).length + ' / ' + ACHIEVEMENTS.length, null)),
      h('h3', { class: 'pf-h2', text: 'Preferences' }),
      h('div', { class: 'pf-tiles' },
        tile('Favourite kid', p.favKid ? kidName(app, p.favKid) : '-', p.favKid ? [portrait(app, p.favKid, 26), 'Colours: ' + colorSetName(app, p.favKid, p.favColorSet)] : 'Set it in Edit', true),
        tile('Controller', app.ctrlName ? (p.controller === 'auto' ? 'Auto' : app.ctrlName(p.controller)) : p.controller, 'Preferred when joining a match', true),
        tile('Settings', '', settings, true)),
      h('h3', { class: 'pf-h2', text: 'Last matches' }),
      p.history.length ? h('div', { class: 'pf-list' }, p.history.slice(0, 3).map(historyRow)) : h('div', { class: 'pf-empty', text: 'No matches yet. Play a Smash match with this profile in a player slot.' }),
    ];
  }
  function historyRow(e) {
    return h('div', { class: 'pf-item', 'data-nav': true, tabindex: '-1' },
      h('div', { class: 'c res ' + (e.win ? 'win' : 'loss') }, (e.win ? 'WIN ' : 'LOSS ') + ordinal(e.placement)),
      h('div', { class: 'c' }, portrait(app, e.kidId, 34), h('div', {}, kidName(app, e.kidId), h('div', { class: 'stat', text: colorSetName(app, e.kidId, e.colorSet) }))),
      h('div', { class: 'c vs' }, h('span', { class: 'stat', text: 'vs' }), e.opponents.map((o) => { const el = portrait(app, o.kidId, 30, { title: (o.name || '') + (o.cpu ? ' (CPU)' : '') }); if (o.cpu) el.classList.add('cpu'); return el; })),
      h('div', { class: 'pf-grow' }),
      h('div', { class: 'stat' }, h('b', { text: String(e.kos) }), ' KO  ', h('b', { text: String(e.falls) }), ' falls  ', h('b', { text: String(e.damage) + '%' }), ' dmg'),
      h('div', { class: 'stat' }, (e.stage ? e.stage + '  ' : '') + (e.duration ? formatPlayTime(e.duration) + '  ' : '') + fmtDate(e.t)));
  }
  function tabHistory(p) {
    if (!p.history.length) return h('div', { class: 'pf-empty', text: 'No match history yet (the last 20 matches are kept).' });
    return h('div', { class: 'pf-list' }, p.history.map(historyRow));
  }
  function tabKids(p) {
    const rows = p.derived.kidRows;
    if (!rows.length) return h('div', { class: 'pf-empty', text: 'No per-kid stats yet. Every kid you play shows up here with its own record.' });
    const prefs = p.kidPrefs || {};
    return h('div', { class: 'pf-list' }, rows.map((r) => h('div', { class: 'pf-item', 'data-nav': true, tabindex: '-1' },
      h('div', { class: 'c', style: { flex: '0 0 190px' } }, portrait(app, r.kidId, 34), kidName(app, r.kidId)),
      h('div', { class: 'stat', style: { flex: '0 0 90px' } }, h('b', { text: String(r.matches) }), ' matches'),
      h('div', { class: 'stat', style: { flex: '0 0 90px' } }, h('b', { text: r.wins + 'W ' + r.losses + 'L' })),
      h('div', { class: 'c' }, h('span', { class: 'pf-bar' }, h('i', { style: { width: pct(r.winRate) } })), h('span', { class: 'stat', text: pct(r.winRate) })),
      h('div', { class: 'pf-grow' }),
      h('div', { class: 'stat' }, h('b', { text: String(r.kos) }), ' KO  ', h('b', { text: String(r.falls) }), ' falls  ', h('b', { text: String(r.damageDealt) + '%' }), ' dmg'),
      prefs[r.kidId] && prefs[r.kidId].colorSet ? colorChip(app, r.kidId, prefs[r.kidId].colorSet, { nav: false }) : null)));
  }
  function tabBadges(p) {
    const n = ACHIEVEMENTS.filter((a) => p.badges[a.id]).length;
    return [h('div', { class: 'pf-count', style: { marginBottom: '8px' }, text: n + ' of ' + ACHIEVEMENTS.length + ' unlocked' }),
      h('div', { class: 'pf-badges' }, ACHIEVEMENTS.map((a) => {
        const got = p.badges[a.id];
        return h('div', { class: 'pf-ach' + (got ? '' : ' locked'), 'data-nav': true, tabindex: '-1', title: got ? 'Unlocked' : 'Locked' },
          h('span', { class: 'pf-badge lg' + (got ? '' : ' locked'), text: got ? a.icon : '?' }),
          h('div', {}, h('div', { class: 'n', text: a.name }), h('div', { class: 'd', text: a.desc }), got ? h('div', { class: 'w', text: 'Unlocked ' + fmtDate(got) }) : h('div', { class: 'd', text: 'Locked' })));
      }))];
  }

  // ---------------- actions
  function goEdit(id) {
    const inDetail = view === 'detail';
    app.go('profile-edit', { id });
    // come back to the same detail view after saving
    const last = app.history && app.history[app.history.length - 1];
    if (inDetail && last && last.id === 'profiles') last.params = { id };
  }
  function openDetail(id) { view = 'detail'; detailId = id; tab = 'overview'; render(null); }
  function showList() { const id = detailId; view = 'list'; detailId = null; render(id ? 'p:' + id : null); }
  function newProfile() {
    if (!P().canCreate()) { toast(app, 'Profile limit reached (' + MAX_PROFILES + '). Delete one first.'); return; }
    app.go('profile-edit', {});
  }
  function guestInfo() {
    modal(rootEl, { title: 'Guest', body: 'Guest is a stand-in player for quick games. It has no name, stats or history and is never saved. Create a profile to keep your record, badges and costume picks.', buttons: [{ label: 'OK', value: true, focus: true }] });
  }
  async function deleteProfile(p) {
    const ok = await confirmBox(rootEl, { title: 'Delete profile?', text: 'Delete "' + p.name + '" with its ' + p.stats.matches + ' recorded matches, ' + Object.keys(p.badges).length + ' badges and all costume picks? This cannot be undone.', ok: 'Delete', danger: true });
    if (!ok) return;
    P().remove(p.id);
    toast(app, 'Deleted ' + p.name);
    view = 'list'; detailId = null; render(null);
  }
  async function resetStats(p) {
    const ok = await confirmBox(rootEl, { title: 'Reset stats?', text: 'Clear the record, history and badges of "' + p.name + '"? The name, avatar and costume picks stay. This cannot be undone.', ok: 'Reset', danger: true });
    if (!ok) return;
    P().resetStats(p.id);
    toast(app, 'Stats reset for ' + p.name);
  }
  function doExport() {
    const list = P().listProfiles();
    if (!list.length) { toast(app, 'Nothing to export: no profiles yet.'); return; }
    const d = new Date(), stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const name = 'backyardsmash-profiles-' + stamp + '.json';
    downloadText(name, P().exportAll());
    toast(app, 'Exported ' + list.length + ' profile' + (list.length === 1 ? '' : 's') + ' to ' + name);
  }
  function doImport() {
    const input = h('input', { type: 'file', accept: '.json,application/json', class: 'pf-hide', 'data-pf-import': true });
    input.addEventListener('change', async () => {
      const f = input.files && input.files[0];
      input.remove();
      if (f) importFile(f);
    });
    rootEl.append(input);
    input.click();
  }
  async function importFile(file) {
    if (busy) return; busy = true;
    try {
      if (file.size > 3_000_000) { await modal(rootEl, { title: 'Import failed', body: 'That file is too large to be a profile file.' }); return; }
      const text = await file.text();
      let parsed;
      try { parsed = JSON.parse(text); } catch (e) { await modal(rootEl, { title: 'Import failed', body: 'That file is not valid JSON.' }); return; }
      const arr = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.profiles) ? parsed.profiles : (parsed && typeof parsed === 'object' && parsed.profiles ? Object.values(parsed.profiles) : (parsed && parsed.name ? [parsed] : [])));
      if (!arr.length) { await modal(rootEl, { title: 'Import failed', body: 'No profiles found in "' + file.name + '".' }); return; }
      const cur = P().listProfiles().length;
      const mode = await modal(rootEl, {
        title: 'Import profiles', cancel: null,
        body: h('p', {}, '"' + file.name + '" contains ' + arr.length + ' profile' + (arr.length === 1 ? '' : 's') + '. You have ' + cur + ' now.', h('br'), h('b', { text: 'Merge' }), ' adds new profiles and updates ones with the same id (max ' + MAX_PROFILES + '). ', h('b', { text: 'Replace all' }), ' deletes your current profiles first.'),
        buttons: [{ label: 'Cancel', value: null, focus: true }, { label: 'Merge', value: 'merge', primary: true }, { label: 'Replace all', value: 'replace', danger: true }],
      });
      if (!mode) return;
      const r = P().importAll(text, { mode });
      if (!r.ok) { await modal(rootEl, { title: 'Import failed', body: r.errors.join('\n') || 'Unknown error.' }); return; }
      toast(app, 'Imported: ' + r.added + ' added, ' + r.replaced + ' updated' + (r.skipped ? ', ' + r.skipped + ' skipped' : ''));
      if (r.errors.length) await modal(rootEl, { title: 'Import notes', body: h('pre', { text: r.errors.join('\n') }) });
    } finally { busy = false; }
  }

  // ---------------- screen definition
  app.registerScreen('profiles', {
    _pf: true,
    title: 'Profiles',
    mount(el, params = {}) {
      rootEl = el; busy = false;
      view = params.id && P().get(params.id) && params.id !== GUEST_ID ? 'detail' : 'list';
      detailId = view === 'detail' ? params.id : null; tab = 'overview';
      const onChange = () => { if (rootEl) render(); };
      P().addEventListener('change', onChange);
      offs.push(() => P().removeEventListener('change', onChange));
      if (typeof app.on === 'function') offs.push(app.on('assets', () => { if (rootEl) render(); }));
      el.addEventListener('nav-back', (e) => { if (view === 'detail') { e.preventDefault(); showList(); } });
      el.addEventListener('nav-x', () => {
        if (modalOpen()) return;
        const c = Nav.current;
        const pid = c && c.getAttribute('data-pid');
        if (view === 'list' && pid) goEdit(pid);
        else if (view === 'detail') goEdit(detailId);
      });
      el.addEventListener('nav-y', () => { if (view === 'list' && !modalOpen()) newProfile(); });
      render(null);
    },
    unmount() { offAll(); rootEl = null; },
  });
}

export { register };
export default register;
