// tools/pokemonTactics_danger_test.mjs -- THE DANGER ZONE (danger.js, genre.js, genre_screen.js): the union equals the OR of each foe's own range; a
// walled foe (Sprout Tower 2F) reaches no cell across its walls; SELECT toggles it, the toggle is in the campaign save and comes back on CONTINUE;
// one golden frame (FNV-1a of the RGBA; --update rewrites it after a person LOOKED at the PNG).
//   node tools/pokemonTactics_danger_test.mjs [--update]
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { G, quick, settle, campaignStage, frameHash, goldens, png } from './pokemonTactics_genre_lib.mjs';
import { playStage } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics danger');
const UPDATE = process.argv.includes('--update');
const gold = goldens(UPDATE);
const { dangerOf, dangerCells, edges } = await tmod('danger.js');
const { reach, movOf, rangeOf } = await tmod('reach.js');

/* 1. the union is the OR of every foe's own range, on every state of a played quick battle */
{
  let states = 0, bad = 0;
  playStage(quick, 7, { onPress: (k, m) => {
    if (!m.sim || states > 60) return;
    states++;
    const or = new Set();
    for (const u of m.sim.units) if (u.side === 1 && u.alive) for (const x of dangerOf(m.sim, u.id)) or.add(x);
    if (J([...or].sort((a, b) => a - b)) !== J(dangerCells(m.sim, 1))) bad++;
  } });
  c.ok(states > 20 && bad === 0, 'the union equals the OR of the per-foe ranges on ' + states + ' states', bad + ' differ');
  // each foe's own range is reach.js's stops plus cells its damaging moves strike (the same range A on that foe shows: model.js peek)
  const m = settle(quick.tactics, quick.tactics.begin(3));
  for (const u of m.sim.units.filter((x) => x.side === 1)) {
    const d = new Set(dangerOf(m.sim, u.id)), stops = reach(m.sim, u.id).stops;
    c.ok(stops.every((s) => d.has(s)), 'foe ' + u.id + ': every move stop is in its danger range');
    let T = quick.tactics, mm = m; mm = { ...mm, cursor: u.cell };
    const r = T.press(mm, 'a').model, peek = r.peek ? new Set([...r.peek.stops, ...r.peek.strike]) : null;
    // (quick4) a foe with a stat-drop move (Natu's Leer) shows that move's reach on A too (model.js strikeArea, rules version 3), which the
    // danger range leaves out (it threatens no HP or status): its peek holds the whole danger range and may add more
    const drops = u.moves.some((mv) => mv.kind === 'foeStat' && mv.pp > 0);
    const extra = peek ? [...peek].filter((x) => !d.has(x)).length : 0, missing = peek ? [...d].filter((x) => !peek.has(x)).length : 0;
    c.ok(peek && missing === 0 && (drops || extra === 0), 'foe ' + u.id + ': A on it shows ' + (drops ? 'its whole danger range (plus its stat-drop reach)' : 'exactly its danger range (the old single-foe peek)'), peek ? missing + ' missing, ' + extra + ' extra' : 'no peek');
  }
}
/* 2. Sprout Tower 2F: a walled foe reaches no cell across its walls */
{
  const cc = campaignStage('sprout2', { seed: 2 });
  const s = cc.inner.sim, t = s.terrain, W = t.w;
  let cut = 0;
  for (const u of s.units.filter((x) => x.side === 1)) {
    const d = dangerOf(s, u.id), stops = reach(s, u.id).stops;
    // (rules version 3) each move's own reach (reach.js rangeOf: contact 1, damaging 1-2, status / stat drop / sound 1-3); danger.js counts damage and status moves
    // [fh] a ranged (non-contact) move reaches 1 farther from higher ground (facing.js HEIGHT.rangeUp)
    const fhUp = (s.feat || []).includes('fh') && !s.plain;
    const range = Math.max(0, ...u.moves.filter((m) => (m.kind === 'damage' || m.kind === 'status') && m.pp > 0).map((m) => (m.target === 11 ? 1 : s.plain ? (m.contact ? 1 : 2) : rangeOf(m)[1] + (fhUp && !m.contact ? 1 : 0))));
    const man = (a, b) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
    c.ok(d.every((x) => stops.includes(x) || stops.some((st) => man(st, x) <= range)), 'sprout2 ' + u.id + ': every danger cell is a stop or within ' + range + ' of one');
    c.ok(d.every((x) => t.cls[x] !== 'wall' && t.cls[x] !== 'ledge'), 'sprout2 ' + u.id + ': no wall or ledge cell is in it');
    // the straight-line "range" (every open cell within MOV + range) is cut by the walls for at least one foe
    const naive = [];
    for (let x = 0; x < t.cls.length; x++) if (t.cls[x] !== 'wall' && t.cls[x] !== 'ledge' && man(u.cell, x) <= movOf(u) + range) naive.push(x);
    if (naive.length > d.length) cut++;
  }
  c.ok(cut > 0, 'sprout2: the walls cut at least one foe\'s range short of the straight-line one (' + cut + ' foes)');
}
/* 3. SELECT toggles ALL FOES; the flag is saved with the battle and comes back on CONTINUE */
{
  let cc = campaignStage('route30', { seed: 3 });
  const T = G.C.stage(cc).game.tactics;
  for (let i = 0; i < 4000 && T.busy(cc.inner); i++) cc = G.tick(cc).model;
  c.eq(cc.inner.mode, 'free', 'the battle settles in free mode');
  let r = G.press(cc, 'select'); cc = r.model;
  c.ok(cc.inner.gx.danger === true && r.effects.some((e) => e.type === 'danger' && e.on), 'SELECT turns the danger zone on (effect danger)');
  const v = G.C.view(cc).inner;
  c.ok(v.gx && v.gx.danger && v.gx.danger.cells.length > 0, 'the view carries the danger cells', v.gx && v.gx.danger && v.gx.danger.cells.length);
  c.eq(J(v.gx.danger.edges.map((e) => e.c).sort((a, b) => a - b)), J(dangerCells(cc.inner.sim, 1)), 'the outline is drawn around exactly the union');
  // a move recomputes it (the key is the command count)
  const before = cc.inner.gx.dk;
  const rec = G.C.saveRecord(cc);
  c.ok(rec && rec.record.battle && rec.record.battle.genre && rec.record.battle.genre.danger === true, 'the campaign save keeps danger: true', J(rec && rec.record.battle && rec.record.battle.genre));
  let c2 = G.C.init({ seed: 1, saved: { run: rec.record.run, battle: rec.record.battle, at: 0 } });
  c2 = G.press(c2, 'a').model;
  c.ok(c2.scene === 'battle' && c2.inner.gx.danger === true, 'CONTINUE: the battle resumes with the danger zone on');
  c.ok(!!before, 'the cache key was set');
  // the frame (golden) + a PNG to LOOK at
  const f = G.render(cc);
  gold.check(c, 'danger-route30', frameHash(f));
  console.log('png', png(f, 'danger_route30'));
  // SELECT again turns it off; edges() of a single cell has four sides
  cc = G.press(cc, 'select').model;
  c.ok(cc.inner.gx.danger === false && !(G.C.view(cc).inner.gx || {}).danger, 'SELECT again turns it off');
  c.eq(J(edges([5], 4, 4)[0]), J({ c: 5, n: true, s: true, w: true, e: true }), 'edges: a lone cell has all four sides outlined');
}
/* the map menu's DANGER row: the same toggle for touch (no SELECT button on the phone) */
{
  const T = quick.tactics;
  let m = settle(T, T.begin(3));
  m = T.press(m, 'start').model;
  const row = () => T.view(m).menu.rows.find((r) => r.id === 'gxDanger');
  c.eq(row() && row().label, 'SHOW DANGER', 'the map menu has SHOW DANGER (what choosing it does)');
  m.menu.cursor = T.view(m).menu.rows.findIndex((r) => r.id === 'gxDanger');
  const r = T.press(m, 'a'); m = r.model;
  c.ok(m.mode === 'free' && T.view(m).gx.danger && T.view(m).gx.danger.cells.length > 0 && r.effects.some((e) => e.type === 'danger' && e.on), 'A on it: the menu closes onto the danger zone (effect danger on)');
  m = T.press(m, 'start').model;
  c.eq(row().label, 'HIDE DANGER', '... and the row now reads HIDE DANGER');
}
gold.write();
c.finish();
