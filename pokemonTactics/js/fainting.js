// pokemonTactics/js/fainting.js -- [trackA:fainting] CLASSIC / CASUAL (Fire Emblem's mode picker at NEW GAME; RULES.md "Fainting modes").
//
//   FAINT_MODES                       ['classic', 'casual'] (the picker's rows, in order)
//   DEFAULT_MODE                      'casual': what every run saved before the picker plays (run.faint absent)
//   modeOf(run)                       -> 'classic' | 'casual'
//   fallenOf(run, battle, endState)   -> the roster indices of the members that left for good after a WON stage: CLASSIC, a story stage (not a wild
//                                        battle), and the member's unit is down at the end (fainted in the battle and not standing at its end)
//   leave(run, idxs)                  -> { roster, bag-adds }: the run without them; each one's held item goes back to the bag (FE's convoy)
// A lost or retreated stage changes nothing (the roster comes back as it went in, RULES.md), in either mode. Recruits fill the freed places.
// Pure ES module: no DOM, no clock, no storage. Words: words.js fm*; the faint line is the ROM's ('fainted', battle_text.js).

export const FAINT_MODES = Object.freeze(['classic', 'casual']);
export const DEFAULT_MODE = 'casual';

export function modeOf(run) { return run && run.faint === 'classic' ? 'classic' : DEFAULT_MODE; }

export function fallenOf(run, battle, endState) {
  if (modeOf(run) !== 'classic' || !battle || battle.kind === 'wild' || !endState) return [];
  const out = [];
  battle.deploy.forEach((ri, k) => { const u = endState.units.find((x) => x.id === 'P' + k); if (u && !u.alive) out.push(ri); });
  return out.sort((a, b) => a - b);
}

export function leave(run, idxs) {
  const gone = new Set(idxs), items = [];
  for (const i of idxs) if (run.roster[i] && run.roster[i].held > 0) items.push(run.roster[i].held | 0);
  return { roster: run.roster.filter((_, i) => !gone.has(i)), items };
}
