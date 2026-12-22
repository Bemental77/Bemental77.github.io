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
// 1.1.0 = the full product (on top of 1.0.10): the whole story (Johto to the Hall of Fame, Ultra Violet's Kanto), the overworld (balls under
// ITEM, wild encounters walking the story's maps, trainers who spot you, ground field effects, the catch taught), the Teachy TV, the Mart's
// music, the Pokemon's own genes / moves / held items / badges.
// 1.1.1 = a tap on the picture that only moves the cursor no longer plays the select beep (the owner's friend, a fresh profile: "it makes a noise
// every time they press a button"); a tap that picks something, and every key and pad button, keep their ROM sounds.
// 1.1.2 = the story never enters a kept place the player cannot walk from (Cerulean's water, the owner's save).
// 1.1.3 = the Brock battle glitches (the owner, on a busy PC: "overlapping sprites, the selection arrow was all wonky and music skipped"): the battle
// song and its enemy-phase arrangement each pick up where they were left instead of starting over at every phase; a late frame catches up at most
// 4 ticks (it was 8: the units and the cursor leapt); the ticks of one frame write the save once.
// 1.1.4 = every battle can be won: Lake of Rage, Dragon's Den and the Victory Road rival no longer open with foes nobody can reach (rule feature
// 'afoot': your side opens on ground that meets them, or their party walks up onto yours).
// 1.1.5 = the world map's wild list only after choosing WILD POKeMON (the owner: "World map has terrible overlap of which wild pokemon are there"):
// the map cursor no longer opens a list over the map; the node menu's WILD POKeMON row shows it, its window no longer over the menu's frame.
// 1.1.6 = no sound on a D-pad move, anywhere (the owner: "the noise on every dpad move"): menus, the START menu, YES / NO and the battle map's
// cursor are silent; CLICK (the map cursor's tick) is OFF unless turned on. A, B, menus opening / closing, message pages and picks keep theirs.
// 1.1.7 = Nugget Bridge (the owner: "the rocket member keeps saying join rocket over and over and the game says 'not yet'"): a step trigger whose
// battle is a later chapter's plays its scene once, then only says NOT YET / FINISH THIS CHAPTER FIRST; a counter that faints its attacker no longer
// leaves the counter-striker facing nowhere (the Cerulean Gym's WAIT broke on it).
// 1.1.8 = the audit's small fixes: a list moves the map instead of going see-through, Hide in the touch-controls editor, the wild list pages,
// a battle window that grows to fit the trainers (rule feature win2), Pewter checked on a real v1.0.3 save.
// 1.1.9 = the CERULEAN badge-explainer can be left (playtest of the owner's save): FireRed's scrolling list (specials 0x158 / 0x159) is a choice of
// the ROM's own rows; it was unanswered, so he explained the BOULDERBADGE forever and the player could never walk again.
// 1.1.10 = a step off a chapter's maps says why (soft-lock hunt): a route's end, a door or a YES that leaves the chapter's maps was refused with no
// word; now NOT YET / FINISH THIS CHAPTER FIRST (a chapter to come walks there) or THE STORY IS NOT THIS WAY / THE WORLD MAP IS IN THE MENU.
// 1.1.11 = Export save / Import save on a phone held upright (the owner: "Needs import and export save buttons on vertical"): a row of its own
// between the touch pad and the ROM line; the header's pair stays for a wide window.
// 1.1.13 = a phone held sideways FILLS the screen's height again (the owner, on 1.1.10: "WHY THE FUCK IS IT NOT FULL SCREEN???"): js/landfit.js gives
// the picture the height first, the arms give way (52 .. 44 px), the ROM line takes no band under it, no whole-scale snap. (1.1.12 was held for
// the stat-stages change, which shipped as 1.1.14.)
// 1.1.14 = stat changes show as stacked stages: the forecast says where the stat lands (Attack -1 then -3), the unit window's arrow carries the
// furthest stage ({DOWN}3), STATUS shows Accuracy and Evasion both (display only: the battle already stacked -6..+6).
// 1.1.15 = the next stage can always be gone to: a CONTINUE whose marker stood off Kanto's Route 20 or Johto's Route 44 (each open while its only
// roads still wait) showed NEXT on a node every A refused; A on the next stage's own node now takes the marker there when no open road does.
// 1.1.16 = no more stops after a Gym or an older save: a Johto Gym won through one of its trainers (Morty's) now gives its badge, so Ecruteak's
// friend comes; an older save in Union Cave, Route 34 or Morty's chapter opens there, not in the bedroom; Blackthorn's opens in town, not on
// Clair's walled-in platform.
// 1.1.17 = Export save / Import save always reachable on a phone held upright: with a saved custom touch layout the save row hid itself when it
// met a control; it now moves to a free spot, and the Controls panel has the pair too.
// 1.1.18 = the POKeDEX: the seen / caught list in the games' seven orders, each entry read from the zone's ROM, its area on the map.
// 1.1.19 = side stories left halfway: WORLD MAP inside MEW, 4-POINTS ISLE or BURIED ALIVE no longer sends the main chapter back to its start (or
// onto the side story's map), and a side story walked again goes on from where it was left (the SEVII trip left on ONE ISLAND could never be
// finished: walked from CINNABAR, BILL was gone and the ferry wanted the TRI-PASS).
// 1.1.20 = the quick battle is 4 a side: Mareep joins the three starters, Bird Keeper Rod's Natu joins Falkner (a quick battle suspended before it
// resumes 3 a side).
// 1.1.21 = Johto's end credits: after Lance the Hall of Fame's ROM script asks for them (special 0x12E) and waits; the HALL OF FAME (each
// Pokemon with its cry), the ROM's own 22 credits pages under MUS-CREDITS, THE END (js/credits.js).
// 1.1.22 = the TRAINER CARD: name, money, Pokedex, time, story and record, the trainer's picture, and the zone's eight badges in their ROM art.
// 1.1.23 = THE PC: the games' storage system, 14 boxes of 30 with names and the zone's ROM wallpapers, MOVE / WITHDRAW / STORE / RELEASE.
// 1.1.24 = the DAY-CARE: Route 34 (two Pokemon and Eggs) and Route 5 (one), 1 EXP a step, the ROM's own talk and price; Eggs hatch.
// 1.1.25 = FRIENDSHIP: each Pokemon's own (levels, walking, faints), the friendship evolutions at the ROM's number, Goldenrod's checker and DAISY.
// 1.1.26 = the WEEKDAY FAMILY: SoulGold's seven siblings on their roads, the ROM's day list, their items.
// 1.1.27 = the NAME RATER and the MOVE DELETER: a new nickname, a move forgotten, in the ROMs' own lines.
// 1.1.28 = DAY AND NIGHT: Johto's light by the device's hour outdoors; SoulGold's time-of-day evolutions (Espeon by day, Umbreon at night).
// 1.1.29 = the HALL OF FAME's records: the party recorded at the Hall of Fame, the PC's HALL OF FAME row at every Center.
// 1.1.30 = FISHING: the ROM's rods, dots, bite odds and lines; A facing water casts; the fishing table's Pokemon on the hook.
// 1.1.31 = the BAG as in the games (one ROM pocket at a time, the item menu USE / GIVE / TOSS / REGISTER, TOSS by count, SELECT to move,
// START to sort, the pocket remembered, the TEACHY TV on SELECT), TMs / HMs taught from it (the ROM's own lines and TM / HM table), the party
// menu (Summary / Switch / Item: Give, Take), the summary's move order, OPTIONS' battle scene.
// 1.1.32 = Export / Import save in the header beside Controls on a phone held upright (the owner: "Put export and import at the top, by controls,
// remove the home back button"); the row under the pad and the header's Home link are gone.
// 1.1.33 = SoulGold's own bag screen: the ROM's windows, sand and bag picture (one frame per pocket), the item's icon and ROM description in the
// ROM's boxes (js/bag_rom.js).
// 1.1.34 = TMs and HMs show the ROM's discs, in their move type's colours (js/items.js).
// 1.1.35 = OPTIONS' TEXT SPEED (SLOW / MID / FAST: the overworld's letters a frame), as in the games.
// 1.1.36 = OPTIONS' BUTTON MODE (NORMAL / L=A, the games' accessibility setting); OPTIONS scrolls, six rows at a time.
// 1.1.37 = the field moves on the party menu (CUT, FLY, SURF, STRENGTH, ROCK SMASH, WHIRLPOOL, WATERFALL, HEADBUTT, DIG, TELEPORT, FLASH, SWEET SCENT,
// SOFT-BOILED, MILK DRINK) with the ROM's own lines.
// 1.1.38 = BERRY TREES: SoulGold's trees picked, planted, mulched and watered; they grow by the device's clock in the ROM's stages.
// 1.1.39 = IN-GAME TRADES: SoulGold's and Ultra Violet's traders take the Pokemon they ask for from the party and give theirs, nickname and held item.
// 1.1.40 = MONEY AND COINS IN SCRIPTS: the scripts' money is the run's, the COIN CASE holds coins, the MONEY / COINS boxes; Celadon's Game Corner.
// 1.1.41 = THE SLOT MACHINES: Celadon's slot machines play by Ultra Violet's own reels, odds, lines and payouts, with the ROM's reel pictures.
// 1.1.42 = THE SAFARI ZONE: Ultra Violet's entrance starts the SAFARI GAME; its battles are the ROM's BALL / BAIT / ROCK / RUN, its PA ends it.
// 1.1.43 = THE BUG-CATCHING CONTEST: National Park's gate, the timer, the ROM's judging and prizes, the party given back.
// 1.1.44 = the quick battle draws 4 random Pokemon a side at L15 from a pool of strong ones, new each battle (an older suspend resumes as it was).
// 1.1.45 = OPTIONS' FRAME: SoulGold's twenty window frames, read from the ROM (js/frames_rom.js), round every window.
// 1.1.46 = VERSUS MODES (BATTLE, CAPTAIN, KING OF THE HILL, 5-TURN SCORE), PRACTICE against the CPU, eight RENTAL SETS and BUILD A SET.
// 1.1.47 = SoulGold's OPTIONS: its order, TEXT SPEED INST, SOUND MONO / STEREO, BUTTON MODE LR, AUTORUN, and the OPTIONS GUIDE (SELECT).
// 1.1.48 = OPTIONS' BAG UI DARK (the hack's dark bag screen, read from the ROM) and OW SPEED 1x..4x (R held: 1x).
// 1.1.49 = VOLTORB FLIP: the Goldenrod Game Corner's tables play SoulGold's game (boards, scoring and levels from the ROM).
// 1.1.50 = OPTIONS' SURF MUSIC (the ROM's surf songs on the water) and BATTLE INTRO (OFF skips the wild battle's transition).
// 1.1.51 = OPTIONS' UI DARK on every screen (js/dark_ui.js): windows, menus, panels, message boxes and their letters; the bag keeps its ROM dark art.
// 1.1.52 = SoulGold's own PARTY screen (js/party_rom.js): its background, six slots, HP bars, CANCEL and "Choose a Pokemon.".
// 1.1.53 = THE POKeGEAR: its START row and its radio (stations, Oak's shows, Buena's passwords, the songs), read from SoulGold.
// 1.1.54 = a Gym won through one of its trainers runs its leader's post-battle script once (it ran twice; the story_johto check's Falkner).
// 1.1.55 = OPTIONS' PARTY MENU: SoulGold's HGSS and BW party screens (js/party_rom.js), matched to the running game.
// 1.1.56 = SoulGold's battle options (js/battle_opts.js): LEVEL CAPS, TRAINER SCALING, WILD SCALING, DIFFICULTY, read from the game's code.
// 1.1.57 = OPTIONS' PARTY MENU gets SoulGold's third style, CUSTOM (the hack's list beside the highlighted member), matched to the running game.
// 1.1.58 = the Pokégear opens on its apps: the map, the DexNav and the trophies (SoulGold's 121) beside the radio.
// 1.1.59 = the party menu's POKeDEX and the item menu's MOVE, as SoulGold has them; the Custom screen's held items and its own message box.
// 1.1.60 = OPTIONS' UI ANIMATIONS (the START menu and a conversation's box slide as the game's do) and FOLLOWERS (the lead Pokemon walks behind).
// 1.1.61 = Goldenrod's slot machines: SoulGold's own machine (the Emerald one), its draw, its stops, REPLAY, POWER and Reel Time.
// 1.1.62 = the party screens as exact as the game: every icon flips at its HP's ROM speed, Custom's rows slide and its arrow glides as
//          the game moves them, the field moves are the ROM's own list.
// 1.1.63 = Goldenrod's roulette: SoulGold's own two tables (the Emerald roulette), its board, its multipliers and the ball's own roll.
// 1.1.64 = the roulette drawn with the ROM's own pictures: its turning wheel, its board, its headers and icons, CREDIT and the counters.
// 1.1.65 = the slot machine drawn with the ROM's own pictures and its own show: the lit lines, the lights, the bolts, the panel's scenes.
// 1.1.66 = Reel Time's window drawn with the ROM's own pictures and sprites: Pikachu, the number machine, the bolts, the explosion.
// 1.1.67 = the slot machines' and the roulette's own sounds and fanfares, and Reel Time's music.
// 1.1.68 = the roulette frame by frame: Shroomish and Taillow clearing a stuck ball, the wheel's flashes, the selection box, the fades.
// 1.1.69 = the follower comes out of its own Poke Ball and goes back in to surf, and walks and bobs on the game's clock; the party screen
//          fades in, shows the half-loaded picture and slides its rows on the game's own tweens, frame for frame.
// Pure ES module: no DOM, no clock, no storage.

export const GAME_VERSION = '1.1.69';

/** The version's three whole numbers: [major, minor, patch]. */
export const VERSION_PARTS = Object.freeze(GAME_VERSION.split('.').map((s) => Number(s)));
