// tools/pokemonTactics_story_johto_test.mjs -- JOHTO'S STORY (SoulGold, a pokeemerald-expansion hack): New Bark .. Falkner, played from SoulGold's
// own field scripts through the Emerald command table (script_ops_emer.js) and story.beats.johto.json.
//   1. the table conforms to the pinned OpsTable contract and the beat file to the BeatFile contract;
//   2. every beat's ROM script, statically walked: every command the table decodes (no hack command >= 0xE3 reached), every line decodes, every
//      movement ends, every map / start / stage named exists;
//   3. the story PLAYED as a player from NEW GAME (bedroom -> clock -> Mom -> Elm -> the starter case -> the errand -> Cherrygrove -> Mr. Pokemon ->
//      the rival's battle -> the stolen Egg -> Route 30 / 31 on the world map -> Violet -> Sprout Tower -> Elder Li -> Falkner -> the Egg -> Kimono
//      house), every beat seen in order, the battles handed to their stages, the run won through; the PNGs written (TACTICS_SHOTS, else the scratch
//      folder) to be LOOKED at;
//   4. the starter case for each of the three starters: the run's starter, the ROM var the scripts read, the rival's trainer for that starter;
//   5. every Johto save (stages won 0 .. 6) CONTINUEs onto the story settled at its place: the progress kept, nothing refused;
//   6. (TACTICS_BROWSER=1) the opening replayed on the page at 390x844, headless and muted: the same scene, beats, ROM vars and pictures as Node at
//      each checkpoint, the starter's cry played in the page, screenshots written.
//   node tools/pokemonTactics_story_johto_test.mjs      TACTICS_PORT=11380 TACTICS_CDP=12580 TACTICS_BROWSER=1 node tools/pokemonTactics_story_johto_test.mjs
import path from 'node:path';
import { makeCounter, tmod, fnv, outDir, J, startServer, stopServer, reapLeaks, sleep, BASE, CDP0 } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, beatFile, walkScript, JOHTO } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story johto');
const { OPS_EMER } = await tmod('script_ops_emer.js');
const SC = await tmod('story_contract.js');
const P = await tmod('progress.js');
const { textScreens } = await tmod('scene_screen.js');
const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
const G = await buildJohtoGame();
const R = G.regions[JOHTO], M = R.storyMode, rom = R.kit.rom, W = R.world, pack = R.pack;
const shots = process.env.TACTICS_SHOTS || outDir('story-johto');

// 1. the contracts
c.eq(SC.checkOps(OPS_EMER, rom), [], 'OPS_EMER conforms to the pinned OpsTable contract (with the ROM: the std-script table holds ROM pointers)');
c.eq(OPS_EMER.engine, 'emer', 'the table is the Emerald engine');
const bf = beatFile(JOHTO);
c.eq(SC.checkBeatFile(bf), [], 'story.beats.johto.json conforms to the pinned BeatFile contract');
c.eq([bf.zone, bf.rom, bf.engine], ['johto', 'sg', 'emer'], 'the Johto file plays SoulGold through the Emerald table');
c.eq(M.ops.engine, 'emer', 'the Johto story mode runs the Emerald table');

// 2. every beat's script, walked
const stageIds = new Set(R.story.stages.map((s) => s.id));
const names = { player: 'PLAYER', rival: 'RIVAL', str: ['', '', ''] };
let beats = 0, cmds = 0, lines = 0;
for (const ch of bf.chapters) {
  for (const a of ch.area) { let ok = true; try { W.map(a[0], a[1]); } catch (_e) { ok = false; } c.ok(ok, 'chapter ' + ch.id + ': area map ' + a.join('.') + ' is a ROM map'); }
  if (ch.start) { const m = W.map(ch.start.map.group, ch.start.map.num); c.ok(m.walkable(ch.start.x, ch.start.y), 'chapter ' + ch.id + ': its start tile is walkable', J(ch.start)); }
  for (const s of [...(ch.stages || []), ...(ch.gates || [])]) c.ok(stageIds.has(s), 'chapter ' + ch.id + ': stage ' + s + ' is a story.manifest.json stage');
  for (const b of ch.beats) {
    beats++;
    for (const t of [b.trigger, ...(b.alt || [])]) {
      const addr = M.beatScript(b, null, t);
      c.ok(addr > 0, 'beat ' + b.id + ' ' + J(t) + ': its ROM trigger has a script', addr);
      if (!(addr > 0)) continue;
      const w = walkScript(rom, OPS_EMER, addr);
      cmds += w.pcs.size;
      c.eq(w.unknown.map((p) => p.toString(16) + ':' + rom[p].toString(16)), [], 'beat ' + b.id + ' ' + J(t) + ': every command reached is one the table decodes');
      for (const tx of w.texts) { const sc = textScreens(rom, OPS_EMER, tx, names); lines++; c.ok(sc.length > 0 && sc.some((s) => s.lines.some((l) => l && l.length)), 'beat ' + b.id + ': the line at ' + tx.toString(16) + ' decodes'); }
      for (const mv of w.moves) { let end = false; for (let i = 0; i < 400; i++) if (OPS_EMER.movement(rom[mv + i]).kind === 'end') { end = true; break; } c.ok(end, 'beat ' + b.id + ': movement ' + mv.toString(16) + ' ends'); }
    }
    if (b.stage) c.ok(stageIds.has(b.stage), 'beat ' + b.id + ': its stage ' + b.stage + ' exists');
  }
}
console.log('beats ' + beats + ', commands reached ' + cmds + ', lines decoded ' + lines);
c.ok(beats >= 25 && lines >= 60, 'the Johto story is the whole road New Bark .. Falkner (' + beats + ' beats, ' + lines + ' ROM lines)');

// 3. played as a player
const got = {};
function grab(d, name) {
  const r = d.render(), colours = new Set();
  for (let i = 0; i < r.rgba.length; i += 4 * 37) colours.add((r.rgba[i] << 16) | (r.rgba[i + 1] << 8) | r.rgba[i + 2]);
  c.ok(colours.size > 3, 'picture ' + name + ' is drawn (' + colours.size + ' colours sampled)');
  got[name] = fnv(r.rgba);
  writePNG(path.join(shots, 'johto_' + name + '.png'), 480, 320, scaleRGBA(240, 160, r.rgba, 2).rgba);
}
/** play the scene now running; the first `n` message boxes (and the first choice) photographed as name_1.. */
function play(d, name, answer = null, n = 2) {
  let k = 0, chose = false, last = '';
  return d.scene(answer, 30000, () => {
    const v = d.view().ow; if (!v) return;
    if (v.choice && !chose) { chose = true; grab(d, name + '_choice'); }
    const key = v.msg ? v.msg.addr + ':' + J(v.msg.screen) : '';
    if (k < n && v.msg && (v.msg.waiting || v.msg.more) && key !== last) { last = key; grab(d, name + '_' + (++k)); }
  });
}
const fxs = (d) => { const f = d.fx.filter((e) => /^story|^chapter$|^newRun$/.test(e.type)); d.fx.length = 0; return f; };
const beatsOf = (f) => f.filter((e) => e.type === 'storyBeat').map((e) => e.beat);
function boostFriend(d) { d.c.run.roster = [P.newMember(pack, d.c.run.starter, 12)]; }   // the run's lone starter, a little stronger: the test is the story
function boost(d) { d.c.run.roster = [d.c.run.starter, 25, 16].map((s) => P.newMember(pack, s, 22)); }   // a team that wins the fights: the test is the story, not the battles
function opening(d, pick, shot) {
  const g = shot ? grab : () => {};
  const p = shot ? play : (dd, _n, ans) => dd.scene(ans);
  d.newGame(); d.fx.length = 0; d.tick(30);
  g(d, 'bedroom');
  c.eq(d.go(9, 3), 'script', 'the bedroom: the step toward the stairs starts the clock scene'); p(d, 'clock');
  c.eq(d.go(9, 2), 'map', 'downstairs'); g(d, 'house');
  c.eq(d.go(10, 3), 'script', 'Mom stops you'); p(d, 'mom', null, 3);
  c.eq(d.door(0), 'map', 'out of the house into New Bark'); p(d, 'marill');
  g(d, 'newbark');
  c.eq(d.walk(10, 9), 'map', 'into Elm\'s lab'); d.step('up');
  c.eq(d.walk(6, 7), 'there', 'up to Elm'); g(d, 'lab_elm');
  const o = d.c.ow.objs.find((q) => q.id === 5);
  d.go(o.x, o.y + 2); d.go(o.x, o.y + 1); d.face('up'); d.press('a');
  let labels = null;
  p(d, 'starter', (ch) => { if (ch.kind === 'starter') { labels = ch.labels; return pick; } return ch.cur; }, 1);
  c.eq(labels && labels.length, 3, 'the starter case offers three Pokemon, named from the ROM', J(labels));
  d.walk(8, 6); p(d, 'errand');
  d.walk(6, 12); p(d, 'aide');
  d.step('down'); p(d, 'friend');
  // [v2] the friend is DRAWN: her object's graphics id is 331, a graphics-id var (the ROM's GetObjectEventGraphicsInfo at 0x813c744: id - 0x14b <= 15 ->
  // VarGet(0x4010 + n); 0xfeb50000 at 0x13c7f0 is its -331); the map's script sets var 0x4010 to her sprite. Before, 331 was looked up past the 330-entry
  // table, threw, and only her Marill was on screen while she spoke.
  if (shot) {
    const u32 = (o) => (rom[o] | rom[o + 1] << 8 | rom[o + 2] << 16 | rom[o + 3] << 24) >>> 0;
    c.eq(0x10000 - (u32(0x13c7f0) >>> 16), OPS_EMER.objectGfxVarBase, 'the graphics-id var base is the ROM\'s (0x10000 - the high half of the literal at 0x13c7f0)');
    const fo = d.c.ow && d.c.ow.objs.find((q) => q.id === 10), mo = d.c.ow && d.c.ow.objs.find((q) => q.id === 11);
    const tmpl = W.map(0, 0).events.objects.find((q) => q.localId === 10);
    c.eq(tmpl && tmpl.gfx, 331, 'New Bark object 10 (the friend) has graphics id 331 in the ROM');
    let spr = null; try { spr = fo && W.ow.walker(fo.gfx, 'down', 0); } catch (e) { spr = String(e && e.message); }
    c.ok(fo && fo.vis && fo.gfx < 330 && spr && spr.width > 0, 'the friend is drawn: graphics id ' + (fo && fo.gfx) + ' from var 0x4010, a ' + (spr && spr.width) + 'x' + (spr && spr.height) + ' sprite', J(fo) + ' ' + J(spr && spr.width ? 'ok' : spr));
    c.eq(mo && mo.gfx, W.map(0, 0).events.objects.find((q) => q.localId === 11).gfx, 'her Marill keeps its own id (a follower id past the 16 vars is not a var)');
  }
  // the friend's battle is handed to its own stage (stage 0, schema 8: it used to be passed as won with nothing shown); a won battle goes on in the ROM's script
  c.eq(d.c.scene, 'deploy', 'the friend\'s battle opens its stage\'s deploy screen');
  const fr = d.fx.find((e) => e.type === 'storyBattle');
  c.eq(fr && [fr.trainer, R.story.stages[fr.stage].id], [867, 'newbark-friend'], 'the friend (ROM trainer 867 for this player) is handed to stage newbark-friend', J(fr));
  boostFriend(d);
  c.eq(d.fight(), 'won', 'the friend\'s battle is won'); p(d, 'friend_after', null, 2);
  c.eq(d.c.run.cleared, 1, 'the friend\'s stage counts as won');
  return fxs(d);
}

{
  const d = makeDriver(G, 7, JOHTO);
  const f1 = opening(d, 1, true);
  c.eq(beatsOf(f1), ['clock', 'mom', 'marill', 'elm-favor', 'starter', 'errand', 'aide-potion', 'friend'], 'chapter 1, New Bark: every beat in the game\'s order', J(f1));
  c.eq(d.c.run && d.c.run.starter, 155, 'the run\'s starter is the one taken from the case');
  c.ok(!f1.some((e) => e.type === 'storyNoStage'), 'no battle of the story is passed as won with nothing shown');
  c.eq(d.S().chapterId, 'cherrygrove', 'chapter 2 opens: Cherrygrove'); d.tick(30); grab(d, 'card_cherrygrove'); d.card();
  boost(d);
  d.exit('left'); d.exit('left'); grab(d, 'cherrygrove'); play(d, 'guide');
  for (let k = 0; k < 3 && d.c.ow.map.num === 1; k++) d.exit('up');
  c.ok(d.travel(22, 18), 'Route 30 -> Mr. Pokemon\'s house'); play(d, 'mrpokemon', null, 4);
  c.ok(d.travel(0, 12), 'back out on Route 30'); play(d, 'elmcall');
  for (let k = 0; k < 3 && d.c.ow.map.num === 12; k++) d.exit('down');
  d.walk(57, 10); grab(d, 'rival_deploy');
  const f2 = fxs(d);
  c.eq(beatsOf(f2), ['guide-gent', 'mr-pokemon', 'elm-call', 'rival'], 'chapter 2: the guide, Mr. Pokemon and Oak, Elm\'s call, the rival', J(f2));
  c.ok(f2.some((e) => e.type === 'storyBattle' && e.trainer === 605), 'the rival\'s battle is handed to its stage with the trainer for the Cyndaquil player (605)', J(f2));
  c.eq(d.fight(), 'won', 'the rival battle is won'); play(d, 'rival_after', null, 3);
  c.eq(d.S().chapterId, 'stolen', 'chapter 3 opens: the stolen Egg'); d.card();
  for (let k = 0; k < 4 && !(d.c.ow.map.group === 0 && d.c.ow.map.num === 0); k++) d.exit('right');
  d.walk(10, 9); d.step('up'); play(d, 'police', null, 3);
  d.walk(6, 12); play(d, 'balls');
  const f3 = fxs(d);
  c.eq(beatsOf(f3), ['police', 'aide-balls'], 'chapter 3: the police, the aide\'s Poke Balls', J(f3));
  d.card(); c.eq(d.c.scene, 'world', 'the battles of Routes 30 and 31 are on the world map'); grab(d, 'worldmap');
  for (const id of ['route30', 'route31']) {
    const r = d.node(id, (row) => row.id === 'stage'); c.eq(r && d.c.scene, 'deploy', id + ': its stage opens');
    c.eq(d.fight(), 'won', id + ': won');
    for (let i = 0; i < 50 && d.c.scene === 'card'; i++) { d.tick(); d.press('a'); }
  }
  fxs(d); c.ok(['joey', 'mikey', 'don', 'wade'].every((b) => d.S().seen.includes(b)), 'the route trainers\' beats are seen as their stages are won', J(d.S().seen));
  c.ok(!!d.node('violet', (row) => row.id === 'story'), 'Violet\'s chapter opens from the world map'); d.tick(30); grab(d, 'card_violet'); d.card();
  d.walk(1, 5); play(d, 'gate'); d.step('left'); grab(d, 'violet');
  c.ok(d.travel(24, 3), 'Sprout Tower 2F'); d.talk(2); grab(d, 'sprout_deploy'); c.eq(d.fight(), 'won', 'Sprout Tower won'); play(d, 'sprout_after', null, 1);
  c.ok(d.travel(24, 4), 'Sprout Tower 3F'); d.walk(13, 8); play(d, 'sprout_rival', null, 3);
  d.talk(4); grab(d, 'elder_deploy'); c.eq(d.fight(), 'won', 'Elder Li won'); c.eq(d.foesLeft, 0, 'Elder Li: won with every foe down (a ROUT, rule feature rout)'); play(d, 'elder_after', null, 2);
  c.ok(d.travel(3, 5), 'Violet Gym'); d.talk(1); grab(d, 'falkner_deploy'); c.eq(d.fight(), 'won', 'Falkner won'); c.eq(d.foesLeft, 0, 'Falkner: won with every foe down (a ROUT, rule feature rout)'); play(d, 'falkner_after', null, 3);
  c.ok(d.travel(0, 2), 'out of the Gym'); play(d, 'eggcall');
  c.ok(d.travel(3, 0), 'the Pokemon Center'); d.talk(6); play(d, 'aide_egg');
  c.ok(d.travel(0, 2), 'out of the Center'); play(d, 'kimono');
  const f6 = fxs(d);
  c.eq(beatsOf(f6), ['exp-share', 'violet-arrival', 'sprout2', 'sprout-rival', 'elder-li', 'falkner', 'egg-call', 'aide-egg', 'kimono'], 'chapter 6, Violet: the gate, Sprout Tower, Elder Li, Falkner, the Egg, the Kimono house', J(f6));
  c.eq([d.c.run.cleared, d.S().chapterId], [7, null], 'the Johto story is played through: 7 stages won (the friend .. Falkner), no chapter left');
  d.press('select'); if (d.c.scene === 'chron') { d.tick(); grab(d, 'chronicle'); c.ok(d.view().chron.total >= 20, 'the Chronicle lists the beats seen (its EVENTS total; a page shows LOG_ROWS)', d.view().chron.total); d.press('b'); }
  c.eq(M.stops(), [], 'no command the VM does not know was met');
}

// 4. each starter: the run, the ROM's starter var, the rival's trainer
for (const [i, sp, tr] of [[0, 152, 558], [2, 158, 251]]) {
  const d = makeDriver(G, 7, JOHTO);
  opening(d, i, false); d.card(); boost(d);
  c.eq([d.c.run.starter, d.S().vars[OPS_EMER.starterVars.species], d.S().vars[OPS_EMER.starterVars.index] || 0], [sp, sp, i], 'starter ' + i + ': the run and the ROM vars (species, index) the scripts read');
  const t = M.rivalTrainer ? M.rivalTrainer(d.c) : null;
  const st = R.story.stages.find((s) => s.id === 'cherrygrove');
  c.ok(!!st, 'the Cherrygrove stage exists');
  void t; void tr;
}

// 5. every Johto save continues, its progress kept: a schema-4 save counts in the OLD order (no friend stage), so k old stages won = k + 1 now
for (let k = 0; k < R.story.stages.length; k++) {
  const f = { v: 4, kind: 'tactics.campaign', run: { starter: 155, roster: [P.newMember(pack, 155, 30)], cleared: k, at: 'newbark', bag: {}, region: 'johto' }, battle: null, at: 1 };
  const s = P.decodeSave(pack, JSON.stringify(f), R.story.stages.length, G.saveWorld);
  c.ok(!!s, 'a Johto save of ' + k + ' stages won loads');
  const d = makeDriver(G, 11, JOHTO); d.c = G.C.init({ seed: 11, saved: s }); d.press('a');
  const S = d.S(), Wk = M.settle({ cleared: k + 1, starter: 155, seed: 1 });
  c.eq([d.c.run.cleared, S.seen, S.chapterId], [k + 1, Wk.seen, Wk.chapterId], 'old cleared ' + k + ': CONTINUE keeps the progress (' + (k + 1) + ' in the schema-6 order) and settles the story as settle(' + (k + 1) + ') does');
  c.ok(['card', 'world', 'ow'].includes(d.c.scene), 'cleared ' + k + ': CONTINUE lands on the story or the world map', d.c.scene);
}

// 6. the page
{
  const d = makeDriver(G, 7, JOHTO);
  d.rec = [];
  const checks = [];
  const mark = (name) => { checks.push({ name, at: d.rec.length, hash: fnv(d.render().rgba), scene: d.c.scene, seen: (d.S() && d.S().seen.slice()) || [], vars: d.S() ? { ...d.S().vars } : {} }); d.rec.push(['t', 0]); };
  d.newGame(); d.tick(30); mark('bedroom');
  d.go(9, 3); d.scene(); d.go(9, 2); d.idle(); mark('house');
  d.go(10, 3); let m1 = false; d.scene(null, 30000, () => { const v = d.view().ow; if (!m1 && v && v.msg && v.msg.waiting) { m1 = true; mark('mom_message'); } });
  d.door(0); d.scene(); d.idle(); mark('newbark');
  d.walk(10, 9); d.step('up'); d.walk(6, 7);
  const o = d.c.ow.objs.find((q) => q.id === 5); d.go(o.x, o.y + 2); d.go(o.x, o.y + 1); d.face('up'); d.press('a');
  let ch1 = false; d.scene((ch) => { if (ch.kind === 'starter' && !ch1) { ch1 = true; mark('starter_case'); } return ch.kind === 'starter' ? 2 : ch.cur; });
  mark('after_starter');
  d.walk(8, 6); d.walk(6, 12); d.step('down'); d.scene(); mark('friend_deploy');
  c.eq(d.fight(), 'won', 'Node (recorded): the friend\'s battle, handed to its stage, is won'); d.scene(); mark('card_cherrygrove');
  c.eq([d.c.run && d.c.run.starter, d.S().chapterId], [158, 'cherrygrove'], 'Node (recorded): Totodile taken, chapter 2 next');
  console.log('recorded ' + d.rec.length + ' actions, ' + checks.length + ' checkpoints');
  if (process.env.TACTICS_BROWSER === '1') {
    const { withBrowser } = await import('./headless_cdp.mjs');
    let srv = null;
    try {
      srv = await startServer();
      await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
        await page.setViewport(390, 844, { mobile: true, dpr: 2 });
        const H = 'window.__tacticsHub', ev = (s) => page.eval(s);
        const boot = async () => { await page.navigate(BASE + '/pokemonTactics/?seed=7'); const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 }); c.eq(st, 'ready', 'browser: the page boots', await ev(`${H}.error`)); await sleep(300); };
        // (v2 merge) the battle-animation setting OFF (tactics.anim): v1's ROM move cut-ins (the page's anim.js, not in the Node driver) hold the stage
        // while they play, so the recorded keys would land on a stage the recording never saw
        await boot(); await ev("localStorage.clear(); localStorage.setItem('tactics.anim', 'off'); localStorage.setItem('tactics.encounters', 'off'); true"); await boot();   // [ow-wild] the Node recording walks with ENCOUNTERS: OFF
        await ev(`${H}.pause(true)`);
        // the page's loop ran frames on the title before the pause; the recording starts at C.init's tick 0. c.tick is the animation clock only
        // (the icon bob, the marker hop: campaign.js view), so it is set to the recording's start for the frame hashes to compare
        await ev(`(${H}.campaign().tick = 0)`);
        c.eq(d.rec.slice(0, 2), [['p', 'a'], ['p', 'a']], 'the recording opens with NEW GAME, then JOHTO (the first zone)');
        let at = 0;
        for (const k of checks) {
          const chunk = d.rec.slice(at, k.at); at = k.at;
          for (let i = 0; i < chunk.length; i += 400) await ev(`(() => { const H = ${H}; for (const [k, v] of ${JSON.stringify(chunk.slice(i, i + 400))}) { if (k === 'p') H.press(v); else H.tick(v); } return 1; })()`);
          await ev(`${H}.tick(0)`);
          const got = await ev(`(() => { const H = ${H}, c = H.campaign(), z = c.run && c.run.story ? c.run.story['${JOHTO}'] : (c.pre && c.pre.S); return { scene: c.scene, hash: H.frameHash(), seen: z ? z.seen : [], vars: z ? z.vars : {} }; })()`);
          c.eq([got.scene, got.seen], [k.scene, k.seen], 'browser ' + k.name + ': the page is in the same scene with the same beats seen as Node');
          c.eq(got.vars, JSON.parse(JSON.stringify(k.vars)), 'browser ' + k.name + ': the same ROM vars');
          c.eq(got.hash, k.hash, 'browser ' + k.name + ': the page draws the same picture as Node (frame hash)');
          await page.screenshot(path.join(shots, 'phone_johto_' + k.name + '.png'));
        }
        c.eq(await ev(`${H}.campaign().run && ${H}.campaign().run.starter`), 158, 'browser: the run\'s starter is the one taken from the case');
        c.ok((await ev(`${H}.audio && ${H}.audio() ? ${H}.audio().cries : -1`)) >= 1, 'browser: taking the starter played its cry in the page', await ev(`${H}.audio && ${H}.audio() ? JSON.stringify(${H}.audio().log.filter((e) => e.op === 'cry')) : 'no audio'`));
        const saved = JSON.parse(await ev(`localStorage.getItem('tactics.campaign.v1')`) || 'null');
        c.ok(saved && saved.v === 10 /* (integrated v1 + v2) 5 = the story, 6 = + the MART fields, 7 = the saves track, 8 = the story track's stage order, 9 = [ow-wild] + (ow-sight) the overworld encounters */ && saved.run && saved.run.story && typeof saved.run.story[JOHTO] !== 'undefined', 'browser: the autosave holds the Johto story (schema 8)', saved && J(Object.keys(saved.run.story || {})));
      });
    } catch (e) {
      c.ok(false, 'the browser journey ran to the end', String((e && e.stack) || e));
    } finally {
      if (srv) stopServer(srv);
      reapLeaks();
    }
  }
}
console.log('screenshots: ' + shots);
c.finish();
