// pokemonarena/js/trophies_hub.js -- THE TROPHY CASE in the hub's 240x160 picture: every trophy of trophies.js, earned or not, and the one the TRAINER CARD shows. The app's state machine.
// pokemonarena/INAPP.md "The app interface" is the contract with the hub; its section "TROPHIES" says what a trophy is and where it is shown.
//
// Pure ES module (browser + Node): no DOM, no ROM, no clock, no storage, no randomness, nothing heavy imported (it is in the hub's first paint). What it knows of the trainer comes from
// trophies_ctl.js (setData: the ACTIVE trainer's id, name, read-only flag, the facts trophies.js reads from the profile, and the stored choice card.trophy).
//
// THE PATH
//   trophies   (parent 'trainer': the card's TROPHY slot opens it) the case: 24 trophies, eight to a row, each the ROM item icon of trophies.js on a ROM party-menu chip; one not earned yet
//              is an empty grey chip with a "?". The highlighted one's name is on the window's foot line with how far it is (37/100) or whether it is on the card; the message box says its
//              rule and what A does. The d-pad / a hover / the wheel move the highlight; A (or a tap) on an EARNED trophy puts it on the card (a 'show' effect), on the one ON the card
//              takes it off (trophy null), on one not earned yet is refused in words with the failure sound. B goes back.
//              OPENED, IT HOLDS NOTHING until the ctl has read the active trainer again (the words say it is opening): what it showed on its last visit may be another trainer's (a SWITCH
//              since) or old, and an A on it would write to that trainer. And for DIALOG_ARM_TICKS (hub_dialog.js, 0.6 s) it ACTS on no A and no tap (the d-pad, a hover, the wheel and
//              B work): the card's TROPHY slot lies over the case's first row, so the second tap of a double tap on the slot, or a second A, would land on a trophy and put it on the
//              card (or take it off) -- the same arm delay a question nobody asked for waits (online_hub.js INVITE_ARM_TICKS).
//
// THE CTL'S DOOR (trophies_ctl.js; a Node test plays the ctl)
//   setData(d)      d = { state: 'ready', profileId, name, readOnly, facts, stored } | { state: 'none' } (no trainer) | { state: 'unavailable' } (no storage) | null (loading)
//                   facts: trophies.js trophyFacts(profile); stored: the card's trophy as stored (shown only while it is earned)
//   saved(result)   the 'show' finished: { ok: true, trophy } | { ok: false, why: 'readonly' | 'notsaved' | 'conflict' | 'invalid' | 'nostore' | 'unearned' | 'switched' | 'failed' } -> effects.
//                   The words of the outcome stay in the message box until the next input ('switched': the trainer it was for is not the active one any more)
//   saving()        is a save under way?
//
// EFFECTS (app: 'trophies', carried out by trophies_ctl.js)
//   { type: 'opened', path }                       the case was opened: the ctl reads the active trainer
//   { type: 'show', profileId, trophy }            put this trophy on the card (trophy: an EARNED id) or take it off (trophy: null)
//   { type: 'data' }                               (from onData, once the ctl has handed data) read the trainer again: something was saved
// A press decides its own sound only for a refusal ({ type: 'sfx', key: 'se_failure' }); everything else is the hub's menu sound.

import { TROPHIES, trophyById, cleanFacts, earnedFrom, progressOf, TROPHY_ID_RE } from './trophies.js';
import { moveCursor } from './trainer_hub.js';
import { DIALOG_ARM_TICKS } from './hub_dialog.js';

export const ID = 'trophies';
export const PATHS = Object.freeze(['trophies']);
export const parentOf = () => 'trainer';
const TITLE = 'Pokemon Arena - Trophy Case';

const fz = Object.freeze;
/** Where everything of the case stands (shared by the hit tests here and trophies_screen.js). Every window rectangle is a ROM window's INTERIOR. */
export const TPG = fz({
  strip: fz({ title: fz({ x: 4, y: -2 }), count: fz({ right: 236, y: -2 }) }),
  win: fz({ x: 8, y: 18, w: 224, h: 88 }),
  grid: fz({ x: 8, y: 18, cols: 8, rows: 3, cw: 28, ch: 25 }),
  foot: fz({ x: 12, y: 92, right: 228 }),
});
/** Cell `i` of the grid (what a pointer takes; the chip and the 24x24 icon are drawn inside it). */
export function cellRect(i) { const G = TPG.grid; return { x: G.x + (i % G.cols) * G.cw, y: G.y + Math.floor(i / G.cols) * G.ch, w: G.cw, h: G.ch }; }
const PER = TPG.grid.cols * TPG.grid.rows;

/** Every sentence of the case. Each line fits the message box (tools/pokemonarena_trophies_test.mjs measures them in the ROM font). */
export const WORDS = fz({
  loading: fz(['Opening the TROPHY CASE...', '']),
  none: fz(['You have no TRAINER yet, and so', 'no trophies.   B: back']),
  unavailable: fz(['Storage could not be opened here:', 'no trophies to show.   B: back']),
  keys: fz({ show: 'Earned!   A: show it on your card', off: 'On your card.   A: take it off', locked: 'Not earned yet.   B: back', readOnly: 'Earned. (read-only TRAINER)' }),
  so: (have, need) => have + ' of ' + need + ' so far.   B: back',
  locked: fz(['Not earned yet: earn it first,', 'then it can go on your card.']),
  readOnly: fz(['This TRAINER is read-only here.', 'Its card cannot be changed.']),
  saving: fz(['Saving...', '']),
  shown: fz(['It is on your TRAINER CARD now!', 'B: back to the card']),
  off: fz(['Taken off your TRAINER CARD.', 'B: back to the card']),
  failed: fz({
    readonly: fz(['This TRAINER is read-only here:', 'nothing was saved.']),
    notsaved: fz(['This browser is not keeping', 'TRAINERS: nothing was saved.']),
    conflict: fz(['Changed in another tab meanwhile:', 'nothing was saved. Try again.']),
    invalid: fz(['That could not be saved:', 'the card was refused.']),
    nostore: fz(['Storage could not be opened here:', 'nothing was saved.']),
    unearned: fz(['That trophy is not earned (any', 'more): nothing was saved.']),
    switched: fz(['Another TRAINER is in use now:', 'nothing was saved.']),
    failed: fz(['That could not be saved.', 'Try again.']),
  }),
  footShown: 'ON YOUR CARD',
  footEarned: 'EARNED',
});

const FRESH = fz({ repeat: false });
const SILENT = fz([fz({ type: 'sfx', key: null })]);          // (an A or a tap the case does not act on yet: no sound either)
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function createTrophiesHub(ctx) {
  const S = { data: null, loaded: false, cursor: null, flash: null, saving: false, input: 0, arm: 0 };

  /* -------------------------------------------------------------------------------------------- what the ctl gave */
  const ready = () => !!S.data && S.data.state === 'ready';
  /** Just opened: an A or a tap does not act yet (it is the one that opened the case, or the second of a double tap on the card's slot). */
  const unarmed = () => S.arm > 0;
  const earned = () => (ready() ? earnedFrom(S.data.facts) : []);
  /** The trophy the card shows: the stored choice, while it is earned. */
  const shown = () => { if (!ready()) return null; const id = S.data.stored; return id && trophyById(id) && earned().includes(id) ? id : null; };
  const cur = () => { const n = TROPHIES.length; if (Number.isInteger(S.cursor)) return Math.max(0, Math.min(n - 1, S.cursor)); const s = shown(); return s ? TROPHIES.findIndex((t) => t.id === s) : 0; };

  /* -------------------------------------------------------------------------------------------- the message box */
  function note(lines, bad) { S.flash = { lines: [String(lines[0] || ''), String(lines[1] || '')], bad: !!bad, seq: S.input }; }
  const refuse = (lines) => { note(lines, true); return [{ type: 'sfx', key: 'se_failure' }]; };

  /* -------------------------------------------------------------------------------------------- A on a trophy */
  function act(i) {
    if (!ready()) return [];
    const t = TROPHIES[i]; if (!t) return [];
    S.cursor = i;
    if (!earned().includes(t.id)) return refuse(WORDS.locked);
    if (S.data.readOnly) return refuse(WORDS.readOnly);
    S.saving = true;
    return [{ app: ID, type: 'show', profileId: S.data.profileId, trophy: shown() === t.id ? null : t.id }];
  }
  function hit(x, y) {
    if (!ready() || S.saving) return null;
    for (let i = 0; i < Math.min(PER, TROPHIES.length); i++) { const r = cellRect(i); if (x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h) return { kind: 'trophy', index: i, id: TROPHIES[i].id }; }
    return null;
  }

  /* -------------------------------------------------------------------------------------------- the view */
  function screenView() {
    if (!S.data) return { v: { state: 'loading', title: 'TROPHY CASE', count: '', cells: [], foot: null }, msg: WORDS.loading.slice() };
    if (S.data.state !== 'ready') return { v: { state: S.data.state === 'none' ? 'none' : 'unavailable', title: 'TROPHY CASE', count: '', cells: [], foot: null }, msg: (S.data.state === 'none' ? WORDS.none : WORDS.unavailable).slice() };
    const E = earned(), on = shown(), c = cur(), t = TROPHIES[c], got = E.includes(t.id), p = progressOf(t, S.data.facts);
    const cells = TROPHIES.slice(0, PER).map((x, i) => ({ id: x.id, item: x.item, earned: E.includes(x.id), on: i === c, shown: x.id === on }));
    const status = !got ? (t.need > 1 ? p.have + '/' + p.need : '') : t.id === on ? WORDS.footShown : WORDS.footEarned;
    const keys = !got ? (t.need > 1 ? WORDS.so(p.have, p.need) : WORDS.keys.locked) : S.data.readOnly ? WORDS.keys.readOnly : t.id === on ? WORDS.keys.off : WORDS.keys.show;
    return { v: { state: 'ready', title: 'TROPHY CASE', count: E.length + '/' + TROPHIES.length, cells, foot: { name: t.name, status } }, msg: [t.rule, keys] };
  }
  function view(path, base) {
    const sv = screenView();
    const msg = S.saving ? WORDS.saving.slice() : S.flash ? S.flash.lines.slice() : sv.msg;
    return { ...base, screen: path, app: ID, mascot: null, menu: null, msg: [String(msg[0] || ''), String(msg[1] || '')], trophies: { ...sv.v, bad: !!(S.flash && S.flash.bad) && !S.saving }, entry: null };
  }
  function speak(v) {
    const t = v && v.trophies; if (!t) return '';
    const says = ['Trophy case.'];
    if (t.state === 'ready') {
      const [e, n] = t.count.split('/');
      says.push(e + ' of ' + n + ' earned.');
      const c = t.cells.find((x) => x.on);
      if (c && t.foot) says.push('Selected: ' + t.foot.name + (c.earned ? (c.shown ? ', on your card.' : ', earned.') : ', not earned yet' + (t.foot.status ? ', ' + t.foot.status.replace('/', ' of ') : '') + '.'));
    }
    return says.concat((v.msg || []).filter(Boolean)).join(' ').replace(/\{E\}/g, 'E').replace(/\{[A-Z]+\}/g, '');
  }

  return {
    id: ID, paths: PATHS, parent: parentOf,
    // (what the last visit held is dropped: the ctl reads the ACTIVE trainer again on 'opened'; and the case is armed, see the header)
    enter(path) { S.flash = null; S.cursor = null; S.data = null; S.arm = DIALOG_ARM_TICKS; return [{ app: ID, type: 'opened', path }]; },
    leave() { S.flash = null; },
    press(path, action, info) {
      S.input++;
      if (S.flash && S.flash.seq !== S.input) S.flash = null;
      if (S.saving) return [];
      if (action === 'b') return ctx.back();
      if (!ready()) return [];
      if (action === 'a') return unarmed() ? SILENT.slice() : act(cur());
      const n = Math.min(PER, TROPHIES.length), to = moveCursor(cur(), n, TPG.grid.cols, PER, action, !!((info || FRESH).repeat));
      S.cursor = to;
      return [];
    },
    hit: (path, x, y) => hit(x, y),
    pointer(path, ev) {
      if (!ev) return [];
      const acts = ev.kind === 'click' || ev.kind === 'wheel';
      if (acts) { S.input++; if (S.flash && S.flash.seq !== S.input) S.flash = null; }
      if (S.saving || !ready()) return [];
      if (ev.kind === 'wheel') { const k = Math.abs(ev.steps | 0); let c = cur(); for (let i = 0; i < k; i++) c = moveCursor(c, Math.min(PER, TROPHIES.length), TPG.grid.cols, PER, (ev.steps | 0) > 0 ? 'down' : 'up', true); S.cursor = c; return []; }
      const h = ev.x === undefined || ev.x === null ? null : hit(ev.x, ev.y);
      if (!h) return [];
      S.cursor = h.index;
      if (ev.kind !== 'click') return [];
      return unarmed() ? SILENT.slice() : act(h.index);          // (the highlight follows a tap the case does not act on yet)
    },
    rects() {
      if (!ready() || S.saving) return [];
      return TROPHIES.slice(0, PER).map((t, i) => ({ ...cellRect(i), kind: 'trophy', index: i, id: t.id }));
    },
    tick() { if (S.arm > 0) S.arm--; return []; },          // (the hub ticks an app only while one of its screens is open: the arm delay counts while the case is seen)
    view, speak,
    onData() { return S.loaded ? [{ app: ID, type: 'data' }] : []; },
    wantsText: () => false,
    type: () => [],
    title: () => TITLE,
    state() {
      const r = ready();
      return { state: S.data ? S.data.state : 'loading', profileId: r ? S.data.profileId : null, cursor: r ? cur() : null, earned: r ? earned().length : 0, shown: shown(), saving: S.saving, armed: !unarmed(), note: S.flash ? S.flash.lines.join(' ').slice(0, 80) : null };
    },

    /* ------------------------------------------------------------------------------------------ the ctl's door */
    setData(d) {
      S.loaded = true;
      if (!isObj(d)) { S.data = null; return; }
      if (d.state === 'none' || d.state === 'unavailable') { S.data = { state: d.state }; return; }
      S.data = { state: 'ready', profileId: typeof d.profileId === 'string' ? d.profileId : null, name: String(d.name || ''), readOnly: !!d.readOnly, facts: cleanFacts(d.facts), stored: typeof d.stored === 'string' && TROPHY_ID_RE.test(d.stored) ? d.stored : null };
      if (!S.data.profileId) S.data = { state: 'none' };
    },
    saved(r) {
      if (!S.saving) return [];
      S.saving = false;
      S.input++;
      if (r && r.ok) {
        if (ready() && (r.trophy === null || trophyById(r.trophy))) S.data.stored = r.trophy;
        note(r.trophy ? WORDS.shown : WORDS.off);
        return [{ type: 'sfx', key: 'se_success' }];
      }
      note(WORDS.failed[r && typeof r.why === 'string' && Object.prototype.hasOwnProperty.call(WORDS.failed, r.why) ? r.why : 'failed'], true);
      return [{ type: 'sfx', key: 'se_failure' }];
    },
    saving: () => S.saving,
  };
}

export const APP = Object.freeze({ id: ID, paths: PATHS, parent: parentOf, create: (ctx) => createTrophiesHub(ctx) });
