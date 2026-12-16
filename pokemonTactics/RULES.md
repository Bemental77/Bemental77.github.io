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
5. **Act, then move (rules version 3; Fire Emblem's Canto, site choice).** A unit that FIGHTS or uses an item before it moves keeps its whole MOV
   and may walk afterwards; a unit that moved first and then acted keeps **Canter 2** if it is a Flying type or its base Speed is 100 or more
   (nothing otherwise); U-turn always keeps the whole MOV. Its reach opens at once after the action; A on its own cell or B is WAIT. That second
   walk ends the unit. So a unit can stand still and attack again next turn, or strike and step back out of reach.
6. **GUARD (rules version 3).** A unit may GUARD instead of fighting: until its side's next phase it takes 2/3 damage. **EQUIP** (no action) sets
   which move it COUNTERS with (`equip` command; FFT's "equip", the counter move it chooses).

A on a foe shows its range: where it can stop (darkened) and the cells it could attack from there (blinking).

**Attacking where it stands / attacking a foe directly (site choice, Fire Emblem's).** A unit's own cell is always one of its stops (`reach.js`), so
it can act without moving: choose the unit, then choose its own cell again (A, or a second tap) for the action menu. And with a unit chosen that
has not moved yet, choosing a FOE (a tap on it, or A with the cursor on it) attacks it: the unit takes the stop that reaches the foe that costs
least (its own cell first, then the path cost, then the lower cell number), walks there if that is not its own cell, and the forecast opens with
the first move in its move list that hits that foe (a damaging move aimed at it, then a damaging move whose spread catches it, then the same two
for status moves; a move that only lowers stats is never chosen this way, so nothing fires without a forecast). B steps back through the target,
the moves, the action menu and the walk, as the menu path does. When nothing reaches the foe, the old behaviour stays (a tap cancels the
selection; A does nothing). No new command: the sim sees the usual `move` + `fight` (`model.js` directAttack), so replays and saves are untouched.

**Win** when every foe unit has fainted. **Lose** when every one of yours has. (In M1 both sides cannot empty at once: a unit never takes damage from
its own move, and a counter only follows when its target is still standing. The sim checks your win first anyway.)

## Moving: MOV and terrain (site choices)

- **MOV** = 4, +1 if the species' base Speed is 100 or more, -1 if it is 50 or less, +1 if it is Flying type. **Speed stages (rules version 3):**
  +1 MOV for every 2 stages up (Agility +2 = +1 MOV), -1 MOV per stage down (String Shot), never below 1.
- Each step costs: floor 1, tall grass 2, sand 2, water 1. Walls cannot be entered.
- Water can only be entered by Flying types, Water types and Pokemon that can learn the ROM's water-crossing move (move 57).
- A ledge can be jumped in its own direction only. The jump costs the landing cell's cost + 1.
- Height: a unit can step between cells of the same height, or onto or off a cell that the ROM marks as any height (elevation 0 or 15). Flying types
  ignore height. This is the ROM's own rule for walking.
- You can walk through your own units but not stop on them. You cannot walk through foes.
- Which cells are grass, sand, water, walls, ledges and heights is read from the ROM's collision and behaviour bits for the map.

## Fighting

- **Damage, type matchups, STAB and stat stages** come from the Arena's battle engine (`previewDamage` over the ROM's own tables), one hit at a time.
- **Accuracy and critical-hit chance.** They use the move's own accuracy (with the accuracy / evasion stages) and the move's own critical-hit
  stage; **rules version 3:** the engine's own ability and item hooks too (Compound Eyes, Keen Eye, Hustle, No Guard, Sand Veil ...), and a one-hit
  KO move misses a target of higher level (the ROM rule). Weather does not exist on the grid.
- **Abilities (rules version 3; the engine's hooks, `pokemonarena/js/engine_abilities.js`, on the ROM's ability slot of each unit).** Type
  immunities from abilities (Levitate; Volt / Water Absorb heal 1/4; Flash Fire is fed and powers up the holder's Fire moves); contact abilities
  (Static, Poison Point, Flame Body, Effect Spore, Rough Skin) on every contact hit, counters included; Intimidate at the start of its side's phase,
  once on each foe within 2 cells; Sturdy / Endure; Inner Focus (no flinch), Shield Dust (no secondary), Serene Grace (double chance), Rock Head (no
  recoil); status and confusion immunities (Limber, Insomnia, Vital Spirit, Immunity, Water Veil, Magma Armor, Own Tempo). The forecast shows an
  immune target as 0 damage. Thunder Wave fails on a Ground type and a powder move on a Grass type as in the engine.
- **Secondary effects, drain, recoil, status moves and berries** work: see "Status" below.
- **Range (site choice).** A contact move hits an adjacent cell (range 1). A non-contact damaging move hits range 1-2. **Rules version 3:** a
  status move, a stat-drop move (Leer, Growl, String Shot ...) and a sound move reach 1-3 (`reach.js rangeOf`; the move panel and STATUS show it).
  A move that in the ROM hits "all adjacent Pokemon" (target code 11) hits every unit next to the user, **your own included**. A move that in the
  ROM hits "both foes" (code 6) hits the target and every foe next to it; **rules version 3:** at 3/4 damage each when it hits more than one (the
  engine's spread rule).
- **Moves (rules version 3).** Every damaging move kind of the ROM now runs on the grid (`units.js gridKind`, `sim.js attack / afterUse`) except
  Counter, Mirror Coat, Metal Burst, Bide and Nature Power; the support moves with no grid rule yet (weather, entry hazards, Substitute, Leech
  Seed, Safeguard, Haze, Whirlwind / Roar, Baton Pass and the like: 99 of the Gen I-IV moves) stay greyed. The kinds:
  multi-strike (2-5 by the engine's 35/35/15/15 odds, Double Kick 2, Triple Kick 3), recharge (Hyper Beam: the user's next phase is lost), rampage
  (Thrash: one strike, then the user is confused), charge and semi-invulnerable moves (Solar Beam, Sky Attack, Dig, Fly: the strike lands now and
  the user loses its next phase, the charge turn moved after the hit), the user faints (Self-Destruct, Explosion), crash on a miss (Jump Kick: 1/2
  of the user's HP), Fake Out (the unit's first action of the battle only), Future Sight / Doom Desire (rolled now, lands at the start of the user's side's next phase),
  U-turn (keeps the user's whole MOV), Focus Punch (fails if the user was hurt since its own phase), Sucker Punch (fails if the target cannot strike
  back), one-hit KO moves (the ROM accuracy rule), Present (the engine's 40 / 80 / 120 or heal 1/4), Magnitude (the engine's draw). Self moves:
  Recover-type heal (the ROM fraction), Rest, Protect / Detect (blocks every attack until its side's next phase; a second in a row fails), Endure,
  Reflect / Light Screen (halve physical / special damage on the user until its side's next phase). A battle saved under version 2 keeps version 2's
  greyed list (`units.js LEGACY_OFF_KINDS`).

  A greyed damaging move that is only out of range says NO TARGET in the move panel. Moves that raise the user's own stats work and use the ROM's
  stage changes.
- **PP.** Each use costs 1 PP, however many units it hits. A move with no PP cannot be used.
- **Counter (Fire Emblem rule, site choice).** After a single-target or both-foes attack, the unit attacked strikes back once if it is still standing
  and has a damaging move that reaches the attacker from where it stands. It picks its best such move (or the move it EQUIPPED). A counter cannot be
  countered, and costs 1 PP. All-adjacent moves (code 11) get no counter. **Rules version 3:** an asleep or frozen unit does not counter (a "fast
  asleep" line, no draw); a paralysed one is stopped 1 in 4 and a confused one hits itself 33 in 100, both on the battle's own random stream; a unit
  that FLINCHED loses its counter, not its next phase.
- **Follow-up (rules version 3; Fire Emblem's doubling).** When the attacker's effective Speed (stages, paralysis) is at least 1.5 times the
  defender's, it strikes again after the counter; when the DEFENDER is that much faster, it counters twice. One extra strike at most, only on a
  single-target move that is not a recharge, charge, crash or U-turn move.
- **The forecast** shows HP, the damage range (lowest roll to highest roll, no critical hit), the hit chance and the critical-hit chance for your
  attack and for the counter, before you confirm. A move that will hit more than one unit shows x2, x3 ... next to its name, and every unit it will
  hit stays dark on the map while you aim.
- A unit at 0 HP faints and leaves the map.

## Status (`status.js`)

| | | Source |
|---|---|---|
| Which moves | a damaging move's secondary effects (status, confusion, flinch, Tri Attack, stat changes) at the ROM's own chance; drain and recoil at the engine's percent; a status move aimed at foes (target code 1 or 6) that gives a major status (sleep, poison, toxic, burn, paralysis), confuses, or lowers stats | ROM move table through the engine (`engine_data.js` ADDITIONAL / EFFECTS / MOVE_ARGS) |
| Status numbers | sleep 1-3 turns, freeze thaws 1 in 5, paralysis stops 1 in 4, poison 1/8, toxic n/16 growing, burn and frostbite 1/16, confusion 2-5 turns hitting itself 33 in 100 with a 40-power typeless hit; burn halves physical and frostbite special damage | the engine's values (`engine_data.js` E), copied into `status.js` |
| Who is immune | Fire to burn; Ice to freeze and frostbite; Poison and Steel to poison; Electric to paralysis; a unit with a status cannot take another; rules version 3: the abilities above | engine `setStatus` and the ability hooks (weather and terrain are not modelled) |
| WHEN (site choice) | the ROM checks status at each move attempt; here a phase is that attempt. At the start of a side's phase, each of its units in order: poison / burn / frostbite take HP, then sleep, freeze, flinch, confusion and paralysis decide whether it may act this phase. A unit that may not is marked done (greyed) and the cursor skips it. A side none of whose units may act passes straight on | **site choice** |
| Flinch (site choice) | rules version 3: a flinch cancels the target's counter to that attack; version 2: it cost the target its next phase | **site choice** |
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

**Rules version 3 (Fire Emblem / FFT's documented AI):** the knock-out bonus is scaled by the chance of the knock-out (hit chance x the share of
rolls that kill), and a stop where the counter is expected to KILL the attacker costs its whole HP pool, so a foe no longer walks into a counter that
kills it; an attack worth nothing or less is not taken. Stat drops (Leer, Growl) are used like status moves, and self moves (Harden, Recover,
Protect ...) where the unit stands. Equal scores go to the stop fewer of your units can strike next phase, then the better terrain (DEF + AVO), then
focus fire. A unit below a third of its HP with nothing worth doing pulls back to the safest stop; after acting, a unit with MOV left steps to the
safest stop it can reach.

### Foe AI tags (genre track; site choices)

Each story trainer's party carries one tag (`story.manifest.json` `trainers[].ai`, default ZONE). A wild Pokemon, an extra wild Pokemon and every foe of the
quick battle are CHARGE (the rule above). The STATUS screen of a foe names its tag (AI CHARGE / HOLD / ZONE / GUARD / BOSS).

| Tag | Behaviour |
|---|---|
| CHARGE | the rule above; on an equal score it hits a unit already hurt, then the one left with the lowest HP (focus fire) |
| HOLD | never moves; attacks what is in reach from where it stands |
| ZONE | the trainer's party sleeps (HOLD) until one of your units stands in a cell any of them could hit, or one of them is hurt; then it CHARGES. Rules version 3: it also wakes on turn 4 by itself (`ai_tags.js WAKE_TURN`), and the whole stage wakes once the objective boss is hurt. A party with no walk to any of your units at all does not wait: it walks to the cell of its own floor nearest you |
| GUARD | stays within 1 cell (or its starting distance) of the trainer's spot; fights what comes; below a third of its HP it falls back to the spot |
| BOSS | as GUARD, but (rules version 3) it never falls back, always fights what it can reach, and focus-fires. The objective boss is BOSS |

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
| Stage order | Cherrygrove (rival) -> Route 30 -> Route 31 -> Sprout Tower (two floors) -> Violet Gym, the original game's walkthrough order | **site choice** ("close enough", owner) |
| Each stage | a ROM map cut to a rectangle; the enemy army is every listed ROM trainer's whole party at its ROM levels, moves, IVs and EVs; each trainer's units start at that trainer's own ROM object (the rival, who has none, at the ROM step trigger that starts his battle); you start at one of the map's ROM warps | ROM (ids) + **site choice** (the rectangle, the warp, which trainers share a stage) |
| Stage names | the ROM's own map-section names (the town / route name the game shows), read through the ROM's section-name table | ROM |
| Story text | each trainer's ROM intro line (its `trainerbattle` intro pointer, or the message its script shows just before the battle) at the start, the camera on that trainer; each trainer's ROM defeat line after the win. A name the game fills in at run time (the player's) is left out of a line | ROM |
| Deploy | up to 4 of your roster, chosen before each stage (default: the first 4) | **site choice** |
| EXP | each foe that faints pays its ROM EXP P = floor(floor(yield x L / 7) x 3 / 2) (the Gen III trainer-battle formula with the ROM's EXP yield of the foe's species and the foe's level) **once, shared**: every one of your units that fought it (any event between the two in the battle: a hit, a counter, a miss, a status move, a status or stat change it caused, or a hit the foe aimed at it; fainted units included, since they are back after the stage) is a participant; the KO-er (the unit whose hit is the event right before the faint, or, for a faint from poison / burn, the unit that gave the status) takes a kill bonus of floor(P / 2); the rest is split equally among all participants, the KO-er included, the remainder to the KO-er (no KO-er: to the lowest-numbered participant). A lone KO-er gets all of P, as before. A foe that never faints pays nothing, so hitting or buffing for EXP cannot be farmed. The EXP screen shows each member's KO and ASSIST EXP (foes in brackets) | ROM tables + ROM split (Gen III `getexp`: the EXP divided among the Pokemon that fought, pokeemerald `battle_script_commands.c` Cmd_getexp) + **site choice** (the kill bonus, Fire Emblem's; participation on the grid; fainted units share) (`progress.js` expSplit) |
| Exp. Share / Lucky Egg | not on the grid: their hold effects (ROM 25 / 39) are not in `items.js` GRID_HOLD, so a member cannot hold either in a battle, and the split above has no Exp. Share term | **site choice** |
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
| Unlock order | a node opens when enough story stages are cleared: New Bark, Route 29, Cherrygrove at once; Route 30 after stage 1; Route 31 after 2; Violet and Sprout Tower after 3. The story battle waiting next is marked with the ROM's "!" emote; a locked node is darkened (the GBA's BLDY blend, as the ranges) | **site choice** (the walkthrough order) |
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
| Kanto stages | the FireRed walkthrough: Oak's lab (the rival) -> Viridian Forest (Rick + Doug; Sammy + Charlie) -> Pewter Gym (Camper Liam, then Brock) -> Route 22 (the rival, back west from Pewter) -> Route 3 (Colton, Ben, Janice; Sally, James, Calvin) -> Mt. Moon (Kent, Josh, Marcos; two Rocket grunts + Super Nerd Miguel) -> Cerulean City (the rival) -> Nugget Bridge (Timmy, Reli, Ethan) -> Cerulean Gym (Luis, Diana, then Misty). Every trainer, party, level and line is the ROM's: NO level band and no scaling (Brock is Geodude 12 / Onix 14, Misty Staryu 18 / Starmie 21). The Route 22 rival comes AFTER Brock: a story here is one fixed order (no side stages), and right after the level 5 lab battle his level 9 party (Pidgey 9 + the counter-starter 9) was a wall a review run lost to, so he waits until after Pewter (Route 22's wild Pokemon are open from the start) | ROM + **site choice** (which trainers share a stage, Route 22's place) |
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
| DEFEAT (boss) | the trainer's STRONGEST Pokemon (the highest level, ties to the later one: the BOSS) down; the others may still stand | routed |
| SURVIVE n TURNS | the start of your phase on turn n+1 | routed |
| HOLD THE MARK n TURNS (defend) | as SURVIVE | routed, or a foe on the mark when a phase ends |
| SEIZE | a unit of yours ends its action on the mark | routed |

The objective is shown as a banner when the battle opens and on STATUS (map menu), with the turn count, ALLY n, FOE n and every unit by Speed.
Story content: Violet Gym and Sprout Tower 3F are DEFEAT (Falkner's Pidgeotto; Sage Li's Bellsprout); Route 31 is SURVIVE 6 TURNS with 2 extra wild
Pokemon from the route's ROM land table; Route 30 fields 4 foes. Cherrygrove (the rival, a lone starter against his) is SURVIVE 3 TURNS against a
CHARGING rival: the opening lesson is to last (step back, Leer, trade on your terms), not to win a coin-flip duel; beating him still wins. Sprout Tower 2F is SEIZE the ladder up (the stage starts at the west ladder, the
floor the ROM joins to it, against the sage there and 2 extra wild Pokemon; the walled-off centre floor is not part of it). Kanto: Brock and Misty are
DEFEAT; Route 3 west is HOLD THE MARK 7 TURNS (the gate you came in by); Mt. Moon 1F is SEIZE the ladder down (from the B1F ladder, the three
trainers of the floor it joins); Mt. Moon B2F is DEFEAT (the trainer at the fossils, ROM trainer 170); Nugget Bridge is SEIZE its north end; Viridian Forest east
fields 4 foes. Every story stage has a CHARGE party (or charging wild Pokemon). Every stage's foes can be walked to from where you start
(`tools/pokemonTactics_ai_test.mjs` for Johto and `tools/pokemonTactics_uv_test.mjs` for Kanto check it on the ROM). VERSUS and the quick battle are ROUT.

### Turn limit, TIME UP and RETREAT

A campaign ROUT, DEFEAT or SEIZE stage has a limit of 30 turns. When turn 31 starts, TIME UP is shown and the stage is left as a retreat. RETREAT on
the map menu (campaign only) asks first (NO is the default) and leaves the stage. A retreat costs nothing and gains nothing: the roster comes back as it
went in (EXP earned in that battle included: a retreat is like a loss's BACK), the stage stays uncleared, and the battle is removed from the save.

### Saves from before these rules (rules version 2, rules version 3)

**Rules version 3** (`sim.js RULES_VERSION = 3`: act-then-move, follow-ups, the counter status gate, flinch, abilities, every move kind, GUARD / EQUIP,
MOV from Speed stages, ranges 1-3, the version-3 AI) applies to battles begun under it. A battle saved under version 2 resumes as `plain` (version 1
rules, as below): the existing mechanism, so its command log may not replay exactly under the old rules and is then dropped as below.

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
