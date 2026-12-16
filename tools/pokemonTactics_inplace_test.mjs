// tools/pokemonTactics_inplace_test.mjs -- THE OWNER'S TWO QUESTIONS (2026-12-16, on a phone): "Xp only goes to the pokemon that made the kill?" and
// "We need to move away from enemies to attack again? Can't stay in the same spot on a new turn and attack?"
//   1. EXP: progress.js expSplit -- each fainted foe's ROM EXP shared by every unit that fought it, a kill bonus of half to the KO-er (RULES.md "EXP").
//      Exact numbers on scripted event lists, then the invariants on real replays of whole stages played in Node.
//   2. ATTACK WHERE IT STANDS: model.js directAttack -- with a unit chosen, a tap on a foe (or A on it) attacks it from the cheapest stop, the unit's
//      own cell first; the own cell chosen again opens the action menu with FIGHT. Model level (the same model.js the page runs), then a phone
//      journey in headless Chrome by real taps (TACTICS_BROWSER=1).
//
//   node tools/pokemonTactics_inplace_test.mjs
//   TACTICS_PORT=11640 TACTICS_CDP=12840 TACTICS_BROWSER=1 node tools/pokemonTactics_inplace_test.mjs
//
// NOTHING ROM-DERIVED IS WRITTEN HERE: the pools in part 1a are made-up numbers for the split's arithmetic; real pools come from the ROM at run time.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J, outDir, startServer, stopServer, reapLeaks, BASE, CDP0, sleep } from './pokemonTactics_lib.mjs';
import { playStage } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics in-place + EXP');
const rom = readRom();
const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const manifest = rd(tfile('stage.manifest.json')), textManifest = rd(path.join(root, 'pokemonarena', 'text_manifest.json'));
const { expSplit, expGain } = await tmod('progress.js');
const { buildGame } = await tmod('game.js');

/* ------------------------------------------------------------------------------------------------ 1a. the split, exact */
const hit = (a, b, extra = {}) => ({ t: 'hit', unit: a, target: b, hit: true, damage: 5, ...extra });
const pools = (o) => (id) => o[id] | 0;
const ex = (r) => r.map((x) => x.exp);
{
  let r = expSplit([hit('P0', 'F0'), { t: 'faint', unit: 'F0' }], pools({ F0: 23 }), 2);
  c.eq(ex(r), [23, 0], 'a lone KO-er gets the whole pool, as before');
  c.eq(r[0], { exp: 23, ko: 23, koN: 1, assist: 0, assistN: 0 }, 'a lone KO: all of it is KO EXP');
  r = expSplit([hit('P1', 'F0'), hit('P0', 'F0'), { t: 'faint', unit: 'F0' }], pools({ F0: 23 }), 2);
  c.eq(ex(r), [17, 6], 'two fought it: KO-er 11 + 6, the other 6 (pool 23: bonus 11, 12 split 6 / 6)');
  c.eq(r[1], { exp: 6, ko: 0, koN: 0, assist: 6, assistN: 1 }, 'the helper\'s 6 is ASSIST EXP');
  r = expSplit([hit('P1', 'F0'), { t: 'stat', unit: 'F0', by: 'P2', stat: 'atk', delta: -1 }, hit('F0', 'P3', { hit: false }), hit('P0', 'F0'), { t: 'faint', unit: 'F0' }],
    pools({ F0: 313 }), 4);
  c.eq(ex(r), [196, 39, 39, 39], 'four fought it (damage, a stat drop, attacked by it): pool 313 -> bonus 156, 157 split 39 each + 1 to the KO-er');
  c.eq(r.reduce((a, x) => a + x.exp, 0), 313, 'the foe pays exactly its pool, once');
  r = expSplit([{ t: 'smove', unit: 'P2', target: 'F0' }, { t: 'status', unit: 'F0', st: 3, by: 'P2' }, hit('P0', 'F0'), { t: 'hurt', unit: 'F0', damage: 4 }, { t: 'faint', unit: 'F0' }], pools({ F0: 50 }), 3);
  c.eq(ex(r), [12, 0, 38], 'a faint from poison: the unit that gave the status is the KO-er (25 + 13), the hitter shares (12)');
  r = expSplit([hit('P1', 'F0'), hit('F0', 'P0'), { t: 'recoil', unit: 'F0', damage: 3 }, { t: 'faint', unit: 'F0' }], pools({ F0: 11 }), 2);
  c.eq(ex(r), [6, 5], 'a faint from its own recoil: no KO-er, 11 split 5 / 5, the remainder to the lowest-numbered participant');
  c.eq([r[0].koN, r[0].assistN], [0, 1], 'with no KO-er everyone is ASSIST');
  r = expSplit([hit('F0', 'P0'), hit('P0', 'F0', { counter: true }), { t: 'faint', unit: 'F0' }], pools({ F0: 40 }), 1);
  c.eq(ex(r), [40], 'a KO by a counter on enemy phase pays (Fire Emblem)');
  r = expSplit([hit('P0', 'F0'), hit('P1', 'F0'), hit('P1', 'F1')], pools({ F0: 40, F1: 40 }), 2);
  c.eq(ex(r), [0, 0], 'a foe that never faints pays nothing: hitting cannot be farmed');
  r = expSplit([hit('P0', 'F0'), { t: 'faint', unit: 'P0' }, hit('P1', 'F0'), { t: 'faint', unit: 'F0' }], pools({ F0: 9 }), 2);
  c.eq(ex(r), [2, 7], 'a participant that fainted still shares (units are back after the stage): bonus 4, 5 split 2 / 2 + 1');
  r = expSplit([hit('P0', 'F0'), { t: 'faint', unit: 'F0' }, hit('P1', 'F1'), { t: 'faint', unit: 'F1' }], pools({ F0: 10, F1: 20 }), 2);
  c.eq(ex(r), [10, 20], 'separate foes are separate pools');
  c.eq(expSplit([], pools({}), 3), [0, 1, 2].map(() => ({ exp: 0, ko: 0, koN: 0, assist: 0, assistN: 0 })), 'no events: nothing');
}

/* ------------------------------------------------------------------------------------------------ 1b. real replays: invariants against the old rule */
const games = [0, 1, 2, 3].map((i) => { try { return buildGame({ rom, manifest, textManifest, stageIndex: i }); } catch (_e) { return null; } }).filter(Boolean);
let shared = 0, checked = 0;
for (const g of games) for (const seed of [1, 2, 3]) {
  const run = playStage(g, seed);
  const rp = g.replay(seed, g.tactics.commands(run.model)), ev = rp.events || [];
  const nP = g.units.filter((u) => u.id[0] === 'P').length;
  const poolOf = (id) => { const f = g.units.find((u) => u.id === id); return f ? expGain(g.pack, f.species, f.level, false) : 0; };
  // the old rule (campaign.js before 2026-12-16): the last 'hit' before the faint, aimed at the foe, by a player unit, takes all of the pool
  const old = new Array(nP).fill(0); let last = null; const oldPool = [];
  for (const e of ev) { if (e.t === 'hit') last = e; if (e.t === 'faint' && last && last.target === e.unit && e.unit[0] === 'F' && last.unit[0] === 'P') { const k = Number(last.unit.slice(1)); old[k] += poolOf(e.unit); oldPool.push(e.unit); } }
  const r = expSplit(ev, poolOf, nP), tot = r.reduce((a, x) => a + x.exp, 0), oldTot = old.reduce((a, x) => a + x, 0);
  const fainted = ev.filter((e) => e.t === 'faint' && e.unit[0] === 'F').map((e) => e.unit);
  checked++;
  if (!c.ok(tot >= oldTot, 'stage ' + g.entry.id + ' seed ' + seed + ': the new rule pays at least the old total', J({ tot, oldTot }))) continue;
  c.ok(tot <= fainted.reduce((a, id) => a + poolOf(id), 0), 'stage ' + g.entry.id + ' seed ' + seed + ': never more than the fainted foes\' pools', J({ tot, fainted }));
  c.ok(r.every((x) => x.exp === x.ko + x.assist), 'stage ' + g.entry.id + ' seed ' + seed + ': exp = KO + ASSIST for every unit', J(r));
  if (r.some((x, k) => x.exp !== old[k])) shared++;
}
c.ok(checked >= 3, 'real replays checked: ' + checked);
console.log('  (replays where the split differs from KO-er-only: ' + shared + ' of ' + checked + ')');

/* ------------------------------------------------------------------------------------------------ 1c. a real campaign stage cleared with four members */
{
  const { buildCampaignGame } = await tmod('campaign_game.js');
  const { newMember } = await tmod('progress.js');
  const { makePlayer } = await import('./pokemonTactics_play.mjs');
  const G = buildCampaignGame({ rom, manifest, storyManifest: rd(tfile('story.manifest.json')), textManifest });
  const C = G.C;
  let best = null;
  for (let seed = 1; seed <= 8 && !best; seed++) {
    let m = C.init({ seed }); const P = (a) => { m = C.press(m, a).model; };
    P('a'); if (m.scene === 'zone') P('a'); if (m.scene === 'fmode') P('a'); /* [integrate] CASUAL */ P('a'); P('a');                  // NEW GAME (JOHTO), the first starter, YES
    const st0 = m.run.roster[0];
    m.run.roster = [st0, ...G.story.starters.slice(1).map((x) => newMember(G.kit.pack, x.species, st0.level)), newMember(G.kit.pack, G.story.starters[0].species, st0.level)];
    const n = G.region.nodes.find((x) => x.id === 'cherrygrove');
    m = C.pointer(m, { kind: 'click', x: n.cx, y: n.cy }).model; for (let i = 0; i < 400 && m.scene === 'world' && m.walk; i++) m = C.tick(m).model;
    P('a');                                                                    // the node menu opens on stage 1 -> DEPLOY (the first four are in)
    for (let i = 0; i < 20 && m.cur !== m.run.roster.length; i++) P('right');
    P('a');                                                                    // BEGIN
    if (m.scene !== 'battle' && m.scene !== 'story') continue;
    const st = C.stage(m), pl = makePlayer(st.game);
    for (let i = 0; i < 300000 && m.scene === 'battle'; i++) { const k = pl.next(m.inner); if (k === null) break; m = k === 'tick' ? C.tick(m).model : C.press(m, k).model; }
    for (let i = 0; i < 40 && m.scene === 'story'; i++) m = C.press(m, 'a').model;
    if (m.scene === 'gain' && m.gain.rows.length === 4 && m.gain.rows.filter((r) => r.exp > 0).length >= 2) best = { m, seed };
  }
  c.ok(!!best, 'a campaign stage cleared with four members, two or more of them earning EXP (seed ' + (best && best.seed) + ')', best && J(best.m.gain.rows));
  if (best) {
    const rows = best.m.gain.rows;
    c.ok(rows.every((r) => r.exp === r.ko + r.assist && r.ko >= 0 && r.assist >= 0), 'each EXP row = KO + ASSIST', J(rows));
    c.ok(rows.some((r) => r.assist > 0), 'someone earned ASSIST EXP without the knock-out', J(rows));
    const v = C.view(best.m);
    c.ok(v.split && v.split.rows.length === 4 && J(v.split.head) === J(['KOs', 'KO EXP', 'ASSISTS', 'ASSIST EXP']) && v.split.rows.every((r, k) => r.cols[1] === (rows[k].ko ? '+' + rows[k].ko : '0') && r.cols[3] === (rows[k].assist ? '+' + rows[k].assist : '0')), 'the EXP screen carries the KO / ASSIST breakdown, four labelled columns (tr3-f F141)', J(v.split));
    const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
    const out = path.join(outDir('inplace'), 'gain_split.png');
    writePNG(out, 480, 320, scaleRGBA(240, 160, G.render(best.m).rgba, 2).rgba);
    console.log('  EXP screen: ' + out + ' rows ' + J(rows.map((r) => [r.exp, r.ko, r.koN, r.assist, r.assistN])));
  }
}

/* ------------------------------------------------------------------------------------------------ 2a. attack where it stands, model level */
const g0 = buildGame({ rom, manifest, textManifest });
const T = g0.tactics;
const settle = (m) => { for (let i = 0; i < 50000 && T.busy(m) && !(m.sim && m.sim.over); i++) m = T.tick(m).model; return m; };
function adjacentStart(seed, maxTurns = 14) {
  // WAIT every unit until a player phase starts with one of ours next to a foe (nobody has moved or acted)
  let m = settle(T.begin(seed));
  const W = m.sim.terrain.w, dist = (a, b) => Math.abs(a % W - b % W) + Math.abs(((a / W) | 0) - ((b / W) | 0));
  const tap = (mm, cell) => T.pointer(mm, { kind: 'click', x: (cell % W) * 16 - mm.cam.x + 8, y: ((cell / W) | 0) * 16 - mm.cam.y + 8 }).model;
  for (let turn = 0; turn < maxTurns * 8; turn++) {
    m = settle(m);
    if (m.sim.over) return null;
    if (m.sim.phase !== 0) { m = T.tick(m).model; continue; }
    const mine = m.sim.units.filter((u) => u.side === 0 && u.alive), foes = m.sim.units.filter((u) => u.side === 1 && u.alive);
    if (mine.every((u) => !u.acted && !u.moved)) for (const u of mine) { const f = foes.find((x) => dist(u.cell, x.cell) === 1); if (f) return { m, u, f, tap, W }; }
    const u = mine.find((x) => !x.acted); if (!u) continue;
    let r = tap(tap(m, u.cell), u.cell); const v = T.view(r);
    r.menu.cursor = v.menu.rows.findIndex((x) => x.id === 'wait'); r = T.press(r, 'a').model; if (r.mode === 'face') r = T.press(r, 'a').model; /* [fh] */ m = settle(r);
  }
  return null;
}
let found = null;
for (const seed of [7, 11, 3, 5, 1]) { found = adjacentStart(seed); if (found) { found.seed = seed; break; } }
c.ok(!!found, 'a player phase starts with a unit next to a foe (quick, seed ' + (found && found.seed) + ')');
if (found) {
  const { m, u, f, tap } = found;
  let s = tap(m, u.cell);
  c.eq(s.mode, 'select', 'tap the unit: chosen');
  c.ok(s.sel.stops.includes(u.cell) && s.sel.strike.includes(f.cell), 'its own cell is a stop and the foe is in its strike area');
  // own cell again: the action menu, FIGHT enabled, no move
  let a = tap(s, u.cell); const av = T.view(a);
  c.eq([a.mode, a.sim.units.find((x) => x.id === u.id).cell], ['action', u.cell], 'tap its own cell again: the action menu, the unit has not moved');
  c.ok(av.menu.rows.some((r) => r.id === 'fight' && !r.disabled), 'FIGHT is enabled where it stands', J(av.menu.rows));
  // tap the foe: the forecast at once, aimed at the foe, from where it stands (before the fix: the selection was dropped)
  let d = settle(tap(s, f.cell));
  c.eq(d.mode, 'forecast', 'tap the foe with the unit chosen: the forecast (it used to cancel the selection)');
  c.eq(d.sim.units.find((x) => x.id === u.id).cell, u.cell, 'the unit attacks from where it stands');
  c.eq(d.target && d.target.cells[d.target.i], f.cell, 'the forecast is aimed at the tapped foe');
  const before = T.commands(d).length, fired = settle(T.press(d, 'a').model), cmds = T.commands(fired);
  c.ok(cmds.length === before + 1 && cmds[cmds.length - 1].t === 'fight' && cmds[cmds.length - 1].unit === u.id, 'A on the forecast: one fight command, no move command', J(cmds.slice(-2)));
  // B from a TAPPED forecast goes back to the unit in ONE step (F147: it used to walk target, moves, action, select -- four presses for one tap);
  // the unit is where it was
  let b = settle(T.press(d, 'b').model);
  c.eq(b.mode, 'select', 'B from a tapped forecast: back to the chosen unit in one step');
  c.eq(b.sim.units.find((x) => x.id === u.id).cell, u.cell, 'and the unit stands where it began');
  // keys: A on the unit, cursor on the foe, A
  let k = T.press({ ...m, cursor: u.cell }, 'a').model; k = T.press({ ...k, cursor: f.cell }, 'a').model;
  c.eq(k.mode, 'forecast', 'keys: A on the unit, A on the foe -> the forecast');
  // a far foe the unit cannot reach: the old behaviour (a tap cancels)
  const W = found.W, far = m.sim.units.filter((x) => x.side === 1 && x.alive).map((x) => x.cell).find((cell) => !s.sel.strike.includes(cell));
  if (far !== undefined) { const z = tap(s, far); c.eq([z.mode === 'forecast', z.sim.units.find((x) => x.id === u.id).cell], [false, u.cell], 'a foe out of reach: no attack, no move'); }
  void W;
}

/* ------------------------------------------------------------------------------------------------ 2b. the phone journey (TACTICS_BROWSER=1) */
if (process.env.TACTICS_BROWSER && found) {
  const { withBrowser } = await import('./headless_cdp.mjs');
  reapLeaks();
  const srv = await startServer();
  const shots = outDir('inplace');
  const H = 'window.__tacticsHub';
  try {
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
      await page.setViewport(390, 844, { mobile: true, dpr: 2 });
      await page.navigate(BASE + '/pokemonTactics/?seed=' + found.seed);
      await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 90000 });
      await sleep(700);
      const L2P = async (lx, ly) => { const r = await page.eval(`(() => { const c = document.getElementById('hub'), b = c.getBoundingClientRect(), cs = getComputedStyle(c); const bl = parseFloat(cs.borderLeftWidth), bt = parseFloat(cs.borderTopWidth); return { x: b.left + bl, y: b.top + bt, w: b.width - 2 * bl, h: b.height - 2 * bt }; })()`); return { x: r.x + ((lx + 0.5) / 240) * r.w, y: r.y + ((ly + 0.5) / 160) * r.h }; };
      const tapL = async (lx, ly) => { const p = await L2P(lx, ly); await page.tap(p.x, p.y); await sleep(250); };
      const M = () => page.eval(`(() => { const m = ${H}.model(); return { scene: m.scene, mode: m.mode, phase: m.sim && m.sim.phase, turn: m.sim && m.sim.turn, cam: m.cam, W: m.sim && m.sim.terrain.w, sel: m.sel && { unit: m.sel.unit }, target: m.target && m.target.cells[m.target.i], units: m.sim && m.sim.units.map((u) => ({ id: u.id, side: u.side, cell: u.cell, alive: u.alive, acted: u.acted, moved: u.moved })) }; })()`);
      const V = () => page.eval(`${H}.view()`);
      const tapCell = async (m, cell) => tapL((cell % m.W) * 16 - m.cam.x + 8, ((cell / m.W) | 0) * 16 - m.cam.y + 8);
      const cv = await page.eval(`${H}.cview()`); const tm = cv.title.menu, qi = tm.rows.findIndex((r) => r.id === 'quick');
      await tapL(tm.x + 10, tm.y + qi * tm.pitch + 4);
      const adj = (W, a, b2) => Math.abs(a % W - b2 % W) + Math.abs(((a / W) | 0) - ((b2 / W) | 0)) === 1;
      let tgt = null;
      for (let guard = 0; guard < 3000 && !tgt; guard++) {         // WAIT every unit (through the page's own pointer path) until a unit starts next to a foe
        const m = await M(); const v = await V();
        if (m.scene !== 'map') { await sleep(60); continue; }
        if (v.mode === 'busy' || m.phase !== 0) { if (v.msg || v.banner) await tapL(120, 80); else await sleep(60); continue; }
        if (m.mode === 'free') {
          const mine = m.units.filter((u) => u.side === 0 && u.alive), foes = m.units.filter((u) => u.side === 1 && u.alive);
          if (mine.every((u) => !u.acted && !u.moved)) { const p = mine.map((u) => [u, foes.find((f) => adj(m.W, u.cell, f.cell))]).find(([, f]) => f); if (p) { tgt = { u: p[0], f: p[1] }; break; } }
          const u = mine.find((x) => !x.acted); if (!u) { await sleep(60); continue; }
          await page.eval(`${H}.pointer({kind:'click', x: ${(u.cell % m.W) * 16 - m.cam.x + 8}, y: ${((u.cell / m.W) | 0) * 16 - m.cam.y + 8}})`);
          continue;
        }
        if (m.mode === 'select') { const u = m.units.find((x) => x.id === m.sel.unit); await page.eval(`${H}.pointer({kind:'click', x: ${(u.cell % m.W) * 16 - m.cam.x + 8}, y: ${((u.cell / m.W) | 0) * 16 - m.cam.y + 8}})`); continue; }
        if (m.mode === 'action') { const i = v.menu.rows.findIndex((r) => r.id === 'wait'); await page.eval(`${H}.pointer({kind:'click', x: ${v.menu.x + 8}, y: ${v.menu.y + i * (v.menu.pitch || 16) + 6}})`); continue; }
        if (m.mode === 'face') { const ch = v.fh && v.fh.chips.find((x) => x.id === 'wait'); if (ch) await page.eval(`${H}.pointer({kind:'click', x: ${ch.x + 8}, y: ${ch.y + 8}})`); else await sleep(60); continue; }   // [fh] FFT's facing select: its WAIT chip
        await sleep(60);
      }
      c.ok(!!tgt, 'phone: a player phase starts with a unit next to a foe', J(tgt));
      if (!tgt) return;
      await sleep(400);
      let m = await M();
      await tapCell(m, tgt.u.cell); m = await M();
      c.eq(m.mode, 'select', 'phone: a real tap on the unit chooses it');
      await page.screenshot(path.join(shots, 'p1_selected.png'));
      await tapCell(m, tgt.f.cell); await sleep(400); m = await M();
      c.eq([m.mode, m.units.find((x) => x.id === tgt.u.id).cell, m.target], ['forecast', tgt.u.cell, tgt.f.cell], 'phone: a real tap on the foe -> the forecast, aimed at it, the unit where it stands');
      await page.screenshot(path.join(shots, 'p2_forecast.png'));
      const v = await V(); const ch = v.forecast && v.forecast.chips && v.forecast.chips.find((x) => x.id === 'fight');
      c.ok(!!ch, 'phone: the forecast shows its FIGHT chip', J(v.forecast && v.forecast.chips));
      if (ch) {
        const n0 = await page.eval(`${H}.model().sim.units.filter((u) => u.side === 1).map((u) => u.hp).join(',')`);
        await tapL(ch.x + ch.w / 2, ch.y + ch.h / 2); await sleep(300);
        for (let i = 0; i < 200; i++) { const mm = await M(); if (mm.mode !== 'busy' && mm.mode !== 'forecast') break; await sleep(50); }
        const mm = await M(), u2 = mm.units.find((x) => x.id === tgt.u.id);
        const n1 = await page.eval(`${H}.model().sim.units.filter((u) => u.side === 1).map((u) => u.hp).join(',')`);
        c.ok(u2.acted && !u2.moved && (u2.cell === tgt.u.cell || !u2.alive /* [integrate] the counter may knock it out (cell -1) */), 'phone: a tap on FIGHT -> the unit attacked without moving (acted, not moved, same cell unless the counter knocked it out)', J({ u2, n0, n1 }));
        await page.screenshot(path.join(shots, 'p3_after_fight.png'));
      }
    });
  } finally { stopServer(srv); }
  console.log('  screenshots: ' + shots);
}

c.finish();
