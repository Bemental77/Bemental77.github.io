// tools/pokemonTactics_field_test.mjs -- [field] THE FIELD MOVES ON THE PARTY MENU (RULES.md "The party menu"): a member's field moves stand above
// Summary in its menu, by the ROM move's name. From the story's START menu: SWEET SCENT meets a wild Pokemon of the tile at once ("Looks like there's
// nothing here..." where there is none), FLY opens the WORLD MAP, DIG / TELEPORT leave a cave as the Escape Rope does, CUT / STRENGTH / ROCK SMASH /
// WHIRLPOOL / WATERFALL run the ROM's own A on what is ahead (CUT: "There's nothing to cut."), SURF steps onto the water ahead ("You can't
// surf here."), FLASH: "Can't use that here." (no map here is dark). SOFT-BOILED / MILK DRINK give a fifth of the user's max HP to another member
// ("Use on which Pokemon?", "<name>'s HP was restored by N point(s).", "Not enough HP..."). On the world map: "Can't use that here."
//   node tools/pokemonTactics_field_test.mjs
import { makeCounter, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, playOpening, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('field moves');
const G = await buildStoryGame();
const C = G.C, R = G.regions[ZONE], W = R.world;
const pack = G.kit.pack;
const clone = (x) => JSON.parse(JSON.stringify(x));
const mv = (n) => pack.moves.findIndex((m) => m && String(m.name).toLowerCase().replace(/[^a-z]/g, '') === n);
const ID = { cut: mv('cut'), fly: mv('fly'), surf: mv('surf'), flash: mv('flash'), dig: mv('dig'), scent: mv('sweetscent'), soft: mv('softboiled'), tackle: mv('tackle') };
c.ok(Object.values(ID).every((x) => x > 0), 'the field moves are ROM moves (by name)', J(ID));
const lines = (m) => { const v = C.view(m); return (v.ask ? v.ask.lines : v.msg || []).join('\n'); };

const d = makeDriver(G, 11, ZONE, { enc: 'off' });
playOpening(d); d.card();
d.travel(3, 0); d.exit('up');
c.ok(d.c.ow && d.c.ow.map.group === 3 && d.c.ow.map.num === 19, 'on Route 1', d.where());
{ // to the nearest grass
  const o = d.c.ow, m = W.map(o.map.group, o.map.num);
  let best = null;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) { const beh = m.behavior[y * m.width + x]; if ((beh === 2 || beh === 0x02) && !m.collision[y * m.width + x] && d.path(x, y)) { const n = d.path(x, y).length; if (!best || n < best[2]) best = [x, y, n]; } }
  if (best) d.walk(best[0], best[1]);
}
const base = clone(d.c);
const roster = base.run.roster;
roster[0].moves = [ID.scent, ID.cut, ID.dig, ID.fly]; roster[0].pp = [20, 30, 10, 15];
roster.push({ ...clone(roster[0]), species: 113, moves: [ID.soft, ID.tackle], pp: [10, 35], hp: undefined });
roster.push({ ...clone(roster[0]), moves: [ID.surf, ID.flash], pp: [15, 20] });
const P = (m, ...keys) => { for (const k of keys) m = C.press(m, k).model; return m; };
const party = (m) => { m = clone(m); m.owMenu = null; m.scene = 'party'; m.party = { cur: 0, hold: -1, from: 'ow' }; return m; };
const name = (k) => pack.moves[ID[k]].name;

/* ---- the menu ---- */
{
  const m = P(party(base), 'a'), a = C.view(m).ask;
  c.eq(a.menu.rows.map((r) => r.label).slice(0, 5), [name('scent'), name('cut'), name('dig'), name('fly'), 'Summary'], 'the member\'s field moves stand above Summary, by their ROM names');
  const m2 = clone(base); m2.scene = 'party'; m2.party = { cur: 0, hold: -1, from: 'ow' }; m2.run.roster[0].moves = [ID.tackle];
  c.eq(C.view(P(m2, 'a')).ask.menu.rows.map((r) => r.label), ['Summary', 'Switch', 'Item', 'Pok\u00e9dex', 'Cancel'], 'a member with no field move: the menu as before (Pokedex after Item)');
  const it = P(party(base), 'a', 'down', 'down', 'down', 'down', 'down', 'down', 'a');
  c.eq(it.party.menu && it.party.menu.kind, 'item', 'Item is still there under them');
  c.eq(P(it, 'b').party.menu, { kind: 'main', cur: 6 }, 'B from Item: back on the Item row');
}

/* ---- [field-rom] the list is the ROM's own table (read at run time, not written here) ---- */
{
  const { readFieldMoves } = await import('../pokemonTactics/js/party_rom.js');
  const T = readFieldMoves(G.kit.rom) || [], names = T.map((e) => String((pack.moves[e.move] || {}).name || '').toLowerCase().replace(/[^a-z]/g, ''));
  c.ok(T.length === 16 && names[0] === 'cut' && names.includes('dive') && names.includes('secretpower') && !names.includes('headbutt'), 'the ROM\'s field-move table: 16 moves, CUT first, DIVE and SECRET POWER in it, HEADBUTT not', J(names));
  const msgOf = (n) => (T[names.indexOf(n)] || {}).msg;
  c.eq([msgOf('cut'), msgOf('surf'), msgOf('softboiled'), msgOf('flash')], [7, 8, 16, 13], 'each entry\'s party message: nothing to cut, can\'t surf, not enough HP, can\'t use here (the lines the menu answers with)');
  const hb = mv('headbutt'), dv = mv('dive');
  const m = clone(base); m.scene = 'party'; m.party = { cur: 0, hold: -1, from: 'ow' }; m.run.roster[0].moves = [hb, dv, ID.tackle];
  const rows = C.view(P(m, 'a')).ask.menu.rows.map((r) => r.label);
  c.eq(rows.slice(0, 2), [pack.moves[dv].name, 'Summary'], 'a member knowing HEADBUTT and DIVE: only DIVE stands above Summary (the ROM\'s list)', J(rows));
  c.ok(/use that here/i.test(lines(P(m, 'a', 'a'))), 'DIVE used: the ROM\'s "Can\'t use that here."', lines(P(m, 'a', 'a')));
}

/* ---- on the field ---- */
const pick = (row, cur = 0) => { let m = party(base); m.party.cur = cur; m = P(m, 'a'); for (let i = 0; i < row; i++) m = P(m, 'down'); return C.press(m, 'a'); };
{
  const r = pick(0);
  c.ok(r.model.owWild && r.model.scene === 'ow' && r.effects.some((e) => e.type === 'fieldMove' && e.move === ID.scent), 'SWEET SCENT in the grass: a wild Pokemon at once', J({ wild: r.model.owWild && r.model.owWild.species, scene: r.model.scene }));
  const ind = clone(base); ind.ow.player.x = 0; ind.ow.player.y = 0;   // (a cell that is not grass: the map's corner)
  const m0 = party(ind); m0.run = clone(base.run);
  const r2 = C.press(P(m0, 'a'), 'a');
  c.ok(r2.model.scene === 'party' && /nothing here/.test(lines(r2.model)), 'SWEET SCENT off the grass: "Looks like there\'s nothing here..."', lines(r2.model));
  const rc = pick(1);
  c.ok(rc.model.scene === 'party' && lines(rc.model) === "There's nothing to cut.", 'CUT facing nothing: "There\'s nothing to cut." (the menu stays)', lines(rc.model));
  const rd = pick(2);
  c.ok(rd.model.scene === 'party' && lines(rd.model) === "Can't use that here.", 'DIG outdoors: "Can\'t use that here."', lines(rd.model));
  const rf = pick(3);
  c.ok(rf.model.scene === 'world' && !rf.model.ow, 'FLY: the WORLD MAP', rf.model.scene);
  const rs = pick(0, 2);
  c.ok(rs.model.scene === 'party' && /can't surf here/.test(lines(rs.model)), 'SURF with no water ahead: "You can\'t surf here."', lines(rs.model));
  const rl = pick(1, 2);
  c.eq(lines(rl.model), "Can't use that here.", 'FLASH: "Can\'t use that here." (no map here is dark)');
}

/* ---- SOFT-BOILED ---- */
{
  const m = party(base); m.party.cur = 1;
  m.run.roster[0].hp = 1;
  let s = P(m, 'a', 'a');
  c.ok(s.party.share && /Use on which/.test(lines(s)), 'SOFT-BOILED: "Use on which Pokemon?"', lines(s));
  s = P(s, 'left', 'a');
  c.ok(s.run.roster[0].hp > 1 && Number.isInteger(s.run.roster[1].hp), 'the member picked gets HP, the user gives it', J(s.run.roster.map((x) => x.hp)));
  c.ok(/HP was restored/.test(lines(s)), 'the ROM line says how much', lines(s));
  const low = clone(m); low.run.roster[1].hp = 2;
  c.eq(lines(P(low, 'a', 'a')), 'Not enough HP…', 'not enough HP: the ROM says so');
  const full = clone(m); full.run.roster[0].hp = undefined;
  const fs = P(full, 'a', 'a', 'left', 'a');
  c.ok(fs.run.roster[1].hp === undefined, 'a member already at full HP: nothing is taken', J(fs.run.roster[1].hp));
}

/* ---- on the world map ---- */
{
  const w = clone(base); w.ow = null; w.scene = 'party'; w.party = { cur: 0, hold: -1 }; w.run = clone(base.run);
  const r = C.press(P(w, 'a', 'down'), 'a');
  c.eq(lines(r.model), "Can't use that here.", 'on the world map: CUT says "Can\'t use that here."');
}

c.finish();
