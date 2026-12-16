// tools/pokemonTactics_genre_page_test.mjs -- THE TACTICS-GENRE BROWSER JOURNEY (headless, muted Chrome; desktop 1280x800 and phone 390x844): the
// real page with a campaign save at Route 31 -> CONTINUE -> the world map -> DEPLOY -> BEGIN; the objective banner (SURVIVE 6 TURNS), the danger zone
// (SELECT on the keyboard page, the map menu's DANGER row on the phone), the terrain window on tall grass, the STATUS panel, the REWIND scrubber after a
// unit acted, and the END TURN prompt with units still ready. Each moment is checked in the page's own view and screenshot (whole page, the canvas as
// shown) for a person to LOOK at; the sim hash is checked against a Node replay of the page's commands.
//   TACTICS_PORT=10440 TACTICS_CDP=11640 node tools/pokemonTactics_genre_page_test.mjs
import path from 'node:path';
import { makeCounter, startServer, stopServer, reapLeaks, tmod, BASE, CDP0, J, sleep, outDir } from './pokemonTactics_lib.mjs';
import { withBrowser } from './headless_cdp.mjs';
import { G, pack } from './pokemonTactics_genre_lib.mjs';

const c = makeCounter('pokemonTactics genre page');
const H = 'window.__tacticsHub';
const { encodeSave, newMember } = await tmod('progress.js');
const SHOTS = process.env.GENRE_SHOTS || outDir('genre');
const idx = G.story.stages.findIndex((s) => s.id === 'route31');
const run = { starter: 155, roster: [152, 155, 158].map((sp) => ({ ...newMember(pack, sp, 9), held: 0 })), cleared: idx, at: G.region.nodes[G.C.nodeOfStage(idx)].id, bag: {} };
const SAVE = encodeSave(run, null, 1);

async function journey(page, tag, phone) {
  const shot = async (n) => { const f = path.join(SHOTS, tag + '_' + n + '.png'); await page.screenshot(f); console.log('png', f); };
  const hub = (x) => page.eval(`${H}.${x}`);
  const press = async (a) => { await hub(`press(${J(a)})`); await hub('tick(1)'); };
  const settle = async () => { for (let i = 0; i < 400 && (await hub('busy()')); i++) await hub('tick(10)'); };
  const rows = async () => (await page.eval(`${H}.view().menu.rows.map((r) => r.id)`));
  const pickRow = async (id) => { await press('start'); const r = await rows(); await page.eval(`(${H}.model().menu.cursor = ${r.indexOf(id)}, true)`); await press('a'); };
  await page.navigate(BASE + '/pokemonTactics/?seed=4');
  await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 120000 });
  await page.eval(`localStorage.clear(); localStorage.setItem('tactics.campaign.v1', ${J(SAVE)}); true`);
  await page.navigate(BASE + '/pokemonTactics/?seed=4');
  const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 120000 });
  c.eq(st, 'ready', tag + ': the page boots');
  await hub('pause(true)');
  await press('a');                                   // CONTINUE
  c.eq(await page.eval(`${H}.campaign().scene`), 'world', tag + ': CONTINUE -> the world map');
  await press('a'); await press('a'); await press('start');            // the node's menu -> the stage -> DEPLOY -> BEGIN
  c.eq(await hub('stageId()'), 'route31', tag + ': BEGIN starts Route 31');
  // 1. the objective banner
  let banner = null;
  for (let i = 0; i < 300 && !banner; i++) { await hub('tick(1)'); const v = await page.eval(`(() => { const m = ${H}.model(); return m.cur && m.cur.k === 'gxObjective' && m.cur.t >= 12 ? ${H}.view().gx.banner : null; })()`); if (v) banner = v; }
  c.eq(J(banner && banner.lines), J(['SURVIVE 6 TURNS', 'TURN 1/6']), tag + ': the objective banner: SURVIVE 6 TURNS, TURN 1/6');
  await hub('pause(false)'); await sleep(250); await hub('pause(true)');
  await shot('objective_banner');
  await settle();
  // 2. the danger zone: SELECT on the desktop keyboard path, the DANGER row on the phone
  if (phone) await pickRow('gxDanger'); else { await press('select'); }
  const dz = await page.eval(`${H}.view().gx.danger`);
  c.ok(dz && dz.cells.length > 10, tag + ': the danger zone is on (' + (dz ? dz.cells.length : 0) + ' cells)' + (phone ? ' via the map menu row' : ' via SELECT'));
  const home = await page.eval(`${H}.model().cursor`);
  await page.eval(`(${H}.model().cursor = ${dz ? dz.cells[dz.cells.length >> 1] : 0}, true)`); await hub('tick(30)');     // look at the foes (the camera follows)
  await hub('pause(false)'); await sleep(250); await hub('pause(true)');
  await shot('danger');
  await page.eval(`(${H}.model().cursor = ${home}, true)`); await hub('tick(30)');
  if (phone) await pickRow('gxDanger'); else await press('select');
  c.ok(!(await page.eval(`${H}.view().gx.danger`)), tag + ': and off again');
  // 3. the terrain window on a tall-grass cell
  const grass = await page.eval(`(() => { const s = ${H}.model().sim; return s.terrain.cls.findIndex((x, i) => x === 'grass' && !s.units.some((u) => u.alive && u.cell === i)); })()`);
  await page.eval(`(${H}.model().cursor = ${grass}, true)`); await hub('tick(2)');
  const tw = await page.eval(`${H}.view().gx.terrain`);
  c.ok(tw && tw.name === 'GRASS' && tw.def === 'DEF 10' && tw.avo === 'AVO 15', tag + ': the terrain window on tall grass: GRASS DEF 10 AVO 15', J(tw));
  await hub('pause(false)'); await sleep(250); await hub('pause(true)');
  await shot('terrain');
  // 4. STATUS
  await pickRow('gxStatus');
  const p = await page.eval(`${H}.view().gx.panel`);
  c.ok(p && p.line === 'SURVIVE 6 TURNS' && p.ally === 'ALLY 3' && p.foe === 'FOE 4', tag + ': STATUS: the objective, ALLY 3, FOE 4', J(p && { line: p.line, ally: p.ally, foe: p.foe }));
  await hub('pause(false)'); await sleep(250); await hub('pause(true)');
  await shot('status');
  for (let i = 0; i < 4 && (await page.eval(`${H}.model().mode`)) !== 'free'; i++) await press('b');
  c.eq(await page.eval(`${H}.model().mode`), 'free', tag + ': B closes STATUS (and the menu)');
  // 5. one unit moves and waits, then REWIND
  const u = await page.eval(`(() => { const m = ${H}.model(); return m.sim.units.find((x) => x.side === 0 && x.alive && !x.acted); })()`);
  await page.eval(`(${H}.model().cursor = ${u.cell}, true)`); await press('a');
  const to = await page.eval(`${H}.model().sel.stops.find((x) => x !== ${u.cell})`);
  await page.eval(`(${H}.model().cursor = ${to}, true)`); await press('a'); await settle();
  const wr = await rows(); await page.eval(`(${H}.model().menu.cursor = ${wr.indexOf('wait')}, true)`); await press('a');
  if ((await page.eval(`${H}.model().mode`)) === 'face') await press('a');   // [fh] FFT's facing select: WAIT as it stands
  await settle();
  const h1 = await hub('hash()');
  await pickRow('gxRewind');
  const rw = await page.eval(`${H}.view().gx.rewind`);
  c.ok(rw && rw.line === 'REWIND 1/1' && rw.name && /A: OK/.test(rw.hint), tag + ': REWIND opens on 1 of 1 unit action back (the move + WAIT together), naming the unit', J(rw));
  { const p = await page.eval(`${H}.model().sim.units.find((x) => x.id === ${J(u.id)})`); c.ok(p.cell === u.cell && !p.moved && !p.acted, tag + ': the preview shows that unit back where it stood', J({ cell: p.cell, was: u.cell })); }
  await hub('pause(false)'); await sleep(250); await hub('pause(true)');
  await shot('rewind');
  await press('b');
  c.eq(await hub('hash()'), h1, tag + ': B keeps the board as it was');
  for (let i = 0; i < 4 && (await page.eval(`${H}.model().mode`)) !== 'free'; i++) await press('b');
  // 6. END TURN with 2 ready
  await pickRow('end');
  const cf = await page.eval(`${H}.view().gx.confirm`);
  c.eq(J(cf && cf.lines), J(['2 READY. END TURN?']), tag + ': END TURN with 2 units ready asks "2 READY. END TURN?"');
  await hub('pause(false)'); await sleep(250); await hub('pause(true)');
  await shot('ready_prompt');
  await press('a');                                   // NO (the default)
  c.eq(await page.eval(`${H}.model().sim.phase`), 0, tag + ': NO keeps the turn');
  const replay = await hub('replayHash()');
  c.eq(replay, await hub('hash()'), tag + ': the page\'s commands replay to its hash');
  c.eq(await page.eval(`${H}.loopError || null`), null, tag + ': no frame failed');
}

await reapLeaks();
const srv = await startServer();
try {
  await withBrowser({ port: CDP0, width: 1280, height: 800, lock: false }, (page) => journey(page, 'desktop', false));
  await withBrowser({ port: CDP0 + 1, width: 390, height: 844, mobile: true, lock: false }, async (page) => { await page.setViewport(390, 844, { mobile: true, dpr: 2 }); await journey(page, 'phone', true); });
} catch (e) { c.ok(false, 'the run threw', String(e && e.stack || e)); }
if (srv) stopServer(srv);
c.finish();
