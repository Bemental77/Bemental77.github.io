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
- **Secondary effects are ignored in M1 (site choice).** A damaging move only does its damage: a burn or poison chance, a flinch, an accuracy drop or
  a stat rise that the ROM attaches to it does not happen.
- **Held items do nothing after a hit in M1 (site choice).** A foe's ROM item stays on its record, but a berry is never eaten. (Not checked: whether
  the engine's damage preview reads any held item; whatever it does inside one hit is what you get.)
- **Range (site choice).** A contact move hits an adjacent cell (range 1). A non-contact move hits range 1-2. A move that in the ROM hits "all
  adjacent Pokemon" (target code 11) hits every unit next to the user, **your own included**. A move that in the ROM hits "both foes" (code 6)
  hits the target and every foe next to it. Each target takes the full damage of one hit (no spread penalty).
- **Moves that are off in M1 (site choice), shown greyed:**
  - status moves other than raising your own stats (stat-lowering, status-causing, healing and the rest);
  - damaging moves that are more than one plain hit: the user faints, a charge turn, a semi-invulnerable turn, a recharge or rampage turn, recoil,
    draining, a crash on a miss, two or more strikes, a delayed or a switching hit (`units.js` `offReason`). They wait for M2.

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

## The enemy (site choices)

Each foe unit in turn takes the best (stop, move, target) by expected damage: (lowest + highest damage) / 2 x hit chance, plus a bonus for a likely
knock-out, minus the counter it would take. Ties go to the lower cell, then the lower move, then the lower target cell. A foe that can reach nobody
walks toward the nearest of your units, nearest by its OWN walk (a ledge it cannot climb back is not a way to you), and waits. The enemy draws no random
numbers of its own. Only the battle rolls are random.

## Randomness and replays

All randomness is the battle engine's generator on one seed: accuracy, then (on a hit) the critical hit, then the damage roll, per target, then the
counter. The same seed and the same commands always give the same game in Node and in the browser (`sim.hash`, checked by the page test).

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
| Fainting | casual: every unit is back, at full HP, after the stage. Losing a stage: RETRY (a new seed) or BACK to the story map; nothing is lost | **site choice** |
| Replaying | a cleared stage can be fought again from the story map (for EXP) | **site choice** |

**Guesses noted (story v1, "close enough"):** the order of stages and which trainers share one stage are the walkthrough's, not a ROM table; the Sprout
Tower floor 1 sage (trainer 577, map 24.2) is left out; the Route 31 Cooltrainer (trainer 864) is left out because the original game has no trainer
there at this point; the stage rectangles and the player's warp are hand-picked; the starter-index to rival mapping is inferred (above).

**The save** (`localStorage`, key `tactics.campaign.v1`, schema 1): `{ v: 1, kind, run: { starter, roster: [{ species, level, exp }], cleared },
battle: null | { stage, deploy, roster, seed, commands }, at }`. It is written after every change: during a stage, after every sim command (a reload in
the middle of a stage resumes in the middle, the same sim hash); after a stage, when the story map comes back (autosave). A save that does not parse
or fails any check (`progress.js decodeSave`: schema, kind, every species known, levels 1-100, the battle's stage not past the progress, its deploy
indexes in range, its commands a list) is never loaded: it is moved to `tactics.campaign.v1.bad` and the title offers no CONTINUE for it.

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
