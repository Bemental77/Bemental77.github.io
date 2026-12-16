# Pokemon Tactics: the rules

Pokemon Tactics is a Fire Emblem style tactics game played on a map of Pokemon SoulGold v1.1.1. Each side moves all of its units, then the other
side moves. This file lists every rule. It marks which rules come from the ROM and which are **site choices**, the numbers this site picked because the
game has no tactics mode to copy. The exact algorithms (the order of draws, tie-breaks, hashes) are pinned in `CONTRACT.md`. This file says what they
mean for a player. Names, numbers and lines that the ROM holds are not copied here: the game decodes them at run time.

## The stage (M1)

| | | Source |
|---|---|---|
| Map | the Violet City gym (map 3.5), the gym's floor | ROM (`world_rom.js` map, collision, behaviours, elevation) |
| Opponent | the gym leader (trainer 19) and his party: species, levels, moves, ability, nature, IVs | ROM (`trainers_rom.js`) |
| Your squad | species 152, 155 and 158 at a fixed level | **site choice** (`stage.manifest.json` squad) |
| Your moves | the last four level-up moves at that level | ROM learnsets, Arena rule (`tower_sets.js` levelUpMoves, copied) |
| IVs / EVs / nature | IV 31, EV 0, nature 0 | **site choice** (the Arena's famous sets use IV 31) |
| Where units start | the entrance warp (you) and the leader's own object (him), spread out by a breadth-first search that skips a cell with a unit directly above or below it (a unit one cell south would hide the one north of it) | ROM positions + **site choice** (the spread) |
| Stage name on the title | written by this site for now (`words.js` `stageName`), **temporary**: the ROM's map-section name table is not decoded yet (plan M3) | **site word** |

## A turn

1. **Player phase.** Choose any of your units that has not acted. Its reach (the cells it can stop on) is darkened, and the cells it could attack
   from one of those stops blink darker around it. Pick a cell; the unit walks there.
2. **Action.** FIGHT (pick a move, pick a target, read the forecast, confirm) or WAIT. B goes back one step. B after moving puts the unit back where it
   started, until it has acted.
3. When all your units have acted (or you choose END TURN from the map menu: A on an empty cell, or Start), the **enemy phase** runs. The leader's
   units act one at a time.
4. The turn number goes up when the phase returns to you.

A on a foe shows its range: where it can stop (darkened) and the cells it could attack from there (blinking).

**Win** when every foe unit has fainted. **Lose** when every one of yours has. (In M1 both sides cannot empty at once: a unit never takes damage from
its own move, and a counter only follows when its target is still standing. The sim checks your win first anyway.)

## Moving: MOV and terrain (site choices)

- **MOV** = 4, +1 if the species' base Speed is 100 or more, -1 if it is 50 or less, +1 if it is Flying type.
- Each step costs: floor 1, tall grass 2, sand 2, water 1. Walls cannot be entered.
- Water can only be entered by Flying types, Water types and Pokemon that can learn the ROM's water-crossing move (move 57).
- A ledge can be jumped in its own direction only. The jump costs the landing cell's cost + 1.
- Height: a unit can step between cells of the same height, or onto or off a cell that the ROM marks as any height (elevation 0 or 15). Flying types
  ignore height. This is the ROM's own rule for walking.
- You can walk through your own units but not stop on them. You cannot walk through foes.
- Which cells are grass, sand, water, walls, ledges and heights is read from the ROM's collision and behaviour bits for the map.

## Fighting

- **Damage, type matchups, STAB and stat stages** come from the Arena's battle engine (`previewDamage` over the ROM's own tables), one hit at a time.
- **Accuracy and critical-hit chance (site choice).** They use the move's own accuracy (with the accuracy / evasion stages) and the move's own
  critical-hit stage only. Abilities, items and weather do not change them in M1.
- **Secondary effects, drain, recoil, status moves and berries** work: see "Status" below.
- **Range (site choice).** A contact move hits an adjacent cell (range 1). A non-contact move hits range 1-2. A move that in the ROM hits "all
  adjacent Pokemon" (target code 11) hits every unit next to the user, **your own included**. A move that in the ROM hits "both foes" (code 6)
  hits the target and every foe next to it. Each target takes the full damage of one hit (no spread penalty).
- **Moves that are off in M1 (site choice), shown greyed:**
  - status moves other than raising your own stats, lowering a foe's stats, giving a major status or confusing (healing, screens, weather and the rest);
  - damaging moves that are more than one plain hit: the user faints, a charge turn, a semi-invulnerable turn, a recharge or rampage turn, a crash
    on a miss, two or more strikes, a delayed or a switching hit (`units.js` `offReason`). They wait for M2.

  A greyed damaging move that is only out of range says NO TARGET in the move panel. Moves that raise the user's own stats work and use the ROM's
  stage changes.
- **PP.** Each use costs 1 PP, however many units it hits. A move with no PP cannot be used.
- **Counter (Fire Emblem rule, site choice).** After a single-target or both-foes attack, the unit attacked strikes back once if it is still standing
  and has a damaging move that reaches the attacker from where it stands. It picks its best such move. A counter cannot be countered, and costs 1 PP.
  All-adjacent moves (code 11) get no counter.
- **The forecast** shows HP, the damage range (lowest roll to highest roll, no critical hit), the hit chance and the critical-hit chance for your
  attack and for the counter, before you confirm. A move that will hit more than one unit shows x2, x3 ... next to its name, and every unit it will
  hit stays dark on the map while you aim.
- A unit at 0 HP faints and leaves the map.

## Status (`status.js`)

| | | Source |
|---|---|---|
| Which moves | a damaging move's secondary effects (status, confusion, flinch, Tri Attack, stat changes) at the ROM's own chance; drain and recoil at the engine's percent; a status move aimed at foes (target code 1 or 6) that gives a major status (sleep, poison, toxic, burn, paralysis), confuses, or lowers stats | ROM move table through the engine (`engine_data.js` ADDITIONAL / EFFECTS / MOVE_ARGS) |
| Status numbers | sleep 1-3 turns, freeze thaws 1 in 5, paralysis stops 1 in 4, poison 1/8, toxic n/16 growing, burn and frostbite 1/16, confusion 2-5 turns hitting itself 33 in 100 with a 40-power typeless hit; burn halves physical and frostbite special damage | the engine's values (`engine_data.js` E), copied into `status.js` |
| Who is immune | Fire to burn; Ice to freeze and frostbite; Poison and Steel to poison; Electric to paralysis; a unit with a status cannot take another | engine `setStatus` (abilities, weather and terrain are not modelled) |
| WHEN (site choice) | the ROM checks status at each move attempt; here a phase is that attempt. At the start of a side's phase, each of its units in order: poison / burn / frostbite take HP, then sleep, freeze, flinch, confusion and paralysis decide whether it may act this phase. A unit that may not is marked done (greyed) and the cursor skips it. A side none of whose units may act passes straight on | **site choice** |
| Flinch (site choice) | a flinch costs the target its next phase; a counter hit never flinches | **site choice** |
| Status moves (site choice) | aimed like a damaging move of the same target code; accuracy per target; no damage, so no counter | **site choice** |
| Berries | a foe's ROM held berry: Oran-type (its ROM amount) and Sitrus (1/4) at half HP or less, the status cures, Persim and Lum; eaten once | ROM item hold effects (`engine_items.js` HOLD) |
| After a battle (site choice) | status and confusion end with the battle; only HP is carried | **site choice** |

How it is shown: the ROM's battle lines (battle_text.js) for every status event; at a phase start the camera goes to the unit and its own window
opens; the ROM's status icons (the party menu's PSN / PAR / SLP / FRZ / BRN / FRB strip, FNT while a unit faints) in the windows and at the unit's
feet on the map; the forecast of a status move shows its hit chance and the ROM icon of the status it gives.

## The enemy (site choices)

Each foe unit in turn takes the best (stop, move, target) by expected damage: (lowest + highest damage) / 2 x hit chance, plus a bonus for a likely
knock-out, minus the counter it would take. Then its status moves: one replaces the best attack only when worth strictly more. A status is worth a
share of the target's current HP times the hit chance (sleep and freeze 50 percent, paralysis and toxic 35, burn 30 or 40 on a physical attacker,
poison 25, confusion 30, 6 per stage of a drop while the stat is above -2), and nothing on a target that already has it or is immune. Ties go to the lower cell, then the lower move, then the lower target cell. A foe that can reach nobody
walks toward the nearest of your units, nearest by its OWN walk (a ledge it cannot climb back is not a way to you), and waits. The enemy draws no random
numbers of its own. Only the battle rolls are random.

### Foe AI tags (genre track; site choices)

Each story trainer's party carries one tag (`story.manifest.json` `trainers[].ai`, default ZONE). A wild Pokemon, an extra wild Pokemon and every foe of the
quick battle are CHARGE (the rule above). The STATUS screen of a foe names its tag (AI CHARGE / HOLD / ZONE / GUARD / BOSS).

| Tag | Behaviour |
|---|---|
| CHARGE | the rule above; on an equal score it hits a unit already hurt, then the one left with the lowest HP (focus fire) |
| HOLD | never moves; attacks what is in reach from where it stands |
| ZONE | the trainer's party sleeps (HOLD) until one of your units stands in a cell any of them could hit, or one of them is hurt; then it CHARGES. A party with no walk to any of your units at all (Sprout Tower 2F's two halves) does not wait: it walks to the cell of its own floor nearest you |
| GUARD / BOSS | stays within 1 cell (or its starting distance) of the trainer's spot; fights what comes; below a third of its HP it falls back to the spot. The objective boss is BOSS |

The tags choose among the same (stop, move, target) candidates; they draw no random numbers, so a replay is unchanged.

## Randomness and replays

All randomness is the battle engine's generator on one seed: accuracy, then (on a hit) the critical hit, then the damage roll, then each secondary
effect's chance (and a sleep length or confusion length when one starts), per target, then the counter; at a phase start, the thaw, confusion
(and its self-hit roll) and paralysis draws in unit order. The same seed and the same commands always give the same game in Node and in the browser (`sim.hash`, checked by the page test).

REWIND (the turnwheel) restores the whole state, the generator included, so an attack rewound and made again rolls exactly the same: rewinding is for
taking a different action, not for re-rolling the same one.

## How it is shown (site choices unless marked ROM)

- **Everything on the screen is decoded from the ROM at runtime (ROM)**: the map's metatiles and their animations, the units (each Pokemon's
  **overworld follower sprite**, 32x32, with its ROM walk frames), the party icons in the windows, the ROM's window frame, fonts, HP bar, type badges,
  the "!" emote, the battle background and front sprite on the title, and every battle message (the ROM's own lines, filled with ROM names and ROM
  words: the stat names and the adverbs are the ROM's too).
- **The ranges** are shown by darkening the map's own pixels the way the GBA's brightness-decrease blend (BLDY) does: each colour is taken back to the
  ROM's 5-bit value and lowered by the hardware's rule, so every pixel is a colour the GBA itself would show for that ROM pixel (the screen test checks
  every pixel of every key frame). Reach: EVY 8 of 16, steady. The attack ring around a reach and the cells a move can be aimed at: EVY 12, blinking.
  The cells a chosen aim hits: EVY 12, steady. A foe's range: its stops EVY 8 steady, its attack ring blinking. Units that have acted: EVY 6. No
  colour is painted on. **Pending the owner's ruling**: plan §6.3's default is to blink the cell's own metatile with no darkening.
- The cursor is the four corners of the ROM's window frame. The unit under the cursor is drawn on top of the others.
- Your units' window opens on the left, a foe's on the right.
- Idle units face the camera. While the leader's challenge is read, the camera shows his side of the map.
- After every hit the HP bar's final value stays on screen for a moment (A skips it); the two windows stay open from an attack into its counter.
- The camera stops above the map's last row that holds an open cell (on this map, the black wall row under the door).
- The few words that are not in the ROM (POKeMON TACTICS, PLAYER PHASE, TURN 1, FIGHT, WAIT, END TURN, RANGE 1-2, NO TARGET, the forecast's HP / DMG /
  HIT / CRIT, ...) are listed in `js/words.js` and drawn in the ROM font.

## The campaign (story v1)

The title offers **NEW GAME** (the campaign), **QUICK BATTLE** (the one-stage Violet Gym battle above, unchanged), **CONTROLS**, and **CONTINUE**
when a save exists (the newer of the campaign save and the quick battle's suspend save).

| | | Source |
|---|---|---|
| The starters | the three Pokemon Elm's lab script shows (a `showmonpic` command at each of three offsets, checked at load), at the level the lab gives them | ROM (`story.manifest.json` offsets, `story.js`) |
| The rival | the ROM's Cherrygrove script compares one variable with 0, 1, 2 and jumps to three `trainerbattle` commands; the test checks all of that. Which choice index is which starter is **inferred**: the original game's rule that the rival takes the starter strong against yours, and the test checks that the rival's species beats yours by the ROM's type table | ROM + **inference** |
| Stage order | New Bark (the friend) -> Cherrygrove (rival) -> Route 30 -> Route 31 -> Sprout Tower (two floors) -> Violet Gym, the original game's walkthrough order | **site choice** ("close enough", owner) |
| Each stage | a ROM map cut to a rectangle; the enemy army is every listed ROM trainer's whole party at its ROM levels, moves, IVs and EVs; each trainer's units start at that trainer's own ROM object (the rival, who has none, at the ROM step trigger that starts his battle); you start at one of the map's ROM warps | ROM (ids) + **site choice** (the rectangle, the warp, which trainers share a stage) |
| Stage names | the ROM's own map-section names (the town / route name the game shows), read through the ROM's section-name table | ROM |
| Story text | each trainer's ROM intro line (its `trainerbattle` intro pointer, or the message its script shows just before the battle) at the start, the camera on that trainer; each trainer's ROM defeat line after the win. A name the game fills in at run time (the player's) is left out of a line | ROM |
| Deploy | up to 4 of your roster, chosen before each stage (default: the first 4) | **site choice** |
| EXP | the unit that knocks a foe out gets floor(floor(yield x L / 7) x 3 / 2): the Gen III trainer-battle formula with the ROM's EXP yield of the foe's species and the foe's level. No EXP share, no EXP for damage alone | ROM tables + **site choice** (KO-er only) |
| Level-up | the ROM growth-rate table of the species (`pack.exp`); several levels at once if the EXP allows | ROM |
| Moves | a member always knows the last four level-up moves of its level (the ROM learnset): the newest four are learned automatically | ROM + **site choice** |
| Evolution | on reaching the level of a ROM level-up evolution with no extra condition (method 1), the member evolves into the ROM target | ROM |
| Recruits | after a cleared stage, choose one of the defeated trainers' Pokemon (each species + level once) to join at its ROM level, or SKIP; at most 12 in the roster. Recruits use your squad's record rule (IV 31, nature 0, EV 0). The rival's Pokemon never join, and no starter-family species (the three starters and their ROM evolutions) is ever offered, since HGSS gives exactly one starter. | **site choice** |
| Recruits | after a cleared stage, choose one of the defeated trainers' Pokemon (each species + level once) to join at its ROM level, or SKIP; at most 12 in the roster. Recruits use your squad's record rule (IV 31, nature 0, EV 0). | **site choice** |
| Fainting | casual: every unit is back after the stage (world v1: with the HP it ended on, a fainted one at 1 HP; a Center heals, below). Losing a stage: RETRY (a new seed) or BACK to the story map; nothing is lost | **site choice** |
| Replaying | a cleared stage can be fought again from the story map (for EXP) | **site choice** |

**Guesses noted (story v1, "close enough"):** the order of stages and which trainers share one stage are the walkthrough's, not a ROM table; the Sprout
Tower floor 1 sage (trainer 577, map 24.2) is left out; the Route 31 Cooltrainer (trainer 864) is left out because the original game has no trainer
there at this point; the stage rectangles and the player's warp are hand-picked; the starter-index to rival mapping is inferred (above).

**The save** (`localStorage`, key `tactics.campaign.v1`, schema 1; now schema 2, see the world map below): `{ v: 1, kind, run: { starter, roster: [{ species, level, exp }], cleared },
battle: null | { stage, deploy, roster, seed, commands }, at }`. It is written after every change: during a stage, after every sim command (a reload in
the middle of a stage resumes in the middle, the same sim hash); after a stage, when the story map comes back (autosave). A save that does not parse
or fails any check (`progress.js decodeSave`: schema, kind, every species known, levels 1-100, the battle's stage not past the progress, its deploy
indexes in range, its commands a list) is never loaded: it is moved to `tactics.campaign.v1.bad` and the title offers no CONTINUE for it.

## The world map (world v1)

Between battles you are on **the world map**: the game's own region (fly) map, decoded from the ROM, with a node for each place of the story so far.

| | | Source |
|---|---|---|
| The picture | the region map's tiles, tilemap and palette (the visible 240x160 corner of its 64x64 map) | ROM (`story.manifest.json` world.regionMap offsets) |
| Nodes | New Bark Town, Route 29, Cherrygrove City, Route 30, Route 31, Violet City (with its gym), Sprout Tower. Each node is a ROM map section: its box on the picture and its name are the ROM's (gRegionMapEntries, the section-name table) | ROM (which places: **site choice**) |
| Roads | two nodes are joined when one of their ROM maps has a map connection or a warp into the other's | ROM |
| Unlock order | a node opens when enough story stages are cleared: New Bark, Route 29, Cherrygrove at once; Route 30 after stage 2 (the friend, then the rival); Route 31 after 3; Violet and Sprout Tower after 4. The story battle waiting next is marked with the ROM's "!" emote; a locked node is darkened (the GBA's BLDY blend, as the ranges) | **site choice** (the walkthrough order) |
| Moving | the cursor jumps to the nearest open node in the direction pressed (arrows) or to the node tapped; A walks the marker there along the roads (A again skips the walk). The marker is your lead Pokemon's ROM follower sprite | **site choice** |
| Arriving | at a node whose story battle waits, its menu opens on that battle. On a route with no story battle waiting, a **wild battle** may start: the chance is twice the ROM's land encounter rate (Route 29/30/31: 40%, Sprout Tower: 20%) | ROM rate + **site choice** (the x2) |
| A node's menu (A on the node you stand on) | its story stages (replay a cleared one for EXP), WILD POKeMON (routes: fight a wild battle on purpose), POKeMON CENTER (towns with a ROM Center), PARTY, SAVE, TITLE | **site choice** |
| Wild battles | as many wild Pokemon as you may deploy (at most 4), each drawn from the map's ROM land table (time-of-day block 0) with the engine's land-slot odds 20/20/10/10/10/10/5/5/4/4/1/1 (**inferred** from the engine source, not read from this ROM's code), at a level in its slot's ROM range; IVs 15, nature 0, no item, the last four ROM level-up moves. The field is the route's ROM map cut to a rectangle, you and the wild Pokemon each starting around a map cell this site picked | ROM tables + **site choice** |
| Wild EXP | floor(yield x L / 7), the Gen III wild formula (no trainer bonus) | ROM tables |
| Wild recruit | after a won wild battle, one of the wild Pokemon you beat may join (or SKIP); at most 12. No starter-family species (the three starters and their ROM evolutions) is ever offered, since HGSS gives exactly one starter | **site choice** |
| Running | B on a wild battle's deploy screen runs away (back on the map) | **site choice** |
| HP between battles | **changed from story v1**: after a won battle each member keeps the HP it ended with (a fainted one keeps 1 HP), and a level-up does not heal. The **Pokemon Center** restores everyone (the town's own ROM Center map, its nurse and people, is drawn behind the message). Losing a battle changes nothing | **site choice** |
| Party | the roster with HP; A on a member shows its card (the ROM front sprite, level, HP, the five stats under the ROM's own stat words, the moves with PP); SWAP then another member swaps the two (the order is the deploy screen's default) | **site choice** |
| Mart | not in world v1 (deferred: no items in battle yet) | -- |

**The save** (schema 3 = these world fields + the items fields below; see Items) (`tactics.campaign.v1`): `run` gains `at` (the node id you stand on) and each member an optional `hp`; a battle in progress is
`{ kind: 'story', stage, node, ... }` or `{ kind: 'wild', stage: -1, node, foes: [{ species, level }], ... }`. A schema-1 save is **migrated on
load**: you stand on the node of the last stage you cleared (New Bark when none), a battle in progress becomes a story battle on its stage's node, and
everyone is at full HP; it is written back as schema 2. CONTINUE returns to the world map at the saved node (or into the battle in progress).

## Zones: choose a starting zone (Johto, Kanto)

NEW GAME asks **CHOOSE A STARTING ZONE** in the picture (keys or a tap), then shows that zone's starters. The story manifest (schema 2) holds one block
per zone, and the Johto block is the pre-zones manifest moved unchanged, so a Johto run plays exactly as before (the zones test checks Johto's story,
world and nine screens against the code before the zones). A zone that does not load is left out of the list (never shown disabled); with one zone
the list is skipped.

**One zone is one ROM.** Johto is SoulGold's. **Kanto is Pokemon Ultra Violet's** (a FireRed US 1.0 hack, the Arena's second soundtrack ROM, pinned in
`pokemonarena/js/music_map.js` ROM_PROFILES.ultraviolet: 16 MiB, header ULTRA VIOLET / PUVV, SHA-256 467fe116...). Its species, moves, learnsets,
trainers, lines, Pokemon pictures, maps, tilesets, region map and wild tables are read from Ultra Violet at run time through FireRed's layouts
(`js/rom_frlg.js`, `js/world_frlg.js`); nothing of it is committed but ids and offsets.

| What | Rule | Source |
|---|---|---|
| Which zones | Johto (SoulGold) and Kanto (Ultra Violet). Hoenn, Sevii and later regions are not offered | ROM |
| Loading Kanto | Ultra Violet is fetched from this site like SoulGold (`/gba/gbaWasm/roms/pokemonUltraViolet.gba`; length, header and SHA-256 checked; kept in Cache Storage `tactics-uv-v1` and checked again when read) only when it is needed: when the KANTO row of CHOOSE A STARTING ZONE is highlighted (by the pad or a hover; opening the list on JOHTO fetches nothing), or at boot when a stored run is in Kanto. Until it arrives the KANTO row says LOADING... and cannot be chosen. If it cannot be had (missing, wrong file), the Kanto row is HIDDEN and everything else plays on. A stored Kanto run is then MOVED TO THE HELD SLOT (`tactics.campaign.v1.held`), so a NEW GAME cannot write over it: the title shows it as a greyed KANTO RUN row and the page's note says it is kept and needs Ultra Violet. When Ultra Violet is here again the held run comes back by itself if no other run was started; if one was, the title's KANTO RUN row swaps the two runs (the other one is then held, and shown as its own row) | ROM + **site choice** |
| Zone names | JOHTO and KANTO are site words (words.js): neither ROM has a region name as a label. Under each, the zone's start town is that ROM's section name (SoulGold spells it New Bark Town, Ultra Violet PALLET TOWN); beside the list, the zone's world picture (half size) and its starters' ROM icons | **site choice** |
| Kanto names | a Kanto Pokemon or move is named as Ultra Violet names it (BULBASAUR, TACKLE). The battle engine (the Arena's, unchanged) knows moves, abilities and items by SoulGold's names, so a Kanto Pokemon's ability and held item are SoulGold's of the same name; a move keeps its id (moves 1-354 are the same in both ROMs) and SoulGold's mechanics record, with Ultra Violet's type, power, accuracy, PP, priority and effect chance, and the Generation III physical / special split by type. CACOPHONY (no SoulGold ability of that name) is no ability. The window art, fonts, battle messages and items are SoulGold's in every zone | ROM + **site choice** (the bridge) |
| Kanto starters | Bulbasaur, Charmander, Squirtle at level 5: the three species Oak's lab script sets (`setvar 0x4002` at each `setvarAt`, checked at load) | ROM |
| Kanto rival | TERRY (the rival trainer's ROM name; FireRed's {RIVAL} buffer is filled with it), a different trainer per starter at each meeting: Oak's lab, Route 22, Cerulean City. His starter is the one that beats yours; the parties and lines are the ROM's (`rivals` in the manifest: three trainer ids, their trainerbattle offsets, the intro message) | ROM |
| The player's name | FireRed's {PLAYER} buffer in a line is the Arena trainer's name (signed in), else the site word PLAYER | **site choice** |
| Kanto stages | the FireRed walkthrough: Oak's lab (the rival) -> Route 22 (the rival, where the ROM puts him: his coord event fires once the Pokedex is given, var 0x4054 = 1) -> Viridian Forest (Rick + Doug; Sammy + Charlie) -> Pewter Gym (Camper Liam, then Brock) -> Route 3 (Colton, Ben, Janice; Sally, James, Calvin) -> Mt. Moon (Josh, Marcos; a Rocket grunt + Super Nerd Miguel) -> Cerulean City (the rival) -> Nugget Bridge (Timmy, Reli, Ethan) -> Cerulean Gym (Luis, Diana, then Misty). Every trainer, party, level and line is the ROM's: NO level band and no scaling (Brock is Geodude 12 / Onix 14, Misty Staryu 18 / Starmie 21). Mt. Moon 1F's Bug Catcher Kent and B2F's second Rocket grunt (trainer 352) are not in a stage: each stage's rectangle is split in two by cave walls, and they stand in the half with no walk to the other foes (measured: a unit's reach flooded from the deploy cell); they answer NO BATTLE HERE | ROM + **site choice** (which trainers share a stage) |
| Kanto deploy cells | Route 3 east, Mt. Moon 1F and B2F start the player on a cell this site picked (`entryCell`) from which every foe of the stage can be walked to (Route 3 east's old cell was shut in by one-way ledges: 21 of 448 cells reachable, no foe) | **site choice** |
| Kanto player anchor | a route with no ROM warp in its rectangle starts you at a map cell this site picked (`entryCell`), on the side you walk in from | **site choice** |
| Kanto world picture | Ultra Violet's own region map: its LZ77 tiles and 30x20 tilemap with the palette the town-map code loads (code ref 0x0C02EC). A node's box is its map section's box in FireRed's section grid (towns and routes in layer 0, Viridian Forest and Mt. Moon in the dungeon layer), drawn 4 cells right and 4 down (measured by overlay: each town's dot sits in its box). Route 2's three cells surround the forest's cell, so Route 2's box is its south cell (`gridBox`) | ROM + **site choice** (Route 2's box) |
| Kanto roads, unlocks, Centers | the roads are Ultra Violet's map connections and warps (the forest through its two gates); Viridian, Pewter and Cerulean have their ROM Centers. A new run is in Pallet Town until the lab battle is won; then Route 1, Viridian, Route 22, Route 2 and Viridian Forest open together, Pewter once the forest is cleared, and each later node when the stage before it is cleared | ROM + **site choice** (the unlock counts) |
| Kanto wild Pokemon | each route's own Ultra Violet land table (Route 1 Pidgey / Rattata 2-5, Route 22, Route 2, Viridian Forest, Route 3, Mt. Moon, Route 4, Route 24), fought on that route's map (a rectangle and two cells this site picked) | ROM + **site choice** (the field) |
| Kanto music | each place plays its Ultra Violet map header's music when the SOUND panel's soundtrack is Ultra Violet; with the SoulGold soundtrack (the Arena's sound system plays one ROM's songs at a time) it plays SoulGold's song of the same Kanto place (HGSS Kanto music, from the hidden zone below), else the town theme. Battles: FireRed's trainer classes mapped to the rule's roles (Leader 84, Elite Four 87, Champion 90, the rival 81 / 89, Team Rocket 85), each soundtrack its own song for that role. Cries: the SoulGold Pokemon of the same species (none for a Pokemon SoulGold lacks) | ROM + **site choice** (the fallback, the class roles) |
| The SoulGold Kanto | the first Kanto (SoulGold's postgame maps with site starters, borrowed Johto wild tables and scaled lv 54-69 trainers) is kept as a HIDDEN zone (`"hidden": true`, id `kanto`): never listed, still loaded, so a run saved in it CONTINUEs. Its rules are the section's history below | **site choice** (kept for saves) |

The hidden SoulGold Kanto (`kanto`, kept only for saves made before Ultra Violet): starters by site choice; its stage order Viridian Forest -> Pewter ->
Route 3 -> Route 4 -> Cerulean with level bands (the ROM levels mapped linearly onto the band, each foe stepped back to the form of its ROM line a
Pokemon of that level can be, moves re-derived); its world picture stitched from SoulGold's Kanto overworld maps (SoulGold has one region map, Johto's);
its wild tables borrowed from Johto routes; its music SoulGold's map headers.

**The save** is **schema 4**: `run.region` names the zone (`'johto'`, `'kanto-uv'`, or the hidden `'kanto'`); `run.at` and a battle in progress are
checked against THAT zone's nodes and story length, and the roster against THAT zone's ROM (a Kanto save is checked against Ultra Violet's species). A
schema-1/2/3 save is migrated to Johto (the only zone there was). One save slot holds one run: a NEW GAME in any zone replaces it.

## Items and drops (items track)

Fire Emblem's drops and convoy, Final Fantasy Tactics' equip, with the ROM's own items. Every item's name, description, bag pocket and icon is read from
the ROM at run time (`js/items.js`: the 44-byte item record, pocket = byte `+0x1e` bits 3-7, icon picture `+0x24` / palette `+0x28`); the code holds ids,
offsets and rules only.

| Rule | What | Source |
|---|---|---|
| One held item | every unit holds at most one item (`unit.item`; a roster member's `held`). A ROM trainer's Pokemon holds the item the ROM party gives it | ROM + series rule |
| What works on the grid | a held item works when its hold effect is one the grid can play with the Arena engine's own hook (`items.js GRID_HOLD`): damage modifiers in the forecast and the hit (type items, Plates, Muscle Band, Wise Glasses, Expert Belt, Light Ball, Thick Club, Eviolite, Life Orb), crit items (Scope Lens, Razor Claw, Leek, Lucky Punch), berries after a hit (Oran, Sitrus, the pinch and stat berries), Leftovers / Black Sludge at the start of the holder's phase, Focus Sash, Life Orb's recoil, Shell Bell. Anything else (a choice lock, a status cure with no status on the grid, weather, switching) is shown greyed in the BAG with NO EFFECT and cannot be equipped | **site choice** over the engine's hooks |
| Drops | a foe that carries an item shows the ROM item icon (half size) over its sprite. Knocked out, it DROPS the item into the stage's loot (`state.loot`) whoever knocked it out; an item it used up first (an eaten berry) is gone | **site choice** (Fire Emblem) |
| Wild Pokemon | a wild unit's held item is its species' ROM held items, common at 50 %, rare at 5 % (both slots the same item: always), rolled when the stage begins on the stage seed's own draw (`drops.js`; the sim's rng is not advanced), so the marker is known before any fight | ROM data + Gen III rule |
| Spoils | a won stage also gives, for every foe knocked out, its species' ROM wild held item at the same 50 % / 5 % rates (seeded by the battle) | **site choice** over ROM data |
| The stage's end | the loot and the spoils go into the BAG; the bag as the battle left it (medicines spent) and each deployed member's held item as it ended (a berry eaten is gone) are kept. A lost stage changes nothing | **site choice** |
| The ITEM action | in a campaign stage, a unit may spend its action on an HP medicine from the bag (Potion 20, Super Potion 60, Hyper Potion 120, Max Potion all: the ROM's holdEffectParam, checked against the ROM descriptions), on itself (Fire Emblem's Vulnerary). Greyed at full HP | ROM amounts + **site choice** |
| The BAG | from the story map (the BAG chip, or R / Select / X): the ROM pockets in the order Medicine, Berries, Battle items, Items, Balls, TMs, Mega stones, Key items; A on an item that works held -> choose who holds it (what that member held goes back to the bag); TAKE -> a member's held item back to the bag | **site choice** |
| Messages | the ROM's own battle lines: "... restored its health using its ...!" (a berry), "... restored a little HP using its ...!" (Leftovers, Shell Bell), "... hung on using its ...!" (Focus Sash), "... was hurt by the ...!" (Life Orb), "... used ...!" + "...'s HP was restored." (a medicine), "... obtained ...." (a drop) | ROM |

**The save, schema 2**: as schema 1 plus `run.bag = { [itemId]: count 1..999 }`, `run.roster[i].held` and, for a battle in progress, `battle.bag`
(the bag the stage began with, so the replay is exact). A schema-1 save is MIGRATED on load (an empty bag, nothing held), not refused. A bag with an id
that is not a ROM item, a count outside 1..999, or a held item that is not a ROM item fails the save's checks.

## Versus (two players, one link)

| Rule | Value | Source |
|---|---|---|
| Lobby | title VERSUS -> CREATE ROOM (host) or JOIN ROOM (guest), drawn in the picture. The host's room shows its code large, with COPY LINK / SHARE / COPY CODE / CLOSE THE ROOM rows (the Arena's pattern; B never closes a room). The invite link is `/pokemonTactics/?room=CODE`; opening it goes straight to the squad picker as that room's guest; JOIN ROOM types the code with the Arena's in-picture text entry | **site choice** |
| Transport | `lib/netplay.js` `Netplay.Session` exactly as the Arena's online battles use it (`ui:false`, the first player to knock is admitted, `t:'lstactics'` messages through the session's room-message router) | the Arena's |
| Squad | up to 4, picked in the picture from: the campaign roster (`tactics.campaign.v1`, read-only), every saved team of the Pokemon Arena account (IndexedDB `pokemonarena`, read-only, opened only if it exists), the saved Tactics teams (`tactics.teams.v1`), and RENTAL. SAVE stores the picked squad as a Tactics team (`{ v: 1, teams: [{ name: 'TEAM n', mons: [{ species, moves }] }] }`) | **site choice** |
| Levels | **every unit fights at L50** (the Arena's level), nature 0, ability slot 0, no item, IV 31, EV 0, whatever its level in the campaign or the Arena | **site choice** |
| Moves | an Arena team keeps the moves it has that the species can know at L50 (ROM level-up <= 50, TM/HM, tutor, egg); a campaign or rental member knows its last four L50 level-up moves. Both machines judge BOTH squads with the same check (`versus_rules.js judgeTeam`: 1-4 Pokemon, national dex 1-493, 1-4 distinct legal moves, nothing else in the record); an illegal squad is refused | ROM + **site choice** |
| Map | the host picks one of the ROM stage maps: Violet Gym (the quick battle's) or any campaign stage. The host (side 0) starts at the map's entry warp and moves first; the guest (side 1) starts at the stage's trainer | **site choice** |
| Seed | commit / reveal: the host sends SHA-256 of its number, the guest sends its number, the host reveals; seed = FNV-1a of both. Neither player can pick the dice | **site choice** |
| Lockstep | only the side whose phase it is can act. Every sim command is sent with the sender's `sim.hash` after it; the receiver steps the same command through the same `sim.js` and answers with its own hash. A different hash, or an illegal command, stops the match as OUT OF SYNC (shown in the picture) | **site choice** |
| Disconnect | LINK LOST is shown in the picture; the match is kept in `tactics.versus.v1` (seed, map, squads, every command). Opening the same link again (or reloading) replays the command list and must land on the other machine's hash; commands made while the link was down are sent when it comes back | **site choice** |
| End | the ROM's win / lose line naming the other player (PLAYER 1 = host, PLAYER 2 = guest); TITLE leaves VERSUS and forgets the match | ROM + **site choice** |

## Genre track: terrain, objectives, speed, rewind (site choices)

### Terrain bonuses

A defender standing on a cell gets these against every attack (shown in the terrain window by the cursor and, in red, as `-n` beside the attacker's HIT in the forecast: the defender's terrain took n off):

| Cell (ROM behaviour class) | DEF | AVO | Type extra |
|---|---|---|---|
| Tall grass | 10 | 15 | Bug or Grass: AVO +5 |
| Sand | 0 | 5 | Ground, Rock or Steel: DEF +10 |
| Water | 0 | 10 | Water: AVO +20 |
| Higher than the attacker (elevation) | 10 | 10 | - |
| Any other | 0 | 0 | - |

DEF cuts the damage by that percent (at least 1); AVO is taken off the HIT chance (0-100). A Flying defender gets no terrain bonus. A move that cannot
miss ignores AVO. Elevation 0 and 15 are the ROM's "any level" and never count as high ground. The forecast is the exact rule the battle uses.

### Objectives

| Objective | Win | Lose |
|---|---|---|
| ROUT (default; old saves) | every foe down | every unit of yours down |
| DEFEAT (boss) | the trainer's last Pokemon (the BOSS) down; the others may still stand | routed |
| SURVIVE n TURNS | the start of your phase on turn n+1 | routed |
| HOLD THE MARK n TURNS (defend) | as SURVIVE | routed, or a foe on the mark when a phase ends |
| SEIZE | a unit of yours ends its action on the mark | routed |

The objective is shown as a banner when the battle opens and on STATUS (map menu), with the turn count, ALLY n, FOE n and every unit by Speed.
Story content: Violet Gym and Sprout Tower 3F are DEFEAT (Falkner's Pidgeotto; Sage Li's Bellsprout); Route 31 is SURVIVE 6 TURNS with 2 extra wild
Pokemon from the route's ROM land table; Route 30 fields 4 foes. VERSUS and the quick battle are ROUT.

### Turn limit, TIME UP and RETREAT

A campaign ROUT, DEFEAT or SEIZE stage has a limit of 30 turns. When turn 31 starts, TIME UP is shown and the stage is left as a retreat. RETREAT on
the map menu (campaign only) asks first (NO is the default) and leaves the stage. A retreat costs nothing and gains nothing: the roster comes back as it
went in (EXP earned in that battle included: a retreat is like a loss's BACK), the stage stays uncleared, and the battle is removed from the save.

### Saves from before these rules (rules version 2)

These rules, together with the status layer ("Status": conditions, secondary effects, drain / recoil, status moves), are combat rules version 2
(`sim.js RULES_VERSION`). A battle save records the version it is played under (`battle.genre.gr`, quick save
`genre.gr`). A battle saved before them (no `gr`) resumes under the rules it began with: the old unit list (no foe cap, no extra wild Pokemon), no
objective, no terrain bonus and no status layer (`state.plain = 1`: status, draining and recoil moves are greyed as version 1 had them, no secondary
effect, no upkeep), so its command log replays exactly; it keeps those rules until it ends. A saved battle that cannot
be replayed at all costs only that battle: CONTINUE puts you on the map where it was fought, with the run as it was before the battle. VERSUS sends the
rules version in its hello (`sim`), so builds of other rules refuse each other, and a match saved by another version is not replayed.

### Battle speed

SPEED (title menu and map menu): 1x, 2x (the default), 4x, SKIP. It changes only how long the pictures take, never the game: the same seed and
commands end in the same state at every speed. SKIP in the enemy phase: walks jump, messages go to one line, the duel shows its end. B held in the
enemy phase plays it at 4x for as long as it is held (A, B and START never repeat in the input layer, so the page reads the held key each frame);
one tap gives half a second.

### REWIND (the turnwheel)

REWIND on the map menu scrubs back through your own unit actions this phase, one step per unit (its move and its act together, as Fire Emblem's
Turnwheel): LEFT further back, RIGHT forward, A rewind, B keep; the scrubber names the unit whose action that step undoes and the rewinds left. On
touch, a tap on the scrubber rewinds and a tap left or right of it steps. 3 rewinds per stage, kept in the save; actions in the enemy phase and earlier turns cannot be rewound. VERSUS has no REWIND.

### END TURN with units still ready; danger zone; initiative

END TURN while a unit of yours has not acted asks "n READY. END TURN?" (NO first); holding START DOWN for half a second (30 frames) on the map menu or on that question ends the turn without it. Separate START taps
never end the turn. SELECT shows every cell any foe
could hit next phase (darkened, outlined in red); the setting is kept in the save. In the enemy phase a strip at the top shows the foes still to act,
in the order they will act; the one that acts next is underlined in red.

## The story (Kanto, Ultra Violet: `story_mode.js`; site choices unless marked ROM)

- NEW GAME in Kanto starts in the player's bedroom on the ROM map (ROM: the new-game flag script runs first). Every line, person, map, picture and
  sound is the ROM's: the overworld runs the ROM's own event scripts (`script_vm.js`). The site adds only the words in `words.js` `[story:words]`
  (CHAPTER n, STORY, NOT YET, NO BATTLE HERE, the START menu rows, the Chronicle tabs).
- CHAPTERS (`story.beats.kanto-uv.json`): 1 Pallet Town (to the rival's lab battle), 2 the parcel (Route 1, Viridian), 3 the Pokedex, 4 the old man
  of Viridian and the rival on Route 22 (it ends when both of the ROM's vars move on), 5 Viridian Forest, 6 Pewter City (Liam, Brock, the Running
  Shoes), 7 Route 3 / Mt. Moon (Miguel and the fossil the player picks, ROM flag 0x232), 8 Cerulean City (the rival, Nugget Bridge, the gym,
  Misty). Chapters 1-7 are WALKED in the overworld: every stage of them is met where the ROM puts its trainer (`walk: true`); chapter 8 is played
  on the world map. A chapter ENDS on the ROM's own condition (a story var or flag, e.g. the
  lab var reaching the value the ROM sets after the rival's battle), so it ends exactly when the cartridge's story moves on. Each opens on a card:
  CHAPTER n over the ROM's section name.
- A chapter played in the overworld is a FREE-ROAM AREA (its maps); walking out of it is a bump. A chapter of world-map stages is played on the
  world map; the node where the story waits is marked "!" and its menu offers STORY.
- NOTHING SKIPS PAST STORY: a world-map stage a chapter names in `gates` is not offered until that chapter is done; a ROM trainer in the overworld
  whose campaign stage comes later than the next one in order is refused (NOT YET), one with no campaign stage too (NO BATTLE HERE).
- THE BATTLE HAND-OFF: a ROM trainerbattle in the overworld opens the deploy screen of that trainer's stage (`story.manifest.json` trainers; a rival's
  three starter variants all map to the rival's stage). Won: the stage's rewards, then back in the overworld where the ROM script goes on. Lost and
  BACK: the script goes on as the ROM's does after a loss (the lab rival's battle continues; others end). Deploy BACK / RETREAT: the script ends,
  the trigger stays (talk again to fight). After a won battle a scripted (no-intro, type 3) or rival (type 9) battle returns to its script; a
  trainer with a continue script runs it (ROM: pokefirered battle_setup.c). A stage won on the world map instead runs its boss scene's ROM script
  headless (the badge, the TM, the Running Shoes' var), so the story state is the same either way.
- The starter is the ball the player takes in Oak's lab (ROM script); the run is made at that moment.
- INPUT: A advances / talks / reads, holding B fast-forwards a scene (text at once, everything 4x) and runs when walking; START skips the scene (the
  script runs on with every wait done at once -- every var, flag, item and Pokemon still happens -- and stops at a choice, which the player answers,
  and at a battle); START when nothing runs opens the menu (CHRONICLE, PARTY, SAVE, WORLD MAP, TITLE); SELECT opens the Chronicle.
- THE CHRONICLE: EVENTS lists every beat seen, named by its first ROM line; A plays it again from the moment it began (nothing it does is kept).
  LOG lists the last 200 ROM messages shown. The save keeps ADDRESSES only; the text is decoded from the ROM each time.
- SAVES: in the overworld only when nothing runs (the autosave writes the run with its story state); schema 6 (progress.js). A run saved before the
  story (schemas 1-4) is SETTLED on CONTINUE: the ROM beat scripts before its next stage run headless, so it plays on from the right chapter.
  Schema 6 moved the Route 22 rival from after Brock to before the forest: a schema 5 Kanto run's count of stages won is mapped onto the new
  order (progress.js REORDER_6: a run that had won a forest stage counts the Route 22 rival, passed on the old road, as won, so no stage it won is
  lost: old 2 -> 3 .. Brock 5 -> 6) and its story state is settled again from that count; a battle saved in Route 3 east or Mt. Moon (their fields
  changed) is not resumed. Johto's friend battle became stage 0: a Johto run is renumbered + 1, unless its saved story had not reached the friend.
- A TRAINER'S APPROACH: a ROM trainer who will battle shows the ROM's intro line in the field before the deploy screen (a refused one does not).
  A step trigger refused (NOT YET) puts the player back on the tile they came from, so the way past stays shut until its stage is next.
- ITEM LINES: the ROM's checkitemtype reads the item's pocket from the ROM's item record and bufferstdstring names it (the ROM's own pocket
  strings: "PLAYER put the TM39 in the TM CASE."). The Emerald-engine (SoulGold) addresses are **inferred** by the table layout, not from source.
- Interpreter choices: a special the table does not list does nothing and answers 0; an unknown multichoice answers its default; a door animation
  is 16 frames; story items (key items, gifts) are kept in the story state (`checkitem` reads them), not in the battle BAG.


## The story (Johto, SoulGold: the same engine through the Emerald command table)

- SoulGold is a pokeemerald-expansion hack, so its field scripts run through `script_ops_emer.js` (Emerald's command table 0x00-0xE2; a hack
  command at 0xE3 or above is never reached by a beat, the test walks every beat script). ROM: SoulGold's 40-byte `trainerbattle` (mode in the
  flags byte's upper nibble), its 11-entry std-script table, its new-game flag script. **Inferred** (by decoding, not from source): the inline
  argument lengths of the hack's `callnative` routines, the starter-case routine (the script reads the species from var 0x40B8 and the
  Cherrygrove rival from var 0x4023 = the case index), and the Emerald movement codes.
- NEW GAME in Johto starts in the player's bedroom (1.5). CHAPTERS (`story.beats.johto.json`): 1 New Bark Town (the clock, Mom, Elm and the
  starter case, the errand, the aide's Potion, the friend's battle), 2 Cherrygrove (the guide, Mr. Pokemon and Oak, Elm's call, the rival),
  3 the stolen Egg (the police at the lab, the aide's Poke Balls), 4 Route 30 and 5 Route 31 (world-map stages), 6 Violet City (the gate, Sprout
  Tower, the rival there, Elder Li, Falkner, Elm's call about the Egg, the aide's Egg, the Kimono house). Each ends on the ROM's own var / flag.
- THE STARTER CASE: the ROM script calls the hack's starter screen; the site shows the three ROM species names in a list window and the ROM
  picture of the highlighted one (**site choice**: the hack's own screen is native code, not a script), then the ROM vars are set as the script
  reads them and the run is made.
- The friend's battle in New Bark is stage 0, `newbark-friend` (schema 6; ROM trainer 867, or 866 by the player's gender, `also` in the manifest:
  the friend's Marill L4, the ROM's scripted type-3 battle, so no intro box): the friend is New Bark object 10, the player starts at a map cell
  this site picked (`entryCell`). Won, the ROM's script goes on (its defeat line, the friend leaves). The rival's
  name is the ROM trainer table's: the name-entry special the police scene calls does nothing (no name-entry screen).
- Not drawn yet: the hack's speaker-name box (`callnative` 0x8154B81, **inferred**), the PokeNav call frame (shown as a message box).

## The story (Johto part 2: Route 32 .. Jasmine; `story.part.johto-2.json`)

- A ZONE'S STORY IN PARTS (`js/story_parts.js`): `story.manifest.json` regions[z].parts names, in order, part files that each continue the story
  where the one before ends. A part = `{schema 1, zone, part, after: {stage, chapter}, stages, rivals?, nodes, chapters, noStage?}`; its stages,
  rivals, world nodes and chapters are appended to the zone's (a stage's place in the story is its index: `run.cleared` counts them). A part's
  world node names its unlock as a stage id (`need`: it opens once the stages before that one are won); the count is worked out when the part is
  applied, so a stage added earlier in the story (Johto's friend battle, schema 6) moves it along. `after`
  pins the seam: a part applies only on top of a story whose last stage and chapter are those ids; one that does not fit is left out and
  reported, and the zone keeps the story it has. Several builders can each add a stretch of the road without editing the same arrays. The same
  asset rule holds for a part as for a beat file (ids, numbers and var / flag numbers only; the rule audit walks both).
- CHAPTERS (17, each ending on the ROM's own var / flag): Route 32 (the Miracle Seed man, the trainers, the friend at the Hidden Grotto), Union
  Cave + Route 33, Azalea (Kurt, the Slowpoke Well and Proton, Kurt's Balls, Bugsy, the rival), Ilex Forest (the Farfetch'd, HM Cut, the Kimono
  girl), Route 34 (the trainers, the friend's battle and the Odd Egg, Elm's call), Goldenrod (the Radio Quiz, Whitney, Plainbadge, the friend,
  the Squirtbottle), Route 35 and National Park (world-map stages), Route 36 (the trainers, Sudowoodo), Ecruteak (Route 37, the Dance Theater
  Rocket, HM Surf), the Burned Tower (Eusine, the rival, the three beasts), Morty, Routes 38-39 (world-map stages), Olivine (the rival, the friend,
  HM Strength, the Lighthouse and Amphy), the sea (Routes 40-41, world-map stages), Cianwood (Eusine's battle, the Secret Potion, Chuck, HM
  Fly), Jasmine. Optional side chapters (`optional: true`, never needed): the Slowpoke Tail seller, the Ilex gate, the GS Ball and Celebi at the
  Ilex shrine, the Route 34 gate and the Day-Care, the bike shop.
- THE ORDER the ROM does not enforce, kept by the beat file (**site rule**): Bugsy waits for Kurt's Balls (the Gym's script sets 0x4058 = 5 on
  its own, so beating Bugsy first would skip the well's 3 and 4); the Secret Potion waits for Amphy's errand and Jasmine for the cure (the
  pharmacy's script only checks 0x405C < 5). SoulGold scales Chuck and Jasmine by the badges held (three trainer ids each, ROM); the story plays
  Chuck first, so the stages use Chuck's 0-badge team (510) and Jasmine's 1-badge team (651).
- HMs ARE KEY ITEMS (**site rule**): a ROM `checkpartymove` for a field move answers "a Pokemon knows it" when the bag holds the HM the ROM's own
  gift script gave and its badge flag is set (`script_ops_emer.js` fieldMoves: Cut = item 0x2AA + Hive Badge flag 0x994, Strength = 0x2AD + the
  Fog Badge flag 0x996 its own script also checks). The tree / boulder then runs its own ROM field script. Tactics roster slots are not the
  game's move slots, so no Pokemon has to learn the HM.
- STRENGTH in free roam (`town.js`, pokeemerald TryPushBoulder): once the boulder's own ROM script has set FLAG_SYS_USE_STRENGTH (0x9B5),
  walking into a pushable boulder (graphics id 87) moves it one tile on when that tile is free; the player stays put. The flag is cleared on
  every map load, as the game clears it. The boulder jumps the tile (no slide animation yet). The boulder script's "used Strength!" names the
  Pokemon in field-effect argument 0 (`dofieldeffect 0x28` copies its name to STR_VAR_1, as the game's Strength field effect does; the script
  has no buffer command of its own).
- A STATIC WILD BATTLE of a story script (Sudowoodo: `setwildbattle` + `dowildbattle`) is fought on the chapter node's wild field
  (`campaign.js` api.toWild; the node's `field` in the part), then the ROM script goes on as it does after a wild battle. **[catch-hook]**:
  until the catching system (branch tactics-catch) lands, the existing recruit path follows the battle; that system takes this hook over. Where a
  chapter node has no field, or the beat is replayed, the battle is passed as won. The roaming beasts (the Burned Tower's `callnative`
  0x0A23393D, **inferred** to be the roamer set-up) are not chased yet.
- A PUZZLE GYM'S FLOOR (`field.js`, a stage's `open: [[x, y, w, h]]` in map cells; **site rule**): Azalea Gym's floor, which the game joins
  with minecart tracks laid by its switch tiles, is one open floor on the battle grid (its collision is ignored inside those rectangles).
- THE RADIO QUIZ: a beat's `answers` (VM results, in order) answer its yes / no boxes when the beat is run headless (skip / settle); they are the
  ROM script's own right answers (each wrong one ends the script on the ROM's "you got it wrong").
- ENGINE RULES this stretch needed (each is the game's behaviour):
  - one ROM trigger that is several beats (Whitney's object: her battle, then her Plainbadge; Jasmine's at the Lighthouse: the errand, then the
    cure) is the first not yet seen whose `requires` are seen; none ready, no new beat (the ROM script still runs);
  - a ROM script runs whenever its trigger fires and may end at once on its own checks (Goldenrod's friend scene waits for Whitney's flag;
    Chuck's wife before his badge says Fly needs it), so it is its beat only once that beat's `requires` are seen;
  - a warp command only starts the warp: the var / flag commands right after it still run before the map changes (the Burned Tower rival's
    `warphole`, then `setvar 0x405A 3`; pokeemerald's script.c runs on from the next command while the screen fades).
- ROM COMMANDS met on this road (`script_ops_emer.js`, all **inferred** from their call sites): the hack's 0xED (3 bytes: a var), run as
  `giveegg` (Route 34's Odd Egg; the Egg is the ROM's line only); `callnative` 0x0A23393D (4 bytes: species, 2), 0x0A13F479 (6 bytes, the
  field-move effect) and 0x0A13F395 (4 bytes). 0x0A000000 is the GBA's second ROM mirror, so those are ROM code too.
- Not built: Bill's scene in Ecruteak (the hack's opcode 0xE5 stops it; optional), the Bug-Catching Contest (a daily event; it needs the
  catching system), the Goldenrod Underground, the Rocket Arcade, Moomoo Farm, Baoba, the Whirl Islands, Snowtop Mountain and the Railway Cave
  (optional hack areas off the main road).
