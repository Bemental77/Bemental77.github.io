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

## Randomness and replays

All randomness is the battle engine's generator on one seed: accuracy, then (on a hit) the critical hit, then the damage roll, then each secondary
effect's chance (and a sleep length or confusion length when one starts), per target, then the counter; at a phase start, the thaw, confusion
(and its self-hit roll) and paralysis draws in unit order. The same seed and the same commands always give the same game in Node and in the browser (`sim.hash`, checked by the page test).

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
| Stage order | Cherrygrove (rival) -> Route 30 -> Route 31 -> Sprout Tower (two floors) -> Violet Gym, the original game's walkthrough order | **site choice** ("close enough", owner) |
| Each stage | a ROM map cut to a rectangle; the enemy army is every listed ROM trainer's whole party at its ROM levels, moves, IVs and EVs; each trainer's units start at that trainer's own ROM object (the rival, who has none, at the ROM step trigger that starts his battle); you start at one of the map's ROM warps | ROM (ids) + **site choice** (the rectangle, the warp, which trainers share a stage) |
| Stage names | the ROM's own map-section names (the town / route name the game shows), read through the ROM's section-name table | ROM |
| Story text | each trainer's ROM intro line (its `trainerbattle` intro pointer, or the message its script shows just before the battle) at the start, the camera on that trainer; each trainer's ROM defeat line after the win. A name the game fills in at run time (the player's) is left out of a line | ROM |
| Deploy | up to 4 of your roster, chosen before each stage (default: the first 4) | **site choice** |
| EXP | the unit that knocks a foe out gets floor(floor(yield x L / 7) x 3 / 2): the Gen III trainer-battle formula with the ROM's EXP yield of the foe's species and the foe's level. No EXP share, no EXP for damage alone | ROM tables + **site choice** (KO-er only) |
| Level-up | the ROM growth-rate table of the species (`pack.exp`); several levels at once if the EXP allows | ROM |
| Moves | a member always knows the last four level-up moves of its level (the ROM learnset): the newest four are learned automatically | ROM + **site choice** |
| Evolution | on reaching the level of a ROM level-up evolution with no extra condition (method 1), the member evolves into the ROM target | ROM |
| Recruits | after a cleared stage, choose one of the defeated trainers' Pokemon (each species + level once) to join at its ROM level, or SKIP; at most 12 in the roster. Recruits use your squad's record rule (IV 31, nature 0, EV 0) | **site choice** |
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
| Unlock order | a node opens when enough story stages are cleared: New Bark, Route 29, Cherrygrove at once; Route 30 after stage 1; Route 31 after 2; Violet and Sprout Tower after 3. The story battle waiting next is marked with the ROM's "!" emote; a locked node is darkened (the GBA's BLDY blend, as the ranges) | **site choice** (the walkthrough order) |
| Moving | the cursor jumps to the nearest open node in the direction pressed (arrows) or to the node tapped; A walks the marker there along the roads (A again skips the walk). The marker is your lead Pokemon's ROM follower sprite | **site choice** |
| Arriving | at a node whose story battle waits, its menu opens on that battle. On a route with no story battle waiting, a **wild battle** may start: the chance is twice the ROM's land encounter rate (Route 29/30/31: 40%, Sprout Tower: 20%) | ROM rate + **site choice** (the x2) |
| A node's menu (A on the node you stand on) | its story stages (replay a cleared one for EXP), WILD POKeMON (routes: fight a wild battle on purpose), POKeMON CENTER (towns with a ROM Center), PARTY, SAVE, TITLE | **site choice** |
| Wild battles | as many wild Pokemon as you may deploy (at most 4), each drawn from the map's ROM land table (time-of-day block 0) with the engine's land-slot odds 20/20/10/10/10/10/5/5/4/4/1/1 (**inferred** from the engine source, not read from this ROM's code), at a level in its slot's ROM range; IVs 15, nature 0, no item, the last four ROM level-up moves. The field is the route's ROM map cut to a rectangle, you and the wild Pokemon each starting around a map cell this site picked | ROM tables + **site choice** |
| Wild EXP | floor(yield x L / 7), the Gen III wild formula (no trainer bonus) | ROM tables |
| Wild recruit | after a won wild battle, one of the wild Pokemon you beat may join (or SKIP); at most 12 | **site choice** |
| Running | B on a wild battle's deploy screen runs away (back on the map) | **site choice** |
| HP between battles | **changed from story v1**: after a won battle each member keeps the HP it ended with (a fainted one keeps 1 HP), and a level-up does not heal. The **Pokemon Center** restores everyone (the town's own ROM Center map, its nurse and people, is drawn behind the message). Losing a battle changes nothing | **site choice** |
| Party | the roster with HP; A on a member shows its card (the ROM front sprite, level, HP, the five stats under the ROM's own stat words, the moves with PP); SWAP then another member swaps the two (the order is the deploy screen's default) | **site choice** |
| Mart | not in world v1 (deferred: no items in battle yet) | -- |

**The save, schema 2** (`tactics.campaign.v1`): `run` gains `at` (the node id you stand on) and each member an optional `hp`; a battle in progress is
`{ kind: 'story', stage, node, ... }` or `{ kind: 'wild', stage: -1, node, foes: [{ species, level }], ... }`. A schema-1 save is **migrated on
load**: you stand on the node of the last stage you cleared (New Bark when none), a battle in progress becomes a story battle on its stage's node, and
everyone is at full HP; it is written back as schema 2. CONTINUE returns to the world map at the saved node (or into the battle in progress).
