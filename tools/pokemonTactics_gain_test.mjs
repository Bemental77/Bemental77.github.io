// tools/pokemonTactics_gain_test.mjs -- THE EXP SCREEN AFTER A WON STAGE (audit findings F89 and F141).
//
//   F89  the EXP screen, the PROMOTION screen and the fanfares agree: evolution is a promotion (promote.js), never taken on the EXP screen
//        (gainExp { hold }), so a row that levelled says LV UP and the level-up fanfare plays; the evolution scene, the evolution song and the evolved
//        fanfare belong to the PROMOTION screen alone. NEXT reads EVOLVE when A leads to an offered promotion.
//   F141 the KO / ASSIST breakdown is labelled (KOs, KO EXP, ASSISTS, ASSIST EXP: no bare '52 (1)', no '-') and the LV UP mark reads on the teal
//        panel (the ROM text palette's white on its dark shadow, not red).
//
//   node tools/pokemonTactics_gain_test.mjs
//   TACTICS_PORT=21160 TACTICS_CDP=21660 TACTICS_BROWSER=1 node tools/pokemonTactics_gain_test.mjs     (+ the phone journey, headless + muted)
//   TACTICS_SHOTS=<dir>  where the PNGs go (default TACTICS_OUT/gain)
//
// 1 exact: songFor on the EXP / PROMOTION screens (no 'evolved' on the EXP screen, even for a row that says it evolved); the EXP view's marks, chip,
//   labelled columns and their numbers; the drawn screen (no red mark pixels, white mark pixels, the four headers inside the window, apart)
// 2 a real won stage (Cherrygrove, the rival) with Chikorita one point short of L16: its rows carry no evolution, LV UP, the level-up fanfare, KO EXP +
//   ASSIST EXP = the row's EXP, NEXT -> the PROMOTION screen: the evolution song, then the evolved fanfare and Bayleef
// 3 determinism: the same stage played twice is the same EXP screen (rows, frame); the replay of its commands gives the same split
// 4 the phone (390x844, touch): the same save in the page, the same keys -> the same EXP screen (frame hash = Node's), a real tap on EVOLVE -> the scene
//
// NOTHING ROM-DERIVED IS WRITTEN HERE: species are looked up by name in the ROM's own table at run time; numbers in part 1 are made up.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, fnv, outDir, startServer, stopServer, reapLeaks, BASE, CDP0, sleep } from './pokemonTactics_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';
import { G, pack, playCampaignStage } from './pokemonTactics_genre_lib.mjs';

const c = makeCounter('pokemonTactics EXP screen (F89 + F141)');
const A = await tmod('audio.js');
const PR = await tmod('promote.js');
const { newMember, expAt, encodeSave, decodeSave, expSplit, expGain, stageExp } = await tmod('progress.js');   // [t5] (stageExp)
const { featOn } = await tmod('sim.js');   // [t5]
const { WORDS } = await tmod('words.js');
const { C, story } = G;
const SHOTS = process.env.TACTICS_SHOTS || outDir('gain');
fs.mkdirSync(SHOTS, { recursive: true });
const shot = (name, rgba) => writePNG(path.join(SHOTS, name + '.png'), 480, 320, scaleRGBA(240, 160, rgba, 2).rgba);
const sp = (n) => pack.species.findIndex((s) => s && s.name.toUpperCase() === n);
const clone = (x) => JSON.parse(JSON.stringify(x));
const ui = G.kit.ui, TEXT = ui.TEXT;

/* ------------------------------------------------------------------------------------------------ 1. exact */
// songFor needs a plan; the page's (audio.js buildSongPlan) is read from the ROM -- here a stand-in that answers every key the 'gain' / 'promote' cases use
const P0 = { stageClasses: () => [], nodes: ['town'], nodeIndex: () => 0, stageMap: [], fieldSong: [], quickClasses: [], zones: {} };
const base = { scene: 'gain', run: { starter: 1, at: 'x', region: 'johto' }, battle: { kind: 'wild', stage: -1 }, gain: { rows: [] } };
const song = (m) => { const s = A.songFor(m, P0); return s ? s.key + (s.then ? '>' + s.then : '') : null; };
c.eq(song({ ...base, gain: { rows: [{ up: false }] } }), 'victory', 'EXP screen, nobody grew: the victory music');
c.eq(song({ ...base, gain: { rows: [{ up: true }] } }), 'levelup>victory', 'EXP screen, someone grew: the level-up fanfare, then the victory music');
c.eq(song({ ...base, gain: { rows: [{ up: true, promo: true }] } }), 'levelup>victory', 'EXP screen, an evolution OFFERED: still the level-up fanfare (the offer is the next screen)');
c.eq(song({ ...base, gain: { rows: [{ up: true, evolved: true }] } }), 'levelup>victory', 'EXP screen: never the evolved fanfare, even for a row that claims an evolution');
c.eq(song({ ...base, gain: { rows: [{ levelled: true }] } }), 'levelup>victory', 'a levelled row is a level-up');
const pm = (phase) => ({ ...base, scene: 'promote', promo: { q: [{ ri: 0, opts: [] }], from: 'gain', phase, cur: 0, t: 0, pick: null } });
c.eq([song(pm('idle')), song(pm('choose')), song(pm('anim')), song(pm('done'))], ['victory', 'victory', 'evolution', 'evolved>victory'],
  'PROMOTION screen: the evolution song while the forms flash, the evolved fanfare when it completes, then the victory music');
c.ok(!Object.prototype.hasOwnProperty.call(WORDS, 'evolved'), 'words.js has no EVOLVED (the EXP screen never evolves)');
c.eq([WORDS.expKoN, WORDS.expKoExp, WORDS.expAssistN, WORDS.expAssistExp, WORDS.lvUp, WORDS.canEvolve, WORDS.next], ['KOs', 'KO EXP', 'ASSISTS', 'ASSIST EXP', 'LV UP', 'EVOLVE', 'NEXT'], 'the words');

// an EXP screen built by hand: four members, one offered its evolution
const roster = [newMember(pack, sp('CHIKORITA'), 16), newMember(pack, sp('PIDGEY'), 12), newMember(pack, sp('RATTATA'), 11), newMember(pack, sp('CYNDAQUIL'), 9)];
function gainModel(rows, promo) {
  const node = G.region.nodes[C.nodeOfStage(2)].id;
  let m = C.init({ seed: 5, saved: { run: { starter: roster[0].species, roster: clone(roster), cleared: 2, at: node, bag: {} }, battle: null, at: 0 } });
  m = clone(m);
  Object.assign(m, { scene: 'gain', battle: null, pending: null, inner: null, gain: { rows }, loot: null, bond: null, recruit: null,
    promo: promo ? { q: [{ ri: 0, opts: PR.optionsAt(pack, { species: sp('CHIKORITA'), level: 16 }) }], from: 'gain', phase: 'idle', cur: 0, t: 0, pick: null } : null });
  return m;
}
const rows4 = [
  { species: roster[0].species, level: 16, exp: 186, ko: 140, koN: 2, assist: 46, assistN: 1, up: true, levelled: true, promo: true, ri: 0 },
  { species: roster[1].species, level: 12, exp: 52, ko: 52, koN: 1, assist: 0, assistN: 0, up: false, ri: 1 },
  { species: roster[2].species, level: 11, exp: 35, ko: 0, koN: 0, assist: 35, assistN: 2, up: true, levelled: true, ri: 2 },
  { species: roster[3].species, level: 9, exp: 0, ko: 0, koN: 0, assist: 0, assistN: 0, up: false, ri: 3 }];
{
  const m = gainModel(clone(rows4), true), v = C.view(m);
  c.eq(v.cells.map((x) => x.mark), ['LV UP', '', 'LV UP', ''], 'EXP rows: LV UP where a member grew -- the one offered an evolution too (it LEVELLED here; it evolves on the next screen)');
  c.eq(v.cells.map((x) => x.exp), ['+186 EXP', '+52 EXP', '+35 EXP', '+0 EXP'], 'EXP rows: each member\'s EXP');
  c.eq(v.chip.label, 'EVOLVE', 'an evolution is waiting: NEXT reads EVOLVE');
  c.eq(v.split.head, ['KOs', 'KO EXP', 'ASSISTS', 'ASSIST EXP'], 'the breakdown: four labelled columns');
  c.eq(v.split.rows.map((r) => r.cols), [['2', '+140', '1', '+46'], ['1', '+52', '0', '0'], ['0', '0', '2', '+35'], ['0', '0', '0', '0']], 'the breakdown: counts and EXP, 0 for none (no bare "-")');
  const f = G.render(m).rgba; shot('gain-4-promo', f);
  // the marks: no red pixel in either LV UP mark's box, white ones there; the right half of a cell (the mark) is drawn in the ROM's white
  const G0 = C.CGEOM.gainGrid /* (integrated v1) tfix-4's EXP-screen grid: taller rows for the ROM EXP bar */, px = (x, y) => [f[(y * 240 + x) * 4], f[(y * 240 + x) * 4 + 1], f[(y * 240 + x) * 4 + 2]];
  const box = (i) => { const x = G0.x + (i % G0.cols) * (G0.w + 4), y = G0.y + ((i / G0.cols) | 0) * G0.pitch; const out = []; for (let yy = y + 7; yy < y + 19; yy++) for (let xx = x + G0.w - 30; xx < x + G0.w - 2; xx++) out.push(px(xx, yy)); return out; };
  const is = (p, q) => p[0] === q[0] && p[1] === q[1] && p[2] === q[2];
  for (const i of [0, 2]) {
    const b = box(i);
    c.ok(!b.some((p) => is(p, TEXT.red)) && b.filter((p) => is(p, TEXT.white)).length >= 20 && b.filter((p) => is(p, TEXT.dark)).length >= 10, 'row ' + i + ': LV UP in the ROM\'s white on its dark shadow, no red', J({ white: b.filter((p) => is(p, TEXT.white)).length, red: b.filter((p) => is(p, TEXT.red)).length }));
  }
  c.ok(!box(1).some((p) => is(p, TEXT.white)), 'row 1 (did not grow): no mark');
  // the four headers: inside the window, apart from each other and from the names
  const S = v.split, W = (s) => ui.measure('smallNarrow', s), spans = S.head.map((t, k) => [S.x + S.cols[k] - Math.floor(W(t) / 2), S.x + S.cols[k] - Math.floor(W(t) / 2) + W(t)]);
  c.ok(spans.every(([a], k) => k === 0 || a - spans[k - 1][1] >= 3) && spans[0][0] >= S.x + 2 + S.name + 2 && spans[3][1] <= S.x + S.w - 4, 'the headers fit the window, 3 px apart at least, clear of the names', J(spans));
  const nums = S.rows.flatMap((r) => r.cols.map((t, k) => [S.x + S.cols[k] - Math.floor(W(t) / 2), S.x + S.cols[k] + Math.ceil(W(t) / 2)]));
  c.ok(nums.every(([a, b]) => a >= S.x + 2 + S.name && b <= S.x + S.w - 4), 'every number fits its column');
  c.ok(S.y + (S.rows.length + 1) * S.pitch <= 160, 'four members: the window fits the screen', S.y + (S.rows.length + 1) * S.pitch);
}
{
  const m = gainModel(clone(rows4).map((r) => ({ ...r, promo: false })), false), v = C.view(m);
  c.eq(v.chip.label, 'NEXT', 'no evolution waiting: NEXT');
  shot('gain-4-next', G.render(m).rgba);
  const m2 = gainModel(clone(rows4).map((r) => ({ ...r, evolved: true })), false);
  c.ok(!C.view(m2).cells.some((x) => /EVOLVED/.test(x.mark)), 'a row that claims an evolution is still shown as LV UP / nothing, never EVOLVED');
}

/* ------------------------------------------------------------------------------------------------ 2. a real won stage */
const ch = newMember(pack, sp('CHIKORITA'), 15); ch.exp = expAt(pack, sp('CHIKORITA'), 16) - 1;
const partner = newMember(pack, sp('PIDGEY'), 17); partner.exp = expAt(pack, sp('PIDGEY'), 18) - 1;
const node0 = G.region.nodes[C.nodeOfStage(0)].id;
const runOf = () => ({ starter: sp('CHIKORITA'), roster: [clone(ch), clone(partner)], cleared: 0, at: node0, bag: {}, sup: { '0-1': 4 } });
/** C.init from the run + the keys to the battle and through it; returns the won model and the run-length keys (the browser replays them) */
function play(seed, saved) {
  const keys = [];
  const push = (k) => { const l = keys[keys.length - 1]; if (l && l[0] === k) l[1]++; else keys.push([k, 1]); };
  let q = C.init({ seed, saved });
  for (const k of ['a', 'a', 'a', 'start']) { q = G.press(q, k).model; push(k); }
  const r = playCampaignStage(q, { onStep: (_m, k) => push(k === null ? 'tick' : k) });
  return { won: r.effects.some((e) => e.type === 'won') ? r.c : null, end: r.c, keys };
}
let found = null;
for (let seed = 1; seed < 12 && !found; seed++) {
  const p = play(seed, { run: runOf(), battle: null, at: 0 });
  if (p.won && p.won.scene !== 'battle') {
    let q = p.won;
    for (let i = 0; i < 8 && q.scene === 'story'; i++) { q = G.press(q, 'a').model; p.keys.push(['a', 1]); }
    if (q.scene === 'gain') found = { seed, gain: q, keys: p.keys };
  }
}
c.ok(!!found, 'the scripted player won Cherrygrove (the rival) and reached the EXP screen', found && found.seed);
if (found) {
  // (integrated v1) tfix-4 fills the ROM EXP bars first (under the victory music); the marks and the level-up fanfare come when the bars are full
  let q = found.gain;
  for (let i = 0; i < 4000 && q.gain.phase === 'fill'; i++) { q = G.tick(q).model; found.keys.push(['tick', 1]); }
  const rows = q.gain.rows, v = C.view(q);
  c.ok(rows.every((r) => !('evolved' in r)), 'no EXP row carries an evolution (evolution is a promotion)', J(rows));
  const k = rows.findIndex((r) => r.levelled);
  c.ok(k >= 0 && rows[k].promo === true && q.promo && q.promo.q.length > 0, 'a member that levelled is OFFERED its evolution (the PROMOTION screen is queued)', J(rows));
  c.eq(v.cells.map((x) => x.mark), rows.map((r) => (r.up ? 'LV UP' : '')), 'every row that grew says LV UP, the others nothing');
  c.eq(v.chip.label, 'EVOLVE', 'NEXT reads EVOLVE');
  c.ok(rows.every((r) => (r.ko | 0) + (r.assist | 0) === r.exp), 'KO EXP + ASSIST EXP = the row\'s EXP, every row', J(rows.map((r) => [r.exp, r.ko, r.assist])));
  c.eq(v.split.rows.map((r) => r.cols), rows.map((r) => [String(r.koN | 0), r.ko ? '+' + r.ko : '0', String(r.assistN | 0), r.assist ? '+' + r.assist : '0']), 'the breakdown shows those numbers, labelled');
  c.eq(A.songFor(q, P0).key, 'levelup', 'the won EXP screen plays the level-up fanfare');
  shot('won-gain', G.render(q).rgba);
  found.frame = fnv(G.render(q).rgba);
  const was = q.run.roster[k].species;
  let r = G.press(q, 'a'), m = r.model;
  for (let i = 0; i < 20 && m.scene === 'gain'; i++) { r = G.press(m, 'a'); m = r.model; }   // (integrated v1) A through tfix-4's level-up pages
  // (integrated) the SUPPORTS screen of a pair whose rank went up comes before the PROMOTION (RULES.md "Promotion": after the items and the support rank-ups)
  for (let i = 0; i < 8 && m.scene === 'bond'; i++) { r = G.press(m, 'a'); m = r.model; }
  c.eq([m.scene, m.promo && m.promo.phase], ['promote', 'anim'], 'A on EVOLVE: the PROMOTION screen, the evolution scene');
  c.eq(A.songFor(m, P0).key, 'evolution', 'the scene plays the evolution song');
  c.ok(r.effects.some((e) => e.type === 'evolving') && !r.effects.some((e) => e.type === 'evolved'), 'effects: evolving, not yet evolved', J(r.effects));
  shot('won-promote-anim', G.render(m).rgba);
  let evolvedFx = false;
  for (let i = 0; i < 2000 && m.promo && m.promo.phase === 'anim'; i++) { r = G.tick(m); m = r.model; if (r.effects.some((e) => e.type === 'evolved')) evolvedFx = true; }
  c.eq([m.scene, m.promo && m.promo.phase], ['promote', 'done'], 'the scene runs to its end');
  c.ok(evolvedFx, 'the evolved effect fires when the evolution completes (not on the EXP screen)');
  c.eq(A.songFor(m, P0).key, 'evolved', 'then the evolved fanfare (on the PROMOTION screen only)');
  const to = PR.optionsAt(pack, { species: was, level: q.run.roster[k].level })[0].target;
  c.eq(m.run.roster[k].species, to, 'the member is now ' + (pack.species[to].label || pack.species[to].name));
  shot('won-promote-done', G.render(m).rgba);
}

/* ------------------------------------------------------------------------------------------------ 3. determinism */
if (found) {
  const p = play(found.seed, { run: runOf(), battle: null, at: 0 });
  let q = p.won; for (let i = 0; i < 8 && q && q.scene === 'story'; i++) q = G.press(q, 'a').model;
  for (let i = 0; i < 4000 && q && q.scene === 'gain' && q.gain.phase === 'fill'; i++) q = G.tick(q).model;   // (integrated v1) the bars full, as above
  c.ok(!!q && q.scene === 'gain', 'replayed: the EXP screen again');
  if (q && q.scene === 'gain') {
    c.eq(q.gain.rows, found.gain.gain.rows, 'the same stage, the same seed: the same EXP rows');
    c.eq(fnv(G.render(q).rgba), found.frame, 'and the same EXP screen, pixel for pixel');
  }
  // the replay of the stage's commands gives the same split (progress.js expSplit over the replayed events, the ROM EXP of each fainted foe)
  {
    const st = C.stage(found.gain), b = found.gain.battle;
    const rp = st.game.replay(b.seed, st.game.tactics.commands(found.gain.inner), (found.gain.inner.sim && found.gain.inner.sim.feat) || []);
    const poolOf = (id) => { const f = st.game.units.find((u) => u.id === id); return f ? expGain(pack, f.species, f.level, false) : 0; };
    // [t5] a battle played under 'sexp' pays the stage's EXP (progress.js stageExp: + action EXP, level scaling, nothing for a unit down); its ASSIST
    // column holds the action EXP too
    let sp2;
    if (featOn(rp.state, 'sexp')) {
      const foes = st.game.units.filter((u) => u.side === 1), lvOf = (id) => { const f = st.game.units.find((u) => u.id === id); return f ? f.level : 1; };
      const down = new Set(b.roster.map((_, k) => k).filter((k) => { const u = rp.state.units.find((x) => x.id === 'P' + k); return !u || !u.alive; }));
      sp2 = stageExp(rp.events || [], { n: b.roster.length, poolOf, foeLevel: lvOf, levelOf: (k) => b.roster[k].level, down, share: new Set(), egg: new Set(),
        avgPool: foes.length ? Math.floor(foes.reduce((a, u) => a + poolOf(u.id), 0) / foes.length) : 0, avgLevel: foes.length ? Math.round(foes.reduce((a, u) => a + u.level, 0) / foes.length) : 1 })
        .map((x) => ({ ...x, assist: x.assist + x.act + x.share, assistN: x.assistN + x.actN }));
    } else sp2 = expSplit(rp.events || [], poolOf, b.roster.length);
    c.eq(sp2.map((x) => [x.exp, x.ko, x.koN, x.assist, x.assistN]), found.gain.gain.rows.map((r) => [r.exp, r.ko, r.koN, r.assist, r.assistN]), 'the replayed commands give the same KO / ASSIST split as the screen shows');
  }
  // the save the page will load gives the same model as the run given directly
  const run = decodeSave(pack, encodeSave(runOf(), null, 0), story.stages.length, G.saveWorld);
  c.ok(!!run, 'the run survives the save format');
  const viaSave = run && play(found.seed, run);
  c.ok(!!(viaSave && viaSave.won), 'from the saved run: the same win', viaSave && viaSave.end.scene);
  if (viaSave && viaSave.won) c.eq(J(viaSave.keys) === J(found.keys.slice(0, viaSave.keys.length)), true, 'from the saved run: the same keys');
}

/* ------------------------------------------------------------------------------------------------ 4. the phone (TACTICS_BROWSER=1) */
if (process.env.TACTICS_BROWSER === '1' && found) {
  const { withBrowser } = await import('./headless_cdp.mjs');
  reapLeaks();
  const srv = await startServer();
  const H = 'window.__tacticsHub';
  try {
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
      await page.setViewport(390, 844, { mobile: true, dpr: 2 });
      const ev = (x) => page.eval(x);
      await page.navigate(BASE + '/pokemonTactics/?story=0&seed=' + found.seed /* (integrated v1) the world-map campaign Node plays: Johto opens on its story otherwise (boot.js ?story=0) */);
      await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 });
      await ev(`localStorage.clear(); localStorage.setItem('tactics.campaign.v1', ${J(encodeSave(runOf(), null, 0))}); true`);
      await page.navigate(BASE + '/pokemonTactics/?story=0&seed=' + found.seed /* (integrated v1) the world-map campaign Node plays: Johto opens on its story otherwise (boot.js ?story=0) */);
      const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 });
      c.eq(st, 'ready', 'phone: the page boots with the saved run');
      await ev(`${H}.pause(true)`);
      // the Node keys, run-length, replayed through the page's own press / tick
      const res = await ev(`(() => { const h = ${H}, K = ${J(found.keys)}; for (const [k, n] of K) for (let i = 0; i < n; i++) { if (k === 'tick') h.tick(1); else h.press(k); } return h.campaign().scene; })()`);
      c.eq(res, 'gain', 'phone: the same keys win the same stage -> the EXP screen');
      const fh = await ev(`${H}.frameHash()`);
      c.eq(fh, found.frame, 'phone: the EXP screen is Node\'s, pixel for pixel (replay determinism across Node and the page)');
      const v = await ev(`${H}.cview()`);
      c.eq([v.chip && v.chip.label, v.split && v.split.head], ['EVOLVE', ['KOs', 'KO EXP', 'ASSISTS', 'ASSIST EXP']], 'phone: EVOLVE, the four labelled columns');
      await ev(`${H}.pause(false)`); await sleep(500);
      await page.screenshot(path.join(SHOTS, 'phone_gain.png'));
      const au = await ev(`${H}.audio()`);
      if (au) c.ok(/^levelup>/.test(au.want || '') || au.log.some((x) => x.op === 'want' && x.key === 'levelup'), 'phone: the EXP screen asks for the level-up fanfare', J(au.want));
      if (au) c.ok(!au.log.some((x) => x.key === 'evolved'), 'phone: no evolved fanfare on the EXP screen', J(au.log.slice(-6)));
      // a REAL tap on the EVOLVE chip (the canvas rect, scaled)
      const r = await ev(`(() => { const c = document.getElementById('hub'), b = c.getBoundingClientRect(), cs = getComputedStyle(c); const bl = parseFloat(cs.borderLeftWidth), bt = parseFloat(cs.borderTopWidth); return { x: b.left + bl, y: b.top + bt, w: b.width - 2 * bl, h: b.height - 2 * bt }; })()`);
      const chp = v.chip;
      await page.tap(r.x + ((chp.x + chp.w / 2) / 240) * r.w, r.y + ((chp.y + chp.h / 2) / 160) * r.h);
      await sleep(400);
      // (v2 merge) the stage found here may end with a member's level-up pages (the fill, then "X grew to Lv. N!" and its moves): the same chip
      // steps through them first (A finishes a fill, then each page), so it is tapped until the screen leaves the EXP screen
      for (let i = 0; i < 20 && (await ev(`${H}.campaign().scene`)) === 'gain'; i++) {
        const cv = await ev(`${H}.cview()`); const k = cv.chip || chp;
        await page.tap(r.x + ((k.x + k.w / 2) / 240) * r.w, r.y + ((k.y + k.h / 2) / 160) * r.h); await sleep(400);
      }
      // (integrated v1) [track-b] a support rank-up earned in the same stage shows first (campaign.js nextReward: items, rank-ups, promotions): A past it
      for (let i = 0; i < 6 && (await ev(`${H}.campaign().scene`)) === 'bond'; i++) { await ev(`${H}.press('a')`); await ev(`${H}.tick(1)`); }
      const s2 = await ev(`(() => { const m = ${H}.campaign(); return [m.scene, m.promo && m.promo.phase]; })()`);
      c.eq(s2[0], 'promote', 'phone: a real tap on EVOLVE -> the PROMOTION screen', J(s2));
      await page.screenshot(path.join(SHOTS, 'phone_promote.png'));
      for (let i = 0; i < 100; i++) { const ph = await ev(`(() => { const m = ${H}.campaign(); return m.promo && m.promo.phase; })()`); if (ph !== 'anim') break; await sleep(150); }
      const end = await ev(`(() => { const m = ${H}.campaign(); return { scene: m.scene, phase: m.promo && m.promo.phase, sp: m.run.roster.map((x) => x.species) }; })()`);
      c.eq([end.scene, end.phase], ['promote', 'done'], 'phone: the evolution completes', J(end));
      await page.screenshot(path.join(SHOTS, 'phone_promote_done.png'));
      const au2 = await ev(`${H}.audio()`);
      if (au2) c.ok(au2.log.some((x) => (x.op === 'want' || x.op === 'keep') && x.key === 'evolution') && /^evolved>/.test(au2.want || ''), 'phone: the evolution song (queued behind a level-up fanfare still playing: the ROM lets a fanfare finish), then the evolved fanfare, on the PROMOTION screen', J(au2.log.filter((x) => x.op !== 'sfx' && x.op !== 'cry').slice(-6)));
      else console.log('  (the page\'s sound did not start in this browser: the fanfare checks are the Node ones)');
    });
  } catch (e) {
    c.ok(false, 'the phone journey ran to the end', String((e && e.stack) || e));
  } finally { stopServer(srv); reapLeaks(); }
}
console.log('  screens: ' + SHOTS);
c.finish();
