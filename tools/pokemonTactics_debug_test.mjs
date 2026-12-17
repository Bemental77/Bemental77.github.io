// tools/pokemonTactics_debug_test.mjs -- THE DEBUG REPORT (pokemonTactics/js/debug_report.js + debug_ui.js) and its Node replay
// (tools/pokemonTactics_debug_replay.mjs).
//
//   node tools/pokemonTactics_debug_test.mjs                                          Node: the report's rings and fields, and the replay tool on
//                                                                                     reports of a quick battle, a world-map battle and a STORY battle
//   TACTICS_BROWSER=1 TACTICS_PORT=55200 TACTICS_CDP=55700 node tools/pokemonTactics_debug_test.mjs
//                                                                                     + the page (headless, muted, one browser at a time): the button
//                                                                                     in the Controls panel, the PC fullscreen overlay's and the
//                                                                                     sideways fullscreen corner's, the DOWNLOADED
//                                                                                     file parses, holds every field, and the replay tool reproduces it
//
// Node arms:
//   rings     createDebugLog: faults keep message + stack and are counted by where; console lines keep an Error's stack; a mouse's moves are counted,
//             not listed; the rings are bounded; the frame statistics (fps, p95, long frames, clamped frames)
//   fields    buildDebugReport keeps REPORT_FIELDS in order, null for a missing part; plain() survives cycles / typed arrays / functions; missingFields
//   quick     a quick battle played a few turns -> report -> JSON text -> parse -> replay: REPRODUCED (sim hash, replay hash, command count, turn / phase,
//             every unit); a dropped command and an edited HP are NOT reproduced; --upto N gives the state after N commands
//   world     a campaign battle reached on the world map (?story=0) -> the same
//   story     a STORY battle (Ultra Violet's opening: the rival's battle, story beats on, as the page runs by default) -> the same
//   cli       the tool run as a program on a written report: exit 0 + REPRODUCED; exit 2 on a report with no battle
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { makeCounter, tmod, root, J, sleep, startServer, stopServer, reapLeaks, BASE, CDP0 } from './pokemonTactics_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
import { buildPageGame, replayReport } from './pokemonTactics_debug_replay.mjs';
import { makeDriver, UV_PATH } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('pokemonTactics debug report');
const D = await tmod('debug_report.js');
const { GAME_VERSION } = await tmod('version.js');
const { RULES_VERSION, GENRE_RULES, RULE_FEATURES } = await tmod('sim.js');
const { SAVE_SCHEMA } = await tmod('progress.js');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'tactics-debug-'));

/* ---------------------------------------------------------------- rings */
{
  let t = 0;
  const log = D.createDebugLog({ now: () => t });
  const e = new Error('boom'); t = 10; log.fault('tick', e); t = 11; log.fault('draw', 'a string'); log.fault('tick', new TypeError('x is undefined'));
  const s = log.snapshot();
  c.eq([s.faults.total, s.faults.byWhere], [3, { tick: 2, draw: 1 }], 'rings: faults counted, by where');
  c.ok(s.faults.first && s.faults.first.message === 'boom' && /Error: boom/.test(s.faults.first.stack) && s.faults.first.t === 10, 'rings: the first fault keeps its message, stack and time', J(s.faults.first));
  c.eq(s.faults.last[1], { t: 11, where: 'draw', message: 'a string', stack: null }, 'rings: a thrown non-Error keeps its text (no stack)');
  log.consoleLine('error', ['[tactics] a frame failed (tick)', new RangeError('bad')]); log.consoleLine('warn', ['note', { a: 1 }]);
  const cl = log.snapshot().console.last;
  c.ok(cl[0].level === 'error' && /RangeError: bad/.test(cl[0].text) && /RangeError: bad/.test(cl[0].stack || ''), 'rings: console.error keeps an Error argument\'s stack', J(cl[0]));
  c.eq([cl[1].level, cl[1].text, cl[1].stack], ['warn', 'note {"a":1}', null], 'rings: console.warn, an object argument as JSON');
  log.input('press', 'a', 'battle/map'); log.input('move', '1,2', 'battle/map'); log.input('move', '3,4', 'battle/map'); log.input('click', '5,6', 'ow', true);
  const inp = log.snapshot().input;
  c.eq([inp.total, inp.byKind, inp.last.map((x) => x.k)], [2, { press: 1, move: 2, click: 1 }, ['press', 'click']], 'rings: a mouse\'s moves are counted, not listed');
  for (let i = 0; i < D.INPUT_MAX + 25; i++) log.input('press', 'b' + i, 'x');
  const inp2 = log.snapshot().input;
  c.eq([inp2.last.length, inp2.last[inp2.last.length - 1].v, inp2.total], [D.INPUT_MAX, 'b' + (D.INPUT_MAX + 24), D.INPUT_MAX + 27], 'rings: the input ring holds the last ' + D.INPUT_MAX + ', newest last');
  for (let i = 0; i < D.FRAME_MAX + 10; i++) { t += 16.7; log.frame(t, i === 5 ? 120 : 16.7, i === 7 ? 8 : 1, i === 9 ? 30 : 2); }
  const fr = log.snapshot().frames;
  c.eq([fr.count, fr.longOver50ms, fr.clampedFrames, fr.maxDtMs, fr.maxWorkMs, fr.recent.n], [D.FRAME_MAX + 10, 1, 1, 120, 30, D.FRAME_MAX], 'rings: frames counted; a long frame, a clamped frame, the max interval and work');
  c.ok(fr.recent.fps > 59 && fr.recent.fps < 61 && fr.recent.p50Ms === 16.7, 'rings: the recent frames read ~60 fps, p50 16.7 ms', J([fr.recent.fps, fr.recent.p50Ms]));
}

/* ---------------------------------------------------------------- fields */
{
  const r = D.buildDebugReport({ at: Date.UTC(2026, 11, 16, 1, 2, 3), game: { version: 'x' } });
  c.eq(Object.keys(r), D.REPORT_FIELDS, 'fields: a report has every REPORT_FIELDS key, in order');
  c.eq([r.kind, r.v, r.at, r.scene, r.site], [D.REPORT_KIND, D.REPORT_V, '2026-12-16T01:02:03.000Z', null, null], 'fields: kind, v, ISO time; a missing part is null');
  c.eq(D.reportFileName(Date.UTC(2026, 11, 16, 1, 2, 3)), 'pokemon-tactics-debug-2026-12-16T01-02-03Z.json', 'fields: the file name (UTC, no colons)');
  const cyc = { a: 1, u8: new Uint8Array(4), f: () => 1 }; cyc.self = cyc;
  c.eq(D.plain(cyc), { a: 1, u8: '[Uint8Array 4]', self: '[cycle]' }, 'fields: plain() survives a cycle, a typed array, a function');
  const shared = [{ t: 'end' }];
  c.eq(D.plain({ commands: shared, record: { commands: shared } }), { commands: [{ t: 'end' }], record: { commands: [{ t: 'end' }] } }, 'fields: plain() copies an object reached twice side by side (the battle\'s command list), not "[cycle]"');
  c.ok(D.safe(() => { throw new Error('nope'); }).error === 'nope' && D.safe(() => undefined, 5) === 5, 'fields: safe() turns a throw into { error }');
  c.ok(D.missingFields({ kind: D.REPORT_KIND }).includes('game') && D.missingFields({ kind: D.REPORT_KIND }).includes('game.version'), 'fields: missingFields names the missing keys');
}

/* ---------------------------------------------------------------- reports made the way the page makes them (boot.js collectDebug's battle parts) */
function reportOf(G, camp, { story = true } = {}) {
  const st = G.C.stage(camp);
  const model = st ? st.model : null, T = st ? st.game.tactics : G.quick.tactics;
  return D.buildDebugReport({
    at: Date.UTC(2026, 11, 16, 12, 0, 0),
    game: { version: GAME_VERSION, rulesVersion: RULES_VERSION, genreRules: GENRE_RULES, features: RULE_FEATURES.slice(), saveSchema: SAVE_SCHEMA, story },
    scene: D.sceneOf({ camp, C: G.C, model, T }),
    battle: D.battleOf({ camp, C: G.C, model, T, game: st ? st.game : G.quick }),
    save: { schema: SAVE_SCHEMA, now: D.safe(() => G.C.saveRecord(camp), null) },
  });
}
const viaText = (r) => JSON.parse(JSON.stringify(r, null, 1));   // what the downloaded file is
function replayArm(tag, G, report, { story = true } = {}) {
  const r0 = viaText(report);
  c.eq(D.missingFields(r0), [], tag + ': the report holds every field');
  c.ok(r0.battle && r0.battle.mode && r0.battle.commandCount > 0 && r0.battle.commands.length === r0.battle.commandCount, tag + ': the report holds the battle: seed + ' + (r0.battle && r0.battle.commandCount) + ' commands', J(r0.battle && [r0.battle.mode, r0.battle.seed, r0.battle.commandCount]));
  c.ok(r0.battle.simHash && r0.battle.simHash === r0.battle.replayHash, tag + ': the live sim hash equals sim.replay\'s of the same log (in the report)', J([r0.battle.simHash, r0.battle.replayHash]));
  const r = replayReport(r0, { G });
  c.ok(r.ok, tag + ': the replay tool REPRODUCES the battle (' + r.checks.map((x) => x.name.split(' (')[0] + ' ' + (x.ok ? 'same' : 'DIFFERS')).join('; ') + ')', J({ error: r.error, bad: r.checks.filter((x) => !x.ok) }).slice(0, 600));
  c.ok(r.checks.length >= 4, tag + ': ... over at least 4 checks (hash, replay hash, count, turn/phase, units)', J(r.checks.map((x) => x.name)));
  c.eq(r.warnings, [], tag + ': no warnings (same version, rules, features)');
  // a dropped command is not the same battle
  const cut = viaText(report); cut.battle.commands = cut.battle.commands.slice(0, -1); if (cut.battle.record && Array.isArray(cut.battle.record.commands)) cut.battle.record.commands = cut.battle.record.commands.slice(0, -1);
  const rc = replayReport(cut, { G });
  c.ok(!rc.ok, tag + ': a report with its last command dropped is NOT reproduced', J(rc.checks.filter((x) => !x.ok).map((x) => x.name)));
  // an edited HP in what the report saw is not the same battle
  const hp = viaText(report); const u = hp.scene.stage.sim.units.find((x) => x.alive); u.hp = Math.max(0, u.hp - 1);
  const rh = replayReport(hp, { G });
  c.ok(!rh.ok && rh.checks.some((x) => !x.ok && /every unit/.test(x.name)), tag + ': a report whose unit HP was edited is NOT reproduced (the unit check differs)', J(rh.checks.map((x) => [x.name, x.ok])));
  // --upto: the state after the first N commands (a step toward a fault)
  const n = Math.max(1, Math.floor(r0.battle.commands.length / 2));
  const ru = replayReport(r0, { G, upto: n });
  c.ok(ru.upto && ru.upto.n === n && /^[0-9a-f]+$/.test(String(ru.upto.hash)) && J(ru.upto.next) === J(r0.battle.commands[n]), tag + ': --upto ' + n + ' gives the state after ' + n + ' commands and the next command', J(ru.upto && [ru.upto.n, ru.upto.hash, ru.upto.next]));
  return r;
}
/** play a battle on the stage with the scripted player until it has at least `want` commands (or ends); never past the battle */
function playSome(G, camp, want, max = 200000) {
  const st = G.C.stage(camp), p = makePlayer(st.game), T = st.game.tactics;
  const live = () => camp.scene === 'battle' || camp.scene === 'quick';
  for (let i = 0; i < max && live() && T.commands(camp.inner).length < want; i++) {
    const k = p.next(camp.inner); if (k === null) break;
    camp = k === 'tick' ? G.C.tick(camp).model : G.C.press(camp, k).model;
  }
  // let what is playing finish showing (the report is taken with the battle idle, as a player presses the button)
  for (let i = 0; i < 2000 && live() && T.busy && T.busy(camp.inner); i++) camp = G.C.tick(camp).model;
  return camp;
}

const t0 = Date.now();
const built = buildPageGame({ story: true });
const G = built.G;
console.log('  (built the page\'s game in ' + (Date.now() - t0) + ' ms)');

/* ---------------------------------------------------------------- quick */
let quickReport = null;
{
  let m = G.C.init({ seed: 11 });
  for (let i = 0; i < 12 && G.C.titleRows(m)[m.cur].id !== 'quick'; i++) m = G.C.press(m, 'down').model;
  m = G.C.press(m, 'a').model;
  c.eq(m.scene, 'quick', 'quick: QUICK BATTLE is running');
  m = playSome(G, m, 14);
  quickReport = reportOf(G, m);
  c.eq(quickReport.battle.mode, 'quick', 'quick: the report says a quick battle');
  replayArm('quick', G, quickReport);
}

/* ---------------------------------------------------------------- world (?story=0: the world map) */
{
  const G0 = buildPageGame({ story: false }).G, C = G0.C;
  let m = C.init({ seed: 3 }); m = C.press(m, 'a').model; if (m.scene === 'zone') m = C.press(m, 'a').model; if (m.scene === 'fmode') m = C.press(m, 'a').model;
  m = C.press(C.press(m, 'a').model, 'a').model;
  const s0id = G0.story.stages[0].id, n = G0.region.nodes.find((x) => x.id === s0id || (x.stages || []).includes(s0id));   // (merge) stage 0 is New Bark's friend battle: its node is 'newbark'
  if (m.scene === 'world' && n) { m = C.pointer(m, { kind: 'click', x: n.cx, y: n.cy }).model; for (let i = 0; i < 400 && m.scene === 'world' && m.walk; i++) m = C.tick(m).model; }
  for (let i = 0; i < 4 && m.scene !== 'deploy'; i++) m = C.press(m, 'a').model; for (let g = 0; g < 20 && m.scene === 'deploy' && m.cur !== m.run.roster.length; g++) m = C.press(m, 'right').model; m = C.press(m, 'a').model;
  c.eq(m.scene, 'battle', 'world: a campaign battle (stage 1) is running');
  if (m.scene === 'battle') {
    m = playSome(G0, m, 4);
    c.eq(m.scene, 'battle', 'world: the battle is still running after ' + G0.C.stage(m).game.tactics.commands(m.inner).length + ' commands');
    const rep = reportOf(G0, m, { story: false });
    c.eq([rep.battle.mode, rep.battle.record && rep.battle.record.stageId], ['campaign', G0.story.stages[0].id], 'world: the report says a campaign battle, its stage by id');
    c.ok(rep.battle.run && rep.battle.run.roster && rep.battle.run.roster.length > 0, 'world: the report holds the run (the save as stored)');
    c.ok(rep.save && rep.save.now && rep.save.now.record && rep.save.now.record.battle && J(rep.save.now.record.battle.commands) === J(rep.battle.commands), 'world: the save record in the report holds the same battle');
    const r = replayArm('world', G0, rep, { story: false });
    c.ok(r.campaign && r.campaign.stageId === G0.story.stages[0].id, 'world: the replay put the same stage on', J(r.campaign));
    fs.writeFileSync(path.join(scratch, 'world.json'), JSON.stringify(rep, null, 1));
    // the battle played to its end: the report taken on the screen after it (a player who saw a glitch at the end) still holds and replays it
    const end = playSome(G0, m, 1e9);
    c.ok(end.scene !== 'battle', 'world: the battle was played to its end (now ' + end.scene + ')');
    const repEnd = reportOf(G0, end, { story: false });
    c.ok(repEnd.battle.mode === 'campaign' && repEnd.battle.over, 'world: the report after the battle still holds it (over: ' + J(repEnd.battle.over) + ')', J(repEnd.battle.mode));
    if (repEnd.battle.mode) replayArm('world (after the battle)', G0, repEnd, { story: false });
  }
}

/* ---------------------------------------------------------------- story (Ultra Violet's opening: the rival's battle, as the page runs it) */
if (!fs.existsSync(UV_PATH)) console.log('  (story arm skipped: no Ultra Violet ROM at ' + UV_PATH + ')');
else {
  const d = makeDriver(G, 7, 'kanto-uv');
  d.newGame();
  d.go(10, 2); d.idle(); d.go(8, 5); d.face('up'); d.press('a'); d.scene();
  d.go(4, 8); d.step('down'); d.go(12, 1); d.scene();
  const o = d.c.ow && d.c.ow.objs.find((q) => q.id === 7);
  if (o) { d.go(o.x, o.y + 1); d.face('up'); d.press('a'); let k = 0; d.scene((ch) => (ch.kind === 'yesno' ? (k++ === 0 ? 0 : 1) : ch.cur)); }
  d.go(6, 8); d.scene();
  c.eq(d.c.scene, 'deploy', 'story: the rival stops you (PREPARATIONS of the story battle)');
  if (d.c.scene === 'deploy') {
    for (let g = 0; g < 20 && d.c.cur !== d.c.run.roster.length; g++) d.press('right');
    d.press('a');
    c.eq(d.c.scene, 'battle', 'story: the rival\'s battle is running');
    const m = playSome(G, d.c, 8);
    const rep = reportOf(G, m, { story: true });
    c.eq([rep.battle.mode, rep.scene.campaign.region], ['campaign', 'kanto-uv'], 'story: the report says a campaign battle in kanto-uv');
    replayArm('story', G, rep);
    fs.writeFileSync(path.join(scratch, 'story.json'), JSON.stringify(rep, null, 1));
  }
}

/* ---------------------------------------------------------------- cli */
{
  const file = path.join(scratch, 'quick.json');
  fs.writeFileSync(file, JSON.stringify(quickReport, null, 1));
  const run = (f) => spawnSync(process.execPath, [path.join(root, 'tools', 'pokemonTactics_debug_replay.mjs'), f], { encoding: 'utf8', cwd: root });
  const ok = run(file);
  c.ok(ok.status === 0 && /REPRODUCED\s*$/.test(ok.stdout.trim()), 'cli: the tool on a quick-battle report: exit 0, REPRODUCED', ok.stdout.slice(-400) + ok.stderr.slice(-400));
  const none = viaText(quickReport); none.battle = { mode: null }; const f2 = path.join(scratch, 'none.json'); fs.writeFileSync(f2, JSON.stringify(none));
  const nb = run(f2);
  c.ok(nb.status === 2 && /NOT REPLAYED/.test(nb.stdout), 'cli: a report with no battle: exit 2, NOT REPLAYED', nb.stdout.slice(-300));
}

/* ---------------------------------------------------------------- the page */
// desktop (1280x800, the story on as the page runs by default): Ultra Violet's opening is recorded in Node up to the rival's battle and a few of its
// commands, replayed on the page through the test hook (the clock paused, as tools/pokemonTactics_story_phone_test.mjs does), then real keys, a
// window error, a rejected promise and a console.warn; the Controls panel's Debug report button is CLICKED with the mouse; the file it DOWNLOADS is
// read from the download folder, parsed, checked field by field, and its battle replayed in Node. Then the landscape fullscreen corner button.
if (process.env.TACTICS_BROWSER && !fs.existsSync(UV_PATH)) console.log('  (page arm skipped: it plays the Ultra Violet opening; no ROM at ' + UV_PATH + ')');
else if (process.env.TACTICS_BROWSER) {
  const { withBrowser } = await import('./headless_cdp.mjs');
  // the recording
  const d = makeDriver(G, 7, 'kanto-uv');
  d.rec = [];
  d.newGame();
  d.go(10, 2); d.idle(); d.go(8, 5); d.face('up'); d.press('a'); d.scene();
  d.go(4, 8); d.step('down'); d.go(12, 1); d.scene();
  const o = d.c.ow.objs.find((q) => q.id === 7); d.go(o.x, o.y + 1); d.face('up'); d.press('a'); let k = 0; d.scene((ch) => (ch.kind === 'yesno' ? (k++ === 0 ? 0 : 1) : ch.cur));
  d.go(6, 8); d.scene();
  for (let g = 0; g < 20 && d.c.scene === 'deploy' && d.c.cur !== d.c.run.roster.length; g++) d.press('right');
  d.press('a');
  { const st = G.C.stage(d.c), p = makePlayer(st.game), T = st.game.tactics;
    for (let i = 0; i < 200000 && d.c.scene === 'battle' && T.commands(d.c.inner).length < 6; i++) { const key = p.next(d.c.inner); if (key === null) break; if (key === 'tick') d.tick(); else d.press(key); }
    for (let i = 0; i < 3000 && d.c.scene === 'battle' && T.busy(d.c.inner); i++) d.tick(); }
  const nodeCmds = G.C.stage(d.c).game.tactics.commands(d.c.inner), nodeHash = G.C.stage(d.c).game.tactics.hash(d.c.inner);
  c.ok(d.c.scene === 'battle' && nodeCmds.length >= 6, 'page (Node recording): the rival\'s battle with ' + nodeCmds.length + ' commands, ' + d.rec.length + ' recorded actions', d.c.scene);
  const romTitle = (() => { const b = fs.readFileSync(path.join(root, 'gba', 'gbaWasm', 'roms', 'Pokemon SoulGold (v1.1.1).gba')); return b.subarray(0, 0x40).toString('base64'); })();   // the ROM's first bytes, to prove none are in the file
  const dl = path.join(scratch, 'downloads'); fs.mkdirSync(dl, { recursive: true });
  const H = 'window.__tacticsHub';
  let srv = null;
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 1280, height: 800 }, async (page) => {
      const ev = (x) => page.eval(x);
      const boot = async () => { await page.navigate(BASE + '/pokemonTactics/?seed=7'); const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 }); c.eq(st, 'ready', 'page: the page boots', await ev(`${H}.error`)); await sleep(300); };
      await boot(); await ev("localStorage.clear(); localStorage.setItem('tactics.anim', 'map')"); await boot();
      c.eq(await ev(`[document.getElementById('debugBtn').textContent, !!document.getElementById('debugBtn').closest('#controlsDialog'), getComputedStyle(document.getElementById('debugFull')).display, getComputedStyle(document.getElementById('debugPc')).display]`), ['Debug report', true, 'none', 'none'],
        'page: "Debug report" is in the Controls panel; the corner button and the PC overlay\'s are hidden outside fullscreen');
      await ev(`${H}.pause(true)`);
      await ev(`${H}.press('a')`); await ev(`${H}.press('down')`);
      c.eq(await page.waitFor(`${H}.uv && ${H}.uv.state !== 'loading' && ${H}.uv.state`, { timeoutMs: 180000 }), 'ready', 'page: Ultra Violet is ready');
      const rec = d.rec.slice(2);
      for (let i = 0; i < rec.length; i += 400) await ev(`(() => { const H = ${H}; for (const [k, v] of ${JSON.stringify(rec.slice(i, i + 400))}) { if (k === 'p') H.press(v); else H.tick(v); } return 1; })()`);
      await ev(`${H}.tick(0)`);
      const live = await ev(`(() => { const c = ${H}.campaign(); return { scene: c.scene, n: ${H}.commands().length, hash: ${H}.hash() }; })()`);
      c.eq(live, { scene: 'battle', n: nodeCmds.length, hash: nodeHash }, 'page: the replayed recording is the same rival battle as Node (scene, command count, sim hash)');
      await ev(`${H}.pause(false)`);
      // real input, and three faults of the kinds the report captures
      await ev(`document.getElementById('hub').focus()`);
      for (const [kk, code, vk] of [['ArrowRight', 'ArrowRight', 39], ['ArrowLeft', 'ArrowLeft', 37], ['ArrowDown', 'ArrowDown', 40], ['ArrowUp', 'ArrowUp', 38]]) { await page.press(kk, code, vk); await sleep(120); }
      await ev(`setTimeout(() => { throw new Error('dbgtest-window'); }, 0); Promise.reject(new Error('dbgtest-rejection')); console.warn('dbgtest-warn', { n: 1 }); 1`);
      await sleep(700);
      try { await page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl, eventsEnabled: true }); } catch (_e) { await page.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dl }); }
      const centre = async (id) => ev(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; })()`);
      let q = await centre('controlsBtn'); await page.click(q.x, q.y);
      await page.waitFor(`!document.getElementById('controlsDialog').hidden`, { timeoutMs: 5000 });
      q = await centre('debugBtn');
      c.ok(q.w >= 44 && q.h >= 44, 'page: the Debug report button is a 44 px target', J(q));
      const before = fs.readdirSync(dl);
      await page.click(q.x, q.y);
      await page.waitFor(`${H}.debugReport && ${H}.debugReport.name`, { timeoutMs: 10000 });
      const info = await ev(`(() => { const r = ${H}.debugReport; return { name: r.name, bytes: r.bytes, saved: r.saved, overlay: !!r.overlay }; })()`);
      let file = null;
      for (let i = 0; i < 60 && !file; i++) { const f = fs.readdirSync(dl).filter((x) => !before.includes(x) && x.endsWith('.json')); if (f.length) file = path.join(dl, f[0]); else await sleep(250); }
      c.ok(!!file && path.basename(file) === info.name, 'page: the click DOWNLOADED the file ' + info.name, J({ info, dir: fs.readdirSync(dl) }));
      c.ok(info.saved && info.overlay && await ev(`!!document.getElementById('debugReportOverlay')`), 'page: the report window (Copy / Save / Close) is open over the game');
      c.ok(/^\{/.test(await ev(`document.querySelector('#debugReportOverlay textarea').value`)), 'page: the window holds the report text to copy');
      const tk0 = await ev(`${H}.campaign().tick`); await sleep(500); const tk1 = await ev(`${H}.campaign().tick`);
      c.eq(tk1, tk0, 'page: the game is paused while the report window is open');
      if (file) {
        const text = fs.readFileSync(file, 'utf8');
        let R = null; try { R = JSON.parse(text); } catch (e) { c.ok(false, 'page: the file parses as JSON', e.message); }
        if (R) {
          c.eq(D.missingFields(R), [], 'page file: every field is there (' + D.REPORT_FIELDS.join(', ') + ')');
          c.eq(Object.keys(R), D.REPORT_FIELDS, 'page file: the fields in order');
          c.eq([R.game.version, R.game.rulesVersion, R.game.genreRules, R.game.features, R.game.saveSchema, R.game.story], [GAME_VERSION, RULES_VERSION, GENRE_RULES, RULE_FEATURES, SAVE_SCHEMA, true], 'page file: GAME_VERSION, RULES_VERSION, GENRE_RULES, the rule features, the save schema, story on');
          c.ok(/HeadlessChrome/.test(R.device.ua) && R.device.dpr === 1 && R.device.viewport.innerW === 1280 && R.device.viewport.innerH === 800 && R.device.screen && typeof R.device.coarse === 'boolean', 'page file: the device (UA, pixel ratio, viewport, screen, pointer)', J(R.device).slice(0, 300));
          c.eq(R.page.fullscreen, { wanted: false, real: false, element: null }, 'page file: fullscreen (not)');
          c.ok(Math.abs(R.atMs - Date.now()) < 120000 && R.at === new Date(R.atMs).toISOString(), 'page file: the timestamp', R.at);
          c.eq([R.scene.campaign.scene, R.scene.campaign.region, R.scene.stage && R.scene.stage.sim && R.scene.stage.sim.units.length > 0], ['battle', 'kanto-uv', true], 'page file: the scene (the campaign battle in kanto-uv, its units)');
          c.eq([R.battle.mode, R.battle.commandCount, R.battle.simHash, R.battle.simHash === R.battle.replayHash], ['campaign', nodeCmds.length, nodeHash, true], 'page file: the battle: campaign, its command log, the sim hash (= sim.replay\'s)');
          c.ok(R.battle.record && R.battle.record.seed === R.battle.seed && R.battle.run && R.battle.run.story, 'page file: the battle record + the run (with its story) to rebuild it', J(R.battle.record && R.battle.record.seed));
          c.ok(R.save.keys && typeof R.save.keys['tactics.campaign.v1'] === 'string' && JSON.parse(R.save.keys['tactics.campaign.v1']).v === SAVE_SCHEMA, 'page file: the save as the game stores it (tactics.campaign.v1, schema ' + SAVE_SCHEMA + ')', J(Object.keys(R.save.keys || {})));
          const fw = R.errors.faults.last.find((f) => /dbgtest-window/.test(f.message)), fr = R.errors.faults.last.find((f) => /dbgtest-rejection/.test(f.message));
          c.ok(fw && fw.where === 'window' && /dbgtest-window/.test(fw.stack || ''), 'page file: a window error, with its stack', J(R.errors.faults));
          c.ok(fr && fr.where === 'rejection' && /dbgtest-rejection/.test(fr.stack || ''), 'page file: a rejected promise, with its stack');
          c.ok(R.errors.console.last.some((l) => l.level === 'warn' && /dbgtest-warn \{"n":1\}/.test(l.text)), 'page file: the console.warn line', J(R.errors.console.last));
          const realKeys = R.input.last.filter((x) => x.real && x.k === 'press').map((x) => x.v);
          c.ok(['right', 'left', 'down', 'up'].every((x) => realKeys.includes(x)) && R.input.last.some((x) => !x.real), 'page file: the recent input (the four real arrow presses, and the hook\'s presses marked not real), with the scene each met', J(R.input.last.slice(-6)));
          c.ok(R.audio && 'ready' in R.audio && 'state' in R.audio, 'page file: the audio state', J(R.audio).slice(0, 200));
          c.ok(R.timing.count > 10 && R.timing.recent.n > 10 && R.timing.recent.fps > 1 && Array.isArray(R.timing.recent.dtMs) && R.timing.gbaFps === 59.7275, 'page file: the frame timing (frames, fps, intervals)', J({ count: R.timing.count, fps: R.timing.recent.fps, p95: R.timing.recent.p95Ms }));
          c.ok(R.site && /lib\/debugreport\.js/.test(R.site.library) && R.site.text.length > 200, 'page file: the site library\'s report text', J(R.site && R.site.library));
          c.ok(R.rom && R.rom.soulgold && /^[0-9a-f]{64}$/.test(R.rom.soulgold.sha256) && !text.includes(romTitle) && text.length < 3e6, 'page file: no ROM bytes (the SHA-256 only; ' + text.length + ' bytes)', J(R.rom));
          fs.writeFileSync(path.join(scratch, 'page.json'), text);
          const rr = replayReport(R, { G });
          c.ok(rr.ok, 'page file: tools/pokemonTactics_debug_replay.mjs REPRODUCES the page\'s battle (' + rr.checks.map((x) => x.name.split(' (')[0] + ' ' + (x.ok ? 'same' : 'DIFFERS')).join('; ') + ')', J({ error: rr.error, bad: rr.checks.filter((x) => !x.ok), warnings: rr.warnings }).slice(0, 700));
          const cli = spawnSync(process.execPath, [path.join(root, 'tools', 'pokemonTactics_debug_replay.mjs'), path.join(scratch, 'page.json')], { encoding: 'utf8', cwd: root });
          c.ok(cli.status === 0 && /REPRODUCED\s*$/.test(cli.stdout.trim()), 'page file: ... and as a program (exit 0, REPRODUCED)', cli.stdout.slice(-300));
        }
      }
      // close the window: the game runs again
      await ev(`[...document.querySelectorAll('#debugReportOverlay button')].find((b) => b.textContent === 'Close').click()`);
      c.ok(!(await ev(`!!document.getElementById('debugReportOverlay')`)), 'page: Close shuts the report window');
      await ev(`document.getElementById('controlsClose').click()`); await sleep(200);
      const t0 = await ev(`${H}.campaign().tick`); await sleep(500);
      c.ok((await ev(`${H}.campaign().tick`)) > t0, 'page: the game runs again after the window and the panel close');
      // a report downloaded by a button: wait for a NEW .json in the download folder, parse the hook's copy of its text
      const newFile = async (n0) => { for (let i = 0; i < 60; i++) { if (fs.readdirSync(dl).filter((x) => x.endsWith('.json')).length > n0) return true; await sleep(250); } return false; };
      const jsonCount = () => fs.readdirSync(dl).filter((x) => x.endsWith('.json')).length;
      const closeWin = () => ev(`(() => { const b = [...document.querySelectorAll('#debugReportOverlay button')].find((x) => x.textContent === 'Close'); if (b) b.click(); return !document.getElementById('debugReportOverlay'); })()`);
      // FULLSCREEN ON A PC (pcfull.js: the header is the overlay with the volume and the exit button; Controls is hidden): the overlay's Debug button
      await ev(`${H}.fullscreen.enter()`); await sleep(500);
      await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 640, y: 400, button: 'none' }); await sleep(250);
      const pc = await ev(`(() => { const b = document.getElementById('debugPc'), t = document.getElementById('top'), m = document.getElementById('abMute'), r = b.getBoundingClientRect(), mr = m ? m.getBoundingClientRect() : null, cs = getComputedStyle(b);
        return { pcfull: document.body.dataset.pcfull || null, ui: document.body.dataset.ui || null, controls: getComputedStyle(document.getElementById('controlsBtn')).display !== 'none' && document.getElementById('controlsBtn').getClientRects().length > 0, inTop: t.contains(b), shown: cs.display !== 'none', text: b.textContent, w: r.width, h: r.height, leftOfMute: mr ? r.right <= mr.left : null, opacity: +getComputedStyle(t).opacity, corner: getComputedStyle(document.getElementById('debugFull')).display }; })()`);
      c.ok(pc.pcfull === '1' && pc.ui === '1' && !pc.controls && pc.inTop && pc.shown && pc.text === 'Debug' && pc.leftOfMute && pc.h >= 44 && pc.w >= 44 && pc.opacity === 1 && pc.corner === 'none',
        'page: in fullscreen on a PC (Controls hidden) the overlay shows a Debug button (44 px, left of the mute button); the sideways corner button is not shown', J(pc));
      { const n0 = jsonCount(); q = await centre('debugPc'); await page.click(q.x, q.y);
        const got = await newFile(n0); const R3 = got ? JSON.parse(await ev(`${H}.debugReport.text`)) : null;
        c.ok(got && R3 && R3.page.fullscreen.wanted === true && R3.page.layout === 'portrait' && D.missingFields(R3).length === 0, 'page: the PC overlay\'s Debug button downloads a full report (fullscreen: wanted, the PC layout)', J(R3 && R3.page && R3.page.fullscreen));
        c.ok(await ev(`!!document.getElementById('debugReportOverlay')`), 'page: ... and its window opens over the PC fullscreen');
        await sleep(2600);
        c.eq(await ev(`document.body.dataset.ui`), '1', 'page: the PC overlay stays up while the report window is open (pcfull.js held)');
        c.ok(await closeWin(), 'page: Close shuts the report window (PC fullscreen)'); }
      await ev(`${H}.fullscreen.leave()`); await sleep(400);
      c.eq(await ev(`document.body.dataset.full === '1'`), false, 'page: out of fullscreen again');
      // fullscreen held sideways: the header (and Controls) is hidden; the corner button reports from the top RIGHT corner (the top left is the exit button's
      // and the floating speaker's)
      await page.setViewport(844, 390, { mobile: false });
      await ev(`${H}.fullscreen.enter()`); await sleep(400);
      const corner = await ev(`(() => { const b = document.getElementById('debugFull'), t = document.getElementById('top'), x = document.getElementById('fullExit').getBoundingClientRect(), r = b.getBoundingClientRect(), ab = document.getElementById('audioBar'), a = ab.getBoundingClientRect();
        const apart = (p, q) => Math.max(p.left - q.right, q.left - p.right, p.top - q.bottom, q.top - p.bottom);
        return { layout: document.body.dataset.layout, full: document.body.dataset.full, top: getComputedStyle(t).display, shown: getComputedStyle(b).display !== 'none', text: b.textContent, right: document.documentElement.clientWidth - r.right, scrollbar: innerWidth - document.documentElement.clientWidth, scrollH: document.documentElement.scrollHeight - document.documentElement.clientHeight, topPx: r.top, exitTop: x.top, fromExit: apart(r, x), floating: ab.classList.contains('ab-float'), fromSpeaker: apart(r, a), h: r.height, w: r.width, inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; })()`);
      c.ok(corner.layout === 'landscape' && corner.full === '1' && corner.top === 'none' && corner.shown && corner.text === 'Debug' && Math.abs(corner.right - 8) < 1 && Math.abs(corner.topPx - corner.exitTop) < 1 && corner.fromExit >= 12 && (!corner.floating || corner.fromSpeaker >= 12) && corner.h >= 44 && corner.w >= 44 && corner.inView,
        'page: in fullscreen held sideways the header is hidden and the Debug corner button is at the top right (44 px, the exit button\'s height, >= 12 px from it and from the floating speaker, on screen)', J(corner));
      { const n0 = jsonCount(); q = await centre('debugFull'); await page.click(q.x, q.y);
        const got2 = await newFile(n0); const R2 = got2 ? JSON.parse(await ev(`${H}.debugReport.text`)) : null;
        c.ok(got2 && R2 && R2.page.fullscreen.wanted === true && R2.page.layout === 'landscape', 'page: the corner button downloads a report too (fullscreen: wanted, landscape)', J(R2 && R2.page && R2.page.fullscreen)); }
      c.ok(await ev(`!!document.getElementById('debugReportOverlay')`), 'page: ... and its window opens in fullscreen');
      const errs = page.errors.filter((e) => !/dbgtest-(window|rejection)/.test(e));
      c.eq(errs, [], 'page: no page error besides the two the test threw');
    });
  } catch (e) {
    c.ok(false, 'the page arm ran to the end', String((e && e.stack) || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}

c.finish();
