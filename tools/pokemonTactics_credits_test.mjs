// tools/pokemonTactics_credits_test.mjs -- THE END CREDITS (pokemonTactics/js/credits.js, RULES.md "The end credits"): what the Johto Hall of Fame's
// ROM script starts with its last special (SoulGold `special 0x12E; waitstate`).
//   1. the ROM's credits table (ops.credits) decodes: its pages, every entry's text, the first page's title lines;
//   2. the ROM script: both of the Hall of Fame's endings run special 0x12E then waitstate, and the ops name 0x12E 'credits';
//   3. the credits state machine (pure): each Pokemon of the party with its cry, A goes on, START skips to THE END, B / A held speed the roll up,
//      the credits end by themselves;
//   4. PLAYED: the story at Lance beaten (the Hall of Fame's map, its map script armed) CONTINUEd: the ROM script runs, the credits play over the
//      overworld (the HALL OF FAME, every page, THE END) with a cry per Pokemon and the ROM's Hall of Fame / credits / end songs, then the script
//      goes on to its end and the story is played through; PNGs of each part; skipped with START, they end at once; the headless settle does not wait;
//   5. (TACTICS_BROWSER=1) the page, headless and muted, on a phone (390x844, touch) and a desktop window (1280x800): the same save CONTINUEd, the
//      same presses and frames as Node: the HALL OF FAME, a credits page, THE END and the story's end land in the same phase with the same picture
//      (frame hash) as Node; screenshots.
//   node tools/pokemonTactics_credits_test.mjs      TACTICS_PORT=26100 TACTICS_CDP=26600 TACTICS_BROWSER=1 node tools/pokemonTactics_credits_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, tfile, fnv, outDir, J, startServer, stopServer, reapLeaks, sleep, BASE, CDP0 } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, JOHTO } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('credits');
const { OPS_EMER } = await tmod('script_ops_emer.js');
const CR = await tmod('credits.js');
const P = await tmod('progress.js');
const A = await tmod('audio.js');
const { flagGet, flagSet } = await tmod('script_vm.js');
const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
const shots = process.env.TACTICS_SHOTS || outDir('credits');
const STARTER = 155;

const G = await buildJohtoGame({ parts: true });
const R = G.regions[JOHTO], M = R.storyMode, rom = R.kit.rom, pack = R.pack;
const N = R.story.stages.length;

// 1. the table
const at = OPS_EMER.credits;
c.ok(!!at && at.table > 0 && at.pages > 0 && at.per > 0, 'the ops name the ROM\'s credits table', J(at));
const pages = CR.creditsPages(rom, at);
c.eq(pages.length, at.pages, 'the table decodes to ' + at.pages + ' pages');
c.ok(pages.every((p) => p.length === at.per), 'every page has ' + at.per + ' lines');
const lines = pages.flat();
c.ok(lines.every((l) => l.addr === 0 || (l.addr > 0 && l.addr < rom.length)), 'every line\'s text is in the ROM (or the ROM\'s empty line)');
c.ok(lines.filter((l) => l.addr).length > 40, 'most lines carry a name (' + lines.filter((l) => l.addr).length + ')');
c.eq(pages[0].map((l) => l.title), [false, true, true, false, false], 'the first page: the game\'s name and "Credits", as titles');
c.ok(pages.slice(1).every((p) => p.some((l) => l.addr)), 'every page after the first has a line');
c.eq(CR.creditsPages(rom, { table: 0, pages: 1, per: 1 }), [], 'no table: no pages');
c.eq(CR.creditsPages(rom, { table: 0x100, pages: 1, per: 5 }), [], 'a table of pointers that are not the ROM\'s: no pages');
c.eq(CR.creditsPages(null, at), [], 'no ROM: no pages');

// 2. the ROM script
c.eq(OPS_EMER.specials[0x12e], 'credits', 'special 0x12E is the credits');
for (const a of [0x3d1239, 0x3d1282]) {
  // ...fadescreenspeed 1,24 (0x2e? site: bytes read below); special 0x12E (0x25 2E 01); waitstate (0x27)
  const k = [...rom.subarray(a, a + 16)];
  const s = k.findIndex((b, i) => b === 0x25 && k[i + 1] === 0x2e && k[i + 2] === 0x01);
  c.ok(s >= 0 && k[s + 3] === 0x27, 'the Hall of Fame\'s ending at 0x' + a.toString(16) + ' runs special 0x12E then waitstate', k.map((b) => b.toString(16)).join(' '));
}

// 3. the state machine
{
  const T = CR.CREDITS_T;
  const mons = [{ species: 155, level: 50, name: 'A' }, { species: 25, level: 40, name: 'B' }, { species: 0, level: 9 }, null];
  let st = CR.creditsStart(mons);
  c.eq([st.phase, st.mons.length], ['fame', 2], 'the credits open on the HALL OF FAME with the party\'s real Pokemon');
  const cries = [];
  const run = (n, held = null) => { for (let i = 0; i < n && !st.done; i++) for (const e of CR.creditsFrame(st, held, 3)) cries.push(e.species); };
  run(1);
  c.eq(cries, [155], 'the first Pokemon cries as it comes in');
  CR.creditsPress(st, 'a', 3);
  c.eq(st.i, 0, 'A does nothing while the Pokemon slides in');
  run(T.in); CR.creditsPress(st, 'a', 3); run(1);
  c.eq([st.phase, st.i, cries], ['fame', 1, [155, 25]], 'A then: the next Pokemon, with its cry');
  run(T.fame);
  c.eq(CR.creditsPhase(st), 'party', 'after the last Pokemon: the whole party');
  run(T.party);
  c.eq([st.phase, st.page], ['roll', 0], 'then the roll, from the first page');
  run(T.page / T.fast, { b: true });
  c.eq(st.page, 1, 'B held: the roll goes ' + T.fast + ' times as fast');
  run(T.page * 2);
  c.eq(st.phase, 'end', 'after the last page: THE END');
  CR.creditsPress(st, 'a', 3);
  c.ok(!CR.creditsOver(st), 'A does nothing at THE END at first');
  run(T.end);
  c.ok(CR.creditsOver(st), 'THE END ends by itself');
  st = CR.creditsStart(mons);
  CR.creditsPress(st, 'start', 3);
  c.eq(st.phase, 'end', 'START skips to THE END');
  run(T.endA); CR.creditsPress(st, 'start', 3);
  c.ok(CR.creditsOver(st), 'START at THE END ends the credits');
  st = CR.creditsStart([]);
  c.eq(st.phase, 'roll', 'no party: the credits open on the roll');
  c.eq([CR.pageLight(0), CR.pageLight(T.page / 2), CR.pageLight(T.page)], [0, 16, 0], 'a page fades in and out');
  c.ok(CR.creditsOver(null), 'no credits: over');
}

// 4. played
/** the story at Lance beaten: settled through every stage, the champion chapter reopened, on the Hall of Fame's map with its map script armed */
function hofSave() {
  const S = M.settle({ cleared: N, starter: STARTER, seed: 1 });
  S.done = S.done.filter((id) => id !== 'champion');
  S.seen = S.seen.filter((id) => id !== 'hall-of-fame');
  flagSet(S, 2585, false);
  S.vars[16514] = 6;
  S.chapterId = 'champion'; S.chapter = M.B.chapters.findIndex((ch) => ch.id === 'champion');
  S.at = { map: { group: 21, num: 6 }, x: 5, y: 12, dir: 'up' };
  const run = { starter: STARTER, roster: [150, 249, STARTER].map((sp) => P.newMember(pack, sp, 100)), cleared: N, at: 'indigo', bag: {}, region: 'johto', story: { [JOHTO]: S } };
  return P.encodeSave(run, null, 1);
}
const grab = (d, name) => {
  const r = d.render(), colours = new Set();
  for (let i = 0; i < r.rgba.length; i += 4 * 37) colours.add((r.rgba[i] << 16) | (r.rgba[i + 1] << 8) | r.rgba[i + 2]);
  c.ok(colours.size > 2, 'picture ' + name + ' is drawn (' + colours.size + ' colours sampled)');
  writePNG(path.join(shots, 'credits_' + name + '.png'), 480, 320, scaleRGBA(240, 160, r.rgba, 2).rgba);
};
const plan = A.buildSongPlan({ rom, G, manifest: JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8')) });
const save = hofSave();
{
  const d = makeDriver(G, 11, JOHTO);
  d.c = G.C.init({ seed: 11, saved: P.decodeSave(pack, save, N, G.saveWorld) }); d.press('a'); d.card();
  c.eq([d.c.scene, d.S().chapterId, d.where()], ['ow', 'champion', '21.6 5,12'], 'the save CONTINUEs in the Hall of Fame, the champion chapter open');
  const phases = new Set(), shot = new Set(), songs = [];
  let fame = 0;
  const r = d.scene(null, 30000, () => {
    const st = d.c.owCredits;
    if (!st) return;
    phases.add(st.phase);
    const s = A.songFor(d.c, plan), k = s ? s.key : '-';
    if (songs[songs.length - 1] !== st.phase + ' ' + k) songs.push(st.phase + ' ' + k);
    const key = st.phase + (st.phase === 'roll' ? st.page : st.phase === 'fame' ? st.i : '');
    if (!shot.has(key) && ((st.phase === 'roll' && st.t === CR.CREDITS_T.page / 2) || (st.phase !== 'roll' && st.t === 60))) {
      shot.add(key);
      if (st.phase !== 'roll' || st.page < 2 || st.page === pages.length - 1) grab(d, key);
      if (st.phase === 'fame') fame++;
    }
  });
  const fx = d.fx;
  const start = fx.find((e) => e.type === 'credits');
  c.ok(!!start, 'the Hall of Fame\'s script starts the credits', J(fx.map((e) => e.type).slice(-20)));
  c.eq(start && [start.party, start.pages], [3, pages.length], 'the credits carry the party and every page');
  c.eq([...phases], ['fame', 'party', 'roll', 'end'], 'the credits play the HALL OF FAME, the party, the roll and THE END, in order');
  c.eq(fame, 3, 'each Pokemon of the party is shown');
  c.eq(fx.filter((e) => e.type === 'owAudio' && e.kind === 'cry').map((e) => e.id), [150, 249, STARTER], 'each Pokemon cries as it comes in');
  c.ok(fx.some((e) => e.type === 'creditsEnd'), 'the credits end');
  const names = plan.names || {};
  const want = (title) => (names[title] != null ? 'sgsong:' + names[title] + '|' : '');
  c.ok(songs.length >= 3 && songs[0].startsWith('fame ') && songs.some((s) => s.startsWith('roll ')) && songs[songs.length - 1].startsWith('end '), 'a song per part', J(songs));
  for (const s of songs) c.ok(!s.endsWith(' -'), 'a song plays in ' + s.split(' ')[0]);
  c.eq(songs, [['fame', 'MUS-HALL-OF-FAME'], ['party', 'MUS-HALL-OF-FAME'], ['roll', 'MUS-CREDITS'], ['end', 'MUS-END']].map(([ph, t]) => ph + ' ' + want(t) + 'title'), 'the ROM\'s own songs: MUS-HALL-OF-FAME, MUS-CREDITS, MUS-END (named in the ROM\'s song table)');
  c.eq(r === 'idle' || r === 'world' || r === 'card', true, 'after the credits the scene ends (' + r + ')');
  d.idle();
  c.eq(d.c.owCredits || null, null, 'no credits left');
  c.ok(d.S().done.includes('champion') && d.S().seen.includes('hall-of-fame'), 'the Hall of Fame beat is seen, the champion chapter done');
  c.ok(flagGet(d.S(), 2585), 'the ROM script\'s own flag 2585 set');
  c.eq(d.S().chapterId, null, 'no chapter left: the Johto story is played through');
  c.eq(M.stops(), [], 'no command the VM does not know');
  console.log('credits played in ' + d.frames + ' frames, scene ' + d.c.scene);
}
// skipped with START
{
  const d = makeDriver(G, 11, JOHTO);
  d.c = G.C.init({ seed: 11, saved: P.decodeSave(pack, save, N, G.saveWorld) }); d.press('a'); d.card();
  for (let i = 0; i < 2000 && !d.c.owCredits; i++) { const v = d.view().ow; if (d.c.owNote || (v && v.msg && (v.msg.more || v.msg.waiting))) d.press('a'); else d.tick(); }
  c.ok(!!d.c.owCredits, 'the credits start (START run)');
  const f0 = d.frames;
  d.press('start');
  c.eq(d.c.owCredits && d.c.owCredits.phase, 'end', 'START: THE END');
  d.tick(CR.CREDITS_T.endA); d.press('start'); d.tick(2);
  c.eq(d.c.owCredits || null, null, 'START again ends the credits');
  d.scene(); d.idle();
  c.eq(d.S().chapterId, null, 'the story goes on to its end');
  c.ok(d.frames - f0 < 400, 'skipped, the credits take ' + (d.frames - f0) + ' frames');
}
// the headless settle (a save CONTINUEd past the Hall of Fame; a dry run) does not wait for the credits
{
  const S = M.settle({ cleared: N, starter: STARTER, seed: 1 });
  c.ok(S.done.includes('champion') && S.chapterId === null, 'settle through every stage plays the Hall of Fame headless and ends the story');
}
// 5. the page
if (process.env.TACTICS_BROWSER === '1') {
  // the Node plan: the save CONTINUEd from the page's frame counter, the presses and frames recorded, a check at each part of the credits
  const planOf = (tick0 = 0) => {
    const d = makeDriver(G, 11, JOHTO);
    d.c = G.C.init({ seed: 11, saved: P.decodeSave(pack, save, N, G.saveWorld) });
    d.c.tick = tick0 >>> 0;
    d.rec = [];
    const checks = [];
    const mark = (name) => { checks.push({ name, at: d.rec.length, hash: fnv(d.render().rgba), scene: d.c.scene, phase: d.c.owCredits ? d.c.owCredits.phase : null }); d.rec.push(['t', 0]); };
    d.press('a'); d.card();
    for (let i = 0; i < 3000 && !d.c.owCredits; i++) { const v = d.view().ow; if (d.c.owNote || (v && v.msg && (v.msg.more || v.msg.waiting))) d.press('a'); else d.tick(); }
    d.tick(60); mark('fame');
    for (let i = 0; i < 4000 && !(d.c.owCredits && d.c.owCredits.phase === 'roll' && d.c.owCredits.page === 1); i++) { if (d.c.owCredits && d.c.owCredits.t >= CR.CREDITS_T.in && d.c.owCredits.phase !== 'roll') d.press('a'); d.tick(); }
    d.tick(CR.CREDITS_T.page / 2); mark('roll');
    d.press('start'); d.tick(80); mark('end');
    d.press('start'); for (let i = 0; i < 3000 && d.c.scene === 'ow' && (d.running() || d.c.owCredits); i++) { const v = d.view().ow; if (d.c.owNote || (v && v.msg && (v.msg.more || v.msg.waiting))) d.press('a'); else d.tick(); }
    d.tick(30); mark('after');
    return { rec: d.rec, checks };
  };
  const p0 = planOf();
  c.eq(p0.checks.map((k) => k.phase), ['fame', 'roll', 'end', null], 'the plan reaches the HALL OF FAME, a page, THE END and the end');
  const { withBrowser } = await import('./headless_cdp.mjs');
  let srv = null;
  try {
    srv = await startServer();
    for (const [arm, opts] of [['phone', { width: 390, height: 844, mobile: true }], ['desktop', { width: 1280, height: 800, mobile: false }]]) {
      await withBrowser({ port: CDP0 + (arm === 'phone' ? 0 : 1), ...opts, lock: false }, async (page) => {
        if (opts.mobile) await page.setViewport(390, 844, { mobile: true, dpr: 2 });
        const H = 'window.__tacticsHub', ev = (s) => page.eval(s);
        const boot = async () => { await page.navigate(BASE + '/pokemonTactics/?seed=11'); const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 }); c.eq(st, 'ready', arm + ': the page boots', await ev(`${H}.error`)); await sleep(300); };
        await boot();
        await ev(`localStorage.clear(); localStorage.setItem('tactics.campaign.v1', ${J(save)}); 1`);
        await boot(); await ev(`${H}.pause(true)`);
        const p = planOf(await ev(`${H}.campaign().tick`));
        let at = 0;
        for (const k of p.checks) {
          const chunk = p.rec.slice(at, k.at); at = k.at;
          for (let i = 0; i < chunk.length; i += 400) await ev(`(() => { const H = ${H}; for (const [k, v] of ${J(chunk.slice(i, i + 400))}) { if (k === 'p') H.press(v); else H.tick(v); } return 1; })()`);
          await ev(`${H}.tick(0)`);
          const got = await ev(`(() => { const H = ${H}, c = H.campaign(); return { scene: c.scene, phase: c.owCredits ? c.owCredits.phase : null, hash: H.frameHash() }; })()`);
          c.eq([got.scene, got.phase], [k.scene, k.phase], arm + ' ' + k.name + ': the page is in the same scene and part of the credits as Node');
          c.eq(got.hash, k.hash, arm + ' ' + k.name + ': the page draws the same picture as Node (frame hash)');
          await page.screenshot(path.join(shots, arm + '_credits_' + k.name + '.png'));
        }
        c.eq(page.errors.filter((e) => !/favicon/.test(e)), [], arm + ': no page errors');
      });
    }
  } catch (e) {
    c.ok(false, 'the browser journey ran to the end', String((e && e.stack) || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}
c.finish();
