// pokemonTactics/js/version.js -- THE GAME'S VERSION: the one place the number is written (tools/pokemonTactics_version_test.mjs checks that no other
// file of the game's code carries it). The title screen draws it in the ROM font through words.js ('version': the 'v' and the dots are the ledger's;
// the numbers are these), and the page puts it in the line under the picture.
//
// Versions (README.md / RULES.md "Versions"): 1.0.0 = v1, the first release; 1.0.1 = the owner's first phone playtest fixes;
// 1.0.2 = wild Pokemon start near the squad; 1.0.3 = PC fullscreen fills the screen, save links; 1.0.4 = a won story battle runs its ROM
// post-battle script by every path (Pewter's gym guide after Brock); 1.0.5 = every boss battle a ROUT, the quest tracker;
// 1.0.6 = trainer battles open a short walk apart on a window of the map, the attack animation's HP drains, the keys list, START while walking,
// the Debug report; 1.0.7 = customize the touch controls: move, resize, opacity, per orientation (the layout editor, js/padlayout.js);
// 1.0.8 = the campaign's deploy limit follows the badges; 1.0.9 = the quest tracker's fixes (VICTORY says how the battle was really won, TURN n/limit, the tag off the mark and the acting units);
// 1.0.10 = one placement system for every box over the map (js/place.js): nothing overlaps, the swap is clear, a box over a Pokemon is see-through.
// Pure ES module: no DOM, no clock, no storage.

export const GAME_VERSION = '1.0.10';

/** The version's three whole numbers: [major, minor, patch]. */
export const VERSION_PARTS = Object.freeze(GAME_VERSION.split('.').map((s) => Number(s)));
