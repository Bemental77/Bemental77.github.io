// tools/pokemonTactics_meetband.mjs -- (merge v1.1.0) WHAT A STAGE'S MAP ALLOWS meet.js (MEET's band), for the meet / win suites.
//
// meet.js takes the band when the map allows it, else the least GAP that keeps `man`, else the stage's own entry ('kept'; RULES.md "Where a trainer
// battle starts"). The suites pinned the band on every stage origin/prod had; the story parts added stages on maps that allow no opening in it (the
// S.S. Anne's 6 x 9 cabins with four trainers in them, Route 20's trainers out on the sea). This reads, from the ROM map alone, whether ANY place a
// ground walker reaches from your first tile could open in the band (your deploy tiles placed there as meet.js places them) -- so a suite asserts the band exactly where the map allows it, and a stage
// whose map does not is checked to be one (never a free pass: a stage that allows the band and misses it still fails).
//
//   bandRoom(state, feat, { TR, gapOf, placeCells, MEET }) -> { man, band, cells }
//     every cell a ground walker reaches from your first tile is tried as meet.js tries it: your deploy tiles placed from it (meet.js placeCells,
//     strict, slot order, as many as you deploy), then the foes placed around their own anchors with your tiles taken (meet.js open())
//     man:   some such set of tiles stands at least MEET.man (Manhattan) from every foe, every tile
//     band:  some such set does that AND its GAP (meet.js gapOf) is MEET.min..MEET.max
//     cells: how many cells the walker reaches
//     and, as meet.js keeps it, from the first tile no more foes are out of walking reach (a ledge is one-way) than from your first tile now, and the
//     mark is still reached if it was. A stage it calls forbidden is one (no set of tiles anywhere opens in the band); a stage it calls allowed
//     that misses the band still fails.
// The walker is meet.js's: a plain ground Pokemon (terrain.js stepTo / canStand), from the slot-0 unit of yours.

const GROUND = Object.freeze({ traits: Object.freeze({}) });

export function bandRoom(s, feat, { TR, gapOf, placeCells, MEET }) {
  const t = s.terrain, W = t.w;
  const mine = s.units.filter((u) => u.side === 0).sort((a, b) => (a.slot | 0) - (b.slot | 0));
  const foes = s.units.filter((u) => u.side === 1 && u.alive).map((u) => u.cell);
  const man = (a, b) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
  if (!mine.length || !foes.length) return { man: false, band: false, cells: 0 };
  const seen = new Set([mine[0].cell]), q = [mine[0].cell];
  while (q.length) { const x = q.shift(); for (const d of TR.DIRS) { const r = TR.stepTo(t, GROUND, x, d); if (r && !seen.has(r.to)) { seen.add(r.to); q.push(r.to); } } }
  const foeSet = new Set(foes), H = t.h, mark = s.objective && Number.isInteger(s.objective.cell) ? s.objective.cell : -1;
  const foeUnits = s.units.filter((u) => u.side === 1 && u.alive).sort((a, b) => (a.slot | 0) - (b.slot | 0));
  const stuck = (from, fc = foes) => {   // meet.js stuckOf
    const sn = new Set([from]), qq = [from];
    for (let i = 0; i < qq.length; i++) for (const d of TR.DIRS) { const r = TR.stepTo(t, GROUND, qq[i], d); if (r && !sn.has(r.to)) { sn.add(r.to); qq.push(r.to); } }
    const near = (c) => sn.has(c) || TR.DIRS.some((d) => sn.has(TR.neighbor(W, H, c, d)));
    return { foes: fc.filter((c) => !near(c)).length, mark: mark >= 0 ? sn.has(mark) : true };
  };
  const s0 = stuck(mine[0].cell);
  let anyMan = false, band = false;
  for (const x of seen) {
    if (foeSet.has(x) || !TR.canStand(t, GROUND, x)) continue;
    const taken = [], you = placeCells(t, mine.map((u) => ({ ...GROUND, slot: u.slot })), x, taken, true);   // meet.js open(): your tiles first
    if (!you) continue;
    const them = placeCells(t, foeUnits, foeUnits.length ? foeUnits[0].anchor : x, taken);
    if (!them || !you.every((a) => them.every((f) => man(a, f) >= MEET.man)) || them.includes(mark)) continue;
    const st = stuck(you[0], them);
    if (st.foes > s0.foes || (!st.mark && s0.mark)) continue;
    anyMan = true;
    const g = gapOf(t, feat, you, them, MEET.max);
    if (g >= MEET.min && g <= MEET.max) { band = true; break; }
  }
  return { man: anyMan, band, cells: seen.size };
}
