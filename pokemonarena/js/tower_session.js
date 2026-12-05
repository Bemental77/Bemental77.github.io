// pokemonarena/js/tower_session.js -- everything the Pokemon Tower DOES between the hub, the battle and the profile, as plain functions that take plain arguments and callbacks. Pure ES module: no DOM, no URL, no
// storage, no clock (the caller's `now` is passed in). Nothing here assumes it owns the page, which is the point: today the hub shows the Tower's screens and the battle page (battle.html?tower=1) fights a
// floor, tomorrow the hub hosts the fight itself, and both call the SAME functions. The one thing that moves between pages is tower_launch.js.
//
// THE PIECES
//   reducers      reduceStart / reduceBeginFloor / reduceFinishFloor / reducePick / reduceGiveUp (tower record, args) -> { tower, applied, ... }. PURE: the stored Tower record in, the next one out. The
//                 profile store runs one inside a single transaction (store.towerUpdate), so two tabs cannot lose each other's step and a result is applied once however often it is sent.
//   floor spec    towerFloorSpec(pack, run) -> what battle_boot.js / matchctl.js build a match from, the run's buffs already applied to the records, `validate: false` (the only place a buff reaches a battle).
//   session       createTowerSession({ pack, persist, now }) binds the reducers to a place that keeps the record (`persist`: { read(), update(fn) }): the profile store (storePersist) or a plain variable (memoryPersist).
//   startTowerFloor({ pack, persist, floor, runId, navType, now }) -> { ok, spec, finish(summary) }: begin a floor, get the battle to build, and the function that turns the finished battle into the next step.
//   summarizeTower(tower, pack) -> the plain JSON the hub draws (record, the run under way with its offer, the buffs held with their words, the synergies, the achievements, the last run).
//
// WHAT HAPPENS WHEN (the rules, each tested):
//   * A fight begins when the player makes the first choice of it (the team preview, or the first move): the run is marked `fighting`. Reloading the battle page resumes it. Arriving at a floor whose fight is
//     marked, any other way (the tab was closed, the address typed again), means the earlier fight was LEFT: that counts as a loss on that floor (an Extra Life, if held, is spent; else it costs a retry, and
//     ends the run when none is left). Leaving a fight is never free; looking at a floor and leaving before choosing anything costs nothing and writes nothing.
//     A HISTORY STEP ONTO THE PAGE OF ANOTHER TRY (the browser's Back out of a retry lands on what lies behind it, which can be the battle page of the try that was lost before it) is neither: that page is
//     not the fight's own, so it does not resume it, and nothing was left for good, so nothing is counted ('elsewhere': reduceBeginFloor); Forward is the fight again, where it was.
//   * A fight ends: a win opens the offer (or wins the run on the top floor). A LOSS LEAVES THE RUN ON THE SAME FLOOR with everything it holds: it spends an Extra Life if one is held, else it counts a
//     RETRY while one is left (cfg.retriesPerFloor / cfg.retriesPerRun: three per floor), and only a loss with neither ends the run. A result is applied ONCE: the same result sent twice, or for another
//     floor, or for another TRY of the floor (`tries`: tower_record.js tryNumber, the lives spent + the retries counted when the fight began), changes nothing. So a lost try can never be counted twice.
//   * A ball is taken (or the offer skipped): the run goes back to waiting for a fight.
//   * A fight has an IDENTITY: the page that makes the first choice marks the run `fighting` with its own `attempt` number, and only that page can finish it (a second tab on the same floor cannot finish
//     the first tab's fight, nor mark one of its own: the first tab's abandoned fight still counts as a loss). A result also names the try of the floor it is for (`tries`, the try number when the
//     fight began), so a late or replayed result of an earlier try is refused after an Extra Life was spent or a retry counted. A ball is taken by the OFFER it was shown in (floor + offer key): an old screen cannot answer a new offer.
//   * A run that cannot be read (a stored run that passes the shallow check but not the deep parser) is DROPPED by give-up and by a new run, never folded; so is a run that cleared no floor (a run
//     counts only when a floor was cleared, so starting and abandoning runs earns nothing). Leaving a floor on which no choice was made (the fight was never marked) changes NOTHING: the run waits for
//     that fight as before (a quit result for a fight that was never begun is refused: reduceFinishFloor); once the first choice was made, leaving is a played loss.
//   * Achievements are evaluated after every step, stamped with the caller's clock, and listed in the run that earned them.
//   * A run that ends is folded into the record (best floor, wins, buffs seen...) and summarised in `last`; `current` is emptied.
//   * NOTHING here writes the regular career. Tower results have no slot in `stats`.

import { CONFIG, TIERS } from './tower_config.js';
import { newRun, battleSetup, recordFloorResult, takeBuff, markFighting, abandonRun, foldRunInto, offerView, floorTrainer, livesLeft, mix, parseRun, isBoss, retryInfo } from './tower.js';
import { FAMILY_BY_ID, synergyState, describeOps, foeMods, runEffects, tierOfPower, capOf } from './tower_buffs.js';
import { evaluate, unlock, ACHIEVEMENTS, ACHIEVEMENT_BY_ID } from './achievements.js';
import { randomTeam } from './matchctl.js';
import { emptyTower, tryNumber, fewestRetriesOf } from './tower_record.js';
import { teamFromProfile } from './teamcode.js';
import { teamFromMons } from './matchctl.js';
import { setList, setTeam, usePack, lastPack } from './tower_sets.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const refuse = (why, extra) => ({ applied: false, why, ...(extra || {}) });

/* ---------------------------------------------------------------------------------------------- a step's achievements */

/** Evaluate achievements for `run` against the record `tower`, stamp the new ones at `now`, and list them in the run. -> { tower, run, newIds } */
function stamp(tower, run, now, cfg) {
  const ev = evaluate(run, tower, cfg);
  if (!ev.unlocked.length) return { tower, run, newIds: [] };
  const r = clone(run);
  r.earned = r.earned.concat(ev.unlocked.filter((id) => !r.earned.includes(id)));
  return { tower: unlock(tower, ev.unlocked, now), run: r, newIds: ev.unlocked.slice() };
}

/** A run that has ended (over / won): fold it into the record once, then evaluate the achievements that depend on the record's totals. -> { tower, run, newIds } */
function conclude(tower, run, now, cfg) {
  const f = foldRunInto(tower, run, { cfg, at: now });
  const ev = evaluate(f.run, f.tower, cfg);
  let t = ev.unlocked.length ? unlock(f.tower, ev.unlocked, now) : f.tower;
  const earned = [...new Set(f.run.earned.concat(ev.unlocked))];
  t = { ...t, last: { ...t.last, earned } };
  return { tower: t, run: { ...f.run, earned }, newIds: ev.unlocked.slice() };
}

/** Was the last try of the floor the run is on LOST (so the fight it waits for is a try again)? -> 'life' (an Extra Life was spent) | 'retry' (a retry was counted) | null. A lost try is the last row of a run in battle. */
export function lostTry(run) {
  const h = run && run.phase === 'battle' && Array.isArray(run.history) && run.history.length ? run.history[run.history.length - 1] : null;
  return h && h.result === 'l' ? (h.life ? 'life' : 'retry') : null;
}
const nextOf = (run) => (run.phase === 'offer' ? { step: 'offer', floor: run.floor } : run.phase === 'battle' ? (lostTry(run) ? { step: 'retry', floor: run.floor, via: lostTry(run) } : { step: 'fight', floor: run.floor }) : { step: run.phase, floor: run.floor });

/* ---------------------------------------------------------------------------------------------- reducers */

/** Can this stored run be folded into the record? Only a run that PARSES and cleared at least one floor counts as a run (a broken one would throw inside the fold; one that cleared nothing is farmable). */
const countable = (run, cfg) => { const p = parseRun(run, { pack: null, cfg }); return p.ok && p.run.history.some((h) => h.result === 'w'); };

/** The step that drops a run without counting it (an unreadable run, or one that cleared no floor): the record loses `current` and gains nothing else. */
const dropped = (tower, cur) => { const floor = Number.isInteger(cur.floor) ? cur.floor : 1; return { tower: { ...clone(tower), current: null }, applied: true, run: null, events: [{ type: 'run-dropped', floor }], next: { step: 'dropped', floor }, newIds: [], finished: false, dropped: true }; };

/** The identity of an offer: its floor and the balls in it (a stale screen's answer names the offer it was shown). */
export const offerKey = (run) => run.floor + ':' + fnv(JSON.stringify(run.offer || [])).toString(16);
const isAttempt = (a) => Number.isInteger(a) && a >= 1 && a <= 0xffffffff;

/**
 * Start a run. `team` = { name, recs, meta } (a snapshot of a saved, legal team) or null for a random legal team. A run already under way is refused unless `replace` is true (it is then given up and counted).
 * -> { tower, applied, run } | { applied: false, why }
 */
export function reduceStart(tower, { pack, seed, format, team = null, now = 0, cfg = CONFIG, replace = false }) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) return refuse('seed');
  if (!cfg.formats.includes(format)) return refuse('format');
  let t = tower;
  if (tower.current) {
    if (!replace) return refuse('a run is under way');
    t = countable(tower.current, cfg) ? conclude(tower, abandonRun(tower.current), now, cfg).tower : { ...clone(tower), current: null };          // an unreadable run, or one that cleared nothing, is dropped, not counted
  }
  let tm = team;
  if (!tm) {
    try { const rt = randomTeam(pack, mix(seed, 0x7ea1), 6, cfg.ruleset); tm = { name: 'RANDOM', recs: rt.recs, meta: rt.meta }; } catch (e) { return refuse('a random team could not be made'); }
  }
  let run;
  try { run = newRun({ pack, seed, format, team: tm, cfg }); } catch (e) { return refuse(String(e && e.message ? e.message : e).slice(0, 120)); }
  return { tower: { ...clone(t), current: run }, applied: true, run, events: [{ type: 'run-started', format }] };
}

/**
 * The battle screen for `floor` of the run `seed` is about to come up. -> { applied, status, ... }
 *   status 'ok'         the floor is the current one and no fight was marked: nothing is written (the fight is marked at the player's first choice: reduceMarkFight)
 *   status 'resume'     a fight is marked and this is a reload / history step (navType) onto THE PAGE OF THAT FIGHT: it goes on, nothing is written
 *   status 'elsewhere'  a fight is marked and this is a reload / history step onto the page of ANOTHER TRY of the floor (`openedTry` is not the try being fought): the fight is under way on another page.
 *                       Nothing is written: this page neither resumes that fight nor counts it as left
 *   status 'abandoned'  a fight is marked and this is a fresh arrival: the earlier fight was left, so it counted as a loss (written); `next` says what follows
 *   status 'stale'      the record is not waiting for that fight (another floor, the offer, no run, another run): nothing is written
 * `openedTry` is the try of the floor THE PAGE WAS OPENED AS (the battle page: the try in its address; a host with no such thing leaves it out, and every history step is then the fight's own page, as before).
 * WHY IT IS NEEDED: a retry is another page than the try it follows, so the page BEHIND a retry in the tab's history can be the lost try's. Reached by the browser's Back in the middle of the retry, that page
 * used to take the fight under way for its own ("resume"), find nothing to resume it from (the tab's saved battle was kept under the address of the page that fought), and count the fight as LEFT: Back cost a retry at once,
 * and ended the climb on the last try, with no question asked, while Forward would have resumed the fight untouched.
 */
export function reduceBeginFloor(tower, { pack, floor, seed, navType = 'navigate', now = 0, cfg = CONFIG, openedTry }) {
  const cur = tower.current;
  if (!cur || cur.seed !== seed) return { applied: false, status: 'stale', why: 'no such run' };
  if (cur.phase !== 'battle' || cur.floor !== floor) return { applied: false, status: 'stale', why: 'the run is not waiting for that fight', phase: cur.phase, floor: cur.floor };
  if (!parseRun(cur, { pack: null, cfg }).ok) return { applied: false, status: 'stale', why: 'the run cannot be read' };          // a stored run that passes the shallow check but not the deep parser never opens a fight (the hub offers to drop it)
  if (cur.fighting) {
    const byHistory = navType === 'reload' || navType === 'back_forward';
    if (byHistory && openedTry !== undefined && openedTry !== tryNumber(cur)) return { applied: false, status: 'elsewhere', why: 'the fight under way is another try of this floor', run: cur, tries: tryNumber(cur) };
    if (byHistory) return { applied: false, status: 'resume', run: cur };
    const lost = reduceFinishFloor(tower, { floor, seed, result: { floor, result: 'l', turns: 0, faints: 0 }, pack, now, cfg, attempt: cur.attempt >>> 0, tries: tryNumber(cur) });          // (on behalf of the fight that was left)
    return { ...lost, status: 'abandoned' };
  }
  return { applied: false, status: 'ok', run: cur };
}

/**
 * The player made the first choice of the floor's fight: from now on leaving it counts as a loss. `attempt` is the page's own identity for this fight; `tries` the try of the floor it is (the try number when it began).
 * Idempotent for the page that marked it; another page asking is refused with `taken: true` (the floor is being fought elsewhere).
 */
export function reduceMarkFight(tower, { floor, seed, attempt, tries }) {
  const cur = tower.current;
  if (!cur || cur.seed !== seed) return refuse('no such run');
  if (cur.phase !== 'battle' || cur.floor !== floor) return refuse('the run is not waiting for that fight');
  if (!isAttempt(attempt)) return refuse('a fight needs an attempt number');
  if (tries !== undefined && tries !== tryNumber(cur)) return refuse('that try of the floor is over');
  if (cur.fighting) return (cur.attempt >>> 0) === (attempt >>> 0) ? { applied: false, why: 'already marked', run: cur } : refuse('this floor is being fought in another page', { taken: true });
  const m = markFighting(cur, attempt);
  return { tower: { ...clone(tower), current: m.run }, applied: true, run: m.run };
}

/**
 * The fight of `floor` ended. `result` = match_stats' summary (viewSide 0) or { floor, result: 'w'|'l'|'d'|'f', turns, faints }. -> { tower, applied, run, events, next, newIds, finished, retries } | { applied: false, why }
 * `next`: { step: 'offer' | 'retry' | 'over' | 'won', floor } (a 'retry' also says `via`: 'life' or 'retry'); `retries`: retryInfo of the run as the result left it (what the page tells the player).
 * `tries` names the try of the floor the result is for: a result of another try is refused, which is what makes a lost try count ONCE (the first loss moves the run on to the next try).
 * IT IS OPTIONAL HERE AND MUST NOT BE LEFT OUT BY A HOST: a result that names no try is applied to whatever try is current, so the same loss sent twice would count twice. Every page gets its results'
 * try from startTowerFloor (its finish() and markFight() carry it); a host that fights a floor goes through that, never through finishFloor on its own (TOWER.md section 11, "Known and left").
 */
export function reduceFinishFloor(tower, { floor, seed, result, pack = null, now = 0, cfg = CONFIG, attempt, tries }) {
  const cur = tower.current;
  if (!cur || cur.seed !== seed) return refuse('no such run');
  if (cur.phase !== 'battle' || cur.floor !== floor) return refuse('the run is not waiting for that fight');
  if (tries !== undefined && tries !== tryNumber(cur)) return refuse('that try of the floor is over');          // a late or replayed result of an earlier try (an Extra Life has been spent, or a retry counted, since)
  if (cur.fighting && (cur.attempt >>> 0) !== (attempt >>> 0)) return refuse('this floor is being fought in another page', { taken: true });          // only the page that marked the fight can finish it
  // LEAVING BEFORE THE FIRST CHOICE costs nothing and changes nothing: a quit ('f') of a floor whose fight was never marked is not a played fight, so it is refused and the run waits for that fight as before
  if (result && result.result === 'f' && !cur.fighting) return refuse('no fight was begun', { unplayed: true });
  const r = recordFloorResult(cur, result, { pack, cfg, tries });
  if (!r.applied) return refuse(r.why || 'the result was not applied');
  if (r.run.phase === 'over' || r.run.phase === 'won') {
    const c = conclude(tower, r.run, now, cfg);
    return { tower: c.tower, applied: true, run: c.run, events: r.events, next: { step: r.run.phase, floor: r.run.floor }, newIds: c.newIds, finished: true, retries: retryInfo(c.run, cfg) };
  }
  const s = stamp(tower, r.run, now, cfg);
  return { tower: { ...clone(s.tower), current: s.run }, applied: true, run: s.run, events: r.events, next: nextOf(s.run), newIds: s.newIds, finished: false, retries: retryInfo(s.run, cfg) };
}

/** A ball is taken (`id`) or the offer is skipped (`id` null). -> { tower, applied, run, events, next, newIds } | { applied: false, why } */
export function reducePick(tower, { seed, id, floor, offer, now = 0, cfg = CONFIG }) {
  const cur = tower.current;
  if (!cur || cur.seed !== seed) return refuse('no such run');
  if (cur.phase !== 'offer') return refuse('there is no offer');
  if (floor !== cur.floor || offer !== offerKey(cur)) return refuse('that offer is gone', { stale: true });          // the answer names the offer it was shown in: a stale screen cannot answer a later one
  const r = takeBuff(cur, id, { cfg });
  if (!r.applied) return refuse(r.why || 'not offered');
  const s = stamp(tower, r.run, now, cfg);
  return { tower: { ...clone(s.tower), current: s.run }, applied: true, run: s.run, events: r.events, next: nextOf(s.run), newIds: s.newIds };
}

/** Give the run up (the player left the Tower for good, or starts another). It counts as a finished run that ended where it was. */
export function reduceGiveUp(tower, { seed = null, now = 0, cfg = CONFIG }) {
  const cur = tower.current;
  if (!cur || (seed !== null && cur.seed !== seed)) return refuse('no such run');
  if (!countable(cur, cfg)) return dropped(tower, cur);          // unreadable, or nothing cleared: dropped, not counted
  const c = conclude(tower, abandonRun(cur), now, cfg);
  return { tower: c.tower, applied: true, run: c.run, events: [{ type: 'run-over', floor: cur.floor, gaveUp: true }], next: { step: 'over', floor: cur.floor }, newIds: c.newIds, finished: true };
}

/** The prefix of a team id that names a Tower set (tower_hub.js START: teamId 'set:' + the set's id). */
export const SET_PREFIX = 'set:';
/** A saved team as a Tower run keeps it: { name, recs, meta } in the engine's own record form (a snapshot: later edits to the saved team do not reach the run). Throws RangeError for a team that is not there.
 *  A Tower set ('set:<id>'): { name, recs, meta, set } built from `pack` (by default the one the hub's data was last made with). */
export function teamSnapshot(profile, teamId, pack = lastPack()) {
  if (typeof teamId === 'string' && teamId.startsWith(SET_PREFIX)) {          // a Tower set (tower_hub.js sends 'set:<id>'): built from the pack (and the ROM, for a gym leader's party), never from the profile
    const t = setTeam(pack, teamId.slice(SET_PREFIX.length));
    if (!t) throw new RangeError('no set ' + teamId);
    return t;
  }
  const t = teamFromProfile(profile, teamId), r = teamFromMons(t.mons, t.ruleset);
  return { name: String(t.name).slice(0, 24), recs: r.recs, meta: r.meta };
}
/** The name of a buff family, for a message ("You took Power Training"). */
export const buffName = (id) => (FAMILY_BY_ID[id] ? FAMILY_BY_ID[id].name : String(id));

/* ---------------------------------------------------------------------------------------------- the floor's battle */

const fnv = (str) => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; };
/** What a saved battle must agree with to be resumed: the run, the floor, the TRY of the floor (the lives spent + the retries counted) and every buff held (battle_resume.js keeps it beside the choices). */
export function towerTag(run) { return 'tower:' + run.seed + ':' + run.floor + ':' + tryNumber(run) + ':' + fnv(JSON.stringify(run.held)).toString(16); }

/**
 * The battle of the run's CURRENT floor as the match builder wants it (battle_boot.js resolveBattle's `spec`): the player's records carry the run's buffs, the trainer is the floor's, `validate: false` lets a
 * buffed team past the 510-EV total. This is the ONLY place a buff reaches a battle: no other spec carries a `tower` field, and none sets `validate`.
 */
export function towerFloorSpec(pack, run, cfg = CONFIG) {
  const s = battleSetup(pack, run, cfg);
  return {
    pack, ruleset: s.ruleset, teams: [s.player.recs, s.foe.recs], meta: [s.player.meta, s.foe.meta], seed: s.seed, pick: s.pick, lead: s.lead, names: ['You', s.names[1]],
    sides: [{ kind: 'human' }, { kind: 'cpu', level: s.cpu.level, seed: s.cpu.seed }], cpu: s.cpu.level, format: run.format, trainer: s.names[1], validate: false,
    tower: { floor: run.floor, boss: s.boss, seed: run.seed, lives: livesLeft(run, cfg), livesUsed: run.livesUsed, tries: tryNumber(run), retries: retryInfo(run, cfg), buffs: run.held.length, tag: towerTag(run), trainer: s.trainer, effects: s.effects },
  };
}

/* ---------------------------------------------------------------------------------------------- persistence */

/** A place that keeps the Tower record in a plain variable (tests, and a hub that hosts the fight in one page without a store). */
export function memoryPersist(initial) {
  let tower = clone(initial || emptyTower());
  return {
    async read() { return clone(tower); },
    async update(fn) { const r = fn(clone(tower)); if (r && r.tower) tower = clone(r.tower); return { result: r || null, tower: clone(tower) }; },
    peek: () => clone(tower),
  };
}

/** The profile store as that place: every change is one transaction (store.towerUpdate), and nothing outside profile.tower is touched. */
export function storePersist(store, profileId) {
  return {
    async read() { const l = await store.loadProfile(profileId); if (!l.ok) throw new Error('the profile could not be read'); return l.profile.tower; },
    async update(fn) { const r = await store.towerUpdate(profileId, (tower) => fn(tower)); return { result: r.result, tower: r.after }; },
  };
}

/* ---------------------------------------------------------------------------------------------- the session */

export function createTowerSession({ pack, persist, now = () => Date.now(), cfg = CONFIG }) {
  usePack(pack);
  const run = (fn) => persist.update(fn).then((r) => r.result);
  const api = {
    cfg, pack, persist,
    read: () => persist.read(),
    async summary() { return summarizeTower(await persist.read(), pack, { cfg }); },
    startRun(a) { return run((tw) => reduceStart(tw, { ...a, pack, now: now(), cfg })); },
    beginFloor(a) { return run((tw) => reduceBeginFloor(tw, { ...a, pack, now: now(), cfg })); },
    markFight(a) { return run((tw) => reduceMarkFight(tw, a)); },
    finishFloor(a) { return run((tw) => reduceFinishFloor(tw, { ...a, pack, now: now(), cfg })); },
    pick(a) { return run((tw) => reducePick(tw, { ...a, now: now(), cfg })); },
    giveUp(a = {}) { return run((tw) => reduceGiveUp(tw, { ...a, now: now(), cfg })); },
  };
  return api;
}

/** A fresh attempt number (1..2^32-1) for a page that is about to fight: from the caller's `nonce()` (the page draws it from crypto), else mixed from the clock and a counter. Never 0 (0 means no fight). */
let attemptCounter = 0;
function newAttempt(nonce, now) {
  let a = 0;
  if (typeof nonce === 'function') { try { a = Number(nonce()) >>> 0; } catch (_e) { a = 0; } }
  if (!a) a = (Math.imul((Number(now()) | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(++attemptCounter, 0xc2b2ae35)) >>> 0;
  return a || 1;
}

/**
 * Begin a floor and get everything the battle needs, whoever hosts it. -> { ok:false, status, why } | { ok:true, status, run, spec, tag, markFight(), finish(result) }
 *   spec    the battle to build (towerFloorSpec); build it with createMatchController({ ...spec, validate: spec.validate }) and the scene
 *   markFight  () -> Promise: call it ONCE, at the player's first choice of the fight (ctl.onLocalChoice): from then on leaving the fight counts as a loss
 *   finish  (result) -> Promise<{ applied, next, newIds, run }>: hand it the finished match (match_stats' summary, or { result: 'f' } for a fight that was left); it is applied once
 *   stillWaiting(run)  -> Promise<boolean>: is the record STILL waiting, with no fight begun, for the very try `run` is on? (What RETRY FLOOR asks before it opens that try: tower_fight.js onResult.)
 * `status`: 'ok' | 'resume' (a reload of a fight under way) | 'elsewhere' (a history step onto the page of another try than the one being fought: nothing is written, there is no spec) |
 *           'abandoned' (the earlier fight was left and counted as a loss: `next` says what follows, there is no spec) | 'stale' | 'none'
 * `openedTry`: the try of the floor the page was opened as (see reduceBeginFloor); the try that is FOUGHT is always the run's own (`tries` in the answer).
 */
export async function startTowerFloor({ pack, persist, floor, runId, navType = 'navigate', now = () => Date.now(), cfg = CONFIG, nonce = null, openedTry }) {
  const s = createTowerSession({ pack, persist, now, cfg });
  const b = await s.beginFloor({ floor, seed: runId, navType, openedTry });
  if (!b || b.status === 'stale') return { ok: false, status: 'stale', why: b ? b.why : 'no answer' };
  if (b.status === 'elsewhere') return { ok: false, status: 'elsewhere', why: b.why, tries: b.tries };
  if (b.status === 'abandoned') return { ok: false, status: 'abandoned', applied: b.applied, next: b.next || null, newIds: b.newIds || [], retries: b.retries || null, why: 'the earlier fight of this floor was left, which counts as a loss' };
  const tower = await s.read();
  const cur = tower.current;
  if (!cur || cur.seed !== runId || cur.phase !== 'battle' || cur.floor !== floor) return { ok: false, status: 'stale', why: 'the run moved on' };
  let spec;
  try { spec = towerFloorSpec(pack, cur, cfg); } catch (e) { return { ok: false, status: 'error', why: String(e && e.message ? e.message : e).slice(0, 120) }; }
  // THE IDENTITY OF THIS FIGHT: a reload of a fight under way takes over the attempt the run already carries (it IS that fight); any other page makes its own number, which is what lets the run tell two pages apart
  // ... and THE TRY IT IS: the try number the run had when this page opened the floor. The mark and the result both name it, so once a loss of this try has been counted (the run is then on the next try)
  // nothing this page sends again, and nothing a page that opened the same try sends late, can be applied.
  const tries = tryNumber(cur), attempt = b.status === 'resume' ? (cur.attempt >>> 0) : newAttempt(nonce, now);
  // (stillWaiting: a result screen can outlive its moment: it stays in the tab's history, and a browser may bring it back whole. Its RETRY FLOOR opens a try afresh, and a fresh arrival at a fight that is
  //  under way counts that fight as left; so the button first asks whether the try it would open is still waiting, untouched.)
  const stillWaiting = (run) => s.read().then((tw) => { const c = tw && tw.current; return !!c && !!run && c.seed === run.seed && c.phase === 'battle' && c.floor === run.floor && c.fighting !== true && tryNumber(c) === tryNumber(run); });
  return { ok: true, status: b.status, run: cur, spec, tag: spec.tower.tag, attempt, tries, markFight: () => s.markFight({ floor, seed: runId, attempt, tries }), finish: (result) => s.finishFloor({ floor, seed: runId, result, attempt, tries }), stillWaiting };
}

/* ---------------------------------------------------------------------------------------------- what the screens show */

function heldView(run, cfg) {
  const syn = synergyState(run.held);
  return run.held.map((h) => {
    const f = FAMILY_BY_ID[h.id];
    if (!f) return { id: h.id, name: h.id, rarity: 'green', color: TIERS[0].color, power: h.p, text: '' };
    const t = TIERS[tierOfPower(h.p)];
    return { id: h.id, name: f.name, rarity: t.id, tier: tierOfPower(h.p), color: t.color, ball: t.ball, power: h.p, cap: capOf(f, cfg), curse: f.curse, text: describeOps(f.ops, h.p, { cfg, pm: syn.boost[h.id] || 1000 }) };
  });
}
const achView = (tower) => ACHIEVEMENTS.map((a) => ({ id: a.id, name: a.name, desc: a.desc, grade: a.grade, at: Object.prototype.hasOwnProperty.call(tower.achievements, a.id) ? tower.achievements[a.id] : null }));

/**
 * The Tower record as plain JSON for the screens (hub_data.js builds one per profile; the hub model keeps it and draws from it). Never throws: a run that cannot be read shows as `broken`.
 * { record, run: null | {...}, last, achievements: [51], earned (count), total, saved }
 * The RETRIES are in it three times: `record.retries` (over every finished run) and `record.fewestRetries` (per format: the fewest a won climb needed, null until one is won); `run.retry` (retryInfo:
 * used, onFloor, left, cap, scope), `run.lostTry` ('life' | 'retry' | null: the last try of this floor was lost, so the fight that waits is a try again) and `run.tries`; `last.retries`.
 * `saved` is false when the caller says the store is not keeping profiles (hub_data.js passes store.status.notSaved): the screens must then not say that the climb is saved.
 */
export function summarizeTower(tower, pack, { cfg = CONFIG, saved = true } = {}) {
  usePack(pack);          // (the pack the hub's data was made with: a set chosen from this summary is built with it, tower_sets.js)
  const fewest = {}; for (const f of cfg.formats) fewest[f] = fewestRetriesOf(tower, f);
  const record = { best: { ...tower.best }, winsByFormat: { ...tower.winsByFormat }, runs: tower.runs, wins: tower.wins, floors: tower.floors, bosses: tower.bosses, buffsSeen: Object.keys(tower.buffsSeen).length, retries: Number.isInteger(tower.retries) ? tower.retries : 0, fewestRetries: fewest };
  let run = null;
  const c = tower.current;
  if (c) {
    const parsed = parseRun(c, { pack: null, cfg });
    if (!parsed.ok) run = { broken: true, why: parsed.why };
    else {
      const r = parsed.run, syn = synergyState(r.held);
      let trainer = null;
      if (r.phase === 'battle' && pack) { try { const tr = floorTrainer(pack, { seed: r.seed, format: r.format, floor: r.floor }, cfg, foeMods(r.held, { cfg })); trainer = { name: tr.name, boss: tr.boss, cpu: tr.cpu.level, size: tr.recs.length, ...(runEffects(r.held, { cfg }).reveal ? { species: tr.recs.map((x) => x.species), names: tr.recs.map((x) => (pack.species[x.species] && pack.species[x.species].name) || '?'), shiny: tr.meta.map((m) => !!(m && m.shiny)) } : {}) }; } catch (_e) { trainer = null; } }          // (Scouting Report: the species the fight will bring, and only those: TOWER.md 16 q5)
      run = {
        seed: r.seed, format: r.format, floor: r.floor, floors: cfg.floors, phase: r.phase, fighting: r.fighting, teamName: r.team.name, teamSize: r.team.recs.length, set: r.team.set || null,
        lives: livesLeft(r, cfg), livesUsed: r.livesUsed, retry: retryInfo(r, cfg), lostTry: lostTry(r), tries: tryNumber(r), skips: r.skips, boss: isBoss(r.floor, cfg), cleared: r.history.filter((h) => h.result === 'w').length,
        held: heldView(r, cfg), synergies: syn.active.map((s) => ({ id: s.id, name: s.name, text: s.text, kind: s.kind })), trainer,
        offer: r.phase === 'offer' ? { ...offerView(r, { pack, cfg }), key: offerKey(r) } : null, earned: r.earned.slice(),
      };
    }
  }
  let last = null;
  if (tower.last) {
    const l = tower.last;
    last = { won: l.won, cleared: l.cleared, format: l.format, livesUsed: l.livesUsed, retries: Number.isInteger(l.retries) ? l.retries : 0, skips: l.skips, at: l.at,
      held: heldView({ held: l.held }, cfg), earned: l.earned.filter((id) => ACHIEVEMENT_BY_ID[id]).map((id) => ({ id, name: ACHIEVEMENT_BY_ID[id].name, grade: ACHIEVEMENT_BY_ID[id].grade })) };
  }
  const achievements = achView(tower);
  return { record, run, last, achievements, earned: achievements.filter((a) => a.at !== null).length, total: achievements.length, saved: saved !== false, sets: pack ? setList(pack) : [] };
}
