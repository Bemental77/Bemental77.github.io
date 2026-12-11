// menus/profiles.js - Profiles screen (list + detail/stats/history/badges) and shared UI helpers
// used by menus/profile-edit.js and menus/testlab.js (PROFILES/LAB agent).
// Registered by the shell via `register(app)` (also the default export).
import { Nav } from './nav.js';
import defaultStore, { ACHIEVEMENTS, MAX_PROFILES, GUEST_ID, KID_COUNT, formatPlayTime } from '../profiles.js';
import { buildRecordPages, onlineRecord, durText, dateText, MODE_LABEL } from '../records.js';
import { trophyCase, gradeCounts, shownTrophy, trophyById, TROPHIES, GRADE_COLORS, GRADE_NAMES } from '../trophies.js';
import { CARD_BGS, CARD_TRIMS, cardColors, cardOf } from '../trainercard.js';
import { bytesText } from '../storekit.js';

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
    return c ? 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')' : '#607878';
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
        h('button', { class: 'btn', type: 'button', 'data-nav': true, 'data-key': 'btn-data', onclick: () => dataPanel(), text: 'My data' }),
        h('button', { class: 'btn', type: 'button', 'data-nav': true, 'data-key': 'btn-back', onclick: () => app.back(), text: 'Back' })),
      storageBanner(),
      h('div', { class: 'pf-grid-wrap pf-scroll', style: { flex: '1' } }, grid),
      footer(['Enter / A', 'open'], ['Esc / B', 'back'], ['X', 'edit'], ['Y', 'new profile']),
    ];
  }
  function footer(...pairs) { return h('div', { class: 'pf-foot' }, pairs.map(([k, t]) => h('span', {}, h('b', { text: k }), ' ' + t))); }

  // ---------------- detail view
  const TABS = [['overview', 'Overview'], ['records', 'Records'], ['trophies', 'Trophies'], ['card', 'Card'], ['online', 'Online'], ['history', 'History'], ['kids', 'Kids'], ['badges', 'Badges']];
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
        h('button', { class: 'btn', type: 'button', 'data-nav': true, 'data-key': 'd-export', onclick: () => exportOne(p), text: 'Export' }),
        h('button', { class: 'btn', type: 'button', 'data-nav': true, 'data-key': 'd-revs', onclick: () => revisions(p), text: 'Earlier versions' }),
        h('button', { class: 'btn danger', type: 'button', 'data-nav': true, 'data-key': 'd-del', onclick: () => deleteProfile(p), text: 'Delete' }),
        h('button', { class: 'btn', type: 'button', 'data-nav': true, 'data-key': 'd-back', onclick: () => showList(), text: 'All profiles' })));
    const tabs = h('div', { class: 'pf-tabs' }, TABS.map(([id, label]) => h('button', { class: 'btn' + (tab === id ? ' go' : ''), type: 'button', 'data-nav': true, 'data-key': 'tab-' + id, onclick: () => { tab = id; render('tab-' + id); }, text: label })));
    const body = h('div', { class: 'pf-tabbody' }, tab === 'history' ? tabHistory(p) : tab === 'kids' ? tabKids(p) : tab === 'badges' ? tabBadges(p) : tab === 'records' ? tabRecords(p) : tab === 'trophies' ? tabTrophies(p) : tab === 'card' ? tabCard(p) : tab === 'online' ? tabOnline(p) : tabOverview(p));
    return [head, storageBanner(), tabs, body, footer(['Enter / A', 'select'], ['Esc / B', 'all profiles'], ['X', 'edit'])];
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
        tile('Badges', Object.keys(p.badges).length + ' / ' + ACHIEVEMENTS.length, null),
        tile('Trophies', trophyCase(p).filter((r) => r.earned).length + ' / ' + TROPHIES.length, null),
        tile('Online', onlineRecord(s).w + 'W - ' + onlineRecord(s).l + 'L', onlineRecord(s).f ? onlineRecord(s).f + ' forfeit' + (onlineRecord(s).f === 1 ? '' : 's') : 'vs people'),
        s.draws || s.forfeits ? tile('Draws / forfeits', (s.draws | 0) + ' / ' + (s.forfeits | 0), null) : null),
      h('h3', { class: 'pf-h2', text: 'Preferences' }),
      h('div', { class: 'pf-tiles' },
        tile('Favourite kid', p.favKid ? kidName(app, p.favKid) : '-', p.favKid ? [portrait(app, p.favKid, 26), 'Colours: ' + colorSetName(app, p.favKid, p.favColorSet)] : 'Set it in Edit', true),
        tile('Controller', app.ctrlName ? (p.controller === 'auto' ? 'Auto' : app.ctrlName(p.controller)) : p.controller, 'Preferred when joining a match', true),
        tile('Settings', '', settings, true)),
      h('h3', { class: 'pf-h2', text: 'Last matches' }),
      p.history.length ? h('div', { class: 'pf-list' }, p.history.slice(0, 3).map(historyRow)) : h('div', { class: 'pf-empty', text: 'No matches yet. Play a Smash match with this profile in a player slot.' }),
    ];
  }
  const RES_LABEL = { w: 'WIN', l: 'LOSS', d: 'DRAW', f: 'FORFEIT' };
  function historyRow(e) {
    const fb = e.game === 'football';
    const res = e.res || (e.win ? 'w' : 'l');
    const modeTxt = (e.mode === 'online' ? 'ONLINE' + (e.opp ? ' vs ' + e.opp : '') : e.mode === 'local' ? 'LOCAL VS' : fb ? 'VS CPU' : e.story ? 'SINGLE PLAYER' : 'VS CPU') + (fb ? '  FOOTBALL' : '') + (e.conceded ? '  (opponent left)' : '');
    return h('div', { class: 'pf-item', 'data-nav': true, tabindex: '-1' },
      h('div', { class: 'c res ' + (res === 'w' ? 'win' : 'loss') }, (RES_LABEL[res] || 'LOSS') + (fb || res === 'f' ? '' : ' ' + ordinal(e.placement))),
      fb ? h('div', { class: 'c' }, h('div', {}, e.score ? e.score[0] + ' - ' + e.score[1] : 'Football', h('div', { class: 'stat', text: modeTxt }))) : h('div', { class: 'c' }, portrait(app, e.kidId, 34), h('div', {}, kidName(app, e.kidId), h('div', { class: 'stat', text: colorSetName(app, e.kidId, e.colorSet) }))),
      fb ? null : h('div', { class: 'c vs' }, h('span', { class: 'stat', text: 'vs' }), e.opponents.map((o) => { const el = portrait(app, o.kidId, 30, { title: (o.name || '') + (o.cpu ? ' (CPU)' : '') }); if (o.cpu) el.classList.add('cpu'); return el; })),
      h('div', { class: 'pf-grow' }),
      fb ? null : h('div', { class: 'stat' }, h('b', { text: String(e.kos) }), ' KO  ', h('b', { text: String(e.falls) }), ' falls  ', h('b', { text: String(e.damage) + '%' }), ' dmg'),
      h('div', { class: 'stat' }, (fb ? '' : modeTxt + '  ') + (e.stage ? e.stage + '  ' : '') + (e.duration ? formatPlayTime(e.duration) + '  ' : '') + fmtDate(e.t)));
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

  // ---------------- storage health: NOT SAVED banner, keep-my-data, where the data lives
  let persistNote = '';
  function storageBanner() {
    const st = P().storageStatus ? P().storageStatus() : null;
    if (!st || !st.notSaved) return h('div', { class: 'pf-hide' });
    const why = st.reason === 'newer' ? 'These profiles were saved by a NEWER version of the game. They are shown, but this version will not change them.'
      : st.reason === 'no-storage' ? 'This browser gives the game no place to keep data (private window, or storage blocked). Profiles last only until you close this page. Export them to keep a copy.'
      : 'The last save did not work' + (st.lastError && st.lastError.message ? ' (' + String(st.lastError.message).slice(0, 80) + ')' : '') + '. Your newest changes are NOT SAVED. Free some space, then press TRY AGAIN, or Export a copy.';
    return h('div', { class: 'pf-banner bad', role: 'alert' }, h('b', { text: 'NOT SAVED' }), h('span', { text: why }),
      st.reason === 'write-failed' ? h('button', { class: 'btn small', type: 'button', 'data-nav': true, 'data-key': 'bn-retry', text: 'Try again', onclick: () => { const ok = P().retrySave(); toast(app, ok ? 'Saved.' : 'Still not saved.'); render(); } }) : null,
      st.reason !== 'newer' ? h('button', { class: 'btn small', type: 'button', 'data-nav': true, 'data-key': 'bn-export', text: 'Export a copy', onclick: () => doExport() }) : null);
  }
  async function keepMyData() {
    const r = await P().requestPersist();
    persistNote = !r.supported ? 'This browser cannot be asked to keep the data. Use Export for a copy.' : r.granted ? 'Done: the browser will keep your profiles even when it is short of space.' : 'The browser said not now. It usually says yes once you have used the site a few times (or added it to the home screen).';
    toast(app, persistNote); if (rootEl) render();
  }
  async function dataPanel() {
    try { await P().checkPersisted(); } catch (e) { /* ignore */ }
    const st = P().storageStatus(), est = P().estimate ? await P().estimate() : null;
    const bk = P().getBackup ? P().getBackup() : null, dead = P().listDeleted ? P().listDeleted() : [];
    const line = (a, b) => h('div', { class: 'pf-kv' }, h('b', { text: a }), h('span', { text: b }));
    const body = h('div', { class: 'pf-data' },
      line('Where it lives', st.kind === 'localStorage' ? 'In this browser (localStorage, key ' + st.key + '), on this device only. Nothing is sent anywhere.' : 'In memory only: lost when you close the page.'),
      line('State', st.notSaved ? 'NOT SAVED (' + (st.reason || 'see above') + ')' : 'Saved' + (st.persisted === true ? ', protected from clean-up' : st.persisted === false ? ', not yet protected from clean-up' : '')),
      line('Size', bytesText(st.bytes) + (est ? '  (this site uses ' + bytesText(est.usage) + ' of ' + bytesText(est.quota) + ')' : '')),
      line('Profiles', P().listProfiles().length + ' of ' + MAX_PROFILES),
      line('Backup', bk ? 'A backup of ' + bk.profiles + ' profile' + (bk.profiles === 1 ? '' : 's') + (bk.story ? ' and the Single Player progress' : '') + ' was made ' + fmtDate(bk.at) + ' (' + bk.reason + ').' : 'None yet. One is made automatically before every import and before Delete everything.'),
      persistNote ? line('Keep my data', persistNote) : null,
      dead.length ? line('Deleted profiles', dead.map((d) => d.name + ' (' + d.matches + ' matches)').join(', ') + '. Restore them below.') : null);
    const buttons = [{ label: 'Close', value: 'close', focus: true }];
    if (st.persisted !== true) buttons.push({ label: 'Keep my data', value: 'persist' });
    buttons.push({ label: 'Export all', value: 'export' }, { label: 'Import', value: 'import' });
    if (bk) buttons.push({ label: 'Undo (use the backup)', value: 'undo' });
    for (const d of dead.slice(0, 3)) buttons.push({ label: 'Restore ' + d.name, value: 'restore:' + d.id });
    buttons.push({ label: 'Delete everything', value: 'wipe', danger: true });
    const v = await modal(rootEl, { title: 'My data', body, buttons, cancel: 'close' });
    if (v === 'persist') { await keepMyData(); dataPanel(); }
    else if (v === 'export') doExport();
    else if (v === 'import') doImport();
    else if (v === 'undo') undoBackup();
    else if (v === 'wipe') deleteEverything();
    else if (typeof v === 'string' && v.startsWith('restore:')) { const ok = P().restoreRevision(v.slice(8), 0); toast(app, ok ? 'Profile restored.' : 'Could not restore it (profile limit?).'); render(); }
  }
  async function undoBackup() {
    const ok = await confirmBox(rootEl, { title: 'Go back?', text: 'Put back everything as it was before the last import or delete-everything? What you have now is replaced.', ok: 'Yes, go back', cancel: 'No' });
    if (!ok) return;
    const r = P().undoBackup();
    toast(app, r.ok ? 'Back to how it was.' : (r.error || 'Could not undo.')); view = 'list'; detailId = null; render(null);
  }
  async function deleteEverything() {
    const n = P().listProfiles().length;
    const a = await confirmBox(rootEl, { title: 'Delete everything?', text: 'This deletes ALL ' + n + ' profile' + (n === 1 ? '' : 's') + ' with their records, trophies, badges, online passwords and the Single Player progress from this browser. A backup is kept so you can still go back with My data > Undo.', ok: 'Delete everything', danger: true });
    if (!a) return;
    const b = await confirmBox(rootEl, { title: 'Really delete everything?', text: 'Last chance. Everything listed above will be removed.', ok: 'YES, delete it all', cancel: 'NO, keep it', danger: true });
    if (!b) return;
    const ok = P().deleteEverything();
    toast(app, ok ? 'Everything deleted. My data > Undo brings it back.' : 'Could not delete (read-only).');
    view = 'list'; detailId = null; render(null);
  }
  /** the last 5 versions kept of a profile (before every edit, reset, import and delete): put one back */
  async function revisions(p) {
    const list = P().listHistory ? P().listHistory(p.id) : [];
    if (!list.length) { await modal(rootEl, { title: 'Earlier versions', body: 'No earlier versions of ' + p.name + ' yet. One is kept just before every edit, reset, import and delete (the last 5).' }); return; }
    const body = h('div', { class: 'pf-data' }, list.map((r) => h('div', { class: 'pf-kv' }, h('b', { text: '#' + (r.index + 1) }), h('span', { text: fmtDate(r.at) + '  -  ' + (/^before/.test(r.reason) ? r.reason : 'before ' + r.reason) + '  -  ' + r.name + ', ' + r.matches + ' matches' }))),
      h('div', { class: 'pf-note', text: 'Restoring puts that version back. The version you have now is kept too, so you can go forward again.' }));
    const v = await modal(rootEl, { title: 'Earlier versions of ' + p.name, body, buttons: [{ label: 'Close', value: null, focus: true }, ...list.map((r) => ({ label: 'Restore #' + (r.index + 1), value: r.index }))], cancel: null });
    if (v === null || v === undefined) return;
    const ok = P().restoreRevision(p.id, v);
    toast(app, ok ? 'Restored version #' + (v + 1) + ' of ' + p.name + '.' : 'Could not restore it.');
    render(null);
  }
  function exportOne(p) {
    const name = 'backyardsmash-profile-' + (p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'player') + '-' + stampDay() + '.json';
    try { downloadText(name, P().exportProfile(p.id)); toast(app, 'Exported ' + p.name + ' to ' + name); } catch (e) { toast(app, 'Export failed: ' + (e && e.message || e)); }
  }
  const stampDay = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  // ---------------- RECORDS tab (pages of records.js buildRecordPages)
  let recPage = 0;
  function tabRecords(p) {
    const pages = buildRecordPages(p, { kidName: (id) => kidName(app, id) });
    if (recPage >= pages.length) recPage = 0;
    const pg = pages[recPage];
    const nav = h('div', { class: 'pf-pager' },
      h('button', { class: 'btn small', type: 'button', 'data-nav': true, 'data-key': 'rec-prev', text: '<', onclick: () => { recPage = (recPage + pages.length - 1) % pages.length; render('rec-prev'); } }),
      pages.map((q, i) => h('button', { class: 'btn small' + (i === recPage ? ' go' : ''), type: 'button', 'data-nav': true, 'data-key': 'rec-' + i, text: q.id === 'recent' ? 'Recent ' + q.title.replace('RECENT ', '') : q.title[0] + q.title.slice(1).toLowerCase(), onclick: () => { recPage = i; render('rec-' + i); } })),
      h('button', { class: 'btn small', type: 'button', 'data-nav': true, 'data-key': 'rec-next', text: '>', onclick: () => { recPage = (recPage + 1) % pages.length; render('rec-next'); } }));
    const out = [nav, h('h3', { class: 'pf-h2', text: pg.title })];
    if (pg.rows.length) out.push(h('div', { class: 'pf-rows' }, pg.rows.map((r) => h('div', { class: 'pf-row2 ' + (r.tone || '') }, h('span', { class: 'k', text: r.label }), h('span', { class: 'v', text: r.value })))));
    if (pg.recent) out.push(pg.recent.length ? h('div', { class: 'pf-list' }, pg.recent.map(historyRow)) : h('div', { class: 'pf-empty', text: 'No recent matches.' }));
    if (pg.note) out.push(h('div', { class: 'pf-note', text: pg.note }));
    if (pg.resettable) out.push(h('div', { class: 'pf-yn' },
      h('button', { class: 'btn go', type: 'button', 'data-nav': true, 'data-nav-default': true, 'data-key': 'rec-no', text: 'NO, keep my record', onclick: () => { recPage = 0; render('rec-0'); } }),
      h('button', { class: 'btn danger', type: 'button', 'data-nav': true, 'data-key': 'rec-yes', text: 'YES, reset my record', onclick: async () => { await resetStats(p, true); recPage = 0; render('rec-0'); } })));
    return out;
  }

  // ---------------- TROPHIES tab (derived from the record, never stored; only the card's chosen trophy is stored)
  function medal(t, earned, big) { return h('span', { class: 'pf-medal' + (big ? ' lg' : '') + (earned ? '' : ' locked'), style: earned ? { '--g': GRADE_COLORS[t.grade] } : null, title: earned ? t.name : 'Locked', text: earned ? t.icon : '?' }); }
  function tabTrophies(p) {
    const c = trophyCase(p), got = c.filter((r) => r.earned).length, gc = gradeCounts(p), shown = shownTrophy(p);
    return [
      h('div', { class: 'pf-count', style: { marginBottom: '8px' }, text: got + ' of ' + c.length + ' earned   (green ' + gc[1] + ', blue ' + gc[2] + ', purple ' + gc[3] + ', gold ' + gc[4] + ')' }),
      h('div', { class: 'pf-note', text: 'Trophies are worked out from your record, so they can never disagree with it (a reset takes them away). Pick one to show on your Trainer Card.' }),
      h('div', { class: 'pf-trophies' }, c.map((r) => {
        const t = r.trophy;
        return h('button', { class: 'pf-trophy' + (r.earned ? '' : ' locked') + (shown === t.id ? ' shown' : ''), type: 'button', 'data-nav': true, 'data-key': 'tr-' + t.id, title: t.rule,
          onclick: () => { if (!r.earned) { toast(app, t.name + ': ' + t.rule + ' (' + r.have + '/' + r.need + ')'); return; } const r2 = P().setCard(p.id, { trophy: shown === t.id ? null : t.id }); toast(app, r2.ok ? (shown === t.id ? 'Trophy removed from your card.' : t.name + ' is on your card.') : r2.message); } },
          medal(t, r.earned), h('div', { class: 'trn' }, h('b', { text: r.earned ? t.name : '???' }), h('span', { class: 'trd', text: t.rule }),
            h('span', { class: 'trp' }, h('span', { class: 'pf-bar' }, h('i', { style: { width: Math.round(100 * r.have / r.need) + '%' } })), ' ' + r.have + '/' + r.need + (r.earned ? '  ' + GRADE_NAMES[t.grade] : ''))),
          shown === t.id ? h('span', { class: 'pf-onc', text: 'ON CARD' }) : null);
      })),
    ];
  }

  // ---------------- TRAINER CARD tab
  function cycler(label, options, getV, setV, key) {
    const idx = () => Math.max(0, options.findIndex((o) => o.v === getV()));
    const vEl = h('span', { class: 'v' });
    const el = h('button', { class: 'pf-cycle', type: 'button', 'data-nav': true, 'data-nav-adjust': true, 'data-key': key }, h('b', { text: label }), h('span', { class: 'ar', 'data-d': '-1', text: '<' }), vEl, h('span', { class: 'ar', 'data-d': '1', text: '>' }));
    const show = () => { vEl.textContent = options[idx()].label; };
    const step = (d) => { setV(options[(idx() + d + options.length) % options.length].v); show(); };
    el.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('.ar'); step(a ? +a.dataset.d : 1); });
    el.addEventListener('nav-adjust', (e) => { e.stopPropagation(); step(e.detail.dir); });
    show();
    return el;
  }
  function trainerCard(p) {
    const card = cardOf(p), col = cardColors(card), tid = shownTrophy(p), t = tid ? trophyById(tid) : null;
    const partner = card.partner || p.favKid, o = onlineRecord(p.stats), s = p.stats;
    return h('div', { class: 'pf-tcard', style: { '--bg': col.bg.c, '--trim': col.trim.c } },
      h('div', { class: 'tc-top' }, h('b', { text: 'BACKYARD TRAINER CARD' }), h('span', { text: card.made ? 'FINISHED' : 'DRAFT' })),
      h('div', { class: 'tc-main' },
        portrait(app, p.avatarKid, 92),
        h('div', { class: 'tc-info' }, h('div', { class: 'tc-name', text: p.name }),
          h('div', { text: s.wins + 'W  ' + s.losses + 'L' + (s.draws ? '  ' + s.draws + 'D' : '') + (s.forfeits ? '  ' + s.forfeits + 'F' : '') + '   (' + s.matches + ' matches)' }),
          h('div', { text: 'Online ' + o.w + 'W  ' + o.l + 'L' + (o.f ? '  ' + o.f + 'F' : '') }),
          h('div', { text: 'Best streak ' + (s.bestStreak | 0) + '   Badges ' + Object.keys(p.badges).length })),
        h('div', { class: 'tc-side' }, partner ? h('div', { class: 'tc-partner' }, portrait(app, partner, 56), h('small', { text: 'PARTNER' })) : null,
          t ? h('div', { class: 'tc-trophy' }, medal(t, true, true), h('small', { text: t.name })) : h('div', { class: 'tc-trophy' }, medal({ grade: 0, icon: '' }, false, true), h('small', { text: 'no trophy' })))));
  }
  function tabCard(p) {
    const card = cardOf(p), earned = trophyCase(p).filter((r) => r.earned).map((r) => r.trophy);
    const set = (patch) => { const r = P().setCard(p.id, patch); if (!r.ok) toast(app, r.message || 'Could not change the card.'); };
    const kids = kidList(app);
    return [
      trainerCard(p),
      h('div', { class: 'pf-cycles', style: { marginTop: '10px' } },
        cycler('Background', CARD_BGS.map((b, i) => ({ v: i, label: b.name })), () => card.bg == null ? 0 : card.bg, (v) => set({ bg: v }), 'cd-bg'),
        cycler('Trim', CARD_TRIMS.map((b, i) => ({ v: i, label: b.name })), () => card.trim == null ? 0 : card.trim, (v) => set({ trim: v }), 'cd-trim'),
        cycler('Partner', [{ v: null, label: p.favKid ? 'Favourite (' + kidName(app, p.favKid) + ')' : 'None' }, ...kids.map((k) => ({ v: k.id, label: kidName(app, k.id) }))], () => card.partner, (v) => set({ partner: v }), 'cd-partner'),
        cycler('Trophy', [{ v: null, label: 'None' }, ...earned.map((t) => ({ v: t.id, label: t.name }))], () => (shownTrophy(p) || null), (v) => set({ trophy: v }), 'cd-trophy')),
      h('div', { class: 'pf-yn' },
        h('button', { class: 'btn' + (card.made ? '' : ' go'), type: 'button', 'data-nav': true, 'data-key': 'cd-made', text: card.made ? 'Card finished (press to reopen it)' : 'Finish my card', onclick: () => { set({ made: !card.made }); toast(app, card.made ? 'Card reopened.' : 'Card finished. You earned the TRAINER CARD trophy.'); } })),
      h('div', { class: 'pf-note', text: 'The card shows on your profile. Your avatar, favourite kid and costume picks come from Edit.' }),
    ];
  }

  // ---------------- ONLINE tab (coach name + password; edit them in Edit)
  let showPw = false;
  function credsOf(p) {
    try {
      const i = P().activeSlots().indexOf(p.id);
      const c = i >= 0 ? P().onlineCreds(i) : null;
      if (c && c.profileId === p.id) return c;
      const live = P().get(p.id);
      return { name: (live && live.online && live.online.coach) || p.name, pw: (live && live.online && live.online.pw) || '(made when you first sign in)' };
    } catch (e) { return { name: p.name, pw: '' }; }
  }
  function tabOnline(p) {
    const o = onlineRecord(p.stats), cr = credsOf(p);
    const mine = P().onlineProfileId && P().onlineProfileId() === p.id;
    return [
      h('div', { class: 'pf-tiles' },
        tile('Online record', o.w + 'W - ' + o.l + 'L', o.f ? o.f + ' forfeit' + (o.f === 1 ? '' : 's') + ' (not a loss)' : 'vs people, in the lobby'),
        tile('Coach name', cr.name, 'What other players see'),
        tile('Password', showPw ? cr.pw : '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022', 'For the Football coach sign-in')),
      h('div', { class: 'pf-yn' },
        h('button', { class: 'btn', type: 'button', 'data-nav': true, 'data-key': 'on-show', text: showPw ? 'Hide password' : 'Show password', onclick: () => { showPw = !showPw; render('on-show'); } }),
        h('button', { class: 'btn', type: 'button', 'data-nav': true, 'data-key': 'on-edit', text: 'Edit name / password', onclick: () => goEdit(p.id) }),
        h('button', { class: 'btn' + (mine ? ' on' : ' go'), type: 'button', 'data-nav': true, 'data-key': 'on-use', text: mine ? 'Records my online matches' : 'Use for my online matches', onclick: () => { P().setOnlineProfile(p.id); toast(app, p.name + ' records your online matches now.'); render('on-use'); } })),
      h('div', { class: 'pf-note', text: 'Your coach name starts as your profile name and your password is made for you. The lobby shows your coach name and your online record (wins-losses) beside it. Online matches against people are recorded under the profile marked above; a forfeit is its own count.' }),
    ];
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
    const ok = await confirmBox(rootEl, { title: 'Delete profile?', text: 'Delete "' + p.name + '" with its ' + p.stats.matches + ' recorded matches, ' + Object.keys(p.badges).length + ' badges, trophies and all costume picks? You can bring it back from My data.', ok: 'Delete', danger: true });
    if (!ok) return;
    P().remove(p.id);
    toast(app, 'Deleted ' + p.name);
    view = 'list'; detailId = null; render(null);
  }
  async function resetStats(p, already) {
    const ok = already ? true : await confirmBox(rootEl, { title: 'Reset stats?', text: 'Clear the record, history, badges and trophies of "' + p.name + '"? The name, avatar, card and costume picks stay. You can bring it back from My data.', ok: 'Reset', danger: true });
    if (!ok) return;
    P().resetStats(p.id);
    toast(app, 'Record reset for ' + p.name);
  }
  function doExport() {
    const list = P().listProfiles();
    if (!list.length) { toast(app, 'Nothing to export: no profiles yet.'); return; }
    const d = new Date(), stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const name = 'backyardsmash-profiles-' + stamp + '.json';
    try { downloadText(name, P().exportAll()); toast(app, 'Exported ' + list.length + ' profile' + (list.length === 1 ? '' : 's') + ' and your Single Player progress to ' + name); } catch (e) { toast(app, 'Export failed: ' + (e && e.message === 'size' ? 'the file would be too large' : e && e.message || e)); }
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
      if (file.size > 4 * 1024 * 1024) { await modal(rootEl, { title: 'Import failed', body: 'That file is too large to be a profile file (more than 4 MB).' }); return; }
      const text = await file.text();
      let mode = 'merge', ignore = false;
      for (;;) {
        const pv = P().previewImport(text, { mode });
        if (!pv.ok) { await modal(rootEl, { title: 'Import failed', body: pv.errors.join('\n') || 'Unknown error.' }); return; }
        const bad = pv.checksum === 'mismatch';
        const body = h('div', { class: 'pf-data' },
          h('div', { class: 'pf-kv' }, h('b', { text: 'File' }), h('span', { text: file.name + '  (' + bytesText(pv.bytes) + ')' })),
          h('div', { class: 'pf-kv' }, h('b', { text: 'Check' }), h('span', { class: bad ? 'bad' : pv.checksum === 'ok' ? 'good' : '', text: pv.checksum === 'ok' ? 'Checksum OK: the file is exactly as it was exported.' : bad ? 'CHECKSUM DOES NOT MATCH: the file was changed or damaged after it was exported.' : 'No checksum (an older file).' })),
          h('div', { class: 'pf-kv' }, h('b', { text: 'Mode' }), h('span', { text: mode === 'merge' ? 'MERGE: adds new profiles, replaces ones with the same id. Yours: ' + P().listProfiles().length + '.' : 'REPLACE ALL: your ' + pv.willRemove + ' current profile' + (pv.willRemove === 1 ? ' is' : 's are') + ' removed first.' })),
          h('div', { class: 'pf-kv' }, h('b', { text: 'Profiles' }), h('span', { text: pv.profiles.map((r) => r.name + ' (' + r.matches + ' matches) ' + (r.status === 'new' ? 'NEW' : r.status === 'replaces' ? 'REPLACES ' + r.current.name + ' (' + r.current.matches + ' matches)' : 'SKIPPED: profile limit')).join('\n'), style: { whiteSpace: 'pre-line' } })),
          h('div', { class: 'pf-kv' }, h('b', { text: 'Single Player' }), h('span', { text: pv.story ? 'Progress is in the file and is imported too.' : 'No Single Player progress in the file.' })),
          h('div', { class: 'pf-note', text: 'A backup of everything you have now is made first, so you can still go back (My data > Undo).' }));
        const buttons = [{ label: 'Cancel', value: null, focus: true }, mode === 'merge' ? { label: 'Switch to Replace all', value: 'toreplace' } : { label: 'Switch to Merge', value: 'tomerge' }];
        buttons.push(bad ? { label: 'Import anyway', value: 'go', danger: true } : { label: mode === 'merge' ? 'Merge' : 'Replace all', value: 'go', primary: mode === 'merge', danger: mode === 'replace' });
        const v = await modal(rootEl, { title: 'Import preview', body, buttons, cancel: null });
        if (v === 'toreplace') { mode = 'replace'; continue; }
        if (v === 'tomerge') { mode = 'merge'; continue; }
        if (v !== 'go') return;
        ignore = bad; break;
      }
      const r = P().importAll(text, { mode, ignoreChecksum: ignore });
      if (!r.ok) { await modal(rootEl, { title: 'Import failed', body: r.errors.join('\n') || 'Unknown error.' }); return; }
      toast(app, 'Imported: ' + r.added + ' added, ' + r.replaced + ' updated' + (r.skipped ? ', ' + r.skipped + ' skipped' : '') + (r.story ? ', Single Player progress too' : '') + '. My data > Undo goes back.');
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
      try { if (P().probeStorage) P().probeStorage(); if (P().checkPersisted) P().checkPersisted().catch(() => {}); } catch (e) { /* ignore */ }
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
