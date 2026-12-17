// pokemonTactics/js/version.js -- THE GAME'S VERSION: the one place the number is written (tools/pokemonTactics_version_test.mjs checks that no other
// file of the game's code carries it). The title screen draws it in the ROM font through words.js ('version': the 'v' and the dots are the ledger's;
// the numbers are these), and the page puts it in the line under the picture.
//
// Versions (README.md / RULES.md "Versions"): 1.0.0 = v1, the first release; 1.0.1 = the owner's first phone playtest fixes;
// 1.0.2 = wild Pokemon start near the squad; 1.1.0 = the overworld release (balls under ITEM, wild encounters walking the story's maps, trainers who spot you,
// ground field effects, the catch taught).
// Pure ES module: no DOM, no clock, no storage.

export const GAME_VERSION = '1.1.0';

/** The version's three whole numbers: [major, minor, patch]. */
export const VERSION_PARTS = Object.freeze(GAME_VERSION.split('.').map((s) => Number(s)));
