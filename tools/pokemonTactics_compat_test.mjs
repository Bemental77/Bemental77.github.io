// tools/pokemonTactics_compat_test.mjs -- SAVES MADE BEFORE THE TACTICS-GENRE RULES (sim.js RULES_VERSION 2): a mid-battle campaign save, or a quick
// battle save, from before terrain bonuses, objectives, foe caps and extra wild Pokemon resumes under the rules it was played with (sim.js `plain`): the
// old unit list, no objective, no terrain bonus. A saved battle that still cannot replay costs that battle only, never the run. The versus handshake and
// its saved match carry the rules version, so builds of other rules refuse each other instead of drifting OUT OF SYNC.
//   node tools/pokemonTactics_compat_test.mjs
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { G, quick, pack, campaignStage } from './pokemonTactics_genre_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics compat');
const { hash, RULES_VERSION, RULE_FEATURES, featKey } = await tmod('sim.js');
const { newMember } = await tmod('progress.js');
const { createVersus } = await tmod('versus.js');
const { word } = await tmod('words.js');

/** A battle played under the OLD rules (the stage game with plain = true), stopped at a map moment of the player's phase after >= n commands. */
function oldBattle(stageId, seed, n = 14) {
  const idx = G.story.stages.findIndex((s) => s.id === stageId);
  const node = G.region.nodes[G.C.nodeOfStage(idx)].id;
  const roster = [152, 155, 158].map((sp) => ({ ...newMember(pack, sp, 9), held: 0 }));
  const game = G.stageGame(idx, 152, roster, {}, true), T = game.tactics, p = makePlayer(game);
  let m = T.begin(seed);
  for (let i = 0; i < 200000 && !m.sim.over && !(m.log.length >= n && m.sim.phase === 0 && m.scene === 'map' && !T.busy(m)); i++) { const k = p.next(m); m = (k === 'tick' || k === null ? T.tick(m) : T.press(m, k)).model; }
  const run = { starter: 152, roster, cleared: idx, at: node, bag: {} };
  // the record exactly as the old build wrote it: no `genre` part
  const battle = { kind: 'story', stage: idx, node, deploy: [0, 1, 2], roster, seed, bag: {}, commands: T.commands(m) };
  return { run, battle, m, game, idx };
}

for (const [stageId, seed] of [['route30', 1], ['route31', 2]]) {
  const o = oldBattle(stageId, seed);
  const plainGame = o.game, newGame = G.stageGame(o.idx, 152, o.battle.roster, {}, false);
  c.ok(o.battle.commands.length >= 14 && !o.m.sim.over, stageId + ': an old-rules battle mid-way (' + o.battle.commands.length + ' commands)');
  c.ok(plainGame.units.length !== newGame.units.length, stageId + ': the new stage has another unit list (foe cap / extra wild Pokemon)', J([plainGame.units.length, newGame.units.length]));
  let threw = false; try { newGame.replay(seed, o.battle.commands); } catch (_e) { threw = true; }
  c.ok(threw || newGame.replay(seed, o.battle.commands).hash !== plainGame.replay(seed, o.battle.commands).hash, stageId + ': the old log does NOT replay on the new stage (what discarded whole runs)');
  let cc = G.C.init({ seed: 1, saved: { run: o.run, battle: o.battle, at: 0 } });
  const r = G.press(cc, 'a'); cc = r.model;
  c.ok(!r.effects.some((e) => e.type === 'badSave' || e.type === 'battleDropped') && cc.scene === 'battle' && !!cc.run, stageId + ': CONTINUE resumes the battle, the run kept', J(r.effects.map((e) => e.type)));
  c.eq(cc.inner.sim.plain, 1, stageId + ': ... under the old rules (plain)');
  c.ok(cc.inner.sim.units.every((u) => u.moves.every((mv) => mv.kind !== 'status' && mv.drain === undefined && mv.recoil === undefined)) && cc.inner.sim.units.every((u) => !u.st), stageId + ': ... with no status layer (version 1 had none: status, draining and recoil moves are off, no unit has a condition)');
  c.eq(hash(cc.inner.sim), hash(o.m.sim), stageId + ': ... byte-identical to the battle as it was saved');
  c.ok(!cc.inner.sim.objective, stageId + ': ... with no objective (a rout, as it began)');
  // saved again, it stays an old-rules battle
  const rec = G.C.saveRecord(cc).record;
  c.eq(rec.battle.genre && rec.battle.genre.gr, 1, stageId + ': its next save says rules 1');
  let c2 = G.C.init({ seed: 1, saved: { ...rec, at: 0 } }); c2 = G.press(c2, 'a').model;
  c.ok(c2.scene === 'battle' && c2.inner.sim.plain === 1 && hash(c2.inner.sim) === hash(o.m.sim), stageId + ': ... and resumes the same again');
}

// a battle begun under the new rules saves gr = RULES_VERSION and resumes under them
{
  let cc = campaignStage('route30', { seed: 3 });
  const CT = G.C.stage(cc).game.tactics;
  for (let i = 0; i < 6000 && CT.busy(cc.inner); i++) cc = G.tick(cc).model;
  const u = cc.inner.sim.units.find((x) => x.side === 0);
  cc.inner.cursor = u.cell; cc = G.press(cc, 'a').model; cc = G.press(cc, 'a').model;
  cc.inner.menu.cursor = G.C.view(cc).inner.menu.rows.findIndex((r) => r.id === 'wait'); cc = G.press(cc, 'a').model;
  if (cc.inner.mode === 'face') cc = G.press(cc, 'a').model;   // [fh] FFT's facing select: WAIT as it stands
  const rec = G.C.saveRecord(cc).record;
  c.eq(rec.battle.genre.gr, RULES_VERSION, 'a new battle saves gr = ' + RULES_VERSION);
  let c2 = G.C.init({ seed: 1, saved: { ...rec, at: 0 } }); c2 = G.press(c2, 'a').model;
  c.ok(c2.scene === 'battle' && !c2.inner.sim.plain && hash(c2.inner.sim) === hash(cc.inner.sim), '... and resumes under the new rules, byte-identical');
}

// [rules:features] a battle saved by the version-2 build (genre.gr 2, no `ft`): it resumes under version 2 exactly -- no BREAK, the old Route 30
// (4 foes, no curve) -- and stays so when saved again; a new battle takes this build's features (state.feat) and the curve's Route 30 (3 foes)
{
  const idx = G.story.stages.findIndex((s) => s.id === 'route30'), node = G.region.nodes[G.C.nodeOfStage(idx)].id;
  const roster = [152, 155, 158].map((sp) => ({ ...newMember(pack, sp, 9), held: 0 }));
  const v2 = G.stageGame(idx, 152, roster, {}, false, []), T = v2.tactics, p = makePlayer(v2);
  let m = T.begin(7);
  c.ok(!m.sim.feat, 'v2 stage game: the state has no features (hashes as version 2 did)');
  for (let i = 0; i < 200000 && !m.sim.over && !(m.log.length >= 14 && m.sim.phase === 0 && m.scene === 'map' && !T.busy(m)); i++) { const k = p.next(m); m = (k === 'tick' || k === null ? T.tick(m) : T.press(m, k)).model; }
  const gs = T.genreSave(m); delete gs.ft; gs.gr = 2;            // exactly what the version-2 build wrote
  const battle = { kind: 'story', stage: idx, node, deploy: [0, 1, 2], roster, seed: 7, bag: {}, commands: T.commands(m), genre: gs };
  let cc = G.C.init({ seed: 1, saved: { run: { starter: 152, roster, cleared: idx, at: node, bag: {} }, battle, at: 0 } });
  const r = G.press(cc, 'a'); cc = r.model;
  c.ok(cc.scene === 'battle' && !r.effects.some((e) => e.type === 'battleDropped'), 'a version-2 save (gr 2, no ft) resumes', J(r.effects.map((e) => e.type)));
  c.ok(!cc.inner.sim.plain && !cc.inner.sim.feat && hash(cc.inner.sim) === hash(m.sim), '... under version 2 exactly: not plain, no features, byte-identical (' + battle.commands.length + ' commands)');
  c.eq(cc.inner.sim.units.filter((u) => u.side === 1).length, 4, '... on the stage it began on (Route 30: 4 foes, before the curve)');
  const rec = G.C.saveRecord(cc).record;
  c.eq(J(rec.battle.genre.ft), '[]', '... and its next save keeps no features');
  const fresh = campaignStage('route30', { seed: 3 });
  c.eq(J(fresh.inner.sim.feat), J(RULE_FEATURES.slice().sort()), 'a new campaign battle plays this build\'s features ' + J(RULE_FEATURES));
  c.eq(fresh.inner.sim.units.filter((u) => u.side === 1).length, 3, '... and the curve\'s Route 30 (3 foes)');
}

// a saved battle that cannot replay at all: that battle is dropped, the run is kept (it was the whole run before)
{
  const o = oldBattle('route30', 1, 2);
  const broken = { ...o.battle, commands: [...o.battle.commands, { t: 'move', unit: 'NOPE', to: 0 }] };
  let cc = G.C.init({ seed: 1, saved: { run: o.run, battle: broken, at: 0 } });
  const r = G.press(cc, 'a'); cc = r.model;
  c.ok(!r.effects.some((e) => e.type === 'badSave'), 'a battle that no longer replays: no badSave (the page would move the whole campaign to .bad)', J(r.effects.map((e) => e.type)));
  c.ok(r.effects.some((e) => e.type === 'battleDropped') && cc.scene === 'world' && !!cc.run && J(cc.run.roster) === J(o.run.roster), '... only the battle is dropped: back on the map, the run and roster kept', cc.scene);
  const rec = G.C.saveRecord(cc).record;
  c.ok(rec && rec.run && rec.battle === null, '... and the next save holds the run with no battle');
}

// a quick-battle save from before (no genre part) replays under the old rules; a new one under the new
{
  const T = quick.tactics, p = makePlayer(quick);
  let m = T.begin(4);
  for (let i = 0; i < 200000 && !m.sim.over && !(m.log.length >= 30 && m.sim.phase === 0 && m.scene === 'map' && !T.busy(m)); i++) { const k = p.next(m); m = (k === 'tick' || k === null ? T.tick(m) : T.press(m, k)).model; }
  // a battle PLAYED under the old rules: its first command (the opening move) resumed with no genre part, then played on (state.plain stays in the state)
  let mo = T.begin(4);
  for (let i = 0; i < 200000 && !mo.sim.over && mo.log.length < 1; i++) { const k = p.next(mo); mo = (k === 'tick' || k === null ? T.tick(mo) : T.press(mo, k)).model; }
  mo = T.begin(4, { seed: 4, commands: T.commands(mo) });
  for (let i = 0; i < 200000 && !mo.sim.over && !(mo.log.length >= 30 && mo.sim.phase === 0 && mo.scene === 'map' && !T.busy(mo)); i++) { const k = p.next(mo); mo = (k === 'tick' || k === null ? T.tick(mo) : T.press(mo, k)).model; }
  const old = T.begin(4, { seed: 4, commands: T.commands(mo) });
  c.eq(old.sim.plain, 1, 'a quick save with no genre part resumes under the old rules');
  c.ok(mo.log.length >= 30 && hash(old.sim) === hash(mo.sim), '... byte-identical to the old-rules battle as it was saved (' + mo.log.length + ' commands)');
  const now = T.begin(4, { seed: 4, commands: T.commands(m), genre: T.genreSave(m) });
  c.ok(!now.sim.plain && hash(now.sim) === hash(m.sim), 'a quick save of the new build resumes byte-identical under the new rules');
}

// VERSUS: the handshake's `sim` is the rules version; a hello of rules 1 (an old build) is refused; a saved match of rules 1 is not replayed
{
  const M = (k, o = {}) => ({ t: 'lstactics', v: 1, k, ...o });
  let seq = 1000;
  const mk = (extra = {}) => createVersus({ G, pages: [{ kind: 'rental', name: 'RENTAL', mons: [{ species: 6, moves: [] }] }], rng: () => (seq += 7919) >>> 0, romSha: 'x', ...extra });
  const H = mk(); H.press('a'); H.press('a'); H.press('start'); H.press('a'); H.net({ k: 'room', code: 'ABCDE' });
  const hh = H.net({ k: 'up' }), hello = (hh || []).filter((e) => e.type === 'send').map((e) => e.msg).find((x) => x.k === 'hello');
  c.eq(hello && hello.sim, RULES_VERSION, 'versus: the hello carries sim = the rules version (' + RULES_VERSION + ')');
  const Gs = mk(); Gs.press('down'); Gs.press('a'); Gs.press('a'); Gs.press('start'); Gs.net({ k: 'up' });
  const Gok = mk(); Gok.press('down'); Gok.press('a'); Gok.press('a'); Gok.press('start'); Gok.net({ k: 'up' });
  const fxOk = Gok.net({ k: 'msg', msg: M('hello', hello) });
  c.ok(Gok.state().scene !== 'notice' && fxOk.some((e) => e.type === 'send' && e.msg.k === 'seedb'), 'versus (control): a hello of rules ' + RULES_VERSION + ' is answered (seedb)');
  const fx1 = Gs.net({ k: 'msg', msg: M('hello', { ...hello, sim: 1 }) });
  c.ok(Gs.state().scene === 'notice' && fx1.some((e) => e.type === 'close') && !Gs.state().match, 'versus: a hello of rules 1 (an old build) is refused and the link closed', J({ scene: Gs.state().scene }));
  const old = mk({ room: 'ABCDE', role: 'host', resume: { v: 1, room: 'ABCDE', role: 'host', seed: 5, map: 0, teams: [[{ species: 6, moves: [] }], [{ species: 6, moves: [] }]], cmds: [] } });
  c.ok(!old.state().match, 'versus: a match saved by the old build (no rules) is not replayed');
  const cur = mk({ room: 'ABCDE', role: 'host', resume: { v: 1, rules: RULES_VERSION, room: 'ABCDE', role: 'host', seed: 5, map: 0, teams: [[{ species: 6, moves: [] }], [{ species: 6, moves: [] }]], cmds: [] } });
  c.ok(!cur.state().match, 'versus: a match saved with no feature key (the version-2 rules key) is not replayed');
  const cur3 = mk({ room: 'ABCDE', role: 'host', resume: { v: 1, rules: RULES_VERSION, feat: featKey(RULE_FEATURES), room: 'ABCDE', role: 'host', seed: 5, map: 0, teams: [[{ species: 6, moves: [] }], [{ species: 6, moves: [] }]], cmds: [] } });
  c.ok(!!cur3.state().match, 'versus (control): a match saved by this build (rules + feature key) is replayed');
  // [rules:features] the hello carries the feature key; a peer on the same version but other features (or none) is refused
  c.eq(hello && hello.feat, featKey(RULE_FEATURES), 'versus: the hello carries feat = ' + featKey(RULE_FEATURES));
  for (const [what, h] of [['rules 2 (the version-2 build)', { ...hello, sim: 2, feat: undefined }], ['other features', { ...hello, feat: 'break' }], ['no feature key', { ...hello, feat: undefined }]]) {
    const Gx = mk(); Gx.press('down'); Gx.press('a'); Gx.press('a'); Gx.press('start'); Gx.net({ k: 'up' });
    const fx = Gx.net({ k: 'msg', msg: M('hello', h) });
    c.ok(Gx.state().scene === 'notice' && fx.some((e) => e.type === 'close'), 'versus: a hello of ' + what + ' is refused');
    c.eq(Gx.view().msg, [word('refusedRules'), word('refusedRules2')], 'versus: the refusal of ' + what + ' says OTHER GAME VERSION / RELOAD BOTH PAGES, not TEAM REFUSED');
  }
}
c.finish();
