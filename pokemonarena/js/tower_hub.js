// pokemonarena/js/tower_hub.js -- the TOWER's screens in the hub, as a state machine: which screen, where the cursor is, what each press does. Pure ES module: no DOM, no ROM, no clock, no storage, no randomness.
//
// hub_model.js owns the main menu and the screen history and DELEGATES every path that starts with "tower" to this module (it adds one row to the main menu and a handful of lines of glue; everything the Tower
// shows or asks is here, so another row can be added to the main menu without touching any of it). tower_screen.js draws what view() returns. Nothing here navigates, saves or fights: it returns EFFECTS and
// boot.js carries them out against the profile store (tower_session.js), so the screens stay a pure function of the data they are given:
//
//   { type: 'tower-new',    profileId, teamId | null, format, token }   START was chosen on NEW RUN (teamId null = a random team). `token` names the screen visit: the page runs each token ONCE (createOnceGate), so a
//                                                                      double tap starts one run, not two; createStartGuard also allows one start at a time on the whole page (START, B, NEW RUN, START in one tick)
//   { type: 'tower-fight',  profileId }                              FIGHT: go and fight the floor the run is waiting for (tower_launch.js launchFloorBattle)
//   { type: 'tower-pick',   profileId, seed, id | null, floor, offer }   a ball was taken (id), or the offer was skipped (null). `floor` and `offer` name the offer it was shown in (summarizeTower's offer.key):
//                                                                      an old screen cannot answer a newer offer. They are PINNED when the "take this buff?" question opens (with the ball and the run), not read when YES is pressed; if the
//                                                                      offer in the data changes while the question is open, the question closes
//   { type: 'tower-giveup', profileId }                              GIVE UP was answered YES
//   { type: 'screen', path, back? }                                  (hub_model's) a screen change
//
// SCREENS   tower          the status of the climb and its menu: FIGHT (RETRY FLOOR n when the last try of the floor was lost) / CHOOSE A BUFF, MY BUFFS, NEW RUN, LAST RUN, ACHIEVEMENTS, TRAINER, BACK.
//                          The status window names the floor, the retries LEFT and the retries used; the message of RETRY FLOOR says that the climb is saved (tower_session.js summarizeTower: run.retry, run.lostTry, saved)
//           tower-new      TEAM (a random one, or one of the trainer's saved legal teams), FORMAT, START, BACK
//           tower-offer    the buff offer: balls in a row (the ROM's own Poke Ball sprites), the highlighted one open and described; A asks "take it?", the SKIP chip (Down, START, or a tap) asks "take nothing?", B steps back to the Tower menu
//                          (the offer stays: it is in the profile, CHOOSE A BUFF is the menu's first row, and MY BUFFS is the next one)
//           tower-buffs    what the run holds (BUFFS) and the synergies that are active (SYNERGIES); A turns the page of a long text, and then reads a buff in full
//           tower-ach      the 51 achievements, earned or not
//           tower-last     how the last climb ended
// DATA      every profile may carry `tower`: the summary tower_session.js summarizeTower builds (record, run, last, achievements), or null while the Tower's code is still loading.
//
// Input is hub_model's vocabulary (up down left right a b x y l r start select) and pointer events (move / down / click / wheel) in logical 240x160 pixels.

export const TOWER_PATHS = Object.freeze(['tower', 'tower-new', 'tower-offer', 'tower-buffs', 'tower-ach', 'tower-last']);
export const TOWER_RULESET = 'arena-gen3-standard';
export const isTowerPath = (p) => TOWER_PATHS.includes(p);
const PARENT = Object.freeze({ tower: 'main', 'tower-new': 'tower', 'tower-offer': 'tower', 'tower-buffs': 'tower', 'tower-ach': 'tower', 'tower-last': 'tower' });
/** Where B goes from a Tower screen. */
export const towerParent = (path) => PARENT[path] || null;

export const TGEOM = Object.freeze({
  menu: Object.freeze({ x: 12, y: 10, w: 124 }),                                              // (the row pitch is the hub's: see pitchFor)
  panel: Object.freeze({ x: 148, y: 12, w: 80, h: 80 }),                                       // the climb's status window (home, new run)
  list: Object.freeze({ x: 12, y: 10, w: 216, pitch: 12, rows: 7, top: 14 }),                // the buff / achievement lists: a header line, then 7 rows at the main menu's own row pitch
  detail: Object.freeze({ x: 12, y: 12, w: 216, h: 92 }),
  balls: Object.freeze({ cy: 31, lift: 5, sheet: 32 }),
  info: Object.freeze({ x: 12, y: 50, w: 216, h: 56 }),                                       // the offer's info window: the name, then FOUR rows (tower_screen.js offerInfo), its ring clear of the balls above and the message box below
  skip: Object.freeze({ x: 182, y: 1, w: 50, h: 14 }),
  yes: Object.freeze({ x: 152, y: 119, w: 36, h: 16 }),
  no: Object.freeze({ x: 192, y: 119, w: 36, h: 16 }),
  msg: Object.freeze({ x: 0, y: 112, w: 240, h: 48 }),                                         // the message box: a tap on it turns the page of a long text
  sets: Object.freeze({ x: 12, y: 6, w: 216, h: 100, top: 12, pitch: 22, rows: 4, name: 64, icons: 76, iconPitch: 23 }),       // NEW RUN's TEAM list: a header line, then 4 rows of who over what (a class, a game), and the team's ROM icons
  scout: Object.freeze({ x: 12, y: 12, w: 216, h: 92, top: 17, cell: 72, row: 37 }),           // the SCOUTING REPORT window: the trainer's name, then its Pokemon three to a row, a ROM icon over each name
});
const SET = 'set:';          // the prefix of a team id that names a Tower set (tower_session.js SET_PREFIX: the page builds the team from it)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** The screens to walk through to reach `path` from the main menu, outermost first ('tower-offer' -> ['tower', 'tower-offer']; the main menu -> []). The page seeds the browser's history with these, so a Tower screen the page was
 *  OPENED at (the way back from a fight lands on #tower-offer) has the same Back stack as one walked to from the menu. */
export function arrivalTrail(path) {
  const out = [];
  for (let p = path, n = 0; p && p !== 'main' && n < 6; p = PARENT[p] || 'main', n++) out.unshift(p);
  return out;
}

/** A gate that lets each token through ONCE until it is released: a double tap on START runs the start once (a start that failed is released, so the player can try again). A missing token always passes. */
export function createOnceGate() {
  const seen = new Set();
  return {
    enter(token) { if (token === undefined || token === null) return true; if (seen.has(token)) return false; seen.add(token); return true; },
    release(token) { seen.delete(token); },
  };
}

/**
 * One START at a time on the whole page. The once-gate alone is per VISIT to NEW RUN, so START, B, NEW RUN, START inside one tick (two visits, two tokens) ran two starts at once (two profiles, two runs). `enter(token)` lets a
 * start through only if no other start is under way AND its token has not run; `done(token, started)` ends it: a start that did not happen releases the page and its token (the player can ask again), one that did stays
 * locked (the page is leaving for the floor, and a second start must not make a second profile or run in the meantime). `reset()` ends that lock for a page that is NOT leaving after all: one restored from the browser's
 * back / forward cache (pageshow, persisted) is the same page with the same state, and without it START would be silently ignored for ever. A token that already ran stays used (a new visit has a new one).
 */
export function createStartGuard() {
  const gate = createOnceGate();
  let busy = false;
  return {
    enter(token) { if (busy) return false; if (!gate.enter(token)) return false; busy = true; return true; },
    done(token, started) { if (started) return; gate.release(token); busy = false; },
    reset() { busy = false; },
    isBusy: () => busy,
  };
}

/**
 * What the hub page must do about its browser history when it has just booted on `path`. -> { trail, write }
 *   trail   the screens to walk through to reach `path` (arrivalTrail); the page stands on that many entries when it is done
 *   write   true only for a FRESH arrival, whose history holds one entry: the page then gives it the entries it would have had if walked to. false when the current entry already carries the hub's marker (`state.arenaHub`):
 *           a reload, or a back / forward step onto an entry this page wrote. Such a page already stands on the trail; writing it again would add two entries per reload and throw away the Forward entry.
 */
export function historySeedPlan(path, state) {
  const trail = arrivalTrail(path);
  const marked = !!state && typeof state === 'object' && typeof state.arenaHub === 'string';
  return { trail, write: trail.length > 0 && !marked };
}

/** `text` as lines no wider than `px` (measure(s) -> pixels in the message font): words stay whole, a word wider than a line is cut where it must be. No word is ever dropped. */
export function wrapLines(text, measure, px) {
  const lines = [];
  let cur = '';
  for (const w0 of String(text).split(/\s+/).filter(Boolean)) {
    let w = w0;
    while (measure(w) > px && w.length > 1) { let k = w.length - 1; while (k > 1 && measure(w.slice(0, k)) > px) k--; if (cur) { lines.push(cur); cur = ''; } lines.push(w.slice(0, k)); w = w.slice(k); }
    const t = cur ? cur + ' ' + w : w;
    if (measure(t) <= px) cur = t; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

const SCREEN_SAYS = { tower: 'Tower', 'tower-new': 'Tower, new run', 'tower-offer': 'Tower, choose a buff', 'tower-buffs': 'Tower, your buffs', 'tower-ach': 'Tower, achievements', 'tower-last': 'Tower, last run' };
/** The text a screen reader gets for a Tower view (the canvas itself has only a static label). */
export function speakTower(v) {
  const t = v && v.tower; if (!t) return '';
  const parts = [(SCREEN_SAYS[v.screen] || 'Tower') + '.'];
  const msg = (v.msg || []).filter(Boolean).join(' ');
  if (t.kind === 'tower-last') {
    const l = t.last;
    parts.push(l ? (l.won ? 'The Tower was cleared.' : 'The climb ended.') + ' ' + l.cleared + ' of 30 floors cleared in ' + l.format + ', ' + (l.retries ? l.retries + (l.retries === 1 ? ' retry' : ' retries') : 'no retry') + (l.livesUsed ? ', ' + l.livesUsed + (l.livesUsed === 1 ? ' extra life' : ' extra lives') + ' used' : '') + (l.skips ? ', ' + l.skips + ' offers skipped' : '') + '. ' + l.held.length + (l.held.length === 1 ? ' buff' : ' buffs') + ' held' + (l.held.length ? ': ' + l.held.map((b) => b.name).join(', ') : '') + '. ' + (l.earned.length ? l.earned.length + (l.earned.length === 1 ? ' achievement' : ' achievements') + ' earned: ' + l.earned.map((e) => e.name).join(', ') + '.' : 'No new achievement.') : 'No climb yet.');
  } else if (t.kind === 'tower-buffs' && t.rows) {
    const r = t.rows[t.cursor];
    if (r) parts.push((t.tab === 0 ? 'Buff ' : 'Synergy ') + (t.abs + 1) + ' of ' + t.total + ': ' + r.name + (t.tab === 0 ? ', ' + r.rarity + ', power ' + r.power + (r.curse ? ', a curse' : '') : '') + '.');
    if (msg) parts.push(msg);
  } else if (t.kind === 'tower-ach' && t.rows) {
    const r = t.rows[t.cursor];
    if (r) parts.push('Achievement ' + (t.abs + 1) + ' of ' + t.total + ': ' + r.name + ', ' + ['', 'green', 'blue', 'purple', 'gold'][r.grade] + ', ' + (r.at === null ? 'not earned yet' : 'earned') + '.');
    if (msg) parts.push(msg);
  } else {
    // the Tower home: the status window is not text for a screen reader, so the floor and the retries are said here. ONCE: where the row's message already carries the retry sentence (the RETRY FLOOR row:
    // "The climb is saved on floor 5. 2 of 3 retries left here, 1 used."), the status does not say the same sentence before it
    const said = t.kind === 'tower' && t.status && t.status.retry ? retryWords(t.status.retry) : '';
    if (t.kind === 'tower' && t.status) parts.push(('Floor ' + t.status.floor + ' of ' + t.status.floors + '. ' + (said && !msg.includes(said) ? said : '') + (t.status.lives > 0 ? ' Extra lives: ' + t.status.lives + '.' : '')).replace(/\s+/g, ' ').trim());
    if (msg) parts.push(msg);
  }
  if (t.scout) parts.push('Scouting report, ' + t.scout.name + (t.scout.boss ? ', a boss' : '') + ': ' + t.scout.names.join(', ') + '.');
  if (t.sets) { const r = t.sets.rows[t.sets.cursor]; if (r) parts.push('Team ' + (t.sets.abs + 1) + ' of ' + t.sets.total + ': ' + r.name + ', ' + KIND_SAYS[r.kind] + (r.names && r.names.length ? ': ' + r.names.join(', ') : '') + '.'); }
  if (t.balls) parts.push('Buffs: ' + t.balls.map((b, i) => (i === t.cursor ? 'selected ' : '') + b.rarity + ' ' + b.name + ': ' + b.effectText).join('; ') + '.');
  if (v.menu) parts.push(v.menu.rows.map((r, i) => (i === v.menu.cursor ? 'selected ' : '') + r.label + (r.value !== undefined ? ' ' + r.value : '')).join(', ') + '.');
  return parts.join(' ');
}
const KIND_SAYS = { random: 'a random team of six', team: 'one of your saved teams', rom: 'a party from this game', famous: 'a famous team' };
/** Row spacing of a menu of n rows: the same rule as hub_model.js menuPitch (a test pins that they agree; importing it would make a cycle). */
export const pitchFor = (n) => (n > 7 ? 12 : n > 6 ? 14 : 16);
const cycle = (list, cur, dir) => list[(list.indexOf(cur) + dir + list.length) % list.length];
const inR = (r, x, y) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
const FORMATS = ['3v3', '6v6'];

/* ---- the retries, in words (one place: the status window, the messages and the screen reader all read these) ---- */
const hasRetries = (rt) => !!rt && (rt.scope === 'none' || rt.cap > 0);
/** The status window's two retry lines for a run: ['RETRIES LEFT 2/3', 'RETRIES USED 5'] (one line, 'NO RETRIES', where the config hands out none). */
export function retryLines(rt) {
  if (!rt) return [];
  if (!hasRetries(rt)) return ['NO RETRIES'];
  const first = rt.scope === 'none' ? 'RETRIES NO LIMIT' : rt.cap > 9 ? 'RETRIES ' + rt.left + '/' + rt.cap : 'RETRIES LEFT ' + rt.left + '/' + rt.cap;
  return [first, usedLine(rt.used)];
}
/** The status window's line for the retries a climb has used. Three digits fit beside the words (measured with the ROM's font: 'RETRIES USED 999' is exactly the window's 74 pixels); a count past that, which
 *  no stored run can hold (one run counts at most 300), is shown as 'RETRIES 999+' instead of being drawn past the window's edge. */
const usedLine = (n) => (n > 999 ? 'RETRIES 999+' : 'RETRIES USED ' + n);
/** One message line: how many retries are left where, and how many the climb has used ("2 of 3 retries left here, 4 used."). */
export function retryWords(rt) {
  if (!rt) return '';
  if (!hasRetries(rt)) return 'No retries: a loss ends the climb.';
  if (rt.scope === 'none') return 'Retries used on this climb: ' + rt.used + '.';
  if (rt.left === 0) return 'Last try: no retry left, ' + rt.used + ' used.';
  return rt.left + ' of ' + rt.cap + ' retries left' + (rt.scope === 'floor' ? ' here' : '') + ', ' + rt.used + ' used.';
}
/** A number for the status window, held to five digits (a record's total can be large). */
const short = (n) => (n > 99999 ? '99999+' : String(n));

/** The centres of n balls in a row (shared with the renderer and the hit test). */
export function ballCentres(n) {
  const sp = n <= 3 ? 64 : n === 4 ? 52 : n === 5 ? 44 : n === 6 ? 38 : 33, x0 = 120 - (sp * (n - 1)) / 2;
  return Array.from({ length: n }, (_, i) => ({ x: Math.round(x0 + i * sp), y: TGEOM.balls.cy }));
}

/**
 * env: { profiles(): [{ id, name, readOnly, teams: [{ id, name, size, legal, ruleset }], tower: summary | null }], activeId(): string | null, dataState(): 'loading' | 'ready' | 'unavailable',
 *        go(path): effects, back(): effects, towerReady(): bool }
 */
export function createTowerHub(env) {
  const S = {
    profileId: null,
    cursor: { tower: 0, 'tower-new': 0 },
    nw: { team: 'random', format: '3v3', formatTouched: false, token: 0, picked: null },          // (picked: the set last chosen from the TEAM list on this visit; the arrows keep it in their round)
    offer: { cursor: 0, confirm: null },
    buffs: { tab: 0, cursor: 0, offset: 0, detail: false, pageKey: '', page: 0 },
    ach: { cursor: 0, offset: 0, pageKey: '', page: 0 },
    confirm: null,                      // { kind: 'giveup', cursor } on the home screen
    hover: null, autoDone: false, flash: null,
    overlay: null,                      // a window over the menu: { kind: 'scout' } on the home (the next trainer's Pokemon), { kind: 'sets', cursor } on NEW RUN (the TEAM list)
    tokenSeq: 0,                        // numbers the visits to NEW RUN (the START effect carries the visit's number)
  };
  const measureText = (s) => (typeof env.measure === 'function' ? env.measure(String(s)) : String(s).length * 7);
  const textPx = () => (Number.isFinite(env.msgPx) && env.msgPx > 40 ? env.msgPx : 204) - 12;          // the message window's inner width, less the room the "more" arrow keeps

  /* ------------------------------------------------------------------------------------------ data */
  const profiles = () => env.profiles();
  const prof = () => { const ps = profiles(); return ps.find((p) => p.id === S.profileId) || ps.find((p) => p.id === env.activeId()) || ps[0] || null; };
  const tw = () => { const p = prof(); return p ? p.tower : null; };
  const run = () => { const t = tw(); return t && t.run ? t.run : null; };
  const liveRun = () => { const r = run(); return r && !r.broken ? r : null; };
  const offerBalls = () => { const r = liveRun(); return r && r.phase === 'offer' && r.offer ? r.offer.balls : []; };
  const writable = () => { const p = prof(); return !!p && !p.readOnly; };
  const teamsOf = (p) => (p ? p.teams.filter((t) => t.legal && t.ruleset === TOWER_RULESET && t.size >= 1) : []);

  const setsOf = () => { const t = tw(); return t && Array.isArray(t.sets) ? t.sets : []; };
  const chosenSet = () => (typeof S.nw.picked === 'string' ? setsOf().find((s) => SET + s.id === S.nw.picked) || null : null);
  /** What the arrows of the TEAM row cycle through: a random team, the saved teams, and the set chosen from the list (when one is). */
  function teamChoices() {
    const p = prof(), cs = chosenSet();
    return [{ id: 'random', name: 'RANDOM TEAM', size: 6 }].concat(teamsOf(p).map((t) => ({ id: t.id, name: t.name, size: t.size })), cs ? [{ id: SET + cs.id, name: cs.name, size: cs.size }] : []);
  }
  /** The TEAM list (A on the TEAM row): a random team, the saved teams, then every Tower set (tower_sets.js, in the Tower's data). */
  function listChoices() {
    const p = prof();
    return [{ id: 'random', name: 'RANDOM TEAM', who: 'RANDOM', tag: 'SIX AT RANDOM', size: 6, kind: 'random', species: [], shiny: [], names: [] }]
      .concat(teamsOf(p).map((t) => ({ id: t.id, name: t.name, who: t.name, tag: 'YOUR TEAM', size: t.size, kind: 'team', species: t.lead && t.lead.species ? [t.lead.species] : [], shiny: [], names: (t.names || []).slice() })))
      .concat(setsOf().map((s) => ({ id: SET + s.id, name: s.name, who: s.who || s.name, tag: s.tag || '', size: s.size, kind: s.kind, species: s.species.slice(), shiny: (s.shiny || []).slice(), names: (s.names || []).slice(), lines: (s.lines || [s.text || '', '']).slice(0, 2) })));
  }
  /** The message for a choice of the TEAM list (and for the TEAM row): what the team is. */
  function choiceWords(c) {
    if (!c || c.id === 'random') return ['A random legal team of six.', 'A: choose a team or a set.'];
    if (c.kind === 'team' || !c.lines) return [c.name + ' (' + c.size + ' Pokemon).', 'One of your saved teams.'];
    return [c.lines[0] || '', c.lines[1] || ''];
  }
  function allowedFormats() { const c = teamChoices().find((t) => t.id === S.nw.team); return c && c.size < 3 ? ['6v6'] : FORMATS; }
  function normaliseNew() {
    if (!teamChoices().some((t) => t.id === S.nw.team)) S.nw.team = 'random';
    const ok = allowedFormats();
    if (!ok.includes(S.nw.format)) S.nw.format = ok[0];
  }

  /* ------------------------------------------------------------------------------------------ rows of the menu screens */
  function homeRows() {
    const p = prof(), t = tw(), r = run(), rows = [];
    if (!p) { rows.push({ id: 'new', kind: 'item', label: 'NEW RUN', disabled: env.dataState() !== 'ready' }, { id: 'back', kind: 'button', label: 'BACK' }); return rows; }
    if (r && r.broken) rows.push({ id: 'drop', kind: 'item', label: 'DROP THIS RUN' });
    else if (r && r.phase === 'offer') rows.push({ id: 'offer', kind: 'item', label: 'CHOOSE A BUFF' });
    else if (r) rows.push({ id: 'fight', kind: 'item', label: (r.lostTry ? 'RETRY FLOOR ' : 'FIGHT: FLOOR ') + r.floor });          // (the same row and the same effect: the last try of this floor was lost, so the fight that waits is a try again)
    if (scouted()) rows.push({ id: 'scout', kind: 'item', label: 'SCOUTING REPORT' });          // (Scouting Report held: who the next trainer brings, in a window of their ROM icons)
    if (r && !r.broken) rows.push({ id: 'buffs', kind: 'item', label: 'MY BUFFS' });
    rows.push({ id: 'new', kind: 'item', label: 'NEW RUN', disabled: !writable() || !t });
    if (t && t.last) rows.push({ id: 'last', kind: 'item', label: 'LAST RUN' });
    rows.push({ id: 'ach', kind: 'item', label: 'ACHIEVEMENTS', disabled: !t });
    if (profiles().length > 1) rows.push({ id: 'trainer', kind: 'choice', label: 'TRAINER', value: p.name });
    rows.push({ id: 'back', kind: 'button', label: 'BACK' });
    return rows;
  }
  const scouted = () => { const r = run(); return !!r && !r.broken && r.phase === 'battle' && !!r.trainer && Array.isArray(r.trainer.species) && r.trainer.species.length > 0; };
  function newRows() {
    normaliseNew();
    const c = teamChoices().find((x) => x.id === S.nw.team);
    return [
      { id: 'team', kind: 'choice', label: 'TEAM', value: c ? c.name : 'RANDOM TEAM', count: teamChoices().length },
      { id: 'format', kind: 'choice', label: 'FORMAT', value: S.nw.format },
      { id: 'start', kind: 'button', label: 'START' },
      { id: 'back', kind: 'button', label: 'BACK' },
    ];
  }
  const menuRows = (path) => (path === 'tower' ? homeRows() : path === 'tower-new' ? newRows() : []);
  function clampCursor(path) { const n = menuRows(path).length; if (n && path in S.cursor) S.cursor[path] = clamp(S.cursor[path], 0, n - 1); }

  /* ------------------------------------------------------------------------------------------ the words */
  function helpHome(row) {
    if (S.flash) return S.flash;
    const t = tw(), r = run(), p = prof();
    if (env.dataState() === 'loading' || (p && !t)) return ['Looking for your climb...', ''];
    if (env.dataState() === 'unavailable') return ['Your profile could not be read here.', 'Storage may be blocked.'];
    if (!p) return ['The Tower keeps your climb in a', 'trainer profile. A run makes one.'];
    switch (row && row.id) {
      case 'fight':
        // a fight that was begun and left: opening the floor again counts it as a lost try, and the message says what that costs
        if (r.fighting) return ['You left a fight unfinished.', r.lives > 0 ? 'Coming back spends an Extra Life.' : !hasRetries(r.retry) ? 'Fighting again counts it as a loss.' : r.retry.left > 0 ? (r.retry.scope === 'none' ? 'That costs a retry.' : 'That costs 1 of the ' + r.retry.left + (r.retry.left === 1 ? ' retry' : ' retries') + ' left.') : 'No retry is left: the climb ends.'];
        // the last try of this floor was lost: the climb is still here (it is in the profile), and the message says so, with the retries left and used
        if (r.lostTry) return t.saved === false ? ['This climb is NOT being saved:', 'this browser keeps no profiles.'] : ['The climb is saved on floor ' + r.floor + '.', retryWords(r.retry)];
        return r.trainer ? ['Next: ' + r.trainer.name + (r.trainer.boss ? ' (BOSS)' : ''), r.trainer.size + ' Pokemon, CPU ' + r.trainer.cpu.toUpperCase() + '. A to fight.'] : ['Floor ' + r.floor + ' is waiting.', 'A to fight.'];
      case 'offer': return ['Floor ' + (r.floor - 1) + ' is cleared!', 'Choose one buff to take along.'];
      case 'scout': return ['Scouting Report: the Pokemon', 'the next trainer brings. A shows them.'];
      case 'drop': return ['This run cannot be read.', 'A gives it up so you can start again.'];
      case 'buffs': return ['What you hold, and how the', 'buffs combine with each other.'];
      case 'new': {
        if (!writable()) return ['This profile is from a newer', 'version, so the Tower cannot change it.'];
        if (r) return ['Give up this climb and start', 'another. A asks first.'];
        // a Tower that has been won: the record line, the fewest retries a won climb needed in each format
        const fw = t.record && t.record.fewestRetries, won = fw ? FORMATS.filter((f) => fw[f] !== null && fw[f] !== undefined) : [];
        if (won.length) return ['Fewest retries to win:', FORMATS.map((f) => f + ' ' + (fw[f] === null || fw[f] === undefined ? 'not won yet' : short(fw[f]))).join(', ') + '.'];
        return ['Climb ' + (t.run ? t.run.floors : 30) + ' floors of trainers.', 'Take a buff after every floor.'];
      }
      case 'last': return ['How your last climb ended', 'and what it earned.'];
      case 'ach': return [t.earned + ' of ' + t.total + ' earned.', 'Only the Tower earns them.'];
      case 'trainer': return ['Whose climb to show.', 'A or the arrows change it.'];
      default: return ['Back to the main menu.', ''];
    }
  }
  function helpNew(row) {
    if (S.flash) return S.flash;
    const c = teamChoices().find((x) => x.id === S.nw.team);
    switch (row && row.id) {
      case 'team': { if (S.nw.team === 'random') return choiceWords(null); const lc = listChoices().find((x) => x.id === S.nw.team); return lc && lc.kind !== 'team' ? choiceWords(lc) : [(c ? c.name : '') + ' (' + (c ? c.size : 0) + ' Pokemon).', 'Standard rules only.']; }
      case 'format': return S.nw.format === '3v3' ? ['3v3: you pick 3 of your team', 'at each floor.'] : ['6v6: your whole team fights.', 'Smaller teams play this one.'];
      case 'start': return ['A starts the climb.', 'Floor 1 is next.'];
      default: return ['Back to the Tower.', ''];
    }
  }

  /* ------------------------------------------------------------------------------------------ view */
  function panelLines() {
    const t = tw(), r = liveRun();
    if (!prof() && env.dataState() === 'ready') return ['THE TOWER', '30 FLOORS', 'A BUFF AFTER', 'EVERY ONE', 'BOSSES 10 20 30'];
    if (!t) return ['THE TOWER', '', 'loading...'];
    // a run: the floor, the format and the best floor, the buffs (and the lives, when there are or were any), then THE RETRIES: how many are left and how many the climb has used
    if (r) return ['THE TOWER', 'FLOOR ' + r.floor + '/' + r.floors, r.format + ' BEST ' + Math.max(t.record.best['3v3'], t.record.best['6v6']), 'BUFFS ' + r.held.length + (r.lives > 0 || r.livesUsed > 0 ? ' LIVES ' + r.lives : '')].concat(retryLines(r.retry));
    // no run: the record (and the retries of every finished climb, once there are some)
    return ['THE TOWER', t.run && t.run.broken ? 'BROKEN RUN' : 'NO RUN YET', 'BEST 3v3 ' + t.record.best['3v3'], 'BEST 6v6 ' + t.record.best['6v6'], 'WON ' + t.record.wins + ' OF ' + t.record.runs].concat(t.record.retries > 0 ? ['RETRIES ' + short(t.record.retries)] : []);
  }
  /** The text the message box shows for the selected row of MY BUFFS / ACHIEVEMENTS, wrapped to the window: { key, lines, pages, page, msg: [two lines] } or null when no row is selected. */
  function textOf(path) {
    let text = '', key = '';
    if (path === 'tower-buffs') {
      const r = liveRun(); if (!r) return null;
      const items = S.buffs.tab === 0 ? r.held : r.synergies, c = clamp(S.buffs.cursor, 0, Math.max(0, items.length - 1)), it = items[c];
      if (!it) return null;
      text = it.text || ''; key = S.buffs.tab + ':' + c + ':' + it.id;
    } else {
      const t = tw(); if (!t) return null;
      const list = t.achievements, c = clamp(S.ach.cursor, 0, Math.max(0, list.length - 1)), a = list[c];
      if (!a) return null;
      text = a.desc; key = 'a:' + c + ':' + a.id;
    }
    const lines = wrapLines(text, measureText, textPx());
    if (path === 'tower-ach') { const t = tw(), a = t.achievements[clamp(S.ach.cursor, 0, Math.max(0, t.achievements.length - 1))]; if (a && a.at === null) lines.push('(not earned yet)'); }
    const pages = Math.max(1, Math.ceil(lines.length / 2)), st = path === 'tower-buffs' ? S.buffs : S.ach;
    const page = st.pageKey === key ? clamp(st.page, 0, pages - 1) : 0;
    return { key, lines, pages, page, msg: [lines[page * 2] || '', lines[page * 2 + 1] || ''] };
  }
  /** A turns the page of a long text. -> true when it did (there was a next page). */
  function turnPage(path) {
    const x = textOf(path); if (!x || x.page >= x.pages - 1) return false;
    const st = path === 'tower-buffs' ? S.buffs : S.ach;
    st.pageKey = x.key; st.page = x.page + 1; return true;
  }
  const listLen = () => (S.buffs.tab === 0 ? (liveRun() ? liveRun().held.length : 0) : (liveRun() ? liveRun().synergies.length : 0));
  function windowOf(n, cursor, offset, size) {
    let off = clamp(offset, 0, Math.max(0, n - size));
    if (cursor < off) off = cursor; else if (cursor >= off + size) off = cursor - size + 1;
    return clamp(off, 0, Math.max(0, n - size));
  }

  function view(path, base) {
    clampCursor(path);
    const out = { ...base, screen: path, title: false, about: null, record: undefined, msg: null, menu: null, mascot: null, tower: null };
    delete out.record;
    const loading = env.dataState() === 'loading', ready = env.dataState() === 'ready';
    if (path === 'tower' || path === 'tower-new') {
      const rs = menuRows(path), cur = S.cursor[path], row = rs[cur];
      out.menu = { rows: rs.map(({ values, ...r }) => r), cursor: cur };
      out.msg = S.confirm && path === 'tower' ? [S.confirm.kind === 'giveup' ? 'Give up this climb?' : '', S.confirm.kind === 'giveup' ? 'The run counts as over.' : ''] : (path === 'tower' ? helpHome(row) : helpNew(row));
      const lr = liveRun();
      out.tower = { kind: path, panel: { lines: path === 'tower' ? panelLines() : panelLines() }, confirm: S.confirm && path === 'tower' ? { cursor: S.confirm.cursor } : null, state: loading ? 'loading' : ready ? 'ready' : 'unavailable', scout: null, sets: null,
        // the climb's status in plain values (the status window draws its lines; the screen reader says these)
        status: path === 'tower' && lr ? { floor: lr.floor, floors: lr.floors, lostTry: lr.lostTry || null, retry: lr.retry ? { ...lr.retry } : null, lives: lr.lives, saved: !tw() || tw().saved !== false } : null };
      // the window over the menu: the next trainer's Pokemon (home), or the TEAM list (NEW RUN)
      if (path === 'tower' && S.overlay && S.overlay.kind === 'scout' && scouted()) {
        const tr = run().trainer;
        out.tower.scout = { floor: run().floor, name: tr.name, boss: !!tr.boss, size: tr.size, species: tr.species.slice(), names: (tr.names || []).slice(), shiny: (tr.shiny || []).slice() };
        out.msg = ['Floor ' + run().floor + ': ' + tr.name + (tr.boss ? ' (BOSS)' : ''), 'A or B closes this.'];
      }
      if (path === 'tower-new' && S.overlay && S.overlay.kind === 'sets') {
        const list = listChoices(), n = list.length, c = clamp(S.overlay.cursor, 0, n - 1), rows = TGEOM.sets.rows, off = Math.floor(c / rows) * rows;
        out.tower.sets = { cursor: c - off, abs: c, offset: off, total: n, page: off / rows + 1, pages: Math.ceil(n / rows), rows: list.slice(off, off + rows).map((x) => ({ id: x.id, name: x.name, who: x.who, tag: x.tag, kind: x.kind, size: x.size, species: x.species.slice(), shiny: x.shiny.slice(), names: x.names.slice(), chosen: x.id === S.nw.team })) };
        out.msg = choiceWords(list[c]);
      }
      return out;
    }
    const r = liveRun();
    if (path === 'tower-offer') {
      const balls = offerBalls(), c = S.offer.cursor;
      const d = S.offer.confirm;
      out.tower = {
        kind: path, state: !tw() ? 'loading' : balls.length ? 'ready' : 'empty', floor: r ? r.floor - 1 : 0, floors: r ? r.floors : 30, balls: balls.map((b) => ({ ...b })), cursor: c, canSkip: true, hover: S.hover,
        confirm: d ? { kind: d.kind, cursor: d.cursor } : null,
      };
      out.msg = d ? (d.kind === 'take' ? ['Take this buff?', d.name] : ['Take nothing this time?', 'The offer is gone for good.']) : balls.length ? ['Floor ' + (r.floor - 1) + ' cleared. Choose one.', 'A takes it. B: Tower menu.'] : ['No buff is waiting.', 'B goes back.'];
      if (S.flash && !d) out.msg = S.flash;          // (a note replaces the idle prompt only: never the question that is open)
      return out;
    }
    if (path === 'tower-buffs') {
      const n = listLen(), c = clamp(S.buffs.cursor, 0, Math.max(0, n - 1)), off = windowOf(n, c, S.buffs.offset, TGEOM.list.rows);
      const items = !r ? [] : S.buffs.tab === 0 ? r.held : r.synergies;
      out.tower = { kind: path, state: r ? 'ready' : 'empty', tab: S.buffs.tab, cursor: c - off, abs: c, offset: off, total: n, rows: items.slice(off, off + TGEOM.list.rows).map((x) => ({ ...x })), detail: S.buffs.detail && items[c] ? { ...items[c] } : null, counts: r ? [r.held.length, r.synergies.length] : [0, 0] };
      const it = items[c], px = textOf(path);
      out.msg = S.buffs.detail ? ['A or B closes this.', ''] : it && px ? px.msg : [S.buffs.tab === 0 ? 'You hold no buffs yet.' : 'No synergy is active yet.', 'L and R switch BUFFS / SYNERGIES.'];
      if (px && !S.buffs.detail) { out.tower.more = px.page < px.pages - 1; out.tower.page = px.page + 1; out.tower.pages = px.pages; }
      return out;
    }
    if (path === 'tower-ach') {
      const t = tw(), list = t ? t.achievements : [], n = list.length, c = clamp(S.ach.cursor, 0, Math.max(0, n - 1)), off = windowOf(n, c, S.ach.offset, TGEOM.list.rows);
      out.tower = { kind: path, state: t ? 'ready' : 'loading', cursor: c - off, abs: c, offset: off, total: n, earned: t ? t.earned : 0, rows: list.slice(off, off + TGEOM.list.rows).map((x) => ({ ...x })) };
      const px = textOf(path);
      out.msg = px ? px.msg : ['', ''];
      if (px) { out.tower.more = px.page < px.pages - 1; out.tower.page = px.page + 1; out.tower.pages = px.pages; }
      return out;
    }
    if (path === 'tower-last') {
      const t = tw();
      out.tower = { kind: path, state: t && t.last ? 'ready' : 'empty', last: t && t.last ? JSON.parse(JSON.stringify(t.last)) : null };
      out.msg = ['A or B goes back.', ''];
      return out;
    }
    return out;
  }

  /* ------------------------------------------------------------------------------------------ transitions */
  function enter(path) {
    S.flash = null; S.confirm = null; S.hover = null; S.overlay = null;
    if (path !== 'tower') S.autoDone = true;                 // only the HOME screen opens a pending offer by itself, and once: a player who has been on any other Tower screen has chosen where to be (B from the offer must not bounce back into it)
    if (path === 'tower') { const p = prof(); S.profileId = p ? p.id : S.profileId; }
    if (path === 'tower-new') { S.nw = { team: 'random', format: '3v3', formatTouched: false, token: ++S.tokenSeq, picked: null }; S.cursor['tower-new'] = 0; normaliseNew(); }
    if (path === 'tower-offer') S.offer = { cursor: 0, confirm: null };
    if (path === 'tower-buffs') S.buffs = { tab: 0, cursor: 0, offset: 0, detail: false, pageKey: '', page: 0 };
    if (path === 'tower-ach') S.ach = { cursor: 0, offset: 0, pageKey: '', page: 0 };
  }

  /** The data changed (the store answered, or a step was applied): keep the screen consistent with it. -> effects (a screen change, or none). A note set around the step ("You took X!") survives the screen change the step's data causes. */
  function onData() {
    const keep = S.flash, fx = onDataScreen();
    if (keep && fx.length) S.flash = keep;
    return fx;
  }
  function onDataScreen() {
    const path = env.path();
    if (!isTowerPath(path)) return [];
    const r = liveRun(), t = tw();
    for (const p of Object.keys(S.cursor)) clampCursor(p);
    if (path === 'tower' && !S.autoDone && t && r && r.phase === 'offer' && env.arrivedByLink()) { return env.go('tower-offer'); }          // (once: entering the offer sets autoDone, see enter)
    if (path === 'tower-offer' && t && !(r && r.phase === 'offer')) { S.offer.confirm = null; return env.back(); }
    if (path === 'tower-offer' && S.offer.confirm && !sameOffer(S.offer.confirm)) S.offer.confirm = null;          // the offer the question was about is gone (another tab answered it, or a newer one is up): the question closes
    if (path === 'tower-offer') S.offer.cursor = clamp(S.offer.cursor, 0, offerBalls().length);
    if (path === 'tower-buffs' && t && !r) return env.back();
    if (path === 'tower-last' && t && !t.last) return env.back();
    if (path === 'tower-new') normaliseNew();
    if (path === 'tower' && S.overlay && S.overlay.kind === 'scout' && !scouted()) S.overlay = null;          // (the fight it was about is over)
    if (path === 'tower-new' && S.overlay && S.overlay.kind === 'sets') S.overlay.cursor = clamp(S.overlay.cursor, 0, listChoices().length - 1);
    return [];
  }

  function cycleProfile(dir) {
    const ps = profiles(), p = prof(); if (ps.length < 2) return;
    S.profileId = ps[(ps.findIndex((x) => x.id === p.id) + dir + ps.length) % ps.length].id; S.cursor.tower = 0; S.autoDone = true;
  }

  function activateHome(row) {
    S.flash = null;
    const p = prof(), r = run();
    switch (row.id) {
      case 'fight': return r && !r.broken ? [{ type: 'tower-fight', profileId: p.id, seed: r.seed, floor: r.floor }] : [];
      case 'offer': return env.go('tower-offer');
      case 'scout': if (scouted()) S.overlay = { kind: 'scout' }; return [];
      case 'buffs': return env.go('tower-buffs');
      case 'drop': S.confirm = { kind: 'giveup', cursor: 1 }; return [];
      case 'new':
        if (!p) return row.disabled ? [] : env.go('tower-new');
        if (row.disabled) { S.flash = writable() ? ['The Tower is still loading.', 'Try again in a moment.'] : ['This profile is from a newer', 'version of the Arena.']; return []; }
        if (r) { S.confirm = { kind: 'giveup', cursor: 1, then: 'new' }; return []; }
        return env.go('tower-new');
      case 'last': return env.go('tower-last');
      case 'ach': if (row.disabled) return []; return env.go('tower-ach');
      case 'trainer': cycleProfile(1); return [];
      default: return env.back();
    }
  }
  function pressHome(a) {
    if (S.overlay && S.overlay.kind === 'scout') { if (a === 'a' || a === 'b' || a === 'start') S.overlay = null; return []; }
    if (S.confirm) {
      const c = S.confirm;
      if (a === 'left' || a === 'right' || a === 'up' || a === 'down') { c.cursor ^= 1; return []; }
      if (a === 'b') { S.confirm = null; return []; }
      if (a === 'a') {
        S.confirm = null;
        if (c.cursor !== 0) return [];
        const p = prof(), r = run();
        if (c.then === 'new') return [{ type: 'tower-giveup', profileId: p.id, seed: r ? r.seed : null }].concat(env.go('tower-new'));
        return [{ type: 'tower-giveup', profileId: p.id, seed: r ? r.seed : null }];
      }
      return [];
    }
    const rs = homeRows(), cur = S.cursor.tower, row = rs[cur];
    switch (a) {
      case 'up': S.flash = null; S.cursor.tower = (cur + rs.length - 1) % rs.length; return [];
      case 'down': S.flash = null; S.cursor.tower = (cur + 1) % rs.length; return [];
      case 'left': if (row && row.id === 'trainer') cycleProfile(-1); return [];
      case 'right': if (row && row.id === 'trainer') cycleProfile(1); return [];
      case 'a': return row ? activateHome(row) : [];
      case 'b': return env.back();
      default: return [];
    }
  }
  /** The TEAM list: up / down a row, left / right a page, A chooses, B closes it with the choice as it was. */
  function pressSets(a) {
    const list = listChoices(), n = list.length, o = S.overlay, page = TGEOM.sets.rows;
    switch (a) {
      case 'up': o.cursor = (o.cursor + n - 1) % n; return [];
      case 'down': o.cursor = (o.cursor + 1) % n; return [];
      case 'left': case 'l': o.cursor = clamp(o.cursor - page, 0, n - 1); return [];
      case 'right': case 'r': o.cursor = clamp(o.cursor + page, 0, n - 1); return [];
      case 'a': { const c = list[clamp(o.cursor, 0, n - 1)]; S.overlay = null; if (c) { if (c.id.startsWith(SET)) S.nw.picked = c.id; S.nw.team = c.id; normaliseNew(); } return []; }
      case 'b': case 'start': S.overlay = null; return [];
      default: return [];
    }
  }
  function openSets() { const list = listChoices(); S.flash = null; S.overlay = { kind: 'sets', cursor: Math.max(0, list.findIndex((c) => c.id === S.nw.team)) }; }
  function pressNew(a) {
    if (S.overlay && S.overlay.kind === 'sets') return pressSets(a);
    const rs = newRows(), cur = S.cursor['tower-new'], row = rs[cur];
    const change = (dir) => {
      if (!row) return [];
      if (row.id === 'team') { const ids = teamChoices().map((t) => t.id); S.nw.team = cycle(ids, S.nw.team, dir); normaliseNew(); }
      else if (row.id === 'format') { S.nw.format = cycle(allowedFormats(), S.nw.format, dir); S.nw.formatTouched = true; }
      return [];
    };
    switch (a) {
      case 'up': S.flash = null; S.cursor['tower-new'] = (cur + rs.length - 1) % rs.length; return [];
      case 'down': S.flash = null; S.cursor['tower-new'] = (cur + 1) % rs.length; return [];
      case 'left': return change(-1);
      case 'right': return change(1);
      case 'a':
        if (!row) return [];
        if (row.id === 'team') { openSets(); return []; }          // (the list of every team and set; the arrows still cycle the random team and the saved ones)
        if (row.kind === 'choice') return change(1);
        if (row.id === 'back') return env.back();
        { const p = prof(); if (env.dataState() !== 'ready') return []; return [{ type: 'tower-new', profileId: p ? p.id : null, teamId: S.nw.team === 'random' ? null : S.nw.team, format: S.nw.format, token: S.nw.token }]; }
      case 'b': return env.back();
      default: return [];
    }
  }

  /** The question "take this buff?" / "take nothing?" names the offer it was opened on: the run, the floor, the offer's key and the ball. YES answers THAT offer, whatever the screen's data has become since. */
  function pinOffer(kind, balls, c) {
    const r = liveRun(), b = kind === 'take' ? balls[c] : null;
    return { kind, cursor: 1, seed: r ? r.seed : null, floor: r ? r.floor : 0, key: r && r.offer ? r.offer.key : undefined, id: b ? b.id : null, name: b ? b.name : '' };
  }
  /** Is the offer in the data now the one the question was opened on? */
  function sameOffer(c) { const r = liveRun(); return !!r && r.phase === 'offer' && !!r.offer && r.seed === c.seed && r.floor === c.floor && r.offer.key === c.key; }
  function pressOffer(a) {
    const balls = offerBalls(), n = balls.length, o = S.offer;
    if (!n) return a === 'b' || a === 'a' ? env.back() : [];
    if (o.confirm) {
      if (a === 'left' || a === 'right' || a === 'up' || a === 'down') { o.confirm.cursor ^= 1; return []; }
      if (a === 'b') { o.confirm = null; return []; }
      if (a === 'a') {
        const c = o.confirm; o.confirm = null;
        if (c.cursor !== 0) return [];
        const p = prof();
        return [{ type: 'tower-pick', profileId: p.id, seed: c.seed, id: c.id, floor: c.floor, offer: c.key }];
      }
      return [];
    }
    switch (a) {
      case 'left': case 'l': S.flash = null; o.cursor = (o.cursor + n) % (n + 1); return [];
      case 'right': case 'r': S.flash = null; o.cursor = (o.cursor + 1) % (n + 1); return [];
      case 'up': S.flash = null; o.cursor = o.cursor === n ? n - 1 : o.cursor; return [];
      case 'down': S.flash = null; o.cursor = n; return [];
      case 'a': S.flash = null; o.confirm = pinOffer(o.cursor === n ? 'skip' : 'take', balls, o.cursor); return [];
      case 'start': S.flash = null; if (o.cursor !== n) { o.cursor = n; return []; } o.confirm = pinOffer('skip', balls, o.cursor); return [];
      case 'b': return env.back();          // the Tower menu: the offer is still waiting there (CHOOSE A BUFF), and MY BUFFS is the row under it
      default: return [];
    }
  }
  function pressBuffs(a) {
    const b = S.buffs, n = listLen();
    if (b.detail) { if (a === 'a' || a === 'b' || a === 'start') b.detail = false; return []; }
    switch (a) {
      case 'up': if (n) b.cursor = (b.cursor + n - 1) % n; return [];
      case 'down': if (n) b.cursor = (b.cursor + 1) % n; return [];
      case 'left': case 'l': case 'right': case 'r': b.tab ^= 1; b.cursor = 0; b.offset = 0; return [];
      case 'a': if (turnPage('tower-buffs')) return []; if (n && b.tab === 0) b.detail = true; return [];
      case 'b': return env.back();
      default: return [];
    }
  }
  function pressAch(a) {
    const n = (tw() ? tw().achievements.length : 0), s = S.ach, size = TGEOM.list.rows;
    switch (a) {
      case 'up': if (n) s.cursor = (s.cursor + n - 1) % n; return [];
      case 'down': if (n) s.cursor = (s.cursor + 1) % n; return [];
      case 'left': case 'l': s.cursor = clamp(s.cursor - size, 0, Math.max(0, n - 1)); return [];
      case 'right': case 'r': s.cursor = clamp(s.cursor + size, 0, Math.max(0, n - 1)); return [];
      case 'a': if (turnPage('tower-ach')) return []; return env.back();
      case 'b': return env.back();
      default: return [];
    }
  }

  /* ------------------------------------------------------------------------------------------ pointer */
  function hit(path, x, y) {
    if ((path === 'tower' || path === 'tower-new') && S.overlay) {
      if (S.overlay.kind === 'scout') return { kind: 'overlay' };
      const g = TGEOM.sets, y0 = g.y + g.top, n = listChoices().length, off = Math.floor(clamp(S.overlay.cursor, 0, n - 1) / g.rows) * g.rows, shown = Math.min(g.rows, n - off);
      if (x >= g.x && x < g.x + g.w && y >= y0 && y < y0 + shown * g.pitch) return { kind: 'set', index: off + Math.floor((y - y0) / g.pitch) };
      return { kind: 'overlay' };
    }
    if (path === 'tower' || path === 'tower-new') {
      if (path === 'tower' && S.confirm) return inR(TGEOM.yes, x, y) ? { kind: 'yes' } : inR(TGEOM.no, x, y) ? { kind: 'no' } : null;
      const rs = menuRows(path), m = TGEOM.menu, pitch = pitchFor(rs.length);
      if (x < m.x - 6 || x >= m.x + m.w + 6 || y < m.y || y >= m.y + rs.length * pitch) return null;
      const index = Math.floor((y - m.y) / pitch), row = rs[index];
      return { kind: 'row', index, zone: row && row.kind === 'choice' && x < m.x + m.w * 0.45 + 6 && x > m.x + 38 ? 'prev' : 'main' };
    }
    if (path === 'tower-offer') {
      const balls = offerBalls(), n = balls.length, o = S.offer;
      if (o.confirm) return inR(TGEOM.yes, x, y) ? { kind: 'yes' } : inR(TGEOM.no, x, y) ? { kind: 'no' } : null;
      if (!n) return null;
      if (inR(TGEOM.skip, x, y)) return { kind: 'ball', index: n };
      const cs = ballCentres(n), h = TGEOM.balls.sheet / 2 + 5;
      for (let i = 0; i < n; i++) if (Math.abs(x - cs[i].x) <= h && Math.abs(y - cs[i].y) <= h + 4) return { kind: 'ball', index: i };
      if (inR(TGEOM.info, x, y)) return { kind: 'info' };
      return null;
    }
    if (path === 'tower-buffs' || path === 'tower-ach') {
      const g = TGEOM.list, n = path === 'tower-buffs' ? listLen() : (tw() ? tw().achievements.length : 0), off = path === 'tower-buffs' ? windowOf(n, S.buffs.cursor, S.buffs.offset, g.rows) : windowOf(n, S.ach.cursor, S.ach.offset, g.rows);
      if (path === 'tower-buffs' && S.buffs.detail) return { kind: 'detail' };
      if (inR(TGEOM.msg, x, y)) return { kind: 'msg' };
      const y0 = g.y + g.top;
      if (x < g.x - 6 || x >= g.x + g.w + 6 || y < y0 - 2 || y >= y0 + Math.min(n, g.rows) * g.pitch + 2) return null;
      const index = off + clamp(Math.floor((y - y0) / g.pitch), 0, Math.min(n, g.rows) - 1);
      return n ? { kind: 'item', index } : null;
    }
    if (path === 'tower-last') return { kind: 'page' };
    return null;
  }
  function pointer(path, ev) {
    if (!ev) return [];
    if (ev.kind === 'wheel') { const n = Math.abs(ev.steps || 0); const act = (ev.steps || 0) > 0 ? 'down' : 'up'; let out = []; for (let i = 0; i < n; i++) out = out.concat(press(path, path === 'tower-offer' ? (act === 'down' ? 'right' : 'left') : act)); return out; }
    const h = ev.x === undefined || ev.x === null ? null : hit(path, ev.x, ev.y);
    if (!h) { if (ev.kind === 'move') S.hover = null; return []; }
    const moving = ev.kind === 'move' || ev.kind === 'down';
    if ((path === 'tower' || path === 'tower-new') && (h.kind === 'overlay' || h.kind === 'set')) {
      if (h.kind === 'overlay') return ev.kind === 'click' && S.overlay && S.overlay.kind === 'scout' ? press(path, 'a') : [];          // (a tap closes the scouting window; outside the TEAM list's rows it does nothing)
      const same = S.overlay.cursor === h.index;
      S.overlay.cursor = h.index;
      return ev.kind === 'click' && same ? press(path, 'a') : [];          // (a row is chosen by a tap on the row already selected, as the Tower's lists do)
    }
    if (path === 'tower' || path === 'tower-new') {
      if (h.kind === 'yes' || h.kind === 'no') { if (moving) { if (S.confirm) S.confirm.cursor = h.kind === 'yes' ? 0 : 1; return []; } if (S.confirm) S.confirm.cursor = h.kind === 'yes' ? 0 : 1; return press(path, 'a'); }
      if (moving) { if (S.cursor[path] !== h.index) S.flash = null; S.cursor[path] = h.index; return []; }
      if (ev.kind !== 'click') return [];
      if (S.cursor[path] !== h.index) S.flash = null;
      S.cursor[path] = h.index;
      const row = menuRows(path)[h.index];
      if (row && row.kind === 'choice' && h.zone === 'prev') return press(path, 'left');
      return press(path, 'a');
    }
    if (path === 'tower-offer') {
      const o = S.offer;
      if (h.kind === 'yes' || h.kind === 'no') { if (o.confirm) o.confirm.cursor = h.kind === 'yes' ? 0 : 1; return moving ? [] : press(path, 'a'); }
      if (h.kind === 'ball') {
        if (moving) { S.hover = h.index; if (!o.confirm) { if (o.cursor !== h.index) S.flash = null; o.cursor = h.index; } return []; }
        if (ev.kind === 'click' && !o.confirm) { o.cursor = h.index; return press(path, 'a'); }
        return [];
      }
      return [];
    }
    if (path === 'tower-buffs' || path === 'tower-ach') {
      if (h.kind === 'detail') return ev.kind === 'click' ? press(path, 'a') : [];
      if (h.kind === 'msg') { if (ev.kind === 'click') turnPage(path); return []; }          // a tap on the message box turns the page of a long text
      if (h.kind === 'item') {
        const same = (path === 'tower-buffs' ? S.buffs.cursor : S.ach.cursor) === h.index;
        if (path === 'tower-buffs') S.buffs.cursor = h.index; else S.ach.cursor = h.index;
        if (ev.kind === 'click') {
          if (path === 'tower-ach') return same ? (turnPage(path), []) : [];          // (a row is selected by a tap, its text paged by the next)
          const px = textOf(path);
          return same || !px || px.pages === 1 ? press(path, 'a') : [];
        }
      }
      return [];
    }
    if (path === 'tower-last') return ev.kind === 'click' ? env.back() : [];
    return [];
  }

  function press(path, a) {
    if (path === 'tower') return pressHome(a);
    if (path === 'tower-new') return pressNew(a);
    if (path === 'tower-offer') return pressOffer(a);
    if (path === 'tower-buffs') return pressBuffs(a);
    if (path === 'tower-ach') return pressAch(a);
    if (path === 'tower-last') return a === 'a' || a === 'b' ? env.back() : [];
    return [];
  }

  function rects(path) {
    if ((path === 'tower' || path === 'tower-new') && S.overlay) {
      if (S.overlay.kind === 'scout') return [{ ...TGEOM.scout }];
      const g = TGEOM.sets, n = listChoices().length, off = Math.floor(clamp(S.overlay.cursor, 0, n - 1) / g.rows) * g.rows;
      return Array.from({ length: Math.min(g.rows, n - off) }, (_, i) => ({ x: g.x, y: g.y + g.top + i * g.pitch, w: g.w, h: g.pitch }));
    }
    if (path === 'tower' || path === 'tower-new') { const m = TGEOM.menu, rs = menuRows(path), pitch = pitchFor(rs.length); return rs.map((_, i) => ({ x: m.x - 4, y: m.y + i * pitch, w: m.w + 8, h: pitch })); }
    if (path === 'tower-offer') { const cs = ballCentres(offerBalls().length), h = TGEOM.balls.sheet; return cs.map((c) => ({ x: c.x - h / 2, y: c.y - h / 2, w: h, h })).concat([{ ...TGEOM.skip }]); }
    return [];
  }

  return {
    paths: TOWER_PATHS, enter, onData, view, press, pointer, hit, rects, menuRows,
    state: () => JSON.parse(JSON.stringify({ profileId: prof() ? prof().id : null, cursor: S.cursor, nw: S.nw, offer: S.offer, buffs: S.buffs, ach: S.ach, confirm: S.confirm, autoDone: S.autoDone, overlay: S.overlay })),
    notify(lines) { S.flash = Array.isArray(lines) ? lines.slice(0, 2).map(String) : [String(lines), '']; },
    selectedProfileId: () => (prof() ? prof().id : null),
    setProfile(id) { S.profileId = id; },
    resetAuto() { S.autoDone = false; },
  };
}
