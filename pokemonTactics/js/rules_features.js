// pokemonTactics/js/rules_features.js -- THE RULE FEATURES inside a battle-rules version (sim.js RULES_VERSION), so parallel tracks can each add a
// rule without renumbering the version (CONTRACT.md "Rule features").
//
//   RULES_FEATURES                  the features this build plays (sorted ids). Each track adds ONE id; the integrator keeps the union.
//   hasFeature(list, id)            is `id` in a save's / a peer's feature list (absent list = none: a battle from before any feature)
//   sameFeatures(a, b)              do two builds play the same features (order ignored)? VERSUS peers that differ refuse each other.
//
//   'break'  Engage's BREAK (sim.js breaks); 'curve' the early-stage difficulty curve (curve.js); 'sup' FE supports (support.js)
//   'mapx'   map systems (Track C): REINFORCEMENTS (waves.js, state.reserve) and FOG OF WAR (fog.js, state.fog + the ambush stop)
//   'fh'     FFT FACING + HEIGHT (facing.js): unit.face, side / back HIT, high-ground HIT / DMG, height-dependent reach, climbing cost  [fh:rules]
//   'charge' FFT charge time for the ROM's two-turn moves (charge.js, charge_sim.js: state unit.chg / sinv / rch); 'rescue' Fire Emblem's RESCUE / DROP
//            (rescue.js: state unit.held / by, commands 'rescue' / 'drop')   [cx:features]
// Pure ES module: no imports, no DOM, no clock, no randomness.

export const RULES_FEATURES = Object.freeze(['break', 'charge', 'curve', 'fh' /* [fh:rules] */, 'mapx', 'rescue', 'sup']);   // [cx:features] + 'charge', 'rescue' (track r3-e)   // (integrated A+B+C) the ONE list; sim.js RULE_FEATURES is this

export function hasFeature(list, id) { return Array.isArray(list) && list.includes(id); }
export function sameFeatures(a, b) {
  const k = (x) => (Array.isArray(x) ? x.filter((s) => typeof s === 'string').slice().sort().join(',') : '');
  return k(a) === k(b);
}
