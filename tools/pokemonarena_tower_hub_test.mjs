// tools/pokemonarena_tower_hub_test.mjs -- the Pokemon Tower's HUB screens in Node: the state machine (tower_hub.js through hub_model.js), the ROM renderer (tower_screen.js through hub_screen.js) and the main menu that
// now scrolls. The browser side (a real Chrome playing a run) is tools/pokemonarena_tower_page_test.mjs; the golden pictures are in hub.golden.json (tools/pokemonarena_hub_test.mjs).
//
//   node tools/pokemonarena_tower_hub_test.mjs             the cases
//   node tools/pokemonarena_tower_hub_test.mjs --mutants   ALSO break tower_hub.js / hub_model.js / tower_screen.js one way at a time; every break must trip a NAMED check
//
// The data every screen is drawn from comes from the game itself (tools/pokemonarena_hub_lib.mjs towerFixtures: real runs driven through tower_session.js with fixed seeds).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as L from './pokemonarena_hub_lib.mjs';

const { root, J } = L;
const SRC = path.join(root, 'pokemonarena', 'js');
const WANT_MUTANTS = process.argv.includes('--mutants');
const C = L.makeCounter('tower hub');
const ok = C.ok;
const clone = (x) => JSON.parse(JSON.stringify(x));
const imp = (dir, f, bust) => import(pathToFileURL(path.join(dir, f)).href + (bust ? '?x=' + bust : ''));
const T = await L.mod('tables.js');
const pack = T.loadPack(L.readRom(), { verify: 'header', dexText: false });
const F = await L.towerFixtures(pack);
const BU = await L.mod('battle_ui.js');
const rom = L.readRom();
// THE RETRIES (2026-11-17: a lost floor is tried again, three times a floor): the same real runs as F, with tries lost through the game's own reducers (never a hand-made summary)
const SS = await L.mod('tower_session.js'), TWR = await L.mod('tower.js');
const lossOf = (tw) => SS.reduceFinishFloor(tw, { floor: tw.current.floor, seed: tw.current.seed, result: { floor: tw.current.floor, result: 'l', turns: 6, faints: 3 }, pack, now: 1700000000000, tries: TWR.tryNumber(tw.current) }).tower;
const markOf = (tw) => SS.reduceMarkFight(tw, { floor: tw.current.floor, seed: tw.current.seed, attempt: 7, tries: TWR.tryNumber(tw.current) }).tower;
const rawRetry = lossOf(F.raw.fight), rawLastTry = lossOf(lossOf(rawRetry));
const rawRecord = { ...clone(F.raw.none), runs: F.raw.none.runs + 1, wins: 1, winsByFormat: { '3v3': 1, '6v6': 0 }, best: { ...F.raw.none.best, '3v3': 30 }, floors: F.raw.none.floors + 30, retries: 14, fewestRetries: { '3v3': 2, '6v6': null }, last: { ...clone(F.raw.none.last), retries: 5 } };
const FR = {
  retry: SS.summarizeTower(rawRetry, pack), lastTry: SS.summarizeTower(rawLastTry, pack), unsaved: SS.summarizeTower(rawRetry, pack, { saved: false }),          // the last try of the floor was lost once / three times; the same in a browser that keeps nothing
  left: SS.summarizeTower(markOf(rawRetry), pack), leftLast: SS.summarizeTower(markOf(rawLastTry), pack),                                                       // a fight that was begun and left, with two retries in hand / with none
  record: SS.summarizeTower(rawRecord, pack),                                                                                                                  // no run: a record with retries (14 in all, a 3v3 climb won with 2, a last run with 5)
};
// THE SETS (2026-12-05): the Tower's data as the hub gets it once the ROM is known (tower_screen.js hands the hub's ROM to tower_rom.js): the 22 gym masters' parties read from it and the 6 famous teams
const TSETS = await L.mod('tower_sets.js'), CFG_FORMATS = (await L.mod('tower_config.js')).CONFIG.formats;
const FS = { ...clone(F.none), sets: TSETS.setList(pack, { rom }) };
// SCOUTING REPORT held (in place of the fight fixture's third pick): the summary the game's own summarizeTower makes of that run, with the next trainer's species
const FSC = (() => { const raw = clone(F.raw.fight), c = raw.current; c.held[2] = { id: 'scouting-report', p: 1 }; c.history[2].pick = { id: 'scouting-report', tier: 0 }; return SS.summarizeTower(raw, pack); })();
if (!FSC.run || !FSC.run.trainer || !Array.isArray(FSC.run.trainer.species)) throw new Error('the scouting fixture has no revealed trainer');

const mkData = (towers, o = {}) => ({ state: 'ready', activeId: 'p1', profiles: towers.map((tw, i) => ({ id: 'p' + (i + 1), name: ['RED', 'BLUE', 'GREEN'][i], readOnly: !!(o.readOnly && o.readOnly[i]), tower: tw,
  teams: [{ id: 't' + (i + 1) + 'a', name: 'Kanto Squad', size: 3, legal: true, problems: 0, names: ['A', 'B', 'C'], lead: { species: 25 }, ruleset: 'arena-gen3-standard' }, { id: 't' + (i + 1) + 'b', name: 'Big Six', size: 6, legal: true, problems: 0, names: ['A', 'B', 'C', 'D', 'E', 'F'], lead: { species: 6 }, ruleset: 'arena-gen3-standard' },
    { id: 't' + (i + 1) + 'c', name: 'Duo', size: 2, legal: true, problems: 0, names: ['A', 'B'], lead: { species: 9 }, ruleset: 'arena-gen3-standard' }, { id: 't' + (i + 1) + 'd', name: 'Broken', size: 3, legal: false, problems: 2, names: ['A'], lead: { species: 3 }, ruleset: 'arena-gen3-standard' },
    { id: 't' + (i + 1) + 'e', name: 'Lv100', size: 6, legal: true, problems: 0, names: ['A'], lead: { species: 3 }, ruleset: 'arena-gen3-standard+lv100' }] })) });
const eff = (list, type) => list.filter((e) => e.type === type);
const press = (m, ...as) => { let out = []; for (const a of as) out = out.concat(m.press(a)); return out; };
const curOf = (m) => { const st = m.state(); return m.path() in st.cursor ? st.cursor[m.path()] : st.tower.cursor[m.path()]; };
const toRow = (m, id) => { for (let i = 0; i < 24 && m.rows()[curOf(m)].id !== id; i++) m.press('down'); return m.rows()[curOf(m)].id === id; };
const labels = (m) => { const mn = m.view().menu; return mn ? mn.rows.map((r) => r.label) : []; };
const plainOk = (v) => { const seen = []; (function walk(x, p) { if (x === undefined || typeof x === 'function') seen.push(p); else if (x && typeof x === 'object') for (const k of Object.keys(x)) walk(x[k], p + '.' + k); })(v, 'view'); return seen; };

/* ================================================================================================ the state machine */
// a check that THROWS must not hide the failures already found: they are kept, and the abort is one more failure
function checkModel(HM, TH) {
  const f = [];
  try { checkModelBody(HM, f, TH); } catch (err) { f.push('checks aborted by an exception: ' + (err && err.message)); }
  return f;
}
function checkModelBody(HM0, f, TH) {
  // An app may answer a data refresh with an effect for its own ctl ({ app, ... }: INAPP.md "The app interface"; the online app does, so that its ctl runs from page load).
  // Those are not the Tower's: this family reads what the TOWER answers, so setData's effects are read without them.
  const HM = { ...HM0, createHubModel: (o) => { const m0 = HM0.createHubModel(o); return Object.create(m0, { setData: { value: (d) => m0.setData(d).filter((x) => !(x && x.app)) } }); } };
  const t = (name, cond, detail) => {
    let good = false, why = '';
    try { good = !!cond(); } catch (err) { why = ' [threw: ' + (err && err.message) + ']'; }
    if (good) return;
    if (!why && detail) { try { why = ' [' + detail() + ']'; } catch (err) { why = ' [detail threw]'; } }
    f.push(name + why);
  };
  const mk = (data, o) => { const m = HM.createHubModel({ mascot: 25, ...(o || {}) }); if (data) m.setData(data); return m; };
  const tower = (m) => { toRow(m, 'tower'); return m.press('a'); };
  const D = (tw, o) => mkData([tw], o);
  // ---- the main menu row and the screens it leads to
  let m = mk(D(F.fight)); const mainRows = m.rows(); let e = tower(m);
  t('main: the TOWER row is the fourth row (PLAY ONLINE joined the menu above it) and opens the Tower screen', () => (mainRows[3].id === 'tower' && mainRows[3].label === 'TOWER' && m.path() === 'tower' && eff(e, 'screen').length === 1 && e[0].path === 'tower'), () => (J(e)));
  e = m.press('b'); t('tower: B goes back to the main menu with the cursor on TOWER (the same effect the other screens give: a return to main needs no flag)', () => (m.path() === 'main' && e.length === 1 && e[0].path === 'main' && e[0].back === undefined && m.state().cursor.main === 3), () => (J(e)));
  // ---- the home screen by state
  m = mk(D(F.fight)); tower(m);
  t('home: a run waiting for its fight shows FIGHT: FLOOR n first', () => (J(labels(m)) === J(['FIGHT: FLOOR ' + F.fight.run.floor, 'MY BUFFS', 'NEW RUN', 'LAST RUN', 'ACHIEVEMENTS', 'BACK'])), () => (J(labels(m))));
  t('home: the message says who is next', () => (/^Next: /.test(m.view().msg[0]) && m.view().msg[1].includes('Pokemon')), () => (J(m.view().msg)));
  t('home: the status panel names the floor, the buffs held and the best floor', () => (m.view().tower.panel.lines[1] === 'FLOOR ' + F.fight.run.floor + '/30' && m.view().tower.panel.lines[3] === 'BUFFS ' + F.fight.run.held.length), () => (J(m.view().tower.panel.lines)));
  e = m.press('a'); t('home: A on FIGHT asks the page to fight the floor the run is waiting for', () => (e.length === 1 && e[0].type === 'tower-fight' && e[0].profileId === 'p1' && e[0].seed === F.fight.run.seed && e[0].floor === F.fight.run.floor), () => (J(e)));
  m = mk(D(F.offer3)); tower(m);
  t('home: a run with an offer pending shows CHOOSE A BUFF, and A opens the offer', () => (labels(m)[0] === 'CHOOSE A BUFF' && (e = m.press('a'), m.path() === 'tower-offer' && e[0].path === 'tower-offer')), () => (J(labels(m))));
  m = mk(D(F.none)); tower(m);
  t('home: no run, a last run: NEW RUN / LAST RUN / ACHIEVEMENTS / BACK, with the records in the panel', () => (J(labels(m)) === J(['NEW RUN', 'LAST RUN', 'ACHIEVEMENTS', 'BACK']) && /^BEST 3v3/.test(m.view().tower.panel.lines[2])), () => (J(labels(m)) + J(m.view().tower.panel.lines)));
  m = mk(D(F.empty)); tower(m);
  t('home: a profile that never climbed has no LAST RUN row', () => (J(labels(m)) === J(['NEW RUN', 'ACHIEVEMENTS', 'BACK'])), () => (J(labels(m))));
  m = mk({ state: 'ready', activeId: null, profiles: [] }); tower(m);
  t('home: with no profile there is NEW RUN (it makes one) and BACK, and the panel explains the Tower', () => (J(labels(m)) === J(['NEW RUN', 'BACK']) && m.view().tower.panel.lines[1] === '30 FLOORS' && !m.view().menu.rows[0].disabled), () => (J(labels(m))));
  m = mk(D(null)); tower(m);
  t('home: while the Tower\'s code is still loading the rows that need it are not usable and the message says so', () => (m.view().menu.rows.find((r) => r.id === 'new').disabled === true && /Looking for your climb/.test(m.view().msg[0]) && (e = (toRow(m, 'new'), m.press('a')), e.length === 0 && /still loading/.test(m.view().msg[0]))), () => (J(m.view().msg)));
  m = mk(D(F.none, { readOnly: [true] })); tower(m);
  t('home: a profile of a newer build cannot start a run (NEW RUN is disabled and says why)', () => (m.view().menu.rows.find((r) => r.id === 'new').disabled === true && (toRow(m, 'new'), e = m.press('a'), e.length === 0 && /newer/.test(m.view().msg.join(' ')))), () => (J(m.view().msg)));
  m = mk({ state: 'unavailable', profiles: [], note: 'x' }); tower(m);
  t('home: unreadable storage is named', () => (/could not be read/.test(m.view().msg[0])), () => (J(m.view().msg)));
  const broken = clone(F.fight); broken.run = { broken: true, why: 'x' };
  m = mk(D(broken)); tower(m);
  t('home: a run that cannot be read is offered to be dropped, never fought', () => (labels(m)[0] === 'DROP THIS RUN' && !labels(m).includes('MY BUFFS')), () => (J(labels(m))));
  // ---- THE RETRIES: the RETRY FLOOR row, the message that says the climb is saved, the status window, a fight that was left, the record
  {
    const fl = FR.retry.run.floor;
    m = mk(D(FR.retry)); tower(m);
    t('retry: the first row reads RETRY FLOOR n when the last try of the floor was lost (the same row with the same effect: A asks the page to fight that floor)', () => (J(labels(m)) === J(['RETRY FLOOR ' + fl, 'MY BUFFS', 'NEW RUN', 'LAST RUN', 'ACHIEVEMENTS', 'BACK']) && FR.retry.run.lostTry === 'retry' && fl === F.fight.run.floor && (e = m.press('a'), e.length === 1 && e[0].type === 'tower-fight' && e[0].seed === FR.retry.run.seed && e[0].floor === fl)), () => (J(labels(m)) + J(e)));
    m = mk(D(FR.retry)); tower(m);
    t('retry: the message of RETRY FLOOR says the climb is saved, how many retries this floor has left and how many the climb has used', () => (J(m.view().msg) === J(['The climb is saved on floor ' + fl + '.', '2 of 3 retries left here, 1 used.'])), () => (J(m.view().msg)));
    t('retry: the status panel shows the retries left on this floor and the retries used on the climb (RETRIES LEFT 2/3, RETRIES USED 1), after the floor, the best floor and the buffs', () => { const ln = m.view().tower.panel.lines; return ln.length === 6 && ln[1] === 'FLOOR ' + fl + '/30' && /^3v3 BEST \d+$/.test(ln[2]) && ln[3] === 'BUFFS ' + FR.retry.run.held.length && ln[4] === 'RETRIES LEFT 2/3' && ln[5] === 'RETRIES USED 1'; }, () => (J(m.view().tower.panel.lines)));
    m = mk(D(F.fight)); tower(m);
    t('retry: a floor that has not been lost keeps FIGHT and "Next: ...", and its panel says RETRIES LEFT 3/3, RETRIES USED 0', () => (labels(m)[0] === 'FIGHT: FLOOR ' + fl && /^Next: /.test(m.view().msg[0]) && m.view().tower.panel.lines[4] === 'RETRIES LEFT 3/3' && m.view().tower.panel.lines[5] === 'RETRIES USED 0'), () => (J(m.view().tower.panel.lines)));
    m = mk(D(FR.lastTry)); tower(m);
    t('retry: on the last try of a floor the message says no retry is left, and the panel says 0/3', () => (labels(m)[0] === 'RETRY FLOOR ' + fl && J(m.view().msg) === J(['The climb is saved on floor ' + fl + '.', 'Last try: no retry left, 3 used.']) && m.view().tower.panel.lines[4] === 'RETRIES LEFT 0/3' && m.view().tower.panel.lines[5] === 'RETRIES USED 3'), () => (J(m.view().msg) + J(m.view().tower.panel.lines)));
    m = mk(D(FR.unsaved)); tower(m);
    t('retry: in a browser that keeps no profiles the message does NOT say the climb is saved: it says it is not', () => (J(m.view().msg) === J(['This climb is NOT being saved:', 'this browser keeps no profiles.']) && m.view().tower.status.saved === false), () => (J(m.view().msg)));
    m = mk(D(FR.left)); tower(m);
    t('retry: a fight that was left says what coming back costs (one of the retries left; the climb, when none is left)', () => (J(m.view().msg) === J(['You left a fight unfinished.', 'That costs 1 of the 2 retries left.']) && (m = mk(D(FR.leftLast)), tower(m), J(m.view().msg) === J(['You left a fight unfinished.', 'No retry is left: the climb ends.']))), () => (J(m.view().msg)));
    m = mk(D(FR.record)); tower(m);
    t('retry: with no run the panel shows the retries of every finished climb once there are some (a record that has none keeps its five lines)', () => (m.view().tower.panel.lines.length === 6 && m.view().tower.panel.lines[5] === 'RETRIES 14' && (m = mk(D(F.none)), tower(m), m.view().tower.panel.lines.length === 5)), () => (J(m.view().tower.panel.lines)));
    m = mk(D(FR.record)); tower(m); toRow(m, 'new');
    t('retry: the record line of NEW RUN names the fewest retries of a won climb in each format (a Tower never won keeps the words that explain the climb)', () => (J(m.view().msg) === J(['Fewest retries to win:', '3v3 2, 6v6 not won yet.']) && (m = mk(D(F.none)), tower(m), toRow(m, 'new'), /^Climb 30 floors/.test(m.view().msg[0]))), () => (J(m.view().msg)));
    m = mk(D(FR.record)); tower(m); toRow(m, 'last'); m.press('a');
    t('retry: LAST RUN shows the retries of the finished run', () => (m.path() === 'tower-last' && m.view().tower.last.retries === 5), () => (J(m.view().tower.last)));
    t('retry: the words follow the config (one place makes them): a cap for the whole climb, no cap at all, no retries at all, a cap of two digits; and a count the window cannot hold beside its words (past 999: no stored run has one) is shown as RETRIES 999+', () => (
      J(TH.retryLines({ scope: 'run', cap: 3, left: 2, used: 1 })) === J(['RETRIES LEFT 2/3', 'RETRIES USED 1']) && TH.retryWords({ scope: 'run', cap: 3, left: 2, used: 1 }) === '2 of 3 retries left, 1 used.'
      && J(TH.retryLines({ scope: 'none', cap: null, left: 296, used: 4 })) === J(['RETRIES NO LIMIT', 'RETRIES USED 4']) && TH.retryWords({ scope: 'none', cap: null, left: 296, used: 4 }) === 'Retries used on this climb: 4.'
      && J(TH.retryLines({ scope: 'floor', cap: 0, left: 0, used: 0 })) === J(['NO RETRIES']) && TH.retryWords({ scope: 'floor', cap: 0, left: 0, used: 0 }) === 'No retries: a loss ends the climb.'
      && J(TH.retryLines({ scope: 'floor', cap: 30, left: 12, used: 18 })) === J(['RETRIES 12/30', 'RETRIES USED 18']) && J(TH.retryLines(null)) === '[]' && TH.retryWords(null) === ''
      && J(TH.retryLines({ scope: 'floor', cap: 3, left: 0, used: 999 })) === J(['RETRIES LEFT 0/3', 'RETRIES USED 999']) && TH.retryLines({ scope: 'floor', cap: 3, left: 0, used: 1000 })[1] === 'RETRIES 999+' && TH.retryLines({ scope: 'none', cap: null, left: 0, used: 1000000 })[1] === 'RETRIES 999+'), () => (J(TH.retryLines({ scope: 'none', cap: null, left: 296, used: 4 }))));
    const say = (mm) => TH.speakTower(mm.view());
    // (THE EXPECTATION CHANGED with the review of 2026-11-17: on the RETRY FLOOR row the retry sentence used to be spoken TWICE, once by the status and once by the row's message. It is said once now: by the
    //  message on that row, by the status on every other row.)
    m = mk(D(FR.retry)); tower(m); const sp1 = say(m); toRow(m, 'buffs'); const sp1b = say(m);
    const times = (s, x) => s.split(x).length - 1, RS = '2 of 3 retries left here, 1 used.';
    t('retry: the screen reader is told the floor, the retries left and used, and the RETRY FLOOR row, each ONCE (on the RETRY FLOOR row the message carries the retry sentence, so the status does not say it a second time; on any other row the status says it)', () => (sp1.includes('Floor ' + fl + ' of 30. The climb is saved on floor ' + fl + '. ' + RS) && times(sp1, RS) === 1 && sp1.includes('selected RETRY FLOOR ' + fl) && sp1b.includes('Floor ' + fl + ' of 30. ' + RS) && times(sp1b, RS) === 1 && sp1b.includes('selected MY BUFFS') && !/ {2}/.test(sp1 + sp1b)), () => (sp1 + ' || ' + sp1b));
    m = mk(D(FR.record)); tower(m); toRow(m, 'last'); m.press('a'); const sp2 = say(m);
    m = mk(D(F.none)); tower(m); toRow(m, 'last'); m.press('a'); const sp3 = say(m);
    t('retry: the screen reader is told the retries of the last run (and "no retry" for a run that used none)', () => (/, 5 retries/.test(sp2) && /, no retry/.test(sp3)), () => (sp2 + ' || ' + sp3));
  }
  // ---- NEW RUN: giving up the run under way, then the team and format
  m = mk(D(F.fight)); tower(m); toRow(m, 'new'); e = m.press('a');
  t('new: with a run under way A asks first (YES / NO, NO is chosen), and nothing is given up yet', () => (e.length === 0 && m.view().tower.confirm && m.view().tower.confirm.cursor === 1 && /Give up/.test(m.view().msg[0])), () => (J(m.view())));
  e = m.press('b'); t('new: B answers NO: the run is kept', () => (e.length === 0 && m.view().tower.confirm === null && m.path() === 'tower'), () => (''));
  m.press('a'); e = press(m, 'left', 'a');
  t('new: YES gives the run up (one effect) and goes on to the team screen', () => (e.length === 2 && e[0].type === 'tower-giveup' && e[0].profileId === 'p1' && e[0].seed === F.fight.run.seed && e[1].path === 'tower-new' && m.path() === 'tower-new'), () => (J(e)));
  m = mk(D(F.none)); tower(m); toRow(m, 'new'); e = m.press('a');
  t('new: with no run A goes straight to the team screen', () => (m.path() === 'tower-new' && e[0].path === 'tower-new'), () => (J(e)));
  t('new: rows TEAM / FORMAT / START / BACK; a random team and the legal standard-rules teams only (not the broken one, not the level-100 one)', () => (J(labels(m)) === J(['TEAM', 'FORMAT', 'START', 'BACK']) && m.view().menu.rows[0].value === 'RANDOM TEAM' && m.view().menu.rows[0].count === 4), () => (J(m.view().menu.rows)));
  const seen = []; for (let i = 0; i < 5; i++) { seen.push(m.view().menu.rows[0].value); m.press('right'); }
  t('new: the team choices are RANDOM TEAM, Kanto Squad, Big Six, Duo and then round again', () => (J(seen) === J(['RANDOM TEAM', 'Kanto Squad', 'Big Six', 'Duo', 'RANDOM TEAM'])), () => (J(seen)));
                                                         // the loop above pressed right five times, so it ended on Kanto Squad again
  t('new: back on the first team (Kanto Squad) after the lap', () => (m.view().menu.rows[0].value === 'Kanto Squad'), () => (J(m.view().menu.rows[0])));
  press(m, 'right', 'right');
  t('new: a team of two plays 6v6 only (the format is forced and cannot be cycled to 3v3)', () => (m.view().menu.rows[0].value === 'Duo' && m.view().menu.rows[1].value === '6v6' && (press(m, 'down', 'right', 'right', 'left'), m.view().menu.rows[1].value === '6v6')), () => (J(m.view().menu.rows)));
  press(m, 'up', 'left', 'left', 'down');
  const f0 = m.view().menu.rows[1].value; press(m, 'right'); const f1 = m.view().menu.rows[1].value; press(m, 'right');
  t('new: a team of three or more may play either format (the format cycles between 3v3 and 6v6)', () => (m.view().menu.rows[0].value === 'Kanto Squad' && f0 !== f1 && [f0, f1].sort().join() === '3v3,6v6' && m.view().menu.rows[1].value === f0), () => (J([f0, f1])));
  press(m, 'right'); press(m, 'down'); e = m.press('a');
  t('new: START asks the page to start a run with that team and format (one effect, nothing else)', () => (e.length === 1 && e[0].type === 'tower-new' && e[0].profileId === 'p1' && e[0].teamId === 't1a' && e[0].format === f1), () => (J(e)));
  m = mk(D(F.none)); tower(m); toRow(m, 'new'); m.press('a'); press(m, 'down', 'down'); e = m.press('a');
  t('new: START on a random team sends teamId null', () => (e[0].type === 'tower-new' && e[0].teamId === null && e[0].format === '3v3'), () => (J(e)));
  m = mk(null); m.goto('tower'); m.goto('tower-new'); press(m, 'down', 'down'); e = m.press('a');
  t('new: START while the profiles are still being read does nothing', () => e.length === 0, () => J(e));
  m = mk({ state: 'ready', activeId: null, profiles: [] }); tower(m); m.press('a'); press(m, 'down', 'down'); e = m.press('a');
  t('new: with no profile START sends profileId null (the page makes one)', () => (e.length === 1 && e[0].profileId === null && e[0].teamId === null), () => (J(e)));
  m = mk(D(F.none)); tower(m); toRow(m, 'new'); m.press('a'); press(m, 'down', 'down', 'down'); e = m.press('a');
  t('new: BACK returns to the Tower screen', () => (m.path() === 'tower' && e[0].path === 'tower' && e[0].back === true), () => (J(e)));
  // ---- THE TEAM LIST AND THE SETS (2026-12-05; the owner: "there should be like pokemon sets to choose from as well as random as an option"): A on TEAM opens a list of RANDOM, the saved teams and
  //      every set; the arrows of the TEAM row still cycle RANDOM and the saved teams (and the set chosen from the list)
  {
    let v;
    const nSets = FS.sets.length, N = 1 + 3 + nSets, gym = FS.sets.find((s) => s.id === 'rom-891'), fam = FS.sets.find((s) => s.id === 'drake-rs');
    m = mk(D(FS)); tower(m); toRow(m, 'new'); m.press('a'); e = m.press('a'); v = m.view();
    t('sets: A on TEAM opens the TEAM list and sends nothing: RANDOM, the 3 saved teams, then every set (' + nSets + '), four rows a page, the current choice marked', () => (nSets === 28 && e.length === 0 && m.path() === 'tower-new' && v.tower.sets && v.tower.sets.total === N && v.tower.sets.rows.length === 4 && v.tower.sets.page === 1 && v.tower.sets.pages === Math.ceil(N / 4) && J(v.tower.sets.rows.map((r) => r.id)) === J(['random', 't1a', 't1b', 't1c']) && v.tower.sets.rows[0].chosen === true && J(v.msg) === J(['A random legal team of six.', 'A: choose a team or a set.'])), () => J(v.tower.sets));
    press(m, 'down'); t('sets: down moves a row and the message says what that team is', () => (m.view().tower.sets.abs === 1 && J(m.view().msg) === J(['Kanto Squad (3 Pokemon).', 'One of your saved teams.'])), () => J(m.view().msg));
    press(m, 'right'); v = m.view(); t('sets: right turns a page (the cursor moves four rows) and the message is the set\'s own two lines', () => (v.tower.sets.abs === 5 && v.tower.sets.page === 2 && v.tower.sets.rows[0].id === 'set:' + FS.sets[0].id && J(v.msg) === J(FS.sets[1].lines) && v.tower.sets.rows[1].species.length === FS.sets[1].size), () => J({ abs: v.tower.sets.abs, msg: v.msg }));
    press(m, 'left'); t('sets: left turns back a page', () => (m.view().tower.sets.abs === 1 && m.view().tower.sets.page === 1), () => J(m.view().tower.sets.abs));
    m = mk(D(FS)); tower(m); toRow(m, 'new'); m.press('a'); m.press('a'); press(m, 'up'); v = m.view();
    t('sets: up from the first row wraps to the last set, on the last page', () => (v.tower.sets.abs === N - 1 && v.tower.sets.page === v.tower.sets.pages && v.tower.sets.rows[v.tower.sets.cursor].id === 'set:' + FS.sets[nSets - 1].id), () => J({ abs: v.tower.sets.abs }));
    // choose a gym master's party
    m = mk(D(FS)); tower(m); toRow(m, 'new'); m.press('a'); m.press('a'); press(m, 'down', 'down', 'down', 'down'); e = m.press('a'); v = m.view();
    t('sets: A chooses (a gym master\'s party from the ROM): the list closes, the TEAM row names the set, the message says what it is and what was left out', () => (e.length === 0 && v.tower.sets === null && v.menu.rows[0].value === gym.name && J(v.msg) === J(gym.lines) && /game's own/.test(v.msg[0])), () => J({ row: v.menu.rows[0], msg: v.msg }));
    toRow(m, 'start'); e = m.press('a');
    t('sets: START asks the page for a run with that set: teamId "set:<id>" (tower_session.js teamSnapshot builds it), nothing else', () => (e.length === 1 && e[0].type === 'tower-new' && e[0].teamId === 'set:rom-891' && e[0].profileId === 'p1' && CFG_FORMATS.includes(e[0].format)), () => J(e));
    // a famous team, by a tap: the first tap selects a row, a second tap on it chooses it
    m = mk(D(FS)); tower(m); toRow(m, 'new'); m.press('a'); m.press('a');
    const famAt = 1 + 3 + FS.sets.findIndex((s) => s.id === 'drake-rs');
    for (let g = 0; g < 12 && m.view().tower.sets && m.view().tower.sets.offset + 4 <= famAt; g++) m.press('right');          // (bounded: a list that does not reach the row must fail the check below, not hang)
    const rowY = TH.TGEOM.sets.y + TH.TGEOM.sets.top + (famAt - m.view().tower.sets.offset) * TH.TGEOM.sets.pitch + 5;
    const e1 = m.pointer({ kind: 'click', x: 60, y: rowY }), sel = m.view().tower.sets && m.view().tower.sets.abs; const e2 = m.pointer({ kind: 'click', x: 60, y: rowY }); v = m.view();
    t('sets: a tap on a row selects it and a second tap chooses it (a famous team from the code)', () => (e1.length === 0 && sel === famAt && e2.length === 0 && v.tower.sets === null && v.menu.rows[0].value === fam.name && J(v.msg) === J(fam.lines) && /Arena's/.test(v.msg[1])), () => J({ sel, famAt, row: v.menu.rows[0] }));
    press(m, 'right'); t('sets: with a set chosen, the TEAM row\'s arrows go on round RANDOM, the saved teams and that set', () => (m.view().menu.rows[0].value === 'RANDOM TEAM' && (press(m, 'left'), m.view().menu.rows[0].value === fam.name)), () => J(m.view().menu.rows[0]));
    // B closes the list and keeps the choice as it was
    m = mk(D(FS)); tower(m); toRow(m, 'new'); m.press('a'); m.press('a'); press(m, 'down', 'down', 'down', 'down'); e = m.press('b'); v = m.view();
    const keptSet = v.menu.rows[0].value; m.press('a'); press(m, 'down'); m.press('b'); const keptTeam = m.view().menu.rows[0].value;
    t('sets: B closes the list and keeps the team that was chosen (RANDOM TEAM), whether the cursor was on a set or on a saved team', () => (e.length === 0 && v.tower.sets === null && m.path() === 'tower-new' && keptSet === 'RANDOM TEAM' && keptTeam === 'RANDOM TEAM'), () => J({ keptSet, keptTeam }));
    e = m.press('b'); t('sets: ... and a second B leaves NEW RUN as it always did', () => (m.path() === 'tower' && e[0].back === true), () => J(e));
    // the list is in the screen's state, and a refresh of the data keeps the cursor inside the list
    m = mk(D(FS)); tower(m); toRow(m, 'new'); m.press('a'); m.press('a'); press(m, 'up');
    const st = m.state().tower; m.setData(D(F.none)); v = m.view();
    t('sets: the open list is in state(); new data with fewer sets keeps its cursor inside the list', () => (st.overlay && st.overlay.kind === 'sets' && st.overlay.cursor === N - 1 && v.tower.sets && v.tower.sets.abs === v.tower.sets.total - 1 && v.tower.sets.total === 1 + 3 + F.none.sets.length), () => J({ st: st.overlay, abs: v.tower.sets && v.tower.sets.abs }));
    // a profile with no saved team: the list is RANDOM and the sets
    m = mk((() => { const d = D(FS); d.profiles[0].teams = []; return d; })()); tower(m); toRow(m, 'new'); m.press('a'); m.press('a');
    t('sets: with no saved team the list is RANDOM and the sets', () => (m.view().tower.sets.total === 1 + nSets && m.view().tower.sets.rows[1].kind === 'rom'), () => J(m.view().tower.sets.rows.map((r) => r.id)));
  }
  // ---- SCOUTING REPORT (it was a no-op before 2026-12-05): its row, its window
  {
    let v;
    m = mk(D(F.fight)); tower(m);
    t('scout: without Scouting Report the home has no SCOUTING REPORT row', () => (!m.rows().some((r) => r.id === 'scout')), () => J(m.rows().map((r) => r.id)));
    m = mk(D(FSC)); tower(m);
    t('scout: holding it, the home has a SCOUTING REPORT row under the FIGHT row', () => (m.rows()[0].id === 'fight' && m.rows()[1].id === 'scout' && m.rows()[1].label === 'SCOUTING REPORT'), () => J(m.rows().map((r) => r.id)));
    toRow(m, 'scout'); e = m.press('a'); v = m.view();
    t('scout: A opens a window with the next trainer\'s Pokemon (the species the fight brings, from the summary) and sends nothing', () => (e.length === 0 && v.tower.scout && J(v.tower.scout.species) === J(FSC.run.trainer.species) && v.tower.scout.name === FSC.run.trainer.name && v.msg[0] === 'Floor ' + FSC.run.floor + ': ' + FSC.run.trainer.name + (FSC.run.trainer.boss ? ' (BOSS)' : '')), () => J({ e, scout: v.tower.scout }));
    e = m.press('down'); t('scout: the window keeps the keys while it is open (down moves nothing)', () => (m.view().tower.scout && curOf(m) === 1), () => J(curOf(m)));
    m.press('b'); t('scout: B closes it and the home is as it was', () => (m.view().tower.scout === null && m.path() === 'tower' && curOf(m) === 1), () => J(m.view().tower.scout));
    m.press('a'); m.press('a'); t('scout: A opens it and A closes it', () => (m.view().tower.scout === null && m.path() === 'tower'), () => '');
    m.press('a'); m.pointer({ kind: 'click', x: 120, y: 60 }); t('scout: a tap closes it', () => (m.view().tower.scout === null), () => '');
  }
  // ---- two trainers
  m = mk(mkData([F.fight, F.none])); tower(m);
  t('trainer: with two profiles there is a TRAINER row; right switches to the other climb', () => (labels(m).includes('TRAINER') && (toRow(m, 'trainer'), m.press('right'), labels(m)[0] === 'NEW RUN' && m.view().menu.rows.find((r) => r.id === 'trainer').value === 'BLUE')), () => (J(labels(m))));
  // ---- the offer
  m = mk(D(F.offer3)); tower(m); m.press('a');
  let v = m.view();
  t('offer: three balls, the first highlighted, with their names, rarities, colours and the ROM ball sprites', () => (m.path() === 'tower-offer' && v.tower.balls.length === 3 && v.tower.cursor === 0 && v.tower.balls.every((b) => b.name && ['green', 'blue', 'purple', 'gold'].includes(b.rarity) && /^#[0-9a-f]{6}$/.test(b.color) && [7, 9, 4, 13].includes(b.ball) && b.effectText)), () => (J(v.tower.balls.map((b) => [b.name, b.rarity, b.ball]))));
  t('offer: the message says the floor and how to choose (A takes it, B goes back to the Tower menu)', () => (/Floor 3 cleared/.test(v.msg[0]) && /A takes it/.test(v.msg[1]) && /B: Tower menu/.test(v.msg[1])), () => (J(v.msg)));
  press(m, 'right', 'right'); t('offer: right walks the balls, then the SKIP slot, then wraps to the first', () => (m.view().tower.cursor === 2 && (press(m, 'right'), m.view().tower.cursor === 3) && (press(m, 'right'), m.view().tower.cursor === 0)), () => (''));
  press(m, 'left'); t('offer: left from the first ball goes to SKIP', () => (m.view().tower.cursor === 3), () => (''));
  press(m, 'right'); e = press(m, 'a');
  t('offer: A on a ball asks "take this buff?" (NO is chosen) and nothing is taken yet', () => (e.length === 0 && m.view().tower.confirm && m.view().tower.confirm.kind === 'take' && m.view().tower.confirm.cursor === 1 && /Take this buff/.test(m.view().msg[0]) && m.view().msg[1] === F.offer3.run.offer.balls[0].name), () => (J(m.view().tower.confirm)));
  e = m.press('b'); t('offer: B answers NO', () => (e.length === 0 && m.view().tower.confirm === null && m.path() === 'tower-offer'), () => (''));
  m.press('a'); e = press(m, 'left', 'a');
  t('offer: YES takes the ball: one effect with the run, the offer\'s seed and the ball id', () => (e.length === 1 && e[0].type === 'tower-pick' && e[0].profileId === 'p1' && e[0].seed === F.offer3.run.seed && e[0].id === F.offer3.run.offer.balls[0].id), () => (J(e)));
  press(m, 'right'); m.press('a'); e = press(m, 'left', 'a');
  t('offer: the second ball is taken by its own id', () => (e[0].id === F.offer3.run.offer.balls[1].id), () => (J(e)));
  press(m, 'down'); e = m.press('a');
  t('offer: "down" goes to SKIP, and A there asks "take nothing?"', () => (m.view().tower.cursor === 3 && m.view().tower.confirm && m.view().tower.confirm.kind === 'skip' && /nothing/.test(m.view().msg[0]) && e.length === 0), () => (J(m.view().msg)));
  e = press(m, 'left', 'a'); t('offer: YES to that skips (id null)', () => (e.length === 1 && e[0].type === 'tower-pick' && e[0].id === null), () => (J(e)));
  m = mk(D(F.offer3)); tower(m); m.press('a');
  e = m.press('start'); t('offer: START moves the cursor to SKIP first, and asks only the second time', () => (e.length === 0 && m.view().tower.cursor === 3 && m.view().tower.confirm === null && (m.press('start'), m.view().tower.confirm && m.view().tower.confirm.kind === 'skip')), () => (''));
  // ---- B on the offer: back to the Tower menu, where MY BUFFS is, without losing the offer
  m = mk(D(F.offer3)); tower(m); m.press('a'); press(m, 'right'); e = m.press('b');
  t('offer: B steps back to the Tower menu (a screen change, no pick, no skip); the offer is still the run\'s: CHOOSE A BUFF is the first row and MY BUFFS the next', () => (m.path() === 'tower' && e.length === 1 && e[0].type === 'screen' && e[0].path === 'tower' && e[0].back === true && eff(e, 'tower-pick').length === 0 && labels(m)[0] === 'CHOOSE A BUFF' && labels(m)[1] === 'MY BUFFS'), () => (J(e) + ' ' + J(labels(m))));
  e = press(m, 'down', 'a'); t('offer: ... MY BUFFS is one row down: the held buffs, and B from there is back on the menu', () => (m.path() === 'tower-buffs' && (m.press('b'), m.path() === 'tower')), () => (m.path()));
  e = m.press('up'); e = press(m, 'a');
  t('offer: ... and CHOOSE A BUFF opens the same offer again, which can still be answered (the pick names the ball)', () => (m.path() === 'tower-offer' && m.view().tower.balls.length === 3 && (press(m, 'a'), true) && (e = press(m, 'left', 'a'), e.length === 1 && e[0].type === 'tower-pick' && e[0].id === F.offer3.run.offer.balls[0].id)), () => (m.path() + ' ' + J(e)));
  m = mk(null); m.goto('tower-offer'); m.setData(D(F.offer3)); m.press('b'); e = m.setData(D(F.offer3));
  t('data: after B from an offer the player opened by address, a data refresh leaves them on the Tower menu: the offer is NOT opened again by itself', () => (m.path() === 'tower' && e.length === 0 && m.setData(D(F.offer3)).length === 0 && m.path() === 'tower'), () => (m.path() + ' ' + J(e)));
  // ---- a pick names the offer it answers
  m = mk(D(F.offer3)); tower(m); m.press('a'); m.press('a'); e = press(m, 'left', 'a');
  t('offer: the pick carries the floor and the key of the offer it answers (an old screen cannot answer a newer offer)', () => (e.length === 1 && e[0].floor === F.offer3.run.floor && typeof e[0].offer === 'string' && e[0].offer === F.offer3.run.offer.key && /^\d+:[0-9a-f]+$/.test(e[0].offer)), () => (J(e)));
  // ---- the note after a step survives the screen change the step causes
  m = mk(D(F.offer3)); tower(m); m.press('a');
  m.tower.notify(['You took Power Training!', 'Floor 4 is next.']); e = m.setData(D(F.fight));
  t('note: a note set before the data refresh ("You took X!") is what the Tower screen says after the offer closes', () => (m.path() === 'tower' && e.length === 1 && J(m.view().msg) === J(['You took Power Training!', 'Floor 4 is next.'])), () => (m.path() + ' ' + J(m.view().msg)));
  press(m, 'down'); t('note: ... until the cursor moves', () => (J(m.view().msg) !== J(['You took Power Training!', 'Floor 4 is next.'])), () => (J(m.view().msg)));
  // ---- a refused pick's note does not stay on the offer screen
  {
    const NOTE = ['That could not be applied:', 'that offer is gone'], mid2 = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    m = mk(D(F.offer3)); tower(m); m.press('a'); m.tower.notify(NOTE);
    t('offer note: a note (a refused pick) shows over the idle prompt', () => (J(m.view().msg) === J(NOTE)), () => (J(m.view().msg)));
    press(m, 'right');
    t('offer note: ... until the cursor moves: then the prompt is back', () => (J(m.view().msg) !== J(NOTE) && /Floor 3 cleared/.test(m.view().msg[0])), () => (J(m.view().msg)));
    m.tower.notify(NOTE); press(m, 'a');
    t('offer note: a note set before the question opens is gone when it opens: the screen asks "Take this buff?"', () => (m.view().tower.confirm && m.view().tower.confirm.kind === 'take' && /Take this buff/.test(m.view().msg[0]) && m.view().msg[1] === F.offer3.run.offer.balls[1].name), () => (J(m.view().msg)));
    m.press('b');
    t('offer note: a note set before the question opens does not come back when the question is answered NO', () => (m.view().tower.confirm === null && J(m.view().msg) !== J(NOTE) && /Floor 3 cleared/.test(m.view().msg[0])), () => (J(m.view().msg)));
    m.press('a'); m.tower.notify(NOTE);
    t('offer note: a note that arrives while the question is open does not hide it', () => (/Take this buff/.test(m.view().msg[0])), () => (J(m.view().msg)));
    m = mk(D(F.offer3)); tower(m); m.press('a'); m.tower.notify(NOTE); press(m, 'start');
    t('offer note: START (moves to SKIP) clears it too', () => (J(m.view().msg) !== J(NOTE) && m.view().tower.cursor === 3), () => (J(m.view().msg)));
    m = mk(D(F.offer3)); tower(m); m.press('a'); m.tower.notify(NOTE); m.pointer({ kind: 'move', ...mid2(m.rects()[1]) });
    t('offer note: a pointer moving onto another ball clears it', () => (J(m.view().msg) !== J(NOTE) && m.view().tower.cursor === 1), () => (J(m.view().msg)));
  }
  // ---- the question pins the offer it was opened on
  {
    const d1 = D(F.offer3), d2 = clone(d1), r2 = d2.profiles[0].tower.run, r1 = d1.profiles[0].tower.run;
    r2.offer = { ...r2.offer, key: r2.floor + ':0badf00d', balls: r2.offer.balls.slice().reverse() };
    m = mk(d1); tower(m); m.press('a'); m.press('a');
    const same = m.setData(clone(d1));
    t('pin: a data refresh that leaves the offer as it was does not close the question', () => (same.length === 0 && m.view().tower.confirm && m.view().tower.confirm.kind === 'take' && (e = press(m, 'left', 'a'), e.length === 1 && e[0].id === r1.offer.balls[0].id && e[0].offer === r1.offer.key)), () => (J(m.view().tower.confirm) + J(e)));
    m = mk(d1); tower(m); m.press('a'); m.press('a');
    const moved = m.setData(d2);
    t('pin: when the offer changes under an open "take this buff?" (another tab answered it, a newer offer is up) the question closes and nothing is sent', () => (moved.length === 0 && m.path() === 'tower-offer' && m.view().tower.confirm === null && m.view().tower.balls[0].id === r2.offer.balls[0].id && (e = press(m, 'a'), e.length === 0)), () => (m.path() + ' ' + J(m.view().tower.confirm) + J(e)));
    let cur = d1;                                                    // the data moves with NO refresh notice: YES must still answer the offer the question was opened on
    const hub = TH.createTowerHub({ profiles: () => cur.profiles, activeId: () => cur.activeId, dataState: () => cur.state, go: () => [], back: () => [], path: () => 'tower-offer', arrivedByLink: () => false });
    hub.enter('tower-offer'); hub.press('tower-offer', 'a'); cur = d2; hub.press('tower-offer', 'left'); const yes = hub.press('tower-offer', 'a');
    t('pin: YES answers the offer the question was opened on (run, floor, key and ball are pinned when it opens, not read from the data when YES is pressed)', () => (yes.length === 1 && yes[0].type === 'tower-pick' && yes[0].id === r1.offer.balls[0].id && yes[0].offer === r1.offer.key && yes[0].floor === r1.floor && yes[0].seed === r1.seed), () => (J(yes)));
    cur = d1; hub.enter('tower-offer'); hub.press('tower-offer', 'down'); hub.press('tower-offer', 'a'); cur = d2; hub.press('tower-offer', 'left'); const yes2 = hub.press('tower-offer', 'a');
    t('pin: the same for "take nothing?" (a skip names the offer it was asked on)', () => (yes2.length === 1 && yes2[0].id === null && yes2[0].offer === r1.offer.key), () => (J(yes2)));
  }
  // ---- NEW RUN: one token per visit, one run per token
  m = mk(D(F.none)); tower(m); toRow(m, 'new'); m.press('a'); toRow(m, 'start'); const tk1 = m.press('a'); const tk1b = m.press('a');
  t('new: START carries a token naming the visit (a double tap sends the SAME token twice)', () => (tk1.length === 1 && tk1[0].type === 'tower-new' && Number.isInteger(tk1[0].token) && tk1b.length === 1 && tk1b[0].token === tk1[0].token), () => (J([tk1, tk1b])));
  m.press('b'); m.press('b'); tower(m); toRow(m, 'new'); m.press('a'); toRow(m, 'start'); const tk2 = m.press('a');
  t('new: a new visit to NEW RUN has a new token', () => (tk2.length === 1 && tk2[0].token !== tk1[0].token), () => (J([tk1, tk2])));
  {
    const g = TH.createOnceGate();
    t('gate: a token goes through once; a repeat is refused; a released token goes through again; no token always passes', () => (g.enter(5) === true && g.enter(5) === false && g.enter(6) === true && (g.release(5), g.enter(5) === true) && g.enter(undefined) === true && g.enter(undefined) === true), () => (''));
  }
  // ---- ONE start at a time on the page: START, B, NEW RUN, START inside one tick has two visits (two tokens), and used to make two profiles and two runs
  {
    let s1 = [], s2 = [];
    try { m = mk(D(F.none)); tower(m); toRow(m, 'new'); m.press('a'); toRow(m, 'start'); s1 = m.press('a'); m.press('b'); toRow(m, 'new'); m.press('a'); toRow(m, 'start'); s2 = m.press('a'); } catch (_e) { /* a screen that does not behave: the checks below say so */ }
    const g = TH.createStartGuard(), k1 = s1[0] ? s1[0].token : -1, k2 = s2[0] ? s2[0].token : -2;
    t('guard: START, B, NEW RUN, START are two visits with two tokens; the guard lets only the first through while it is under way (and the same token never twice)', () => (s1.length === 1 && s2.length === 1 && k1 !== k2 && g.enter(k1) === true && g.isBusy() === true && g.enter(k2) === false && g.enter(k1) === false), () => (J([s1, s2])));
    g.done(k1, false);
    t('guard: a start that did not happen releases the page and its token: either START may be asked for again', () => (g.isBusy() === false && g.enter(k2) === true && (g.done(k2, false), g.enter(k1) === true)), () => (''));
    g.done(k1, true);
    t('guard: a start that happened keeps the page locked (it is leaving for the floor: no second profile, no second run)', () => (g.isBusy() === true && g.enter(99) === false && g.enter(undefined) === false), () => (''));
    t('guard: reset() (a page restored from the back / forward cache is not leaving) frees the page for a NEW token, and a token that already ran stays used', () => (g.reset(), g.isBusy() === false && g.enter(k1) === false && g.enter(k2) === true && g.isBusy() === true), () => (''));
  }
  // ---- the history seeding is written once, on a fresh arrival
  t('history: a fresh arrival (no marker on the current entry) is seeded; a reload or a back / forward step onto an entry the hub wrote is not (its trail is still the page\'s depth); the main menu never is', () => {
    const fresh = TH.historySeedPlan('tower-offer', null), re = TH.historySeedPlan('tower-offer', { arenaHub: 'tower-offer' }), back = TH.historySeedPlan('tower-last', { arenaHub: 'tower-last' });
    const other = TH.historySeedPlan('tower-offer', { somebodyElse: 1 }), str = TH.historySeedPlan('tower-offer', 'x'), main = TH.historySeedPlan('main', null), home = TH.historySeedPlan('tower', undefined), mainMarked = TH.historySeedPlan('tower', { arenaHub: 'main' });
    return fresh.write === true && J(fresh.trail) === J(['tower', 'tower-offer']) && re.write === false && J(re.trail) === J(['tower', 'tower-offer']) && back.write === false && J(back.trail) === J(['tower', 'tower-last']) && other.write === true && str.write === true && main.write === false && main.trail.length === 0 && home.write === true && J(home.trail) === J(['tower']) && mainMarked.write === false;
  }, () => (J(TH.historySeedPlan('tower-offer', { arenaHub: 'tower-offer' }))));
  // ---- the history of a screen the page was opened at
  t('trail: a screen opened by address has the entries it would have had if walked to (the menu\'s own, then each screen on the way)', () => (J(TH.arrivalTrail('tower-offer')) === J(['tower', 'tower-offer']) && J(TH.arrivalTrail('tower-last')) === J(['tower', 'tower-last']) && J(TH.arrivalTrail('tower')) === J(['tower']) && J(TH.arrivalTrail('quick')) === J(['quick']) && J(TH.arrivalTrail('main')) === J([])), () => (J(TH.arrivalTrail('tower-offer'))));
  // ---- long texts: wrapped by words, paged, never cut
  {
    const long = clone(F.offer5), words = 'Alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon'.split(' '), TXT = words.join(' ');
    const TXT2 = words.slice().reverse().join(' '); long.run.held[0].text = TXT; long.run.held[1].text = TXT2; long.run.held[2].text = 'Short text.';
    const rule = { measure: (s) => s.length * 6, msgPx: 100 };                       // 88 px of text = 14 characters a line
    const mkL = () => { const mm = HM.createHubModel({ mascot: 25, ...rule }); mm.setData(D(long)); tower(mm); toRow(mm, 'buffs'); mm.press('a'); return mm; };
    m = mkL(); const pages = []; let guard = 0;
    do { const vv = m.view(); pages.push({ msg: vv.msg.slice(), more: vv.tower.more, page: vv.tower.page, pages: vv.tower.pages }); } while (pages[pages.length - 1].more && guard++ < 30 && (m.press('a'), true));
    const flat = pages.flatMap((p) => p.msg).filter(Boolean);
    t('wrap: a long text is word-wrapped into pages of two lines that each fit the window, and A turns the page (' + pages.length + ' pages)', () => (pages.length >= 3 && flat.every((ln) => ln.length * 6 <= 88) && pages[0].page === 1 && pages[0].pages === pages.length && pages[pages.length - 1].more === false && pages.slice(0, -1).every((p) => p.more === true)), () => (J(pages)));
    t('wrap: no word is cut or lost across the pages (the words read back exactly)', () => (flat.join(' ') === TXT), () => (flat.join(' | ')));
    t('wrap: on the last page A opens the full description (a turn first, the reading after)', () => (m.view().tower.detail === null && (m.press('a'), m.view().tower.detail !== null)), () => (''));
    m = mkL(); m.press('a'); press(m, 'down'); t('wrap: moving to another row starts at its first page (the page turned on the row before does not carry over)', () => (m.view().tower.page === 1 && m.view().tower.pages > 1 && m.view().tower.more === true), () => (J(m.view().tower)));
    press(m, 'down'); t('wrap: a short text has one page and no arrow', () => (m.view().tower.page === 1 && m.view().tower.pages === 1 && m.view().tower.more === false && m.view().msg[0] === 'Short text.'), () => (J(m.view().tower)));
    m = mkL(); m.pointer({ kind: 'click', x: 120, y: 130 });
    t('wrap: a tap on the message box turns the page too', () => (m.view().tower.page === 2), () => (String(m.view().tower.page)));
    const lw = TH.wrapLines('aaaaaaaaaaaaaaaaaaaaaaaaa bb', (s) => s.length * 6, 60);
    t('wrap: a word wider than a line is cut where it must be, and nothing is lost', () => (lw.join('').replace(/ /g, '') === 'a'.repeat(25) + 'bb' && lw.every((x) => x.length * 6 <= 60)), () => (J(lw)));
    const ach = HM.createHubModel({ mascot: 25, ...rule }); const dach = clone(F.fight); dach.achievements[0].desc = TXT; ach.setData(D(dach)); tower(ach); toRow(ach, 'ach'); ach.press('a');
    const ap = []; guard = 0; do { ap.push(ach.view().msg.filter(Boolean)); } while (ach.view().tower.more && guard++ < 30 && (ach.press('a'), true));
    t('wrap: the achievement text pages the same way (and A on the last page still goes back)', () => (ap.flat().join(' ').startsWith(TXT) && ach.path() === 'tower-ach' && (ach.press('a'), ach.path() === 'tower')), () => (J(ap)));
  }
  // ---- what a screen reader gets
  {
    const say = (mm) => TH.speakTower(mm.view());
    m = mk(D(F.fight)); tower(m); const s1 = say(m);
    t('speak: the Tower home says "Tower." and its message (no empty screen word)', () => (/^Tower\. /.test(s1) && !/Tower, \./.test(s1) && /selected/.test(s1)), () => (s1.slice(0, 80)));
    m = mk(D(F.none)); tower(m); toRow(m, 'last'); m.press('a'); const s2 = say(m), L = F.none.last;
    t('speak: the last-run screen says how the climb ended, how far, the lives, the buffs held and what it earned', () => (/Tower, last run\./.test(s2) && new RegExp(L.cleared + ' of 30 floors cleared in ' + L.format).test(s2) && /(The climb ended|The Tower was cleared)/.test(s2) && /buffs? held/.test(s2) && (L.earned.length ? L.earned.every((x) => s2.includes(x.name)) : /No new achievement/.test(s2))), () => (s2));
    m = mk(D(F.offer5)); tower(m); toRow(m, 'buffs'); m.press('a'); const s3 = say(m), h0 = F.offer5.run.held[0];
    t('speak: MY BUFFS says the selected buff by name, rarity and power, then its words', () => (s3.includes(h0.name) && s3.includes('power ' + h0.power) && s3.includes(h0.rarity)), () => (s3));
    m = mk(D(F.fight)); tower(m); toRow(m, 'ach'); m.press('a'); const s4 = say(m), a0 = F.fight.achievements[0];
    t('speak: ACHIEVEMENTS says the selected one by name, grade and whether it is earned', () => (s4.includes(a0.name) && /(earned|not earned yet)/.test(s4)), () => (s4));
    m = mk(D(F.none)); tower(m); toRow(m, 'new'); m.press('a'); const s5 = say(m);
    t('speak: NEW RUN says its rows with their values (TEAM RANDOM TEAM, FORMAT 3v3), not the labels alone', () => (/TEAM RANDOM TEAM/.test(s5) && /FORMAT 3v3/.test(s5)), () => (s5));
  }
  m = mk(D(F.offer5)); tower(m); m.press('a');
  t('offer: a boss offer shows five balls, all reachable, and the SKIP slot after them', () => (m.view().tower.balls.length === 5 && (press(m, 'left'), m.view().tower.cursor === 5) && m.view().tower.balls[0].rarity !== 'green'), () => (J(m.view().tower.balls.map((b) => b.rarity))));
  // ---- the offer by pointer
  m = mk(D(F.offer3)); tower(m); m.press('a');
  const cs = HM.rectsOf ? null : m.rects();
  t('offer: the hit rectangles are the three balls and the SKIP chip', () => (cs.length === 4), () => (J(cs)));
  const mid = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  e = m.pointer({ kind: 'move', ...mid(cs[1]) }); t('pointer: hovering a ball highlights it (and opens it) and asks nothing', () => (e.length === 0 && m.view().tower.cursor === 1 && m.view().tower.confirm === null), () => (''));
  e = m.pointer({ kind: 'click', ...mid(cs[2]) }); t('pointer: a click on a ball highlights it and opens the "take this buff?" prompt, it does not take it', () => (e.length === 0 && m.view().tower.cursor === 2 && m.view().tower.confirm && m.view().tower.confirm.kind === 'take'), () => (J(m.view().tower.confirm)));
  e = m.pointer({ kind: 'click', x: 210, y: 127 }); t('pointer: a click on NO answers NO', () => (e.length === 0 && m.view().tower.confirm === null), () => (''));
  m.pointer({ kind: 'click', ...mid(cs[0]) }); e = m.pointer({ kind: 'click', x: 168, y: 127 });
  t('pointer: a click on YES takes the ball', () => (e.length === 1 && e[0].type === 'tower-pick' && e[0].id === F.offer3.run.offer.balls[0].id), () => (J(e)));
  m.pointer({ kind: 'click', ...mid(cs[3]) }); t('pointer: a click on the SKIP chip asks about skipping', () => (m.view().tower.confirm && m.view().tower.confirm.kind === 'skip'), () => (''));
  m.press('b'); e = m.pointer({ kind: 'click', x: 2, y: 100 }); t('pointer: a click outside everything does nothing', () => (e.length === 0 && m.view().tower.confirm === null), () => (''));
  // touch: the finger goes DOWN (a move) and then the click arrives: one tap must not take anything
  m = mk(D(F.offer3)); tower(m); m.press('a'); e = [].concat(m.pointer({ kind: 'move', ...mid(cs[1]) }), m.pointer({ kind: 'click', ...mid(cs[1]) }));
  t('pointer: a touch tap (down then click) on a ball opens the prompt and takes nothing: a second tap on YES is needed', () => (eff(e, 'tower-pick').length === 0 && m.view().tower.confirm && m.view().tower.confirm.kind === 'take'), () => (J(e)));
  m = mk(D(F.offer3)); tower(m); m.press('a'); m.pointer({ kind: 'wheel', steps: 2 }); t('wheel: two notches move the cursor two balls along', () => (m.view().tower.cursor === 2), () => (String(m.view().tower.cursor)));
  // ---- the data moves under the screens
  m = mk(D(F.offer3)); tower(m); m.press('a');
  e = m.setData(D(F.fight));
  t('data: when the offer has been taken (the data now says "fight") the offer screen steps back to the Tower screen, and tells the page', () => (m.path() === 'tower' && e.length === 1 && e[0].type === 'screen' && e[0].path === 'tower' && e[0].back === true), () => (J(e)));
  m = mk(D(F.offer3)); m.goto('tower-offer'); t('data: a link to the offer shows it as soon as the data is there (loading before)', () => (m.view().tower.state === 'ready'), () => (m.view().tower.state));
  m = mk(null); m.goto('tower-offer'); t('data: before the data arrives the offer screen says it is loading', () => (m.view().tower.state === 'loading' && m.view().tower.balls.length === 0), () => (m.view().tower.state));
  e = m.setData(D(F.offer3)); t('data: ... and stays on the offer when it arrives and there is one', () => (m.path() === 'tower-offer' && e.length === 0 && m.view().tower.balls.length === 3), () => (J(e)));
  m = mk(null); m.goto('tower-offer'); e = m.setData(D(F.none)); t('data: ... and goes to the Tower screen when there is no offer', () => (m.path() === 'tower' && e.length === 1), () => (J(e)));
  m = mk(null); m.goto('tower'); e = m.setData(D(F.offer3));
  t('data: arriving at the Tower screen by a link while an offer is pending opens the offer, once', () => (m.path() === 'tower-offer' && e.length === 1 && e[0].path === 'tower-offer' && (m.back(), m.setData(D(F.offer3)).length === 0 && m.path() === 'tower')), () => (J(e)));
  m = mk(D(F.offer3)); tower(m); e = m.setData(D(F.offer3)); t('data: pressing TOWER and refreshing the data does NOT open the offer by itself (only a link does)', () => (m.path() === 'tower' && e.length === 0), () => (J(e)));
  m = mk(null); m.goto('tower-buffs'); e = m.setData(D(F.none)); t('data: the buff list with no run goes back to the Tower screen', () => (m.path() === 'tower'), () => (''));
  m = mk(null); m.goto('tower-last'); e = m.setData(D(F.empty)); t('data: the last-run screen with no last run goes back to the Tower screen', () => (m.path() === 'tower'), () => (''));
  // ---- the buff list, the synergies, the achievements, the last run
  m = mk(D(F.offer5)); tower(m); toRow(m, 'buffs'); m.press('a');
  v = m.view();
  t('buffs: the buffs held, in order, each with its name, rarity colour, power and words', () => (m.path() === 'tower-buffs' && v.tower.tab === 0 && v.tower.total === F.offer5.run.held.length && v.tower.rows.length === Math.min(7, F.offer5.run.held.length) && v.tower.rows.every((r) => r.name && r.color && r.power >= 1 && r.text)), () => (J(v.tower.rows.map((r) => r.name))));
  press(m, 'down'); t('buffs: down moves the cursor and the message shows the effect', () => (m.view().tower.cursor === 1 && m.view().msg[0].length > 0), () => (J(m.view().msg)));
  e = m.press('a'); t('buffs: A opens the full description of the buff', () => (m.view().tower.detail && m.view().tower.detail.name === F.offer5.run.held[1].name), () => (J(m.view().tower.detail && m.view().tower.detail.name)));
  m.press('b'); t('buffs: B closes the description (and does not leave the list)', () => (m.view().tower.detail === null && m.path() === 'tower-buffs'), () => (m.path()));
  press(m, 'right'); t('buffs: right switches to the active synergies', () => (m.view().tower.tab === 1 && m.view().tower.total === F.offer5.run.synergies.length && m.view().tower.rows.every((r) => r.name && r.text)), () => (J(m.view().tower.rows.map((r) => r.name))));
  e = m.press('b'); t('buffs: B goes back to the Tower screen', () => (m.path() === 'tower' && e[0].back === true), () => (''));
  m = mk(D(F.fight)); tower(m); toRow(m, 'ach'); m.press('a'); v = m.view();
  t('ach: all 51 achievements, seven rows at a time, earned ones marked', () => (m.path() === 'tower-ach' && v.tower.total === 51 && v.tower.rows.length === 7 && v.tower.earned === F.fight.earned && v.tower.rows.every((r) => r.name && r.desc !== undefined) && v.tower.rows[0].at !== undefined), () => (J(v.tower.rows.map((r) => r.name))));
  for (let i = 0; i < 20; i++) m.press('down'); t('ach: the window follows the cursor (51 entries)', () => (m.view().tower.abs === 20 && m.view().tower.offset === 14 && m.view().tower.cursor === 6), () => (J({ a: m.view().tower.abs, o: m.view().tower.offset, c: m.view().tower.cursor })));
  press(m, 'up'); m.press('up'); t('ach: up goes back through them, and wraps at the top', () => (m.view().tower.abs === 18), () => (String(m.view().tower.abs)));
  m = mk(D(F.fight)); tower(m); toRow(m, 'ach'); m.press('a'); m.press('up'); t('ach: up from the first wraps to the last', () => (m.view().tower.abs === 50 && m.view().tower.offset === 44), () => (J({ a: m.view().tower.abs })));
  m.press('b'); t('ach: B goes back', () => (m.path() === 'tower'), () => (''));
  m = mk(D(F.none)); tower(m); toRow(m, 'last'); m.press('a'); v = m.view();
  t('last: the last climb: how far, in which format, what it held and what it earned', () => (m.path() === 'tower-last' && v.tower.last.cleared === F.none.last.cleared && v.tower.last.format && Array.isArray(v.tower.last.held) && Array.isArray(v.tower.last.earned)), () => (J(v.tower.last)));
  e = m.press('a'); t('last: A or B goes back', () => (m.path() === 'tower' && e[0].back === true), () => (''));
  // ---- plain, deterministic, JSON
  const script = (mm) => { const out = []; for (const a of ['down', 'down', 'down', 'a', 'a', 'down', 'a', 'right', 'a', 'left', 'a', 'b', 'b']) { mm.press(a); out.push(J(mm.view())); } return out.join('|'); };
  t('determinism: the same presses give the same views', () => (script(mk(D(F.offer3))) === script(mk(D(F.offer3)))), () => (''));
  m = mk(D(F.offer3)); tower(m); m.press('a'); t('views are plain JSON (no undefined, no functions)', () => (plainOk(m.view()).length === 0 && J(JSON.parse(J(m.view()))) === J(m.view())), () => (plainOk(m.view()).join(',')));
  m = mk(D(F.fight)); tower(m); const st1 = J(m.state()); t('state() is plain JSON and carries the Tower\'s', () => (J(JSON.parse(st1)) === st1 && JSON.parse(st1).tower.profileId === 'p1'), () => (st1.slice(0, 60)));
  // ---- the main menu scrolls: any number of rows
  // (2026-12-05: the menu has had eleven rows since the trainer app's TRAINER row; the check said ten and failed on the tree this branch started from. It reads the count off the model now, as hub_model.js
  //  MAIN_VISIBLE's own comment promises: "a row added later needs no change here".)
  const mainN = mk(D(F.fight)).rows().length;
  m = mk(D(F.fight)); t('main: the menu shows eight of its ' + mainN + ' rows, scrolled so the cursor is visible, with arrows for what is hidden', () => (mainN > 8 && m.view().menu.rows.length === 8 && m.view().menu.total === mainN && m.view().menu.down === true && m.view().menu.up === false && (press(m, 'up'), m.view().menu.up === true && m.view().menu.down === false && m.view().menu.offset === mainN - 8 && m.view().menu.rows[7].label === 'ABOUT')), () => (J(m.view().menu)));
  m = mk(D(F.fight)); press(m, 'up'); e = m.pointer({ kind: 'click', x: 60, y: 10 + 7 * 12 + 4 });
  t('main: a click on the last visible row of a scrolled menu is that row (ABOUT), not the one the window started at', () => (m.path() === 'about'), () => (m.path()));
  m = mk(D(F.fight)); press(m, 'up'); m.pointer({ kind: 'move', x: 60, y: 10 + 3 * 12 + 4 }); t('main: hovering a row of a scrolled menu moves the cursor to that row of the whole list', () => (m.state().cursor.main === mainN - 8 + 3), () => (String(m.state().cursor.main)));          // (the window starts at row mainN - 8: its fourth row is 3 below it)
}

/* ================================================================================================ the mutants */
const THS = fs.readFileSync(path.join(SRC, 'tower_hub.js'), 'utf8'), HMS = fs.readFileSync(path.join(SRC, 'hub_model.js'), 'utf8');
const MUTANTS = [
  // (2026-12-05) the TEAM list, the sets and Scouting Report
  { file: 'tower_hub.js', name: 'A on TEAM does not open the TEAM list', find: "        if (row.id === 'team') { openSets(); return []; }", replace: "        if (row.id === 'team') { return []; }", expect: 'sets: A on TEAM opens the TEAM list' },
  { file: 'tower_hub.js', name: 'A in the TEAM list does not choose', find: "if (c) { if (c.id.startsWith(SET)) S.nw.picked = c.id; S.nw.team = c.id; normaliseNew(); }", replace: "if (c) { normaliseNew(); }", expect: 'sets: A chooses' },
  { file: 'tower_hub.js', name: 'a set chosen leaves the arrows\' round', find: "if (c) { if (c.id.startsWith(SET)) S.nw.picked = c.id; S.nw.team = c.id; normaliseNew(); }", replace: "if (c) { S.nw.team = c.id; normaliseNew(); }", expect: 'sets: A chooses' },
  { file: 'tower_hub.js', name: 'the TEAM list does not turn pages', find: "      case 'right': case 'r': o.cursor = clamp(o.cursor + page, 0, n - 1); return [];", replace: "      case 'right': case 'r': o.cursor = clamp(o.cursor + 1, 0, n - 1); return [];", expect: 'sets: right turns a page' },
  { file: 'tower_hub.js', name: 'B in the TEAM list chooses the row', find: "      case 'b': case 'start': S.overlay = null; return [];", replace: "      case 'b': case 'start': { const c = list[clamp(o.cursor, 0, n - 1)]; S.overlay = null; if (c) { if (c.id.startsWith(SET)) S.nw.picked = c.id; S.nw.team = c.id; normaliseNew(); } return []; }", expect: 'sets: B closes the list and keeps' },
  { file: 'tower_hub.js', name: 'the TEAM list leaves out the sets', find: "      .concat(setsOf().map((s) => ({ id: SET + s.id,", replace: "      .concat([].map((s) => ({ id: SET + s.id,", expect: 'sets: A on TEAM opens the TEAM list' },
  { file: 'tower_hub.js', name: 'Scouting Report has no row', find: "    if (scouted()) rows.push({ id: 'scout', kind: 'item', label: 'SCOUTING REPORT' });", replace: '', expect: 'scout: holding it, the home has a SCOUTING REPORT row' },
  { file: 'tower_hub.js', name: 'FIGHT does not ask the page to fight', find: "case 'fight': return r && !r.broken ? [{ type: 'tower-fight', profileId: p.id, seed: r.seed, floor: r.floor }] : [];", replace: "case 'fight': return [];", expect: 'A on FIGHT asks the page' },
  { file: 'tower_hub.js', name: 'NEW RUN over a run does not ask first', find: "if (r) { S.confirm = { kind: 'giveup', cursor: 1, then: 'new' }; return []; }", replace: "if (false) { S.confirm = { kind: 'giveup', cursor: 1, then: 'new' }; return []; }", expect: 'with a run under way A asks first' },
  { file: 'tower_hub.js', name: 'the give-up question is answered YES by default', find: "S.confirm = { kind: 'giveup', cursor: 1, then: 'new' }; return []; }\n        return env.go('tower-new');", replace: "S.confirm = { kind: 'giveup', cursor: 0, then: 'new' }; return []; }\n        return env.go('tower-new');", expect: 'NO is chosen' },
  { file: 'tower_hub.js', name: 'YES to give up does not give the run up', find: "if (c.then === 'new') return [{ type: 'tower-giveup', profileId: p.id, seed: r ? r.seed : null }].concat(env.go('tower-new'));", replace: "if (c.then === 'new') return env.go('tower-new');", expect: 'YES gives the run up' },
  { file: 'tower_hub.js', name: 'the team list offers illegal teams', find: "const teamsOf = (p) => (p ? p.teams.filter((t) => t.legal && t.ruleset === TOWER_RULESET && t.size >= 1) : []);", replace: "const teamsOf = (p) => (p ? p.teams.filter((t) => t.size >= 1) : []);", expect: 'the legal standard-rules teams only' },
  { file: 'tower_hub.js', name: 'a team of two may play 3v3', find: "return c && c.size < 3 ? ['6v6'] : FORMATS;", replace: "return FORMATS;", expect: 'a team of two plays 6v6 only' },
  { file: 'tower_hub.js', name: 'START forgets the team', find: "teamId: S.nw.team === 'random' ? null : S.nw.team, format: S.nw.format, token", replace: "teamId: null, format: S.nw.format, token", expect: 'START asks the page to start a run with that team and format' },
  { file: 'tower_hub.js', name: 'A on a ball takes it without asking', find: "case 'a': S.flash = null; o.confirm = pinOffer(o.cursor === n ? 'skip' : 'take', balls, o.cursor); return [];", replace: "case 'a': S.flash = null; if (o.cursor !== n) { const p = prof(), r = liveRun(); return [{ type: 'tower-pick', profileId: p.id, seed: r.seed, id: balls[o.cursor].id }]; } o.confirm = pinOffer('skip', balls, o.cursor); return [];", expect: 'A on a ball asks' },
  { file: 'tower_hub.js', name: 'the take question is answered YES by default', find: "case 'a': S.flash = null; o.confirm = pinOffer(o.cursor === n ? 'skip' : 'take', balls, o.cursor); return [];", replace: "case 'a': S.flash = null; o.confirm = pinOffer(o.cursor === n ? 'skip' : 'take', balls, o.cursor); o.confirm.cursor = 0; return [];", expect: 'NO is chosen' },
  { file: 'tower_hub.js', name: 'a pick carries the wrong ball', find: "id: c.id, floor: c.floor", replace: "id: balls[0].id, floor: c.floor", expect: 'the second ball is taken by its own id' },
  { file: 'tower_hub.js', name: 'a skip carries a ball', find: "id: c.id, floor: c.floor", replace: "id: balls[Math.min(o.cursor, n - 1)].id, floor: c.floor", expect: 'YES to that skips' },
  { file: 'tower_hub.js', name: 'the cursor cannot reach SKIP', find: "case 'right': case 'r': S.flash = null; o.cursor = (o.cursor + 1) % (n + 1); return [];", replace: "case 'right': case 'r': S.flash = null; o.cursor = (o.cursor + 1) % n; return [];", expect: 'right walks the balls, then the SKIP slot' },
  { file: 'tower_hub.js', name: 'a click on a ball takes it at once', find: "if (ev.kind === 'click' && !o.confirm) { o.cursor = h.index; return press(path, 'a'); }", replace: "if (ev.kind === 'click' && !o.confirm) { o.cursor = h.index; press(path, 'a'); o.confirm.cursor = 0; return press(path, 'a'); }", expect: 'a click on a ball highlights it and opens the' },
  { file: 'tower_hub.js', name: 'a hover does not highlight', find: "if (moving) { S.hover = h.index; if (!o.confirm) { if (o.cursor !== h.index) S.flash = null; o.cursor = h.index; } return []; }", replace: "if (moving) { S.hover = h.index; return []; }", expect: 'hovering a ball highlights it' },
  { file: 'tower_hub.js', name: 'the offer stays up after the ball is taken', find: "if (path === 'tower-offer' && t && !(r && r.phase === 'offer')) { S.offer.confirm = null; return env.back(); }", replace: "", expect: 'steps back to the Tower screen' },
  { file: 'tower_hub.js', name: 'a refresh opens the offer by itself', find: "&& t && r && r.phase === 'offer' && env.arrivedByLink()) {", replace: "&& t && r && r.phase === 'offer') {", expect: 'does NOT open the offer by itself' },
  { file: 'tower_hub.js', name: 'a link never opens the offer', find: "&& t && r && r.phase === 'offer' && env.arrivedByLink()) {", replace: "&& t && r && r.phase === 'offer' && false) {", expect: 'arriving at the Tower screen by a link' },
  { file: 'tower_hub.js', name: 'a link opens the offer every time', find: "    if (path !== 'tower') S.autoDone = true;", replace: "", expect: 'opens the offer, once' },
  { file: 'tower_hub.js', name: 'the achievement window does not follow the cursor', find: "if (cursor < off) off = cursor; else if (cursor >= off + size) off = cursor - size + 1;", replace: "", expect: 'the window follows the cursor' },
  { file: 'tower_hub.js', name: 'a broken run can be fought', find: "if (r && r.broken) rows.push({ id: 'drop', kind: 'item', label: 'DROP THIS RUN' });\n    else if", replace: "if (false) rows.push({ id: 'drop', kind: 'item', label: 'DROP THIS RUN' });\n    else if", expect: 'a run that cannot be read is offered to be dropped' },
  { file: 'tower_hub.js', name: 'a newer-build profile can start a run', find: "rows.push({ id: 'new', kind: 'item', label: 'NEW RUN', disabled: !writable() || !t });", replace: "rows.push({ id: 'new', kind: 'item', label: 'NEW RUN', disabled: !t });", expect: 'a profile of a newer build cannot start a run' },
  { file: 'tower_hub.js', name: 'START works while the data is loading', find: "if (env.dataState() !== 'ready') return [];", replace: "", expect: 'START while the profiles are still being read does nothing' },
  { file: 'tower_hub.js', name: 'B from a Tower screen goes to the main menu', find: "const PARENT = Object.freeze({ tower: 'main', 'tower-new': 'tower', 'tower-offer': 'tower', 'tower-buffs': 'tower', 'tower-ach': 'tower', 'tower-last': 'tower' });", replace: "const PARENT = Object.freeze({ tower: 'main', 'tower-new': 'main', 'tower-offer': 'main', 'tower-buffs': 'main', 'tower-ach': 'main', 'tower-last': 'main' });", expect: 'a screen opened by address has the entries it would have had if walked to' },          // (B walks the hub's TRAIL now, so a Tower screen WALKED to returns to the Tower menu whatever its parent is; the parents still decide the trail of a screen opened by its address, which is where this defect shows)
  { file: 'hub_model.js', name: 'the TOWER row opens nothing', find: "        case 'tower': return go('tower');\n", replace: "", expect: 'the TOWER row is the fourth row (PLAY ONLINE joined the menu above it) and opens the Tower screen' },
  { file: 'hub_model.js', name: 'the main menu does not scroll', find: "    let off = clamp(S.offset.main, 0, Math.max(0, n - MAIN_VISIBLE));\n    if (cur < off) off = cur; else if (cur >= off + MAIN_VISIBLE) off = cur - MAIN_VISIBLE + 1;", replace: "    let off = 0;", expect: 'the menu shows eight of its' },
  { file: 'hub_model.js', name: 'a step back is not reported as one', find: "(e.type === 'screen' && up !== 'main' ? { ...e, back: true } : e)", replace: "e", expect: 'BACK returns to the Tower screen' },
  { file: 'hub_model.js', name: 'a click on a scrolled menu hits the wrong row', find: "const index = (win ? win.off : 0) + Math.floor((y - m.y) / pitch);", replace: "const index = Math.floor((y - m.y) / pitch);", expect: 'a click on the last visible row of a scrolled menu' },
  { file: 'hub_model.js', name: 'setData forgets the Tower', find: "      const towerFx = tower.onData();", replace: "      const towerFx = [];", expect: 'when the offer has been taken' },          // (the line changed with the apps: setData now returns the Tower's effects and then every app's)
  { file: 'hub_model.js', name: 'the Tower data is not kept', find: "tower: p.tower && typeof p.tower === 'object' ? JSON.parse(JSON.stringify(p.tower)) : null })) : [],", replace: "tower: null })) : [],",          /* (2026-12-05: the line has carried card and avatar between readOnly and tower since the trainer card; the old text no longer occurred) */ expect: 'a run waiting for its fight shows FIGHT' },
  { file: 'tower_hub.js', name: 'B on the offer asks to skip again', find: "      case 'b': return env.back();          // the Tower menu: the offer is still waiting there (CHOOSE A BUFF), and MY BUFFS is the row under it\n", replace: "      case 'b': if (o.cursor !== n) { o.cursor = n; return []; } o.confirm = { kind: 'skip', cursor: 1 }; return [];\n", expect: 'offer: B steps back to the Tower menu' },
  { file: 'tower_hub.js', name: 'a pick forgets which offer it answers', find: ", floor: c.floor, offer: c.key }];", replace: ", floor: c.floor }];", expect: 'offer: the pick carries the floor and the key' },
  // ---- the second review's residual defects: the note, the pinned question, one start at a time, the history seeded once
  { file: 'tower_hub.js', name: 'the offer note sticks when the cursor moves', find: "case 'right': case 'r': S.flash = null; o.cursor", replace: "case 'right': case 'r': o.cursor", expect: 'offer note: ... until the cursor moves' },
  { file: 'tower_hub.js', name: 'the offer note sticks when the question opens', find: "case 'a': S.flash = null; o.confirm = pinOffer(", replace: "case 'a': o.confirm = pinOffer(", expect: 'a note set before the question opens' },
  { file: 'tower_hub.js', name: 'START on the offer keeps the note', find: "case 'start': S.flash = null; if (o.cursor !== n)", replace: "case 'start': if (o.cursor !== n)", expect: 'offer note: START' },
  { file: 'tower_hub.js', name: 'a note hides the open question', find: "if (S.flash && !d) out.msg = S.flash;", replace: "if (S.flash) out.msg = S.flash;", expect: 'a note that arrives while the question is open does not hide it' },
  { file: 'tower_hub.js', name: 'a pointer move keeps the offer note', find: "if (!o.confirm) { if (o.cursor !== h.index) S.flash = null; o.cursor = h.index; }", replace: "if (!o.confirm) o.cursor = h.index;", expect: 'a pointer moving onto another ball clears it' },
  { file: 'tower_hub.js', name: 'YES reads the offer from the data now, not from the question', find: "return [{ type: 'tower-pick', profileId: p.id, seed: c.seed, id: c.id, floor: c.floor, offer: c.key }];", replace: "{ const r = liveRun(); return [{ type: 'tower-pick', profileId: p.id, seed: r.seed, id: c.kind === 'take' ? balls[o.cursor].id : null, floor: r.floor, offer: r.offer ? r.offer.key : undefined }]; }", expect: 'pin: YES answers the offer the question was opened on' },
  { file: 'tower_hub.js', name: 'the question survives an offer that changed', find: "if (path === 'tower-offer' && S.offer.confirm && !sameOffer(S.offer.confirm)) S.offer.confirm = null;", replace: "", expect: 'when the offer changes under an open' },
  { file: 'tower_hub.js', name: 'any data refresh closes the question', find: "S.offer.confirm && !sameOffer(S.offer.confirm)) S.offer.confirm = null;", replace: "S.offer.confirm) S.offer.confirm = null;", expect: 'a data refresh that leaves the offer as it was does not close the question' },
  { file: 'tower_hub.js', name: 'the question does not pin the offer key', find: "key: r && r.offer ? r.offer.key : undefined, id: b ? b.id : null", replace: "key: undefined, id: b ? b.id : null", expect: 'pin: YES answers the offer the question was opened on' },
  { file: 'tower_hub.js', name: 'the start guard lets a second start through', find: "enter(token) { if (busy) return false; if (!gate.enter(token)) return false; busy = true; return true; },", replace: "enter(token) { if (!gate.enter(token)) return false; busy = true; return true; },", expect: 'guard: START, B, NEW RUN, START' },
  { file: 'tower_hub.js', name: 'the start guard never lets go', find: "done(token, started) { if (started) return; gate.release(token); busy = false; },", replace: "done(token, started) { if (started) return; },", expect: 'a start that did not happen releases the page' },
  { file: 'tower_hub.js', name: 'the start guard cannot be reset (a page restored from the back / forward cache stays locked)', find: "reset() { busy = false; },", replace: "reset() { },", expect: 'guard: reset()' },
  { file: 'tower_hub.js', name: 'a start that happened frees the page', find: "done(token, started) { if (started) return; gate.release(token); busy = false; },", replace: "done(token, started) { gate.release(token); busy = false; },", expect: 'a start that happened keeps the page locked' },
  { file: 'tower_hub.js', name: 'the history is written on every arrival', find: "return { trail, write: trail.length > 0 && !marked };", replace: "return { trail, write: trail.length > 0 };", expect: 'history: a fresh arrival' },
  { file: 'tower_hub.js', name: 'the history is never written', find: "return { trail, write: trail.length > 0 && !marked };", replace: "return { trail, write: false };", expect: 'history: a fresh arrival' },
  { file: 'tower_hub.js', name: 'a reload forgets the depth it stands on', find: "return { trail, write: trail.length > 0 && !marked };", replace: "return { trail: marked ? [] : trail, write: trail.length > 0 && !marked };", expect: 'history: a fresh arrival' },
  { file: 'tower_hub.js', name: 'a data refresh drops the note', find: "    if (keep && fx.length) S.flash = keep;\n", replace: "", expect: 'note: a note set before the data refresh' },
  { file: 'tower_hub.js', name: 'the home opens the offer again after another Tower screen', find: "    if (path !== 'tower') S.autoDone = true;", replace: "", expect: 'data: after B from an offer the player opened by address' },
  { file: 'tower_hub.js', name: 'START carries no token', find: "format: S.nw.format, token: S.nw.token }]; }", replace: "format: S.nw.format }]; }", expect: 'new: START carries a token' },
  { file: 'tower_hub.js', name: 'every visit to NEW RUN has the same token', find: "token: ++S.tokenSeq, picked: null };", replace: "token: S.tokenSeq, picked: null };", expect: 'new: a new visit to NEW RUN has a new token' },
  { file: 'tower_hub.js', name: 'the once-gate lets a repeat through', find: "if (seen.has(token)) return false; seen.add(token); return true; },", replace: "seen.add(token); return true; },", expect: 'gate: a token goes through once' },
  { file: 'tower_hub.js', name: 'a released token stays used', find: "release(token) { seen.delete(token); },", replace: "release(token) { },", expect: 'gate: a token goes through once' },
  { file: 'tower_hub.js', name: 'a screen opened by address has no trail', find: "for (let p = path, n = 0; p && p !== 'main' && n < 6; p = PARENT[p] || 'main', n++) out.unshift(p);", replace: "", expect: 'trail: a screen opened by address' },
  { file: 'tower_hub.js', name: 'A never turns the page of a buff text', find: "case 'a': if (turnPage('tower-buffs')) return []; if (n && b.tab === 0) b.detail = true; return [];", replace: "case 'a': if (n && b.tab === 0) b.detail = true; return [];", expect: 'wrap: a long text is word-wrapped into pages' },
  { file: 'tower_hub.js', name: 'a tap on the message box turns nothing', find: "if (h.kind === 'msg') { if (ev.kind === 'click') turnPage(path); return []; }", replace: "if (h.kind === 'msg') return [];", expect: 'wrap: a tap on the message box turns the page' },
  { file: 'tower_hub.js', name: 'a long text loses a word at each line break', find: "if (measure(t) <= px) cur = t; else { lines.push(cur); cur = w; }", replace: "if (measure(t) <= px) cur = t; else { lines.push(cur); cur = ''; }", expect: 'wrap: no word is cut or lost' },
  { file: 'tower_hub.js', name: 'a long word is not cut', find: "while (measure(w) > px && w.length > 1) {", replace: "while (false) {", expect: 'wrap: a word wider than a line is cut' },
  { file: 'tower_hub.js', name: 'the page of one row stays when the row changes', find: "const page = st.pageKey === key ? clamp(st.page, 0, pages - 1) : 0;", replace: "const page = clamp(st.page, 0, pages - 1);", expect: 'wrap: moving to another row starts at its first page' },
  { file: 'tower_hub.js', name: 'the achievement text is not paged', find: "      case 'a': if (turnPage('tower-ach')) return []; return env.back();", replace: "      case 'a': return env.back();", expect: 'wrap: the achievement text pages the same way' },
  { file: 'tower_hub.js', name: 'the home screen has no word', find: "const parts = [(SCREEN_SAYS[v.screen] || 'Tower') + '.'];", replace: "const parts = ['Tower, ' + v.screen.replace(/^tower-?/, '') + '.'];", expect: 'speak: the Tower home says \"Tower.\"' },
  { file: 'tower_hub.js', name: 'the last run is not spoken', find: "if (t.kind === 'tower-last') {", replace: "if (t.kind === 'tower-last' && false) {", expect: 'speak: the last-run screen says how the climb ended' },
  { file: 'tower_hub.js', name: 'the selected buff is not named', find: "parts.push((t.tab === 0 ? 'Buff ' : 'Synergy ') + (t.abs + 1) + ' of ' + t.total + ': ' + r.name +", replace: "parts.push((t.tab === 0 ? 'Buff ' : 'Synergy ') + (t.abs + 1) + ' of ' + t.total + ': ' +", expect: 'speak: MY BUFFS says the selected buff' },
  { file: 'tower_hub.js', name: 'the selected achievement is not named', find: "if (r) parts.push('Achievement ' + (t.abs + 1) + ' of ' + t.total + ': ' + r.name + ', '", replace: "if (r) parts.push('Achievement ' + (t.abs + 1) + ' of ' + t.total + ': ' + ', '", expect: 'speak: ACHIEVEMENTS says the selected one' },
  // ---- the retries: the row, the messages, the status window, the speech
  { file: 'tower_hub.js', name: 'the first row always reads FIGHT', find: "label: (r.lostTry ? 'RETRY FLOOR ' : 'FIGHT: FLOOR ') + r.floor });", replace: "label: 'FIGHT: FLOOR ' + r.floor });", expect: 'retry: the first row reads RETRY FLOOR n' },
  { file: 'tower_hub.js', name: 'the first row always reads RETRY FLOOR', find: "label: (r.lostTry ? 'RETRY FLOOR ' : 'FIGHT: FLOOR ') + r.floor });", replace: "label: 'RETRY FLOOR ' + r.floor });", expect: 'a floor that has not been lost keeps FIGHT' },
  { file: 'tower_hub.js', name: 'the retry message does not say the climb is saved', find: "['The climb is saved on floor ' + r.floor + '.', retryWords(r.retry)];", replace: "['Floor ' + r.floor + ' is waiting.', retryWords(r.retry)];", expect: 'retry: the message of RETRY FLOOR says the climb is saved' },
  { file: 'tower_hub.js', name: 'the retry message forgets the retries', find: "['The climb is saved on floor ' + r.floor + '.', retryWords(r.retry)];", replace: "['The climb is saved on floor ' + r.floor + '.', 'A to fight.'];", expect: 'retry: the message of RETRY FLOOR says the climb is saved' },
  { file: 'tower_hub.js', name: 'the message counts the retries used as the retries left', find: "return rt.left + ' of ' + rt.cap + ' retries left' + (rt.scope === 'floor' ? ' here' : '') + ', ' + rt.used + ' used.';", replace: "return rt.used + ' of ' + rt.cap + ' retries left' + (rt.scope === 'floor' ? ' here' : '') + ', ' + rt.left + ' used.';", expect: 'retry: the message of RETRY FLOOR says the climb is saved' },
  { file: 'tower_hub.js', name: 'the last try is not announced', find: "  if (rt.left === 0) return 'Last try: no retry left, ' + rt.used + ' used.';\n", replace: "", expect: 'retry: on the last try of a floor' },
  { file: 'tower_hub.js', name: 'the message says saved when nothing is kept', find: "if (r.lostTry) return t.saved === false ? [", replace: "if (r.lostTry) return false ? [", expect: 'keeps no profiles the message does NOT say' },
  { file: 'tower_hub.js', name: 'the status panel hides the retries', find: ".concat(retryLines(r.retry));", replace: ";", expect: 'retry: the status panel shows the retries left' },
  { file: 'tower_hub.js', name: 'the status panel shows the retries used as left', find: "'RETRIES LEFT ' + rt.left + '/' + rt.cap;", replace: "'RETRIES LEFT ' + rt.used + '/' + rt.cap;", expect: 'retry: the status panel shows the retries left' },
  { file: 'tower_hub.js', name: 'the status panel forgets the retries used', find: "return [first, usedLine(rt.used)];", replace: "return [first];", expect: 'retry: the status panel shows the retries left' },
  { file: 'tower_hub.js', name: 'a huge count of retries used is drawn past the window', find: "const usedLine = (n) => (n > 999 ? 'RETRIES 999+' : 'RETRIES USED ' + n);", replace: "const usedLine = (n) => 'RETRIES USED ' + n;", expect: 'retry: the words follow the config' },
  { file: 'tower_hub.js', name: 'the retry sentence is spoken twice on the RETRY FLOOR row', find: "(said && !msg.includes(said) ? said : '')", replace: "said", expect: 'retry: the screen reader is told the floor' },
  { file: 'tower_hub.js', name: 'the status never speaks the retries', find: "(said && !msg.includes(said) ? said : '')", replace: "''", expect: 'retry: the screen reader is told the floor' },
  { file: 'tower_hub.js', name: 'a left fight says nothing of what it costs', find: "(r.retry.scope === 'none' ? 'That costs a retry.' : 'That costs 1 of the ' + r.retry.left + (r.retry.left === 1 ? ' retry' : ' retries') + ' left.')", replace: "'Fighting again counts it as a loss.'", expect: 'retry: a fight that was left says what coming back costs' },
  { file: 'tower_hub.js', name: 'a left fight with no retry left says it costs a retry', find: ": 'No retry is left: the climb ends.'];", replace: ": 'That costs a retry.'];", expect: 'retry: a fight that was left says what coming back costs' },
  { file: 'tower_hub.js', name: 'the record panel hides the retries of finished climbs', find: ".concat(t.record.retries > 0 ? ['RETRIES ' + short(t.record.retries)] : []);", replace: ";", expect: 'retry: with no run the panel shows the retries' },
  { file: 'tower_hub.js', name: 'the record panel always has a retries line', find: ".concat(t.record.retries > 0 ? ['RETRIES ' + short(t.record.retries)] : []);", replace: ".concat(['RETRIES ' + short(t.record.retries)]);", expect: 'retry: with no run the panel shows the retries' },
  { file: 'tower_hub.js', name: 'NEW RUN never names the fewest retries', find: "if (won.length) return ['Fewest retries to win:',", replace: "if (false) return ['Fewest retries to win:',", expect: 'retry: the record line of NEW RUN names the fewest retries' },
  { file: 'tower_hub.js', name: 'NEW RUN names a fewest for a Tower never won', find: "if (won.length) return ['Fewest retries to win:',", replace: "if (fw) return ['Fewest retries to win:',", expect: 'retry: the record line of NEW RUN names the fewest retries' },
  { file: 'tower_hub.js', name: 'the words ignore a cap for the whole climb', find: "(rt.scope === 'floor' ? ' here' : '')", replace: "' here'", expect: 'retry: the words follow the config' },
  { file: 'tower_hub.js', name: 'no retries reads as no limit', find: "  if (!hasRetries(rt)) return ['NO RETRIES'];\n", replace: "", expect: 'retry: the words follow the config' },
  { file: 'tower_hub.js', name: 'the home does not speak the floor and the retries', find: "if (t.kind === 'tower' && t.status) parts.push(", replace: "if (false) parts.push(", expect: 'retry: the screen reader is told the floor' },
  { file: 'tower_hub.js', name: 'the last run is spoken without its retries', find: "', ' + (l.retries ? l.retries + (l.retries === 1 ? ' retry' : ' retries') : 'no retry') + ", replace: "", expect: 'retry: the screen reader is told the retries of the last run' },
  { file: 'tower_hub.js', name: 'the view carries no status', find: "status: path === 'tower' && lr ? {", replace: "status: false ? {", expect: 'retry: the screen reader is told the floor' },
  { file: 'tower_hub.js', name: 'the rows are spoken without their values', find: "r.label + (r.value !== undefined ? ' ' + r.value : '')).join(', ') + '.');\n  return parts.join(' ');", replace: "r.label).join(', ') + '.');\n  return parts.join(' ');", expect: 'speak: NEW RUN says its rows with their values' },
];
let modCache = new Map();
async function loadMutant(mu) {
  if (modCache.has(mu.name)) return modCache.get(mu.name);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-thub-mut-'));
  for (const f of fs.readdirSync(SRC)) { const p = path.join(SRC, f); if (fs.statSync(p).isFile()) fs.copyFileSync(p, path.join(dir, f)); }
  const target = path.join(dir, mu.file), text = fs.readFileSync(target, 'utf8'), n = text.split(mu.find).length - 1;
  if (n !== 1) throw new Error('mutant "' + mu.name + '": the text to replace occurs ' + n + ' times (must be 1)');
  fs.writeFileSync(target, text.replace(mu.find, () => mu.replace));
  const M = await imp(dir, 'hub_model.js', mu.name.length), T2 = await imp(dir, 'tower_hub.js');
  modCache.set(mu.name, { M, T2, dir });
  return modCache.get(mu.name);
}

/* ================================================================================================ the renderer */
const HM = await L.mod('hub_model.js'), HS = await L.mod('hub_screen.js'), TH = await L.mod('tower_hub.js');
{
  const real = checkModel(HM, TH);
  ok(real.length === 0, 'M. the Tower state machine passes every check (' + (real.length ? real.length + ' failed' : 'all') + ')', real.slice(0, 5).join('; '));
  if (process.env.ARENA_VERBOSE) for (const x of real) console.log('   model check failed: ' + x.slice(0, 900));
  ok(checkModel(HM, TH).length === 0, 'M. unmutated twin stays quiet');
  ok(TH.pitchFor(8) === HM.menuPitch(8) && TH.pitchFor(7) === HM.menuPitch(7) && TH.pitchFor(6) === HM.menuPitch(6) && TH.pitchFor(4) === HM.menuPitch(4) && [1, 2, 3, 5, 9].every((n) => TH.pitchFor(n) === HM.menuPitch(n)), 'M. the Tower\'s row pitch agrees with the hub\'s for every row count (they cannot share a function without a cycle, so this pins them)');
  ok(HM.PATHS.includes('tower') && TH.TOWER_PATHS.every((p) => HM.PATHS.includes(p)) && TH.TOWER_PATHS.length === 6, 'M. every Tower path is a hub path (the address hash can name it)');
  ok(HM.createHubModel({ mascot: 25 }).goto('tower-offer').length === 1 && HM.createHubModel({ mascot: 25 }).goto('tower-nowhere').length === 0, 'M. a link to a Tower screen is accepted, an unknown one is ignored');
  if (WANT_MUTANTS) {
    for (const mu of MUTANTS) {
      let r; try { const { M, T2 } = await loadMutant(mu); r = checkModel(M, T2); } catch (e) { r = ['threw: ' + e.message]; }
      ok(r.length > 0 && r.some((x) => x.includes(mu.expect)), 'M. mutant "' + mu.name + '" trips the named check "' + mu.expect + '"', r.length ? r.slice(0, 3).join(' || ') : 'NOT CAUGHT');
    }
  }
}

const ui = BU.createBattleUi(rom), screen = HS.createHubScreen(ui);
const frameHash = (v, s = screen) => L.fnv(s.render(v).rgba);
const mkM = (data) => { const m = HM.createHubModel({ mascot: 25, measure: screen.measure, msgPx: screen.msgPx }); m.setData(data); return m; };
const D = (tw, o) => mkData([tw], o);
const at = (data, steps) => { const m = mkM(data); for (const s of steps) m.press(s); return m; };
const GO = ['down', 'down', 'down', 'a'];                 // TOWER (the fourth row of the main menu)
{
  // every Tower view draws a full opaque frame, and every message fits the message window
  const views = [];
  const add = (label, data, steps) => views.push([label, at(data, steps).view()]);
  add('home offer', D(F.offer3), GO); add('home none', D(F.none), GO); add('home empty', D(F.empty), GO); add('home no profile', { state: 'ready', activeId: null, profiles: [] }, GO); add('home loading', D(null), GO);
  add('home two trainers', mkData([F.fight, F.none]), GO); add('home confirm', D(F.fight), [...GO, 'down', 'down', 'a']);
  for (let i = 0; i < 4; i++) add('home row ' + i, D(F.fight), [...GO, ...Array(i).fill('down')]);
  for (const k of [0, 1, 2, 3, 4]) add('new r' + k, D(F.none), [...GO, 'a', ...Array(k % 4).fill('down'), ...(k === 4 ? ['right'] : [])]);
  for (const [label, d] of [['offer3', F.offer3], ['offer5', F.offer5]]) { const n = d.run.offer.balls.length; for (let i = 0; i <= n; i++) add(label + ' cursor ' + i, D(d), [...GO, 'a', ...Array(i).fill('right')]); add(label + ' take', D(d), [...GO, 'a', 'a']); add(label + ' skip', D(d), [...GO, 'a', 'down', 'a']); }
  add('buffs', D(F.offer5), [...GO, 'down', 'a']); add('buffs 2', D(F.offer5), [...GO, 'down', 'a', 'down', 'down']); add('buff detail', D(F.offer5), [...GO, 'down', 'a', 'down', 'a']); add('synergies', D(F.offer5), [...GO, 'down', 'a', 'right']);
  for (const k of [0, 5, 20, 50]) add('ach ' + k, D(F.fight), [...GO, 'down', 'down', 'down', 'down', 'a', ...Array(k).fill('down')]);
  add('last', D(F.none), [...GO, 'down', 'a']);
  // the retries: the home with RETRY FLOOR (one retry used, the last try), a fight that was left, the browser that keeps nothing, the record with retries, the last run with retries
  add('home retry', D(FR.retry), GO); add('home last try', D(FR.lastTry), GO); add('home left', D(FR.left), GO); add('home left last', D(FR.leftLast), GO); add('home unsaved', D(FR.unsaved), GO);
  add('home record retries', D(FR.record), GO); add('home record new', D(FR.record), [...GO, 'down']); add('last retries', D(FR.record), [...GO, 'down', 'a']);
  // THE TEAM LIST (2026-12-05): every page of it (RANDOM, the saved teams, the 22 gym masters' parties read from the ROM, the 6 famous teams), a set chosen on NEW RUN; SCOUTING REPORT's row and window
  { const N = 1 + 3 + FS.sets.length; for (let pg = 0; pg < Math.ceil(N / 4); pg++) add('sets page ' + (pg + 1), D(FS), [...GO, 'a', 'a', ...Array(pg).fill('right')]); }
  add('sets row 3', D(FS), [...GO, 'a', 'a', 'down', 'down', 'down']); add('new with a gym set', D(FS), [...GO, 'a', 'a', 'down', 'down', 'down', 'down', 'a']); add('new with a famous set', D(FS), [...GO, 'a', 'a', 'up', 'a']);
  add('home scout row', D(FSC), [...GO, 'down']); add('scout window', D(FSC), [...GO, 'down', 'a']);
  const bad = [], w = [];
  for (const [label, v] of views) {
    const f = screen.render(v);
    if (f.width !== 240 || f.height !== 160 || f.rgba.length !== 240 * 160 * 4) bad.push(label + ': size');
    for (let i = 3; i < f.rgba.length; i += 4) if (f.rgba[i] !== 255) { bad.push(label + ': transparent pixel'); break; }
    for (const x of screen.widths(v)) if (x.px > x.max) w.push(label + ': ' + x.what + ' ' + x.px + ' > ' + x.max);
    // the status window (home, new run): every line inside its width and above its bottom edge; the LAST RUN window's two lines inside its width
    if (v.tower && v.tower.panel) for (const x of screen.tower.panelWidths(v.tower.panel.lines)) { if (x.px > x.max) w.push(label + ': ' + x.what + ' ' + x.px + ' > ' + x.max); if (x.bottom > x.floor) w.push(label + ': ' + x.what + ' ends at ' + x.bottom + ', below ' + x.floor); }
    if (v.tower && v.tower.kind === 'tower-last' && v.tower.last) for (const x of screen.tower.lastWidths(v.tower.last)) if (x.px > x.max) w.push(label + ': ' + x.what + ' ' + x.px + ' > ' + x.max);
  }
  // ... and the same for the extremes no fixture reaches: every cap a config could set, a run at the most retries a run can count, lives, a record's total at its largest, the longest LAST RUN lines
  {
    const ext = [];
    for (const rt of [{ scope: 'floor', cap: 3, left: 3, used: 0 }, { scope: 'floor', cap: 9, left: 9, used: 300 }, { scope: 'floor', cap: 30, left: 30, used: 300 }, { scope: 'floor', cap: 300, left: 300, used: 300 }, { scope: 'run', cap: 300, left: 299, used: 1 }, { scope: 'none', cap: null, left: 0, used: 300 }, { scope: 'floor', cap: 0, left: 0, used: 0 }, { scope: 'floor', cap: 3, left: 0, used: 1000000 }]) {
      const d = clone(FR.retry); d.run.retry = { ...d.run.retry, ...rt }; d.run.floor = 30; d.run.lives = 3; d.run.livesUsed = 1; d.run.held = d.run.held.concat(Array.from({ length: 29 }, () => d.run.held[0])).slice(0, 29); d.record.best = { '3v3': 30, '6v6': 30 };
      const v = at(D(d), GO).view(); screen.render(v);
      for (const x of screen.tower.panelWidths(v.tower.panel.lines)) { if (x.px > x.max) ext.push(J(rt) + ': ' + x.what + ' ' + x.px + ' > ' + x.max); if (x.bottom > x.floor) ext.push(J(rt) + ': ' + x.what + ' below the window'); }
      for (const x of screen.widths(v)) if (x.px > x.max) ext.push(J(rt) + ': msg ' + x.px);
      const dl = clone(d); dl.run.fighting = true; const vl = at(D(dl), GO).view(); for (const x of screen.widths(vl)) if (x.px > x.max) ext.push(J(rt) + ': left-fight msg ' + x.px);
    }
    for (const total of [1, 99999, 100000, 999000000]) { const d = clone(FR.record); d.record.retries = total; d.record.runs = 999; d.record.wins = 999; d.record.fewestRetries = { '3v3': 300, '6v6': 300 }; const m2 = at(D(d), GO), v = m2.view(); for (const x of screen.tower.panelWidths(v.tower.panel.lines)) if (x.px > x.max || x.bottom > x.floor) ext.push('record ' + total + ': ' + x.what + ' ' + x.px); m2.press('down'); for (const x of screen.widths(m2.view())) if (x.px > x.max) ext.push('record fewest msg ' + x.px); }
    for (const l of [{ cleared: 30, format: '6v6', retries: 300, livesUsed: 3, skips: 29, held: Array.from({ length: 29 }, () => ({})) }, { cleared: 30, format: '6v6', retries: 0, livesUsed: 1, skips: 0, held: [] }]) for (const x of screen.tower.lastWidths(l)) if (x.px > x.max) ext.push('last: ' + x.what + ' ' + x.px + ' > ' + x.max);
    ok(ext.length === 0, 'R. the status window, the messages and the LAST RUN lines still fit at the extremes (a cap of 3, 9, 30 or 300, for the floor or the climb, no cap, no retries; 300 retries used, and a count of 1,000,000 that no stored run can reach, shown as RETRIES 999+; 3 lives beside 29 buffs, the most a run can hold; a record of 999,000,000 retries)', ext.slice(0, 4).join('; '));
  }
  ok(views.length >= 44 && bad.length === 0, 'R. all ' + views.length + ' Tower views draw a full opaque 240x160 frame', bad.slice(0, 3).join('; '));
  ok(w.length === 0, 'R. every help line and message of every Tower view fits its window, every line of the status window fits its width and its height, and the LAST RUN lines fit theirs', w.slice(0, 4).join('; '));
  // THE TEAM LIST AND THE SCOUTING WINDOW: every text in them fits its room (a saved team's own name may be cut with "...", as the TEAM row cuts it; nothing of a set is), every set's two message lines fit
  // the message window, and the scouting window holds six of the widest species names; the views above draw every page of the list
  {
    const over = [], seenSets = new Set();
    for (const [label, v] of views) if (v.tower && (v.tower.sets || v.tower.scout)) {
      for (const x of screen.tower.overlayWidths(v.tower)) if (x.px > x.max && !x.cut) over.push(label + ': ' + x.what + ' ' + x.px + ' > ' + x.max);
      if (v.tower.sets) for (const r of v.tower.sets.rows) seenSets.add(r.id);
    }
    for (const s of FS.sets) for (const ln of s.lines) if (screen.measure(ln) > screen.msgPx) over.push(s.id + ': "' + ln + '" ' + screen.measure(ln) + ' > ' + screen.msgPx);
    const widest = pack.roster.filter((id, i, all) => pack.species[id] && pack.species[id].legal && all.findIndex((x) => pack.species[x] && pack.species[x].name === pack.species[id].name) === i).sort((a, b) => screen.measureFont('small', pack.species[b].name) - screen.measureFont('small', pack.species[a].name)).slice(0, 6);
    const big = clone(FSC); big.run.trainer = { ...big.run.trainer, name: 'Cooltrainer Alexandra', boss: true, size: 6, species: widest, names: widest.map((id) => pack.species[id].name), shiny: widest.map(() => false) };
    const bv = at(D(big), [...GO, 'down', 'a']).view(); screen.render(bv);
    for (const x of screen.tower.overlayWidths(bv.tower)) if (x.px > x.max) over.push('six widest: ' + x.what + ' ' + x.px + ' > ' + x.max);
    for (const x of screen.widths(bv)) if (x.px > x.max) over.push('six widest msg ' + x.px);
    ok(over.length === 0 && FS.sets.every((s) => seenSets.has('set:' + s.id)) && bv.tower.scout.species.length === 6, 'R. the TEAM list\'s pages (all ' + FS.sets.length + ' sets drawn), every set\'s two message lines, and the scouting window (even six of the widest names: ' + widest.map((id) => pack.species[id].name).join(', ') + ') fit their windows', over.slice(0, 4).join('; '));
    // the window and its icons are ROM art: drawn over the menu, they change the picture; the list's rows show each set's Pokemon (a gym page and the famous page differ)
    const nv = at(D(FS), [...GO, 'a']).view(), lv = at(D(FS), [...GO, 'a', 'a']).view();
    ok(frameHash(nv) !== frameHash(lv) && frameHash(at(D(FSC), [...GO, 'down']).view()) !== frameHash(at(D(FSC), [...GO, 'down', 'a']).view()), 'R. opening the TEAM list, or the scouting window, changes the picture');
  }
  // THE OFFER'S INFO WINDOW shows a buff's words WHOLE (before 2026-12-05 it cut every text past two lines with "...": 64 texts lost a clause, Titan Training five of its six stats): for every family at every
  // power, with and without YOU HOLD IT, with and without the widest synergy line, every row fits the window's width and height and the effect's rows read back as the effect exactly
  {
    const BF = await L.mod('tower_buffs.js'), bad = []; let n = 0, narrow = 0;
    const synNames = []; for (const s of BF.SYNERGIES) { if (s.kind === 'tag') for (const l of s.levels) synNames.push(l.name); else synNames.push(s.name); }
    const widestSyn = synNames.sort((a, b) => screen.measureFont('small', b.toUpperCase()) - screen.measureFont('small', a.toUpperCase()))[0];
    for (const f of BF.FAMILIES) for (let p = 1; p <= BF.capOf(f); p++) for (const stack of [null, { from: { tier: 2 }, to: { tier: 2 } }, { from: { tier: 0 }, to: { tier: 3 } }]) for (const syn of [null, { name: widestSyn, have: 14, need: 15, gained: true }]) {
      const text = BF.familyText(f.id, p), info = screen.tower.offerInfo({ effectText: text, stacksInto: stack, synergyProgress: syn ? [syn] : [] }); n++;
      if (info.effectLines.join(' ') !== text.replace(/\s+/g, ' ').trim()) bad.push(f.id + '@' + p + ': the effect does not read back');
      for (const r of info.rows) { if (r.px > r.max) bad.push(f.id + '@' + p + ' ' + r.kind + ' ' + r.px + ' > ' + r.max); if (r.bottom > info.floor) bad.push(f.id + '@' + p + ' ' + r.kind + ' below the window'); }
      if (stack && !info.rows.some((r) => r.kind === 'stack')) bad.push(f.id + '@' + p + ': YOU HOLD IT is missing');
      if (info.rows.some((r) => r.kind === 'synergy' && r.text !== (syn.gained ? 'NEW: ' : '') + syn.name.toUpperCase() + ' ' + syn.have + '/' + syn.need)) bad.push(f.id + '@' + p + ': the synergy row is cut');
      if (info.rows[0] && info.rows[0].font === 'smallNarrow') narrow++;
    }
    ok(n > 4000 && bad.length === 0, 'R. the offer\'s info window holds every buff text whole: ' + n + ' cases (every family at every power, with and without YOU HOLD IT, with and without the widest synergy, ' + widestSyn + '), every row inside the window, the effect read back exactly (' + narrow + ' in the narrow font)', bad.slice(0, 4).join('; '));
  }
  // every buff, synergy and achievement text is word-wrapped by the REAL font to the message window, paged two lines at a time, and no word is ever cut or lost (the old box cut 844 of 1929 buff texts mid-word)
  {
    const BF = await L.mod('tower_buffs.js'), AC = await L.mod('achievements.js');
    const px = screen.msgPx - 12, wrapT = (s) => TH.wrapLines(s, screen.measure, px);
    const texts = [];
    for (const f of BF.FAMILIES) for (let p = 1; p <= BF.capOf(f); p++) texts.push(BF.familyText(f.id, p));
    for (const s of BF.SYNERGIES) { if (s.kind === 'tag') for (const l of s.levels) texts.push(l.text); else texts.push(s.text); }
    for (const a of AC.ACHIEVEMENTS) texts.push(a.desc);
    const lost = [], wide = []; let multi = 0, maxPages = 0;
    for (const s of texts) {
      const lines = wrapT(s);
      if (lines.join(' ').replace(/\s+/g, ' ') !== s.replace(/\s+/g, ' ').trim()) lost.push(s.slice(0, 50));
      for (const ln of lines) if (screen.measure(ln) > screen.msgPx - 4) wide.push(ln);
      if (lines.length > 2) multi++;
      maxPages = Math.max(maxPages, Math.ceil(lines.length / 2));
    }
    ok(texts.length > 1900 && lost.length === 0, 'R. all ' + texts.length + ' buff texts (every family at every power), synergy texts and achievement texts wrap into lines that read back EXACTLY (no word cut, none lost; ' + multi + ' need more than one page, the longest ' + maxPages + ')', lost.slice(0, 3).join(' | '));
    ok(wide.length === 0, 'R. ... and every wrapped line is narrower than the message window (' + (screen.msgPx - 4) + ' px)', wide.slice(0, 3).join(' | '));
    // through the whole machine: the longest texts as the rows of MY BUFFS, every page of each drawn
    const longest = [...new Set(texts)].sort((a, b) => wrapT(b).length - wrapT(a).length || b.length - a.length).slice(0, 7);
    const data = clone(F.offer5); data.run.held = data.run.held.slice(0, 7).map((h, i) => ({ ...h, text: longest[i] }));
    const mm = HM.createHubModel({ mascot: 25, measure: screen.measure, msgPx: screen.msgPx }); mm.setData(D(data)); for (const s of GO) mm.press(s); mm.press('down'); mm.press('a');
    const over = [], read = [];
    for (let i = 0; i < 7; i++) {
      const parts = []; let g = 0;
      do { const v = mm.view(); for (const x of screen.widths(v)) if (x.px > x.max) over.push(i + ': ' + x.px + ' > ' + x.max); parts.push(...v.msg.filter(Boolean)); screen.render(v); } while (mm.view().tower.more && g++ < 20 && (mm.press('a'), true));
      read.push(parts.join(' ') === longest[i].replace(/\s+/g, ' ').trim());
      mm.press('down');
    }
    ok(over.length === 0 && read.every(Boolean), 'R. the seven longest texts, paged in MY BUFFS and drawn, fit the window on every page and read back exactly', over.slice(0, 3).join('; ') + ' ' + J(read));
    // the full-description window holds the longest buff text without an ellipsis (6 small lines)
    const dm = HM.createHubModel({ mascot: 25, measure: screen.measure, msgPx: screen.msgPx }); dm.setData(D(data)); for (const s of GO) dm.press(s); dm.press('down'); dm.press('a'); let g2 = 0; while (dm.view().tower.more && g2++ < 20) dm.press('a'); dm.press('a');
    const detailV = dm.view(); const tw2 = detailV.tower.detail;
    ok(!!tw2 && detailV.tower.detail.text === longest[0], 'R. the full description of the longest buff text opens after its last page', J(detailV.tower.detail && detailV.tower.detail.name));
  }
  const frames = views.map(([l, v]) => [l, frameHash(v)]);
  ok(new Set(frames.map((x) => x[1])).size === frames.length, 'R. every Tower view above is a different picture (no screen is drawn the same as another)', frames.filter((x, i) => frames.findIndex((y) => y[1] === x[1]) !== i).map((x) => x[0]).join(','));
  ok(frameHash(views[0][1]) === frameHash(views[0][1]), 'R. rendering is deterministic');
  // the ball art is the ROM's: zero the ball table bytes and the picture changes; a byte-identical copy draws the same
  const offerView = at(D(F.offer3), [...GO, 'a']).view(), base = frameHash(offerView);
  const zap = (off, len) => { const z = rom.slice(); z.fill(0, off, off + len); return frameHash(offerView, HS.createHubScreen(BU.createBattleUi(z))); };
  ok(zap(0x7bb0bc, 17 * 0x2c) !== base, 'R. provenance: zeroing the ROM\'s Poke Ball table changes the offer picture (the balls are the ROM\'s own sprites)');
  ok(zap(0x6cd02c, 32) !== base && zap(0x73a130, 32) !== base, 'R. provenance: zeroing the ROM\'s text colours, or its textbox palette, changes it too (the words and the message window are the ROM\'s)');
  ok(frameHash(offerView, HS.createHubScreen(BU.createBattleUi(rom.slice()))) === base, 'R. twin: a byte-identical copy of the ROM gives the identical picture');
  // the rarity is on the ball: each tier is its own sprite, the highlighted one is the open frame, and all of it stays on the screen
  const bhash = (i, fr) => L.fnv(ui.ballRGBA(i, fr).rgba);
  const ids = [7, 9, 4, 13];
  ok(new Set(ids.map((i) => bhash(i, 0))).size === 4 && ids.every((i) => bhash(i, 0) !== bhash(i, 1)), 'R. the four rarity balls (ROM balls 7, 9, 4, 13) are four different sprites and each has a closed and an open frame');
  const lone = (cursor) => at(D(F.offer3), [...GO, 'a', ...Array(cursor).fill('right')]).view();
  ok(frameHash(lone(0)) !== frameHash(lone(1)) && frameHash(lone(1)) !== frameHash(lone(3)), 'R. highlighting a different ball (or SKIP) changes the picture');
  let off = 0; const five = at(D(F.offer5), [...GO, 'a']).view();
  for (const c of TH.ballCentres(5)) if (c.x - 19 < 0 || c.x + 19 > 240 || c.y - 24 < 0) off++;
  for (const c of TH.ballCentres(7)) if (c.x - 19 < 0 || c.x + 19 > 240) off++;
  ok(off === 0 && five.tower.balls.length === 5, 'R. five balls (a boss offer) and even seven fit across the screen with their highlight');
  // rarity colours differ between tiers: draw the same ball sprite slot with each rarity colour and compare the outline pixels
  const colours = new Set(F.offer5.run.offer.balls.map((b) => b.color)); ok(colours.size >= 2, 'R. a boss offer shows more than one rarity colour (' + [...colours].join(' ') + ')');
}

C.finish();
process.exit(process.exitCode || 0);
