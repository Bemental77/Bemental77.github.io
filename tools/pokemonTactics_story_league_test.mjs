// tools/pokemonTactics_story_league_test.mjs -- JOHTO'S STORY, THE LEAGUE (story.part.johto-league.json): after Dragon's Den to the Hall of Fame --
// Elm's Master Ball, Silver thrown out of the Dance Theater, the five Kimono Girls, Ho-Oh on the Tin Tower roof (Lugia in the Whirl Islands: the
// Radio Director's other wing), Routes 27 and 26, the Victory Road gate, the rival in Victory Road, Will, Koga, Bruno, Karen, Lance and the Hall of
// Fame -- every beat the ROM's own script on the ROM's own map.
//   1. the part conforms: the manifest names it after j3's, it is placed after the j3 part ('@prev' = Dragon's Den's chapter), the merged story is a
//      BeatFile, the game plays its chapters and stages in order;
//   2. every beat's ROM script statically walked: every command decodes, every line decodes, every movement ends; the researched ROM offsets are lines
//      or commands of the beats' scripts (numbers only, never the text);
//   3. every stage of the part is built from its ROM map with its ROM trainers and BEGINS (every unit has a spawn cell);
//   4. the Victory Road rival for each starter: the ROM script's own pick (var 0x4023) hands the trainer the part names;
//   5. the story PLAYED as a player from the end of Dragon's Den to the Hall of Fame (pokemonTactics_story_league_autoplay.mjs): every chapter, every
//      beat that is not optional seen, every stage won, no command the VM does not know; the ROM's own state at the end; PNGs at each chapter;
//   6. every Johto save in the part's range CONTINUEs onto the story settled at its place;
//   7. (TACTICS_BROWSER=1) the page, 390x844, headless and muted: a save at the start of each chapter CONTINUEd on the page lands on the same scene,
//      beats, ROM vars and picture as Node, the card played through and compared again; screenshots.
//   node tools/pokemonTactics_story_league_test.mjs      TACTICS_PORT=26100 TACTICS_CDP=26600 TACTICS_BROWSER=1 node tools/pokemonTactics_story_league_test.mjs
//
// THE SEAM: the chapters before this part are other builders' (j1 / j2 parts live on their branches; j3's part is in this tree). The start of the
// playthrough is the state those chapters leave: the story settled through every stage before this part (the ROM's scripts run headless) with the
// chapters before this part counted done, and the Rising Badge flag (0x99A, set by the Dragon's Den elder's script at 0x39291C) set when the settle
// did not reach it. What was filled in is printed as SEAM lines. The playthrough's team is six L100 Pokemon (species ids 150, 384, 383, 382, 249 and
// the starter): a test fixture standing for a player's team at the League, not a claim about balance.
// SITE CHOICES the part makes (each named in the part's chapters): Route 27's Jose (T617, on a land patch reached only by Surf from the others) is not a
// stage; Victory Road 1F / 2F are not walked: the rival's chapter opens on 3F, the floor his ROM scene is on, once the gate's script has run; the
// Ho-Oh / Lugia encounter special 0x158 is a no-op (no legendary battle), the legend's flag 0x2AF is the ROM script's own setflag; the credits
// (special 0x12E) play before the Hall of Fame's ROM script runs to its end (pokemonTactics_credits_test.mjs). The Kanto post-game (Elm's Mt. Silver call, S.S. Aqua, the Kanto
// gyms, Mt. Silver) is not in this part.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, tfile, fnv, outDir, J, startServer, stopServer, reapLeaks, sleep, BASE, CDP0 } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, beatFile, walkScript, mergedStory, JOHTO } from './pokemonTactics_story_lib.mjs';
import { createAutoplay } from './pokemonTactics_story_league_autoplay.mjs';

const c = makeCounter('story league');
const { OPS_EMER } = await tmod('script_ops_emer.js');
const SC = await tmod('story_contract.js');
const P = await tmod('progress.js');
const { mapConnections } = await tmod('town.js');
const { flagGet, flagSet } = await tmod('script_vm.js');
const { textScreens } = await tmod('scene_screen.js');
const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
const shots = process.env.TACTICS_SHOTS || outDir('story-league');
const t0 = Date.now();
const STARTER = 155;
const PART = 'story.part.johto-league.json';

// 1. the part
const SM = JSON.parse(fs.readFileSync(tfile('story.manifest.json'), 'utf8'));
c.ok(SM.regions.johto.parts.includes(PART), 'story.manifest.json names the League part for Johto', J(SM.regions.johto.parts));
const part = JSON.parse(fs.readFileSync(tfile(PART), 'utf8'));
c.eq([part.schema, part.zone, part.part], [1, 'johto', 'johto-league'], 'the part is a schema-1 Johto part');
const others = SM.regions.johto.parts.filter((f) => f !== PART).map((f) => JSON.parse(fs.readFileSync(tfile(f), 'utf8')));
c.ok(others.every((o) => (o.order || 0) < part.order), 'the part is placed after every other Johto part (order ' + part.order + ')', J(others.map((o) => [o.part, o.order])));
c.eq(part.chapters[0].requires, ['@prev'], 'the part\'s first chapter waits for the chapter before it (Dragon\'s Den\'s, whichever part made it)');
const own = beatFile(JOHTO);
const ap = await mergedStory(SM, { [JOHTO]: own });
const bf = ap.beatFiles[JOHTO];
c.ok(ap.merged[JOHTO] && ap.merged[JOHTO].includes('johto-league'), 'the part merges onto the zone\'s story', J(ap.merged));
c.eq(SC.checkBeatFile(bf), [], 'the Johto story with the parts merged is a BeatFile');
const firstAt = bf.chapters.findIndex((ch) => ch.id === part.chapters[0].id);
c.eq(bf.chapters[firstAt].requires, [bf.chapters[firstAt - 1].id], 'the part\'s first chapter requires the chapter merged before it (' + bf.chapters[firstAt - 1].id + ')');
c.eq(bf.chapters.slice(firstAt).map((ch) => ch.id), part.chapters.map((ch) => ch.id), 'the part\'s chapters close the Johto story');
const rocketsHere = others.some((o) => o.part === 'johto-rockets');
if (rocketsHere) c.eq(bf.chapters[firstAt - 1].id, 'blackthorn', 'with j3\'s part merged, the chapter before the League is Blackthorn / Dragon\'s Den');
const G = await buildJohtoGame({ parts: true });
const R = G.regions[JOHTO], M = R.storyMode, rom = R.kit.rom, W = R.world, pack = R.pack;
const K0 = R.story.stages.length - part.stages.length;
c.eq(R.story.stages.map((s) => s.id).slice(K0), part.stages.map((s) => s.id), 'the game has the part\'s stages last, in the story\'s order');
c.eq(M.B.chapters.map((ch) => ch.id), bf.chapters.map((ch) => ch.id), 'the game plays the merged chapters');

// 2. every beat's script, walked; the researched offsets
const names = { player: 'PLAYER', rival: 'RIVAL', str: ['', '', ''] };
const LINES = {   // beat -> ROM offsets from the chapter research (j4): a line its script shows, or a command of its script (numbers only)
  'master-ball': [0x3a5e1b, 0x3a5f45, 0x3a5034], 'silver-thud': [0x385dd0, 0x385dd7, 0x385dba], 'kimono-girls': [0x39efd9, 0x39ebac, 0x39ec06, 0x39ec60, 0x39ecba, 0x39ed14, 0x39f51c],
  'hooh-dance': [0x3953d8], 'ho-oh': [0x3956ed, 0x395703], 'lugia-dance': [0x3d8657], lugia: [0x3d8c82, 0x3d8a4f],
  'r27-blake': [0x379c90], 'r27-megan': [0x379d23], 'r26-jake': [0x379734], 'r26-gaven': [0x379765],
  'league-gate': [0x39d422, 0x39d6f8], 'victory-rival': [0x38f5ba, 0x38f758, 0x38f840, 0x38f8d1, 0x38f65b],
  will: [0x3cf568, 0x3cf74b, 0x3cf763], koga: [0x3cfaad, 0x3cfbe3], bruno: [0x3cfe5e, 0x3cff97], karen: [0x3d027d, 0x3d0385],
  lance: [0x3d0abc, 0x3d0bfa, 0x3d0c8a, 0x3d0d39, 0x3d0d79, 0x3d10c1, 0x3d1129], 'hall-of-fame': [0x3d13b7, 0x3d1297],
};
const stageIds = new Set(R.story.stages.map((s) => s.id));
let beats = 0, cmds = 0, lines = 0;
for (const ch of part.chapters) {
  for (const a of ch.area || []) { let ok = true; try { W.map(a[0], a[1]); } catch (_e) { ok = false; } c.ok(ok, 'chapter ' + ch.id + ': area map ' + a.join('.') + ' is a ROM map'); }
  if (ch.start) c.ok(W.map(ch.start.map.group, ch.start.map.num).walkable(ch.start.x, ch.start.y), 'chapter ' + ch.id + ': its start tile is walkable', J(ch.start));
  for (const s of [...(ch.stages || []), ...(ch.gates || [])]) c.ok(stageIds.has(s), 'chapter ' + ch.id + ': stage ' + s + ' is a story stage');
  if (ch.node) c.ok(R.region.nodes.some((n) => n.id === ch.node), 'chapter ' + ch.id + ': its world node ' + ch.node + ' exists');
  for (const b of ch.beats) {
    beats++;
    const texts = new Set(), pcs = new Set();
    for (const t of [b.trigger, ...(b.alt || [])]) {
      const addr = M.beatScript(b, null, t);
      c.ok(addr > 0, 'beat ' + b.id + ' ' + J(t) + ': its ROM trigger has a script', addr);
      if (!(addr > 0)) continue;
      const w = walkScript(rom, OPS_EMER, addr);
      cmds += w.pcs.size; for (const q of w.pcs) pcs.add(q);
      c.eq(w.unknown.map((p) => p.toString(16) + ':' + rom[p].toString(16)), [], 'beat ' + b.id + ' ' + J(t) + ': every command reached is one the table decodes');
      for (const tx of w.texts) { texts.add(tx); const sc = textScreens(rom, OPS_EMER, tx, names); lines++; c.ok(sc.length > 0 && sc.some((s) => s.lines.some((l) => l && l.length)), 'beat ' + b.id + ': the line at ' + tx.toString(16) + ' decodes'); }
      for (const mv of w.moves) { let end = false; for (let i = 0; i < 400; i++) if (OPS_EMER.movement(rom[mv + i]).kind === 'end') { end = true; break; } c.ok(end, 'beat ' + b.id + ': movement ' + mv.toString(16) + ' ends'); }
    }
    for (const at of LINES[b.id] || []) c.ok(texts.has(at) || pcs.has(at), 'beat ' + b.id + ': the researched ROM offset 0x' + at.toString(16) + ' is a line its script shows or a command of its script', [...texts].map((x) => x.toString(16)).join(','));
    if (b.stage) c.ok(stageIds.has(b.stage), 'beat ' + b.id + ': its stage ' + b.stage + ' exists');
  }
}
console.log('beats ' + beats + ', commands reached ' + cmds + ', lines decoded ' + lines);
c.ok(beats >= 25 && lines >= 150, 'the part is the whole road Elm\'s Master Ball .. the Hall of Fame (' + beats + ' beats, ' + lines + ' ROM lines)');
c.eq(Object.keys(LINES).filter((id) => !bf.chapters.some((ch) => ch.beats.some((b) => b.id === id))), [], 'every researched line belongs to a beat of the story');
c.eq(OPS_EMER.args(rom, 0x395672).next, 0x39567f, 'callnative 0xA05BDC1 (before Ho-Oh\'s cry) steps over its 8 inline bytes: the next command is the cry');
c.eq(OPS_EMER.args(rom, 0x39567f).name, 'playmoncry', '... and that command is playmoncry');

// 3. the stages: each built and begun as the campaign does
{
  const team = [STARTER, 248, 149, 6, 130, 65].map((sp) => P.newMember(pack, sp, 70));
  part.stages.forEach((s, j) => {
    let g = null, err = null;
    try { g = R.stageGame(K0 + j, STARTER, team.map((m) => ({ ...m }))); g.tactics.begin(1); } catch (e) { err = String((e && e.message) || e); }
    c.ok(!!g && !err, 'stage ' + s.id + ': built from its ROM map ' + s.map.group + '.' + s.map.num + ' with its ROM trainers, and begun', err);
    c.ok(s.trainers.length > 0 && s.trainers.every((t) => Number.isInteger(t.id)), 'stage ' + s.id + ': its trainers are ROM trainer ids');
  });
}
c.eq(part.rivals.victory.trainer, [622, 226, 555], 'the Victory Road rival carries the three starters\' trainer ids (var 0x4023 = 0, 1, 2)');

// 4. the rival, per starter: the ROM's script picks the trainer the part names
{
  const b = bf.chapters.flatMap((ch) => ch.beats).find((q) => q.id === 'victory-rival');
  for (let i = 0; i < 3; i++) {
    const S = M.freshStory(1);
    S.vars[0x4081] = 1; S.vars[0x4023] = i;
    const addr = M.beatScript(b, S), ce = W.map(b.map.group, b.map.num).events.coords[b.trigger.coord];
    const ow = M.town.enter(S, { map: { ...b.map }, x: ce.x, y: ce.y, dir: 'up' }, { fadeIn: false });
    let got = null;
    M.town.runHeadless(ow, S, addr, { facing: 2 }, { follow: false, battle: (w) => { if (got === null) got = w.tb && w.tb.trainer; return 'won'; } });
    c.eq(got, part.rivals.victory.trainer[i], 'victory-rival: starter index ' + i + ' meets trainer ' + part.rivals.victory.trainer[i]);
    c.eq(S.vars[0x4081], 2, 'victory-rival: the script runs to its end (var 0x4081 = 2)');
  }
}

// 5. played as a player, from the end of Dragon's Den to the Hall of Fame
function grab(d, name) {
  const r = d.render(), colours = new Set();
  for (let i = 0; i < r.rgba.length; i += 4 * 37) colours.add((r.rgba[i] << 16) | (r.rgba[i + 1] << 8) | r.rgba[i + 2]);
  c.ok(colours.size > 3, 'picture ' + name + ' is drawn (' + colours.size + ' colours sampled)');
  writePNG(path.join(shots, 'league_' + name + '.png'), 480, 320, scaleRGBA(240, 160, r.rgba, 2).rgba);
}
/** the story as the chapters before this part leave it (THE SEAM, see the header) */
async function seamState() {
  const G0 = await buildJohtoGame({ parts: SM.regions.johto.parts.filter((f) => f !== PART) });
  const M0 = G0.regions[JOHTO].storyMode;
  c.eq(G0.regions[JOHTO].story.stages.length, K0, 'without the part, the story has the ' + K0 + ' stages before it');
  const S = M0.settle({ cleared: K0, starter: STARTER, seed: 1 });
  const before = M.B.chapters.slice(0, firstAt).map((ch) => ch.id);
  const filled = [];
  for (const id of before) if (!S.done.includes(id)) { S.done.push(id); filled.push('chapter ' + id + ' counted done'); }
  if (!flagGet(S, 0x99a)) { flagSet(S, 0x99a, true); filled.push('flag 0x99A (Rising Badge) set'); }
  for (const f of filled) console.log('SEAM: ' + f);
  S.at = null; S.chapterId = part.chapters[0].id; S.chapter = firstAt;
  return S;
}
const starts = [];   // [{ chapter, save }]: each chapter's start, for the page
{
  const S0 = await seamState();
  c.eq(M.B.active(S0) && M.B.active(S0).id, part.chapters[0].id, 'at the seam the story\'s next chapter is the part\'s first (' + part.chapters[0].id + ')');
  const run = { starter: STARTER, roster: [150, 384, 383, 382, 249, STARTER].map((sp) => P.newMember(pack, sp, 100)), cleared: K0, at: 'blackthorn', bag: {}, region: 'johto', story: { [JOHTO]: S0 } };
  const d = makeDriver(G, 11, JOHTO);
  d.c = G.C.init({ seed: 11, saved: P.decodeSave(pack, P.encodeSave(run, null, 1), R.story.stages.length, G.saveWorld) }); d.press('a');
  c.eq(d.S().chapterId, part.chapters[0].id, 'the save CONTINUEs onto the part\'s first chapter');
  const seenCh = [];
  const AP = createAutoplay(G, d, JOHTO, bf, {
    fieldScripts: [0x336f92, 0x3372c9, 0x33708d], connections: mapConnections,
    onChapter: (cid) => {
      seenCh.push(cid);
      if (d.c.scene === 'card') { d.tick(30); grab(d, 'card_' + cid); }
      if (d.c.run && ['card', 'world', 'ow'].includes(d.c.scene)) starts.push({ chapter: cid, save: P.encodeSave(d.c.run, null, 1) });
    },
  });
  const r = AP.play();
  fs.writeFileSync(path.join(shots, 'league_autoplay.log'), r.log.join('\n') + '\n');
  c.ok(r.done, 'the story is played to its end (the autoplay log is written beside the pictures)', r.log.slice(-6).join(' | '));
  c.eq(d.c.run.cleared, R.story.stages.length, 'every stage of the story is won (' + R.story.stages.length + ')');
  const legend = (d.S().vars[0x406f] | 0) === 1 ? 'whirl-islands' : 'tin-tower';
  c.eq(seenCh, part.chapters.map((ch) => ch.id).filter((id) => id !== (legend === 'tin-tower' ? 'whirl-islands' : 'tin-tower')), 'every chapter of the part is played, in order (the legend\'s chapter: ' + legend + ')');
  const seen = new Set(d.S().seen), must = part.chapters.flatMap((ch) => ch.beats).filter((b) => !b.optional).map((b) => b.id);
  c.eq(must.filter((id) => !seen.has(id)), [], 'every beat of the part that is not optional is seen');
  const order = d.S().seen.filter((id) => must.includes(id));
  for (const b of part.chapters.flatMap((ch) => ch.beats)) for (const q of b.requires || []) if (seen.has(b.id) && seen.has(q) && must.includes(q)) c.ok(order.indexOf(q) < order.indexOf(b.id), 'beat ' + b.id + ' is seen after ' + q);
  c.eq(M.stops(), [], 'no command the VM does not know was met on the whole road');
  const S = d.S();
  c.eq([flagGet(S, 0x2af), flagGet(S, 0xa19), flagGet(S, 0x303)], [true, true, true], 'the ROM\'s own end state: the legend met (0x2AF), the Johto Champion (0xA19) -- set by the Hall of Fame script');
  c.eq([S.vars[0x4052], S.vars[0x4072], S.vars[0x4081], S.vars[0x4050]], [9, 7, 2, 6], 'the story vars where the ROM leaves them: Elm 9, the Dance Theater 7, Victory Road 2, the next phone call 6');
  c.ok((S.items['4'] | 0) > 0, 'Elm\'s Master Ball is in the bag (item 4, the ROM\'s own gift script)', J(S.items));
  c.ok((S.items[String(0x2b2)] | 0) > 0, 'HM09 (item 0x2B2) is in the bag: the rival\'s gift in Victory Road', J(S.items));
  c.eq(d.S().chapterId, null, 'no chapter left: the Johto story is played through');
  console.log('played ' + seenCh.length + ' chapters, ' + r.fights + ' fights, ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

// 6. every Johto save in the part's range continues, its progress kept
for (let k = K0; k <= R.story.stages.length; k++) {
  const f = { v: P.SAVE_SCHEMA /* (v3) the current order: a schema-4 save counts without the friend's stage 0 */, kind: 'tactics.campaign', run: { starter: STARTER, roster: [P.newMember(pack, STARTER, 60)], cleared: k, at: 'newbark', bag: {}, region: 'johto' }, battle: null, at: 1 };
  const s = P.decodeSave(pack, JSON.stringify(f), R.story.stages.length, G.saveWorld);
  c.ok(!!s, 'a Johto save of ' + k + ' stages won loads');
  const d = makeDriver(G, 11, JOHTO); d.c = G.C.init({ seed: 11, saved: s }); d.press('a');
  const S = d.S(), Wk = M.settle({ cleared: k, starter: STARTER, seed: 1 });
  c.eq([d.c.run.cleared, S.seen, S.chapterId], [k, Wk.seen, Wk.chapterId], 'cleared ' + k + ': CONTINUE keeps the progress and settles the story as settle(' + k + ') does');
  c.ok(['card', 'world', 'ow'].includes(d.c.scene), 'cleared ' + k + ': CONTINUE lands on the story or the world map', d.c.scene);
}

// 7. the page: each chapter's start CONTINUEd on the page, compared with Node; the card played through, compared again
{
  // tick0: the page's campaign frame counter when it is paused after boot (it runs real frames while booting); the world map's markers move with
  // that counter (campaign_screen.js: v.tick), so Node starts from the same count to draw the same picture (as the j1+j2 builder's test does)
  const planOf = (st, tick0 = 0) => {
    const d = makeDriver(G, 11, JOHTO);
    d.c = G.C.init({ seed: 11, saved: P.decodeSave(pack, st.save, R.story.stages.length, G.saveWorld) });
    d.c.tick = tick0 >>> 0;
    d.rec = [];
    const checks = [];
    const mark = (name) => { checks.push({ name, at: d.rec.length, hash: fnv(d.render().rgba), scene: d.c.scene, seen: (d.S() && d.S().seen.slice()) || [], vars: d.S() ? { ...d.S().vars } : {} }); d.rec.push(['t', 0]); };
    d.press('a'); d.tick(30); mark(st.chapter + '_continue');
    if (d.c.scene === 'card') { d.card(); d.tick(10); mark(st.chapter + '_after_card'); }
    return { chapter: st.chapter, save: st.save, rec: d.rec, checks };
  };
  const plan = starts.map((st) => planOf(st));
  c.ok(plan.length >= part.chapters.length - 1, 'a save at the start of every chapter played (' + plan.length + ')');
  if (process.env.TACTICS_BROWSER === '1') {
    const { withBrowser } = await import('./headless_cdp.mjs');
    let srv = null;
    try {
      srv = await startServer();
      await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
        await page.setViewport(390, 844, { mobile: true, dpr: 2 });
        const H = 'window.__tacticsHub', ev = (s) => page.eval(s);
        const boot = async () => { await page.navigate(BASE + '/pokemonTactics/?seed=11'); const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 }); c.eq(st, 'ready', 'browser: the page boots', await ev(`${H}.error`)); await sleep(300); };
        await boot();
        for (const p0 of plan) {
          await ev(`localStorage.clear(); localStorage.setItem('tactics.campaign.v1', ${J(p0.save)}); 1`);
          await boot(); await ev(`${H}.pause(true)`);
          const p = planOf({ chapter: p0.chapter, save: p0.save }, await ev(`${H}.campaign().tick`));
          let at = 0;
          for (const k of p.checks) {
            const chunk = p.rec.slice(at, k.at); at = k.at;
            for (let i = 0; i < chunk.length; i += 400) await ev(`(() => { const H = ${H}; for (const [k, v] of ${J(chunk.slice(i, i + 400))}) { if (k === 'p') H.press(v); else H.tick(v); } return 1; })()`);
            await ev(`${H}.tick(0)`);
            const got = await ev(`(() => { const H = ${H}, c = H.campaign(), z = c.run && c.run.story ? c.run.story['${JOHTO}'] : null; return { scene: c.scene, hash: H.frameHash(), seen: z ? z.seen : [], vars: z ? z.vars : {} }; })()`);
            c.eq([got.scene, got.seen], [k.scene, k.seen], 'browser ' + k.name + ': the page is in the same scene with the same beats seen as Node');
            c.eq(got.vars, JSON.parse(JSON.stringify(k.vars)), 'browser ' + k.name + ': the same ROM vars');
            c.eq(got.hash, k.hash, 'browser ' + k.name + ': the page draws the same picture as Node (frame hash)');
            await page.screenshot(path.join(shots, 'phone_league_' + k.name + '.png'));
          }
        }
        c.eq(page.errors.filter((e) => !/favicon/.test(e)), [], 'browser: no page errors');
      });
    } catch (e) {
      c.ok(false, 'the browser journey ran to the end', String((e && e.stack) || e));
    } finally {
      if (srv) stopServer(srv);
      reapLeaks();
    }
  }
}
console.log('screenshots: ' + shots + ', ' + Math.round((Date.now() - t0) / 1000) + ' s');
c.finish();
