// menus/results.js — placements + per-player KOs / falls / damage; reports the finished match to app.profiles (records, badges, trophies).
// recordFinished() is the ONE place a Smash VS / Single Player match is recorded: this screen calls it, and so does the Single Player hook (the story screens replace this screen
// for story matches, so the hook is wrapped below). It is idempotent: the same match (same config.startedAt) folds once, even if the screen is mounted twice.
import { app, h } from '../app.js';
import { localMatchId, calloutText } from '../records.js';

const ORD = ['', '1st', '2nd', '3rd', '4th'];
const idOf = new WeakMap();
let recordedFor = null;

/** -> { out: [result row per recorded profile], note: 'Recorded for ...' } ; tells the player about new badges / trophies / records with a toast each */
export function recordFinished(results, config, durationSec) {
  config = config || {};
  const P = app.profiles;
  if (config.noStats || config.practice) return { out: [], note: 'Practice match: not recorded.' };
  if (!P || typeof P.recordMatch !== 'function' || P.stub) return { out: [], note: 'profiles.js not loaded: nothing recorded.' };
  let matchId = config.matchId;
  if (!matchId) {
    matchId = idOf.get(results);
    if (!matchId) {
      const sig = (config.players || []).map(p => (p.kidId || '') + (p.controller === 'cpu' ? 'c' : 'h')).join('').replace(/[^A-Za-z0-9]/g, '').slice(0, 20);
      matchId = localMatchId({ game: 'smash', startedAt: config.startedAt || Date.now(), salt: config.startedAt ? sig : sig + Math.floor(Math.random() * 1e6).toString(36) });
      idOf.set(results, matchId);
    }
  }
  const out = P.recordMatch(results, config, { durationSec, matchId }) || [];
  const fresh = out.filter(o => !o.duplicate);
  fresh.forEach(o => {
    (o.newBadges || []).forEach(b => app.toast('Badge unlocked for ' + o.name + ': ' + b.name, 4200));
    (o.newTrophies || []).forEach(t => app.toast('Trophy for ' + o.name + ': ' + t.name, 4200));
  });
  const note = !out.length ? 'No profile players in this match (Guest / CPU are not recorded).' : 'Recorded for: ' + out.map(o => o.name + ({ w: ' (win)', l: ' (loss)', d: ' (draw)', f: ' (forfeit)' }[o.res] || '') + (o.duplicate ? ' (already counted)' : '')).join(', ');
  return { out: fresh, note };
}

// Single Player: menus/battle.js hands story matches to app.storyHook instead of this screen; record them before the story screens take over.
(function wrapStoryHook() {
  let hook = app.storyHook;
  const wrap = f => (typeof f !== 'function' || f._rec) ? f : Object.assign((results, cfg, dur) => { try { recordFinished(results, cfg, dur); } catch (e) { console.error('[results] story record', e); } return f(results, cfg, dur); }, { _rec: true });
  hook = wrap(hook);
  try { Object.defineProperty(app, 'storyHook', { configurable: true, enumerable: true, get: () => hook, set: f => { hook = wrap(f); } }); } catch (e) { console.error('[results] could not wrap storyHook', e); }
})();

app.registerScreen('results', {
  title: 'Results',
  noHistory: true,
  backTo: 'main',
  mount(el, params) {
    const { results = [], config = app.lastConfig || {}, durationSec = 0 } = params || {};
    const plan = slot => (config.players || []).find(p => p.slot === slot) || {};
    const rows = [...results].sort((a, b) => (a.placement || 9) - (b.placement || 9) || a.slot - b.slot);
    // record once per match (the screen can be re-mounted; the match id makes it idempotent anyway)
    let recNote = '', callouts = [];
    if (rows.length && recordedFor !== results) {
      recordedFor = results;
      try {
        const r = recordFinished(results, config, durationSec);
        recNote = r.note;
        for (const o of r.out) for (const c of (o.callouts || [])) callouts.push(o.name + ': ' + calloutText(c));
        callouts.forEach(t => app.toast(t, 4200));
      } catch (e) { console.error('[results] recordMatch', e); recNote = 'recordMatch failed: ' + (e && e.message || e); }
    } else if (rows.length) recNote = 'This match is already in the record.';
    const winner = rows[0];
    const wPlan = winner ? plan(winner.slot) : {};
    const wKid = winner ? app.kid(winner.kidId) : null;
    const cards = rows.map(r => {
      const p = plan(r.slot), kid = app.kid(r.kidId || p.kidId), sc = app.slotColors[r.slot] || '#7c767b';
      const card = h('div', { class: 'res-card' + (r.placement === 1 ? ' first' : '') },
        h('div', { class: 'place', text: ORD[r.placement] || String(r.placement) }),
        kid ? app.imgEl(kid.portrait, { cls: 'portrait', alt: app.kidName(kid) }) : h('div', { class: 'img-missing portrait', text: 'asset missing: kids.json' }),
        h('div', { class: 'nm', text: (p.name || 'P' + (r.slot + 1)) + ' - ' + (kid ? app.kidName(kid) : r.kidId) }),
        h('div', { class: 'hint', text: 'P' + (r.slot + 1) + (p.controller === 'cpu' ? ' - CPU level ' + (p.cpuLevel || '?') : ' - ' + app.ctrlName(p.controller)) + (p.team != null ? ' - team ' + p.team : '') }),
        h('table', null, h('tbody', null,
          ...[['KOs', r.kos], ['Falls', r.falls], ['Damage dealt', Math.round(r.damageDealt || 0) + '%'], ['Stocks left', r.stocksLeft], ['Final damage', Math.round(r.percent || 0) + '%']].map(([a, b]) => h('tr', null, h('td', { text: a }), h('td', { text: b == null ? '-' : String(b) }))))));
      card.style.setProperty('--sc', sc);
      return card;
    });
    el.append(
      h('div', { class: 'res-head' },
        h('h1', { text: rows.length ? (winner && wPlan.team != null ? 'Team ' + ['Red', 'Blue', 'Green', 'Yellow'][wPlan.team] + ' wins!' : ((wPlan.controller === 'cpu' ? 'CPU P' + ((winner.slot || 0) + 1) : (wPlan.name || 'P' + ((winner && winner.slot || 0) + 1))) + ' wins!')) : 'No results' }),
        h('div', { class: 'hint', text: (config.stage ? config.stage.name + ' - ' : '') + 'match length ' + Math.floor(durationSec / 60) + ':' + String(durationSec % 60).padStart(2, '0') + (wKid ? ' - ' + app.kidName(wKid) + ' takes it' : '') })),
      rows.length ? h('div', { class: 'res-list' }, cards) : h('div', { class: 'missing-note', text: 'The battle ended without results (engine did not provide battle.results).' }),
      h('div', { class: 'hint', style: { textAlign: 'center', padding: '4px' }, text: recNote }),
      callouts.length ? h('div', { class: 'res-callouts', style: { textAlign: 'center', color: 'var(--accent, #f8f000)', fontWeight: '900', padding: '2px' } }, callouts.map(t => h('div', { text: t }))) : null,
      h('div', { class: 'sel-foot', style: { justifyContent: 'center' } },
        h('div', { class: 'btn big go', 'data-nav': true, 'data-nav-default': true, text: 'Rematch', onclick: () => app.startMatch({ ...config, startedAt: Date.now() }) }),
        h('div', { class: 'btn big', 'data-nav': true, text: 'Change characters', onclick: () => app.go('select', {}, { stack: ['main'] }) }),
        h('div', { class: 'btn big', 'data-nav': true, text: 'Stage select', onclick: () => app.go('stages', {}, { stack: ['main', 'select'] }) }),
        h('div', { class: 'btn big', 'data-nav': true, text: 'Main menu', onclick: () => app.go('main', {}, { stack: [] }) })));
    app.music('results');
    try { app.sfx('cheer'); } catch (e) { /* ignore */ }
  },
});
