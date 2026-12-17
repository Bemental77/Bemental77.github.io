// tools/pokemonTactics_fainting_test.mjs -- CLASSIC / CASUAL (fainting.js, the campaign's mode picker; RULES.md "Fainting modes"): NEW GAME -> the
// zone -> FAINTED POKeMON (CLASSIC / CASUAL; the cursor opens on CASUAL) -> the starters; B walks back. The run stores the mode (run.faint); a run
// saved before the picker plays CASUAL. CLASSIC: a member down at the end of a WON story stage leaves the roster for good (the ROM's faint line is
// read, its held item goes to the bag, a recruit may take the place); CASUAL keeps it (as before). A lost stage changes nothing in either mode.
//   node tools/pokemonTactics_fainting_test.mjs [--update]
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { G, pack, png, frameHash, goldens, playCampaignStage } from './pokemonTactics_genre_lib.mjs';

const c = makeCounter('pokemonTactics fainting');
const gold = goldens(process.argv.includes('--update'));
const { newMember } = await tmod('progress.js');
const { modeOf, fallenOf, leave, FAINT_MODES, DEFAULT_MODE } = await tmod('fainting.js');
const { word } = await tmod('words.js');
const P = (m, a) => G.press(m, a).model;

/* the picker */
{
  let m = G.C.init({ seed: 1 });
  m = P(m, 'a');                                                   // NEW GAME
  if (m.scene === 'zone') m = P(m, 'a');                           // JOHTO
  c.eq(m.scene, 'fmode', 'NEW GAME -> (the zone) -> the fainting-mode picker');
  c.eq(FAINT_MODES[m.cur], 'casual', 'the cursor opens on CASUAL (what every run before the picker played)');
  const v = G.C.view(m);
  c.eq(J(v.fmodes.map((r) => r.label)), J([word('fmClassic'), word('fmCasual')]), 'the rows: CLASSIC, CASUAL');
  c.ok(J(v.msg).includes('COMES BACK'), 'the message box says what CASUAL does', J(v.msg));
  const f0 = G.render(m); gold.check(c, 'fmode-casual', frameHash(f0)); console.log('png', png(f0, 'fmode_casual'));
  m = P(m, 'up');
  c.ok(J(G.C.view(m).msg).includes('FOR GOOD'), 'on CLASSIC the box says a fainted Pokemon leaves for good');
  const f1 = G.render(m); gold.check(c, 'fmode-classic', frameHash(f1)); console.log('png', png(f1, 'fmode_classic'));
  m = P(m, 'a');
  c.eq(m.scene, 'starter', 'A -> the starters');
  m = P(m, 'b');
  c.ok(m.scene === 'fmode' && FAINT_MODES[m.cur] === 'classic', 'B on the starters -> back to the picker, on the mode chosen');
  m = P(m, 'b');
  c.ok(m.scene === 'zone' || m.scene === 'title', 'B on the picker -> back to the zones (or the title)', m.scene);
  if (m.scene === 'zone') m = P(m, 'a');
  for (let i = 0; i < 3 && FAINT_MODES[m.cur] !== 'classic'; i++) m = P(m, 'up');
  m = P(m, 'a');                                                   // CLASSIC
  m = P(m, 'a'); m = P(m, 'a');                                    // the starter, YES
  c.eq(m.run && m.run.faint, 'classic', 'the run stores CLASSIC (run.faint)');
  // a tap on a row picks it
  let t = G.C.init({ seed: 1 }); t = P(t, 'a'); if (t.scene === 'zone') t = P(t, 'a');
  const row = G.C.view(t).fmodes[0];
  c.ok(G.C.view(t).fmodes[0].id === 'classic' && !G.C.view(t).fmodes[0].on, 'the picker opens off CLASSIC');
  t = G.pointer(t, { kind: 'click', x: row.x + 20, y: row.y + 8 }).model;
  c.ok(t.scene === 'fmode' && FAINT_MODES[t.cur] === 'classic', 'a first tap on CLASSIC only moves the cursor (no permadeath in one tap)', t.scene);
  c.eq(J(G.C.view(t).msg), J([G.C.view(t).msg[0], 'BATTLE LEAVES THE TEAM FOR GOOD.']), '... and the message box shows the CLASSIC rule');
  t = G.pointer(t, { kind: 'click', x: row.x + 20, y: row.y + 8 }).model;
  c.ok(t.scene === 'starter' && t.faint === 'classic', 'a second tap on CLASSIC picks it');
  let u = G.C.init({ seed: 1 }); u = P(u, 'a'); if (u.scene === 'zone') u = P(u, 'a');
  const cas = G.C.view(u).fmodes.find((r) => r.on);
  u = G.pointer(u, { kind: 'click', x: cas.x + 20, y: cas.y + 8 }).model;
  c.ok(u.scene === 'starter' && u.faint === cas.id, 'a tap on the shown mode (its rule already on screen) picks it in one tap', u.scene);
}
/* the rule (pure) */
{
  c.eq(modeOf({ starter: 1 }), DEFAULT_MODE, 'a run saved before the picker (no run.faint) plays ' + DEFAULT_MODE.toUpperCase());
  const end = { units: [{ id: 'P0', alive: true }, { id: 'P1', alive: false }, { id: 'P2', alive: true }] };
  c.eq(J(fallenOf({ faint: 'classic' }, { kind: 'story', deploy: [2, 0, 1] }, end)), '[0]', 'fallenOf: the roster index of the deployed member that is down');
  c.eq(J(fallenOf({ faint: 'casual' }, { kind: 'story', deploy: [2, 0, 1] }, end)), '[]', '... none in CASUAL');
  c.eq(J(fallenOf({ faint: 'classic' }, { kind: 'wild', deploy: [2, 0, 1] }, end)), '[]', '... none after a WILD battle (story battles only)');
  const lv = leave({ roster: [{ species: 1, held: 0 }, { species: 4, held: 7 }, { species: 7 }] }, [1]);
  c.ok(lv.roster.length === 2 && lv.roster.every((m) => m.species !== 4) && J(lv.items) === '[7]', 'leave(): the member goes, its held item back to the bag');
}
/* a won story stage with a member that fainted: CLASSIC loses it, CASUAL keeps it */
function stageWith(mode, seed) {
  const idx = G.story.stages.findIndex((s) => s.id === 'route30'), node = G.region.nodes[G.C.nodeOfStage(idx)].id;
  // a Pidgey at 1 HP, deployed FIRST ([meet:stage] the battle now opens a short walk from the foes, and the two L14s win it by turn 3: the Pidgey,
  // deployed last, was never reached; deployed first, the scripted player walks it in and it falls)
  const roster = [{ ...newMember(pack, 16, 3), held: 0, hp: 1 }, { ...newMember(pack, 155, 14), held: 0 }, { ...newMember(pack, 158, 14), held: 0 }];
  const run = { starter: 155, roster, cleared: idx, at: node, bag: {}, ...(mode ? { faint: mode } : {}) };
  let cc = G.C.init({ seed, saved: { run, battle: null, at: 0 } });
  cc = P(cc, 'a'); cc = P(cc, 'a'); cc = P(cc, 'a'); cc = P(cc, 'start');
  return cc;
}
let shot = false;
for (const mode of ['classic', 'casual', null]) {
  let found = null;
  for (let seed = 1; seed <= 12 && !found; seed++) {
    const cc = stageWith(mode, seed);
    if (cc.scene !== 'battle') { c.ok(false, 'BEGIN did not start the battle', cc.scene); break; }
    const r = playCampaignStage(cc);
    const end = r.c.inner && r.c.inner.sim;
    if (!r.effects.some((e) => e.type === 'won')) continue;
    const pidgeyDown = end && end.units.find((u) => u.id === 'P0' && u.species === 16 && !u.alive);
    if (pidgeyDown) found = r;
  }
  if (!found) { c.ok(false, (mode || 'no mode') + ': no seed gave a won stage with the 1-HP Pidgey down'); continue; }
  let m = found.c;
  const lines = [];
  for (let i = 0; i < 400 && m.scene !== 'world'; i++) {
    const v = G.C.view(m);
    if (m.scene === 'story' && v.msg) { lines.push(J(v.msg)); if (!shot && mode === 'classic' && J(v.msg).includes('FOR GOOD')) { const f = G.render(m); gold.check(c, 'fallen-line', frameHash(f)); console.log('png', png(f, 'fallen_line')); shot = true; } }
    if (m.scene === 'recruit' && mode === 'classic') { const f = G.render(m); console.log('png', png(f, 'fallen_recruit')); }
    m = P(m, 'a');
  }
  const has16 = m.run.roster.some((x) => x.species === 16);
  if (mode === 'classic') {
    c.ok(!has16, 'CLASSIC: the Pidgey that fainted has left the roster (' + J(m.run.roster.map((x) => x.species)) + ')');
    c.ok(lines.some((l) => l.includes('FOR GOOD')) && lines.some((l) => /fainted/i.test(l)), 'CLASSIC: the ROM faint line and "' + word('fmGone') + '" are read', lines.slice(0, 3).join(' | '));
  } else c.ok(has16, (mode || 'a run with no mode (saved before the picker)') + ': the Pidgey is kept (' + J(m.run.roster.map((x) => x.species)) + ')');
}
/* a LOST stage changes nothing in CLASSIC */
{
  const idx = G.story.stages.findIndex((s) => s.id === 'route30'), node = G.region.nodes[G.C.nodeOfStage(idx)].id;
  const roster = [{ ...newMember(pack, 16, 2), held: 0, hp: 1 }];
  let cc = G.C.init({ seed: 3, saved: { run: { starter: 155, roster, cleared: idx, at: node, bag: {}, faint: 'classic' }, battle: null, at: 0 } });
  cc = P(cc, 'a'); cc = P(cc, 'a'); cc = P(cc, 'a'); cc = P(cc, 'start');
  const r = playCampaignStage(cc);
  let m = r.c;
  for (let i = 0; i < 400 && m.scene !== 'world'; i++) m = P(m, m.scene === 'lost' ? 'b' : 'a');
  c.ok(r.effects.some((e) => e.type === 'lost') && m.run.roster.length === 1 && m.run.roster[0].species === 16, 'CLASSIC: a LOST stage keeps the roster as it went in', J(m.run.roster.map((x) => x.species)));
}
gold.write();
c.finish();
