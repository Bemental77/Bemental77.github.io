// node tools/tests-records/run.mjs   -- the pure modules of profiles / records / trophies / trainer card / export safety / online creds (no browser).
import assert from 'node:assert/strict';
import { foldMatch, cleanCareer, emptyCareer, buildRecordPages, onlineMatchId, localMatchId, matchIssue, calloutText, onlineRecord, winRate } from '../../backyardsmash/records.js';
import { TROPHIES, trophyCase, earnedTrophies, shownTrophy, trophyById, progressOf, trophyFacts, gradeCounts } from '../../backyardsmash/trophies.js';
import { repairCard, checkCardPatch, cardOf } from '../../backyardsmash/trainercard.js';
import { sha256, canon, buildExport, verifyChecksum, pushRevision, cleanHistoryDoc } from '../../backyardsmash/storekit.js';
import { ProfileStore, MemoryStorage, makeOnlinePassword, gameCoachName, ONLINE_PW_RE, FORMAT_VERSION } from '../../backyardsmash/profiles.js';
import { parsePresence, Board, cleanRecord } from '../../backyardsmash/online-core.js';
import { createHash } from 'node:crypto';

let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error('FAIL', name, '\n', e); process.exitCode = 1; } };
const store = (o = {}) => { let c = 0; return new ProfileStore(o.storage || new MemoryStorage(), { idGen: () => 'p' + (++c), now: () => 1700000000000 + (o.tick ? (c += 1) : 0), ...o }); };
const M = (over = {}) => ({ id: 'l_smash_x' + Math.random().toString(36).slice(2), at: 1700000000000, game: 'smash', mode: 'cpu', res: 'w', durationSec: 90, kidId: 'kid03', kos: 3, falls: 1, damage: 120, stage: 'Backyard', cpuLevel: 5, ...over });

t('sha256 matches node crypto', () => { for (const s of ['', 'abc', 'x'.repeat(1000), 'héllo ✓']) assert.equal(sha256(s), createHash('sha256').update(s).digest('hex')); });
t('canon is key-order independent', () => assert.equal(canon({ b: 1, a: [2, { d: 1, c: 2 }] }), canon({ a: [2, { c: 2, d: 1 }], b: 1 })));
t('export checksum ok / mismatch / missing', () => {
  const txt = buildExport({ app: 'a', version: 2, exportedAt: 'x', profiles: [{ id: 'p1' }], active: [], story: null });
  const o = JSON.parse(txt); assert.equal(verifyChecksum(o), 'ok');
  o.profiles[0].id = 'p2'; assert.equal(verifyChecksum(o), 'mismatch');
  delete o.sha256; assert.equal(verifyChecksum(o), 'missing');
});
t('revision ring keeps 5, newest first, no duplicate top', () => { let r = []; for (let i = 0; i < 8; i++) r = pushRevision(r, { at: i, reason: 'edit', json: '{"i":' + i + '}' }); assert.equal(r.length, 5); assert.equal(r[0].at, 7); assert.equal(pushRevision(r, { at: 9, reason: 'x', json: r[0].json }).length, 5); assert.deepEqual(cleanHistoryDoc({ p1: [{ at: 1, json: '{}' }, { bad: 1 }], '../x': [] }), { p1: [{ at: 1, reason: '', json: '{}' }] }); });

t('foldMatch: win / loss / draw / forfeit counts and streaks', () => {
  let s = cleanCareer({}); Object.assign(s, { matches: 0, wins: 0, losses: 0, kos: 0, falls: 0, damageDealt: 0, winStreak: 0, bestStreak: 0, playTimeSec: 0, perKid: {} });
  s = foldMatch(s, M({ res: 'w' })).stats; s = foldMatch(s, M({ res: 'w' })).stats;
  assert.equal(s.wins, 2); assert.equal(s.winStreak, 2); assert.equal(s.bestStreak, 2);
  s = foldMatch(s, M({ res: 'f', mode: 'online', opp: 'Zed' })).stats;
  assert.equal(s.forfeits, 1); assert.equal(s.losses, 0); assert.equal(s.winStreak, 0); assert.equal(s.byMode.online.f, 1); assert.equal(s.matches, 3);
  s = foldMatch(s, M({ res: 'd', game: 'football', kidId: undefined })).stats; assert.equal(s.draws, 1); assert.equal(s.byGame.football.dr, 1);
  s = foldMatch(s, M({ res: 'l' })).stats; assert.equal(s.losses, 1); assert.equal(winRate(s), 40);
});
t('foldMatch: idempotent by id, and does not mutate its input', () => {
  const s0 = Object.assign(cleanCareer({}), { matches: 0, wins: 0, losses: 0, kos: 0, falls: 0, damageDealt: 0, winStreak: 0, bestStreak: 0, playTimeSec: 0, perKid: {} });
  const snap = JSON.stringify(s0); const m = M({ id: 'o_smash_a_0_b', mode: 'online', opp: 'Zed' });
  const a = foldMatch(s0, m); assert.equal(JSON.stringify(s0), snap); assert.equal(a.duplicate, false);
  const b = foldMatch(a.stats, m); assert.equal(b.duplicate, true); assert.equal(b.stats.matches, 1);
});
t('foldMatch: callouts only against an earlier record; conceded win never fastest; walkover never longest', () => {
  let s = Object.assign(cleanCareer({}), { matches: 0, wins: 0, losses: 0, kos: 0, falls: 0, damageDealt: 0, winStreak: 0, bestStreak: 0, playTimeSec: 0, perKid: {} });
  let r = foldMatch(s, M({ durationSec: 100, damage: 100 })); assert.deepEqual(r.callouts.map((c) => c.kind), ['first-win']); s = r.stats;
  r = foldMatch(s, M({ durationSec: 50, damage: 200, kos: 9 })); const k = r.callouts.map((c) => c.kind); assert.ok(k.includes('fastest') && k.includes('damage') && k.includes('streak') && k.includes('kos'), k.join()); s = r.stats;
  r = foldMatch(s, M({ durationSec: 5, conceded: true, mode: 'online', opp: 'Q' })); assert.ok(!r.callouts.some((c) => c.kind === 'fastest' || c.kind === 'longest')); assert.equal(r.stats.bests.fastestWin.sec, 50); assert.equal(r.stats.bests.longest.sec, 100);
  assert.ok(calloutText({ kind: 'first-win' }).includes('First win'));
});
t('foldMatch: bad matches throw, online needs opp', () => { assert.throws(() => foldMatch(cleanCareer({}), M({ mode: 'online' }))); assert.equal(matchIssue(M({ id: 'bad id!' })), 'id'); assert.equal(matchIssue(M({ conceded: true, res: 'l' })), 'conceded'); });
t('match ids are stable', () => { assert.equal(onlineMatchId({ lobbySeed: 5, mid: 1, seed: 255 }), 'o_smash_5_1_73'); assert.match(localMatchId({ startedAt: 1700000000000 }), /^l_smash_/); });
t('cleanCareer repairs junk', () => { const c = cleanCareer({ draws: -4, forfeits: 'x', byMode: { online: { w: '3', l: -1, f: 2.7 } }, bests: { biggestHit: { dmg: 1e9 }, fastestWin: 'no' }, seen: ['ok', 'bad id', 'ok', 5], byStage: { '<b>x</b>': { w: 1 }, '': { w: 9 } } }); assert.equal(c.draws, 0); assert.equal(c.byMode.online.w, 3); assert.equal(c.byMode.online.f, 3); assert.equal(c.bests.biggestHit.dmg, 99999); assert.equal(c.bests.fastestWin, null); assert.deepEqual(c.seen, ['ok']); assert.deepEqual(Object.keys(c.byStage), ['bx/b']); });

t('trophies: derived from the record, online_1 / online_win / online_25, locked grid, progress', () => {
  const s = store(); const p = s.create('Ann'); const id = p.id;
  for (let i = 0; i < 3; i++) s.recordResult(id, M({ id: 'o_smash_' + i, mode: 'online', opp: 'Bo', res: i === 2 ? 'l' : 'w' }));
  const pr = s.get(id); const e = earnedTrophies(pr);
  for (const k of ['battle_1', 'win_1', 'online_1', 'online_win']) assert.ok(e.includes(k), k);
  assert.ok(!e.includes('online_25') && !e.includes('card_made'));
  const c = trophyCase(pr).find((r) => r.trophy.id === 'online_25'); assert.equal(c.locked, true); assert.equal(c.have, 2); assert.equal(c.need, 25);
  assert.equal(progressOf(trophyById('battles_100'), trophyFacts(pr)).need, 100); assert.equal(trophyById('constructor'), null);
  assert.equal(gradeCounts(pr).reduce((a, b) => a + b, 0), e.length);
});
t('trophy choice shows only while earned; reset takes trophies away', () => {
  const s = store(); const id = s.create('Ann').id; s.recordResult(id, M({ id: 'a1' }));
  assert.equal(s.setCard(id, { trophy: 'win_1' }).ok, true); assert.equal(shownTrophy(s.get(id)), 'win_1');
  assert.equal(s.setCard(id, { trophy: 'wins_250' }).ok, true); assert.equal(shownTrophy(s.get(id)), null);
  assert.equal(s.setCard(id, { trophy: 'bad id' }).ok, false);
  s.resetStats(id); assert.equal(earnedTrophies(s.get(id)).length, 0);
  assert.equal(s.recordResult(id, M({ id: 'a1' })).duplicate, true);   // the ids survive a reset: a replay cannot count again
});
t('trainer card repair', () => { assert.equal(repairCard({ made: 'x', bg: 99, trim: 2, partner: 'kid99' }).card.bg, null); assert.equal(repairCard({ trim: 2 }).card.trim, 2); assert.equal(checkCardPatch({ zzz: 1 }).ok, false); assert.equal(cardOf(null).made, false); });

t('recordMatch (VS): wins, per kid, idempotent by matchId, guest/cpu never recorded', () => {
  const s = store(); const a = s.create('Ann').id; s.setActive(0, a); s.setActive(1, 'cpu'); s.setActive(2, 'guest');
  const cfg = { stage: { name: 'Yard' }, stocks: 3, players: [{ slot: 0, kidId: 'kid03', controller: 'kb0', colorSet: 0 }, { slot: 1, kidId: 'kid05', controller: 'cpu', cpuLevel: 8 }, { slot: 2, kidId: 'kid06', controller: 'kb1' }] };
  const res = [{ slot: 0, kidId: 'kid03', placement: 1, kos: 4, falls: 1, damageDealt: 150, stocksLeft: 2 }, { slot: 1, kidId: 'kid05', placement: 2, kos: 1, falls: 3, damageDealt: 40, stocksLeft: 0 }, { slot: 2, kidId: 'kid06', placement: 3, kos: 0, falls: 3, damageDealt: 0, stocksLeft: 0 }];
  let out = s.recordMatch(res, cfg, { durationSec: 75, matchId: 'l_smash_t1' }); assert.equal(out.length, 1); assert.equal(out[0].win, true);
  const p = s.get(a); assert.equal(p.stats.wins, 1); assert.equal(p.stats.byMode.local.w, 1); assert.equal(p.stats.perKid.kid03.wins, 1); assert.equal(p.history.length, 1);
  out = s.recordMatch(res, cfg, { durationSec: 75, matchId: 'l_smash_t1' }); assert.equal(out[0].duplicate, true); assert.equal(s.get(a).stats.matches, 1);
  assert.equal(s.recordMatch(res, { ...cfg, noStats: true }, {}).length, 0);
});
t('recordResult: ONLINE win / forfeit / conceded, history entry carries mode + opp', () => {
  const s = store(); const a = s.create('Ann').id;
  s.recordResult(a, M({ id: 'o1', mode: 'online', opp: 'Zed', res: 'f', durationSec: 12 }));
  s.recordResult(a, M({ id: 'o2', mode: 'online', opp: 'Zed', res: 'w', conceded: true, durationSec: 4 }));
  const p = s.get(a); assert.equal(p.stats.forfeits, 1); assert.equal(p.stats.losses, 0); assert.equal(p.stats.byMode.online.w, 1); assert.equal(p.history[0].opp, 'Zed'); assert.equal(p.history[0].mode, 'online'); assert.equal(p.history[0].conceded, true);
  assert.equal(s.recordResult(a, M({ id: 'o3', mode: 'online' })), null);  // no opponent name: not a valid online match
  assert.equal(onlineRecord(p.stats).lobbyText, '1-1'); assert.equal(s.onlineLine().text, '1-1');
});
t('recordGame (real Football page contract)', () => {
  const s = store(); const a = s.create('Ann').id;
  const e = { t: 1700000000500, mode: 'online', opp: 'Zed', my: 21, their: 7, res: 'W', online: true };
  assert.equal(s.recordGame('football', a, e).win, true); assert.equal(s.recordGame('football', a, e).duplicate, true);
  const p = s.get(a); assert.equal(p.stats.byGame.football.w, 1); assert.equal(p.stats.byMode.online.w, 1); assert.equal(p.stats.football.pointsFor, 21);
  assert.equal(s.recordGame('football', 'guest', e), null);
});
t('record pages: overall, modes (online row), favourites, highs, totals, recent paging, reset', () => {
  const s = store(); const a = s.create('Ann').id;
  for (let i = 0; i < 7; i++) s.recordResult(a, M({ id: 'g' + i, mode: i % 2 ? 'online' : 'cpu', opp: i % 2 ? 'Bo' : undefined, res: i % 3 ? 'w' : 'l', kidId: i % 2 ? 'kid04' : 'kid03' }));
  const pages = buildRecordPages(s.get(a), { kidName: (id) => id.toUpperCase() }); const ids = pages.map((q) => q.id);
  assert.deepEqual(ids, ['overall', 'modes', 'favourites', 'highs', 'totals', 'recent', 'recent', 'reset']);
  assert.ok(pages[1].rows.some((r) => r.label === 'ONLINE' && /W/.test(r.value))); assert.equal(pages[0].rows[0].value, '7'); assert.equal(pages.find((q) => q.id === 'reset').resettable, true);
  assert.equal(buildRecordPages(s.create('Empty') && s.get('p2'))[0].rows.length, 0);
});
t('export / import: checksum, preview, backup + undo, story, per-profile, delete everything undo, versions', () => {
  const st = new MemoryStorage(); st.setItem('bys.story.v1', JSON.stringify({ adventure: { idx: 3, kidId: 'kid03', colorSet: 0, cleared: false } }));
  const s = store({ storage: st }); const a = s.create('Ann').id; const b = s.create('Bob').id; s.recordResult(a, M({ id: 'e1' }));
  const full = s.exportAll(); const o = JSON.parse(full); assert.equal(o.version, FORMAT_VERSION); assert.equal(verifyChecksum(o), 'ok'); assert.equal(o.story.adventure.idx, 3); assert.ok(o.profiles[0].online.pw);
  const one = JSON.parse(s.exportProfile(a)); assert.equal(one.profiles.length, 1); assert.equal(one.profiles[0].id, a);
  const bad = JSON.parse(full); bad.profiles[0].name = 'Evil'; const badTxt = JSON.stringify(bad);
  assert.equal(s.importAll(badTxt, { mode: 'replace' }).ok, false); assert.equal(s.importAll(badTxt, { mode: 'replace' }).code, 'checksum');
  const pv = s.previewImport(badTxt, { mode: 'replace' }); assert.equal(pv.checksum, 'mismatch');
  const pv2 = s.previewImport(full, { mode: 'merge' }); assert.equal(pv2.checksum, 'ok'); assert.equal(pv2.willReplace, 2);
  const s2 = store(); s2.create('Zed'); const r = s2.importAll(full, { mode: 'replace' }); assert.equal(r.ok, true); assert.equal(s2.listProfiles().length, 2);
  assert.ok(s2.getBackup()); assert.equal(s2.undoBackup().ok, true); assert.deepEqual(s2.listProfiles().map((p) => p.name), ['Zed']);
  // delete everything + undo
  assert.equal(s.deleteEverything(), true); assert.equal(s.listProfiles().length, 0); assert.equal(st.getItem('bys.story.v1'), null);
  assert.equal(s.undoBackup().ok, true); assert.equal(s.listProfiles().length, 2); assert.ok(st.getItem('bys.story.v1'));
  // newer file is read-only
  const fut = JSON.stringify({ v: 99, profiles: [{ id: 'p9', name: 'Future', futureKey: { a: 1 } }], active: [] }); const st2 = new MemoryStorage(); st2.setItem('bys.profiles.v1', fut);
  const s3 = new ProfileStore(st2); assert.equal(s3.readOnly, true); assert.equal(s3.notSaved, true); assert.equal(s3.listProfiles().length, 1); assert.throws(() => s3.create('x')); assert.equal(st2.getItem('bys.profiles.v1'), fut);
});
t('revision history: edit, reset and delete can be undone', () => {
  const s = store(); const a = s.create('Ann').id; s.recordResult(a, M({ id: 'h1' })); s.update(a, { name: 'Anna' });
  assert.ok(s.listHistory(a).length >= 1); s.resetStats(a); assert.equal(s.get(a).stats.matches, 0);
  const i = s.listHistory(a).findIndex((r) => r.reason === 'reset'); assert.equal(s.restoreRevision(a, i), true); assert.equal(s.get(a).stats.matches, 1);
  s.remove(a); assert.equal(s.listDeleted().length, 1); assert.equal(s.restoreRevision(a, 0), true); assert.equal(s.get(a).name, 'Anna');
});
t('NOT SAVED: a write that fails or does not read back sets the sticky flag; retry clears it', () => {
  class Bad extends MemoryStorage { constructor() { super(); this.fail = false; } setItem(k, v) { if (this.fail) throw new Error('quota'); super.setItem(k, v); } }
  const st = new Bad(); const s = new ProfileStore(st); assert.equal(s.notSaved, false); st.fail = true; s.create('Ann'); assert.equal(s.notSaved, true); assert.equal(s.storageStatus().reason, 'write-failed');
  st.fail = false; assert.equal(s.retrySave(), true); assert.equal(s.notSaved, false);
  assert.equal(new ProfileStore(new MemoryStorage(), { volatile: true }).notSaved, true);
});
t('ONLINE creds: default coach = profile name, auto password, editable, in export/import, guest, cpu', () => {
  const s = store(); const a = s.create('Ann Lee').id; s.setActive(0, a); s.setActive(1, 'guest'); s.setActive(2, 'cpu');
  const c = s.onlineCreds(0); assert.equal(c.name, 'Ann Lee'); assert.equal(c.coach, 'annlee'); assert.match(c.pw, ONLINE_PW_RE); assert.equal(c.pw.length, 8);
  assert.equal(s.onlineCreds(0).pw, c.pw);            // stable
  assert.equal(s.setOnlineCreds(a, { coach: 'Big Ann' }).ok, true); assert.equal(s.onlineCreds(0).name, 'Big Ann');
  assert.equal(s.setOnlineCreds(a, { pw: 'abc' }).ok, false); assert.equal(s.setOnlineCreds(a, { pw: 'secret99' }).ok, true); assert.equal(s.onlineCreds(0).pw, 'secret99');
  assert.equal(s.onlineCreds(1).guest, true); assert.equal(s.onlineCreds(2), null); assert.equal(s.onlineCreds().profileId, a);
  const s2 = store(); s2.importAll(s.exportAll(), { mode: 'replace' }); assert.equal(s2.listProfiles()[0].online.pw, 'secret99'); assert.equal(s2.listProfiles()[0].online.coach, 'Big Ann');
  const np = s.newOnlinePassword(a); assert.match(np, ONLINE_PW_RE); assert.notEqual(np, 'secret99');
  assert.equal(gameCoachName('Ünï Köd!'), 'nkd'); assert.equal(gameCoachName(''), 'coach'); assert.equal(makeOnlinePassword(() => 0).length, 8);
  // an old profile without online gets one the first time
  const st = new MemoryStorage(); st.setItem('bys.profiles.v1', JSON.stringify({ v: 2, profiles: [{ id: 'old', name: 'Old' }], active: [null, null, null, null] })); const s3 = new ProfileStore(st); assert.equal(s3.onlineCreds(null).profileId, 'old'); assert.match(JSON.parse(st.getItem('bys.profiles.v1')).profiles[0].online.pw, ONLINE_PW_RE);
});
t('older v1 profile file opens, backfills the Smash record, and is kept as a revision', () => {
  const st = new MemoryStorage(); st.setItem('bys.profiles.v1', JSON.stringify({ v: 1, profiles: [{ id: 'pa', name: 'Old', stats: { matches: 4, wins: 3, losses: 1 } }], active: [] }));
  const s = new ProfileStore(st); const p = s.get('pa'); assert.equal(p.stats.byGame.smash.w, 3); assert.ok(s.listHistory('pa').some((r) => /upgrade/.test(r.reason))); assert.equal(JSON.parse(st.getItem('bys.profiles.v1')).v, FORMAT_VERSION);
});
t('online-core: presence carries a clean record; the board keeps it', () => {
  assert.equal(cleanRecord('12-3'), '12-3'); assert.equal(cleanRecord('<b>'), ''); assert.equal(cleanRecord('123456-1'), '');
  const txt = JSON.stringify({ v: 1, id: 'abcd1234', n: 'Zed', r: '5-2', g: 'lobby', b: 0, q: '', t: 5 });
  const rec = parsePresence(txt, 'abcd1234'); assert.equal(rec.rec, '5-2'); assert.equal(parsePresence(txt.replace('5-2', 'x'), 'abcd1234').rec, '');
  const b = new Board(); b.upsert(rec, 1000); assert.equal(b.list(1000, 'zzzzzzzz')[0].rec, '5-2');
  const r2 = { ...rec, rec: '6-2', t: 6 }; assert.equal(b.upsert(r2, 1100), true);
});
t('recordMatch (VS CPU): HARD band counts the hard win and the hard_1 trophy', () => {
  const s = store(); const a = s.create('Ann').id; s.setActive(0, a); s.setActive(1, 'cpu');
  const cfg = { stage: { name: 'Yard' }, stocks: 3, players: [{ slot: 0, kidId: 'kid03', controller: 'kb0' }, { slot: 1, kidId: 'kid05', controller: 'cpu', cpuLevel: 8 }] };
  const out = s.recordMatch([{ slot: 0, kidId: 'kid03', placement: 1, kos: 3, falls: 0, damageDealt: 90, stocksLeft: 3 }, { slot: 1, kidId: 'kid05', placement: 2, kos: 0, falls: 3 }], cfg, { durationSec: 40, matchId: 'l_smash_c1' });
  assert.equal(s.get(a).stats.byCpu.hard.w, 1); assert.equal(s.get(a).stats.byMode.cpu.w, 1); assert.ok(out[0].newTrophies.some((x) => x.id === 'hard_1')); assert.ok(out[0].newBadges.length > 0);
});
console.log(n + ' tests passed' + (process.exitCode ? ' (WITH FAILURES)' : ''));
