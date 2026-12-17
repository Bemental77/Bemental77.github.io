// tools/pokemonTactics_story_phone_test.mjs -- THE STORY ON A PHONE (390x844, headless, muted): the opening of Ultra Violet played in Node through the
// game's own entry points, its every press and tick recorded, then REPLAYED on the page (pokemonTactics/index.html, the hook's press / tick) -- the page
// must reach the same story state (ROM vars, beats seen, the run) and draw the same pictures (frame hashes at each checkpoint) as Node; screenshots of
// the phone at each checkpoint. Node part always; the browser part with TACTICS_BROWSER=1.
//   TACTICS_PORT=11300 TACTICS_CDP=12500 TACTICS_BROWSER=1 node tools/pokemonTactics_story_phone_test.mjs
import path from 'node:path';
import { makeCounter, fnv, outDir, startServer, stopServer, reapLeaks, BASE, CDP0, sleep, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, playOpening, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story phone');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const shots = process.env.TACTICS_SHOTS || outDir('story-phone');
const d = makeDriver(G, 7);
d.rec = [];
const checks = [];        // a checkpoint starts a fresh ['t', 0] entry, so no later tick merges back before it
const mark = (name) => { checks.push({ name, c: JSON.parse(JSON.stringify(d.c)), at: d.rec.length, hash: fnv(d.render().rgba), scene: d.c.scene, seen: (d.S() && d.S().seen.slice()) || [], vars: d.S() ? { ...d.S().vars } : {} });  d.rec.push(['t', 0]); };
const r = playOpening(d, { ball: 6, shot: (n) => { if (['ow_bedroom', 'ow_pallet', 'scene_oak_451', 'ow_lab', 'scene_monpic', 'scene_yesno', 'deploy_rival'].includes(n)) mark(n); } });
mark('chapter2_card');
d.card();
d.press('select'); d.tick(); mark('chronicle_events');
d.press('right'); d.tick(); mark('chronicle_log');
d.press('b'); d.tick(); d.press('start'); d.tick(); mark('menu');
d.press('b'); d.tick(30); mark('ow_lab_after');
// (field effects) out of the lab, north to Route 1's tall grass: one step in it mid-rustle, then standing in it (the ROM grass over the feet)
{
  const W = G.regions[ZONE].world, ws = W.map(4, 3).events.warps;
  d.door(ws.findIndex((w) => w.destGroup === 3 && w.destNum === 0)); d.exit('up');
  c.eq(d.where(), '3.19 13,39', 'Node: Route 1, standing in its tall grass');
  d.press('up'); d.tick(14);
  c.ok(d.view().ow.fx.some((f) => f.obj === 4 && f.frame === 2), 'Node: the step into grass shows the ROM tall grass mid-rustle (frame 2)', J(d.view().ow.fx));
  mark('route1_grass_rustle');
  d.tick(60);
  c.ok(d.view().ow.fx.some((f) => f.obj === 4 && f.frame === 0 && f.y === 38 * 16), 'Node: standing in the grass, its ROM frame 0 is over the feet', J(d.view().ow.fx));
  mark('route1_grass_stand');
}
c.ok(r.ok, 'Node: the opening is played to the end of chapter 1 (the rival beaten, the run made)', J(r.log));
c.eq(d.c.run && d.c.run.starter, 7, 'Node: the ball taken was Squirtle\'s (lab object 6)');
c.eq(d.S().chapterId, 'parcel', 'Node: chapter 2 (the parcel) is next');
c.ok(checks.length >= 11, 'Node: every scene kind has a checkpoint', checks.map((k) => k.name).join(' '));
console.log('recorded ' + d.rec.length + ' actions, ' + d.frames + ' frames, ' + checks.length + ' checkpoints');

if (process.env.TACTICS_BROWSER === '1') {
  const { withBrowser } = await import('./headless_cdp.mjs');
  let srv = null;
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
      await page.setViewport(390, 844, { mobile: true, dpr: 2 });
      const H = 'window.__tacticsHub', ev = (s) => page.eval(s);
      const boot = async () => { await page.navigate(BASE + '/pokemonTactics/?seed=7'); const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 }); c.eq(st, 'ready', 'browser: the page boots', await ev(`${H}.error`)); await sleep(300); };
      // ANIM MAP: the ROM move cut-ins (ANIM ON, the default) are the page's own presentation, played by the animator on its own clock -- Node has no
      // animator, so the replay compares the battles with the strike played on the map (the same model steps in both)
      await boot(); await ev("localStorage.clear(); localStorage.setItem('tactics.anim', 'map'); localStorage.setItem('tactics.encounters', 'off')"); await boot();   // [ow-wild] the Node recording walks with ENCOUNTERS: OFF
      await ev(`${H}.pause(true)`);
      // the recording's first two presses open the zone list and highlight KANTO (that fetches Ultra Violet: wait for it), then on as recorded
      const rec = d.rec;
      c.eq(rec.slice(0, 2), [['p', 'a'], ['p', 'down']], 'the recording opens with NEW GAME, then KANTO highlighted');
      await ev(`${H}.press('a')`); await ev(`${H}.press('down')`);
      c.eq(await page.waitFor(`${H}.uv && ${H}.uv.state !== 'loading' && ${H}.uv.state`, { timeoutMs: 180000 }), 'ready', 'browser: Ultra Violet is ready');
      let at = 2;
      if (process.env.TACTICS_DEBUG) console.log('page tick before replay', await ev(`${H}.campaign().tick`), 'scene', await ev(`${H}.campaign().scene`), 'node ticks to ckpt1', d.rec.slice(2, checks[0].at).filter((x) => x[0] === 't').reduce((a, x) => a + x[1], 0), J(d.rec.slice(0, 12)));
      for (const k of checks) {
        const chunk = rec.slice(at, k.at); at = k.at;
        for (let i = 0; i < chunk.length; i += 400) await ev(`(() => { const H = ${H}; for (const [k, v] of ${JSON.stringify(chunk.slice(i, i + 400))}) { if (k === 'p') H.press(v); else H.tick(v); } return 1; })()`);
        await ev(`${H}.tick(0)`);
        const got = await ev(`(() => { const H = ${H}, c = H.campaign(), z = c.run && c.run.story ? c.run.story['${ZONE}'] : (c.pre && c.pre.S); return { scene: c.scene, hash: H.frameHash(), seen: z ? z.seen : [], vars: z ? z.vars : {} }; })()`);
        c.eq([got.scene, got.seen], [k.scene, k.seen], 'browser ' + k.name + ': the page is in the same scene with the same beats seen as Node');
        c.eq(got.vars, JSON.parse(JSON.stringify(k.vars)), 'browser ' + k.name + ': the same ROM vars');
        if (got.hash !== k.hash && process.env.TACTICS_DEBUG) { const pc = await ev(`${H}.campaign()`); const nc = k.c; const diff = (a, b, p = '') => { if (JSON.stringify(a) === JSON.stringify(b)) return []; if (a && b && typeof a === 'object' && typeof b === 'object') return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((x) => diff(a[x], b[x], p + '.' + x)); return [p + ' page=' + JSON.stringify(a).slice(0, 80) + ' node=' + JSON.stringify(b).slice(0, 80)]; }; console.log(k.name, diff(pc, nc).slice(0, 12).join('\n')); }
        // the deploy screen animates on the campaign's own tick, which on the page also counted the title frames before the test paused it: compared by state
        if (k.scene !== 'deploy') c.eq(got.hash, k.hash, 'browser ' + k.name + ': the page draws the same picture as Node (frame hash)');
        await page.screenshot(path.join(shots, 'phone_' + k.name + '.png'));
      }
      const saved = JSON.parse(await ev(`localStorage.getItem('tactics.campaign.v1')`) || 'null');
      c.ok(saved && saved.v === 10 && saved.run.story && typeof saved.run.story['kanto-uv'].flags === 'string', 'browser: the autosave is schema 10 (5 = the story, 6 = + the MART fields, 7 = the saves track, 8 = the story track\'s stage order, 9 = [ow-wild] + (ow-sight) the overworld encounters, [t5] 10 = the member\'s genes / own moves / PP / status) with the packed story');
      const words = await ev(`${H}.said()`);
      c.ok(words.some((s) => /TERRY/.test(s)), 'browser: the rival\'s ROM name was drawn');
    });
  } catch (e) {
    c.ok(false, 'the browser journey ran to the end', String((e && e.stack) || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}
console.log('screenshots: ' + shots);
c.finish();
