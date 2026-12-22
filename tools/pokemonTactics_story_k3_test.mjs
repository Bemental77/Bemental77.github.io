// tools/pokemonTactics_story_k3_test.mjs -- THE KANTO STORY FROM SEAFOAM TO THE HALL OF FAME (story part k3, story.part.kanto-uv.k3.json) and
// Ultra Violet's own side chapters (MEW, ARTICUNO, the SEVII trip, BURIED ALIVE, 4-POINTS ISLE, the LAND DEED, METEOR SITE / JIRACHI, the CATACOMBS' REGI,
// DREAD MOUNTAIN's RAYQUAZA / GROUDON / KYOGRE, GUARDIAN MEADOW's LATIAS / LATIOS): every stage's trainers are the ROM's (each trainerbattle read at
// its address), every beat's script decodes and its first ROM line matches its golden SHA-1 (hashes only: story.lines.k3.golden.json), the chapters
// open in the ROM's order on the ROM's own vars / flags, and the whole part is PLAYED in Node through the game's own entry points (G.press / G.tick:
// the world map, the overworld scenes, the stages fought by the test player) to the Hall of Fame, then each side chapter. With TACTICS_BROWSER=1 the
// first beat of each chapter is replayed on a phone-sized page (390x844, headless, muted) from the same save and must reach Node's story state.
//   node tools/pokemonTactics_story_k3_test.mjs
//   TACTICS_PORT=22240 TACTICS_CDP=22740 TACTICS_BROWSER=1 node tools/pokemonTactics_story_k3_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { makeCounter, tmod, J, root, outDir, startServer, stopServer, reapLeaks, BASE, CDP0, sleep } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, mergedStory, ZONE, UV_PATH, centerHeal } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story k3');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const PART = 'story.part.kanto-uv.k3.json';
const GOLD = path.join(root, 'pokemonTactics', 'story.lines.k3.golden.json');
const part = JSON.parse(fs.readFileSync(path.join(root, 'pokemonTactics', PART), 'utf8'));
const P = await tmod('progress.js');
const { flagSet, flagGet, varRaw } = await tmod('script_vm.js');
const { checkPart } = await tmod('story_parts.js');
const { checkBeatFile } = await tmod('story_contract.js');
const { OPS_FRLG } = await tmod('script_ops_frlg.js');
const { frlgText } = await tmod('rom_frlg.js');
const R = G.regions[ZONE], M = R.storyMode, B = M.B, rom = new Uint8Array(fs.readFileSync(UV_PATH));
const stageIx = (id) => R.story.stages.findIndex((s) => s.id === id);
const sha = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);
const FAST = process.env.TACTICS_FAST === '1';

/* ---------- 1. the part: well formed, merged, nothing but ids ---------- */
c.eq(checkPart(part), [], 'the part is a well-formed schema-1 story part');
const { storyManifest: SM, beatFiles: BF } = await mergedStory();
c.eq(checkBeatFile(BF[ZONE]), [], 'the zone\'s beat file with every part merged passes the beat contract');
c.ok(SM.regions[ZONE].parts.includes(PART), 'story.manifest.json names the part');
{
  const bad = [];
  const walk = (v, p) => { if (typeof v === 'string') { if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(v) && !['==', '>=', '!=', '<'].includes(v)) bad.push(p + '=' + v); } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, p + '.' + k); };
  walk(part, '');
  c.eq(bad, [], 'every string in the part is a lower-case id or a comparison op (no ROM text, no names)');
}
for (const s of part.stages) c.ok(stageIx(s.id) >= 0, 'stage ' + s.id + ' is in the campaign');

/* ---------- 2. every trainer is the ROM's: the trainerbattle at the stage's address names that trainer ---------- */
for (const s of part.stages) for (const t of s.trainers) {
  if (t.rival) continue;
  const d = OPS_FRLG.args(rom, t.script);
  c.ok(d && d.name === 'trainerbattle' && d.a[0].trainer === t.id, 'stage ' + s.id + ': the ROM\'s trainerbattle at ' + t.script + ' is trainer ' + t.id, d && d.name);
}
for (const [k, rv] of Object.entries(part.rivals)) rv.script.forEach((a, i) => {
  const d = OPS_FRLG.args(rom, a);
  c.ok(d && d.name === 'trainerbattle' && d.a[0].trainer === rv.trainer[i], 'rival ' + k + ' (starter ' + [1, 4, 7][i] + '): the ROM\'s trainerbattle names trainer ' + rv.trainer[i]);
});
// the stages build (story.js / field.js): every trainer has a party at the ROM's levels; a gym's doors open on its grid
for (const s of part.stages) {
  const st = R.story.stages[stageIx(s.id)];
  for (const starter of [1, 4, 7]) {
    const tr = st.trainers(starter);
    c.ok(tr.length === s.trainers.length && tr.every((t) => t.trainer && t.trainer.party.length >= 1 && t.trainer.party.every((m) => m.level >= 1)), 'stage ' + s.id + ' (starter ' + starter + '): every trainer has a ROM party');
  }
}
{
  // the levels the research read from the ROM for the bosses (Lorelei 52-54, Lance 54-60, the champion 57-63, Blaine 40-47, Giovanni 42-50)
  const lv = (id, starter = 4) => R.story.stages[stageIx(id)].trainers(starter).flatMap((t) => t.trainer.party.map((m) => m.level));
  const range = (a) => [Math.min(...a), Math.max(...a)];
  c.eq(range(lv('cinnabar-blaine')), [40, 47], 'Blaine\'s party is at the ROM\'s levels (40-47)');
  c.eq(range(lv('viridian-giovanni')), [42, 50], 'Giovanni\'s party is at the ROM\'s levels (42-50)');
  c.eq(range(lv('lorelei')), [51, 54], 'Lorelei\'s party is at the ROM\'s levels (51-54)');
  c.eq(range(lv('lance')), [54, 60], 'Lance\'s party is at the ROM\'s levels (54-60)');
  c.eq(range(lv('champion')), [57, 63], 'the champion\'s party is at the ROM\'s levels (57-63)');
  c.eq(lv('buried-alive'), [94, 90, 100, 98], 'BURIED ALIVE (trainer 530) is Ultra Violet\'s superboss (94, 90, 100, 98)');
}
for (const id of ['mansion-1f', 'mansion-b1f', 'cinnabar-gym-a', 'cinnabar-blaine']) c.ok((R.story.stages[stageIx(id)].entry.openCells || []).length > 0, 'stage ' + id + ': the ROM\'s door scripts open cells on its grid');
c.ok(part.stages.filter((s) => s.side).every((s) => stageIx(s.id) > stageIx('champion')), 'every side stage comes after the champion (a side stage never holds the main story\'s order)');

/* ---------- 3. every beat's script decodes; its first ROM line matches the golden ---------- */
const beats = part.chapters.flatMap((ch) => (ch.beats || []).map((b) => ({ ch, b })));
const lines = {};
{
  const S0 = M.freshStory(1);
  for (const { b } of beats) {
    const addr = M.beatScript(b, S0, b.trigger);
    c.ok(addr > 0, 'beat ' + b.id + ': its ROM script is found from its trigger', J(b.trigger));
    if (!(addr > 0)) continue;
    // the first message / loadword the script reaches, every branch followed in order
    const seen = new Set(), q = [addr]; let first = null;
    while (q.length && !first && seen.size < 600) {
      let pc = q.shift();
      while (pc > 0 && !seen.has(pc) && seen.size < 600) {
        seen.add(pc); const d = OPS_FRLG.args(rom, pc); if (!d) break;
        if ((d.name === 'loadword' && d.a[0] === 0 && d.a[1] > 0) || (d.name === 'message' && d.a[0] > 0)) { first = d.name === 'loadword' ? d.a[1] : d.a[0]; break; }
        if (d.name === 'trainerbattle' && d.a[0].intro > 0) { first = d.a[0].intro; break; }
        if (['goto', 'call'].includes(d.name) && d.a[0] > 0) q.push(d.a[0]);
        if (['goto_if', 'call_if'].includes(d.name) && d.a[1] > 0) q.push(d.a[1]);
        if (OPS_FRLG.terminal(d.name) && !d.name.endsWith('_if')) break;
        pc = d.next;
      }
    }
    if (first) lines[b.id] = sha(frlgText(rom, first, 'RIVAL'));
  }
}
if (process.env.TACTICS_UPDATE === '1' || !fs.existsSync(GOLD)) { fs.writeFileSync(GOLD, JSON.stringify({ schema: 1, note: 'SHA-1 (16 hex) of each k3 beat\'s first decoded ROM line; hashes only', beats: lines }, null, 1) + '\n'); console.log('wrote ' + GOLD); }
{
  const gold = JSON.parse(fs.readFileSync(GOLD, 'utf8')).beats;
  for (const [id, h] of Object.entries(gold)) c.eq(lines[id], h, 'beat ' + id + ': its first ROM line matches the golden hash');
  c.ok(Object.keys(lines).length >= 50, 'at least 50 beats speak a ROM line', Object.keys(lines).length);
}

/* ---------- 4. the order: the story waits in the ROM's next chapter as the stages are won ---------- */
const MAIN = ['seafoam', 'mansion', 'secret-key', 'cinnabar', 'viridian-gym', 'rival-road', 'victory-road', 'league'];
const K0 = stageIx('route20-east');
const CHAMP = stageIx('champion');
const badges = (S, upto) => { for (let f = 0x820; f <= upto; f++) flagSet(S, f, true); };
{
  const S = M.settle({ cleared: K0, starter: 4, seed: 1 });
  // (story merge) with Kanto 9-23 merged, a run whose Sabrina stage is won has Koga's badge from the ROM's own Fuchsia script: the story already waits on
  // the part's first chapter, every main chapter before it done
  const before = B.chapters.slice(0, B.chapters.findIndex((ch) => ch.id === MAIN[0])).filter((ch) => !ch.optional).map((ch) => ch.id);
  c.eq(S.chapterId === null || !MAIN.includes(S.chapterId) || (S.chapterId === MAIN[0] && before.every((id) => B.done(B.chapterOf(id), S))), true, 'before the part: the story is in the chapters before it, or (they all done) waits on its first (or none: k1/k2 not merged here)', J([S.chapterId, before.filter((id) => !B.done(B.chapterOf(id), S))]));
  badges(S, 0x824);
  c.eq(B.active(S) && B.active(S).id, 'seafoam', 'KOGA\'s badge (0x824) held: the story waits on Route 20 (Seafoam)');
  for (const ch of part.chapters.filter((x) => x.optional)) c.ok(B.active(S) === null || B.active(S).id !== ch.id, 'side chapter ' + ch.id + ' is never the chapter the story waits on');
}

/* ---------- 5. PLAYED: the main story, Seafoam to the Hall of Fame ---------- */
const P0 = await tmod('progress.js');
function startAt(S, cleared, { roster = [3, 6, 9, 65, 130, 149], level = 75, at = null } = {}) {
  const run = { starter: 4, roster: roster.map((sp) => P0.newMember(R.pack, sp, level)), cleared, at: at || 'pallet', bag: {}, region: ZONE, story: { [ZONE]: S } };
  const d = makeDriver(G, 7);
  d.run0 = JSON.parse(JSON.stringify(run));         // the save the browser journey starts from
  d.c = G.C.init({ seed: 7, saved: { run, battle: null, at: 0 } });
  d.press('a');                                      // CONTINUE
  return d;
}
const fxs = (d) => d.fx.splice(0).map((e) => e.type + (e.chapter !== undefined && e.chapter !== null ? ':' + e.chapter : '') + (e.stage !== undefined ? ':' + e.stage : ''));
const heal = (d) => { for (const m of d.c.run.roster) centerHeal(G, ZONE, m); };   // (merge) + PP and status ([t5] 'carry')
const stageRow = (d, node, id) => { heal(d); const r = d.node(node, (x) => x.id === 'stage' && x.stage === stageIx(id)); if (!r) return 'norow'; return d.fight(); };
const storyRow = (d, node, chapter) => { const r = d.node(node, (x) => x.id === 'story' && (!chapter || x.chapter === chapter)); if (!r) return 'norow'; d.card(); return d.c.scene; };
const fightIf = (d) => { if (d.c.scene !== 'deploy') return d.c.scene; heal(d); const f = d.fight(); d.scene(); d.card(); return f; };
const toWorld = (d) => { for (let i = 0; i < 40 && d.c.scene !== 'world'; i++) { if (d.c.scene === 'ow') { if (d.scene() === 'idle' && d.c.scene === 'ow') { d.tick(5); if (d.c.scene === 'ow') break; } } else d.press('a'); } return d.c.scene; };
const shotsDir = process.env.TACTICS_SHOTS || outDir('story-k3');
const shot = (d, name) => { try { const img = d.render(); fs.writeFileSync(path.join(shotsDir, name + '.rgba.json'), JSON.stringify({ w: img.width, h: img.height })); } catch { /* the picture is drawn on the page */ } };
const record = [];   // [chapter, save before it, the Node actions to its first beat, Node's state there] for the browser part

// the part follows k1/k2 (SABRINA's badge 0x825 is theirs): the badges up to hers are held, as a run that played k1/k2 has them
let S = M.settle({ cleared: K0, starter: 4, seed: 1 }); badges(S, 0x825);
for (const ch of B.chapters) if (!S.done.includes(ch.id) && !ch.optional && B.done(ch, S)) S.done.push(ch.id);
{ const a = B.active(S); S.chapterId = a ? a.id : null; S.chapter = a ? B.chapters.indexOf(a) : B.chapters.length; }
let d = startAt(S, K0, { at: 'route20' });
c.eq(d.c.scene, 'world', 'CONTINUE: the world map', d.c.scene);
const mainLog = [];
const step = (what, got, want) => { mainLog.push(what + '=' + got); c.eq(got, want, 'played: ' + what); return got === want; };
// chapter: Seafoam (Route 20's two stages, from the world map)
step('route20-east', stageRow(d, 'route20', 'route20-east'), 'won'); toWorld(d);
for (const id of ['route20-mid', 'route20-west']) { step(id, stageRow(d, 'route20', id), 'won'); toWorld(d); }
c.ok(d.S().done.includes('seafoam'), 'Seafoam is done on the ROM\'s trainer flags (route 20 won)', J(d.S().done.slice(-3)));
// chapter: the Pokemon Mansion (four floors)
for (const id of ['mansion-1f', 'mansion-2f', 'mansion-3f', 'mansion-b1f']) { step(id, stageRow(d, 'cinnabar-mansion', id), 'won'); toWorld(d); }
c.eq(B.active(d.S()) && B.active(d.S()).id, 'secret-key', 'the Mansion won: the story waits for the SECRET KEY');
// chapter: the SECRET KEY (walked in the Mansion's basement: the ROM's item ball, flag 0x1A8)
step('secret-key enter', storyRow(d, 'cinnabar-mansion'), 'ow');
step('secret-key talk', d.talk(6), 'card');
c.ok(flagGet(d.S(), 0x1a8), 'the SECRET KEY is taken (the ROM\'s flag 0x1A8)');
// chapter: CINNABAR (walked straight on from the Mansion: its card, then the town; the gym's quiz doors, its trainers, BLAINE)
d.card();
step('cinnabar enter', d.c.scene === 'ow' && d.c.ow.map.group + '.' + d.c.ow.map.num, '3.8');
step('cinnabar gym door', d.door(1), 'map');
c.eq(d.c.ow && d.c.ow.map.group + '.' + d.c.ow.map.num, '12.0', 'the SECRET KEY opened the gym door (the town\'s load script: var 0x4001 = 1): inside the CINNABAR GYM');
{
  const quiz = (bx, by) => { for (const ans of [0, 1]) { if (d.walk(bx, by + 1) !== 'there') return 'noreach'; const t0 = Object.keys(d.c.ow.tiles || {}).length; d.face('up'); d.press('a'); d.scene(() => ans); fightIf(d); if (Object.keys(d.c.ow.tiles || {}).length > t0) return 'open'; } return 'shut'; };
  step('quinn', (d.talk(1), fightIf(d)), 'won');
  // the quiz machines in the ROM's order: a right answer opens the next room, a wrong one starts that room's battle (already won: the ROM's own
  // trainer flags let it pass) -- every machine is answered until its door opens
  const qs = [];
  qs.push(quiz(22, 10), quiz(15, 2)); d.talk(2); fightIf(d);
  qs.push(quiz(13, 10)); d.talk(4); fightIf(d);
  qs.push(quiz(13, 17)); d.talk(5); fightIf(d);
  qs.push(quiz(1, 18)); d.talk(6); fightIf(d);
  qs.push(quiz(1, 10)); d.talk(7); fightIf(d);
  mainLog.push('quiz ' + qs.join(','));
  c.ok(qs.filter((q) => q === 'open').length >= 5, 'the quiz machines open the gym\'s rooms (setmetatile from the ROM\'s scripts)', J(qs));
  c.ok([177, 178, 213, 214, 179, 180, 215].every((t) => flagGet(d.S(), 0x500 + t)), 'every CINNABAR GYM trainer is beaten (the ROM\'s trainer flags)');
  shot(d, 'cinnabar_gym');
  step('blaine', (d.talk(8), fightIf(d)), 'won');
}
c.ok(flagGet(d.S(), 0x826), 'BLAINE beaten: the VOLCANO BADGE (flag 0x826)');
c.eq(varRaw(d.S(), 0x4071), 1, 'BLAINE\'s win set var 0x4071 = 1 (BILL waits on CINNABAR: the side trip)');
toWorld(d);
// chapter: the VIRIDIAN GYM (world map)
c.eq(B.active(d.S()) && B.active(d.S()).id, 'viridian-gym', 'every badge but the last: the story waits at VIRIDIAN\'s gym');
for (const id of ['viridian-gym-a', 'viridian-gym-b', 'viridian-giovanni']) { step(id, stageRow(d, 'viridian', id), 'won'); toWorld(d); }
c.ok(flagGet(d.S(), 0x827), 'GIOVANNI beaten: the EARTH BADGE (flag 0x827)');
c.eq(varRaw(d.S(), 0x4054), 3, 'GIOVANNI\'s win set var 0x4054 = 3 (the rival waits on Route 22)');
// chapter: Route 22, the rival
step('route22-rival2', stageRow(d, 'route22', 'route22-rival2'), 'won'); toWorld(d);
c.eq(varRaw(d.S(), 0x4054), 4, 'the rival\'s post-battle set var 0x4054 = 4');
// chapter: Victory Road
for (const id of ['vroad-1f', 'vroad-2f-west', 'vroad-2f-east', 'vroad-3f-west', 'vroad-3f-east']) { step(id, stageRow(d, 'victory-road', id), 'won'); toWorld(d); }
c.eq(B.active(d.S()) && B.active(d.S()).id, 'league', 'Victory Road won: the story waits at the POKEMON LEAGUE');
// chapter: the League (walked: the ELITE FOUR in a row, the champion, OAK, the Hall of Fame)
step('league enter', storyRow(d, 'indigo'), 'ow');
step('league door', d.door(1), 'map');
for (const [n, who] of [[75, 'lorelei'], [76, 'bruno'], [77, 'agatha'], [78, 'lance']]) {
  c.eq(d.c.ow && d.c.ow.map.num, n, who + '\'s room is reached');
  heal(d); step(who, (d.talk(1), fightIf(d)), 'won');
  if (who === 'lance') shot(d, 'lance_after');
  step(who + ' exit', d.door(1), 'map');
}
heal(d);
{ const r = d.scene(); fightIf(d); mainLog.push('champion ' + r); }
for (let i = 0; i < 6 && d.c.scene === 'ow' && !d.S().seen.includes('hall-of-fame'); i++) { d.scene(); fightIf(d); }
c.ok(d.S().seen.includes('champion'), 'the champion\'s battle was played');
c.ok(d.c.run.cleared > stageIx('champion'), 'the champion\'s stage is won');
c.ok(d.S().seen.includes('hall-of-fame'), 'the HALL OF FAME scene played (OAK: "Er-hem! Congratulations")');
toWorld(d);
c.eq(B.active(d.S()), null, 'the main story is over: no chapter left');
c.ok(MAIN.every((id) => d.S().done.includes(id)), 'every main chapter of the part is done', J(d.S().done));
c.eq(d.c.run.cleared, stageIx('champion') + 1, 'the campaign stands after the champion (the side stages after it untouched)');
c.eq(M.stops ? M.stops() : [], [], 'no VM stop on the whole road');
console.log('main road: ' + mainLog.join(' '));
const SAVE_END = JSON.parse(JSON.stringify(d.c.run));

/* ---------- 6. PLAYED: the side chapters ---------- */
// a state at the first k3 stage with the k1/k2 badges, plus what a side chapter needs (flags, the bag), settled at `settleAt` stages won
function sideState({ upto = 0x825, flags = [], items = {}, settleAt = K0 } = {}) {
  const S = M.settle({ cleared: settleAt, starter: 4, seed: 1 });
  badges(S, upto);
  for (const f of flags) flagSet(S, f, true);
  S.items = { ...(S.items || {}), ...items };
  for (const ch of B.chapters) if (!S.done.includes(ch.id) && !ch.optional && B.done(ch, S)) S.done.push(ch.id);
  const a = B.active(S); S.chapterId = a ? a.id : null; S.chapter = a ? B.chapters.indexOf(a) : B.chapters.length;
  return S;
}
// walk from map to map: a plan over the ROM's warps and connections where every hop is reachable on foot (each map's collision, ledges, water and
// heights, as town.js), then each hop walked by the driver
function reachOn(g, n, x0, y0, z0, surf = false) {
  const m = R.world.map(g, n), key = (x, y) => y * m.width + x, DX = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] };
  const seen = new Map(), q = [[x0, y0, z0 | 0]], out = []; seen.set(key(x0, y0) * 16 + (z0 | 0), 1);
  const wet = (k) => (M.ops.waterBehaviors || []).includes(m.behavior[k]);
  while (q.length) {
    const [x, y, z] = q.shift(); out.push([x, y]);
    for (const [dir, [dx, dy]] of Object.entries(DX)) {
      let nx = x + dx, ny = y + dy; if (!m.inside(nx, ny)) continue;
      const ledge = M.ops.ledges[m.behavior[key(nx, ny)]];
      if (ledge) { if (ledge !== dir) continue; nx += dx; ny += dy; if (!m.inside(nx, ny)) continue; }
      const k = key(nx, ny), e = m.elevation[k];
      if (m.collision[k] || (wet(k) && !(surf && m.behavior[k] !== M.ops.waterfallBehavior))) continue;
      if (!(surf && (wet(k) || wet(key(x, y)))) && !ledge && z !== 0 && z !== 15 && e !== 0 && e !== 15 && e !== z) continue;
      const nz = e !== 15 && m.elevation[key(x, y)] !== 15 ? e : z, sk = k * 16 + nz; if (seen.has(sk)) continue;
      seen.set(sk, 1); q.push([nx, ny, nz]);
    }
  }
  return { m, cells: out, has: (x, y) => out.some(([a, b2]) => a === x && b2 === y) };
}
function plan(from, to, cell = null, surf = false) {
  const DIRN = { 1: 'down', 2: 'up', 3: 'left', 4: 'right' }, DX = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] };
  const sk = (st) => st.g + '.' + st.n + '@' + st.x + ',' + st.y;
  const prev = new Map([[sk(from), null]]), q = [from];
  while (q.length) {
    const st = q.shift();
    if (st.g + '.' + st.n === to && (!cell || reachOn(st.g, st.n, st.x, st.y, st.z, surf).has(cell[0], cell[1]))) { const out = []; for (let k = sk(st); prev.get(k); k = prev.get(k)[0]) out.unshift(prev.get(k)[1]); return out; }
    const r = reachOn(st.g, st.n, st.x, st.y, st.z, surf), m = r.m;
    const near = (x, y) => r.has(x, y) || Object.values(DX).some(([dx, dy]) => r.has(x - dx, y - dy));
    m.events.warps.forEach((w, i) => {
      if (!near(w.x, w.y)) return;
      let dm; try { dm = R.world.map(w.destGroup, w.destNum); } catch { return; }
      const dw = dm && (dm.events.warps[w.warpId] || dm.events.warps.find((b2) => b2.destGroup === st.g && b2.destNum === st.n)); if (!dw) return;   // warpId 0xFF: back where it came from
      const nx = { g: w.destGroup, n: w.destNum, x: dw.x, y: dw.y, z: dm.elevation[dw.y * dm.width + dw.x] };
      if (!prev.has(sk(nx))) { prev.set(sk(nx), [sk(st), { door: i, at: st.g + '.' + st.n }]); q.push(nx); }
    });
    for (const c2 of R.world.connections(st.g, st.n)) {
      const dir = DIRN[c2.dir]; if (!dir) continue;
      let dm; try { dm = R.world.map(c2.group, c2.num); } catch { continue; } if (!dm) continue;
      const edge = r.cells.filter(([x, y]) => (dir === 'up' ? y === 0 : dir === 'down' ? y === m.height - 1 : dir === 'left' ? x === 0 : x === m.width - 1));
      for (const [x, y] of edge) {
        const nx = dir === 'up' || dir === 'down' ? { x: x - c2.offset, y: dir === 'up' ? dm.height - 1 : 0 } : { x: dir === 'left' ? dm.width - 1 : 0, y: y - c2.offset };
        if (!dm.inside(nx.x, nx.y) || dm.collision[nx.y * dm.width + nx.x]) continue;
        const st2 = { g: c2.group, n: c2.num, ...nx, z: dm.elevation[nx.y * dm.width + nx.x] };
        if (!prev.has(sk(st2))) { prev.set(sk(st2), [sk(st), { exit: dir, x, y, at: st.g + '.' + st.n }]); q.push(st2); }
      }
    }
  }
  return null;
}
function travel(d, to, cell = null) {
  const here = () => d.c.ow.map.group + '.' + d.c.ow.map.num, arrived = () => here() === to && (!cell || !!d.path(cell[0], cell[1]));
  for (let tries = 0; tries < 3; tries++) {
    if (!d.c.ow) return 'noow';
    if (arrived()) return 'there';
    const o = d.c.ow, p = plan({ g: o.map.group, n: o.map.num, x: o.player.x, y: o.player.y, z: o.player.z }, to, cell, !!(d.S().items && (d.S().items[String(M.ops.surfItem)] | 0) > 0));
    if (!p) return 'noroute:' + here();
    let broke = false;
    for (const hop of p) {
      if (!d.c.ow || here() !== hop.at) { broke = true; break; }
      if (hop.door !== undefined) d.door(hop.door);
      else { d.walk(hop.x, hop.y); d.step(hop.exit); }
      for (let i = 0; i < 5 && d.c.ow && d.running(); i++) d.scene(() => 0);
    }
    if (!broke && d.c.ow && arrived()) return 'there';
  }
  return d.c.ow && arrived() ? 'there' : 'stuck:' + (d.c.ow ? here() : d.c.scene);
}
const settleOw = (d, a = null) => { for (let i = 0; i < 600 && d.c.ow && d.c.scene === 'ow' && (d.c.ow.pending || d.c.ow.fade.level !== d.c.ow.fade.target || d.running()); i++) { if (d.running()) d.scene(a); else d.tick(); } };
const fightOw = (d) => { if (d.c.scene !== 'deploy') return d.c.scene; heal(d); const f = d.fight(); settleOw(d); return f; };
// (story merge) the rule feature 'catch' retired RECRUIT ONE: a legendary is CAUGHT on the board (B_OUTCOME_CAUGHT) -- each player unit walks to a stop
// in throw range and THROWs `ball` from the action menu (the catch test's turn, through the real menus), else WAITs; END TURN; -> 'caught' | the scene
const CT = await tmod('catch.js'), REACH = (await tmod('reach.js')).reach;
const MASTER_BALL = R.pack.items.findIndex((x) => x && String(x.name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase() === 'MASTER BALL');   // the ROM's item id, by its ROM name
function catchOw(d, ball = MASTER_BALL) {
  if (d.c.scene !== 'deploy') return d.c.scene;
  heal(d); d.c.run.bag = { ...(d.c.run.bag || {}), [ball]: 3 };   // Master Balls in the bag the battle takes
  for (let g = 0; g < 20 && d.c.cur !== d.c.run.roster.length; g++) d.press('right');
  d.press('a');
  const busy = () => d.c.scene === 'battle' && !d.c.inner.sim.over && G.C.stage(d.c).game.tactics.busy(d.c.inner);
  const settle = () => { for (let i = 0; i < 30000 && busy(); i++) d.tick(); };
  const canto = () => { if (d.c.scene === 'battle' && d.c.inner.sel && d.c.inner.sel.canto) { d.press('b'); settle(); } };
  let threw = false;
  for (let t = 0; t < 12 && d.c.scene === 'battle' && !d.c.inner.sim.over; t++) {
    settle();
    for (const id of d.c.inner.sim.units.filter((u) => u.side === 0 && u.cell >= 0).map((u) => u.id)) {
      if (d.c.scene !== 'battle' || d.c.inner.sim.over || d.c.inner.sim.phase !== 0) break;
      canto();
      const T2 = G.C.stage(d.c).game.tactics, s = d.c.inner.sim, u = s.units.find((x) => x.id === id), W = s.terrain.w;
      if (!u.alive || u.acted) continue;
      const wild = s.units.filter((x) => x.alive && x.side === 1 && x.wild);
      if (!wild.length) break;
      const stops = REACH(s, id).stops, dist = (a, b) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
      const inR = stops.filter((st) => wild.some((w) => CT.inThrowRange(st, w.cell, W)) && !s.units.some((x) => x.alive && x.cell === st && x.id !== id));
      const goal = inR.length ? inR[0] : stops.slice().sort((a, b) => Math.min(...wild.map((w) => dist(a, w.cell))) - Math.min(...wild.map((w) => dist(b, w.cell))) || a - b)[0];
      d.c = { ...d.c, inner: { ...d.c.inner, cursor: u.cell } }; d.press('a');
      d.c = { ...d.c, inner: { ...d.c.inner, cursor: goal } }; d.press('a'); settle();
      const rows = (T2.view(d.c.inner).menu || { rows: [] }).rows, th = rows.find((r) => r.id === 'throw');
      if (inR.length && th && !th.disabled) {
        d.c.inner.menu.cursor = rows.indexOf(th); d.press('a');
        const bl = T2.view(d.c.inner).items.rows; d.c.inner.menu.cursor = bl.findIndex((r) => r.id === ball); d.press('a');
        const tg = d.c.inner.target, wi = tg.cells.findIndex((cc) => wild.some((w) => w.cell === cc));
        d.c.inner.target.i = wi; d.c.inner.cursor = tg.cells[wi]; d.press('a'); threw = true; settle();
        continue;
      }
      const v = T2.view(d.c.inner);
      if (v.menu) { d.c.inner.menu.cursor = v.menu.rows.findIndex((r) => r.id === 'wait'); d.press('a'); if (d.c.inner && d.c.inner.mode === 'face') d.press('a'); }
      settle();
    }
    canto();
    if (d.c.scene === 'battle' && !d.c.inner.sim.over && d.c.inner.sim.phase === 0 && d.c.inner.sim.units.some((u) => u.side === 0 && u.alive && u.cell >= 0 && !u.acted)) {
      d.c = { ...d.c, inner: { ...d.c.inner, mode: 'free', menu: null } }; d.press('start');
      const rows = G.C.stage(d.c).game.tactics.view(d.c.inner).menu.rows; d.c.inner.menu.cursor = rows.findIndex((r) => r.id === 'end'); d.press('a');
      if (d.c.inner.mode === 'gxConfirm') { d.c.inner.gx.confirm.cur = 0; d.press('a'); }
    }
    for (let i = 0; i < 40000 && d.c.scene === 'battle' && !d.c.inner.sim.over && (d.c.inner.sim.phase !== 0 || G.C.stage(d.c).game.tactics.busy(d.c.inner)); i++) d.tick();
  }
  for (let i = 0; i < 4000 && d.c.scene === 'battle'; i++) d.tick();
  for (let i = 0; i < 200 && ['story', 'gain', 'loot', 'recruit', 'promote', 'bond', 'caught', 'learn'].includes(d.c.scene); i++) d.press('a');
  settleOw(d);
  return threw && (d.c.scene === 'ow' || d.c.scene === 'world') ? 'caught' : 'nocatch:' + d.c.scene;
}
const at = (d) => (d.c.ow ? d.c.ow.map.group + '.' + d.c.ow.map.num : d.c.scene);
const sideOf = (d, node, id) => { const r = d.node(node, (x) => x.id === 'story' && x.chapter === id); if (!r) return 'norow'; d.card(); return d.c.scene === 'ow' && d.S().side === id ? 'ow' : d.c.scene; };
const finish = (d, id) => { for (let i = 0; i < 20 && d.c.scene !== 'world'; i++) { if (d.c.scene === 'ow') { settleOw(d); d.tick(); } else d.press('a'); } return d.c.scene === 'world' && d.S().done.includes(id); };
const bgAt = (d, i) => { const b = R.world.map(d.c.ow.map.group, d.c.ow.map.num).events.bgs[i]; for (const [dx, dy, f] of [[0, 1, 'up'], [0, -1, 'down'], [1, 0, 'left'], [-1, 0, 'right']]) if (d.path(b.x + dx, b.y + dy)) { d.walk(b.x + dx, b.y + dy); d.face(f); d.press('a'); return d.scene(() => 0); } return 'nopath'; };
const sideLog = {};
function sideRun(id, node, S, cleared, body) {
  const d = startAt(S, cleared, { at: node });
  const log = [];
  const r = sideOf(d, node, id); log.push('enter=' + r);
  c.eq(r, 'ow', 'side ' + id + ': SIDE STORY on node ' + node + ' walks it');
  if (r === 'ow') body(d, log);
  const done = finish(d, id);
  sideLog[id] = log.join(' ');
  c.ok(done, 'side ' + id + ': played to its ROM condition, then the world map', log.join(' ') + ' | ' + at(d) + ' ' + J(d.S().done.slice(-3)));
  const ch = d.S().chapterId;
  c.ok(ch === null || !part.chapters.some((x) => x.id === ch && x.optional), 'side ' + id + ': the main story\'s place is kept (never a side chapter)', ch);
  return d;
}
// MEW (Route 25, behind BILL's cottage: Ultra Violet's own early legendary)
sideRun('mew', 'route25', sideState(), K0, (d, log) => {
  log.push('mew=' + d.talk(1, () => 0)); log.push('fight=' + fightOw(d));
  c.ok(flagGet(d.S(), 0x200), 'MEW: its script sets the ROM\'s gone-flag 0x200 after the battle');
});
// ARTICUNO (Seafoam B4F)
{
  const k = stageIx('mansion-1f');
  sideRun('articuno', 'seafoam', sideState({ settleAt: k }), k, (d, log) => { log.push('articuno=' + d.talk(3, () => 0)); log.push('fight=' + fightOw(d)); });
}
// THE SEVII TRIP (BILL on CINNABAR after BLAINE: ONE, TWO and THREE ISLAND)
{
  const ci = stageIx('viridian-gym-a');
  const S0 = sideState({ settleAt: ci, upto: 0x826 });
  c.eq(varRaw(S0, 0x4071), 1, 'SEVII: after BLAINE the ROM\'s var 0x4071 is 1 (BILL waits)');
  c.ok(B.sides(S0).some((x) => x.id === 'sevii'), 'SEVII: offered as a side chapter at CINNABAR');
  sideRun('sevii', 'cinnabar', S0, ci, (d, log) => {
    const v = (k) => varRaw(d.S(), k);
    log.push('bill=' + d.scene(() => 0)); settleOw(d);
    c.eq(at(d), '32.0', 'SEVII: BILL\'s YES takes the SEAGALLOP to ONE ISLAND (special 0x17B, the ROM\'s spawn table) and CELIO\'s scene');
    c.eq([v(0x4075), v(0x4076)], [3, 1], 'SEVII: CELIO gave the METEORITE and the TRI-PASS (0x4076 = 1)');
    c.ok((d.S().items['280'] | 0) > 0 && (d.S().items['367'] | 0) > 0, 'SEVII: the METEORITE (item 0x118) and TRI-PASS (0x16F) are in the bag', J(d.S().items));
    log.push('harbor=' + travel(d, '32.4')); d.talk(2, () => 0); settleOw(d); log.push('ferry=' + at(d));
    c.eq(at(d), '33.4', 'SEVII: the ferry\'s ROM list (multichoice 44) row TWO ISLAND lands at TWO ISLAND');
    log.push('daddy=' + travel(d, '33.0')); settleOw(d);
    c.eq([v(0x4079), v(0x407b)], [1, 2], 'SEVII: LOSTELLE\'s daddy and the biker (0x4079 = 1, 0x407B = 2)');
    travel(d, '33.4');
    let rows = null; d.talk(2, (ch) => { rows = ch.labels || null; return 1; }); settleOw(d); log.push('ferry2=' + at(d));
    c.ok(Array.isArray(rows) && rows.length === 3 && rows.every((x) => typeof x === 'string' && x.length > 0), 'SEVII: the ferry\'s list shows the ROM\'s own three rows', J(rows));
    log.push('three=' + travel(d, '3.14'));
    d.walk(9, 28); d.step('up'); settleOw(d);
    c.eq(v(0x407b), 3, 'SEVII: the bikers\' boss scene (THREE ISLAND coord row 27) sets 0x407B = 3');
    d.step('up'); for (let i = 0; i < 5 && d.c.scene === 'ow' && d.running(); i++) d.scene();
    c.eq(d.c.scene, 'deploy', 'SEVII: the bikers\' battle is handed to its side stage (the campaign\'s cleared is behind it)');
    log.push('bikers=' + fightOw(d));
    c.eq(v(0x407b), 4, 'SEVII: the four bikers beaten (one stage; the ROM\'s trainer flags skip the rest): 0x407B = 4');
    c.eq(d.c.run.cleared, ci, 'SEVII: a side stage never moves the campaign\'s cleared');
    log.push('forest=' + travel(d, '1.109'));
    log.push('lostelle=' + d.talk(1, () => 0));
    c.eq(d.c.scene, 'deploy', 'SEVII: LOSTELLE\'s HYPNO (setwildbattle) is a battle on the forest\'s own ground');
    log.push('hypno=' + fightOw(d));
    for (let i = 0; i < 5 && d.c.scene === 'ow' && d.running(); i++) d.scene();
    c.eq([at(d), v(0x4079)], ['33.0', 3], 'SEVII: LOSTELLE taken home (the ROM\'s warp) and her daddy\'s thanks (0x4079 = 3)');
    log.push('meteorite=' + d.talk(1, () => 0));
    c.eq(v(0x4076), 2, 'SEVII: the METEORITE handed over (0x4076 = 2)');
    travel(d, '33.4'); d.talk(2, () => 0); settleOw(d); log.push('ferry3=' + at(d));
    log.push('celio=' + travel(d, '32.0'));
    d.walk(13, 7); d.step('left'); settleOw(d);
    for (let i = 0; i < 5 && d.c.scene === 'ow' && d.running(); i++) d.scene();
    c.eq(v(0x4071), 4, 'SEVII: CELIO\'s farewell, the ferry home and BILL\'s last line on CINNABAR (0x4071 = 4)');
  });
}
// BURIED ALIVE (Ultra Violet's superboss on the POKEMON TOWER's top floor, a bg event)
sideRun('buried-alive', 'pokemon-tower', sideState({ flags: [0x23d, 0x500 + 369, 0x500 + 370, 0x500 + 371] }), K0, (d, log) => {
  log.push('bg=' + bgAt(d, 1));
  c.eq(d.c.scene, 'deploy', 'BURIED ALIVE: the hidden bg event\'s trainerbattle (trainer 530) is handed to its side stage');
  for (const m of d.c.run.roster) m.level = 100;
  log.push('fight=' + fightOw(d));
});
// 4-POINTS ISLE: the LETTER, the ferry, the friend
sideRun('four-points', 'vermilion', sideState({ flags: [0x23d] }), K0, (d, log) => {
  log.push('man=' + d.talk(4, () => 0)); settleOw(d); log.push('ferry=' + at(d));
  c.eq(at(d), '43.0', '4-POINTS: the VERMILION man\'s LETTER and ferry land at 4-POINTS ISLE (32.4\'s map script, 0x8004 = 10)');
  log.push('friend=' + travel(d, '43.12')); log.push('talk=' + d.talk(1, () => 0));
});
// the island's later chapters: a state with 4-POINTS played (its ROM-set flags and seen beats) and the bag the ROM gives on the way
const isleState = (flags, items, done = ['four-points'], seen = ['letter', 'letter-friend']) => { const S = sideState({ upto: 0x827, flags: [0x213, 0x23d, ...flags], items }); S.done.push(...done); S.seen.push(...seen); return S; };
sideRun('land-deed', 'vermilion', isleState([], { 350: 1, 339: 1 }), K0, (d, log) => {
  log.push('town=' + travel(d, '43.1')); log.push('cut=' + d.talk(1, () => 0));
  c.eq(d.c.ow.objs.find((o) => o.id === 1).vis, false, 'LAND DEED: CUT (HM01 in the bag, a unit that learns it) clears the ROM\'s tree');
  // (corner) the ROCKSTAR's script asks $20,000 (checkmoney 20000, removemoney): since v1.1.43 the ROM's money checks are the run's money
  d.c.run.money = 20000;
  log.push('house=' + travel(d, '43.2')); log.push('door=' + d.door(6)); log.push('rockstar=' + d.talk(1, () => 0));
  c.ok(flagGet(d.S(), 0x208), 'LAND DEED: the ROCKSTAR\'s deed sets the ROM\'s flag 0x208');
  c.eq(d.c.run.money | 0, 0, 'LAND DEED: the $20,000 paid for it (the ROM\'s removemoney)');
});
const LATE = [0x208, 0x821, 0x822, 0x823, 0x824, 0x825, 0x826, 0x827], LBAG = { 350: 1, 339: 1, 342: 1, 347: 1, 314: 1, 341: 1, 344: 1 };   // 341: HM03 SURF, 342: HM04 STRENGTH
sideRun('meteor-site', 'vermilion', isleState(LATE, LBAG, ['four-points', 'land-deed'], ['letter', 'letter-friend', 'land-deed']), K0, (d, log) => {
  log.push('site=' + travel(d, '43.5'));
  // the crater is entered down the height-0 stairs on its north rim (town.js stepDone keeps the game's height rule); its bg 0 points at 0xFF
  // bytes in this ROM (nothing runs), so the cave door is the way on
  d.c.run.roster.pop();                                   // the egg script refuses a full party (getpartysize = 6)
  const n = d.c.run.roster.length;
  log.push('cave=' + travel(d, '43.6')); log.push('egg=' + d.talk(1, () => 0));
  c.ok(flagGet(d.S(), 0x206), 'METEOR SITE: the egg script sets the ROM\'s flag 0x206');
  c.eq(d.c.run.roster.length, n + 1, 'METEOR SITE: the JIRACHI egg joins the roster (giveegg)');
});
sideRun('catacombs', 'vermilion', isleState(LATE, LBAG, ['four-points', 'land-deed'], ['letter', 'letter-friend', 'land-deed']), K0, (d, log) => {
  for (const m of ['43.2', '44.2', '43.7', '43.8', '43.11']) log.push(m + '=' + travel(d, m));
  log.push('regi=' + bgAt(d, 0)); log.push('fight=' + fightOw(d));
});
sideRun('dread-mountain', 'vermilion', isleState(LATE, LBAG, ['four-points', 'land-deed'], ['letter', 'letter-friend', 'land-deed']), K0, (d, log) => {
  const legend = (t) => { log.push(t + '=' + travel(d, t)); log.push('legend=' + d.talk(1, () => 0)); log.push('fight=' + fightOw(d)); };
  legend('44.11');
  // the boulder on DREAD MOUNTAIN (44.8 object 2): its own script asks for STRENGTH (HM04 in the bag), sets 0x805, then it is pushed up twice
  log.push('mt=' + travel(d, '44.8', [42, 15]));
  log.push('boulder=' + d.walk(42, 15)); d.face('up'); d.press('a'); log.push('strength=' + d.scene(() => 0));
  c.ok(flagGet(d.S(), 0x805), 'DREAD MOUNTAIN: the boulder\'s ROM script uses STRENGTH (0x805)');
  d.step('up'); d.step('up'); d.step('up');
  const bo = d.c.ow.objs.find((o) => o.id === 2);
  c.eq([bo.x, bo.y], [42, 12], 'DREAD MOUNTAIN: the boulder is pushed two tiles up (town.js STRENGTH)');
  legend('44.13'); legend('44.14');

});
// GUARDIAN MEADOW (after the HALL OF FAME): LATIAS, then -- once she is caught (B_OUTCOME_CAUGHT: she joined the roster) -- LATIOS
sideRun('guardian-meadow', 'vermilion', isleState([...LATE, 0x82c, 0x211, 0x219, 0x226], LBAG, ['four-points', 'land-deed', 'dread-mountain'], ['letter', 'letter-friend', 'land-deed']), K0, (d, log) => {
  log.push('meadow=' + travel(d, '44.15', [24, 8])); /* her ledge is reached round by the meadow's east half (44.16) */ log.push('latias=' + d.talk(1, () => 0)); log.push('catch=' + catchOw(d));
  c.eq(varRaw(d.S(), 0x409d), 1, 'GUARDIAN MEADOW: LATIAS caught (she joined the roster) -> the ROM\'s 0x409D = 1');
  log.push('latios=' + travel(d, '44.16'));
  log.push('coord=' + d.walk(4, 10)); for (let k = 0; k < 5 && d.c.scene === 'ow' && d.running(); k++) d.scene(() => 0);
  log.push('catch2=' + catchOw(d));
});
console.log('side chapters: ' + Object.entries(sideLog).map(([k, x]) => k + '{' + x + '}').join(' '));

/* ---------- 7. THE FIRST BEAT OF EVERY CHAPTER, recorded in Node and (TACTICS_BROWSER=1) replayed on a phone ---------- */
const coordAt = (g, n, i) => { const m = R.world.map(g, n), k = m.events.coords && m.events.coords[i]; return k ? [k.x, k.y] : null; };
function fireBeat(d, b) {
  const seen = () => d.S().seen.includes(b.id);
  if (seen() || d.c.scene !== 'ow') return 'already';
  const map = b.map.group + '.' + b.map.num, t = b.trigger || {};
  if (at(d) !== map) travel(d, map);
  if (seen() || d.c.scene !== 'ow') return 'travel';
  if (t.object !== undefined) d.talk(t.object, () => 0);
  else if (t.coord !== undefined) { const k = coordAt(b.map.group, b.map.num, t.coord); if (k) d.walk(k[0], k[1]); }
  else if (t.bg !== undefined) bgAt(d, t.bg);
  for (let i = 0; i < 5 && d.c.scene === 'ow' && d.running(); i++) d.scene(() => 0);
  return seen() || d.c.scene !== 'ow' ? 'fired' : 'missed';
}
function mainStateFor(id) {
  for (const upto of [0x824, 0x825, 0x826, 0x827]) for (let k = K0; k <= CHAMP + 1; k++) {
    const S = sideState({ settleAt: k, upto }); if (S.chapterId === id) return [S, k];
  }
  if (id === 'secret-key') {                    // the SECRET KEY opens on the last MANSION win (settle past it plays the key's scene too)
    const k = stageIx('mansion-b1f'), d = startAt(sideState({ settleAt: k }), k, { at: 'cinnabar-mansion' });
    stageRow(d, 'cinnabar-mansion', 'mansion-b1f'); toWorld(d);
    if (d.S().chapterId === id) return [JSON.parse(JSON.stringify(d.S())), d.c.run.cleared];
  }
  return [null, -1];
}
// what a side chapter's test above did before its first beat (a ROM tree cut, the meadow's way round)
const BEFORE = { 'land-deed': (d) => { travel(d, '43.1'); d.talk(1, () => 0); }, 'guardian-meadow': (d) => { travel(d, '44.15', [24, 8]); } };
const SIDE_STATES = {
  mew: () => [sideState(), K0], articuno: () => { const k = stageIx('mansion-1f'); return [sideState({ settleAt: k }), k]; },
  sevii: () => { const k = stageIx('viridian-gym-a'); return [sideState({ settleAt: k, upto: 0x826 }), k]; },
  'buried-alive': () => [sideState({ flags: [0x23d, 0x500 + 369, 0x500 + 370, 0x500 + 371] }), K0],
  'four-points': () => [sideState({ flags: [0x23d] }), K0],
  'land-deed': () => [isleState([], { 350: 1, 339: 1 }), K0],
  'meteor-site': () => [isleState(LATE, LBAG, ['four-points', 'land-deed'], ['letter', 'letter-friend', 'land-deed']), K0],
  catacombs: () => [isleState(LATE, LBAG, ['four-points', 'land-deed'], ['letter', 'letter-friend', 'land-deed']), K0],
  'dread-mountain': () => [isleState(LATE, LBAG, ['four-points', 'land-deed'], ['letter', 'letter-friend', 'land-deed']), K0],
  'guardian-meadow': () => [isleState([...LATE, 0x82c, 0x211, 0x219, 0x226], LBAG, ['four-points', 'land-deed', 'dread-mountain'], ['letter', 'letter-friend', 'land-deed']), K0],
};
const journeys = [];
for (const ch of part.chapters) {
  const [S, k] = ch.optional ? (SIDE_STATES[ch.id] ? SIDE_STATES[ch.id]() : [null, -1]) : mainStateFor(ch.id);
  c.ok(!!S, 'first beat ' + ch.id + ': a state where the chapter is open');
  if (!S) continue;
  const d = startAt(S, k, { at: ch.node });
  d.rec = [];
  let r;
  if (d.c.scene === 'card') { d.card(); r = 'card'; }                                  // a walk chapter opens on its card at CONTINUE
  else if (ch.optional) r = sideOf(d, ch.node, ch.id);
  else if (ch.walk) r = storyRow(d, ch.node, ch.id);
  else { r = 'stage:' + stageRow(d, ch.node, ch.stages[0]); for (let i = 0; i < 6 && d.c.scene !== 'world' && d.c.scene !== 'ow'; i++) d.press('a'); }   // its first stage, from the world map
  if (d.c.scene === 'ow') d.scene(() => 0);
  if (BEFORE[ch.id] && d.c.scene === 'ow') BEFORE[ch.id](d);
  const firstSeen = () => ch.beats.find((b) => d.S().seen.includes(b.id));
  let how = 'entry';
  if (!firstSeen()) how = fireBeat(d, ch.beats[0]);
  const fb = firstSeen();
  c.ok(!!fb, 'first beat ' + ch.id + ': played in Node (' + r + ', ' + how + ')', d.where() + ' ' + d.c.scene);
  if (!fb) continue;
  d.rec.push(['t', 0]);
  journeys.push({ id: ch.id, beat: fb.id, run0: d.run0, rec: d.rec.slice(), scene: d.c.scene, chapter: d.S().chapterId, side: d.S().side || null, seen: d.S().seen.slice(), vars: { ...d.S().vars }, where: d.where() });
}
console.log('first beats: ' + journeys.map((j) => j.id + '>' + j.beat).join(' '));
c.eq(journeys.length, part.chapters.length, 'every chapter of the part reaches a first beat in Node');

if (process.env.TACTICS_BROWSER === '1') {
  const { withBrowser } = await import('./headless_cdp.mjs');
  const shots = process.env.TACTICS_SHOTS || outDir('story-k3');
  let srv = null;
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
      await page.setViewport(390, 844, { mobile: true, dpr: 2 });
      const H = 'window.__tacticsHub', ev = (x) => page.eval(x);
      const boot = async () => { await page.navigate(BASE + '/pokemonTactics/?seed=7'); return page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 }); };
      await boot();
      for (const j of journeys) {
        // [ow-wild] (the full merge) the Node recording walks with ENCOUNTERS off (makeDriver's default) and no move cut-ins (the page's anim.js, as story_johto_test):
        // the page's defaults ran Seafoam's Route 20 battle on a different stage than the recording saw
        await ev(`localStorage.clear(); localStorage.setItem('tactics.campaign.v1', ${JSON.stringify(P.encodeSave(j.run0))}); localStorage.setItem('tactics.encounters', 'off'); localStorage.setItem('tactics.anim', 'off'); 1`);
        c.eq(await boot(), 'ready', 'browser ' + j.id + ': the page boots on the saved run');
        await ev(`${H}.pause(true)`);
        const uv = await page.waitFor(`${H}.uv && ${H}.uv.state !== 'loading' && ${H}.uv.state`, { timeoutMs: 180000 }).catch(() => 'none');
        c.eq(uv, 'ready', 'browser ' + j.id + ': Ultra Violet is ready');
        await ev(`${H}.press('a')`);                    // CONTINUE, as startAt
        for (let i = 0; i < j.rec.length; i += 400) await ev(`(() => { const H = ${H}; for (const [k, v] of ${JSON.stringify(j.rec.slice(i, i + 400))}) { if (k === 'p') H.press(v); else H.tick(v); } return 1; })()`);
        await ev(`${H}.tick(0)`);
        const got = await ev(`(() => { const c = ${H}.campaign(), z = c.run && c.run.story ? c.run.story['${ZONE}'] : null, o = c.ow; return { scene: c.scene, chapter: z && z.chapterId, side: (z && z.side) || null, seen: z ? z.seen : [], vars: z ? z.vars : {}, where: o ? o.map.group + '.' + o.map.num + ' ' + o.player.x + ',' + o.player.y : c.scene }; })()`);
        c.eq([got.scene, got.chapter, got.side, got.where], [j.scene, j.chapter, j.side, j.where], 'browser ' + j.id + ': the page is where Node is after the first beat (' + j.beat + ')');
        c.ok(got.seen.includes(j.beat), 'browser ' + j.id + ': the first beat ' + j.beat + ' is seen on the page');
        c.eq(got.vars, JSON.parse(JSON.stringify(j.vars)), 'browser ' + j.id + ': the same ROM vars as Node');
        await page.screenshot(path.join(shots, 'k3_' + j.id + '.png'));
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
