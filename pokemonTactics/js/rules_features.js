// pokemonTactics/js/rules_features.js -- THE RULE FEATURES inside a battle-rules version (sim.js RULES_VERSION), so parallel tracks can each add a
// rule without renumbering the version (CONTRACT.md "Rule features").
//
//   RULES_FEATURES                  the features this build plays (sorted ids). Each track adds ONE id; the integrator keeps the union.
//   hasFeature(list, id)            is `id` in a save's / a peer's feature list (absent list = none: a battle from before any feature)
//   sameFeatures(a, b)              do two builds play the same features (order ignored)? VERSUS peers that differ refuse each other.
//
//   'act'    the act-then-move rules (track tfix-1, RULES.md): Canter, Speed follow-ups and MOV, counters that respect sleep / freeze / flinch /
//            paralysis / confusion, the ROM abilities, per-move ranges, every multi-strike / charge / recharge / self-KO ... move on the grid, heals,
//            Protect / Endure / screens, the smarter foe AI. A battle saved without it plays the rules it was saved under (sim.js createState legacyMoves)
//   'break'  Engage's BREAK (sim.js breaks); 'catch' catching (catch.js: THROW a Poke Ball at a wild Pokemon, the wild flight; RECRUIT ONE retired); 'curve' the early-stage difficulty curve (curve.js); 'sup' FE supports (support.js)
//   'ballblock' [ballblock] a Poke Ball thrown at a TRAINER's Pokemon is blocked as the ROM blocks it (Cmd_handleballthrow BATTLE_TYPE_TRAINER ->
//            BattleScript_TrainerBallBlock, and the bag's BattleUseFunc_PokeBallEtc RemoveBagItem first): the ball is spent and the thrower's action is
//            spent ('finishaction'); nothing else happens. A battle saved without it keeps the old site rule (the lines only, nothing spent)
//   'items3' the wider ITEM action (item_use.js: an adjacent ally, cures, Revive, X items, Dire Hit, PP items, escape items; a loss keeps the bag)
//   'mapx'   map systems (Track C): REINFORCEMENTS (waves.js, state.reserve) and FOG OF WAR (fog.js, state.fog + the ambush stop)
//   'fh'     FFT FACING + HEIGHT (facing.js): unit.face, side / back HIT, high-ground HIT / DMG, height-dependent reach, climbing cost  [fh:rules]
//   'charge' FFT charge time for the ROM's two-turn moves (charge.js, charge_sim.js: state unit.chg / sinv / rch); 'rescue' Fire Emblem's RESCUE / DROP
//            (rescue.js: state unit.held / by, commands 'rescue' / 'drop')   [cx:features]
//   'rout'   [blockers:rout] a story stage whose objective is DEFEAT (objective.js 'boss') is played as ROUT: every foe down (owner: "all pokemon need
//            to die"). The stage game drops the boss objective (objective.js specOf); a battle saved without it keeps its DEFEAT
//   'near'   [wild:near] a wild battle's Pokemon start 2..4 walking steps from the squad, in the ROM's tall grass where there is some (wild_near.js;
//            game.js buildWildStage sets their anchors). No sim rule reads it: a battle saved without it keeps the field's foe cell
//   'meet'   [meet:stage] a TRAINER battle opens a short walk apart: your deploy tiles walk up to the trainers (a DEFEND stage: the nearest party walks
//            up to you), the GAP to a cell next to a foe 3..4, no tile within 3 cells of a foe (meet.js; game.js buildCampaignStage). No sim rule reads it
//   'win'    [win:stage] a TRAINER battle is fought on a window of the ROM map cut around where its trainers stand (win.js; game.js
//            buildCampaignStage), you coming in on the side of the stage's ROM entry. No sim rule reads it: a battle saved without it keeps the stage's rect
// Pure ES module: no imports, no DOM, no clock, no randomness.

export const RULES_FEATURES = Object.freeze(['act', 'ballblock' /* [ballblock] */, 'break', 'catch', 'charge', 'curve', 'fh' /* [fh:rules] */, 'items3', 'mapx', 'meet' /* [meet:stage] */, 'near' /* [wild:near] */, 'rescue', 'rout' /* [blockers:rout] */, 'sup', 'win' /* [win:stage] */]);   // [act] [catch] ('catch') [items3] (MART: the wider ITEM action, item_use.js) [cx:features] + 'charge', 'rescue' (track r3-e)   // (integrated A+B+C, v1) the ONE list; sim.js RULE_FEATURES is this

/** [act] are the act-then-move rules on in state `s` (its feature list holds 'act'; a plain, version-1 state never). */
export function actOn(s) { return !!(s && !s.plain && Array.isArray(s.feat) && s.feat.indexOf('act') >= 0); }
export function hasFeature(list, id) { return Array.isArray(list) && list.includes(id); }
export function sameFeatures(a, b) {
  const k = (x) => (Array.isArray(x) ? x.filter((s) => typeof s === 'string').slice().sort().join(',') : '');
  return k(a) === k(b);
}
