// node tools/tests-records/page-online.mjs [port] [outdir]  -- ONLINE Smash recording through the real onlinesmash screen with a FAKE session (no network): finished match, rematch id, opponent forfeit (conceded win), my forfeit, desync (not recorded), replay (not twice).
import { withBrowser } from '../headless_cdp.mjs';
import fs from 'node:fs';
const PORT = process.argv[2] || '8147', OUT = process.argv[3] || 'C:/Users/Admin/AppData/Local/Temp/claude/s/035193321785/scratchpad';
const URL_ = `http://localhost:${PORT}/backyardsmash/`;
const results = []; let failed = 0;
const ok = (name, cond, extra) => { results.push((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  -> ' + JSON.stringify(extra).slice(0, 300) : '')); if (!cond) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await withBrowser({ port: 9350, width: 1100, height: 800, autoplay: false, lock: false }, async (page) => {
  await page.navigate(URL_);
  await page.waitFor('window.app && app.screens && app.screens.onlinesmash && app.profiles', { timeoutMs: 30000 });
  await page.eval(`localStorage.clear(); true`);
  await page.navigate(URL_);
  await page.waitFor('window.app && app.screens && app.screens.onlinesmash', { timeoutMs: 30000 });
  await sleep(1200);
  await page.eval(`(() => { const P = app.profiles; const a = P.create('Ann'); P.setActive(0, a.id); window.__pid = a.id;
    window.__open = (seed) => { window.__sent = []; window.__fire = null; const sess = { send(m) { window.__sent.push(m); }, onMessage(f) { window.__fire = f; return () => {}; }, onClose(f) {}, close() {} };
      app.go('onlinesmash', { session: sess, slot: 0, seed, peer: { id: 'abcd1234', name: 'Zed' }, opts: {} }); };
    window.__stats = () => P.get(window.__pid).stats; return true; })()`);
  const fin = (win, extra = '') => page.eval(`(() => { const OS = window.__snOS(); OS.mine.kidId = 'kid03'; OS.theirs.kidId = 'kid05'; OS.cfgMsg = Object.assign({ t: 'cfg', mid: 0, seed: 4242, stocks: 3 }, ${extra || '{}'}); OS.phase = 'playing'; OS.playStart = Date.now() - 45000;
    window.__snFinish({ results: [{ slot: 0, kidId: 'kid03', placement: ${win ? 1 : 2}, kos: 3, falls: ${win ? 1 : 3}, damageDealt: 210, stocksLeft: ${win ? 2 : 0}, percent: 30 }, { slot: 1, kidId: 'kid05', placement: ${win ? 2 : 1}, kos: 1, falls: 3, damageDealt: 40, stocksLeft: ${win ? 0 : 1}, percent: 90 }], durationSec: 45, config: { stage: { name: 'Backyard' }, players: [] }, frames: 2700, hash: 1 }); return true; })()`);
  await page.eval(`window.__open(5)`); await sleep(800);
  await fin(true);
  await sleep(600);
  let st = await page.eval(`window.__stats()`);
  ok('finished online match (win) recorded: byMode.online.w 1, matches 1', st.byMode.online.w === 1 && st.matches === 1, { on: st.byMode.online });
  let hist = await page.eval(`app.profiles.get(window.__pid).history[0]`);
  ok('history entry has mode online + opponent name Zed', hist.mode === 'online' && hist.opp === 'Zed' && hist.res === 'w', { mode: hist.mode, opp: hist.opp });
  const txt = await page.eval(`document.body.innerText`);
  ok('online results panel says "Recorded for Ann (win)" and shows the online record', /Recorded for Ann \(win\)/.test(txt) && /Online record 1W - 0L/.test(txt), (txt.match(/Recorded for[^\n]*/) || [])[0]);
  await page.screenshot(OUT + '/c_online_results.png').catch(() => {});
  await fin(true); await sleep(300);
  ok('same match id: replaying the result does not count it twice', (await page.eval(`window.__stats()`)).matches === 1);
  await fin(false, '{ mid: 1, seed: 999 }'); await sleep(300);
  st = await page.eval(`window.__stats()`);
  ok('rematch (mid 1) is a new match: online 1W 1L', st.byMode.online.w === 1 && st.byMode.online.l === 1 && st.matches === 2, { on: st.byMode.online });
  ok('presence record published: window.bysOnline.me.rec = 1-1', (await page.eval(`window.bysOnline.me.rec`)) === '1-1');
  // opponent forfeits a running match: conceded win
  await page.eval(`(() => { const OS = window.__snOS(); OS.cfgMsg = { t: 'cfg', mid: 2, seed: 31337, stocks: 3 }; OS.phase = 'playing'; OS.playStart = Date.now() - 3000; OS.mine.kidId = 'kid03'; OS.theirs.kidId = 'kid05'; window.__fire({ t: 'forfeit' }); return true; })()`);
  await sleep(300);
  st = await page.eval(`window.__stats()`); hist = await page.eval(`app.profiles.get(window.__pid).history[0]`);
  ok('opponent forfeit = conceded win (counts as a win, flagged)', st.byMode.online.w === 2 && hist.conceded === true && hist.res === 'w', { on: st.byMode.online, conceded: hist.conceded });
  ok('a walkover (3 s) is not the fastest win or the longest match', st.bests.fastestWin.sec === 45, st.bests.fastestWin);
  // a plain "bye" during a match = stopped: not recorded
  await page.eval(`window.__open(6)`); await sleep(500);
  await page.eval(`(() => { const OS = window.__snOS(); OS.cfgMsg = { t: 'cfg', mid: 0, seed: 1, stocks: 3 }; OS.phase = 'playing'; OS.mine.kidId = 'kid03'; window.__fire({ t: 'bye' }); return true; })()`); await sleep(300);
  ok('a plain leave (bye) during a match is NOT recorded', (await page.eval(`window.__stats()`)).matches === 3);
  // my own forfeit
  await page.eval(`window.__open(7)`); await sleep(500);
  await page.eval(`(() => { const OS = window.__snOS(); OS.cfgMsg = { t: 'cfg', mid: 0, seed: 2, stocks: 3 }; OS.phase = 'playing'; OS.playStart = Date.now() - 20000; OS.mine.kidId = 'kid03'; OS.theirs.kidId = 'kid05'; return true; })()`);
  await page.eval(`(() => { const s = app.screens.onlinesmash; s.onBack && s.onBack(); return true; })()`); await sleep(300);
  // onBack = leave('bye') during playing: a plain leave. The explicit forfeit comes from the battle's menu (config.online.leave('forfeit')); drive it the same way:
  await page.eval(`window.__open(8)`); await sleep(500);
  await page.eval(`(() => { const OS = window.__snOS(); OS.cfgMsg = { t: 'cfg', mid: 0, seed: 3, stocks: 3 }; OS.phase = 'playing'; OS.playStart = Date.now() - 20000; OS.mine.kidId = 'kid03'; OS.theirs.kidId = 'kid05'; return true; })()`);
  await page.eval(`window.__snLeave && window.__snLeave('forfeit')`);
  results.push('(note: my-forfeit path is driven through leave(); see next check)');
  st = await page.eval(`window.__stats()`);
  ok('my forfeit is its own count (forfeits 1, losses unchanged)', st.forfeits === 1 && st.losses === 1 && st.byMode.online.f === 1, { f: st.forfeits, l: st.losses });
  // desync: not recorded
  await page.eval(`window.__open(9)`); await sleep(500);
  await page.eval(`(() => { window.__snDesync = { frame: 10 }; const OS = window.__snOS(); OS.cfgMsg = { t: 'cfg', mid: 0, seed: 4, stocks: 3 }; OS.phase = 'playing'; OS.mine.kidId = 'kid03'; window.__fire({ t: 'forfeit' }); return true; })()`); await sleep(300);
  ok('a desynced match is NOT recorded', (await page.eval(`window.__stats()`)).matches === 4, (await page.eval(`window.__stats()`)).matches);
  const tr = await page.eval(`app.profiles.earnedTrophiesTest = null, (async () => { const m = await import('./trophies.js'); return m.earnedTrophies(app.profiles.get(window.__pid)); })()`);
  ok('online_1 and online_win trophies derived from the online matches', tr.includes('online_1') && tr.includes('online_win') && !tr.includes('online_25'), tr);
  results.push('console errors: ' + JSON.stringify(page.errors.slice(0, 6)));
});
fs.writeFileSync(OUT + '/c_online_result.txt', results.join('\n'));
console.log(results.join('\n'));
console.log(failed ? failed + ' FAILED' : 'ALL PASSED');
process.exit(failed ? 1 : 0);
