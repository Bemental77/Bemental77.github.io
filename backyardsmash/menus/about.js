// menus/about.js — ABOUT / YOUR DATA (JOB D), like the ABOUT pages of Pokemon Arena (hub_model.js ABOUT_PAGES): plain statements that are true of this build,
// and a YOUR DATA page that lists what this browser really holds for the game (read live from localStorage / sessionStorage, with sizes) and lets you delete
// what is yours to delete (YES / NO first). Profiles and records are managed on the Profiles screen.
import { app, h } from '../app.js';
import { Resume, storageOk } from '../resume.js';

const KEYS = [
  ['bys.settings.v1', 'Options', 'Volume, stocks, time limit, CPU level, touch settings, mute.', null],
  ['bys.profiles.v1', 'Profiles and records', 'Your profiles, wins, records and badges. Manage or export them on the Profiles screen.', 'profiles'],
  ['bys.story.v1', 'Single Player progress', 'Adventure and Classic: your fighter and the chapter you reached.', 'clear'],
  ['bys.resume.v1', 'Match in progress', 'The match saved while you play (the input log, so it can be rebuilt after a reload).', 'clear'],
  ['bys.lastmatch.v1', 'Last VS setup', 'The fighters, stage and rules of your last VS match, for "play it again".', 'clear'],
  ['bys.controls.v1', 'Controls', 'Keys and buttons you changed in the Controls panel.', 'clear'],
];
const PAGES = [
  ['ABOUT', ['Backyard Kids Smash is a side-view platform fighter with the Backyard kids: up to 4 players on keyboards, gamepads or touch, with CPU fighters filling the empty slots.',
    'It runs entirely in this browser. Nothing you play or save is uploaded. Only online play sends anything: your name in the lobby, and your button presses during a match.',
    'Backyard Football on this site is the real game (ScummVM) in its own page, with its own online mode. It is separate from everything listed under YOUR DATA.']],
  ['HOW A MATCH WORKS', ['Every match is a simulation that steps 60 times a second and always gives the same result for the same inputs (it uses no random numbers except one seeded generator, and its own maths in place of the browser\'s).',
    'That is what makes two things possible: a match can be SAVED as just its seed and your button presses and rebuilt exactly after a reload, and an ONLINE match only has to send button presses, not the game.']],
  ['PLAY ONLINE', ['Anyone online in the lobby who agrees can play you. Both games run the same match at the same moment and swap inputs; if one input has not arrived yet the match waits (it never guesses).',
    'The games compare a fingerprint of the match every half second. If they ever disagree, the match is stopped as "out of sync" rather than letting two different matches carry on.',
    'An online match cannot be resumed: reloading the page closes your connection to the other player, who is told you left. Single Player and VS matches on this device can resume.']],
  ['SAVE AND RESUME', ['A Smash match in progress is saved every second (and when the page is hidden or closed). Reload the page, or come back tomorrow, and Continue offers Resume.',
    'Resume rebuilds the match from the saved seed and inputs at full speed, then checks that the result equals the saved state (tick, every fighter\'s position, damage and stocks) before it lets you play. If it does not match, for example because the game was updated, the save is discarded and you are told.',
    'Continue also takes you back to the Adventure or Classic chapter you reached, or the last VS setup. Quitting a match on purpose, or finishing it, drops its save.']],
  ['YOUR DATA', null],
];

app.registerScreen('about', {
  title: 'About',
  backTo: 'main',
  mount(el, params) {
    let page = Math.max(0, Math.min(PAGES.length - 1, (params && params.page) | 0));
    const body = h('div', { class: 'panel about-body', style: { flex: '1', overflow: 'auto', minHeight: '0' } });
    const nav = h('div', { class: 'sel-foot' });
    const bytes = (n) => (n < 1024 ? n + ' bytes' : (n / 1024).toFixed(1) + ' KB');
    const read = (st, k) => { try { const v = st.getItem(k); return v == null ? null : v.length; } catch (e) { return null; } };

    function yourData() {
      const rows = KEYS.map(([k, name, desc, act]) => {
        const n = read(localStorage, k);
        const btn = n == null ? null : act === 'profiles' ? h('div', { class: 'btn small', 'data-nav': true, role: 'button', text: 'Open Profiles', onclick: () => app.go('profiles') })
          : act === 'clear' ? h('div', { class: 'btn small danger', 'data-nav': true, role: 'button', text: 'Delete', onclick: async () => {
            if (!(await app.yesNo('Delete "' + name + '" from this browser?', { yes: 'YES, DELETE', no: 'NO, KEEP IT', detail: desc }))) return;
            try { localStorage.removeItem(k); } catch (e) { /* ignore */ }
            if (k === 'bys.controls.v1') { try { const m = await import('../engine/input.js'); m.resetBindings('all'); } catch (e) { /* ignore */ } }
            app.toast('"' + name + '" deleted'); paint();
          } }) : null;
        return h('tr', null, h('td', null, h('b', { text: name }), h('div', { class: 'hint', text: desc })), h('td', { text: n == null ? 'nothing saved' : bytes(n) + ' (' + k + ')' }), h('td', null, btn));
      });
      const online = (() => { try { return sessionStorage.getItem('bys.resume.online') ? 'an online match was in progress in this tab' : null; } catch (e) { return null; } })();
      return [
        h('p', { class: 'story-line', text: 'Everything the game keeps stays in THIS browser on THIS device. Nothing is sent anywhere except what online play needs (your name in the lobby, your button presses in a match). Clearing this site\'s data in your browser erases all of it.' }),
        storageOk() ? null : h('p', { class: 'bad', text: 'NOT SAVED: this browser is not letting the page store anything (private mode or storage turned off), so nothing here can be kept or resumed.' }),
        h('table', { class: 'about-data', style: { width: '100%', borderCollapse: 'collapse' } }, h('tbody', null, ...rows)),
        h('p', { class: 'hint', text: 'Backyard Football runs in its own page and keeps nothing in this list. ' + (online ? 'Right now: ' + online + '.' : '') }),
      ];
    }
    function paint() {
      const [title, lines] = PAGES[page];
      body.replaceChildren(h('h2', { text: title + '  (' + (page + 1) + '/' + PAGES.length + ')' }), ...(lines ? lines.map(t => h('p', { class: 'story-line', text: t })) : yourData()));
      body.scrollTop = 0;
      try { app.announce && app.announce(title + ', page ' + (page + 1) + ' of ' + PAGES.length); } catch (e) { /* ignore */ }
      nav.replaceChildren(
        h('div', { class: 'btn', 'data-nav': true, role: 'button', 'data-nav-disabled': page === 0 ? true : null, text: 'Previous', onclick: () => { if (page > 0) { page--; paint(); } } }),
        h('div', { class: 'btn', 'data-nav': true, role: 'button', 'data-nav-default': true, 'data-nav-disabled': page === PAGES.length - 1 ? true : null, text: 'Next', onclick: () => { if (page < PAGES.length - 1) { page++; paint(); } } }),
        h('div', { class: 'grow' }),
        h('div', { class: 'btn', 'data-nav': true, role: 'button', text: 'Back', onclick: () => app.back() }));
      app.nav.ensureFocus();
    }
    el.append(h('div', { class: 'topbar' }, h('h1', { text: 'About' }), h('div', { class: 'grow' }), h('div', { class: 'hint', text: 'How the game works, and where your data is kept.' })), body, nav);
    paint();
    app.music('menu');
  },
});
