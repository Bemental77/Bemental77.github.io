// menus/credits.js — honest credits.
import { app, h } from '../app.js';

app.registerScreen('credits', {
  title: 'Credits',
  mount(el) {
    el.append(
      h('div', { class: 'topbar' }, h('h1', { text: 'Credits' }), h('div', { class: 'grow' })),
      h('div', { class: 'cred' },
        h('div', { class: 'box', text: 'Characters, art, sound: extracted from Backyard Football (Humongous Entertainment) for local testing. None of it is part of this public site.' }),
        h('p', { text: 'Backyard Kids Smash is an unofficial fan prototype. It is not affiliated with or endorsed by Humongous Entertainment or anyone connected with the Backyard Sports series. All character art, portraits, stage art, menu art, music, sound effects and voice lines come from the owner\'s own copy of Backyard Football, extracted with local tools. None of those assets are included in the deployable game code.' }),
        h('p', { text: 'Game design inspiration: the platform-fighter genre (Super Smash Bros.) and Pokemon Arena-style player profiles. The menus are plain code-drawn chrome; every picture and sound comes from the extracted game data.' }),
        h('p', { text: 'Code: app shell and menus, fighting engine, input / audio / CPU AI, profiles and test lab - written for this prototype by the build team of Claude agents, in plain JavaScript with no outside libraries.' }),
        h('div', { class: 'btn', 'data-nav': true, 'data-nav-default': true, onclick: () => app.back(), text: 'Back' }),
      ),
    );
    app.music('credits');
  },
});
