// menus/main.js — main menu + "Dev" corner (controller test link, asset/module status).
import { app, h } from '../app.js';

let offs = [];
app.registerScreen('main', {
  title: 'Main menu',
  noHistory: false,
  mount(el) {
    el.classList.add('screen-main');
    const item = (label, sub, fn, extra = {}) => h('div', { class: 'btn', 'data-nav': true, role: 'button', onclick: fn, ...extra }, label, sub ? h('small', { text: sub }) : null);
    const logo = app.ui('title');
    const menu = h('div', { class: 'menu-col' },
      h('h1', { text: 'Backyard Kids Smash' }),
      logo ? app.imgEl(logo.src, { cls: 'menu-logo', short: 'title art missing:' }) : null,
      item('Single Player', 'adventure story + classic', () => app.go('single'), { 'data-nav-default': true }),
      item('Smash (VS)', '2-4 players', () => app.go('select')),
      item('Backyard Football', 'the real game: vs CPU or online', () => { location.href = '../backyardfootball/'; }),
      item('Online', 'play anyone who is online', () => app.go('lobby')),
      item('Test Lab', 'every kid / anim / costume', () => app.go('testlab')),
      item('Profiles', 'create / switch / stats', () => app.go('profiles')),
      item('Options', 'volume, stocks, time', () => app.go('options')),
      item('Controls', 'keyboard + gamepad map', () => app.go('controls')),
      item('Credits', '', () => app.go('credits')),
    );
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
  unmount() { offs.forEach(f => f()); offs = []; },
  backTo: 'title',
});
