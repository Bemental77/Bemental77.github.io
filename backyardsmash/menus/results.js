// menus/results.js — placements + per-player KOs / falls / damage; reports to app.profiles.recordMatch(...).
import { app, h } from '../app.js';

const ORD = ['', '1st', '2nd', '3rd', '4th'];
let recordedFor = null;

app.registerScreen('results', {
  title: 'Results',
  noHistory: true,
  backTo: 'main',
  mount(el, params) {
    const { results = [], config = app.lastConfig || {}, durationSec = 0 } = params || {};
    const plan = slot => (config.players || []).find(p => p.slot === slot) || {};
    const rows = [...results].sort((a, b) => (a.placement || 9) - (b.placement || 9) || a.slot - b.slot);
    // record once per result object (the screen can be re-mounted)
    let recNote = '';
    if (rows.length && recordedFor !== results) {
      recordedFor = results;
      try {
        if (config.noStats) recNote = 'Practice match: not recorded.';
        else if (app.profiles && typeof app.profiles.recordMatch === 'function' && !app.profiles.stub) {
          const out = app.profiles.recordMatch(results, config, { durationSec }) || [];
          if (out.length) {
            recNote = 'Recorded for: ' + out.map(o => o.name + (o.win ? ' (win)' : ' (loss)')).join(', ');
            out.forEach(o => (o.newBadges || []).forEach(b => app.toast('Badge unlocked for ' + o.name + ': ' + b.name, 4200)));
          } else recNote = 'No profile players in this match (Guest / CPU are not recorded).';
        } else recNote = 'profiles.js not loaded: nothing recorded.';
      } catch (e) { console.error('[results] recordMatch', e); recNote = 'recordMatch failed: ' + (e && e.message || e); }
    }
    const winner = rows[0];
    const wPlan = winner ? plan(winner.slot) : {};
    const wKid = winner ? app.kid(winner.kidId) : null;
    const cards = rows.map(r => {
      const p = plan(r.slot), kid = app.kid(r.kidId || p.kidId), sc = app.slotColors[r.slot] || '#888';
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
      h('div', { class: 'sel-foot', style: { justifyContent: 'center' } },
        h('div', { class: 'btn big go', 'data-nav': true, 'data-nav-default': true, text: 'Rematch', onclick: () => app.startMatch({ ...config, startedAt: Date.now() }) }),
        h('div', { class: 'btn big', 'data-nav': true, text: 'Change characters', onclick: () => app.go('select', {}, { stack: ['main'] }) }),
        h('div', { class: 'btn big', 'data-nav': true, text: 'Stage select', onclick: () => app.go('stages', {}, { stack: ['main', 'select'] }) }),
        h('div', { class: 'btn big', 'data-nav': true, text: 'Main menu', onclick: () => app.go('main', {}, { stack: [] }) })));
    app.music('results');
    try { app.sfx('cheer'); } catch (e) { /* ignore */ }
  },
});
