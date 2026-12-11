// menus/story.js — SINGLE PLAYER: Adventure (a story told in chapters) and Classic (a gauntlet of fights).
// Screens: single (mode menu) · story-pick (choose your fighter) · story-card (the chapter: story text, who you fight, where) ·
//          story-after (cleared / knocked out) · story-end (the ending).
// A chapter is one match: you are P1, the opponents are CPUs. Win = you finish 1st. Progress is saved in localStorage (bys.story.v1).
// The match itself is the normal engine: app.startMatch(config) with config.story = { mode, idx }; menus/battle.js calls app.storyHook(results, config)
// when the match ends instead of showing the VS results screen.
import { app, h } from '../app.js';

const KEY = 'bys.story.v1';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } };
const save = d => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* ignore */ } };

// ------------------------------------------------------------------ the Adventure (opponent = kid label or id, CPU level 1..9)
export const ADVENTURE_TITLE = 'The Golden Helmet';
export const ADVENTURE = [
  { title: 'The Flyer', stage: 'backyard', stocks: 3, opp: [['Kimmy', 2]],
    lines: ['A flyer is stapled to the backyard fence:', 'THE NEIGHBORHOOD SMASH. Last kid standing wins the GOLDEN HELMET.',
      'Kimmy is guarding the sign-up sheet. "Knock me off the lawn first, then you can put your name down!"'] },
  { title: 'Treehouse Tryouts', stage: 'treehouse', stocks: 3, opp: [['Pablo', 3]],
    lines: ['You are on the list. The first real round is up in the treehouse, where the platforms are small and the drop is long.',
      'Pablo grins from the branch. "Nobody gets past the treehouse."'] },
  { title: "Two's Company", stage: 'skatepark', stocks: 3, opp: [['Ronny', 3], ['Reese', 3]],
    lines: ['Word got around the neighborhood. At the skate park two kids are waiting for you at once.',
      '"Fair is fair," says Ronny. "Two of us, one of you."'] },
  { title: 'Rooftop Rumble', stage: 'rooftop', stocks: 3, opp: [['Dmitri', 4]],
    lines: ['Dmitri holds the rooftop clubhouse and the only key. He has been watching your fights from up there.',
      '"Fast feet, kid. Let us see if you can keep them under you when the wind blows."'] },
  { title: 'Snow Day', stage: 'snowfort', stocks: 2, opp: [['Achmed', 4], ['Kiesha', 4], ['Ernie', 4]],
    lines: ['A snow day, and the whole street is in the snow fort. Four fighters, no teams, one winner.',
      'Everybody wants the Golden Helmet. Nobody is going to share it.'] },
  { title: 'The Rival', stage: 'moundpit', stocks: 3, opp: [['kid30', 5]],
    lines: ['Barry "Barry" Sanders has been juking the whole neighborhood. Nobody has laid a hand on him all week.',
      '"Catch me if you can," he says, and drops into a crouch on the pitcher\'s mound.'] },
  { title: 'Pro Day', stage: 'dock', stocks: 2, opp: [['kid33', 6], ['kid32', 6], ['kid34', 6]],
    lines: ['The pros showed up at the pond dock: Jerry "Mr. Automatic" Rice, Steve "Lefty" Young and Brett "Country Boy" Favre.',
      '"Nothing personal," says Jerry. "Only one of us takes the helmet home."'] },
  { title: 'Model CR796', stage: 'endzone', stocks: 2, opp: [['kid52', 7], ['kid53', 6]],
    lines: ['Under the stadium lights something clanks out of the tunnel: Mr. Clanky and the Practice Bot, wound up and ready.',
      '"AUTOMATIC," says Mr. Clanky. It is the only word he knows.'] },
  { title: 'Dan the Man', stage: 'endzone', stocks: 3, opp: [['kid31', 9]], boss: true,
    lines: ['One fighter is left, and he is waiting at midfield with the Golden Helmet under his arm: Danny Marino. Dan the Man.',
      '"Nobody has ever made it this far," he says. "Show me what you have got."'] },
];
const ENDING = [
  'The last stock drops, and the whole street goes quiet. Then Kimmy starts clapping, then Pablo, then everyone.',
  'Dan the Man sets the Golden Helmet on your head. "Anybody who gets up that many times has earned it."',
  'You are the champion of the Neighborhood Smash. Tomorrow the flyer goes back up on the fence, and everyone will be after your helmet.',
];

// ------------------------------------------------------------------ Classic: a gauntlet, built when you start it
const STAGE_IDS = ['backyard', 'endzone', 'treehouse', 'rooftop', 'moundpit', 'skatepark', 'snowfort', 'dock'];
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const isNamed = k => !/^Kid \d+$/.test(k.label || '') && !/Clanky|Practice/.test(k.name || '');
function buildClassic(playerKid) {
  const all = app.kidList().filter(k => k.id !== playerKid);
  const regulars = shuffle(all.filter(k => isNamed(k) && !k.isNflPro)), pros = shuffle(all.filter(k => k.isNflPro && k.id !== 'kid31'));
  const stages = shuffle(STAGE_IDS);
  const R = (n, lvl) => Array.from({ length: n }, () => [regulars.pop().id, lvl]);
  const P = (n, lvl) => Array.from({ length: n }, () => [pros.pop().id, lvl]);
  const mk = (i, opp, stocks) => ({ title: 'Round ' + (i + 1), stage: stages[i % stages.length], stocks, opp, lines: [] });
  const ch = [mk(0, R(1, 2), 3), mk(1, R(1, 3), 3), mk(2, R(2, 4), 3), mk(3, P(1, 5), 3), mk(4, R(3, 5), 2), mk(5, P(2, 7), 2)];
  ch.push({ title: 'Final Round', stage: 'endzone', stocks: 3, boss: true, opp: [['kid31', 9]], lines: ['Dan the Man waits at midfield.'] });
  return ch;
}

// ------------------------------------------------------------------ helpers
const kidOf = ref => app.kid(ref) || app.kidList().find(k => k.label === ref || k.name === ref) || null;
const fullName = k => (k ? app.kidName(k) : '?');
const stageName = id => { const m = app.mods.stagedata; const s = m && m.getStage ? m.getStage(id) : null; return s ? s.name : id; };
export function resolve(ch) { return ch.opp.map(([ref, lvl]) => ({ kid: kidOf(ref), level: lvl })).filter(o => o.kid); }

function chapters(mode, run) { return mode === 'classic' ? run.chapters : ADVENTURE; }

function buildConfig(run) {
  const ch = chapters(run.mode, run)[run.idx];
  const used = new Set([run.kidId]);
  const opps = resolve(ch).map(o => {
    let kid = o.kid;
    if (used.has(kid.id)) { const alt = app.kidList().find(k => !used.has(k.id) && isNamed(k)); if (alt) kid = alt; }
    used.add(kid.id);
    return { kid, level: o.level };
  });
  const players = [{ slot: 0, kidId: run.kidId, colorSet: run.colorSet || 0, controller: run.ctrl, cpuLevel: 5, team: null, name: 'P1', profileId: null }];
  opps.forEach((o, i) => {
    const sets = Math.max(1, app.colorSets(o.kid.id).length);
    players.push({ slot: i + 1, kidId: o.kid.id, colorSet: o.kid.id === run.kidId ? 1 % sets : 0, controller: 'cpu', cpuLevel: o.level, team: null, name: 'CPU', profileId: null });
  });
  return { stage: { id: ch.stage }, stocks: ch.stocks, time: null, items: false, players, startedAt: Date.now(), story: { mode: run.mode, idx: run.idx, boss: !!ch.boss } };
}
function startChapter() { if (app.run) app.startMatch(buildConfig(app.run)); }

function persist() {
  const r = app.run; if (!r) return;
  const s = load();
  s[r.mode] = { idx: r.idx, kidId: r.kidId, colorSet: r.colorSet, ctrl: undefined, chapters: r.mode === 'classic' ? r.chapters : undefined, cleared: (s[r.mode] && s[r.mode].cleared) || false, active: true, at: Date.now() };
  save(s);
}

// a saved run can be continued while it is ACTIVE (started and not finished). Saves from before the flag: continuable once past chapter 1.
function chaptersOf(mode, sv) { return mode === 'adventure' ? ADVENTURE : (sv && sv.chapters) || []; }
export function canContinue(mode, sv) {
  if (!sv || !sv.kidId || !app.kid(sv.kidId)) return false;
  const total = chaptersOf(mode, sv).length;
  if (!total || sv.idx >= total || (mode === 'classic' && !sv.chapters)) return false;
  return sv.active === undefined ? sv.idx > 0 : !!sv.active;
}
export function continueRun(mode, sv) {
  app.run = { mode, idx: sv.idx, kidId: sv.kidId, colorSet: sv.colorSet || 0, ctrl: app.defaultCtrl(), chapters: sv.chapters };
  app.go('story-card', {}, { stack: ['main'] });
}
/** [{ mode, at, sub, run() }] for every run that can be continued (menus/main.js Continue, resume.js) */
app.storyContinue = () => {
  const S = load(), out = [];
  for (const mode of ['adventure', 'classic']) {
    const sv = S[mode]; if (!canContinue(mode, sv)) continue;
    const list = chaptersOf(mode, sv), ch = list[sv.idx];
    out.push({ mode, at: sv.at || 1, sub: (mode === 'adventure' ? 'Chapter ' : 'Round ') + (sv.idx + 1) + ' of ' + list.length + (ch ? ': ' + ch.title : '') + ' - ' + fullName(app.kid(sv.kidId)), run: () => continueRun(mode, sv) });
  }
  return out;
};

// the match is over: win -> next chapter, loss -> try again
app.storyHook = (results, cfg) => {
  if (!cfg || !cfg.story || !app.run) return false;
  const me = (results || []).find(r => r.slot === 0);
  const win = !!me && me.placement === 1;
  app.go('story-after', { win, results }, { noPush: true });
  return true;
};

const portrait = (kid, cls = 'portrait') => (kid ? app.imgEl(kid.portrait, { cls, alt: fullName(kid) }) : h('div', { class: 'img-missing ' + cls, text: '?' }));
const btn = (text, fn, extra = {}) => h('div', { class: 'btn', 'data-nav': true, role: 'button', text, onclick: fn, ...extra });
/** SKIP button for story cards and dialog on a touch screen (engine/touch.js skipBar: top right, 48 px, buzzes; removes itself when the screen changes). Keyboards and pads already have Enter / A. */
const skipBtn = (el, fn, label) => { try { if (app.touch && app.touch.skipBar) app.touch.skipBar(fn, { parent: el, label: label || 'SKIP' }); } catch (e) { console.error('[story] skip', e); } };
const paras = lines => lines.map(t => h('p', { class: 'story-line', text: t }));

// ------------------------------------------------------------------ single player menu
app.registerScreen('single', {
  title: 'Single Player',
  backTo: 'main',
  mount(el) {
    const S = load();
    const mkMode = (mode, title, blurb) => {
      const total = mode === 'adventure' ? ADVENTURE.length : (S.classic && S.classic.chapters ? S.classic.chapters.length : 7);
      const sv = S[mode], canCont = canContinue(mode, sv);
      const list = mode === 'adventure' ? ADVENTURE : (sv && sv.chapters) || [];
      return h('div', { class: 'panel single-card' },
        h('h2', { text: title }), h('p', { class: 'story-line', text: blurb }),
        sv && sv.cleared ? h('div', { class: 'good', text: 'Cleared!' }) : null,
        canCont ? btn('Continue - ' + (list[sv.idx] ? 'chapter ' + (sv.idx + 1) + ': ' + list[sv.idx].title : 'chapter ' + (sv.idx + 1)), () => { app.run = { mode, idx: sv.idx, kidId: sv.kidId, colorSet: sv.colorSet || 0, ctrl: app.defaultCtrl(), chapters: sv.chapters }; app.go('story-card'); }, { 'data-nav-default': true }) : null,
        btn(canCont ? 'New game' : 'Start', () => app.go('story-pick', { mode }), canCont ? {} : { 'data-nav-default': true }));
    };
    el.append(
      h('div', { class: 'topbar' }, h('h1', { text: 'Single Player' }), h('div', { class: 'grow' }), h('div', { class: 'hint', text: 'You are P1. Win each fight to move on.' })),
      h('div', { class: 'single-wrap' },
        mkMode('adventure', 'Adventure: ' + ADVENTURE_TITLE, 'A story in ' + ADVENTURE.length + ' chapters: the Neighborhood Smash, from the backyard fence to Dan the Man at midfield. Every chapter has its own field, its own rival, and its own story.'),
        mkMode('classic', 'Classic', 'Seven fights in a row against random kids and the pros, getting harder every round. The last one is Dan the Man.')),
      h('div', { class: 'sel-foot' }, btn('Back', () => app.back())));
    app.music('menu');
  },
});

// ------------------------------------------------------------------ choose your fighter
app.registerScreen('story-pick', {
  title: 'Choose your fighter',
  backTo: 'single',
  mount(el, params) {
    const mode = (params && params.mode) || 'adventure';
    const S = load();
    const list = app.kidList();
    const sel = { kidId: (S[mode] && S[mode].kidId) || (list[0] && list[0].id), colorSet: 0 };
    const prevBox = h('div', { class: 'story-prev' });
    const grid = h('div', { class: 'kid-grid' });
    const ctrlText = () => { const c = app.defaultCtrl(); return 'Controls: ' + (c === 'touch0' ? 'on-screen touch controller' : /^pad/.test(c) ? app.ctrlName(c) : 'Keyboard 1 - W A S D to move, J attack, K special, Space jump, L shield (a gamepad works too: press a button on it first)'); };
    const draw = () => {
      const kid = app.kid(sel.kidId); if (!kid) return;
      const n = Math.max(1, app.colorSets(kid.id).length); sel.colorSet = ((sel.colorSet % n) + n) % n;
      const set = app.colorSets(kid.id)[sel.colorSet];
      prevBox.replaceChildren(
        portrait(kid, 'portrait big'),
        h('div', { class: 'name', text: fullName(kid) }),
        kid.nickname ? h('div', { class: 'hint', text: '"' + kid.nickname + '"' + (kid.isNflPro ? ' - PRO' : '') }) : null,
        h('div', { class: 'srow' }, h('b', { text: 'Costume' }),
          h('span', { class: 'ar', text: '<', onclick: () => { sel.colorSet--; draw(); } }), h('span', { class: 'v', text: (set && set.name ? set.name + ' ' : '') + (sel.colorSet + 1) + '/' + n }), h('span', { class: 'ar', text: '>', onclick: () => { sel.colorSet++; draw(); } })),
        h('div', { class: 'btn big go', 'data-nav': true, text: mode === 'adventure' ? 'Start the Adventure' : 'Start Classic', onclick: () => {
          const run = { mode, idx: 0, kidId: kid.id, colorSet: sel.colorSet, ctrl: app.defaultCtrl(), chapters: mode === 'classic' ? buildClassic(kid.id) : undefined };
          app.run = run; persist(); app.sfx('uiSelect'); try { app.audio.playVoice && app.audio.playVoice(kid.id, { card: true }); } catch (e) { /* ignore */ }
          app.go('story-card');
        } }),
        h('div', { class: 'hint', text: ctrlText() }));
      grid.querySelectorAll('.kcell').forEach(c => c.classList.toggle('cur', c.dataset.kid === sel.kidId));
    };
    list.forEach(k => grid.append(h('div', { class: 'kcell', 'data-kid': k.id, 'data-nav': true, title: fullName(k), onclick: () => { sel.kidId = k.id; sel.colorSet = 0; app.sfx('uiMove'); draw(); } },
      app.imgEl(k.portrait, { alt: fullName(k), short: '?' }), k.isNflPro ? h('div', { class: 'pro-tag', text: 'PRO' }) : null, h('div', { class: 'kn', text: k.label || fullName(k) }))));
    el.append(
      h('div', { class: 'topbar' }, h('h1', { text: 'Choose your fighter' }), h('div', { class: 'grow' }),
        btn('Pros', () => { const c = grid.querySelector('.pro-tag'); if (c) c.parentElement.scrollIntoView({ block: 'center' }); }, { class: 'btn small' }), btn('Back', () => app.back(), { class: 'btn small' })),
      h('div', { class: 'story-pick' }, prevBox, h('div', { class: 'kid-grid-wrap' }, grid)));
    draw();
    const cur = grid.querySelector('.kcell.cur'); if (cur) cur.scrollIntoView({ block: 'center' });
    app.music('menu');
  },
});

// ------------------------------------------------------------------ the chapter card
app.registerScreen('story-card', {
  title: 'Story',
  nav: true,
  mount(el) {
    const run = app.run; if (!run) { app.go('single', {}, { replace: true }); return; }
    const chs = chapters(run.mode, run), ch = chs[run.idx];
    if (!ch) { app.go('story-end', {}, { replace: true }); return; }
    const me = app.kid(run.kidId), opps = resolve(ch);
    el.classList.add('screen-story');
    el.append(
      h('div', { class: 'topbar' }, h('h1', { text: run.mode === 'adventure' ? 'Chapter ' + (run.idx + 1) + ': ' + ch.title : ch.title }), h('div', { class: 'grow' }),
        h('div', { class: 'hint', text: (run.mode === 'adventure' ? ADVENTURE_TITLE : 'Classic') + ' - ' + (run.idx + 1) + ' / ' + chs.length })),
      h('div', { class: 'story-body' },
        h('div', { class: 'story-fighters' },
          h('div', { class: 'sf me' }, portrait(me, 'portrait'), h('div', { class: 'nm', text: fullName(me) }), h('div', { class: 'hint', text: 'you' })),
          h('div', { class: 'vs', text: 'VS' }),
          ...opps.map(o => h('div', { class: 'sf' }, portrait(o.kid, 'portrait'), h('div', { class: 'nm', text: fullName(o.kid) }), h('div', { class: 'hint', text: 'CPU level ' + o.level })))),
        h('div', { class: 'panel story-text' },
          ...paras(ch.lines),
          h('div', { class: 'hint', text: stageName(ch.stage) + ' - ' + ch.stocks + ' stocks' + (opps.length > 1 ? ' - everyone for themselves' : '') + (ch.boss ? ' - BOSS' : '') }))),
      h('div', { class: 'sel-foot', style: { justifyContent: 'center' } },
        h('div', { class: 'btn big go', 'data-nav': true, 'data-nav-default': true, text: 'Fight!', onclick: () => { app.sfx('uiSelect'); startChapter(); } }),
        btn('Quit', () => app.go('single', {}, { stack: ['main'] }))));
    skipBtn(el, () => { app.sfx('uiSelect'); startChapter(); });   // skip the story text: straight to the fight
    app.music('menu');
  },
});

// ------------------------------------------------------------------ after a chapter
app.registerScreen('story-after', {
  title: 'Chapter result',
  noHistory: true,
  mount(el, params) {
    const run = app.run; if (!run) { app.go('single', {}, { replace: true }); return; }
    const chs = chapters(run.mode, run), ch = chs[run.idx];
    el.classList.add('screen-story');
    if (params && params.win) {
      run.idx++;
      const last = run.idx >= chs.length;
      if (last) { const s = load(); s[run.mode] = { ...(s[run.mode] || {}), idx: 0, kidId: run.kidId, colorSet: run.colorSet, cleared: true, active: false, at: Date.now() }; save(s); }
      else persist();
      el.append(
        h('div', { class: 'topbar' }, h('h1', { text: 'Chapter cleared!' })),
        h('div', { class: 'story-body center' }, h('div', { class: 'panel story-text' },
          h('p', { class: 'story-line', text: '"' + ch.title + '" is behind you.' }),
          h('p', { class: 'story-line', text: last ? 'That was the last one.' : 'Next: ' + chs[run.idx].title + '.' }))),
        h('div', { class: 'sel-foot', style: { justifyContent: 'center' } },
          h('div', { class: 'btn big go', 'data-nav': true, 'data-nav-default': true, text: last ? 'Continue' : 'Next chapter', onclick: () => app.go(last ? 'story-end' : 'story-card', {}, { noPush: true }) }),
          btn('Quit', () => app.go('single', {}, { stack: ['main'] }))));
      try { app.sfx('cheer'); } catch (e) { /* ignore */ }
      skipBtn(el, () => app.go(last ? 'story-end' : 'story-card', {}, { noPush: true }));
    } else {
      el.append(
        h('div', { class: 'topbar' }, h('h1', { text: 'Knocked out!' })),
        h('div', { class: 'story-body center' }, h('div', { class: 'panel story-text' },
          h('p', { class: 'story-line', text: ch ? '"' + ch.title + '" is not over. Shake it off and go again.' : 'Try again.' }))),
        h('div', { class: 'sel-foot', style: { justifyContent: 'center' } },
          h('div', { class: 'btn big go', 'data-nav': true, 'data-nav-default': true, text: 'Try again', onclick: () => startChapter() }),
          btn('Pick another fighter', () => app.go('story-pick', { mode: run.mode }, { stack: ['main', 'single'] })),
          btn('Quit', () => app.go('single', {}, { stack: ['main'] }))));
      skipBtn(el, () => startChapter(), 'TRY AGAIN');
    }
    app.music('results');
  },
});

// ------------------------------------------------------------------ the ending
app.registerScreen('story-end', {
  title: 'The end',
  noHistory: true,
  mount(el) {
    const run = app.run, me = run ? app.kid(run.kidId) : null;
    el.classList.add('screen-story');
    const adv = !run || run.mode === 'adventure';
    el.append(
      h('div', { class: 'topbar' }, h('h1', { text: adv ? 'You win the Golden Helmet!' : 'Classic cleared!' })),
      h('div', { class: 'story-body' }, h('div', { class: 'story-fighters' }, h('div', { class: 'sf me' }, portrait(me, 'portrait big'), h('div', { class: 'nm', text: fullName(me) }), h('div', { class: 'hint', text: 'champion' }))),
        h('div', { class: 'panel story-text' }, ...(adv ? paras(ENDING) : paras(['Seven fights, seven wins, and Dan the Man tipped his helmet to you.'])))),
      h('div', { class: 'sel-foot', style: { justifyContent: 'center' } },
        h('div', { class: 'btn big go', 'data-nav': true, 'data-nav-default': true, text: 'Single Player menu', onclick: () => app.go('single', {}, { stack: ['main'] }) }),
        btn('Credits', () => app.go('credits'))));
    try { app.sfx('cheer'); } catch (e) { /* ignore */ }
    skipBtn(el, () => app.go('single', {}, { stack: ['main'] }));
    app.music('results');
  },
});
