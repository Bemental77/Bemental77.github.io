// tools/pokemonTactics_versus_test.mjs -- VERSUS's protocol and lobby in NODE: two versus.js controllers wired together (no browser, no network).
//
//   node tools/pokemonTactics_versus_test.mjs
//
// Covers what a MODIFIED peer can try (each case sends hand-made messages and checks the other side refuses them) and the lobby / match flow:
//   * a command outside the sender's phase ({ t: 'end' } in the host's phase) is OUT OF SYNC, and the host keeps its phase;
//   * the host's commitment carries a 128-bit secret (seedr without it is refused), and a NEW commitment after the guest's number gets a FRESH number;
//   * a resume cannot swap the seed, the map or the guest's squad; a map number out of range is refused (no throw out of net());
//   * sync / cmd numbers and shapes are range-checked;
//   * an honest match: END TURN each side, the same hash on both; the turn box names whose turn it is (YOUR TURN / PLAYER n'S TURN);
//   * FORFEIT (confirm YES) ends the match on both sides; REMATCH on both starts a new match in the same room, same squads, a new seed;
//   * the squad header is a cursor stop (UP from the top row) where LEFT / RIGHT change the page, and picks survive a page change;
//   * a host's reload before the match re-opens THE SAME room; the map list has no two rows with the same name.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J } from './pokemonTactics_lib.mjs';

const c = makeCounter('pokemonTactics versus');
const JF = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const { buildCampaignGame } = await tmod('campaign_game.js');
const G = buildCampaignGame({ rom: readRom(), manifest: JF(tfile('stage.manifest.json')), storyManifest: JF(tfile('story.manifest.json')), textManifest: JF(path.join(root, 'pokemonarena', 'text_manifest.json')) });
const { createVersus } = await tmod('versus.js');
const R = await tmod('versus_rules.js');
const { SIM_VERSION } = await tmod('sim.js');

const rental = { kind: 'rental', name: 'RENTAL', mons: [{ species: 6, moves: [] }, { species: 9, moves: [] }, { species: 3, moves: [] }] };
const camp = { kind: 'campaign', name: 'CAMPAIGN', mons: [{ species: 155, moves: [] }, { species: 16, moves: [] }] };
let seq = 1000;
const mk = (extra = {}) => createVersus({ G, pages: [camp, rental], rng: () => (seq += 7919) >>> 0, romSha: 'x', ...extra });
const M = (k, o = {}) => ({ t: 'lstactics', v: 1, k, ...o });
const sends = (fx) => (fx || []).filter((e) => e.type === 'send').map((e) => e.msg);
/** Deliver every 'send' in fx from -> to, and the answers back, until quiet. */
function pump(from, to, fx) { for (const m of sends(fx)) pump(to, from, to.net({ k: 'msg', msg: JSON.parse(JSON.stringify(m)) })); }

/** Host + guest to the room (host: CREATE, pick cell 0, READY, mode BATTLE, map 0; guest: JOIN, pick cell 0, READY -> room-code entry, bypassed by net). */
function lobby() {
  const H = mk(), Gs = mk();
  H.press('a'); H.press('a'); H.press('start'); H.press('a'); H.press('a');   // CREATE, pick, READY, mode BATTLE, map 0
  Gs.press('down'); Gs.press('a'); Gs.press('up'); Gs.press('right'); Gs.press('down'); Gs.press('a'); Gs.press('start');
  H.net({ k: 'room', code: 'ABCDE' });
  return { H, Gs };
}
/** Both links up; the hellos and the seed exchange delivered. */
function connect() {
  const { H, Gs } = lobby();
  const hh = H.net({ k: 'up' }), gh = Gs.net({ k: 'up' });
  pump(Gs, H, gh); pump(H, Gs, hh);
  return { H, Gs };
}
const tickUntilIdle = (V, n = 400) => { for (let i = 0; i < n && V.tactics().busy(V.model()) && !V.model().sim.over; i++) V.tick(); };
/** END TURN through the map menu (START opens it) on the side whose phase it is; returns the effects. */
function endTurn(V) { tickUntilIdle(V); const fx = [...V.press('start'), ...V.press('down'), ...V.press('a')]; return fx; }   // the menu opens on BACK; down wraps to END TURN

/* ---- an honest match ---- */
{
  const { H, Gs } = connect();
  const hs = H.state(), gs = Gs.state();
  c.ok(!!hs.match && !!gs.match, 'honest: both sides start a match');
  c.eq(gs.match.seed, hs.match.seed, 'honest: the same seed');
  c.eq(gs.match.teams, hs.match.teams, 'honest: the same squads');
  c.eq(hs.match.teams[0].map((m) => m.species), [155], 'honest: the host squad is its pick (campaign page)');
  c.eq(hs.match.teams[1].map((m) => m.species), [6], 'honest: the guest squad is its pick (rental page, picked after a page change)');
  tickUntilIdle(H); tickUntilIdle(Gs);
  const hv = H.view().inner.turnTag, gv = Gs.view().inner.turnTag;
  c.eq(hv && hv.lines, ['YOUR TURN', 'READY 1/1'], "turn box: the host's own turn says YOUR TURN and READY a/b");
  c.eq(gv && gv.lines, ['TURN 1', "PLAYER 1'S TURN"], 'turn box: the waiting guest sees whose turn it is, by name');
  pump(H, Gs, endTurn(H));
  c.eq([H.state().match.phase, Gs.state().match.phase], [1, 1], 'honest: END TURN by the host reaches the guest');
  pump(Gs, H, endTurn(Gs));
  const a = H.state().match, b = Gs.state().match;
  c.ok(a.cmds.length === 2 && J(a.hashes) === J(b.hashes) && a.hash === b.hash && !H.state().error && !Gs.state().error, 'honest: two commands, the same hashes, no error', J([a.hashes, b.hashes, H.state().error, Gs.state().error]));

  /* FINDING 1: a command outside the sender's phase (the guest's { t: 'end' } in the host's phase 0) */
  const before = H.state().match;
  H.net({ k: 'msg', msg: M('cmd', { n: before.cmds.length, c: { t: 'end' }, h: '' }) });
  const after = H.state();
  c.eq([after.match.phase, after.match.cmds.length], [0, before.cmds.length], "a peer's { t: 'end' } in MY phase does not end it");
  c.ok(after.error && /not-your-phase/.test(after.error.why), "... and stops the match as OUT OF SYNC ('illegal: not-your-phase')", J(after.error));
}

/* ---- a command of the wrong shape; sync numbers ---- */
{
  const { H, Gs } = connect();
  tickUntilIdle(H);
  const fx = Gs.net({ k: 'msg', msg: M('sync', { from: -1 }) });
  c.eq(sends(fx).length, 0, 'sync from -1 is ignored');
  c.eq(sends(Gs.net({ k: 'msg', msg: M('sync', { from: 999 }) })).length, 0, 'sync past the commands this side has is ignored');
  pump(H, Gs, endTurn(H));
  Gs.net({ k: 'msg', msg: M('cmd', { n: 1, c: { t: 'wait', unit: 'F0', junk: 'x'.repeat(50) }, h: '' }) });
  c.ok(Gs.state().error && /shape/.test(Gs.state().error.why), 'a command with fields sim.js does not have is OUT OF SYNC (shape)', J(Gs.state().error));
}
/* ---- [fh] FFT facing: a WAIT with its face crosses the link; a face out of 0..3 (or on another command) is a shape error ---- */
{
  const { H, Gs } = connect();
  tickUntilIdle(H); tickUntilIdle(Gs);
  const m0 = H.model(), u = m0.sim.units.find((x) => x.side === 0 && x.alive);
  m0.cursor = u.cell;
  let fx = [...H.press('a'), ...H.press('a')];
  const wi = H.view().inner.menu.rows.findIndex((r) => r.id === 'wait'); H.model().menu.cursor = wi;
  fx.push(...H.press('a'));
  c.eq(H.model().mode, 'face', '[fh] versus: WAIT opens the facing select');
  fx.push(...H.press('left'), ...H.press('a'));
  pump(H, Gs, fx);
  const a = H.state().match, b = Gs.state().match;
  c.ok(J(a.cmds[a.cmds.length - 1]) === J({ t: 'wait', unit: u.id, face: 2 }) && J(a.hashes) === J(b.hashes) && !H.state().error && !Gs.state().error, '[fh] versus: { t: wait, face: 2 } reaches the peer, the same hashes, no error', J([a.cmds, b.cmds, Gs.state().error]));
  c.eq(Gs.model().sim.units.find((x) => x.id === u.id).face, 2, '[fh] versus: the peer\'s unit faces left too');
  for (const bad of [{ t: 'wait', unit: 'P1', face: 4 }, { t: 'move', unit: 'P1', to: 3, face: 1 }]) {
    const p = connect(); tickUntilIdle(p.H); tickUntilIdle(p.Gs);
    p.Gs.net({ k: 'msg', msg: M('cmd', { n: 0, c: bad, h: '' }) });
    c.ok(p.Gs.state().error && /shape/.test(p.Gs.state().error.why), '[fh] versus: ' + J(bad) + ' is OUT OF SYNC (shape)', J(p.Gs.state().error));
  }
}

/* ---- FINDING 2 + 3: the commitment ---- */
{
  const { H, Gs } = lobby();
  const hh = H.net({ k: 'up' }); Gs.net({ k: 'up' });
  const hello = sends(hh)[0];
  c.ok(/^[0-9a-f]{64}$/.test(hello.c) && hello.c !== R.sha256hex('tactics-vs|' + 0), 'the host hello carries a SHA-256 commitment');
  const b1 = sends(Gs.net({ k: 'msg', msg: hello })).find((m) => m.k === 'seedb').b;
  // a modified host re-hellos with a commitment it chose after seeing b1: the guest answers with a FRESH number
  const a2 = 77777, s2 = '0'.repeat(32), c2 = R.sha256hex('tactics-vs|' + a2 + '|' + s2);
  const b2m = sends(Gs.net({ k: 'msg', msg: { ...hello, c: c2 } })).find((m) => m.k === 'seedb');
  c.ok(b2m && b2m.b !== b1, 'a NEW commitment after the guest sent its number gets a FRESH number (the host cannot pick a after seeing b)', J([b1, b2m]));
  Gs.net({ k: 'msg', msg: M('seedr', { a: a2, s: s2, h: '' }) });
  c.ok(Gs.state().match && Gs.state().match.seed === R.mixSeed(a2, b2m.b) && Gs.state().match.seed !== R.mixSeed(a2, b1), '... so the seed mixes the fresh number, not the one the host saw');
}
{
  const { H, Gs } = lobby();
  const hh = H.net({ k: 'up' }); Gs.net({ k: 'up' });
  const hello = sends(hh)[0];
  // a commitment WITHOUT the secret (the old, brute-forceable form) does not open
  const a = 5, cOld = R.sha256hex('tactics-vs|' + a);
  Gs.net({ k: 'msg', msg: { ...hello, c: cOld } });
  Gs.net({ k: 'msg', msg: M('seedr', { a, h: '' }) });
  c.eq([Gs.state().scene, !!Gs.state().match], ['notice', false], 'a reveal with no 128-bit secret is refused');
}

/* ---- FINDING 5: a map number out of range ---- */
{
  const { H, Gs } = lobby();
  const hello = sends(H.net({ k: 'up' }))[0]; Gs.net({ k: 'up' });
  let threw = null;
  try { Gs.net({ k: 'msg', msg: { ...hello, map: 999 } }); } catch (e) { threw = e; }
  c.ok(!threw && Gs.state().scene === 'notice', 'a hello with map 999 is refused in the picture, nothing throws out of net()', threw && threw.message);
}

/* ---- FINDING 4: a resume cannot swap the match or the guest's squad ---- */
{
  const { H, Gs } = connect();
  const ms = H.state().match, team = J(Gs.state().match.teams[1]);
  const magikarp = [{ species: 129, moves: R.cleanMon(G.kit.pack, { species: 129, moves: [] }).moves }];
  Gs.net({ k: 'msg', msg: M('resume', { seed: (ms.seed + 1) >>> 0, map: ms.map, teams: [ms.teams[0], magikarp], cmds: [], h: '' }) });
  const s = Gs.state();
  c.ok(s.match.seed === ms.seed && J(s.match.teams[1]) === team, 'a resume with another seed and squad does not replace the match', J(s.match));
  c.ok(s.error && s.error.why === 'resume', '... and is flagged', J(s.error));
  // a guest with no match but a squad: a resume must carry THAT squad
  const { Gs: G2 } = lobby();
  G2.net({ k: 'up' });
  G2.net({ k: 'msg', msg: M('resume', { seed: 5, map: 0, teams: [ms.teams[0], magikarp], cmds: [], h: '' }) });
  c.eq([G2.state().scene, !!G2.state().match], ['notice', false], 'a guest with no match refuses a resume that is not its own squad');
}

/* ---- FORFEIT + REMATCH ---- */
{
  const { H, Gs } = connect();
  tickUntilIdle(H);
  H.press('start'); H.press('up');   // BACK -> FORFEIT
  c.eq(H.view().inner.menu && H.view().inner.menu.rows.map((r) => r.id), ['end', 'forfeit', 'back'], 'the map menu in VERSUS has FORFEIT');
  H.press('a');
  c.eq(H.state().confirm, 1, 'FORFEIT asks first (cursor on NO)');
  c.eq(H.view().overlay && H.view().overlay.lines, ['FORFEIT THE MATCH?'], '... in the picture');
  H.press('b');
  c.eq([H.state().confirm, H.state().ended], [null, null], 'B answers no');
  // the guest, waiting, can forfeit with START
  Gs.press('start');
  c.eq(Gs.state().confirm, 1, 'START while the other player moves asks to FORFEIT');
  Gs.press('up');
  const fx = Gs.press('a');
  c.eq(Gs.state().ended, { winner: 0, loser: 1 }, 'YES: the guest forfeits');
  pump(Gs, H, fx);
  c.eq(H.state().ended, { winner: 0, loser: 1 }, 'the host sees the forfeit: it wins');
  c.eq(H.view().overlay.lines, ['PLAYER 2 FORFEITED.', 'PLAYER 1 WINS!'], 'the result is in the picture on the host');
  c.eq(H.view().overlay.menu.rows.map((r) => r.id), ['rematch', 'title'], 'REMATCH and TITLE');
  const seed0 = H.state().match.seed;
  pump(H, Gs, H.press('a'));
  c.eq(Gs.view().overlay.menu.rows[0].label, 'REMATCH', 'the guest has not asked yet');
  pump(Gs, H, Gs.press('a'));
  const h2 = H.state(), g2 = Gs.state();
  c.ok(h2.match && g2.match && h2.match.seed === g2.match.seed && h2.match.seed !== seed0, 'REMATCH on both: a new match, the same seed on both, a new seed', J([seed0, h2.match, g2.match]));
  c.eq(g2.match.teams, h2.match.teams, 'REMATCH: the same squads');
  c.ok(!h2.ended && !g2.ended && !h2.error && !g2.error, 'REMATCH: a clean start');
  pump(H, Gs, endTurn(H));
  c.eq(Gs.state().match.hash, H.state().match.hash, 'REMATCH: the match runs in step');
}

/* ---- the squad header ---- */
{
  const V = mk();
  V.press('a');                                      // CREATE ROOM -> squad (campaign page, 2 cells)
  V.press('a');                                      // pick campaign cell 0
  V.press('up');
  c.eq(V.view().headOn, true, 'UP from the top row puts the cursor on the page name');
  V.press('right');
  c.eq([V.state().page, V.view().header, V.view().headOn], [1, 'RENTAL', true], 'RIGHT on the page name changes the page (and stays there)');
  V.press('down'); V.press('a');                     // pick rental cell 0
  c.eq(V.state().picks, [[0, 0], [1, 0]], 'picks survive a page change: a squad can mix pages');
  c.eq(V.view().ready.label, 'READY 2/4', 'READY counts both');
  const fx = V.press('start');
  c.ok(V.state().scene === 'mode' && fx.length === 0, 'READY with a mixed squad (the host chooses the mode next)');
  c.eq(V.state().team.map((m) => m.species), [155, 6], 'the mixed squad');
  const names = V.maps.map((m) => m.name);
  c.eq(names.length, new Set(names).size, 'no two maps share a name', J(names));
}

/* ---- FINDING 7: a host's reload before the match opens THE SAME room ---- */
{
  const V = mk({ room: 'QWERT', role: 'host' });
  c.eq(V.state().scene, 'squad', 'a host reload with no match: the squad picker');
  V.press('a'); V.press('start'); V.press('a');      // pick, READY, mode BATTLE
  const fx = V.press('a');
  c.eq(fx, [{ type: 'create', room: 'QWERT' }], 'the map pick re-opens the SAME room code');
}

c.finish();
