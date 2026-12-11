// menus/main.js — main menu + "Dev" corner (controller test link, asset/module status).
import { app, h } from '../app.js';
import { Resume } from '../resume.js';
import { ADVENTURE } from './story.js';   // the help text counts the chapters from the story data itself, so it can never disagree with it

let offs = [], helpObs = null;

// one help line under the rows (like Pokemon Arena's per-row help): it follows whichever row has the focus (keyboard, pad or mouse)
const css = document.createElement('style');
css.textContent = '.screen-main .menu-col { overflow-y: auto; gap: 6px; padding-right: 4px; justify-content: flex-start; align-content: start; } .screen-main .menu-col > .menu-help { grid-column: 1 / -1; } .screen-main .menu-col .menu-logo { max-width: min(60%, 360px); width: auto; height: auto; object-fit: contain; } .screen-main .menu-col .menu-logo { flex: none; max-height: 56px; } .screen-main .menu-col .btn { min-height: 42px; padding-top: 4px; padding-bottom: 4px; font-size: 27px; font-family: bysmid; flex: none; } .screen-main .menu-col h1 { font-size: 38px; } .menu-help { flex: none; min-height: 34px; padding: 6px 10px; border-left: 4px solid var(--accent); background: #044000; color: var(--text); font-size: 19px; font-family: bysbody; line-height: 1.15; border-radius: 0; position: sticky; bottom: 0; }';
document.head.append(css);

const HELP = {
  continue: 'Pick up where you left off: a match in progress, the Adventure or Classic at your saved chapter, or the last VS setup.',
  single: 'Adventure: a story in ' + ADVENTURE.length + ' chapters up to Dan the Man. Classic: a gauntlet of fights. Your progress is saved in this browser.',
  smash: 'Up to 4 players on keyboards, gamepads or touch, with CPUs to fill the slots. Pick fighters, then a stage.',
  football: 'The real Backyard Football, in its own page: play the CPU, or play online against whoever is in the lobby.',
  online: 'Play Smash against anyone who is online and agrees. Online matches cannot be resumed after a reload.',
  testlab: 'Look at every kid, animation and costume, or start a quick test fight.',
  profiles: 'Create or switch profiles, and see your wins, records and badges.',
  options: 'Volume, stocks, time limit, CPU level and touch controls.',
  controls: 'Change keys and buttons: choose one, then press the new one. F1 opens this panel on any screen.',
  about: 'How the game works, and where your saves, profiles and settings are kept (YOUR DATA).',
  credits: 'Who made what.',
};
app.registerScreen('main', {
  title: 'Main menu',
  noHistory: false,
  mount(el) {
    el.classList.add('screen-main');
    const item = (label, sub, fn, extra = {}) => h('div', { class: 'btn', 'data-nav': true, role: 'button', onclick: fn, ...extra }, label, sub ? h('small', { text: sub }) : null);
    const opts = Resume.options();
    const cont = opts.length ? item('Continue', opts[0].id === 'match' ? 'match in progress' : opts[0].id === 'last' ? 'last VS setup' : opts[0].title.replace('Continue ', '').replace('the ', '') + ': ' + opts[0].sub.split(' - ')[0], () => { if (opts.length === 1) opts[0].run(); else app.go('resume'); }, { 'data-help': 'continue', 'data-nav-default': true }) : null;
    const help = h('div', { class: 'menu-help', role: 'note', text: '' });
    const logo = app.ui('title');
    const menu = h('div', { class: 'menu-col' },
      logo ? app.imgEl(logo.src, { cls: 'menu-logo', alt: 'Backyard Kids Smash', short: 'title art missing:' }) : h('h1', { text: 'Backyard Kids Smash' }),
      cont,
      item('Single Player', 'adventure story + classic', () => app.go('single'), { 'data-help': 'single', ...(cont ? {} : { 'data-nav-default': true }) }),
      item('Smash (VS)', '2-4 players', () => app.go('select'), { 'data-help': 'smash' }),
      item('Backyard Football', 'the real game: vs CPU or online', () => { location.href = '../backyardfootball/'; }, { 'data-help': 'football' }),
      item('Online', 'play anyone who is online', () => app.go('lobby'), { 'data-help': 'online' }),
      item('Test Lab', 'every kid / anim / costume', () => app.go('testlab'), { 'data-help': 'testlab' }),
      item('Profiles', 'create / switch / stats', () => app.go('profiles'), { 'data-help': 'profiles' }),
      item('Options', 'volume, stocks, time', () => app.go('options'), { 'data-help': 'options' }),
      item('Controls', 'change keys and buttons', () => app.go('controls'), { 'data-help': 'controls' }),
      item('About', 'how it works / your data', () => app.go('about'), { 'data-help': 'about' }),
      item('Credits', '', () => app.go('credits'), { 'data-help': 'credits' }),
      help,
    );
    const showHelp = () => { const f = menu.querySelector('.nav-focus[data-help]'); if (f) { const t = HELP[f.dataset.help] || ''; if (help.textContent !== t) help.textContent = t; } };
    helpObs = new MutationObserver(showHelp); helpObs.observe(menu, { attributes: true, subtree: true, attributeFilter: ['class'] });
    menu.addEventListener('mouseover', showHelp);
    setTimeout(showHelp, 60);
    const statusList = h('ul');
    const dev = h('div', { class: 'panel dev' },
      h('h3', { text: 'Dev' }),
      h('div', { class: 'row' },
        h('div', { class: 'btn small', 'data-nav': true, role: 'link', onclick: () => { location.href = 'controller-test.html'; }, text: 'Controller test build' }),
        h('div', { class: 'btn small', 'data-nav': true, onclick: () => location.reload(), text: 'Reload' }),
        h('div', { class: 'btn small', 'data-nav': true, onclick: async () => { await app.loadAssets(); await app.loadModules(); app.emit('status'); app.toast('assets/modules re-checked'); }, text: 'Re-check assets' }),
      ),
      statusList,
    );
    el.append(menu, h('div', { class: 'menu-right' }, dev));
    const refresh = () => {
      const a = app.assets, st = app.assetState;
      const rows = [];
      const asset = (name, detail) => rows.push([name + '.json', a[name] ? 'ok ' + (detail || '') : 'asset missing' + (st[name] && st[name].error ? ' (' + st[name].error + ')' : ''), !!a[name]]);
      asset('kids', a.kids ? app.kidList().length + ' kids' : '');
      asset('colors', a.colors && a.colors.kids ? Object.keys(a.colors.kids).length + ' kids' : '');
      asset('stages', a.stages ? app.stageList().length + ' stages' : '');
      asset('ui'); asset('audio');
      for (const [k, label] of [['battle', 'engine/battle.js'], ['sprites', 'engine/sprites.js'], ['input', 'engine/input.js'], ['audio', 'engine/audio.js'], ['profiles', 'profiles.js'], ['testlab', 'menus/testlab.js'], ['profilesScreen', 'menus/profiles.js']]) {
        const ok = !!app.mods[k]; const ms = app.modState[label];
        rows.push([label, ok ? 'ok' : (ms && ms.startsWith('error') ? ms.slice(0, 80) : 'not found yet'), ok]);
      }
      if (app.missing.size) rows.push(['images missing', String(app.missing.size) + ' (e.g. ' + [...app.missing][0] + ')', false]);
      for (const k in (app.screenErrors || {})) rows.push(['menus/' + k + '.js', 'LOAD ERROR ' + app.screenErrors[k], false]);
      statusList.replaceChildren(...rows.map(([n, v, ok]) => h('li', null, h('span', { text: n }), h('span', { class: ok ? 'good' : 'warn', text: v }))));
    };
    refresh();
    offs = [app.on('status', refresh), app.on('assets', refresh), app.on('modules', refresh), app.on('missing', refresh)];
    app.music('menu');
  },
  unmount() { offs.forEach(f => f()); offs = []; if (helpObs) helpObs.disconnect(); helpObs = null; },
  backTo: 'title',
});
