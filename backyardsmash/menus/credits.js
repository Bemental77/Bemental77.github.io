// menus/credits.js — honest credits.
import { app, h } from '../app.js';

app.registerScreen('credits', {
  title: 'Credits',
  mount(el) {
    el.append(
      h('div', { class: 'topbar' }, h('h1', { text: 'Credits' }), h('div', { class: 'grow' })),
      h('div', { class: 'cred' },
        h('div', { class: 'box', text: 'Characters, art, sound: extracted from Backyard Football (Humongous Entertainment) for testing.' }),
        h('div', { class: 'box', text: 'Stages are drawn in code (not from the game).' }),
        h('p', { text: 'Backyard Kids Smash is an unofficial fan prototype. It is not affiliated with or endorsed by Humongous Entertainment or anyone connected with the Backyard Sports series. All character sprites, portraits, menu art, music, sound effects and voice lines come from the owner\'s own copy of Backyard Football, extracted with local tools. They are served from the assets folder beside the game code.' }),
        h('p', { text: 'The eight stages are not taken from the game: their platforms, backgrounds and menu thumbnails are drawn by the game\'s own code on a canvas, with no image files behind them.' }),
        h('p', { text: 'Game design inspiration: the platform-fighter genre (Super Smash Bros. Melee) and Pokemon Arena-style player profiles. The menus are plain code-drawn chrome; every character picture and sound comes from the extracted game data.' }),
        h('p', { text: 'Code: app shell and menus, the side-view platform-fighter engine, input / audio / CPU AI, profiles and test lab - written for this prototype by the build team of Claude agents, in plain JavaScript with no outside libraries.' }),
        h('div', { class: 'btn', 'data-nav': true, 'data-nav-default': true, onclick: () => app.back(), text: 'Back' }),
      ),
    );
    app.music('credits');
  },
});
