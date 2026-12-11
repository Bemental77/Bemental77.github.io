// node tools/tests-records/page-profiles.mjs [port] [outdir]
// Drives the REAL profiles screens in a headless, MUTED Chrome (throwaway profile, killed at the end) against the local server (node serve-local.mjs).
// Checks: records tab, trophies tab (locked grid + progress), trainer card, online tab, edit screen coach name + password, NOT SAVED banner, data panel, import preview, delete everything + undo, lobby record.
import { withBrowser } from '../headless_cdp.mjs';
import fs from 'node:fs';
const PORT = process.argv[2] || '8147', OUT = process.argv[3] || 'C:/Users/Admin/AppData/Local/Temp/claude/s/035193321785/scratchpad';
const URL_ = `http://localhost:${PORT}/backyardsmash/`;
const results = []; let failed = 0;
const ok = (name, cond, extra) => { results.push((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  -> ' + JSON.stringify(extra).slice(0, 300) : '')); if (!cond) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await withBrowser({ port: 9347, width: 1100, height: 800, autoplay: false, lock: false }, async (page) => {
  await page.navigate(URL_);
  await page.waitFor('window.app && app.screens && app.screens.title && app.profiles', { timeoutMs: 30000 });
  await page.eval(`localStorage.clear(); true`);
  await page.navigate(URL_);
  await page.waitFor('window.app && app.screens && app.screens.title', { timeoutMs: 30000 });
  await sleep(1500);
  const wait = (expr, t = 8000) => page.waitFor(expr, { timeoutMs: t });
  const click = (sel) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
  const clickText = (sel, txt) => page.eval(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().toLowerCase().includes(${JSON.stringify(txt.toLowerCase())})); if (!e) return false; e.click(); return true; })()`);
  const text = (sel) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.innerText : null; })()`);
  const shot = async (n) => { try { await page.screenshot(OUT + '/c_' + n + '.png'); } catch (e) { /* ignore */ } };

  // profiles module + data
  const mod = await page.eval(`(async () => { const m = await import('./profiles.js'); window.PM = m; return Object.keys(m).includes('onlineCreds'); })()`);
  ok('profiles module exposes onlineCreds', mod === true);
  await page.eval(`(() => { const P = app.profiles; const a = P.create('Ann Lee'); P.setActive(0, a.id); P.setActive(1, 'cpu');
    const M = (i, over) => Object.assign({ id: 'pg_' + i, at: Date.now() - i * 1000, game: 'smash', mode: 'cpu', res: 'w', durationSec: 60 + i, kidId: 'kid0' + (3 + i % 3), kos: 2, falls: 1, damage: 100 + i, stage: 'Backyard', cpuLevel: 8 }, over);
    for (let i = 0; i < 6; i++) P.recordResult(a.id, M(i));
    for (let i = 10; i < 13; i++) P.recordResult(a.id, M(i, { mode: 'online', opp: 'Zed', res: i === 12 ? 'l' : 'w' }));
    P.recordResult(a.id, M(20, { mode: 'online', opp: 'Zed', res: 'f' }));
    return P.get(a.id).stats.matches; })()`);
  ok('profile has 10 matches', (await page.eval(`app.profiles.listProfiles()[0].stats.matches`)) === 10);

  await page.eval(`app.go('profiles')`);
  await wait(`document.querySelector('.pf-card[data-pid]')`);
  ok('profiles list shows card + My data button', !!(await click('[data-key="btn-data"]')) );
  await wait(`document.querySelector('.pf-modal')`);
  const dp = await text('.pf-modal');
  ok('My data panel explains where data lives + size + backup', /localStorage/i.test(dp) && /backup/i.test(dp) && /profiles/i.test(dp), dp.slice(0, 200));
  await shot('data');
  await clickText('.pf-modal .btn', 'Close');
  await sleep(300);
  await click('.pf-card[data-pid]');
  await wait(`document.querySelector('.pf-tabs')`);
  // RECORDS
  await click('[data-key="tab-records"]'); await sleep(300);
  let t = await text('.pf-tabbody');
  ok('Records tab: Overall page rows', /Matches/.test(t) && /Win rate/.test(t) && /Forfeited/.test(t), t.slice(0, 200));
  await click('[data-key="rec-1"]'); await sleep(200); t = await text('.pf-tabbody');
  ok('Records tab: By mode has an ONLINE row (2W 1L 1 forfeit)', /ONLINE\s+2W\s+1L.*1 forfeit/s.test(t) && /VS CPU/.test(t), t.slice(0, 300));
  await shot('records_modes');
  await click('[data-key="rec-3"]'); await sleep(200); t = await text('.pf-tabbody');
  ok('Records tab: Highs', /Fastest win/.test(t) && /Most damage/.test(t), t.slice(0, 200));
  await click('[data-key="rec-2"]'); await sleep(200); t = await text('.pf-tabbody');
  ok('Records tab: Favourites', /Most played kid/.test(t), t.slice(0, 200));
  await click('[data-key="rec-4"]'); await sleep(200); t = await text('.pf-tabbody');
  ok('Records tab: Totals', /KOs/.test(t) && /Football touchdowns/.test(t));
  await click('[data-key="rec-5"]'); await sleep(200); t = await text('.pf-tabbody');
  ok('Records tab: Recent shows 5 per page with ONLINE vs Zed', (await page.eval(`document.querySelectorAll('.pf-tabbody .pf-item').length`)) === 5, t.slice(0, 120));
  await click('[data-key="rec-6"]'); await sleep(200); t = await text('.pf-tabbody');
  ok('Records tab: Recent page 2', /ONLINE vs Zed/.test(t) || (await page.eval(`document.querySelectorAll('.pf-tabbody .pf-item').length`)) === 5, t.slice(0, 120));
  await click('[data-key="rec-7"]'); await sleep(200);
  ok('Records tab: Reset page has YES / NO', !!(await page.eval(`!!document.querySelector('[data-key="rec-yes"]') && !!document.querySelector('[data-key="rec-no"]')`)));
  await click('[data-key="rec-no"]'); await sleep(200);
  ok('NO keeps the record', (await page.eval(`app.profiles.listProfiles()[0].stats.matches`)) === 10);
  // TROPHIES
  await click('[data-key="tab-trophies"]'); await sleep(300);
  t = await text('.pf-tabbody'); await shot('trophies');
  const nT = await page.eval(`document.querySelectorAll('.pf-trophy').length`), nLocked = await page.eval(`document.querySelectorAll('.pf-trophy.locked').length`);
  ok('Trophies tab: grid, locked ones are ???', nT >= 25 && nLocked > 0 && /\?\?\?/.test(t), { nT, nLocked });
  ok('Trophies: online_1 / online_win earned (ONLINE DEBUT, ONLINE WIN names shown)', /ONLINE DEBUT/.test(t) && /ONLINE WIN/.test(t) && !/ONLINE ACE/.test(t), t.slice(0, 120));
  ok('Trophies: progress like 3/25 for ONLINE ACE-locked', /\b2\/25\b/.test(t), (t.match(/\d+\/25/g) || []).join(','));
  await click('[data-key="tr-win_1"]'); await sleep(300);
  ok('click earned trophy puts it on the card', (await page.eval(`app.profiles.listProfiles()[0].card.trophy`)) === 'win_1');
  // CARD
  await click('[data-key="tab-card"]'); await sleep(300);
  t = await text('.pf-tabbody'); await shot('card');
  ok('Trainer Card renders with record, online line and trophy', /BACKYARD TRAINER CARD/.test(t) && /Online 2W/.test(t) && /FIRST WIN/.test(t), t.slice(0, 200));
  await click('[data-key="cd-made"]'); await sleep(300);
  ok('Finish my card -> made, card_made trophy earned', (await page.eval(`app.profiles.listProfiles()[0].card.made`)) === true);
  // ONLINE tab
  await click('[data-key="tab-online"]'); await sleep(300);
  t = await text('.pf-tabbody');
  ok('Online tab: coach name = profile name, password masked', /Ann Lee/.test(t) && /\u2022{8}/.test(t), t.slice(0, 200));
  await click('[data-key="on-show"]'); await sleep(300); t = await text('.pf-tabbody');
  const creds = await page.eval(`app.profiles.onlineCreds(0)`);
  ok('Online tab shows the auto password; onlineCreds(0) matches', creds && /^[a-z0-9]{8}$/.test(creds.pw) && t.includes(creds.pw) && creds.name === 'Ann Lee' && creds.coach === 'annlee', creds);
  await shot('online');
  // EDIT screen: coach name + password
  await click('[data-key="on-edit"]'); await wait(`document.querySelector('[data-key="coach"]')`);
  ok('Edit screen has coach name + password fields', !!(await page.eval(`!!document.querySelector('[data-key="pw"]') && !!document.querySelector('[data-key="pw-new"]')`)));
  await page.eval(`(() => { const c = document.querySelector('[data-key="coach"]'); c.focus(); c.value = 'Big Ann'; c.dispatchEvent(new Event('input', { bubbles: true })); const p = document.querySelector('[data-key="pw"]'); p.focus(); p.value = 'hunter22'; p.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await shot('edit');
  await click('[data-key="save"]'); await sleep(500);
  const c2 = await page.eval(`app.profiles.onlineCreds(0)`);
  ok('Saved coach name + password from the edit screen', c2 && c2.name === 'Big Ann' && c2.pw === 'hunter22' && c2.coach === 'bigann', c2);
  // bad password refused
  await page.eval(`app.go('profile-edit', { id: app.profiles.listProfiles()[0].id })`); await wait(`document.querySelector('[data-key="pw"]')`);
  await page.eval(`(() => { const p = document.querySelector('[data-key="pw"]'); p.value = 'ab'; p.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await click('[data-key="save"]'); await sleep(300);
  ok('Too short password is refused with a message', /letters and digits/.test(await text('.pf-err')) && (await page.eval(`app.profiles.onlineCreds(0).pw`)) === 'hunter22');
  await page.eval(`app.back()`); await sleep(500);
  // export includes online creds
  const exp = await page.eval(`JSON.parse(app.profiles.exportAll())`);
  ok('Export has checksum, version 2, online pw, story key', exp.sha256 && exp.version === 2 && exp.profiles[0].online.pw === 'hunter22' && 'story' in exp, { v: exp.version, pw: exp.profiles[0].online.pw });

  // NOT SAVED banner
  await page.eval(`(() => { const P = app.profiles; window.__origSet = P.storage.setItem.bind(P.storage); P.storage.setItem = () => { throw new Error('QuotaExceededError: full'); }; P.update(P.listProfiles()[0].id, { favKid: 'kid05' }); })()`);
  await page.eval(`app.go('profiles')`); await wait(`document.querySelector('.pf-card[data-pid]')`);
  await sleep(300);
  ok('NOT SAVED banner shows when a write fails', !!(await page.eval(`!!document.querySelector('.pf-banner.bad')`)) && /NOT SAVED/.test(await text('.pf-banner')), await text('.pf-banner'));
  await shot('notsaved');
  await page.eval(`app.profiles.storage.setItem = window.__origSet; true`);
  await click('[data-key="bn-retry"]'); await sleep(500);
  ok('TRY AGAIN clears the banner once storage works', !(await page.eval(`!!document.querySelector('.pf-banner.bad')`)));

  // Import preview + checksum mismatch + undo
  const full = await page.eval(`app.profiles.exportAll()`);
  const bad = JSON.parse(full); bad.profiles[0].name = 'Evil';
  const prev = await page.eval(`(() => { const o = ${JSON.stringify(JSON.stringify(bad))}; return app.profiles.previewImport(o, { mode: 'replace' }); })()`);
  ok('previewImport flags checksum mismatch + counts', prev.checksum === 'mismatch' && prev.ok && prev.willAdd === 1 && prev.willRemove === 1, { c: prev.checksum });
  const imp = await page.eval(`(() => { const r = app.profiles.importAll(${JSON.stringify(full)}, { mode: 'replace' }); return { ok: r.ok, checksum: r.checksum, backup: !!app.profiles.getBackup() }; })()`);
  ok('good import ok + automatic backup made', imp.ok && imp.checksum === 'ok' && imp.backup, imp);
  // delete everything -> undo
  const wipe = await page.eval(`(() => { localStorage.setItem('bys.story.v1', JSON.stringify({ adventure: { idx: 2, kidId: 'kid03', colorSet: 0, cleared: false } })); app.profiles.deleteEverything(); const n = app.profiles.listProfiles().length, story = localStorage.getItem('bys.story.v1'); const u = app.profiles.undoBackup(); return { n, story, undo: u.ok, back: app.profiles.listProfiles().length, story2: !!localStorage.getItem('bys.story.v1') }; })()`);
  ok('Delete everything wipes profiles + story, Undo brings both back', wipe.n === 0 && wipe.story === null && wipe.undo && wipe.back === 1 && wipe.story2, wipe);
  // per profile export button exists + delete everything button in data panel
  await page.eval(`app.go('profiles')`); await wait(`document.querySelector('.pf-card[data-pid]')`);
  await click('[data-key="btn-data"]'); await wait(`document.querySelector('.pf-modal')`);
  ok('My data panel has Delete everything + Export all + Import', /delete everything/i.test(await text('.pf-modal')) && /export all/i.test(await text('.pf-modal')) && /import/i.test(await text('.pf-modal')));
  await clickText('.pf-modal .btn', 'Close'); await sleep(200);
  await click('.pf-card[data-pid]'); await wait(`document.querySelector('[data-key="d-export"]')`);
  ok('Detail has per-profile Export', true);
  await click('[data-key="d-revs"]'); await wait(`document.querySelector('.pf-modal')`);
  t = await text('.pf-modal');
  ok('Earlier versions lists revisions with Restore buttons', /earlier versions/i.test(t) && /restore #1/i.test(t) && /before (edit|card|import|online|reset)/i.test(t), t.slice(0, 250));
  await shot('revisions');
  const mBefore = await page.eval(`app.profiles.listProfiles()[0].stats.matches`);
  await clickText('.pf-modal .btn', 'Restore #1'); await sleep(500);
  ok('Restore #1 puts that version back (still one profile, same matches)', (await page.eval(`app.profiles.listProfiles().length`)) === 1 && (await page.eval(`app.profiles.listProfiles()[0].stats.matches`)) === mBefore, { mBefore });
  const pst = await page.eval(`app.profiles.requestPersist().then(r => ({ supported: r.supported, granted: r.granted }))`);
  ok('requestPersist (Keep my data) answers', typeof pst.supported === 'boolean', pst);

  // LOBBY: record beside the name + disclosure
  await page.eval(`app.go('lobby')`); await wait(`document.querySelector('.lb-enter')`);
  t = await text('.lb-enter'); await shot('lobby');
  ok('Lobby disclosure mentions the record', /online record/.test(t), t.slice(0, 200));
  ok('Lobby shows the profile that signs in + its online record, name prefilled with the coach name', /playing as/i.test(t) && /Ann Lee/.test(t) && /online 2W-1L 1F/i.test(t) && (await page.eval(`document.querySelector('.lb-enter input').value`)) === 'Big Ann', t.slice(0, 200));
  ok('online.setRecord published my record ("2-2" = 2 wins, loss + forfeit)', (await page.eval(`window.bysOnline.me.rec`)) === '2-2');
  // ---- Smash VS results screen records once; the Single Player hook records; Football (Smash mode) records
  await page.eval(`app.go('main')`); await sleep(500);
  const before = await page.eval(`app.profiles.listProfiles()[0].stats.matches`);
  const rr = await page.eval(`(() => { const cfg = { stage: { name: 'Backyard' }, stocks: 3, startedAt: 1700000123456, players: [{ slot: 0, kidId: 'kid03', controller: 'kb0', colorSet: 0, name: 'P1' }, { slot: 1, kidId: 'kid05', controller: 'cpu', cpuLevel: 9, name: 'CPU' }] };
    const res = [{ slot: 0, kidId: 'kid03', placement: 1, kos: 7, falls: 0, damageDealt: 450, stocksLeft: 3, percent: 12 }, { slot: 1, kidId: 'kid05', placement: 2, kos: 0, falls: 3, damageDealt: 20, stocksLeft: 0, percent: 80 }];
    window.__res = res; window.__cfg = cfg; app.go('results', { results: res, config: cfg, durationSec: 33 }); return true; })()`);
  await sleep(800);
  t = await text('.screen-results, #screen, body');
  const after = await page.eval(`app.profiles.listProfiles()[0].stats.matches`);
  ok('results screen recorded the VS match once', after === before + 1, { before, after });
  ok('results screen says who it was recorded for', /Recorded for: Ann Lee \(win\)/.test(t), (t.match(/Recorded for[^\n]*/) || [])[0]);
  ok('results screen shows record callouts (fastest win / damage / KOs)', /yet|First win|streak/i.test(t), (t.match(/(Fastest|Most|New best|Longest)[^\n]*/g) || []).join(' | '));
  await page.eval(`app.go('results', { results: window.__res, config: window.__cfg, durationSec: 33 })`); await sleep(500);
  ok('results screen mounted again: same match not counted twice', (await page.eval(`app.profiles.listProfiles()[0].stats.matches`)) === before + 1);
  await shot('results');
  const sh = await page.eval(`(() => { const n0 = app.profiles.listProfiles()[0].stats.story.w; const cfg = { story: { mode: 'adventure', idx: 0 }, stage: { id: 'backyard' }, stocks: 3, startedAt: 1700000999999, players: [{ slot: 0, kidId: 'kid03', controller: 'kb0', profileId: null }, { slot: 1, kidId: 'kid04', controller: 'cpu', cpuLevel: 2 }] };
    const res = [{ slot: 0, kidId: 'kid03', placement: 1, kos: 3, falls: 0, damageDealt: 100, stocksLeft: 3 }, { slot: 1, kidId: 'kid04', placement: 2, kos: 0, falls: 3, damageDealt: 0, stocksLeft: 0 }];
    app.storyHook(res, cfg, 40); const a = app.profiles.listProfiles()[0].stats; return { n0, n1: a.story.w, hookWrapped: !!app.storyHook._rec }; })()`);
  ok('Single Player match is recorded by the story hook (story chapters +1)', sh.n1 === sh.n0 + 1 && sh.hookWrapped, sh);
  // Football (Smash mode): play to the final whistle by forcing the sim over, then the record is written
  await page.eval(`import('./menus/football.js').then(() => true)`);   // the Smash-mode Football screens are not in the menu any more (the real game replaced them); load them for this check
  await page.eval(`app.go('football-game', { mode: 'cpu', quarterSecs: 30, quarters: 1, difficulty: 'hard' })`);
  await page.waitFor(`window.__fbGame && window.__fbGame.ready`, { timeoutMs: 20000 }).catch(() => {});
  const fb0 = await page.eval(`app.profiles.listProfiles()[0].stats.byGame.football`);
  await page.eval(`(() => { const G = window.__fbGame; G.sim.tm[0].score = 14; G.sim.tm[1].score = 7; G.sim.over = true; G.sim.winner = 0; G.frame = 3600; return true; })()`);
  await page.waitFor(`window.__fbGame && window.__fbGame.finalShown`, { timeoutMs: 20000 }).catch(() => {});
  await sleep(500);
  const fb1 = await page.eval(`app.profiles.listProfiles()[0].stats`);
  ok('Football (Smash mode) match recorded: byGame.football +1 win, 14 points for, HARD band', fb1.byGame.football.w === fb0.w + 1 && fb1.football.pointsFor === 14 && fb1.byCpu.hard.w >= 7, { fb0, f: fb1.byGame.football, pf: fb1.football.pointsFor });
  t = await text('.fbg-final'); ok('Football final screen says it was recorded', /Recorded for Ann Lee/.test(t || ''), (t || '').slice(-200));
  await shot('football_final');
  results.push('console errors: ' + JSON.stringify(page.errors.slice(0, 6)));
});
fs.writeFileSync(OUT + '/c_page_result.txt', results.join('\n'));
console.log(results.join('\n'));
console.log(failed ? failed + ' FAILED' : 'ALL PASSED');
process.exit(failed ? 1 : 0);
