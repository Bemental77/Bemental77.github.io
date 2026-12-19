// pokemonTactics/js/objective.js -- CHAPTER OBJECTIVES (Fire Emblem's "Defeat boss / Seize / Defend / Survive"), a SITE RULE (RULES.md "Objectives").
//
//   An objective lives in the sim state (state.objective), so it is deterministic, replayed and saved with the battle:
//     { kind: 'rout' | 'boss' | 'seize' | 'defend' | 'survive', cell?, unit?, turns? }      absent = rout (every stage made before objectives)
//   check(state, when)  -> { winner } | null        when = 'cmd' (after every command) or 'phase' (just after the phase passed; state.phase is the NEW side)
//     boss     the tagged foe (`unit`, a unit id) is down                                         -> side 0 wins
//     seize    a side-0 unit has ended its action on `cell`                                        -> side 0 wins
//     defend   a side-1 unit stands on `cell` when a phase ends -> side 1 wins; the start of player phase turns+1 -> side 0 wins
//     survive  the start of player phase turns+1                                                    -> side 0 wins
//     (rout, and the loss when every side-0 unit is down, stay sim.js's own rule for every kind)
//   [vsmodes] VERSUS modes (versus_rules.js modeObjective; never a story stage), decided for EITHER side:
//     captain  { units: [side 0's captain id, side 1's] }: a side whose captain is down loses (both in one exchange: the side whose phase it is wins)
//     hill     { cell }: when a phase passes, the side whose phase BEGINS wins if one of its units stands on `cell` (it held the mark the whole
//              foe phase)
//     timed    { turns }: at the start of turn turns+1 the side with more units standing wins; equal: the larger sum of each unit's HP share
//              (per mille, rounded down); equal again: side 1 (side 0 moved first)
//   resolve(spec, units)  a manifest objective -> the sim one: { kind:'boss', trainer: k } names trainer k's STRONGEST party member (the highest level,
//                         ties to the later one: its ace) by unit id;
//                         a seize / defend `cell` given as [x, y] on the stage is turned into a cell index by the caller (game.js).
//   label(obj, bossName) -> [{ key, vars }]  the words of the objective line (words.js tx*; the boss's ROM name is drawn beside txBoss)
//   TURN_LIMIT  the default stage turn limit (RULES.md); a stage may carry its own `turnLimit`.
// Pure ES module: no DOM, no clock, no randomness.

export const KINDS = Object.freeze(['rout', 'boss', 'seize', 'defend', 'survive', 'captain', 'hill', 'timed' /* [vsmodes] */]);
export const TURN_LIMIT = 30;
/** Objectives that a turn limit can end with TIME UP (survive and defend end by their own turn count). */
export const LIMITED = Object.freeze(['rout', 'boss', 'seize']);

export function kindOf(obj) { return obj && KINDS.includes(obj.kind) ? obj.kind : 'rout'; }

export function check(state, when) {
  const ob = state && state.objective;
  if (!ob || ob.kind === 'rout') return null;
  const units = state.units;
  if (ob.kind === 'boss') {
    const b = units.find((u) => u.id === ob.unit);
    return b && !b.alive ? { winner: 0 } : null;
  }
  // [vsmodes] begin
  if (ob.kind === 'captain') {
    const down = (ob.units || []).map((id) => { const u = units.find((x) => x.id === id); return !u || !u.alive; });
    if (down[0] && down[1]) return { winner: state.phase === 1 ? 1 : 0 };
    if (down[0]) return { winner: 1 };
    if (down[1]) return { winner: 0 };
    return null;
  }
  if (ob.kind === 'hill') {
    if (when !== 'phase') return null;
    return units.some((u) => u.side === state.phase && u.alive && u.cell === ob.cell) ? { winner: state.phase } : null;
  }
  if (ob.kind === 'timed') {
    if (when !== 'phase' || state.phase !== 0 || state.turn <= (ob.turns | 0)) return null;
    const n = [0, 0], hp = [0, 0];
    for (const u of units) if (u.alive) { n[u.side]++; hp[u.side] += Math.floor(((u.hp | 0) * 1000) / Math.max(1, u.maxHp | 0)); }
    if (n[0] !== n[1]) return { winner: n[0] > n[1] ? 0 : 1 };
    return { winner: hp[0] > hp[1] ? 0 : 1 };
  }
  // [vsmodes] end
  if (ob.kind === 'seize') {
    return units.some((u) => u.side === 0 && u.alive && u.acted && u.cell === ob.cell) ? { winner: 0 } : null;
  }
  if (when !== 'phase') return null;
  if (ob.kind === 'defend' && units.some((u) => u.side === 1 && u.alive && u.cell === ob.cell)) return { winner: 1 };
  if ((ob.kind === 'defend' || ob.kind === 'survive') && state.phase === 0 && state.turn > (ob.turns | 0)) return { winner: 0 };
  return null;
}

/** [blockers:rout] The manifest objective a stage is played under for the battle's rule features `feat`: under 'rout' (rules_features.js) a DEFEAT
 *  ('boss') stage is a ROUT (null: every foe down); without it (a battle saved before) the manifest's own. */
export function specOf(spec, feat) { return spec && spec.kind === 'boss' && Array.isArray(feat) && feat.includes('rout') ? null : spec || null; }

/** A manifest objective ({ kind, trainer?, cell?, turns? }) -> the sim's ({ kind, unit?, cell?, turns? }); null for rout / absent. */
export function resolve(spec, units, cellOf) {
  if (!spec || !KINDS.includes(spec.kind) || spec.kind === 'rout') return null;
  const out = { kind: spec.kind };
  if (spec.kind === 'boss') {
    const mine = units.filter((u) => u.side === 1 && (u.trainer | 0) === (spec.trainer | 0) && !u.extra);
    if (!mine.length) throw new Error('objective: no unit for boss trainer ' + spec.trainer);
    // the boss is the party's STRONGEST member: the highest level, ties to the later one (the ace); a party of equals keeps its last member
    let ace = mine[0];
    for (const u of mine) if ((u.level | 0) >= (ace.level | 0)) ace = u;
    out.unit = ace.id;
  }
  if (spec.kind === 'seize' || spec.kind === 'defend') {
    const c = Array.isArray(spec.cell) ? cellOf(spec.cell[0], spec.cell[1]) : spec.cell;
    if (!Number.isInteger(c) || c < 0) throw new Error('objective: ' + spec.kind + ' needs a cell');
    out.cell = c;
  }
  if (spec.kind === 'defend' || spec.kind === 'survive') out.turns = Math.max(1, spec.turns | 0);
  return out;
}

/** The objective line as word keys (words.js); txBoss is followed by the boss's ROM name, drawn as its own string. */
export function label(obj) {
  const k = kindOf(obj);
  if (k === 'boss') return { key: 'txBoss', vars: {} };
  if (k === 'seize') return { key: 'txSeize', vars: {} };
  if (k === 'defend') return { key: 'txDefend', vars: { n: obj.turns | 0 } };
  if (k === 'survive') return { key: 'txSurvive', vars: { n: obj.turns | 0 } };
  if (k === 'captain') return { key: 'txCaptain', vars: {} };                  // [vsmodes]
  if (k === 'hill') return { key: 'txHill', vars: {} };
  if (k === 'timed') return { key: 'txTimed', vars: { n: obj.turns | 0 } };
  return { key: 'txRout', vars: {} };
}
