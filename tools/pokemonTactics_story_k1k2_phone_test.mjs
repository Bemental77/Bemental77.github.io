// tools/pokemonTactics_story_k1k2_phone_test.mjs -- THE KANTO STORY PART k1+k2 ON A PHONE (390x844, headless, muted): for every chapter of
// story.part.kanto-uv.k1k2.json, a saved run of the stages before it is CONTINUED and the chapter played in Node through the game's own entry points
// (pokemonTactics_story_walk.mjs) until its first beat is set off -- the ROM scene of an overworld chapter, the deploy screen of a world-map chapter's
// first stage -- with every press and tick recorded; then the page (pokemonTactics/index.html, the same save in localStorage) REPLAYS the recording
// and must reach the same story state (the scene, the map and cell, ROM vars, beats seen) and, in the overworld, draw the same picture (frame hash).
// Screenshots of the phone at the chapter card and at the first beat. Node part always; the browser part with TACTICS_BROWSER=1.
//   TACTICS_PORT=22160 TACTICS_CDP=22660 TACTICS_BROWSER=1 TACTICS_SHOTS=<dir> node tools/pokemonTactics_story_k1k2_phone_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, fnv, outDir, startServer, stopServer, reapLeaks, BASE, CDP0, sleep, J, tfile } from './pokemonTactics_lib.mjs';
import { buildStoryGame, ZONE } from './pokemonTactics_story_lib.mjs';
import { makeWalker } from './pokemonTactics_story_walk.mjs';

const c = makeCounter('story k1+k2 phone');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const R = G.regions[ZONE], B = R.storyMode.B;
const shots = process.env.TACTICS_SHOTS || outDir('story-k1k2-phone');
const part = JSON.parse(fs.readFileSync(tfile('story.part.kanto-uv.k1k2.json'), 'utf8'));
const K = makeWalker(G);
const sIdx = (sid) => R.story.stages.findIndex((st) => st.id === sid);
const snap = (d, name) => { const S = d.S(); return { name, at: d.rec.length, scene: d.c.scene, where: d.where(), hash: fnv(d.render().rgba), seen: S ? S.seen.slice() : [], vars: S ? { ...S.vars } : {} }; };

// Node: each chapter's recording
const runs = [];
for (const ch of part.chapters) {
  const k = Math.min(...ch.stages.map(sIdx));
  const d = K.cont(k, 7, { rec: true });   // CONTINUE (a), the chapter card dismissed
  const checks = [];
  // the recording's first action is CONTINUE (cont presses 'a', then plays the card): its checkpoint is the scene CONTINUE opens (a chapter card;
  // the world map for a world-map chapter whose card was shown when the last one ended)
  const d0 = K.cont(k, 7, { card: false });
  checks.push({ name: 'continue', at: 1, scene: d0.c.scene });
  c.eq(d.rec[0], ['p', 'a'], 'Node ' + ch.id + ': the recording opens with CONTINUE');
  const log = [];
  if (ch.walk && d.c.scene === 'world') { d.node(ch.node, (r) => r.id === 'story'); d.card(); }
  d.idle();   // the map's fade-in done
  checks.push(snap(d, 'start'));
  d.rec.push(['t', 0]);
  // an overworld chapter: stopped at the first ROM line its first beat shows (the line drawn, waiting for A); a world-map chapter: at its first stage's
  // deploy screen
  const STOP = {}; let armed = null;
  const scene0 = d.scene; d.scene = (answer, max, onFrame) => scene0(answer, max, (i) => { if (onFrame) onFrame(i); const v = armed && d.c.scene === 'ow' && d.view().ow; if (v && v.msg && (v.msg.more || v.msg.waiting)) throw STOP; });
  let first;
  try { first = ch.walk ? K.playWalk(d, ch, log, { first: true, before: (b) => { armed = b.id; } }) : K.playWorld(d, ch, log, { first: true }); }
  catch (e) { if (e !== STOP) throw e; first = armed + '_line'; }
  d.scene = scene0;
  checks.push(snap(d, 'first_' + first));
  d.rec.push(['t', 0]);
  c.ok(typeof first === 'string', 'Node ' + ch.id + ': the chapter\'s first beat is set off (' + first + ')', log.slice(-3).join(' | '));
  c.ok(['ow', 'deploy'].includes(d.c.scene), 'Node ' + ch.id + ': at the first beat the player is in its scene or its deploy screen (' + d.c.scene + ' @' + d.where() + ')');
  c.eq(B.active(d.S()) && B.active(d.S()).id, ch.id, 'Node ' + ch.id + ': the story is in the chapter');
  runs.push({ ch: ch.id, k, save: K.saveOf(k), rec: d.rec.slice(), checks });
}
console.log(runs.map((r) => r.ch + ' ' + r.rec.length + ' actions').join(', '));

if (process.env.TACTICS_BROWSER === '1') {
  const { withBrowser } = await import('./headless_cdp.mjs');
  let srv = null;
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
      await page.setViewport(390, 844, { mobile: true, dpr: 2 });
      const H = 'window.__tacticsHub', ev = (s) => page.eval(s);
      for (const run of runs) {
        await page.navigate(BASE + '/pokemonTactics/?seed=7');
        await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 });
        // (merge: [ow-wild]) OPTIONS > ENCOUNTERS: OFF, as the Node driver walks (pokemonTactics_story_lib.mjs makeDriver enc 'off')
        await ev(`localStorage.clear(); localStorage.setItem('tactics.campaign.v1', ${J(J(run.save))}); localStorage.setItem('tactics.encounters', 'off'); 1`);
        await page.navigate(BASE + '/pokemonTactics/?seed=7');
        const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 });
        c.eq(st, 'ready', 'browser ' + run.ch + ': the page boots with the saved Kanto run', await ev(`${H}.error`));
        c.eq(await ev(`${H}.uv && ${H}.uv.state`), 'ready', 'browser ' + run.ch + ': Ultra Violet is ready (the saved run is in Kanto)');
        await sleep(200);
        await ev(`${H}.pause(true)`);
        let at = 0;
        for (const k of run.checks) {
          const chunk = run.rec.slice(at, k.at); at = k.at;
          for (let i = 0; i < chunk.length; i += 400) await ev(`(() => { const H = ${H}; for (const [k, v] of ${JSON.stringify(chunk.slice(i, i + 400))}) { if (k === 'p') H.press(v); else H.tick(v); } return 1; })()`);
          await ev(`${H}.tick(0)`);
          const got = await ev(`(() => { const H = ${H}, c = H.campaign(), z = c.run && c.run.story ? c.run.story['${ZONE}'] : null; return { scene: c.scene, where: c.ow ? c.ow.map.group + '.' + c.ow.map.num + ' ' + c.ow.player.x + ',' + c.ow.player.y : c.scene, hash: H.frameHash(), seen: z ? z.seen : [], vars: z ? z.vars : {} }; })()`);
          if (k.name === 'continue') c.eq(got.scene, k.scene, 'browser ' + run.ch + ': CONTINUE opens the same scene as in Node (' + k.scene + ')');
          else {
            c.eq([got.scene, got.where, got.seen], [k.scene, k.where, k.seen], 'browser ' + run.ch + ' ' + k.name + ': the page is in the same scene, at the same cell, with the same beats seen as Node');
            const kv = JSON.parse(JSON.stringify(k.vars)), dv = [...new Set([...Object.keys(got.vars), ...Object.keys(kv)])].filter((v) => got.vars[v] !== kv[v]).map((v) => '0x' + (+v).toString(16) + ' page ' + got.vars[v] + ' node ' + kv[v]);
            c.eq(dv, [], 'browser ' + run.ch + ' ' + k.name + ': the same ROM vars');
            if (k.scene === 'ow') c.eq(got.hash, k.hash, 'browser ' + run.ch + ' ' + k.name + ': the page draws the same picture as Node (frame hash)');
          }
          await page.screenshot(path.join(shots, 'k1k2_' + run.ch + '_' + k.name + '.png'));
        }
      }
    });
  } catch (e) {
    c.ok(false, 'the browser journey ran to the end', String((e && e.stack) || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
  console.log('screenshots: ' + shots);
}
c.finish();
