# Pokemon Tactics: the rules

Pokemon Tactics is a Fire Emblem style tactics game played on a map of Pokemon SoulGold v1.1.1. Each side moves all of its units, then the other
side moves. This file lists every rule. It marks which rules come from the ROM and which are **site choices**, the numbers this site picked because the
game has no tactics mode to copy. The exact algorithms (the order of draws, tie-breaks, hashes) are pinned in `CONTRACT.md`. This file says what they
mean for a player. Names, numbers and lines that the ROM holds are not copied here: the game decodes them at run time.

## The stage (M1)

| | | Source |
|---|---|---|
| Map | the Violet City gym (map 3.5), the gym's floor | ROM (`world_rom.js` map, collision, behaviours, elevation) |
| Opponent | the gym leader (trainer 19) and his party: species, levels, moves, ability, nature, IVs; from 1.1.20 (the title's QUICK BATTLE, 4 a side) plus one Pokemon of his gym's own Bird Keeper Rod (trainer 9, party slot 1: Natu L10) | ROM (`trainers_rom.js`); the 4th foe is a **site choice** (`stage.manifest.json` `team4.foes`) |
| Your squad | species 152, 155 and 158 at a fixed level; from 1.1.20 plus species 179 (Mareep) at the same level: **4 a side** | **site choice** (`stage.manifest.json` squad + `team4.squad`) |
| A quick battle suspended before 1.1.20 | its record has no `team`: RESUME QUICK BATTLE plays it on to the end 3 a side (`game.js buildGame` team 3), so its replay is unchanged; the next QUICK BATTLE is 4 a side. A record written from 1.1.20 carries `team: 4` | **site choice** |
| The quick battle from 1.1.44 | **4 random Pokemon a side, all L15**: each new QUICK BATTLE draws 4 different species for you and 4 for the leader from `game.js QUICK_POOL` (53 fully evolved or strong Pokemon of many types, each knowing 2+ damaging moves at L15 in this ROM), with its own generator seeded by the battle's seed (`quickRoster`), so a seed always fields the same eight; both sides get the last four level-up moves at L15, IV 31, nature 0 (`units.js squadUnits`). The leader's name and lines stay Falkner's. Its suspend record says `team: 4, roster: 'r15'`; a record with `team: 4` and no `roster` (1.1.20 to 1.1.34) resumes on the fixed Mareep / Natu battle above | **site choice** (the owner: "quick battle should be way more interesting, better pokemon, say lvl 15s and have 4 random everytime") |
| Your moves | the last four level-up moves at that level | ROM learnsets, Arena rule (`tower_sets.js` levelUpMoves, copied) |
| IVs / EVs / nature | IV 31, EV 0, nature 0 -- except a campaign member with its own genes (rule feature `genes`: "Ported from tfix-5"), which plays its own IVs, EVs, nature, gender and ability | **site choice** (the Arena's famous sets use IV 31) |
| Where units start | the entrance warp (you) and the leader's own object (him), spread out by a breadth-first search that skips a cell with a unit directly above or below it (a unit one cell south would hide the one north of it) | ROM positions + **site choice** (the spread) |
| Stage name on the title | written by this site for now (`words.js` `stageName`), **temporary**: the ROM's map-section name table is not decoded yet (plan M3) | **site word** |

## A turn

1. **Player phase.** Choose any of your units that has not acted. Its reach (the cells it can stop on) is tinted blue, and the cells it could
   attack from one of those stops are tinted red around it (both steady). With the cursor on a stop, a white arrow shows the route the unit will
   walk (Fire Emblem's movement arrow). Pick a cell; the unit walks there.
2. **Action.** FIGHT (pick a move, pick a target, read the forecast, confirm) or WAIT. B goes back one step. B after moving puts the unit back where it
   started, until it has acted. The menu opens on FIGHT when a foe is in reach, else on WAIT after a walk, else on STATUS; a greyed row is skipped by
   the cursor, and choosing it (a tap) is refused with the ROM's error sound and a box beside the menu saying why (FIGHT: NO TARGET and the reach of
   the unit's moves; REWIND: NO MOVE YET or NONE LEFT). The move list opens on the move this unit used last, else on its damaging move with the most
   expected damage (average damage times hit chance) on any foe in reach.
3. When all your units have acted (or you choose END TURN from the map menu: Start, or A twice on an empty cell -- the first A or tap there only
   moves the cursor), the **enemy phase** runs. The leader's
   units act one at a time.
4. The turn number goes up when the phase returns to you.
5. **Act, then move (rules version 3; Fire Emblem's Canto, site choice).** A unit that FIGHTS or uses an item before it moves keeps its whole MOV
   and may walk afterwards; a unit that moved first and then acted keeps **Canter 2** if it is a Flying type or its base Speed is 100 or more
   (nothing otherwise); U-turn always keeps the whole MOV. Its reach opens at once after the action; A on its own cell or B is WAIT. That second
   walk ends the unit. So a unit can stand still and attack again next turn, or strike and step back out of reach.
6. **GUARD (rules version 3).** A unit may GUARD instead of fighting: until its side's next phase it takes 2/3 damage. **EQUIP** (no action) sets
   which move it COUNTERS with (`equip` command; FFT's "equip", the counter move it chooses).

A on a foe shows its range: where it can stop (tinted purple, never your blue) and the cells it could attack from there (deep red); the turn tag
says FOE RANGE while it shows. R (or INFO, or a long press on a unit)
shows the STATUS of the unit under the cursor; L puts the cursor on the next ready unit.

**Every move has a forecast (site choice; FE GBA / FFT).** While you aim, the forecast is shown live with the move's name; A (or a tap on the foe)
opens it with FIGHT / BACK, and FIGHT fires. A damaging move shows HP, damage, hit and crit for both sides; a status move its hit chance (terrain
AVO included) and the ROM icon of what it gives; a move that lowers a foe's stat its hit chance (terrain AVO included: the exact `hitPct` the sim
rolls) and, on the foe's side, the stat in the ROM's own word with the stage change (Defense -1; NONE at the limit); a move that raises the user's
own stat shows the change on the user and cannot miss. Stages stack, Gen III's -6..+6: when the stat already stands off 0 the row also says where
it lands (a second Growl: Attack -1 {RIGHT}-2; at the limit NONE {RIGHT}-6; Swords Dance at +2: +2 {RIGHT}+4) (v1.1.14). When more than one of the unit's moves reaches that foe, the box between FIGHT and BACK says
which (2/3); L / R, UP / DOWN or a tap on it (or on the move's name) shows the next. A tapped foe's forecast opens on the move with the most
expected damage, and B from it goes straight back to the chosen unit.

**Attacking where it stands / attacking a foe directly (site choice, Fire Emblem's).** A unit's own cell is always one of its stops (`reach.js`), so
it can act without moving: choose the unit, then choose its own cell again (A, or a second tap) for the action menu. And with a unit chosen that
has not moved yet, choosing a FOE (a tap on it, or A with the cursor on it) attacks it: the unit takes the cheapest stop from which a damaging
move reaches the foe (else any move that hits it; its own cell first, then the path cost, then the lower cell number), walks there if that is not
its own cell, and the forecast opens with its damaging move with the most expected damage on that foe (else the first move that hits it); nothing
fires without the forecast's FIGHT. B goes back to the chosen unit in one step (the
walk undone). When nothing reaches the foe, the old behaviour stays (a tap cancels the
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
- **PP.** Each use costs 1 PP, however many units it hits. A move with no PP cannot be used. (Rule feature `struggle`, F22: a unit whose every usable move has 0 PP -- PP is carried between battles under `carry` -- gets the ROM's **Struggle** as one more move: FIGHT uses it at once with the ROM's "{f} has no moves left that it can use!" line, engine damage to a foe next to it, no PP spent, and 1/4 of the user's max HP as recoil when it lands (the engine's `struggle` rule). It goes as soon as a move has PP again (an Ether). See "Ported from tfix-5".)
- **Counter (Fire Emblem rule, site choice).** After a single-target or both-foes attack, the unit attacked strikes back once if it is still standing
  and has a damaging move that reaches the attacker from where it stands. It picks its best such move (or the move it EQUIPPED). A counter cannot be
  countered, and costs 1 PP. All-adjacent moves (code 11) get no counter. **Rules version 3:** an asleep or frozen unit does not counter (a "fast
  asleep" line, no draw); a paralysed one is stopped 1 in 4 and a confused one hits itself 33 in 100, both on the battle's own random stream; a unit
  that FLINCHED loses its counter, not its next phase.
- **Follow-up (rules version 3; Fire Emblem's doubling).** When the attacker's effective Speed (stages, paralysis) is at least 1.5 times the
  defender's, it strikes again after the counter; when the DEFENDER is that much faster, it counters twice. One extra strike at most, only on a
  single-target move that is not a recharge, charge, crash or U-turn move.
- **The forecast** shows, for your unit and the defender: the move each uses (your move; the counter the defender will use, or NO COUNTER), HP as
  "now {RIGHT} after" (the HP left if the highest roll lands; red when that is 0), the damage range (lowest roll to highest roll, no critical hit)
  with the ROM type chart's verdict as an arrow ({UP} super effective, {DOWN} not very effective, x0 no effect), the hit chance and the
  critical-hit chance, before you confirm. The defender panel always holds a FOE. A move that will hit more than one unit shows x2, x3 ... in your
  DMG row and lists every unit it will hit under the forecast (HP now {RIGHT} after, damage); your own units in that list are red and a FRIENDLY
  FIRE line warns. While you aim, every unit the aim does not hit is drawn dimmed. FIGHT and BACK: the chosen chip is the ROM's selected panel with
  the ROM ring and arrow; the other is the plain panel under the GBA's brightness decrease, so the two never look alike.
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
quick battle are CHARGE (the rule above). Page 2 of a foe's STATUS screen says its tag in plain words: CHARGES AT YOU (charge), NEVER MOVES
(hold), WAITS TILL PROVOKED (zone), STAYS AT ITS POST (guard), LEADER: STAYS AT POST (boss).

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
- **The ranges** are TINTED with the GBA's alpha blend (BLDALPHA): each cell's own ROM pixels and one ROM colour, both taken to their 5-bit
  values, are mixed by the hardware's rule `min(31, (pixel * EVA + colour * EVB) >> 4)`, so every pixel is still a colour the GBA itself would show
  (the screen test checks every pixel of every key frame). The colours are the ROM's: blue = the Water type badge's blue, purple = the Poison
  badge's, red = the ROM text palette's red. Your reach: blue (EVA 8 / EVB 8). Its attack ring: red (9 / 7). A foe's reach: purple (8 / 8), its
  attack ring deep red (7 / 9). Aiming: the cells a move can be aimed at red (10 / 6), the cells a chosen aim hits deep red (5 / 11). The danger
  zone: red (12 / 4) with a 2-px red edge. All steady: nothing blinks (a picture taken mid-blink read as a checkerboard). Units that have acted:
  the brightness decrease (BLDY) at EVY 6. **Owner's ruling still pending (plan §6.3)**: the old default darkened with BLDY only and blinked; this
  is the owner's own request ("difficult to tell what is selected") answered with Fire Emblem's blue / red, and it reverts by setting
  `screen.js TINT` back.
- **The side mark** (Fire Emblem blue / red, Three Houses' bar under the unit): under every unit the cell's pixels at its feet are blended toward
  its side's colour (yours blue, a foe red) in an ellipse, and a 14x4 HP gauge sits at its feet: a frame in the side colour around the ROM HP bar's
  own fill colour (green / yellow / red by the ROM rule). Two Totodiles on opposite sides never look alike. A unit with raised or lowered stats
  shows the ROM font's {UP} / {DOWN} beside its gauge (blue up, red down); a unit's status icon sits at its sprite's top-left. The unit window's
  arrows carry the furthest stage past 1 ({UP}2 {DOWN}3: some stat at +2, some at -3; v1.1.14); STATUS has each stat's own.
- The cursor is the four corners of the ROM's window frame, each with a 1-px halo in the ROM's white (it reads on dark tiles and on the tints),
  and the ROM font's {DOWN} arrow bobbing over the cell (over the unit's head when one stands there). The unit under the cursor is drawn on top.
- Your units' window opens on the left, a foe's on the right. Its name row carries the ROM status icon and the stage arrows; the HP numbers sit
  beside the bar, which narrows by a tile when the numbers have 3 digits. A unit holding an item shows that item's ROM icon under its type badges.
- **The turn tag** reads TURN n and FOES k (foes still standing), then READY a/b (your units that can still act / your units), ENEMY in the enemy
  phase, or FOE RANGE. It goes to the corner (top-right, bottom-right, top-left, bottom-left, in that order) that covers neither the cursor's cell
  nor the selected unit nor the unit window with its type badges nor an open menu. The terrain window counts the ROM frame drawn 6 px outside every
  window when it looks for a free corner, so it never covers a type badge.
- **The STATUS screen** has three pages (LEFT / RIGHT, L / R, or a tap on the page arrows at its top right; R on the last page closes it, as R opened it; UP / DOWN pick a move on page 3):
  1. the ROM front sprite, name, level, HP, types, status, MOV, the held item, the five stats as they stand (the stage applied by the Gen III ratio
     (2+n)/2 or 2/(2-n), the number blue when raised and red when lowered, with {UP}n / {DOWN}n; Accuracy / Evasion off 0 in the cell after them,
     both as ACC n EVA n when both are: v1.1.14), and every move with its range and PP;
  2. the ROM ability (name and the ROM's long description), the ROM nature (the stat it raises in blue, lowers in red), and for your units EXP,
     EXP to the next level (the ROM growth-rate table) and the ROM EXP bar; for a foe, its AI tag in plain words;
  3. every move: the ROM type badge, name, the ROM category icon (physical / special / status), POW, ACC (-- for a move that never misses or has no
     fixed power) and PP; the chosen move's range, the ROM description, and why a greyed move is greyed (UNAVAILABLE: a move this game does not run
     yet; NO PP).
- **The move list** names the unit choosing (its ROM icon and name on a tab), and its detail pane shows the ROM type badge and category icon,
  POW and ACC, the range, and why a greyed move is greyed (UNAVAILABLE, NO PP, NO TARGET). PP is in the list only.
- **Messages** carry the ROM's "more text" arrow (the battle box's own, from the ROM) while they wait, and a name plate (a ROM window with the
  trainer's ROM class and name) when a trainer speaks: the intro lines, the challenge, and the defeat lines after a story battle. When the speaker
  stands where the bottom box would cover them, the box is drawn at the top of the picture.
- **Phase banners** go to the band (middle, top or bottom) that covers the fewest units. While your PLAYER PHASE banner shows, the camera centres
  your lead unit; a wild battle (no trainer line) first pans to where the foes stand.
- In the enemy phase a strip at the top-left says NEXT, shows the foes still to act in order (the ROM menu icons at half size), underlines the next
  one in red and names it.
- The map menu's STATUS panel lists every unit in Speed order with its name, {LV}, HP (red at a quarter or less) and Speed.
- Idle units face the camera. While the leader's challenge is read, the camera shows his side of the map.
- After every hit the HP bar's final value stays on screen for a moment (A skips it); the two windows stay open from an attack into its counter.

### The battle presentation (tfix-4; site choices on ROM pictures, sounds and lines)

- **An attack, in order** (HGSS's order): the two windows open; the ROM line "X used Y!" types itself in with the ROM "!" over the attacker, who turns
  to its target; then the **strike**: the attacker lunges toward the target and connects at 45 % of the step (`STRIKE_CONTACT`); on that frame the
  target blinks (the GBA brightness increase, BLDY on the 5-bit colour, so the pixels stay GBA colours), its **damage number** rises over it in the
  ROM font (white in the ROM's dark text colour; a critical or super-effective number in the ROM red), a critical or super-effective hit **shakes**
  the picture, and the hit sound and the HP drain start. The attacker eases back to its tile under the drain. The lunge curve is sampled over the
  step's own length, so it reaches exactly 4 px and returns to 0 px at every speed. A status move is a hop in place.
- **A miss**: the target sidesteps, **MISS** rises over it, and the dodge sound plays on the contact frame; then the ROM's miss line.
- **The ROM move animation** (ANIM, the battle map menu; stored as `tactics.anim`): **ON** (the default) plays the move's own ROM battle animation as
  a **cut-in** (Fire Emblem's battle animations): the ROM battle background, both Pokemon drawn by the animation itself, the two ROM healthboxes and
  "X used Y!" in the ROM message box, with the script's own sounds and cries (Growl plays the user's cry). It uses the Pokemon Arena's animator
  (`pokemonarena/js/move_anim.js`, unchanged), and only for an animation its coverage marks playable; anything else, and every strike until the
  animator has loaded, plays on the map. A, B or START ends a cut-in; the strike then lands at once. **MAP**: no cut-in, the move's ROM sounds
  still play. **OFF**: no move sounds. Never in SKIP speed or VERSUS. A status condition taking hold plays its ROM status animation's sound.
- **A faint**: the Pokemon slides down out of its place (cut at the line it stood on), at least `FAINT_FLOOR` (40) frames at any speed but SKIP.
- **The stage's end** is held over the map before the result: a win shows the **VICTORY** banner with the ROM's own "You defeated X!" line under it
  (the victory music starts with it), a loss fades the map toward black (BLDY) under the defeat fanfare. At least `CLEAR_FLOOR` (90) frames; A ends
  it after its first quarter.
- **Text** types itself in at the ROM's fast text speed (one letter a frame) times the battle speed (2 at 2x, 4 at 4x, the whole line in SKIP). The
  first A shows the whole line, the next moves on.
- **The send-out**: nobody stands on the map before it. The foes come out one after another, a trainer's out of the ROM Poke Ball (the ball drops onto
  the cell and opens; the ball-open sound and the Pokemon's cry), a wild one simply appears with its cry; then your squad out of their balls. The camera
  watches each side come out, centred on the middle of its units. RETRY
  skips the trainers' lines (it starts at the send-out); START while a stage opens skips the whole opening, straight to the first phase banner.
- **An item used** in battle: the camera goes to the unit and its HP window opens, so the HP it gets back is seen filling, under the
  ROM item-use sound.
- **Names**: a trainer whose ROM name is a placeholder (the rival's "???" / {FD}{06}) is named as the ROM's own rival dialogue names him (read at run
  time, `romlines.js`), else RIVAL; the ROM's PKMN ligature in a class name ("{PK}{MN} Trainer") is spelled out "Pokemon" as the ROM's dialogue does.
- **The EXP screen** says **VICTORY** and the turns the stage took. Each member's ROM EXP bar (the SoulGold healthbox's own, cut out of the Arena's
  battle UI picture) fills from the EXP it had to the EXP it has, the level counting up as each bar fills (SE-EXP, then SE-EXP-MAX at a level); A
  finishes the fill. Then a page per member that grew: the ROM's "X grew to Lv. N!" with a window of each stat's new value and its rise (FE's
  level-up screen) under the level-up fanfare, then the ROM's "X forgot A..." / "X learned B!" for each move that changed. The evolution scene and
  the choice of the move to forget are other tracks' (see the README).
- **A lost stage**: the map goes to black and the ROM's white-out lines ("PLAYER is out of usable Pokemon!" / "PLAYER whited out!"), one page an A;
  then the ROM's "You lost to X!" (wrapped to the width left of RETRY / BACK), a summary window (the stage, the turn it ended on, the foes still
  standing) and RETRY / BACK.
- **Cries**: a unit sent out, a fainting unit, a STATUS card, a member card, the recruit card under the cursor, the starter at its YES / NO prompt, a
  Pokemon that joins.
- The camera stops above the map's last row that holds an open cell (on this map, the black wall row under the door).
- The few words that are not in the ROM (POKeMON TACTICS, PLAYER PHASE, TURN 1, FIGHT, WAIT, END TURN, RANGE 1-2, NO TARGET, the forecast's HP / DMG /
  HIT / CRIT, ...) are listed in `js/words.js` and drawn in the ROM font.

## The campaign (story v1)

The title offers **NEW GAME** (the campaign), **QUICK BATTLE** (the one-stage Violet Gym battle above, 4 a side from 1.1.20, 4 random L15 Pokemon a side from 1.1.44), **CONTROLS**, and **CONTINUE**
when a save exists (the newer of the campaign save and the quick battle's suspend save).

| | | Source |
|---|---|---|
| The starters | the three Pokemon Elm's lab script shows (a `showmonpic` command at each of three offsets, checked at load), at the level the lab gives them | ROM (`story.manifest.json` offsets, `story.js`) |
| The rival | the ROM's Cherrygrove script compares one variable with 0, 1, 2 and jumps to three `trainerbattle` commands; the test checks all of that. Which choice index is which starter is **inferred**: the original game's rule that the rival takes the starter strong against yours, and the test checks that the rival's species beats yours by the ROM's type table | ROM + **inference** |
| Stage order | New Bark (the friend) -> Cherrygrove (rival) -> Route 30 -> Route 31 -> Sprout Tower (two floors) -> Violet Gym, the original game's walkthrough order | **site choice** ("close enough", owner) |
| Each stage | a ROM map cut to a rectangle; the enemy army is every listed ROM trainer's whole party at its ROM levels, moves, IVs and EVs; each trainer's units start at that trainer's own ROM object (the rival, who has none, at the ROM step trigger that starts his battle); you start at one of the map's ROM warps | ROM (ids) + **site choice** (the rectangle, the warp, which trainers share a stage) |
| Stage names | the ROM's own map-section names (the town / route name the game shows), read through the ROM's section-name table | ROM |
| Story text | each trainer's ROM intro line (its `trainerbattle` intro pointer, or the message its script shows just before the battle) at the start, the camera on that trainer; each trainer's ROM defeat line after the win. A name the game fills in at run time (the player's) is left out of a line | ROM |
| Deploy | up to the **deploy limit** of your roster, chosen before each stage (default: the first ones, as many as the limit). The limit is 4, and 5 once you hold the zone's 2nd badge (Kanto: Misty's; see "The deploy limit" below); the deploy screen reads IN / OUT and a counter n/limit | **site choice** (the owner: "based on badges") |
| EXP | each foe that faints pays its ROM EXP P = floor(floor(yield x L / 7) x 3 / 2) (the Gen III trainer-battle formula with the ROM's EXP yield of the foe's species and the foe's level) **once, shared**: every one of your units that fought it (any event between the two in the battle: a hit, a counter, a miss, a status move, a status or stat change it caused, or a hit the foe aimed at it; fainted units included, since they are back after the stage) is a participant; the KO-er (the unit whose hit is the event right before the faint, or, for a faint from poison / burn, the unit that gave the status) takes a kill bonus of floor(P / 2); the rest is split equally among all participants, the KO-er included, the remainder to the KO-er (no KO-er: to the lowest-numbered participant). A lone KO-er gets all of P, as before. A foe that never faints pays nothing, so hitting or buffing for EXP cannot be farmed. The EXP screen shows each member's breakdown in four labelled columns: KOs (foes it knocked out), KO EXP, ASSISTS (foes it fought that another unit knocked out), ASSIST EXP; KO EXP + ASSIST EXP = its EXP. A member that grew says LV UP and the level-up fanfare (947) plays; no one evolves on the EXP screen (see Promotion) | ROM tables + ROM split (Gen III `getexp`: the EXP divided among the Pokemon that fought, pokeemerald `battle_script_commands.c` Cmd_getexp) + **site choice** (the kill bonus, Fire Emblem's; participation on the grid; fainted units share) (`progress.js` expSplit) |
| Exp. Share / Lucky Egg | not on the grid (their hold effects, ROM 25 / 39, are not in `items.js` GRID_HOLD). Under the rule features `held` + `sexp` they act OFF the grid after the battle ("Ported from tfix-5": an Exp. Share holder that did not fight a fainted foe takes half of that foe's EXP, a Lucky Egg x1.5); a battle without them has no Exp. Share term | **site choice** + series rules |
| Level-up | the ROM growth-rate table of the species (`pack.exp`); several levels at once if the EXP allows | ROM |
| Moves | a member always knows the last four level-up moves of its level (the ROM learnset): the newest four are learned automatically -- until it has its OWN move list (a member from a battle won under `carry`, a catch or starter under `genes`). Then a new ROM level-up move goes into a free slot, and with four already the **learn prompt** asks in the ROM's own battle lines (see "Ported from tfix-5"); a Center's **MOVE REMINDER** teaches any ROM level-up move at or below its level that it does not know | ROM + **site choice** |
| Evolution | on reaching the level of a ROM level-up evolution with no extra condition (method 1), the member evolves into the ROM target; (rule feature `held`) not while it holds an **Everstone** (ROM hold effect 37): no evolution is offered | ROM |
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
indexes in range and no more of them than the run's deploy limit, its commands a list) is never loaded: it is moved to `tactics.campaign.v1.bad` and the title offers no CONTINUE for it.

### The deploy limit (rule feature `deploy5`)

The owner (2026-12-16): "The amount of pokemon you are allowed to have out is based on badges, maybe it goes to 5 pokemon out at a time after misty,
maybe later, maybe just part of the campaign". In the CAMPAIGN (story stages and the world map's wild battles) how many members you may deploy is
read from ONE table, `deploy_limit.js DEPLOY_BY_BADGES` (zone -> [badges held, limit] steps; a later step is one more pair):

| Zone | 0-1 badges | 2+ badges | The 2nd badge |
|---|---|---|---|
| Kanto (Ultra Violet) | 4 | 5 | Misty's Cascade Badge (badge 1 is Brock's; the story's order is fixed, so 2 badges = Misty beaten). Her ROM post-battle script sets the badge flag 0x821 (FLAG_BADGE02_GET) whether she is beaten in the gym or from the world map |
| Johto (SoulGold) | 4 | 5 | Bugsy's Hive Badge, the equivalent point. Since the full merge the Johto story reaches Azalea Gym (`azalea-gym`, Bugsy) and every later leader, and MART_ROM badgeStages counts all eight, so a Johto run reaches 5 after Bugsy |
| Hidden SoulGold Kanto (`kanto`) | 4 | 5 | Misty's Cascade Badge: its story is Brock (Pewter) then Misty (Cerulean), so 2 badges = Misty beaten. It has no Mart, so its two gym-leader stages are listed in `deploy_limit.js BADGE_STAGES`; a run saved in it before it was hidden reaches 5 after Misty like Ultra Violet |

- **A badge** is a cleared gym-leader stage, the Mart's own rule ("Money, Marts, items": `mart.js badgesOf`, Johto: Violet Gym; Kanto: Pewter Gym, Cerulean Gym).
- **Not the campaign**: the quick battle (its manifest squad: 4 a side), VERSUS (a team of at most 4), and everything outside Tactics do not read the table. A
  zone with no row stays at 4.
- **Wild battles** keep their tie to the limit: after Misty a wild battle fields 5 wild Pokemon (if your roster has 5). The wild placement rule (`near`)
  holds with 5 + 5 on every wild field (`tools/pokemonTactics_deploy5_test.mjs`).
- **Where a 5th member starts**: the deploy tiles are not listed anywhere; they are derived from the ROM map (sim.js `createState`: the standable cells
  around the stage's warp, in BFS order, the first with nobody directly above or below). Every Johto and Kanto stage has well over 5 (56 on Sprout
  Tower 2F, the fewest). Under `deploy5` a member also never starts in a **walled pocket** -- a cell it cannot walk to from the start nor walk out of
  onto the start's ground (`reach.js joinsStart`): the BFS of standable cells reached one on Route 31 (a walled-in cell beside the raised ground the 3rd member starts on),
  where the 5th member now starts on the next cell. No squad of 1-4 on any stage or wild field starts anywhere else than before (the test checks it).
- **Saves**: a battle keeps the members it was saved with; one saved before `deploy5` (4 members) loads, resumes and plays as before. A saved battle
  with more members than the run's limit at load time (5 before the 2nd badge, 6 ever) is refused (`progress.js validBattle`); the limit never falls
  and was 4 in every build before, so no older save is refused by it.
- **Screens with 5**: the deploy grid (IN / OUT, DEPLOY n/5); PREPARATIONS' MAP and formation swap (any two of the 5); the EXP screen shows the 5 bars
  on three rows, and the KO / ASSIST breakdown on its own page (one more A: the two do not fit the picture together past 4 members); a wild deploy
  screen with 5 wild Pokemon lists them on two rows when they fit under your squad (a roster of up to 6).

## Where a trainer battle starts (rule feature `meet`; site choice)

<!-- [meet:stage] --> The owner: "yeah starting trainer battles all the waayyyy fucking far away is not really cool", then "some area yes, we need a
place to battle for sure". So a TRAINER battle (every story stage: the rivals, the gyms, the route and tower trainers, Johto and Kanto) opens with the
two sides a short walk apart, with open ground between them to move, flank and use height and facing on, crossed in one or two turns
(`meet.js`, called by `game.js buildCampaignStage`).

| | | Source |
|---|---|---|
| The GAP | the least walking cost from any of your deploy tiles to a free cell next to a foe, for a plain ground walker: the ROM step rule ("Moving": walls, one-way ledges, heights, no water, tall grass and sand 2 a step) and, under the feature `fh`, the climbing cost; foes block | **site choice** |
| Minimum gap | **GAP 3** and **no deploy tile within 3 cells of a foe** (Manhattan distance 4 or more): at least three cells of open ground between the sides. No unit starts next to a foe, and you still move first with no foe able to hit you before you act | **site choice** |
| Maximum distance | **GAP 4**: a MOV 4 unit on the nearest tile walks next to the nearest foe and strikes on turn 1; a MOV 3 unit on turn 2. Only the nearest foe is this close: the rest of the trainer parties stay where the map puts them, so the battle still spreads over the map | **site choice** |
| Where the map forbids it | Kanto, Viridian Forest (DOUG): every cell around the trainer is the ROM's tall grass (2 a step), so 4 cells apart is a GAP of 6, crossed in 2 turns. The stage opens at the least GAP the map allows (searched up to 16) | ROM map |
| How (most stages) | **you walk up**: your deploy area moves along the map from the stage's own ROM entry (its warp or entry cell) to the first cell, in walking order from that entry, whose deploy tiles open in the band. The trainers stay on their ROM objects (their sprites where the map has them), as when a ROM trainer sees you and you meet. A stage whose entry already opens in the band keeps it | ROM positions + **site choice** |
| How (DEFEND) | a DEFEND stage starts you on the mark you hold, so you stay: the trainer whose party is the nearest walk away walks up instead, its party starting around the first cell, in walking order from its ROM object, that opens in the band (its intro line is read with the camera on it there). Kanto on Ultra Violet: Route 3 west | **site choice** |
| Always kept | every foe (and the SEIZE / DEFEND mark) that could be reached on foot from your first tile before still can be; no foe starts on a deploy tile or on the mark; the deploy tiles are found exactly as the start spreads units (breadth-first, no unit directly above or below another) | **site choice** |
| Deterministic | the opening is a function of the stage alone (its ROM map, its trainers' cells, how many you deploy): not of the battle seed, and not of who is deployed (slot k always starts on tile k) | **site choice** |
| Saves | a battle saved before the feature (its feature list has no `meet`) is built on the old opening, so its replay and its CONTINUE are unchanged | **site choice** |
| The foes' AI | unchanged. A ZONE party ("Foe AI tags") sleeps until one of your units stands in a cell it could hit, so a ZONE party that now starts with one of your units inside its reach is awake from the first enemy phase (Route 30: the nearest party is; the farther one is not); one that does not still sleeps until you come | **site choice** |
| Not moved | wild battles (their own rule, `near`: "Wild placement"), the title's QUICK BATTLE (its own one-stage builder, `game.js buildGame`: still the M1 opening, a GAP of 20) and VERSUS (its own builder, both peers on the map's two anchors) | |

Before and after (seed 1, the zone's three starters + one, `tools/pokemonTactics_meet_test.mjs` prints the table): before, the GAP was 2 to 74 (the
first strike on turn 1 to 19; Sprout Tower 3F opened only 3 cells from a foe); after, 3 or 4 on every stage but Viridian Forest DOUG (6), the first
strike on turn 1 (19 stages) or turn 2 (9: a MOV 3 unit on the nearest tile, or DOUG).

## Every foe can be met (rule feature `afoot`; site choice)

<!-- [afoot] --> A battle won by beating foes must be one you can win. Before this rule three story stages could never end until TIME UP: Lake of
Rage (Johto, the Rockets' part: you open on the south-east shore, and once your flyer and swimmer fall a ground walker faces the Venusaur and
the Ninetales across the lake, on shores no ground path joins), Dragon's Den (the same, on its far islands) and the Victory Road rival (you
open on a ledge, his party on the floor below with no slope between, and a BOSS party holds its ground). So when the meet opening ("Where a
trainer battle starts") leaves a foe nobody can meet, the opening changes (`meet.js` `afoot`).

| | | Source |
|---|---|---|
| Met | a foe is MET when a plain ground walker from your first tile can walk to it or to a cell next to it (the ROM step rule: walls, ledges, heights, no water), or when its party comes to you (a CHARGE or ZONE party, "Foe AI tags") and it can walk, swim or fly to such a cell. A BOSS or HOLD party only waits, so it must be walked to | **site choice** |
| When | only a ROUT, DEFEAT or SEIZE stage: SURVIVE and HOLD THE MARK end by lasting the turns, so a foe that never comes cannot keep them from ending (Kanto's Route 20 middle and east keep their openings) | **site choice** |
| First: you walk on | your deploy area moves to the nearest ground (cells counted across the map from where the meet opening put it) from which every foe is met, then opens there in the meet band as before (Victory Road: down onto the rival's floor) | **site choice** |
| Else: they walk up | each trainer party with a foe not met walks up, as a DEFEND stage's nearest party does, to the cell of your ground nearest its own place whose opening fits (its party placeable, MEET.man or more from your tiles), so it meets you (Lake of Rage: the far-shore parties open on your shore; Dragon's Den too, with 3 or more deployed). Its intro line is read with the camera on it there | **site choice** |
| Always kept | the meet opening's rules: no foe next to your tiles or on the mark, the same opening whoever is deployed and whatever the seed | **site choice** |
| Saves | a battle saved before the feature (its feature list has no `afoot`) is built on the old opening, so its replay and its CONTINUE are unchanged. Only the stages that had a foe nobody could meet open differently (`tools/pokemonTactics_afoot_test.mjs` checks every story stage of both zones, the parts included, with 1, 3 and 5 deployed) | **site choice** |
| The bot test | `tools/pokemonTactics_deploy5_verify_test.mjs` plays every story stage to its end and FAILS a battle still on at turn 150 (before, such a game was excused when the first 4 did not win either) | |

## The ground a trainer battle is fought on (rule feature `win`; site choice)

<!-- [win:stage] --> The owner: "the trainer battle smaller location should be around where the trainer is from the ROM, locations vary from where they
are kind of thing". So a TRAINER battle is fought on a WINDOW: a smaller piece of the stage's ROM map CUT AROUND WHERE ITS TRAINERS STAND in the ROM
(their object events), so each trainer's battle is fought on the ground around that trainer (`win.js`, called by `game.js buildCampaignStage`).
"Where a trainer battle starts" (`meet`) still holds inside it: open ground between the sides, crossed in one or two turns.

| | | Source |
|---|---|---|
| What the window holds | every trainer on the map at the start, on its ROM cell (its sprite where the map has it), and the SEIZE / DEFEND mark, with 2 cells of ground around them where the stage's rect allows. A trainer who comes later as a REINFORCEMENT is not one of them: a reinforcement whose ROM door is outside the window comes in at the window cell nearest that door | ROM positions + **site choice** |
| Size | **17 x 12 cells** (a little more than one 15 x 10 picture, so the camera still moves), grown to hold the trainers and the mark, **at most 20 x 14** (trainers far apart: below), never more than the stage's rect (a 13-wide gym stays 13 wide). Big enough for both parties: the most crowded cut stage, Sprout Tower 3F, starts 4 of yours and 7 foes on 17 x 14 = 238 cells | **site choice** |
| Where | centred on the trainers, leaning up to 4 cells (and at most a quarter of its size) toward the stage's ROM entry -- the side you walk in from -- so the ground you meet them on is in it; kept inside the rect. When that window would cut a walk you need, the nearest other placement (then 20 x 14) that keeps it is taken | **site choice** |
| Your side | you come in where your walk from the stage's ROM entry first enters the window (the entry itself when it is inside), on a piece of ground from which every trainer and the mark can be walked to inside the window; from there `meet` places your deploy tiles (3 to 4 walking steps from the nearest foe, none within 3 cells) | ROM entry + **site choice** |
| Outside the window | **cut**: those cells are not part of the battle. They cannot be walked on, they are not drawn, and the camera (and the MAP overview) stops at the window's edge. The window's cells are the ROM's as they are: tiles, collision, heights, ledges, water, tall grass, gym walls | **site choice** |
| Kept | every foe and the mark that could be walked to before still can be; the window opens as close as the whole map did (meet's band, or the least GAP the map allows), else the stage keeps its own rect | **site choice** |
| Several trainers far apart | one window holds every trainer on the map at the start. When they do not fit in 20 x 14 even with one cell around them, the window on that axis is the smallest piece of the map holding them with 2 cells around them (Johto Route 30: 17 x 25 of its 18 x 36; Kanto Route 4: 17 x 17 of 26 x 17); the other axis keeps the rule above | **site choice** |
| Deterministic | a function of the stage alone (its ROM map, its trainers, its entry, how many you deploy): not of the battle seed or of who is deployed | **site choice** |
| Saves | a battle saved before the feature (its feature list has no `win`) is fought on the stage's own rect, so its replay and CONTINUE are unchanged | **site choice** |
| Not cut | wild battles (`near`: "Wild placement"), the title's QUICK BATTLE and VERSUS (their own builders) | |

Stages on their own rect (`tools/pokemonTactics_win_test.mjs` prints every stage's trainer cells, window, your cells and the foes'): before 1.1.8,
Viridian Forest north on Ultra Violet (its two trainers stand 17 rows apart), the hidden Kanto's Cerulean Gym MISTY (the pool's walkway and its
island path join only at the door row), and four v1.1.0 story stages (Rocket Hideout B3F, Silph Co. 7F, Pokemon Mansion 1F, Victory Road 2F east).

**The window that grows (rule feature `win2`, 1.1.8).** Where no window of at most 20 x 14 is taken, the window grows past it, the smallest first
(by area, then by how far past), up to one cell less than the stage's rect on an axis, each size tried at 8 placements, 240 tries in all, with the
same judge (meet's opening as close as on the whole rect, no foe out of walking reach). Under it the six stages above are cut too: Viridian Forest
north 20 x 23 of 24 x 26, Misty 17 x 15 of 17 x 20, Rocket Hideout B3F 20 x 17, Silph Co. 7F 26 x 15, Pokemon Mansion 1F 20 x 25, Victory Road 2F
east 20 x 15. The sea stages of Route 20 stay on their rect (no window opens in meet's band). A battle saved without `win2` is fought where it was.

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
| Wild battles | as many wild Pokemon as you may deploy (the deploy limit, and at most your roster: 4, or 5 after the 2nd badge), each drawn from the map's ROM land table (time-of-day block 0) with the engine's land-slot odds 20/20/10/10/10/10/5/5/4/4/1/1 (**inferred** from the engine source, not read from this ROM's code), at a level in its slot's ROM range; IVs 15, nature 0, no item, the last four ROM level-up moves. The field is the route's ROM map cut to a rectangle, you and the wild Pokemon each starting around a map cell this site picked (the wild Pokemon: see Wild placement) | ROM tables + **site choice** |
| Wild placement | <!-- [wild:near] --> rule feature `near` (`wild_near.js`): a wild Pokemon appears where you walk, as an encounter does in the ROM, so the wild Pokemon start **near your squad**, not on the field's far cell: each 2 to 4 walking steps (a plain land walk: no water, a ledge only the way it drops) from the nearest cell your squad starts on, never next to one (Manhattan 2 or more) and never on one, on a land cell it can stand on, never directly above or below another unit. Among those cells it prefers, in order: no other wild Pokemon in the 8 cells around it; the ROM's tall grass (the encounter metatiles, behaviours 0x02 0x03 0x06 0x07; a cave has none, so its floor); no other wild Pokemon on its row or column. Ties go by a hash of the field and the drawn foes, so the same encounter always starts on the same cells. If no cell fits, the band widens one step at a time. A battle saved before the feature keeps the old cells, so its replay is unchanged. Story stages (trainer parties and their extra wild Pokemon) are not moved. Before: 7 to 34 steps away (mean 15.4 over the 12 wild fields); after: 2 to 4 (`tools/pokemonTactics_wildnear_table.mjs`) | ROM (the grass) + **site choice** (the 2-4 band, the order) |
| Wild EXP | floor(yield x L / 7), the Gen III wild formula (no trainer bonus) | ROM tables |
| Wild recruit | after a won wild battle, one of the wild Pokemon you beat may join (or SKIP); at most 12. No starter-family species (the three starters and their ROM evolutions) is ever offered, since HGSS gives exactly one starter | **site choice** |
| Running | B on a wild battle's deploy screen runs away (back on the map) | **site choice** |
| HP between battles | **changed from story v1**: after a won battle each member keeps the HP it ended with (a fainted one keeps 1 HP), and a level-up does not heal. The **Pokemon Center** restores everyone (the town's own ROM Center map, its nurse and people, is drawn behind the message). Losing a battle changes nothing (except, with the rule feature `catch`, its catches and the bag: "Catching") With the rule feature `carry` the PP and status a member ends a won battle with stay too, a level-up raises the HP it carries by what its max HP rose, and a Center restores HP, PP and status. **HOME**: the start town, when it has no ROM Center, heals the same way (its menu row) | **site choice** |
| Party | the roster with HP; A on a member shows its card (the ROM front sprite, level, HP, the five stats under the ROM's own stat words, the moves with PP); SWAP then another member swaps the two (the order is the deploy screen's default) | **site choice** |
| Mart | <!-- [mart] --> a town with a POKé MART in the ROM has a **MART** row on its menu (Johto: Cherrygrove, Violet; Kanto (Ultra Violet): Viridian, Pewter, Cerulean). BUY / SELL / QUIT with the ROM's own shop: its stock, prices, lines and windows; see "Money, Marts, items" | ROM + **site choice** |

**The save** (schema 3 = these world fields + the items fields below; see Items) (`tactics.campaign.v1`): `run` gains `at` (the node id you stand on) and each member an optional `hp`; a battle in progress is
`{ kind: 'story', stage, node, ... }` or `{ kind: 'wild', stage: -1, node, foes: [{ species, level }], ... }`. A schema-1 save is **migrated on
load**: you stand on the node of the last stage you cleared (New Bark when none), a battle in progress becomes a story battle on its stage's node, and
everyone is at full HP; it is written back as schema 2 (and then through schema 8, whose friend's battle at New Bark is stage 0: the old
stage i is stage i + 1, the count one more). CONTINUE returns to the world map at the saved node (or into the battle in progress).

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
| Kanto stages | the FireRed walkthrough: Oak's lab (the rival) -> Route 22 (the rival, where the ROM puts him: his coord event fires once the Pokedex is given, var 0x4054 = 1) -> Viridian Forest (Rick + Doug; Sammy + Charlie) -> Pewter Gym (Camper Liam, then Brock) -> Route 3 (Colton, Ben, Janice; Sally, James, Calvin) -> Mt. Moon (Josh, Marcos; a Rocket grunt + Super Nerd Miguel) -> Cerulean City (the rival) -> Nugget Bridge (Timmy, Reli, Ethan) -> Cerulean Gym (Luis, Diana, then Misty). Every trainer, party, level and line is the ROM's: NO level band and no scaling, except the Route 22 rival at L4 under the difficulty curve (see "Difficulty curve": he now comes right after the lab) (Brock is Geodude 12 / Onix 14, Misty Staryu 18 / Starmie 21). Mt. Moon 1F's Bug Catcher Kent and B2F's second Rocket grunt (trainer 352) are not in a stage: each stage's rectangle is split in two by cave walls, and they stand in the half with no walk to the other foes (measured: a unit's reach flooded from the deploy cell); they answer NO BATTLE HERE | ROM + **site choice** (which trainers share a stage) |
| Kanto deploy cells | Route 3 east, Mt. Moon 1F and B2F start the player on a cell this site picked (`entryCell`) from which every foe of the stage can be walked to (Route 3 east's old cell was shut in by one-way ledges: 21 of 448 cells reachable, no foe) | **site choice** |
| Kanto player anchor | a route with no ROM warp in its rectangle starts you at a map cell this site picked (`entryCell`), on the side you walk in from | **site choice** |
| Kanto world picture | Ultra Violet's own region map: its LZ77 tiles and 30x20 tilemap with the palette the town-map code loads (code ref 0x0C02EC). A node's box is its map section's box in FireRed's section grid (towns and routes in layer 0, Viridian Forest and Mt. Moon in the dungeon layer), drawn 4 cells right and 4 down (measured by overlay: each town's dot sits in its box). The town map's black backdrop and white rule at the picture's edges (where FireRed draws its own frame) are filled with the map's own edge tiles repeated, in whole 8-px tiles (the first plain tile within 4 inward, so the corner button is not repeated): the world map covers the whole 240x160 (`fillFrame`, world_frlg.js). Route 2's three cells surround the forest's cell, so Route 2's box is its south cell (`gridBox`) | ROM + **site choice** (Route 2's box) |
| Kanto roads, unlocks, Centers | the roads are Ultra Violet's map connections and warps (the forest through its two gates); Viridian, Pewter and Cerulean have their ROM Centers. A new run is in Pallet Town until the lab battle is won; then Route 1, Viridian, Route 22, Route 2 and Viridian Forest open together, Pewter once the forest is cleared, and each later node when the stage before it is cleared | ROM + **site choice** (the unlock counts) |
| Kanto wild Pokemon | each route's own Ultra Violet land table (Route 1 Pidgey / Rattata 2-5, Route 22, Route 2, Viridian Forest, Route 3, Mt. Moon, Route 4, Route 24), fought on that route's map (a rectangle and two cells this site picked) | ROM + **site choice** (the field) |
| Kanto music | each place plays its Ultra Violet map header's music when the SOUND panel's soundtrack is Ultra Violet; with the SoulGold soundtrack (the Arena's sound system plays one ROM's songs at a time) it plays SoulGold's song of the same Kanto place (HGSS Kanto music, from the hidden zone below), else the town theme. Battles: FireRed's trainer classes mapped to the rule's roles (Leader 84, Elite Four 87, Champion 90, the rival 81 / 89, Team Rocket 85), each soundtrack its own song for that role. Cries: the SoulGold Pokemon of the same species (none for a Pokemon SoulGold lacks) | ROM + **site choice** (the fallback, the class roles) |
| The SoulGold Kanto | the first Kanto (SoulGold's postgame maps with site starters, borrowed Johto wild tables and scaled lv 54-69 trainers) is kept as a HIDDEN zone (`"hidden": true`, id `kanto`): never listed, still loaded, so a run saved in it CONTINUEs. Its rules are the section's history below | **site choice** (kept for saves) |

The hidden SoulGold Kanto (`kanto`, kept only for saves made before Ultra Violet): starters by site choice; its stage order Viridian Forest -> Pewter ->
Route 3 -> Route 4 -> Cerulean with level bands (the ROM levels mapped linearly onto the band, each foe stepped back to the form of its ROM line a
Pokemon of that level can be, moves re-derived); its world picture stitched from SoulGold's Kanto overworld maps (SoulGold has one region map, Johto's);
its wild tables borrowed from Johto routes; its music SoulGold's map headers.

**The save** was **schema 4**: `run.region` names the zone (`'johto'`, `'kanto-uv'`, or the hidden `'kanto'`); `run.at` and a battle in progress are
checked against THAT zone's nodes and story length, and the roster against THAT zone's ROM (a Kanto save is checked against Ultra Violet's species). A
schema-1/2/3 save is migrated to Johto (the only zone there was). ~~One save slot holds one run: a NEW GAME in any zone replaces it.~~ Replaced by
**one run per zone** (the saves track, below).

## Saves, the title and the campaign screens (saves track; site choices)

| Rule | Value |
|---|---|
| Title | at most 7 rows (`campaign.js TITLE_MAX`), 16 px apart and never under 14 (the ROM font is 13 tall): CONTINUE (when a run is saved), NEW GAME, the held run's zone (when one is held), QUICK BATTLE (RESUME QUICK BATTLE when one is suspended: its own row, so a suspended quick battle never hides CONTINUE), VERSUS, TRAINER, OPTIONS. OPTIONS holds CONTROLS, TEXT SPEED (v1.1.35), the battle scene (ANIM ON / MAP / OFF, v1.1.31), SOUND MONO / STEREO (v1.1.47), BUTTON MODE (v1.1.36), FRAME (v1.1.45), AUTORUN (v1.1.47), OW SPEED (v1.1.48), SPEED, BATTLE INTRO (v1.1.50), UI LIGHT / DARK (v1.1.48, every screen v1.1.51), SURF MUSIC (v1.1.50), ENCOUNTERS, SOUND, EXPORT SAVE, IMPORT SAVE, BACK |
| CONTINUE's summary | beside the menu while CONTINUE (or the held run's row) is under the cursor: the zone, the place you stand on, STORY a/b, TIME h:mm (the run's play time: frames on the map, menus and battles, not the title) and the party's ROM icons |
| One run per zone | NEW GAME in the zone of a saved run asks YOUR JOHTO (KANTO) RUN WILL BE ERASED. / START A NEW GAME? on NO. A run in another zone is never erased: it moves to the held slot (`tactics.campaign.v1.held`). A replaced run is kept aside, never deleted (`.old`, `.old.2`, `.old.3`) |
| Schema 7 (integrated v1: 5 = the story, 6 = the MART / catch fields, so the saves track's fields are 7) | `run.last` = the id of the last cleared stage (cleared is restored from it, so a reordered story keeps your progress); a story battle carries `stageId` and `sum` (FNV-1a of the stage's manifest entry): a battle whose stage changed is set aside (CONTINUE says THIS STAGE CHANGED SINCE IT WAS SAVED. / THE BATTLE WAS SET ASIDE.) and the run still loads. Optional `run.time` (play-time frames), `run.box` (at most 36), `after` (below). A schema-4 save is migrated |
| After a battle | the rewards (EXP, levels, items, a cleared stage) go into the run the moment the battle ends; the result screens (story lines, EXP, items, recruit) are saved as `after`, so a reload comes back to the same screen with the same rewards, never into the finished battle. A WON / LOST is counted once per battle id (`tactics.stats.last`) |
| Refused saves | a save that fails its checks is kept aside as `.bad` (then `.bad.2`, `.bad.3`: the newest three) and the title says THE SAVED RUN COULD NOT BE LOADED. / IT WAS KEPT ASIDE (EXPORT SAVE). A write the browser refuses says NOT SAVED / THIS BROWSER IS NOT KEEPING SAVES on SAVE, and PROGRESS IS NOT BEING SAVED otherwise, in the picture |
| Keeping saves | after the first save the page asks `navigator.storage.persist()`. EXPORT SAVE downloads every `tactics.*` save (backups included) as one JSON file; IMPORT SAVE reads one back (the runs it replaces are kept aside first). Both are in OPTIONS, in the page header on a wide window, and in their own row under the touch pad on a phone held upright (v1.1.11; with a custom touch layout the row moves to the nearest free spot clear of every control, v1.1.17), and in the Controls panel (v1.1.17) |
| One tab | the last tab opened (or the one where A: PLAY HERE was pressed) owns the save (BroadcastChannel `tactics.owner` + the storage event); another tab shows THIS GAME IS OPEN IN ANOTHER TAB. and writes nothing |
| The A that ends a battle | for 300 ms after a battle ends (its story lines, the loss, or the map after a retreat appear), and again as each result screen appears (EXP, items, supports, promotion, RECRUIT), an A or START from a real key, pad or click is ignored. RECRUIT opens on SKIP, DEPLOY on BEGIN, and arriving at a stage opens its menu (one A = DEPLOY, never the battle) |
| One selection rule | the cursor's panel is the only highlighted one (the ROM `sel` fill + the ROM red ring); a state is a word on the panel (DEPLOY: IN / OUT; PARTY: SWAP, and the header asks MOVE TO WHERE?). The dark ROM text measures >= 4.5:1 on both fills (`pokemonTactics_saves_test.mjs`) |
| The node menu | at most 7 rows, scrolling with the ROM {UP} / {DOWN} arrows; a stage row is its number (right-aligned) and its own title: the stage's last ROM trainer (class + name) and +N for the others. The stage under the cursor is previewed: the place, the objective (and its boss), FOES n and their level range |
| The map | the squares that are no node of this game are dimmed (BLDY EVY 9); NEXT shows where the story waits and whom |
| Summary | PARTY -> a member -> Summary (v1.1.31: the party menu, see "The party menu"): INFO (ROM type badges, held item, ROM ability name + its ROM short text, nature, EXP. POINTS, NEXT LV., the five stats) and MOVES (LEFT / RIGHT; each move's ROM type badge and category icon, PP, POW, ACC; the ROM description of the move under the cursor). L / R: the next member. Its top row: the page name, SWAP (INFO only), SUPPORT, the other page's tab (nothing is drawn over the stats or the move text). Nature and ability are the record rule's (nature 0, ability slot 0) |
| RECRUIT | shows the candidate under the cursor: its ROM types, HP, stats and the moves it would know |
| BOX | at a Pokemon Center: the one PC box `run.box` it shares with the [catch] PC row (420 places, the ROM PC's 14 x 30; was 36 before integrated v1); A on a party member boxes it (never the last one), A on a boxed one takes it back, SELECT releases (asked, on NO). A recruit with a full party (12) goes to the box (THE PARTY IS FULL. / IT WAS SENT TO THE BOX.) |
| Other screens | an empty BAG says NO ITEMS; a zone whose ROM has not arrived says CHOOSE TO LOAD, then LOADING n%; a wild DEPLOY names each wild Pokemon and its level; the starters show their ROM type badges and level under their name window |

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
| The stage's end | the loot and the spoils go into the BAG; the bag as the battle left it (medicines spent) and each deployed member's held item as it ended (a berry eaten is gone) are kept. A lost stage changes nothing (with the rule feature `catch`: its catches and the bag as it left it are kept, "Catching"; under the rule feature `items3` the bag stays as the battle left it, except that an item used on a Pokemon comes back, since the roster does: "Money, Marts, items") | **site choice** |
| The ITEM action | in a campaign stage, a unit may spend its action on an HP medicine from the bag (Potion 20, Super Potion 60, Hyper Potion 120, Max Potion all: the ROM's holdEffectParam, checked against the ROM descriptions), on itself (Fire Emblem's Vulnerary). Greyed at full HP | ROM amounts + **site choice** |
| The BAG | from the story map (the BAG chip, or R / X; SELECT when nothing is registered): one ROM pocket at a time, in the order Medicine, Berries, Battle items, Items, Balls, TMs, Mega stones, Key items ("The BAG's pockets and menus"); USE / GIVE from an item's menu; TAKE -> a member's held item back to the bag | **site choice** (the order) |
| Messages | the ROM's own battle lines: "... restored its health using its ...!" (a berry), "... restored a little HP using its ...!" (Leftovers, Shell Bell), "... hung on using its ...!" (Focus Sash), "... was hurt by the ...!" (Life Orb), "... used ...!" + "...'s HP was restored." (a medicine), "... obtained ...." (a drop) | ROM |

### TMs and HMs (2026-12-18, v1.1.31; `js/machines.js`; ROM rules and lines unless marked site choice)

| Rule | What | Source |
|---|---|---|
| Where they are | Johto: a TM / HM is a bag item (the SoulGold machine table's item, its ROM name such as TM01 Work Up), in the TMs pocket's place. Kanto: the Ultra Violet scripts give a TM / HM to the zone's story bag only (FireRed's item `tmItem0 + k`, k the machine table order); the BAG lists it there as its ROM move with the zone ROM's item name (TM01) beside it | ROM |
| Booting it up | A on a TM / HM: the ROM's party-menu lines "Booted up a TM." (or "an HM."), "It contained M.", then "Teach M to a Pokemon?" over NO / YES (NO first; B is NO) | ROM lines (`romlines.js` bootTm, bootHm, tmContains) |
| Who can learn it | YES: the party, each marked ABLE / NOT ABLE (red) / LEARNED by the zone ROM's TM / HM table (`species.teachable`) and the moves it knows now | ROM table; the three words are **site** words |
| NOT ABLE / LEARNED | A on one: the ROM's "X and M are not compatible. M can't be learned." / "X already knows M."; nothing is used | ROM lines (notCompat, knowsMove) |
| Learning | a member with a free slot learns M at once ("X learned M!"); one with four goes through the learn prompt ("Moves"): a move forgotten learns M, NO keeps all four | ROM lines |
| Used up | a TM is used once its move is learned (gone from the BAG at 0); an HM is never used up and shows no count | Gen III rule |
| Touch | a tap reads a line on and answers NO / YES; on the party, a first tap on a member only selects it (a TM is never spent by one stray tap) | **site choice** |

### The BAG's pockets and menus (2026-12-18, v1.1.31; ROM words and lines unless marked site choice)

| Rule | What | Source |
|---|---|---|
| Pockets | one pocket at a time under a header with its ROM name (SoulGold's pocket-name table) and two arrows; LEFT / RIGHT (and L / R) or a tap on the header's left / right half go to the pocket before / after, wrapping; an empty pocket says NO ITEMS | ROM names, Gen IV layout; the order is the **site's** |
| Remembered | the BAG opens on the pocket and the item it was left on (each pocket keeps its own cursor; not saved); a first visit opens on the first pocket that holds something | ROM behaviour (Gen IV) |
| The item menu | A on an item: the ROM's "<item> is selected." over a menu with the ROM's words, holding only what does something here: **Use** (medicine, field items, Rare Candy, an evolution stone, a TM / HM, a Poke Ball's hint), **Give** (an item that works held), **Toss**, **Register** / **Deselect** (the TEACHY TV), **Cancel**. Key items and HMs have no Toss. An item that does nothing here offers Toss and Cancel only (its side panel says NO EFFECT); a key item with nothing to do says NO EFFECT | ROM words (`romlines.js` menuUse ...); which rows show is a **site choice** |
| Toss | more than one: the ROM's "Toss out how many <item>?" with a count (UP / DOWN 1, wrapping; LEFT / RIGHT 10), then "Throw away this <item> xN?" over NO / YES (NO first), then "Threw away N <item>."; one: straight to the question | ROM lines (tossHowMany, throwAway, threwAway); the xN is the site's count |
| Move | SELECT on an item: the ROM's "Move to where?"; the item rides with the cursor, A puts it there, B leaves it. The order is saved (`run.bagOrder`) | ROM line + Gen IV behaviour |
| Sort | START: the hack's "Sort items how?" with Name / Type / Amount / Index / Cancel (Amount: the most first; Index: the ROM's item order; Type: the ROM item's type byte, then the name); one item or none: "There's nothing to sort!" | ROM lines (SoulGold v1.1.1's sort menu) |
| Register | the TEACHY TV's Register puts it on SELECT: SELECT on the world map or in the story overworld watches it (the overworld's SELECT is the Chronicle again once nothing is registered). Saved as `run.reg` | Gen IV rule (one registered item) |
| Touch | a tap on a menu row picks it; the count window's left / right thirds are one fewer / one more; while moving, a tap on a row moves the item there | **site choice** |
| The screen (v1.1.33) | SoulGold's own bag screen, read from the ROM (`js/bag_rom.js`): its window layer over its sand layer, the grey bag (the boy's, as the ROM's player is), the pocket's name in the ROM's top-left window, the list in the ROM's right window (TAKE at its top), the item's ROM icon in the ROM's icon box, its ROM description in the box below (the ROM's own line breaks; re-wrapped only where a line is wider than the box). The bag's frame follows the pocket (frame 1 + the pocket's place, over the five open frames: **site choice**, the hack's own pocket-to-frame order was not read). Kanto's BAG is the same screen (the BAG holds the kit's SoulGold items in every zone) | ROM art + layout |

**The save**: `run.bagOrder` (the item ids in the order the player set, at most 2048, each a ROM item, no repeats) and `run.reg` (a ROM item);
a save without them is read as before (the ROM order, nothing registered).

### The party menu (2026-12-18, v1.1.31; ROM words and lines unless marked site choice)

| Rule | What | Source |
|---|---|---|
| The screen (v1.1.52; styles v1.1.55, Custom v1.1.57) | SoulGold's own party screen (`js/party_rom.js`), in the style OPTIONS > PARTY MENU picks: HGSS (the default; the screen v1.1.52 showed), BW (the hack's two DS-style screens) or CUSTOM (below). Each style's ROM background, its six slot windows (the game's own 14 x 5-tile window for a member, another for an empty slot) at the game's places, members in reading order (1 left, 2 right, 3 left ..), and the colour rule READ FROM THE RUNNING GAME (palette RAM of the party screen in each state): bank 3 as it is; the cursor's slot colours 1, 7, 8 from bank 6 and 4, 5, 6 from bank 7; a fainted member 1, 4..8 from bank 5 (under the cursor 1, 7, 8 from 6 and 4, 5, 6 from 9); the member picked up to switch from bank 10, the slot it goes to from bank 6; the HP bar colours 9 and 10 of bank 3 / 4 / 5 (green / yellow / red), 48 x HP / max HP rounded down. Each slot: the Poké Ball sprite (open under the cursor; BW's sheet is blank), the icon, the name, the gender mark (colours 11, 12 of bank 3 male / 4 female), Lv or the status mark (FNT for a fainted member), the HP numbers each right-aligned in three places, every word at the place measured on the game's screen. BW blends its windows' layer over the background as the game does (layer x 16/16 + background x 8/16). The ROM's CANCEL (bank 2 under the cursor) and its "Choose a Pokémon." ("Move to where?" while a member is held) in the game's window, in the player's FRAME. Taps land on the ROM slots. More than six members: the old grid. CUSTOM (v1.1.57), the hack's own list, READ FROM THE RUNNING GAME (palette RAM, its BG0..BG2 and OAM in each state): its ROM background (palette patched by the loading code's own literals, banks 5 and 9); six 14 x 3-tile row windows of that background's tiles, the highlighted row (the cursor's, or the member picked up to switch) 8 px left; a row's colours bank 3, the highlighted 1, 7, 8 from 6 and 4, 5, 6 from 7 (its words bank 7's 4 on its 3), a fainted member 1, 4..8 from 5 (highlighted: from 9); each row the icon (the cursor's hops), the name, the gender mark, a 64-px HP bar, "cur/ max" and Lv or the status mark (the style's own boxed FNT); beside the list the highlighted member's species, level, "Held Item" and its item ("None"), its picture over a one-colour shadow 5 right and 2 down; the ROM cursor arrow. No CANCEL: UP / DOWN wrap, LEFT / RIGHT do nothing, B goes back. A opens the member's menu with no prompt, in a window at the bottom right (10 tiles wide; the item menu 6, which clears the panel's held-item words). v1.1.59: a held item shows as the style's own 8 x 8 mark on the row and the item's icon (about four-fifths size) beside "Held Item"; while MOVE carries an item it rides in the arrow's place and the others' items show as icons on their rows; the party's lines appear in the style's own dark box of sprites, white words, no frame. | ROM and the running game |
| The menu | A on a party member: the ROM's "Do what with this Pokémon?" (the ROM's PKMN ligature written out) over **Summary** / **Switch** / **Item** / **Pokédex** / **Cancel** (Pokédex v1.1.59); B or Cancel closes it. Field moves are not on it (the overworld has no field-move use here) | ROM words and line (`romlines.js` partyDo, partySummary ...) |
| Summary | the member's card (INFO / MOVES), as before | as before |
| Switch | picks the member up for the party swap that was already here (A on another member: the two change places) | as before |
| Pokédex (v1.1.59) | opens the POKéDEX on the member's own entry (its cry plays); B: that row of the list; B again: back on the member's menu, on its top row (the running game) | ROM word + the running game |
| Item | the ROM's "Do what with an item?" over **Give** / **Take** / **Move** / **Cancel** (Move v1.1.59). Move: the held item rides with the cursor ("Move to where?"); A on a member holding nothing: "<name> was given the <item> to hold."; on one holding an item: the two swap, "<name>'s <item> and / <name>'s <item> were swapped!"; on itself, or B: nothing moves. A member holding nothing: "<name> isn't holding anything." The lines name members by nickname (the running game). Give opens the BAG; A on an item that works held: the ROM's "<name> was given the <item> to hold." (an item that does nothing held is not given: NO EFFECT). Take: "Received the <item> from <name>." (back in the bag) or "<name> isn't holding anything." | ROM lines (itemDo, givenHold, takeItem, notHolding) |
| Field moves (v1.1.37) | the moves the member knows that work on the field stand above Summary, by the ROM move's name; the list is the ROM's own field-move table (v1.1.62: `party_rom.js` readFieldMoves, 16 moves: CUT, FLASH, ROCK SMASH, STRENGTH, SURF, FLY, DIVE, WATERFALL, TELEPORT, DIG, SECRET POWER, MILK DRINK, SOFT-BOILED, SWEET SCENT, ROCK CLIMB, WHIRLPOOL; no HEADBUTT, which is A at a tree). DIVE and SECRET POWER answer "Can't use that here." (diving and Secret Bases are not built). Opened from the story's START menu: SWEET SCENT meets a wild Pokemon of the tile's table at once (no rate roll; "Looks like there's nothing here..." off grass and water); FLY opens the WORLD MAP (as its START row); DIG / TELEPORT leave the map as the Escape Rope does where the map allows it; CUT, STRENGTH, ROCK SMASH, WHIRLPOOL, WATERFALL, ROCK CLIMB run the ROM's own A on what is ahead (its script asks its question; with nothing there: "There's nothing to cut." / "Can't use that here.", and the menu stays); SURF steps onto the water ahead when the story holds the HM ("You can't surf here.", "You're already surfing."); FLASH: "Can't use that here." (no map here is dark). SOFT-BOILED / MILK DRINK, anywhere: "Use on which Pokemon?", a fifth of the user's max HP to another member, as much as it is missing ("<name>'s HP was restored by N point(s)."; "Not enough HP..." when the user has a fifth or less; NO EFFECT on a member at full HP or fainted). On the world map anything else: "Can't use that here." (DIG / TELEPORT on a dungeon node: back to the last Center, as the Escape Rope) | ROM lines (cantUseHere, nothingToCut, cantSurfHere, alreadySurfing, notEnoughHp, useOnWhich, hpRestoredBy, nothingHere); what each does is the games' rule on this site's field |
| Move order | on the summary's MOVES page, A on a move: the ROM's "Move to where?" (the move in red); A on another move: the two change places with their PP; B leaves it. The order is saved (the member's own move list) | ROM line + Gen IV behaviour |
| Touch | a tap on a menu row picks it, a tap off the menu closes it; on MOVES a tap on the move under the cursor is A | **site choice** |

**OPTIONS** (the title's) now holds the battle scene too: ANIM ON / ANIM MAP / ANIM OFF, the same setting as the battle map menu's (stored on the
device, not in the save). **Site choice** (the games' OPTIONS has BATTLE SCENE). v1.1.35: and TEXT SPEED, the games' SLOW / MID / FAST: the overworld's
message box prints a letter every other frame, one a frame (MID, as before) or three a frame (stored on the device; B held in a script still prints a
box at once). The frame counts are a **site choice**. v1.1.36: and BUTTON MODE, the games' NORMAL / L=A (L does what A does, everywhere; stored on the device).
OPTIONS shows six rows at a time at the title's pitch (16) and scrolls with the cursor (the ROM's arrow glyphs on its ring say there is more).
v1.1.45: and FRAME: CLASSIC (the site's own ring, the default) or TYPE 1..20, SoulGold's own window frames read from the ROM (`js/frames_rom.js`:
the expansion's gWindowFrames at 0x111B918, found by its shape and looked at), drawn round every window the tactics screens draw; the frame's 8-px
ring stands where the site's 6-px ring stands (its inner 2 px under the interior), so no layout moves (stored on the device). The ROM message box
keeps its own art.
v1.1.47: OPTIONS follows SoulGold's own options menu (its row names at 0x78BEF5..0x78BEBB): the rows run in its order, TEXT SPEED, BATTLE SCENE,
SOUND, BUTTON MODE, FRAME, AUTORUN, then the site's own (SPEED, ENCOUNTERS, the SOUND panel, the save file). TEXT SPEED is its NORMAL / FAST / INST
(INST prints the whole box at once; an older SLOW reads as NORMAL). SOUND is its MONO / STEREO (MONO mixes the speakers down to one channel, the Web
Audio destination's own down-mix). BUTTON MODE is its NORMAL / LR / L=A (LR: L and R are LEFT and RIGHT in OPTIONS, the BAG, the MART, the party,
the summary, the PC and the POKeDEX). AUTORUN ON: a held direction runs and B held walks (OFF: as before). SELECT opens its OPTIONS GUIDE: the ROM's
heading "Options guide" and the row's own description, read from the ROM (`romlines.js` L.opt), or for a row SoulGold has not, the site's own one
line; A, B, SELECT or START closes it. All stored on the device.
v1.1.48: and OW SPEED 1x..4x after AUTORUN (the story overworld plays that many frames a tick; R held: 1x; a replay plays at 1x), and BAG UI
LIGHT / DARK after SPEED (SoulGold's Battle/Bag UI, the BAG's half: DARK draws the hack's dark window palette 0x6A2190 from the bag code's second
literal pool, and its text palette's white letters; the tactics battle screens keep their look, so the guide shows the site's own line). Stored on
the device.
v1.1.50: and BATTLE INTRO ON / OFF after SPEED (OFF: the story overworld's wild battle starts without its transition, the Pokemon there at
once with its cry; a replay keeps it) and SURF MUSIC ON / OFF after BAG UI (ON, the default: on the water the overworld plays the ROM's surf song,
found by its name in the ROM's song-name table, MUS-SURF in Johto and MUS-RG-SURF, HGSS's Kanto one, in Kanto; the Ultra Violet soundtrack keeps the
map's song; OFF keeps the map's song). Both guides are the ROM's own lines. Stored on the device.
v1.1.51: BAG UI becomes UI LIGHT / DARK (the owner: "dark mode for all the ui should be added"): DARK recolours the UI's own pieces on every
screen (`js/dark_ui.js`): while a picture is drawn, what the window ring and fill (ui.drawWindow, any FRAME), the panels (ui.panel: chips, cells,
buttons) and the message box (helpers.drawMessage) write, and the letters drawn on them, is marked; every other picture (Pokemon sprites and icons,
item icons, the maps, the ROM bag screen) and colour block (HP bars, the selection ring) is kept. The marked pixels are recoloured once at the end:
a grey light-for-dark (the white fill dark grey, the dark letters light, their shadow dark), a light colour darkened (the teal panels), a strong
dark colour kept (red letters). The bag keeps the hack's own dark art (v1.1.48). The page around the picture was already dark. Stored on the device.

**The save, schema 2**: as schema 1 plus `run.bag = { [itemId]: count 1..999 }`, `run.roster[i].held` and, for a battle in progress, `battle.bag`
(the bag the stage began with, so the replay is exact). A schema-1 save is MIGRATED on load (an empty bag, nothing held), not refused. A bag with an id
that is not a ROM item, a count outside 1..999, or a held item that is not a ROM item fails the save's checks.

## Catching (rule feature `catch`; catch track)

Pokemon are caught with Poke Balls, as in the games. RECRUIT ONE is retired: a battle played with the rule feature `catch` offers no recruit (a battle saved before it, its `genre.ft`
without `catch`, still ends with one).

- **THROW** is in the action menu after ITEM whenever the battle has a bag. It is greyed when the bag holds no ball or no Pokemon it can be thrown at
  (a wild one; under `ballblock` a trainer's too) is within reach of the unit's cell. THROW -> the bag's balls (ROM names, counts, the ROM description and the ROM ball sprite) -> aim at a wild Pokemon 1 or 2 cells away
  (Manhattan) -> A. It is the unit's action. A starter family's Pokemon cannot be caught (CANNOT BE CAUGHT).
- **The balls are in the ITEM list too** (rule feature `ballblock`, ballblock track): ITEM lists the bag's medicines, then every ball (the ROM bag's
  POKe BALLS pocket comes after ITEMS), with the ROM name, count, icon and description. ITEM is offered whenever the bag holds a ball. A ball is greyed
  when no foe it can be thrown at is 1-2 cells away (the description pane then says so); one chosen goes to the same aim and catch forecast as THROW.
  A list longer than four rows scrolls ({UP} / {DOWN}: keys, or a tap on the arrow).
- **A trainer's Pokemon blocks the ball** (rule feature `ballblock`; the ROM: pokefirered / pokeemerald `Cmd_handleballthrow` with
  `BATTLE_TYPE_TRAINER` -> `BattleScript_TrainerBallBlock`, after the bag's `BattleUseFunc_PokeBallEtc` / `ItemUseInBattle_PokeBall` has removed the
  ball): THROW (and the ball rows of ITEM) can aim at a trainer's Pokemon in reach; the ball flies, is knocked away (`TrainerBallBlock2`: it falls
  back toward the thrower), the ROM's SE_M_DOUBLE_SLAP plays, then the ROM's "The Trainer blocked your Poke Ball!" and "Don't be a thief!". The
  ball is spent and it is the unit's action (`finishaction`); the target is untouched and nothing is drawn from the RNG. The forecast names the target
  A TRAINER. A battle saved without `ballblock` keeps the old site rule: THROW only at wild Pokemon, and a ball aimed at a trainer's is not spent.
- **The hint** (site words, `cHintWild`): the first wild battle of a visit with a ball in the bag reads "BALLS: ITEM OR THROW. WILD POKeMON ONLY, 1-2
  TILES AWAY." before the first turn. It is remembered for the visit only (the campaign model, not the save).
- **The formula is Generation III / IV** (inferred from the published formula; not traced in the ROM's code):
  `a = floor(rate x ball / 10)` (the species' ROM catch rate; Level and Fast Ball cap it at 255),
  `odds = floor(a x (3 maxHp - 2 hp) / (3 maxHp))`, then sleep or freeze x2, any other status x1.5 (floor), then **PIN** (site choice: +20 % for
  each player unit next to the target, at most 4), at least 1. Odds above 254 catch at once; otherwise
  `Y = floor(1048560 / isqrt(isqrt(floor(16711680 / odds))))` and up to four checks `rand(65536) < Y` (the shakes). The forecast's CATCH % is
  `(Y / 65536)^4` rounded down (never shown as 100 unless sure; above 0 but under 1 reads UNDER 1%).
- **Balls** (x10 of the rate; ids from the ROM item record): Poke 10, Great 15, Ultra 20, Safari 15, Master sure; Net 30 on Water or Bug; Dive 35 when the
  target stands on water; Nest `max(10, 40 - level)` under level 40; Repeat 30 for a species already caught; Timer `min(40, turn + 10)`;
  Quick 40 on turn 1; Dusk 35 on a dark map (an underground map, or an indoor dungeon map such as Sprout Tower); Level 80 / 40 / 20 / 10 by the
  thrower's level against the target's (x4 / x2 / x1 / 1); Fast 40 for base Speed 100 or more; every other ball 10. Heal Ball: the catch comes
  with full HP.
- **On screen:** "<unit> used <ball>!", the ROM ball flies in an arc, drops, wobbles once per shake, then the ROM line for the count: 0 "Oh no! The
  Pokemon broke free!", 1 "Aww! It appeared to be caught!", 2 "Aargh! Almost had it!", 3 "Gah! It was so close, too!", caught "Gotcha! ... was caught!".
  Sounds: the ROM's ball throw, bounce and open effects through the shared sound table; the wobble (SE 23 SE_BALL), the click when it stays shut
  (SE 254 SE_RG_BALL_CLICK) and the caught fanfare (song 531 MUS_RG_CAUGHT_INTRO, then the battle music again) are played by their SoulGold
  song-table index (the ROM's own SE / MUS name tables name them). With the Ultra Violet soundtrack the wobble is the bounce and the click and
  fanfare are silent (that ROM's numbering is not decoded).
- **Flight (site choice):** at the start of each wild phase, a wild Pokemon at 1/4 HP or less with no player unit next to it flees on a coin flip
  (ROM line "The wild ... fled!"). Pinning it stops the flight.
- **After the battle:** a catch gives no EXP. CAUGHT lists each catch, TO PARTY while the party has room (12), else TO BOX; GIVE A NICKNAME? (the
  cursor starts on NO) opens the text entry (10 characters). Catches are kept even after a loss, a RETREAT or an escape item, and CAUGHT shows them
  then too (then RETRY / BACK, or the map). Thrown balls stay thrown; an item used on a Pokemon in a battle that is lost or left comes back to the bag,
  because the roster comes back as it went in. EXP, loot and money only on a win.
- **The PC** is a row at every town with a Pokemon Center (the ROM's "Move Pokemon"): the box (up to 420), withdraw, deposit, and a swap when the party is
  full. Each move asks first (WITHDRAW? / DEPOSIT? / SWAP?, YES / NO); an emptied box stays on screen (THE BOX IS EMPTY) until the player switches. The run keeps a dex (`run.dex`: seen and caught species): every foe of a battle is seen when it starts.
- **VERSUS** has no bag: no THROW, no ITEM. The feature list is in the hello, so a build without `catch` and a build with it refuse each other.

## Teaching the catch (teach track, 2026-12-16; presentation only: no rule feature, no save change)

The owner's playtest: Poke Balls bought and "couldn't use them", "when am I supposed to catch pokemon?". Before this track the old man's catching
demonstration in Viridian City was skipped (his script's tutorial-battle special did nothing: his line offering to show how was followed at once by
his line asking whether that was educational), the BAG greyed a Poke Ball with NO EFFECT, and nothing said where wild Pokemon live.

| What | Rule | Source |
|---|---|---|
| The old man's demonstration | When the story reaches the old man (chapter 4), his ROM script's `special 0x9D` (pokefirered StartOldManTutorialBattle) plays the demonstration in the overworld, then his script goes on (the TEACHY TV). The Pokemon and its level are read from that routine's own code (`catch_demo.js demoMon`: the `special` command's handler loads the specials table; entry 0x9D's routine creates the Pokemon with `movs r1, #species` / `movs r2, #level`): Ultra Violet's is the same as FireRed's. Nothing it shows changes the story state | ROM code + ROM script |
| What it shows | the wild Pokemon's ROM picture in the ROM picture window (64x64, up-left of the player) and its cry; the ROM battle lines: the wild Pokemon appeared (A), what will the old man do, the old man used the ball (these two go on by themselves, as the old man chooses), the ROM Poke Ball thrown from the old man in the battle's own arc (model.js CATCH_T frames), into the window, the Pokemon drawn into it, three wobbles, the click (the tutorial's catch is certain), the caught line (A) and the song that line starts (its own {PLAY_BGM}) | ROM lines / sprites / sounds + **site choice** (drawn over the overworld, not on a battle screen; the window's place) |
| The lines | Ultra Violet's battle strings with their own buffer codes (6 = the Pokemon, 0x16 = the item); the ball named is item 4 (FireRed's POKe BALL, the tutorial controller's constant: INFERRED). The caught line used is the one with no button prompt (`STRINGID_GOTCHAPKMNCAUGHT2`, the one the tutorial prints: INFERRED from pokefirered) | ROM |
| Music and sounds | while the demonstration runs: the wild-battle song this site plays in every wild battle; the ball's throw, bounce, wobble (SE_BALL) and click (SE_RG_BALL_CLICK) as THROW plays them; after it, the map's song again | ROM + **site choice** (the battle song key) |
| Controls | A advances a printed line; holding B runs it 4x (the scene rule); START ends it at once (the scene skip) with the same story state; a headless run (settle / migration / a world-map clear) passes through it | **site choice** (the scene rules) |
| Johto | the SoulGold hack keeps no tutorial battle: its Route 29 catching lesson (the beat `catch-tutorial`) is the ROM's talk, played as it is (checked by walking its script: no special, no battle) | ROM |
| Where wild Pokemon live: the world map | every node with a ROM wild table is marked with the ground its wild Pokemon stand on (the metatile of its wild field's foe start, from that ROM map, at half size in a 1-px frame of the ROM window's line colour: tall grass on a route, the cave floor in Mt. Moon). The map cursor opens no list (up to v1.1.4 one showed at the node under the cursor, over the map; the owner: "World map has terrible overlap of which wild pokemon are there, it should show that after choosing wild pokemon on that stage"): who lives there is shown in the node menu (next row) | ROM tables / pictures + **site choice** |
| The node menu | the cursor on WILD POKeMON shows the table's Pokemon (ROM icons, each once, in slot order, the commonest first, 3 a row) and their ROM levels, the arrival chance (ON ARRIVAL n%: `encounterChance`, RULES "World map") and how to catch (WEAKEN, THEN THROW), in a window beside the menu whose ROM frame meets the menu's (as the stage preview's does) | ROM + **site words** |
| The overworld | for 150 frames (`OW_WILD_T`) after a story map with a ROM wild table is entered, while nothing runs, the same box shows who lives there and how they are met: with ENCOUNTERS on (the overworld's own wild encounters, "Wild Pokemon in the story overworld"), MEET THEM IN TALL GRASS, or MEET THEM WALKING HERE on a dungeon map; with ENCOUNTERS OFF, CATCH THEM ON THE WORLD MAP | **site choice** |
| The BAG | a Poke Ball (the ROM's Balls pocket) is listed with its count and not greyed; its tag is THROW (was NO EFFECT); A on it says IN A WILD BATTLE: ITEM OR THROW (balls are listed under the battle's ITEM as well, `ballblock`) | **site words** |
| The Mart | the buy list shows the ROM's "In Bag: n" for the item under the cursor (as before; checked by the teach test) | ROM |
| THROW greyed in a battle | A on it says why beside it: NO BALLS, NO WILD ONES (a trainer's Pokemon cannot be caught; not shown under `ballblock`, where a ball may be thrown at a trainer's Pokemon to be blocked), or WITHIN 2 CELLS (the throw range) | **site words** |

## Money, Marts, items (MART track; rule feature `items3`)

<!-- [mart] begin -->
Every list, price, line and picture here is read from the ROMs at run time (`js/money.js`, `js/mart.js`, `js/mart_screen.js`, `js/item_use.js`,
`js/items.js effectOf`); the code holds offsets, ids and rules only. **Items are SoulGold's everywhere**: an Ultra Violet mart's list is mapped to the
SoulGold item of the same name (`pack.bridge.itemIds`), and its prices are SoulGold's.

| Rule | What | Source |
|---|---|---|
| Starting money | a new run starts with the zone ROM's own starting money (the Thumb literal the new-game code loads: SoulGold 3000, Ultra Violet 3000) | ROM |
| Prize money | a won **trainer** stage pays, for each ROM trainer on it, 4 x the level of that trainer's last party Pokemon x its trainer class's money byte (summed over the stage's trainers) (SoulGold: the class table's money byte, 0 read as 5; Ultra Violet: `gTrainerMoneyTable`, an unlisted class the table's last entry), the ROM's own formula. Paid on **every** win of a trainer stage, a replay of a cleared stage too (the series' rematches pay again), so money and Poke Balls never run out for good; shown as the ROM line "You got $N for winning!" after the defeat lines | ROM formula + **site choice** (replays pay) |
| No other money | a wild battle pays nothing; a lost battle does **not** halve your money | **site choice** |
| Cap | money is 0..999999 (the series' cap) | series rule |
| The stock | the ROM mart script's own list (opcode `0x86`): a town's main clerk sells the ROM's badge-tier list for the badges you hold (Johto: Falkner = the Violet gym stage; Kanto: Brock, Misty), and a specialty clerk his own list. Cherrygrove's clerk sells only Potion and Antidote until the first stage is cleared (the ROM's early list, **inferred** from the script's flag test); TMs and key items are never sold | ROM + **site choice** (badges = stages) |
| BUY | a quantity 1..99 at the ROM price, refused with the ROM's lines when you cannot pay ("You don't have enough money.") or the bag cannot hold it ("You can't carry any more items."). Buying 10 or more Poke Balls in one go adds a **Premier Ball** (the series' rule, with the ROM's line) | ROM lines + series rule |
| SELL | any bag item that has a price, for floor(price / 2) each (the series' half price, **inferred**, not read from this ROM's code) | series rule |
| Field items (the BAG) | **Escape Rope** on a route / dungeon node: back to the last Pokemon Center you used (`run.center`; the zone's start before any), no encounter roll. **Repel**: the next param / 50 node arrivals (Repel 2, Super 4, Max 5; refused while one is active) skip a wild battle whose every Pokemon is below your lead's level (the series: a wild Pokemon of the lead's level still appears; from memory of pokeemerald `IsWildLevelAllowedByRepel`, not re-read), counting only arrivals on a node where a wild Pokemon can appear (a town uses none), then the ROM line "...'s effect wore off..." **Rare Candy**: +1 level (its evolution is offered as after a battle). **HP medicine** on a member's carried HP. Anything else says the ROM's "It won't have any effect." | ROM lines + **site choice** |

**The ITEM action (rule feature `items3`).** A battle played under the feature `items3` (every new battle: CONTRACT.md "Rule features") widens the ITEM
action. A unit spends its action on one bag item, on **itself or an ally next to it** (a fainted ally for a revive). Each item does what its ROM
effect bytes say (`items.js effectOf`, the 44-byte record's effect pointer):

| Item | On the grid | Source |
|---|---|---|
| HP medicines | the ROM amount (Potion 20 ... Max Potion all; Full Restore all + every status); greyed at full HP | ROM |
| Status cures | the ROM cure bits (Antidote poison, Paralyze Heal, Awake, Burn Heal, Ice Heal, Full Heal, the confusion bit); "no effect" on a unit without that status | ROM |
| Revive / Max Revive | a fainted ally stands up on a free cell next to the user with half / all HP, its stages and status cleared, done for the turn | ROM amounts + **site choice** (the cell) |
| X items | +the ROM stages to the ROM stat, at most +6 | ROM |
| Dire Hit | the unit's crit odds as Focus Energy (+2 stages, **inferred**: the ROM byte only marks "focus"); Guard Spec. has no grid rule (not offered) | ROM + **site choice** |
| PP items | Ether / Max Ether one chosen move (10 / all), Elixir / Max Elixir every move | ROM |
| Poke Doll, Fluffy Tail, Poke Toy | when every foe on the stage (and every reinforcement still to come) is wild: the battle ends, "You got away safely!", back on the map where it was fought (the result `{ winner: -1, fled: true }`) | ROM effect + **site choice** |
| Balls | not offered by the ITEM action: a ball is thrown with THROW ("Catching") | -- |

Errors the sim refuses with: `no-item` (none in the bag; a VERSUS battle has no bag), `item-off` (no grid effect), `no-effect` (nothing it would do),
`bad-target` (not you or an adjacent ally, a living target for a revive, no free cell, no move chosen for an Ether).

**A loss keeps the bag.** Under `items3` a stage that is lost, retreated from or fled from keeps the bag **as the battle left it** (what was used is
spent); without the feature (an old battle) losing changes nothing, as before.

**The save, schema 6**: as schema 5 (the story) plus `run.money` (0..999999), `run.box` (the PC: at most 420), `member.nick` (at most 10 characters), `run.dex =
{ seen, caught }` (sorted, unique, known species), `run.repel` (0..5) and `run.center` (a node id). A schema-5 save (and an older one, through 5) is MIGRATED on load: the zone ROM's
starting money, an empty box, the dex = the roster's species, no Repel, the zone's start as the last Center.

Inferred, not read from code: Cherrygrove's early-list condition, the half-price sell, Dire Hit's +2, the Premier Ball rule (series rule, ROM line), the HP byte 252 = a quarter of max HP (Sitrus Berry; 255 = all, 254 = half).

A town with a PC and a MART has ten menu rows: the menu shows eight and scrolls with the cursor (the ROM's {UP} / {DOWN} arrows mark the rest).
<!-- [mart] end -->

## Versus (two players, one link)

| Rule | Value | Source |
|---|---|---|
| Lobby | title VERSUS -> CREATE ROOM (host), JOIN ROOM (guest), PRACTICE (against the CPU, below) or BUILD A SET (below), drawn in the picture. The host's room shows its code large, with COPY LINK / SHARE / COPY CODE / CLOSE THE ROOM rows (the Arena's pattern; B never closes a room). The invite link is `/pokemonTactics/?room=CODE`; opening it goes straight to the squad picker as that room's guest; JOIN ROOM types the code with the Arena's in-picture text entry | **site choice** |
| Transport | `lib/netplay.js` `Netplay.Session` exactly as the Arena's online battles use it (`ui:false`, the first player to knock is admitted, `t:'lstactics'` messages through the session's room-message router) | the Arena's |
| Squad | up to 4, picked in the picture from: the campaign roster (`tactics.campaign.v1`, read-only), every saved team of the Pokemon Arena account (IndexedDB `pokemonarena`, read-only, opened only if it exists), the saved Tactics teams (`tactics.teams.v1`), the RENTAL SETS (below) and RENTAL (the story's starters and a few more). READY on a rental set's page with nothing picked takes the whole set (the chip reads READY 4/4). SAVE stores the picked squad as a Tactics team (`{ v: 1, teams: [{ name: 'TEAM n', mons: [{ species, moves }] }] }`) | **site choice** |
| Levels | **every unit fights at L50** (the Arena's level), nature 0, ability slot 0, no item, IV 31, EV 0, whatever its level in the campaign or the Arena | **site choice** |
| Moves | an Arena team keeps the moves it has that the species can know at L50 (ROM level-up <= 50, TM/HM, tutor, egg); a campaign or RENTAL member knows its last four L50 level-up moves; a RENTAL SET or BUILD A SET member knows the moves `versus_sets.js autoMoves` gives it (below). Both machines judge BOTH squads with the same check (`versus_rules.js judgeTeam`: 1-4 Pokemon, national dex 1-493, 1-4 distinct legal moves, nothing else in the record); an illegal squad is refused | ROM + **site choice** |
| Mode | after READY the host picks the MODE (below), then the map; the hello carries it (`mode`), and so do `resume` and the saved match. A mode a peer does not know is refused; a guest build that plays no modes is OUT OF SYNC at the start (the start hash covers the objective) | **site choice** |
| Map | the host picks one of the ROM stage maps: Violet Gym (the quick battle's) or any campaign stage. The host (side 0) starts at the map's entry warp and moves first; the guest (side 1) starts at the stage's trainer | **site choice** |
| Squad size | both squads are cut to the smaller one's size when the match starts (each side keeps its first members); the battle then opens saying so on both pages (BOTH SIDES PLAY n POKEMON. / THE SQUADS WERE a AND b.) until the first key or tap, which still acts | **site choice** |
| Seat token | the guest sends a random token in every hello; the host keeps it with the match (and its record). Once a match has a token, a hello with another token is refused (`bad`, why `seat`), so a third party with the room code cannot take the guest's seat; a rejoin from the guest's own record carries the token | **site choice** |
| Seed | commit / reveal: the host sends SHA-256 of its number, the guest sends its number, the host reveals; seed = FNV-1a of both. Neither player can pick the dice | **site choice** |
| Lockstep | only the side whose phase it is can act. Every sim command is sent with the sender's `sim.hash` after it; the receiver steps the same command through the same `sim.js` and answers with its own hash. A different hash, or an illegal command, stops the match as OUT OF SYNC (shown in the picture) | **site choice** |
| Disconnect | LINK LOST is shown in the picture; the match is kept in `tactics.versus.v1` (seed, map, squads, every command). Opening the same link again (or reloading) replays the command list and must land on the other machine's hash; commands made while the link was down are sent when it comes back | **site choice** |
| End | the ROM's win / lose line naming the other player (PLAYER 1 = host, PLAYER 2 = guest); TITLE leaves VERSUS and forgets the match | ROM + **site choice** |

### Versus modes, PRACTICE, rental sets and BUILD A SET (v1.1.46, site choices)

Chosen from the two series' versus play: Final Fantasy Tactics: The War of the Lions' Melee (last side standing, or a turn limit after which the
side with more fighters left wins), Fire Emblem's Link Arena (Survival or Points) and Fire Emblem Heroes' Summoner Duels (the first slot is the
captain, a capture area, a 5-turn limit, a rout still wins at once). Every mode is an objective in the sim state (objective.js), so it is replayed,
hashed and checked by both machines like any command. A rout (every unit of one side down) ends every mode.

| Mode | Win | Lose |
|---|---|---|
| BATTLE | every unit of the other side down (as before) | yours all down |
| CAPTAIN | the other side's CAPTAIN (its first squad member) down | your captain down; both in one exchange: the side whose phase it is wins |
| KING OF THE HILL | when your phase begins, a unit of yours stands on the MARK (you held it through the other side's whole phase) | the other side does that first |
| 5-TURN SCORE | at the start of turn 6: more units standing; equal: the larger sum of each unit's HP share (per mille, rounded down); equal again: PLAYER 2 (PLAYER 1 moved first) | the other side scores more |

The MARK (versus_rules.js `hillCell`) is the ground cell a plain walker (no Flying, Water or Surf) reaches on foot from both starting anchors with
the step counts from each as near equal as there is, then the fewest steps, then the lowest cell; it blinks as the story's marks do. The match
opens with the mode's banner (KO THE CAPTAIN + the other captain's ROM name; HOLD THE MARK; MOST LEFT AFTER 5 TURNS), and 5-TURN SCORE's turn
box reads TURN a/5. The MODE screen explains each mode in the message box under the list.

**PRACTICE** (VERSUS menu): your squad against a rental set the game picks at random (not the same four as yours), played by the game's own AI on
this machine only: no room, no link, nothing kept. You pick the mode and the map as a host does. The map menu is the single-player one (END TURN,
REWIND, RETREAT ...); RETREAT goes back to the VERSUS menu; at the end REMATCH starts a new match at once (a new seed), TITLE leaves VERSUS.

**RENTAL SETS** (`versus_sets.js RENTAL_SETS`, squads of four): STARTER SET (Charizard, Blastoise, Venusaur, Pikachu), KANTO CLASSICS (Snorlax,
Gengar, Alakazam, Dragonite), JOHTO SET (Typhlosion, Feraligatr, Meganium, Ampharos), HOENN SET (Blaziken, Swampert, Sceptile, Gardevoir),
SINNOH SET (Infernape, Garchomp, Lucario, Togekiss), EEVEE SET (Vaporeon, Jolteon, Flareon, Umbreon), STEEL WALL (Steelix, Skarmory, Scizor,
Metagross), HEAVY HITTERS (Tyranitar, Salamence, Gyarados, Machamp).

**Moves of a set** (`autoMoves`): from the moves the species may know at L50 (versus_rules.js `legalMoves`), the strongest hit of each of its own
types (power x accuracy x 1.5 x its Attack or Sp. Atk, by the move's category), then a hit of a type it has none of yet, then a boost or heal it
knows (Swords Dance, Dragon Dance or Bulk Up for a physical attacker, Calm Mind or Nasty Plot for a special one, Recover, Roost and the like),
then more hits. Only plain hits of power 50+ and accuracy 70+ (multi-strike and hit-and-run allowed); never a recharge, charge, self-KO, OHKO,
drain or recoil move, and never one that needs a set-up or weakens its user each time (Dream Eater, Last Resort, Overheat, Superpower ...).

**BUILD A SET** (VERSUS menu, for a first squad): six pages of eight well-known Pokemon (KANTO 1, KANTO 2, JOHTO 1, JOHTO 2, HOENN, SINNOH);
the message box shows the four moves of the one under the cursor. A picks (up to 4), AUTO fills the set to four with the Pokemon that add the
most types the set does not have yet, SAVE (or START) keeps it as a saved team SET n (`tactics.teams.v1`) and goes back to the menu, where
PRACTICE / CREATE ROOM / JOIN ROOM open the squad picker on that set, all of it picked.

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
| DEFEAT (boss; only a battle saved before v1.0.5) | the trainer's STRONGEST Pokemon (the highest level, ties to the later one: the BOSS) down; the others may still stand | routed |
| SURVIVE n TURNS | the start of your phase on turn n+1 | routed |
| HOLD THE MARK n TURNS (defend) | as SURVIVE | routed, or a foe on the mark when a phase ends |
| SEIZE | a unit of yours ends its action on the mark | routed |

The objective is shown as a banner when the battle opens and on STATUS (map menu), with the turn count, ALLY n, FOE n and every unit by Speed.
**The quest tracker (v1.0.5).** In a campaign battle the turn tag also carries the goal, in both phases: DEFEAT ALL FOES (a ROUT), REACH THE MARK,
HOLD THE MARK, SURVIVE (DEFEAT + the boss's ROM name for a battle saved before `rout`), over TURN a/b (defend / survive: the objective's own turns;
else the turn limit's, TURN n/30, as the opening banner) and FOES n (the foes standing). The VICTORY banner's second line says how the battle was
REALLY won (v1.0.6): ALL FOES DEFEATED whenever every foe went down first (any kind of stage), else REACHED THE MARK, HELD THE MARK n TURNS,
SURVIVED n TURNS (or the boss's name + DEFEATED). The tag takes a corner clear of the cursor, the selected unit, the windows, the mark and the units
of the action being played; in the foe's phase its top corners sit under the NEXT strip. VERSUS and the quick battle have no tracker.
**Every boss battle is a ROUT (v1.0.5, rule feature `rout`; the owner: "all pokemon need to die... duh").** The stages the manifest marks DEFEAT
(Violet Gym / Falkner, Sprout Tower 3F / Sage Li, Pewter Gym / Brock, Mt. Moon B2F / the fossil trainer, Cerulean Gym / Misty) are won only when
every foe is down; STATUS and the opening banner say DEFEAT ALL FOES. DEFEAT stays in the engine (objective.js `boss`) ONLY for a battle saved
before `rout`, which resumes and replays under the objective it began with. No new battle uses it.
Story content (the manifest's objectives; DEFEAT is played as ROUT, above): Violet Gym and Sprout Tower 3F are DEFEAT (Falkner's Pidgeotto; Sage Li's Bellsprout); Route 31 is SURVIVE 6 TURNS with 2 extra wild
Pokemon from the route's ROM land table; Route 30 fields 4 foes. Cherrygrove (the rival, a lone starter against his) is SURVIVE 3 TURNS against a
CHARGING rival: the opening lesson is to last (step back, Leer, trade on your terms), not to win a coin-flip duel; beating him still wins. Sprout Tower 2F is SEIZE the ladder up (the stage starts at the west ladder, the
floor the ROM joins to it, against the sage there and 2 extra wild Pokemon; the walled-off centre floor is not part of it). Kanto: Brock and Misty are
DEFEAT; Route 3 west is HOLD THE MARK 7 TURNS (the gate you came in by); Mt. Moon 1F is SEIZE the ladder down (from the B1F ladder, the three
trainers of the floor it joins); Mt. Moon B2F is DEFEAT (the trainer at the fossils, ROM trainer 170); Nugget Bridge is SEIZE its north end; Viridian Forest east
fields 4 foes. Every story stage has a CHARGE party (or charging wild Pokemon). Every stage's foes can be walked to from where you start
(`tools/pokemonTactics_ai_test.mjs` for Johto and `tools/pokemonTactics_uv_test.mjs` for Kanto check it on the ROM), or, in the parts' stages, met
("Every foe can be met", rule feature `afoot`). VERSUS's BATTLE mode and the quick battle are ROUT (VERSUS's other modes: "Versus modes" above).

### Turn limit, TIME UP and RETREAT

A campaign ROUT, DEFEAT or SEIZE stage has a limit of 30 turns. When turn 31 starts, TIME UP is shown and the stage is left as a retreat. RETREAT on
the map menu (campaign and quick battle; VERSUS has FORFEIT) asks first (NO is the default) and leaves the stage. A retreat costs nothing and gains nothing: the roster comes back as it
went in (EXP earned in that battle included: a retreat is like a loss's BACK), the stage stays uncleared, and the battle is removed from the save. In the
quick battle RETREAT returns to the title and erases its suspend save.

### Saves from before these rules (rules version 2, rules version 3)

**Rules version 3** (act-then-move, follow-ups, the counter status gate, flinch, abilities, every move kind, GUARD / EQUIP, MOV from Speed stages,
ranges 1-3, the version-3 AI) applies to battles begun under it. **Integrated build (v1):** these rules were written as `RULES_VERSION` 3 on a base
where the shipped build's version 3 already meant "version 2 plus a named feature set" (CONTRACT.md "Rule features"), so they are the rule FEATURE
**`act`** (`rules_features.js actOn`): every new battle plays them; a battle saved before them (its `genre.ft` has no `act`) resumes under the rules
it was played with (`sim.js legacyMoves`: the old 'off' move kinds, no grid move kinds, no ability immunities); a battle saved before the genre
rules resumes as `plain` (version 1 rules, as below). Everywhere this file says "rules version 3" for these rules, read "rule feature `act`".

(The rule feature `catch` adds catching, above: a battle saved without it in `genre.ft` resumes with no THROW and ends with RECRUIT ONE.)

These rules, together with the status layer ("Status": conditions, secondary effects, drain / recoil, status moves), are combat rules version 2
(`sim.js RULES_VERSION`). A battle save records the version it is played under (`battle.genre.gr`, quick save
`genre.gr`). A battle saved before them (no `gr`) resumes under the rules it began with: the old unit list (no foe cap, no extra wild Pokemon), no
objective, no terrain bonus and no status layer (`state.plain = 1`: status, draining and recoil moves are greyed as version 1 had them, no secondary
effect, no upkeep), so its command log replays exactly; it keeps those rules until it ends. A saved battle that cannot
be replayed at all costs only that battle: CONTINUE puts you on the map where it was fought, with the run as it was before the battle. VERSUS sends the
rules version in its hello (`sim`), so builds of other rules refuse each other, and a match saved by another version is not replayed.

### The map menu, the view and the pointer

The map menu (Start, or A twice on an empty cell) holds END TURN, UNITS (every unit alive, yours first, with HP, status, held item; an acted unit
greyed; A or a tap: the map there; INFO or R: its STATUS), STATUS, MAP (the whole stage at 8 px a cell from the stage's own ROM map, each unit its
ROM icon, the picture's view framed; A or a tap: the map there), SHOW DANGER / HIDE DANGER, REWIND, SPEED, (campaign) RETREAT, BACK. It opens on
BACK.

A finger or mouse button pressed on the picture is latched where it went down: the cell is read through the view of that moment and the view
holds still until it is let go. A hovering mouse moves the cursor and never scrolls the view. A drag past the click slop, or the mouse wheel,
scrolls the view; the view then stays where it was put until a key moves the cursor. A tap within 4 px of a cell's edge goes to the neighbouring
cell when that one is a choice and the one under the finger is not. A tap off a menu, or off every target, steps back once (as B). Move and item
rows are 16 px tall and the whole row is a target. For a quarter of a second after the last text box closes, A and Start are ignored (a mashed A
ends the text and never falls into the menu behind it). The game pauses behind the Controls and SOUND panels (not in VERSUS, which is live).

### Battle speed

SPEED (title menu and map menu): 1x, 2x (the default), 4x, SKIP. It changes only how long the pictures take, never the game: the same seed and
commands end in the same state at every speed. SKIP in the enemy phase: walks jump, messages go to one line, the duel shows its end. B held in the
enemy phase plays it at 4x for as long as it is held (A, B and START never repeat in the input layer, so the page reads the held key each frame);
one tap gives half a second. The enemy phase's turn box says HOLD B: FAST every other second. A faint, the VICTORY banner, a strike and a damage number keep a floor of frames at every speed but SKIP (40, 90, 8
and 32: `tempo.js`), so a faster speed never cuts them into a flicker; the letters of a message come in faster with the speed instead of the hold
shrinking. The map menu also holds **ANIM** (ON / MAP / OFF, above) and **CLICK** (the map cursor's tick, ON by default; `tactics.cursorSe`).

### REWIND (the turnwheel)

REWIND on the map menu scrubs back through your own unit actions this phase, one step per unit (its move and its act together, as Fire Emblem's
Turnwheel): LEFT further back, RIGHT forward, A rewind, B keep; the scrubber names the unit whose action that step undoes and the rewinds left. On
touch, a tap on the scrubber rewinds and a tap left or right of it steps. 3 rewinds per stage, kept in the save; actions in the enemy phase and earlier turns cannot be rewound. VERSUS has no REWIND.

### END TURN with units still ready; danger zone; initiative

END TURN while a unit of yours has not acted asks "n READY. END TURN?" (NO first); START pressed ON that question and held half a second (30
frames) answers YES. A START held from before the question, or held on the map menu (a thumb resting on MENU), never ends the turn, nor does
Start + Select held (the controller reset). Separate START taps never end the turn. SELECT shows every cell any foe
could hit next phase (tinted red, outlined with a 2-px red edge); the setting is kept in the save. In the enemy phase a strip at the top shows NEXT and the foes still to act,
in the order they will act; the one that acts next is underlined in red and named.

## The story (Kanto, Ultra Violet: `story_mode.js`; site choices unless marked ROM)

- NEW GAME order (site choice, merge with Track A 2026-12-16): CHOOSE A STARTING ZONE -> CLASSIC / CASUAL -> the story. The story mode begins when the
  fainting mode is chosen (`campaign.js` case 'fmode').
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
- [story:parts] STORY PARTS (`story.part.<zone>.<part>.json`, listed in story.manifest.json `regions[z].parts`, merged by `story_parts.js` after
  the base file in their `order`): part k1k2 holds chapters 9-23 -- Route 24/25 and Bill's SEA COTTAGE, Vermilion (the Dig grunt's backyard in
  Cerulean, Route 6, the S.S. Ticket), the S.S. Anne, Lt. Surge, Rock Tunnel (world map), Lavender, Route 8 (world map), Celadon (Erika, the
  Game Corner poster), the Rocket Hideout (world map), Pokemon Tower and Mr. Fuji, Snorlax, Routes 12-15 (world map), Fuchsia (Koga), Silph Co.
  (world map), Saffron (world map: the Dojo, Sabrina). A world-map chapter waits at the node of its first stage.
- HMs are field keys: a Cut tree / boulder runs the ROM's own script, which asks the party (`checkpartymove`): the first roster member whose
  species can learn the move (the ROM's TM/HM table) answers, once the HM is in the story bag. The Vermilion Gym's trash cans (special 0x15B)
  are drawn by the site from the story's seed: the first switch one of the 15 cans, the second one beside it; the ROM's scripts do the rest. A stage won on the world map runs its battle beats before its
  trainers are marked beaten, so a leader's badge script runs (Sabrina's Marsh Badge).
- A story stage is cut so that no cell its entry reaches is a TRAP (a one-way ledge away from a trainer): Route 9, Route 10, Route 8 were re-cut
  and Route 15 is three stages (south-east, north, south-west), because units stranded below a ledge could only end in TIME UP.
- A chapter played in the overworld is a FREE-ROAM AREA (its maps); walking out of it is a bump. A chapter of world-map stages is played on the
  world map; the node where the story waits is marked "!" and its menu offers STORY.
- NOTHING SKIPS PAST STORY: a world-map stage a chapter names in `gates` is not offered until that chapter is done; a ROM trainer in the overworld
  whose campaign stage comes later than the next one in order is refused (NOT YET); one with no campaign stage is fought where it stands (below,
  "Trainers who spot you"; before ow-sight it was refused: NO BATTLE HERE).
- THE BATTLE HAND-OFF: a ROM trainerbattle in the overworld opens the deploy screen of that trainer's stage (`story.manifest.json` trainers; a rival's
  three starter variants all map to the rival's stage). Won: the stage's rewards, then back in the overworld where the ROM script goes on. Lost and
  BACK: the script goes on as the ROM's does after a loss (the lab rival's battle continues; others end). Deploy BACK / RETREAT: the script ends,
  the trigger stays (talk again to fight). After a won battle a scripted (no-intro, type 3) or rival (type 9) battle returns to its script; a
  trainer with a continue script runs it (ROM: pokefirered battle_setup.c). A stage won on the world map instead runs its boss scene's ROM script
  headless (the badge, the TM, the Running Shoes' var), so the story state is the same either way.
- GROUND FIELD EFFECTS (ROM, `field_fx.js`): the player, every person and every trainer that steps onto tall grass shows the zone ROM's tall grass
  sprite (it rustles through its ROM frames 1-2-3-4-0, ten frames each, then stays over the walker's feet until the walker has moved on; someone
  standing in grass when a map loads has it at once); long grass likewise; leaving sand leaves the ROM footprints (40 frames, a 16-frame flicker,
  gone); two steps in a puddle splash, two in shallow flowing water keep the feet splashing, a step ending on a puddle / pond ripples; a ledge jump
  lands in the ROM's grass burst, splash or dust. Pictures, palettes, animation timings: the ROM's field-effect sprite templates; when each starts
  and stops and how it sorts among the people: pokefirered / pokeemerald `event_object_movement.c` + `field_effect_helpers.c`. Presentation only:
  never saved, no rule reads it. NOT done: Emerald's short grass / sand pile / hot springs, the long grass sinking a walker's sprite (its subsprite
  table), reflections, and the splash sound (the overworld plays no sound effects yet).
- The starter is the ball the player takes in Oak's lab (ROM script); the run is made at that moment.
- INPUT: A advances / talks / reads, holding B fast-forwards a scene (text at once, everything 4x) and runs when walking; START skips the scene (the
  script runs on with every wait done at once -- every var, flag, item and Pokemon still happens -- and stops at a choice, which the player answers,
  and at a battle); START when nothing runs opens the menu (CHRONICLE, PARTY, BAG, SAVE, WORLD MAP, TITLE); SELECT opens the Chronicle.
  START (P, a pad's START, the phone's MENU, a held direction or not) WHILE WALKING (1.0.3) is kept: the step finishes, then the menu opens and the
  held direction waits for it (ROM: pokefirered field_control_avatar.c -- START is taken on a tile, after the map's ON_FRAME scripts and the
  step's coord event / warp). A step that starts a ROM script, a warp or a fade drops it; during a script's textbox START skips the scene; during
  a fade nothing is kept. B from PARTY or the Chronicle comes back to the menu on that row; a tap on a row picks it, a tap off the menu closes it.
- THE CHRONICLE: EVENTS lists every beat seen, named by its first ROM line; A plays it again from the moment it began (nothing it does is kept).
  LOG lists the last 200 ROM messages shown. The save keeps ADDRESSES only; the text is decoded from the ROM each time.
- SAVES: in the overworld only when nothing runs (the autosave writes the run with its story state); schema 9 (progress.js; 8 = the story track's stage order; 9 adds the wild-step state and an overworld encounter's battle field, [ow-wild]). A run saved before the
  story (schemas 1-4) is SETTLED on CONTINUE: the ROM beat scripts before its next stage run headless, so it plays on from the right chapter.
  Schema 8 moved the Route 22 rival from after Brock to before the forest: a schema 7 (or older) Kanto run's count of stages won is mapped onto the new
  order (progress.js REORDER_8, then the stage ids of run.last: a run that had won a forest stage counts the Route 22 rival, passed on the old road, as won, so no stage it won is
  lost: old 2 -> 3 .. Brock 5 -> 6) and its story state is settled again from that count; a battle saved in Route 3 east or Mt. Moon (their fields
  changed) is not resumed. Johto's friend battle became stage 0: a Johto run is renumbered + 1, unless its saved story had not reached the friend.
- A TRAINER'S APPROACH: a ROM trainer who will battle shows the ROM's intro line in the field before the deploy screen (a refused one does not).
  A step trigger refused (NOT YET) puts the player back on the tile they came from, so the way past stays shut until its stage is next.
- ITEM LINES: the ROM's checkitemtype reads the item's pocket from the ROM's item record and bufferstdstring names it (the ROM's own pocket
  strings: "PLAYER put the TM39 in the TM CASE."). The Emerald-engine (SoulGold) addresses are **inferred** by the table layout, not from source.
- Interpreter choices: a special the table does not list does nothing and answers 0; an unknown multichoice answers its default; a door animation
  is 16 frames; story items (key items, gifts) are kept in the story state (`checkitem` reads them), not in the battle BAG.


## Trainers who spot you (ow-sight; ROM rules unless marked site choice; `town.js` "TRAINERS WHO SPOT YOU")

- WHO LOOKS (ROM: pokefirered `trainer_see.c` CheckForTrainersWantingBattle): every map object whose ROM template has trainer type NORMAL (1) or
  BURIED (3), a sight range above 0 and a `trainerbattle` script whose trainer flag is not set. A NORMAL trainer looks along its facing only;
  any other looks all four ways. The check runs after each completed step and on every idle frame, before the map's ON_FRAME scripts (ROM order).
- WHAT IT SEES (ROM: GetTrainerApproachDistance + CheckPathBetweenTrainerAndPlayer): the player on its row or column, in front of it, at most
  `range` tiles away. Every tile between them must be free of collision, of an elevation mismatch and of any other object; the player's own tile
  must hold only the player. A wall, a rock, a ledge's collision or another person in the line blocks it.
- WHAT HAPPENS (ROM order): input stops, the trainer's ROM ENCOUNTER MUSIC starts (Ultra Violet: decoded from `PlayTrainerEncounterMusic`'s own
  switch in the ROM, keyed by the trainer row's encounter-music byte; SoulGold: the ROM table the battle music already uses), a "!" stands over it
  for 60 frames (the ROM emoticon: 4 + 4 + 52; the ROM plays NO sound with it, so neither does the site), it walks up to the tile next to the
  player, the player turns to face it in SoulGold (the Emerald engine) and does not in Ultra Violet (pokefirered leaves that line commented out),
  and the trainer's OWN object script runs, exactly as if the player had talked to it. FireRed only: a
  trainer facing south more than 2 tiles away is shown first by scrolling the camera up to it and back (ROM: the FRLG camera object).
- THE BATTLE: the same as talking. A trainer that is a story stage's opens that stage (one battle for the whole stage: a stage's trainers are never
  fought twice, every one of them is flagged when it is won). Any other ROM trainer is fought WHERE IT STANDS (battle kind `trainer`): an 18 x 16
  field of the map cut around the player and the trainer (**site choice**), the trainer's ROM party, its ROM intro line opening the battle, PREPARATIONS
  first (MAP, ITEMS). Won: its ROM defeat line, its ROM prize money, its ROM trainer flag (never again: it neither spots nor battles; talking
  gives its ROM after-battle line). No stage is cleared by it.
- WHO DOES NOT LOOK (site choices): a trainer whose stage is later than the next one in order (it would be NOT YET), a stage trainer whose
  stage's story battle beat still waits on an earlier beat (`requires`: on Sprout Tower 3F the Sages' lines cross the stairs, and the rival's
  scene comes first, so they look only once it has played), the BeatFile's `noStage`
  trainers (the friend's battle), any trainer before the run has a Pokemon, and every trainer during a Chronicle replay.
- LOST / RETREAT / deploy BACK (**site choice**): the trainer's flag stays clear and it is CALM until the map is entered again (so it does not spot
  the player in an endless loop where the battle left them); talking to it fights it again. A loss otherwise follows the existing loss rules.
- Not modelled: the ROM's directional-impassable tiles (one-way ledges) in the sight line (the site's collision grid has no direction).
- Where: every walked chapter area -- Kanto: Pewter's gym, Route 24 (Nugget Bridge and the grass), Route 25, Cerulean's gym; Johto: Route 30,
  Sprout Tower, Violet's gym. Viridian Forest, Route 22 / 3, Mt. Moon and Johto's Route 31 are world-map chapters (no overworld walk), so their
  trainers are fought as their stages; the sight rule itself reads any ROM map (tools/pokemonTactics_sight_test.mjs checks those maps too).
- SAVES: schema 8 (progress.js) adds the `trainer` battle (`battle.trainer` = `{ id, at, map, obj, rect, player, foe }`, checked by `validTrainerSpec`);
  a save of schema 1-7 is migrated (no field changes). Not a sim rule feature: the battle itself is played under the build's `RULE_FEATURES`
  unchanged; only the overworld decides when it starts.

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
- The friend's battle in New Bark is stage 0, `newbark-friend` (schema 8; ROM trainer 867, or 866 by the player's gender, `also` in the manifest:
  the friend's Marill L4, the ROM's scripted type-3 battle, so no intro box): the friend is New Bark object 10, the player starts at a map cell
  this site picked (`entryCell`). Won, the ROM's script goes on (its defeat line, the friend leaves). The rival's
  name is the ROM trainer table's: the name-entry special the police scene calls does nothing (no name-entry screen).
- Not drawn yet: the hack's speaker-name box (`callnative` 0x8154B81, **inferred**), the PokeNav call frame (shown as a message box).

### Johto's later chapters in parts; the Rockets' span (`story.part.johto-rockets.json`)

- A zone's story past its beat file comes in PART files (`story.part.<zone>-<span>.json`, named in `story.manifest.json` regions[z].parts,
  merged by `js/story_parts.js` before the game is built): each carries its own stages, world nodes, rival meetings and chapters, is placed by its
  `order` number, and its first chapter's `requires: ['@prev']` waits for whatever chapter is before it. A part whose node id already exists
  extends that node (the Radio Tower's stages join Goldenrod's).
- ONE loader for every part file (Kanto's `story.part.kanto-uv.k1k2.json` and Johto's two): parts merge by `order` (ties: the manifest's order);
  a part with `after: { stage, chapter }` and no `order` is pinned straight after the part that owns that chapter or stage. A part whose stage,
  rival, chapter or beat id is already taken is REFUSED (story_parts.js throws PartError; the rule audit names it), never half merged.
- The Rockets' span, order 30, 7 chapters, every beat SoulGold's own script: 1 Mahogany (Route 43, the toll gate, the Lake of Rage, the red
  Gyarados, Lance, the souvenir shop), 2 the Rocket Hideout (the alarm statues, Lance's heal, the passwords, the rival, Petrel, the Murkrow, the
  door, Ariana's two-on-one with Lance, the three Electrodes, HM Whirlpool), 3 the Mahogany Gym (Pryce, the Glacierbadge, Elm's call), 4 the Radio
  Tower takeover (the fake Director, the Underground, the rival, the warehouse, the real Director's Card Key, Proton, Ariana, Archer, the wing
  choice, the Mega Ring), 5 Route 44, 6 the Ice Path (the friend's battle), 7 Blackthorn (Clair, the Dragon's Den, the Elder's quiz, the
  Risingbadge, Clair's apology). Each chapter ends on the ROM's own var / flag (0x405B, 0x4059, 0x40DE, 0x405F); the next opens only after it.
- **Site choices:** Pryce waits for the hideout chapter (his script writes 0x405B = 15 whatever came before); one stage holds a battle the ROM
  picks between several trainers (`alias`: Pryce's three badge-count versions, the friend as Gold or Crystal); the hideout's B2F is two stages
  (its top and its bottom are joined only through B3F's stairs); a stage's deploy cell (`entryCell`) is chosen where the party can reach every
  foe; the Blackthorn Gym is one floor on the battle grid (`open`: exactly the cells the Gym's own floor-puzzle scripts lay, the test checks it).
  The Lake of Rage (a 46x46 lake, its four trainers on three shores) has 45 turns before TIME UP, not 30 (`turnLimit`): with FACING and HEIGHT
  (`fh`) climbing the shores, the suite's player needed 34-40 turns there (MEASURED, 3 seeds, a L100 team of six; 27 without `fh`).
- **The walker, as the ROM has it:** a closed door with a sign on it whose own script lays that very tile (the Underground's basement door, the
  Basement Key) is a wall until the script has laid it; a cell with a one-way wall behaviour (0x30-0x37, the Radio Tower's shutter) cannot be
  crossed through its blocked edge; `checkpartymove` answers "a Pokemon knows it" when the bag holds the HM and the badge flag is set (the
  whirlpool asks for move 15 after its own Glacierbadge check; the HM is Whirlpool, item 691: **inferred**, the move -> HM pairing is read off the
  scripts). The Elder's quiz is the ROM's five lists; its right rows are the ones its script's branches accept.
- **Not played:** the Elder's optional Dratini gift (its script calls native code 0x0A2380E5 whose inline arguments are not measured); the
  post-game rematches. The wild battles (the red Gyarados, the Electrodes): the catching system takes them as wild battles on the chapter node's
  wild field (`field`); this span's nodes have none, so the ROM script goes on as after a won battle and the red Gyarados joins the run while the
  roster has room (the beat file's `wildJoin`; only a zone whose beat file has that list falls back this way, any other refuses: NO BATTLE HERE).

### Johto's League part (`story.part.johto-league.json`)

- Order 40, after the Rockets' span (`'@prev'` = Blackthorn), 10 chapters, every beat SoulGold's own script on its own map: 1 Elm's Master Ball,
  2 the Dance Theater (Silver thrown out, then the five Kimono Girls, one boss stage per ROM trainerbattle), 3 the Tin Tower (its floors, the
  dance, Ho-Oh; the ROM's own setflag 0x2AF), 4 the Whirl Islands (Lugia, only when the Radio Director's answer, var 0x406F, is 1; optional), 5
  Route 27, 6 Route 26, 7 the Victory Road gate, 8 the rival on Victory Road 3F (his trainer by starter from var 0x4023), 9 the Elite Four (Will,
  Koga, Bruno, Karen, each a boss stage on its own ROM room), 10 Lance and the Hall of Fame's map script run to its end.
- **Site choices:** Route 27's Jose (on a land patch reached only by Surf) is not a stage; Victory Road 1F / 2F are not walked; the legendary
  encounter special 0x158 does nothing (no legendary battle); the credits (special 0x12E) play as "The end credits" says; the callnative before Ho-Oh's cry
  (0xA05BDC1) takes 8 inline bytes (MEASURED: the next command is playmoncry 250). The Kanto post-game is not in this part.

## The end credits (`js/credits.js`, [credits]; Johto; ROM unless marked site choice)

| | | Source |
|---|---|---|
| When | the Hall of Fame's map script (map 21.6, var 0x4082 = 6), after Lance: both of its endings run `special 0x12E; waitstate` (0x3D1239 and 0x3D1282). The special starts the credits; the script waits (`waitstate`) and goes on to `releaseall; end` once they are over, so the champion chapter ends after them, as before | ROM |
| The pages | the ROM's own credits entry table (0x487034: 22 pages of 5 lines, each line `{ u8, bool8 isTitle, u16, text pointer }`, pokeemerald credits.c `CreditsEntry`): the hack's own staff and thanks, a title line in the ROM font's orange, a name in white, an empty line kept. The text is read from the ROM at run time, never written in the site | ROM |
| The songs | MUS-HALL-OF-FAME under the Hall of Fame, MUS-CREDITS under the pages, MUS-END under THE END, each found by its name in the ROM's song table (audio.js `creditsSong`) | ROM |
| The Hall of Fame | the party one by one (at most 6): its ROM front picture slides in on black with its ROM cry, a window with its name, level and place (1/3); then the whole party's icons and the player's name. A goes to the next Pokemon once it has slid in (24 frames); each stays 120 frames, the party 180 | **site choice** (Gold / Silver / Crystal's order; the ROM's own Hall of Fame screen is not run) |
| The roll | each page fades in, stands and fades out (210 frames, 24 of fade each way) on black while a Pokemon of the party walks across under it (Gold and Silver's credits show Pokemon between the pages); B held runs it 4 times as fast | **site choice** |
| The end | "THE END" (site words: the ROM has no such line) fades in, then the party's icons; it ends by itself after 420 frames, or by A / START after 60 | **site choice** |
| Skip | START at any time goes straight to THE END | **site choice** |
| Saves | the credits are not saved: the chapter's flag (2585) is set by the script before them, so a save closed during the credits CONTINUEs with the story played through, the credits not shown again. A settle (a save CONTINUEd past the League, a dry run) does not wait for them | **site choice** |
| Kanto | not yet: Ultra Violet's Hall of Fame script (map 1.80) ends with its own `special 0x110; waitstate` (at 0x162DC7: by its place FireRed's Hall of Fame and credits in one special, **inferred**), which still does nothing; Kanto's credits are a later change | ROM (+ **inferred**) |

## Wild Pokemon in the story overworld (`wild_ow.js`, [ow-wild]; both zones; ROM unless marked site choice)

| | | Source |
|---|---|---|
| Where | a cell whose ROM encounter type is land (tall grass, cave floors) or water. Ultra Violet (FireRed engine): the metatile attribute's encounter-type bits (24-26: 1 land, 2 water). SoulGold (Emerald engine): the cell's metatile behaviour is one of pokeemerald's `TILE_FLAG_HAS_ENCOUNTERS` behaviours (land 0x02 0x03 0x05 0x06 0x08 0x0B 0x24 0x25, water 0x10 0x11 0x12 0x15 0x22 0x2A) -- that list is **from the engine source**, it was not found in this ROM's code; checked against this ROM's maps (Route 29's grass is 0x02, Sprout Tower's floor 0x0B) | ROM (+ engine source) |
| Which Pokemon | the map's own wild header (`story.manifest.json` world.wild): land / water tables, their ROM rate, slots and level ranges. SoulGold's 84-byte header has four time-of-day blocks; the device clock picks morning 4-9 (block 0), day 10-19 (block 1), night 20-3 (block 3) -- those bounds are pokeemerald-expansion's GEN_4 ones, **inferred** for this hack; an empty block uses block 0 | ROM |
| The step rule, Ultra Violet | pokefirered `wild_encounter.c`: after each completed step (no script, no warp), on an encounter cell of a map with that table: the cooldown (minimum steps 8 - rate/10, 0 at rate 80+; under it only 5% of steps pass), a first step onto a new behaviour passes 60% of the time, then `(WildEncounterRandom % 1600) < rate x 16 + buff x 16 / 200` (its own second RNG, ISO_RANDOMIZE2); a failed roll adds the rate to the buff (none under a Repel) | ROM engine |
| The step rule, SoulGold | pokeemerald `wild_encounter.c`: 4 steps of immunity after an encounter, the 60% new-behaviour roll, then `Random() % 2880 < rate x 16` | ROM engine |
| Slot and level | the land odds 20/20/10/10/10/10/5/5/4/4/1/1, water 60/30/5/4/1 by `Random() % 100`; the level `min + Random() % (max - min + 1)` | ROM engine |
| Repel | the BAG's Repel in the overworld turns on `run.repel` (as on the world map: 1 unit per 50 of the item's steps); each unit lasts **50 overworld steps** (**site choice**: the unit is the world map's). While it is on, a wild Pokemon under your first healthy member's level is refused (ROM rule). When the last unit ends the ROM's "...wore off" line shows | ROM rule + **site choice** (the step unit) |
| ENCOUNTERS (OPTIONS) | ROM (the ROM's rate), LESS (half the rate), OFF (none). Stored on the device, not in the save. **Site choice** | **site choice** |
| The start | the ROM's two grey blinks (pokefirered `battle_transition.c` CreateIntroTask: to RGB(11,11,11) and back, twice, 32 frames), then the transition the ROM picks (GetWildBattleTransition): on a cave map (map type underground) CLOCKWISE WIPE / GRID SQUARES, elsewhere SLICE / WHITE BARS, the first when the wild Pokemon is under your lead's level -- drawn by this site after the ROM's names (**site choice**: the ROM's own drawing code is not run), then the ROM front picture on black, its ROM cry, and the ROM line ("Wild X appeared!" in Ultra Violet, "You encountered a wild X!" in SoulGold) in the message box. The wild battle song (SoulGold song 887, as every wild battle here) starts with the blink, as the ROM's does | ROM + **site choice** (the drawing) |
| The battle | A on the line opens the wild battle's DEPLOY, the same wild battle as the world map's (THROW catches, a win's EXP, the recruit offer, flee): the Pokemon met plus extra wild Pokemon drawn from the same ROM table with the same odds, as many as you may deploy (at most 4: the world map's rule). The FIELD is the ROM map you stand on, cut to at most 20 x 15 cells round you; you start on your own cell, the wild Pokemon on a cell you can walk to 4-9 steps away (the one nearest 6, preferring the same kind of cell) -- **site choice** | ROM + **site choice** |
| After | won, lost, fled (Poke Doll) or run from DEPLOY (B): back on the same overworld tile. A loss changes nothing there (as the world map's wild battles) | **site choice** |
| Escape Rope | in the overworld the BAG's Escape Rope works only where the map header allows escaping (FireRed header +0x19 bit 0; the expansion's +0x1A bit 1) and takes you to the escape point: the last tile you stood on outdoors before a warp to a map that is not outdoors (pokefirered UpdateEscapeWarp, **approximated** by that tile) | ROM |
| Not modelled | surfing and fishing (the overworld has no Surf or rods yet: their tables are decoded, never rolled), Rock Smash, abilities, the Cleanse Tag, flutes, a lead's held items | -- |

## Track A: BREAK, fainting modes, the difficulty curve (2026-12-16; rules version 3, features `break` and `curve`: CONTRACT.md "Rule features")

### Break (feature `break`; site choice after Fire Emblem Engage)
| Rule | Value | Source |
|---|---|---|
| When | an attack whose hit on its PRIMARY target deals damage (at least 1 HP) with a move that is super effective on that target | ROM type chart (`typeEffectiveness`, the species' own types) + **site choice** (Engage) |
| Effect | the primary target does not counter that combat (a miss, a neutral or resisted hit, or 0 damage: the counter as before) | **site choice** |
| Spread moves | only the primary target can be broken (it is the only one that counters) | as the counter rule |
| Forecast | `BREAK` (words.js `txBreak`) in red on the defender's side when the chosen move would break on a hit; its counter numbers stay (they happen on a miss) | **site word** |
| Cue | after the hit and the ROM's own super-effective line (battle_text.js 'super'): `BREAK! NO COUNTER.` (`txBreakCue`) | **site words** |
| Foe AI | the counter a breaking attack walks into counts only for its miss chance | **site choice** |
| Old saves | a battle saved by the version-2 build plays without it (its state has no features) | |

### Fainting modes: CLASSIC / CASUAL (fainting.js; site choice after Fire Emblem)
NEW GAME -> (CHOOSE A STARTING ZONE) -> FAINTED POKeMON: CLASSIC / CASUAL -> the starters. The cursor opens on CASUAL.
| Rule | Value | Source |
|---|---|---|
| CLASSIC | a member whose unit is down at the END of a WON story stage leaves the roster for good; the ROM's faint line ("X fainted!") and `IT HAS LEFT THE TEAM FOR GOOD.` are read before the trainers' defeat lines; its held item goes to the bag; its EXP row is not shown; a recruit can take its place (the offer comes after) | ROM line + **site choice** |
| CASUAL | as before: a fainted member is back after the stage with 1 HP | |
| Wild battles | never cost a member, in either mode | **site choice** |
| A lost / retreated stage | changes nothing in either mode (the roster comes back as it went in) | as before |
| Old runs | a run saved before the picker (no `run.faint`) is CASUAL | |

### Difficulty curve (feature `curve`, curve.js; site choices)
Measured with the scripted player (tools/pokemonTactics_play.mjs) through the whole Johto campaign. Before the curve (prod `0d956da1`, no healing,
the campaign test): every run cleared 1/6 (Route 30 lost on all 8 tries); one Cyndaquil run also lost Cherrygrove. Each stage was then measured alone
(tools: the scripted player on the stage, 3 starters x 4 seeds, the roster a run actually has there), and with the curve the whole campaign was played
by tools/pokemonTactics_difficulty_test.mjs with a Center visit before each try (up to 4 tries a stage): seed 1 cleared 5/6, 5/6, 3/6 (Chikorita,
Cyndaquil, Totodile), seed 2 cleared 5/6 for all three. Every run lost the Violet Gym; the Totodile run on seed 1 ran out of time on Sprout Tower 2F
(the scripted player does not seek out foes that hold their zone).
What a run has: ONE Pokemon at Route 30 (the rival's party is all starter family: no recruit from Cherrygrove), recruits at their trainers' levels.
Since save schema 8 (the story track) the friend's battle at New Bark (Marill L4, no curve patch) comes before Cherrygrove, and the recruit rule
offers the friend's Marill after it, so a run may reach Route 30 with TWO Pokemon; the counts above (x/6) were measured before that stage existed.
Fire Emblem's early chapters (the research in the track brief) are won by a careful player with every unit alive: few enemies per player unit, enemies a
level or two below the lord. The ROM itself makes the player fight Route 30's trainers one at a time.
| Stage | ROM | Curve | Why (measured) |
|---|---|---|---|
| Cherrygrove (the rival) | the rival's starter L5 vs yours L5, type advantage to the rival | `levels [4,4]` | Cyndaquil lost 4/4 seeds to Totodile L5; 12/12 at L4 |
| Route 30 | 4 foes (foeCap 4), L2-5 | `foeCap 3`, `levels [4,4]`, the second trainer `hold` | a lone starter: 11/12 (Cyndaquil 3/4), 13-18 turns: winnable, not trivial |
| Sprout Tower 2F | L5-7 | `levels [5,6]` | 9/12 -> 11/12 for a three-Pokemon roster (L8/5/6) |
| Sprout Tower 3F | L8-10 (Li L10) | `levels [7,9]` (Li L9) | 2/12 -> 9/12 for the roster a run has there (L10/5/6/6); `foeCap` cannot be used (it would cut the boss) |
| Route 31, Violet Gym | ROM | unchanged | the gym is the act's test: 0/12 for the L13/6/6/6/9 roster (a player levels up first: stages can be replayed for EXP, wild battles) |

**Under the rules feature `act`** (act-then-move, counters, follow-ups; a curve patch's `act` overrides apply only to a battle whose feature list holds
`act`, so a battle saved before keeps the patch it was played with). Measured when the act rules met the curve (the v1 merge, seed 1, the difficulty
test): with the patches above, Chikorita and Totodile lost Route 30 on all 4 tries (cleared 1/6); foes at L3-4, L3, `foeCap 2` or both trainers `hold`
still lost 4/4. The `act` overrides: Route 30 `levels [2,3]` (the ROM's own low end; won by all three starters in 12-18 turns) and Route 31 `levels [2,3]` for
its trainer, its two wild Pokemon kept (at ROM levels, SURVIVE 6: Totodile L6 + its L3 recruit fell on turn 6, 4/4). With both: seed 1 cleared 3/6, 5/6,
4/6 (Totodile lost Route 31 once, then won).

Kanto (Ultra Violet), zone `kanto-uv`: the story track moved the Route 22 rival from after Brock to right after the lab (the old man's chapter
requires it), where a run has ONE Pokemon, its starter at about L6. Measured with the story driver (tools/pokemonTactics_story_walk.mjs, the
chapter walked and the battle fought once, no retry), 3 starters x seeds 1-4: at the ROM's L9 0/12, at L5 0/12 (Pidgey's Sand-Attack, learned at
L5, walls a lone starter), at L4 11/12; tools/pokemonTactics_difficulty_test.mjs replays it.
| Stage | ROM | Curve | Why (measured) |
|---|---|---|---|
| Route 22 (the rival) | Pidgey L9 + the rival's starter L9 vs your starter ~L6 alone | `levels [4,4]` | 0/12 -> 11/12 first tries |
| Route 22 under `act` (the v1 merge) | the same, the rival CHARGING (`ai`) | `act: levels [2,2]` | `levels [4,4]` under `act`: 4/12; L3: 6/12; L2: 10/12 (Bulbasaur lost seeds 1 and 3) |
| Route 22 under the v1.1.0 rules (the merge) | the same, with `ballblock`, `carry`, `genes`, `held`, `meet`, `rout`, `sexp`, `struggle`, `win` | `act: levels [1,1]` | L2: 9/12 (Bulbasaur won seed 2 only: a foe left on 1 HP retreats out of reach until TIME UP); L1: 12/12 |

The Route 22 patch is new in v1.1.0, behind its own rule feature `curve2` (curve.js `since`): a battle whose feature list lacks `curve2` (every battle saved by v1.0.6 or before, where the Route 22 rival came after Brock) keeps the ROM's levels it was played with, so its command log replays.

## Track B: preparations, promotion, supports (site choices unless marked ROM)

### Preparations (before a story battle)

A story battle's deploy screen is Fire Emblem's PREPARATIONS: the members to deploy (the grid, as before), and beside BEGIN two chips, **MAP** (R / L)
and **ITEMS** (X / SELECT). MAP shows the stage exactly as BEGIN will start it: the battle record is built the same way and on the seed BEGIN will draw,
so every unit stands on the cell it will begin on (the test checks the two are equal). On the MAP the cursor moves, the unit window reads any unit, A on
a foe (or X on anything) opens its STATUS screen, SELECT shows the danger zone; A on one of your units and A on another swaps their starting places
(the deploy order: sim.js places your units on the deploy tiles in slot order, so slot k keeps its tile and the members change places). START or FIGHT
begins the battle, B (or BACK) returns to the grid. Changing who is deployed on the grid resets the formation to roster order. ITEMS is the BAG
(equip / take / use), and B returns to PREPARATIONS. A wild battle keeps the plain deploy screen.

### Promotion (evolution)

Levelling no longer evolves a member on its own: the EXP screen only shows LV UP with the level-up fanfare, and its NEXT reads EVOLVE when an offer
follows; the evolution scene, the evolution song and the evolved fanfare happen on the PROMOTION screen alone. After a won battle, every member that levelled up and meets a ROM evolution (the species' own
evolution list in the ROM) under the rule below is OFFERED it, after the items and the support rank-ups, in a PROMOTION scene: CHOOSE A FORM when more
than one form is offered (Tyrogue, Eevee, Slowpoke holding its item at 37, Gloom with both stones in the bag ...; B or CANCEL: no
evolution), then the evolution scene: the ROM's line "What? ... is evolving!" (ROM), the old form's ROM cry, the ROM's evolution song (377), the ROM front
sprite fading to white and the two forms flashing back and forth, slow then fast, the new form coming out of the white, its ROM cry, the ROM's
"Congratulations! Your ... evolved into ...!" and the ROM's evolved fanfare (950). **B during the flashing stops it** with the ROM's "Huh? ... stopped
evolving!" and the member stays as it was (as in the ROM). A or START skips the flashing to the end (the site's SKIP).

Which evolution is offered when (promote.js; SoulGold method numbers, the Kanto zone's FireRed methods mapped the same way):
- **LEVEL** (a level-up evolution with a level): at every level-up at or above that level. Its other ROM conditions (Tyrogue's Attack vs Defense,
  gender ...) are not checked: every form the level allows is offered and the player chooses.
- **FRIEND** (a level-up evolution with no level: friendship, time of day, a known move, a place, beauty): at every level-up at or above **level 20**. (v1.1.25, "Friendship") One that asks for friendship (SoulGold's condition [3, 160]; FireRed's 220) is offered at a level-up once the member's own friendship reaches that number, at any level, and never before. (v1.1.28, "Day and night") In Johto, one that asks for a time of day (SoulGold's condition [1, t] / [2, t]: Espeon by day, Umbreon at night) is offered only at that time, by the device's clock; this holds for a level, item or held-item evolution with such a condition too.
  A held-item condition in the ROM entry is kept (the member must hold that item, which is used up).
- **TRADE**: with a held item in the ROM entry, at a level-up while holding it (the item is used up); without one, at every level-up at or above
  **level 36** (there is no second player to trade with).
- **ITEM** (the stones): using the item on the member from the BAG opens the scene (the item is used up only if the evolution completes); at a level-up
  an item evolution whose item the bag holds is offered too.
- A cancelled level / friend / trade evolution is offered again at the member's next level-up (the ROM's rule).

### Supports

Two party members build **support points** in the run (per pair; kept in the save as `run.sup`, the party SWAP moves them with the members). Each
damaging hit a member makes (not a counter, not a miss) with a partner standing next to it (4-neighbour) gives that pair 1 point, at most **4 per
pair per battle**, only in a won battle. **C at 5 points, B at 15, A at 30.** After the battle a SUPPORTS screen names every pair whose rank went up.
**The bonus:** while a ranked partner stands within **3 tiles** (Manhattan), the unit gets **+5 HIT and +5 AVO (C), +10 (B), +15 (A)** per partner,
at most **+20** in all. The forecast shows each side's SUP+n in orange on its HIT row, after any terrain mark, or beside its HP when the HIT row has no room left before the HIT label (the bonus is already in its HIT and in the other side's HIT). The member card
has a SUPPORT chip (X): every partner with points, its rank and the points to the next rank. The ranks a battle begins with are written onto its
deployed members, so a saved battle replays with the ranks it began with. VERSUS teams have no supports.
## Track C: map systems -- reinforcements and fog of war (site choices; rule feature `mapx`)

### Reinforcements (`waves.js`, `mapx_stage.js`)
- A story stage may list waves (`story.manifest.json` `reinforce: [{ turn, warp | at, wild | trainer }]`). A wave with `turn: N` appears **at the
  start of the enemy phase of turn N**, on the stage map's ROM warp `warp` (its index in the map's warp events) or map cell `at: [x, y]`; each unit
  takes the free cell nearest that anchor it can stand on (BFS, the anchor first). A unit with no free cell is dropped.
- Arrivals **have acted** that enemy phase (they show up; they move from the next one). Reinforcements CHARGE (they are `extra` units).
- `wild: n` = n wild Pokemon from the ROM land table of the stage's node, drawn on a fixed seed of the stage id and wave index (the same stage always
  sends the same ones). `trainer: k` = the stage's own ROM trainer k (its ROM party) is not on the map at the start and reads no intro; it walks in
  with the wave. The boss trainer can never be a wave.
- **Telegraph (Fire Emblem):** the player phases of turns N-1 and N show a blinking red frame on the wave cell with the ROM's "!" emote over it;
  the player phase of turn N opens with REINFORCEMENTS INCOMING / TURN N; the STATUS panel shows REINFORCEMENTS TURN N; the stage opens with a
  banner naming the first wave's turn. The arrival: REINFORCEMENTS!, the camera on each cell, the unit blinking in.
- A **rout is not won while a wave is still to come** (`sim.js`: side 1 counts its pending units). Boss / seize / survive / defend are unchanged.
- Placed (owner's brief: 1-2 later Johto stages and the Kanto gym approach): **Sprout Tower 3F** turn 3, 2 wild from the tower's ROM table at the
  ladder (warp 1); **Violet Gym** turn 3, the first ROM trainer (Bird Keeper) at the door (warp 0) -- a pincer from behind; **Cerulean Gym** (Ultra
  Violet) turn 3, the first ROM trainer at the door (warp 2).

### Fog of war (`fog.js`)
- Optional per stage (`fog: { sight }`). A unit of yours sees every cell within `sight` steps (Manhattan; walls do not block sight). Default sight 3;
  **the dark stages use 2**. Bonus (`unit.eye`): **+1 for a Dark or Ghost type** (they see in the dark), **+1 for base Speed >= 100** (a quick scout).
- A foe on a cell no unit of yours sees is **not drawn**, not in the danger zone, not in the initiative strip, not in the STATUS list or the FOE
  count, and its cell shows no unit window. Unseen cells are drawn under the GBA's BLDY (EVY 9) over the map's top layer. A reinforcement is shown
  while it arrives, then the dark takes it.
- **Ambush:** your units' reach walks as if the foes you cannot see were not there; a walk whose path runs into a foe stops on the last free cell
  before it, the unit bumps toward it with the ROM "!" (AMBUSH!). The unit may still act (FIGHT / WAIT); its move cannot be taken back (B / CANCEL
  refused: `already-moved`).
- The enemy AI is not fogged (it sees every cell, as Fire Emblem's does).
- Placed: **Sprout Tower 2F and 3F** (the tower is dark) and **Mt. Moon 1F** (Ultra Violet), sight 2.

### Saves and versus
- A battle's save records `genre.ft`, the rule features it plays (one list for every track: `break`, `charge`, `curve`, `fh`, `mapx`, `rescue`, `sup`). A save with no
  `ft` (made before these features) resumes **without fog and without waves** (its old unit list). The versus hello and the saved match carry
  `feat` (the feature key); peers whose features differ refuse each other (as different `sim` versions do).

## Track D: FACING and HEIGHT, Final Fantasy Tactics' (site choices adapted from FFT; rule feature `fh`, `facing.js`)

What FFT does, from the research this track was given: a unit's evasion counts fully only against attacks from its FRONT; from the side part of it
is gone and from the BACK none of it works (a War of the Lions walkthrough: class evade is "effective only against attacks from the FRONT", shield
evade works "from the front and side" but "NOT from the back"; a forum post disagrees about the shield from behind, so the exact FFT table is
unresolved). FFT's own height numbers were NOT verified by that research, so every number below is this site's, chosen for Pokemon accuracy.

### Facing
- Every unit has a face: down, up, left or right. Its ROM overworld sprite looks that way on the map.
- A battle starts with every unit looking at the nearest unit of the other side. A walk leaves it facing along its last step (a cancelled walk puts
  the face back). An attack turns the attacker toward its target before it strikes. A unit that counters turns toward its attacker. An item does not
  turn it.
- **WAIT opens the facing select** (FFT's; its hint names the input that opened it: ARROWS TO TURN from the keys, TAP OR CLICK TO TURN from a tap or
  a click): the unit turns with the arrows or with a tap on any cell (it looks toward the tap), the ROM cursor sits on
  the cell it faces and the cell behind it blinks dark (where a back attack would come from). A, the WAIT chip, or a tap on the unit itself ends its
  turn facing that way; B or the BACK chip returns to the action menu. The foes' AI ends each WAIT facing the nearest unit of yours.
- Where the attacker stands, seen from the defender: FRONT when it is more ahead than aside, BACK when more behind than aside, else SIDE (an exact
  diagonal is the side).

| From the | HIT | Defender's terrain AVO | Critical-hit stage |
|---|---|---|---|
| front | - | counts | - |
| side | +10 | counts | - |
| back | +20 | does not count | +1 |

A move that cannot miss still cannot miss (HIT stays 100); its back attack still gets the crit stage. The forecast marks the bonus beside the
attacker's CRIT (`BACK+20`, `SIDE+10`). The attacker turns to its target before it strikes, so a counter from straight ahead comes at its
front; from an exact diagonal (a range-2 move) its turned face leaves the counter at its side, and the counter gets `SIDE+10` (the forecast shows it).
Combined with BREAK: a super-effective hit from behind leaves the target unable to counter and still looking away, so a second unit gets the back too.

### Height
The ROM's own elevation of each metatile (0..15) is the height; 0 and 15 are the ROM's "any level" (stairs, ramps) and never count as higher or
lower. Water is height 1, low ground.
- **High ground.** An attacker standing higher than its target: +10 HIT and +10 % damage (floored, at least 1), marked `HI+10%` beside the attacker's
  DMG. (A defender standing higher already gets DEF 10 / AVO 10: "Terrain bonuses".)
- **Reach.** A ranged (non-contact) move from higher ground reaches 1 tile farther (1-3); aimed at a cell 2 or more levels above the user it reaches
  only 1. A contact move cannot reach a cell 2 or more levels above or below the user, unless the user is a Flying type.
- **Climbing.** Each level climbed costs 1 more movement: the unit carries the last real height it stood on across "any level" cells, so stairs
  from 3 up to 4 cost the steps plus 1. Going down costs nothing extra. Flying units climb for free; a unit coming out of water climbs for free.
- The terrain window shows the cell's height (`3h`, `-h` for "any level").
- The enemy AI scores every stop with the same forecast (so it prefers a back, a side and high ground), walks with the same climbing costs and aims
  with the same reach.

### Saves and versus
`fh` is one name in the rule feature list (CONTRACT.md "Rule features"). A battle saved without it resumes with no faces, no height bonus, no climb
cost and the old reach, byte-identical. A VERSUS peer without `fh` is refused (its feature key differs).
## Charge time and rescue (rule features `charge` and `rescue`; CONTRACT.md "Charge time and rescue")

### Charge time (Final Fantasy Tactics; the moves and their reach are the ROM's)
- **Which moves** (charge.js, from each ROM's own move records, keyed by ROM move ids): the two-turn moves charge -- Razor Wind, Solar Beam,
  Skull Bash, Sky Attack (SoulGold effect kinds `twoturn` / `solarbeam`; Ultra Violet's FireRed effect ids 39 / 151 / 145 / 75). Fly and Bounce
  put the user **in the air**, Dig **underground**, Dive **underwater** (the semi-invulnerable effect; which state is the move id, as
  `battle_script_commands.c:8618-8650` sets it). The recharge moves (Hyper Beam, Blast Burn, Hydro Cannon, Frenzy Plant, Giga Impact: SoulGold's
  ADDITIONAL `recharge`; UV's effect 80) make the user **skip its next turn**.
- **Declaring**: FIGHT, the move, the target cell, as for any move; the forecast says **STRIKES NEXT TURN**. The move's PP is spent now (the ROM
  spends PP on the first turn; the release spends none), no random draw happens, the unit's turn ends, and the ROM's first-turn line is read
  ("Noctowl became cloaked in a harsh light!", "flew up high!", "burrowed its way under the ground!" ...). Skull Bash raises the user's Defense now.
- **The telegraph**: the aimed cells (the move's own area) are shaded on the map and framed, blinking -- orange for yours, red for a foe's -- and
  the CHARGE strip at the top lists every charging Pokemon (its ROM icon and the ROM name of its move). In the enemy phase the initiative strip
  (the foes' turn list) ends with your charges, each underlined orange: FFT's turn list shows a charge as a turn of its own.
- **The release**: at the start of the unit's next phase (after status upkeep), the move strikes **whoever stands in the aimed cells then** --
  FFT's panel target: a target that walked out is missed ("used X!", then the ROM's miss line). That is the unit's whole turn. A unit stopped by
  its status at that moment (asleep, frozen, fully paralysed) **loses** the charge. A charging unit never counters, a declared charge draws
  no counter, and a two-turn or recharge move is never used AS a counter (the ROM cannot fire it at once); the forecast shows `--` there.
- **Semi-invulnerable** (in the air / underground / underwater, from the declare to the release): moves cannot reach it -- they miss with the
  ROM's "avoided the attack!" and no draw -- except the ones the ROM lets through, with the ROM's factor:
  - **Kanto (Ultra Violet, the FireRed engine; pret/pokefirered `data/battle_scripts_1.s`)**: in the air Gust x2 (1888-1891), Twister x2
    (1822-1825), Thunder x1 (1916-1918), Sky Uppercut x1 (2704-2705); underground Earthquake x2 (1830-1843) and Magnitude x2 (1679-1687);
    underwater Surf x2 (239-243) and Whirlpool x2 (829-833). Fissure does **not** reach Dig there (`battle_script_commands.c:1024`).
  - **Johto (the SoulGold hack's engine)**: the moves whose ROM flags byte marks them as hitting that state, doubled where the engine doubles
    them -- the same list, plus the hack's later moves (Smack Down, Hurricane, Thousand Arrows in the air) and **Fissure x1 underground**.
  - A unit in the air is drawn a little high; one underground or underwater is not drawn (its cell is marked). The forecast on such a target says
    **CAN HIT** <its move> **x2** (or x1) with the multiplied damage, or **OUT OF REACH** <its move> with HIT 0. The danger zone leaves out your
    semi-invulnerable unit unless a foe can reach it this phase (then the factor is shown over it), and holds the foes' telegraphed cells.
- **The enemy**: it does not swing at a Pokemon it cannot reach, expects no counter from a charging Pokemon and half the HIT from a carrier, steps out of (never into) your telegraphed cells, prices a charge at half its
  damage (the target may walk away) and a recharge move at two thirds.

### Rescue (Fire Emblem's Rescue / Drop; weights are the ROMs' Pokedex weights)
- **RESCUE** (the action menu, after FIGHT): pick up an adjacent ally that **weighs less** than the unit (the ROM Pokedex weight stands in for
  FE's Con / Aid). The carried Pokemon leaves the map: it cannot be targeted and cannot act. The carrier's turn ends.
- **The carrier** has its **Speed and HIT halved** (FE halves the rescuer's Skl and Spd; Skl is FE's hit stat), MOV unchanged.
- **DROP** (a later turn): set the carried Pokemon on a free cell beside the carrier (one it can stand on). It counts as having acted that turn
  and acts again on the next. With facing on it faces the way it was set down (away from the carrier).
- RESCUE and DROP cross only a **legal step**: the carrier could step onto the ally's cell, and the carried Pokemon could step from the carrier's
  cell onto the drop cell (no wall, no height a walker cannot climb).
- With facing on, RESCUE and DROP end the turn with **the facing select** (as WAIT does; its chip says RESCUE / DROP, B returns to the action menu).
- **A carrier that faints, however it faints** (a hit, poison, burn, recoil, a confused self-hit, an item), sets its load down where it fell; on a
  cell the carried Pokemon cannot stand on (water, for one that cannot swim), on the **nearest free cell it can stand on** (Manhattan distance, then
  the lower cell), as Fire Emblem puts a rescued unit on the nearest tile it may occupy.
- **Supports**: a carried Pokemon stands beside no one; a dropped one stands where it was set down (`support.js pointsOf` follows `rescue` and
  `unload`).
- The move list says when a move charges: **STRIKES NEXT TURN** (or **THEN RECHARGES**) under its range, as FFT lists charge time with the ability.

### Saves and versus
- `charge` and `rescue` are names in the one feature list. A battle saved before them resumes under its own rules: the two-turn moves stay
  greyed and there is no RESCUE. Versus peers whose feature lists differ refuse each other, and the notice says OTHER GAME VERSION / RELOAD BOTH
  PAGES (not TEAM REFUSED, which is kept for a team that breaks the rules); a peer on another ROM gets OTHER ROM.

## Ported from tfix-5 (rule features `struggle`, `held`, `carry`, `genes`, `sexp`; 2026-12-16)
tfix-5 fixed audit findings on a branch that also built a second economy (its own mart, capture and dex modules, BALL, starting money). That
economy is **not** ported: v1's catch (`catch`) and Mart (`items3`, [mart]) are the only economy, and a won trainer stage still pays its prize
on every win (v1's rule). Everything else is ported onto v1's code, each new rule behind a rule feature in the ONE list (`rules_features.js`),
so a battle saved before them resumes under its own rules. Save schema **8**: the new member fields are optional, checked when present
(`progress.js okGenes`); a schema-7 save (and an older one, through 7) is migrated on load (`progress.js migrateGenes`: nothing to change, its members
have none of the new fields and play as they did).

| Rule | What | Source |
|---|---|---|
| Struggle (`struggle`, F22) | see "Fighting" PP above: the ROM move named Struggle (`combat.struggleId`), the ROM's line before it, 1/4 max-HP recoil, no PP | ROM move + engine rule |
| More held items (`held`, F120) | **Bright Powder / Lax Incense** (hold effect 22): a move aimed at its holder hits x3686/4096 as often (the engine's own `evade` value, `combat.js hitPctOf`); **King's Rock** (30): a damaging hit (not a counter, not a move that can flinch by itself) that dealt damage makes the foe flinch 1 time in 10 (one RNG draw, made only when the attacker holds it); **White Herb** (23): after an exchange, a holder with a lowered stat returns each lowered stat to 0, the herb is used up, the ROM's line says so. Off the grid: Exp. Share, Lucky Egg (EXP above), Everstone (no evolution). None of the six is in `GRID_HOLD` (nothing is handed to the engine), so a battle without the feature is byte-identical; all six can be equipped from the BAG | ROM hold effects + engine values + **site choice** |
| Carried PP and status (`carry`, F22) | after a won battle each deployed member keeps its unit's moves as its own list, the PP left on each, and its status (a fainted one: none); a Center and HOME restore them. **Badly poisoned leaves the battle as regular poison** and its counter does not carry (the Gen III / IV rule as the mainline games play it -- **inferred**, the ROM's code was not read for it); a sleep keeps the turns it has left. The INFO card shows the PP the member carries, and the INFO card and PARTY show a carried status with the ROM's own status icon | **site choice** + series rule |
| Genes (`genes`, F20 / F121) | a new run's starter, a story gift, a recruit and a catch roll IVs 0..31, nature 0..24, gender (the ROM gender ratio: 255 genderless, 254 female, 0 male, else female when a 0..255 draw is under it) and ability slot (0, or 0 / 1 when the species has a second ROM ability), a deterministic draw on the run / battle seed (`progress.js rollMember`); the summary shows the member's own ability and nature. EVs: each foe knocked out (not caught) adds its species' ROM EV yield to each member that FOUGHT it (the participants of the EXP split: `progress.js foughtBy`) and earned EXP in the stage, and under `held` to an Exp. Share holder; capped 255 a stat / 510 in all (the Gen III-V caps: **inferred**, the ROM's code was not read for them) | ROM tables + **site choice** |
| Stage EXP (`sexp`) | `progress.js stageExp`: the knock-out split ("EXP") plus ACTION EXP (a unit's first action of a phase that strikes at a foe, hit or miss -- a counter is not an action -- or uses an item on an ally pays a tenth of that foe's pool, or of the stage's average pool, at least 1), every payment scaled by the Gen V level factor ((2 Lf + 10) / (Lf + Lu + 10))^2.5 -- applied to the **Gen IV pool** of "EXP" (base EXP x level / 7, x1.5 for a trainer), not Gen V's base x level / 5, so this is a mix of the two formulas, not the Gen V formula -- nothing for a unit down at the end (its share goes to the others), Exp. Share / Lucky Egg under `held`. On the EXP screen the action and Exp. Share EXP count in ASSISTS / ASSIST EXP, so KO EXP + ASSIST EXP is still the row's EXP | Gen IV pool x Gen V level factor + **site choice** (Fire Emblem's action EXP) |
| The learn prompt (ROM text) | a member with its own list of four reaching a ROM level-up move: "X wants to learn the move M." / "However, X already knows four moves." / "Should another move be forgotten and replaced with M?", the last line asked over a NO / YES window (NO first; NO or B: "X did not learn M."), on YES "Which move should be forgotten?" over its four moves (each with the PP it has now) and the new one (NEW); A on one of the four: the ROM's forgot / learned lines; A on NEW or B: "X did not learn M." A tap on a row only moves the cursor to it, a tap on the row under the cursor picks it (the Move Reminder's move list too). Every line is SoulGold's own (`romlines.js`: 0x4437d3, 0x4437ab, 0x443773, 0x443717, 0x3bf4dc, each verified by its words, searched for if moved). A reload on the prompt resumes it (the save's after record, scene `learn`). (tfix-5 read the ROM learnset as objects; it is [move, level] pairs, so its prompt and Reminder were always empty -- fixed here and tested non-empty) | ROM text + **site choice** |
| Move Reminder | a Center's MOVE REMINDER: a member, then a ROM level-up move at or below its level that it does not know; a free slot learns it with the ROM's learned line, a full list opens the learn prompt | ROM learnset + **site choice** |
| Badges (F19 / F59) | the TRAINER card shows STORY a/b, **BADGES n** (the run's cleared gym-leader stages: `mart.js badgesOf`, MART_ROM badgeStages) and WON a LOST b on one row. The ROM's badge pictures are not drawn (not decoded yet) | **site choice** |
| Time of day (F23 / F67) | tfix-5's reading of the ROM (2026-12-16; carried over as written, not re-read for this port): the wild table's 84-byte record is the map id and four 20-byte blocks; 127 of its 138 maps fill only block 0. 11 maps also fill block 3 (taken to be night by the pokeemerald-expansion order morning / day / evening / night: **inferred**, the ROM's code was not read), and only 2 of those differ from block 0 (map 0.18: Houndour for Growlithe; map 24.1: Wobbuffet for Ursaring). None of the world map's wild nodes is one of the 11, so block 0 is the table every wild battle here would read at any hour: no clock is played | ROM (read) + **inferred** |
| Saves and versus | `struggle`, `held`, `carry`, `genes`, `sexp` are names in the one feature list: a battle saved before them resumes under its own list (none of the five), and versus peers whose lists differ refuse each other (OTHER GAME VERSION) | **site choice** |

## The Teachy TV and HOW TO PLAY (2026-12-16; owner: "was hard to find the teachy tv, and the directions were not in there")

Where the directions are. None of this changes play: no rule feature, no save schema (the hints already shown are the browser's, `localStorage`
`tactics.tips.v1`).

| | Rule | Source |
|---|---|---|
| The gift | the old man in Viridian (Kanto) gives the TEACHY TV; the run's bag holds it as the kit item with its ROM name (Teachy TV, pocket 7: Key Items) | ROM script |
| The item-get line | the std script's `checkitemtype` now answers the item's ROM pocket (byte +26 of the 44-byte item record; 2 = KEY ITEMS), so the line reads "PLAYER put the TEACHY TV in the KEY ITEMS POCKET." (it said ITEMS POCKET: the command answered 1 for every item) | ROM (record layout **inferred** from pokefirered; checked on this ROM by the test) |
| The BAG | the TEACHY TV is listed with its ROM icon, name and description, not greyed; its side panel says USE and the ROM pocket name (SoulGold's pocket-name table `0xF445C0`: Items .. Key Items; shown for every item) | ROM names, **site** placement |
| Where it is used | A on it in the BAG, then Use (from the world map: R / Select / X, or the node menu's BAG; from the story overworld: START, BAG); the world map's node menu also has a row with its ROM item name, beside PARTY and BAG | **site choice** |
| The overworld START menu | CHRONICLE, PARTY, **BAG**, SAVE, WORLD MAP, TITLE (+ HOW TO PLAY when the run has no TEACHY TV) | **site choice** (BAG is the same row the overworld track adds) |
| HOW TO PLAY | a run with no TEACHY TV (Johto always: SoulGold has none; Kanto before the old man) gets a HOW TO PLAY row instead, in the node menu and the overworld START menu: the site programs alone, on the campaign background with the ROM message box | **site choice** |
| The TV screen | the ROM's own Teachy TV picture (Ultra Violet: tiles `0xE86240`, frame map `0xE86BE8`, screen map `0xE86D6C`, palettes `0xE86F98`, all LZ77, decoded at run time); the list in the ROM window ring on its screen, the ROM programs' lines in its dark message box | ROM |
| The list | the ROM's own short list (`0x479340`): Teach me how to battle. / What are status problems? / What are type matchups? / I want to catch POKeMON., then a SITE GUIDE heading, the six site programs, then the ROM's CANCEL. The full list's other two programs (TMs, registering an item: `0x479308`) are left out (site choice: the short list's four are the ones this game's rules touch) | ROM + **site** |
| A ROM program | its ROM text in order (the greeting, the program's intro, the POKe DUDE's lines -- the ROM lists a group's first line twice; it is shown once --, the outro), two lines a screen | ROM |
| The scripted demo battles | **not reproduced**: the ROM programs' POKe DUDE battles (the scripted fight, the status and type examples, the catch) are not played; their lines are shown as text. The site's HOW TO CATCH shows this game's own THROW menu, ball list and aim instead | **site choice** |
| The site programs | HOW TO CATCH, WHERE WILD POKeMON ARE, BATTLE BASICS, ITEMS & MART, RESCUE, CHARGE MOVES: this site's words (`js/words.js` `GUIDE_TEXT`), never in a ROM character's mouth; every page carries SITE GUIDE n/m, the list says NOT IN THE GAME: THIS SITE'S RULES on them. At most 5 lines of at most 192 px a page, in the ROM font | **site** |
| HOW TO CATCH's demo pages | three real frames of a wild battle of the run's own zone (the first route with a wild table; the run's lead against that table's first Pokemon, the run's first ball), driven through the stage model's own input and drawn by its own screen: the action menu on THROW, the ball list, the aim with CATCH % | game's renderer |
| Input | A, RIGHT, DOWN or a tap: the next page (after the last, the list again on the same row); LEFT / UP: the page before; B: the list; B on the list (or CANCEL / BACK): closed, back where it was opened | **site choice** |
| THE HINT | the first time a zone's run has Poke Balls (bought, given by a script, any press or tick that takes the bag's balls from none to some), at the next quiet moment (the world map with nothing open, or the idle overworld) one line, marked as the site's: SITE TIP: TEACHY TV: HOW TO CATCH (SITE TIP: HOW TO PLAY: HOW TO CATCH with no TV: Johto, or Kanto when Oak's Poke Balls come before the old man's gift). Once per zone per browser | **site choice** |

Test: `node tools/pokemonTactics_teachy_test.mjs` (`TACTICS_BROWSER=1` adds the page, phone and desktop).

## The Pokedex (2026-12-18, v1.1.18; owner: "why the fuck are you skipping all the good menus and options and accessibilities that the roms have?")

No rule of play changes and no save schema changes: the Pokedex reads the run's own seen / caught record (`run.dex`, pc.js `dexOf`).

| | Rule | Source |
|---|---|---|
| Where it is | a POKeDEX row in the world map's node menu (beside the TEACHY TV / HOW TO PLAY row) and in the overworld START menu (after TITLE); B closes it back on that row | **site choice** (the games put it first on START) |
| The list | one row per National number from the first seen to the highest seen; an unseen number between shows dashes; a caught one a small ROM Poke Ball; the cursor opens on the first Pokemon seen | FireRed / Gold layout |
| The orders | SELECT (or X, or a tap on the heading) steps NUMERICAL, A TO Z, TYPE, HEAVIEST, LIGHTEST, TALLEST, SMALLEST; TYPE holds the seen Pokemon of one type (L / R steps the types seen, in the ROM's type order, its ROM badge shown); the four size orders hold caught Pokemon only (a size is known once caught) | the games' search orders |
| An entry | the ROM front sprite, the cry (the ROM's), No. and name, the category (SoulGold: the species record's category, "Mouse Pokemon"; FireRed / Ultra Violet: `gPokedexEntries` `0x44E850`, 0x24 bytes a number, "MOUSE POKeMON"), HT in feet and inches, WT in pounds (from decimetres and hectograms, as the American games show them), the type badges and the ROM's Pokedex text; a Pokemon only seen shows ??'??" and ????.? lbs. and no text | ROM |
| AREA | RIGHT / LEFT on an entry: the zone's own map picture, the nodes whose wild tables hold the species ringed and blinking, FOUND IN n PLACES (or AREA UNKNOWN) | **site choice** (the games' area map, on this game's world map) |
| Input | UP / DOWN a row (on an entry: the next seen Pokemon), LEFT / RIGHT a page of 7, A open / cry, B back; every row, heading, picture and tab can be tapped | **site choice** |

Test: `node tools/pokemonTactics_dex_test.mjs`.

## The trainer card (2026-12-18, v1.1.22; owner: "get to fucking work there is so fucking much to add")

No rule of play changes and no save schema changes: the card reads the run (money, `run.dex`, time, stages cleared) and the trainer (`c.me`).

| | Rule | Source |
|---|---|---|
| Where it is | a TRAINER CARD row in the world map's node menu (after POKeDEX) and in the overworld START menu (after POKeDEX); A, B, START, SELECT or a tap close it back on that row | **site choice** (the games put it under the player's name on START) |
| The lines | the trainer's name, money (the ROM's money string), POKeDEX n (caught), TIME, STORY a/b, WON a LOST b; the trainer's front picture (the walker when none is chosen) | Gold / FireRed card, with this game's story and record |
| The badges | the zone's eight Gym badges, in order, from the ROM: SoulGold Johto badges (picture `0x13BBFA0`, palette `0x13BBCA8`, smol); Ultra Violet Kanto badges (picture `0x3CD5E8`, palette `0x3CD2E0`, LZ77; FireRed's stamped grey). A badge is earned when its leader's stage is won (mart.js `MART_ROM` badgeStages) | ROM |
| A badge not earned | its picture's outline, dimmed | **site choice** (the games leave the slot empty) |

Test: `node tools/pokemonTactics_card_test.mjs`.

## The PC (2026-12-18, v1.1.23; owner: "why the fuck are you skipping all the good menus and options and accessibilities that the roms have?")

No rule of play changes and no save schema changes: `run.box` keeps every stored Pokemon (at most BOX_MAX = 420), each now with optional
`bx` / `slot` (its box and place), and the optional `run.boxes` = { cur, names[14], walls[14] } (progress.js checks them; a save without them
reads as the games' new PC). `js/storage.js` (the boxes), `js/pcbox.js` (the screen's state machine), `js/pcbox_rom.js` (the ROM pieces),
`js/pcbox_screen.js` (the drawing).

| | Rule | Source |
|---|---|---|
| Where it is | the PC row (the ROM's "Move Pokemon") in a Pokemon Center town's node menu; the old BOX row is gone (one storage system); B or CLOSE BOX close it back on that row | ROM word; **site choice** (one row) |
| The boxes | 14 boxes of 30 places (6 x 5); a box's name is the ROM's word and its number (SoulGold `Box` at `0xF0A2E0`, Ultra Violet `BOX` at `0x4186CD`) until NAME sets one (8 letters, the text entry) | FireRed / Emerald storage system |
| A catch or an old save's box | takes the first free place from the box shown last on | FireRed (a catch goes to the current box, then the next) |
| The wallpapers | the zone ROM's own: SoulGold's 40 (table `0xF0DAB4`, 12 bytes each, smol: HEART .. POKeATHLON), Ultra Violet's 16 (`0x3D2A10`, LZ77: FOREST .. SIMPLE); a new box n gets FOREST, CITY, DESERT, SAVANNA by n % 4; WALLPAPER lists every name, the box showing the one under the cursor | ROM; FireRed's reset |
| The words | the ROM's menu words (SoulGold `0xF0A6C4`, Ultra Violet `0x3D353C`: MOVE, WITHDRAW, STORE, RELEASE, CANCEL, JUMP, WALLPAPER, NAME, PLACE, SHIFT) and lines (SoulGold `0xF20278`, Ultra Violet `0x3CEA88`) | ROM |
| A on a Pokemon | MOVE / WITHDRAW / RELEASE / CANCEL (a boxed one); MOVE / STORE / CANCEL (a party member); "What do you want to do?" | FireRed |
| MOVE | picks it up; A on an empty place puts it down (PLACE), on another Pokemon changes them (SHIFT: the other is then held), in any box or the party; B puts a held one back | FireRed |
| Refused | a full party ("Your party's full!"), a full box ("The BOX is full."), the last party member ("That's your last POKeMON!"), closing while holding ("You're holding a POKeMON!") | ROM lines |
| RELEASE | asked ("Release this POKeMON?", the cursor on NO); YES: "... was released." then "Bye-bye, ...!"; a party member is not released here | ROM lines; **site choice** (NO first; party members stay) |
| PARTY POKeMON / CLOSE BOX | buttons under the picture (the ROM draws them as pictures, so their words are the site's) | **site choice** |

Test: `node tools/pokemonTactics_pc_test.mjs`.

## The Day Care (2026-12-18, v1.1.24; owner: "get to fucking work there is so fucking much to add")

No save schema change: the optional `run.care` = { mons: [{ m, lv }], steps, egg } (the Pokemon left there, each with its level when left;
the steps toward the next Egg check; an Egg waiting) and `run.eggs` = [{ species, left }] (the Eggs carried, at most 6). progress.js checks
both. `js/daycare.js` (the rules), `js/daycare_menu.js` (the talk), `js/daycare_screen.js` (the drawing).

| | Rule | Source |
|---|---|---|
| Where it is | a DAY-CARE row in the node menu of the road whose ROM maps hold the Day-Care house: Johto's Route 34 (map 22/5), Kanto's Route 5 | ROM maps; the row's word is the site's (the house's sign) |
| Johto | two Pokemon; the Day-Care Lady and Man (SoulGold's Emerald script lines from `0x338502`) | Emerald / HGSS |
| Kanto | one Pokemon, no Eggs; FireRed's Route 5 Day-Care Man (Ultra Violet lines from `0x19DD66`) | FireRed (its Eggs are on Four Island) |
| Steps | each road walked on the world map counts 128 steps | **site choice** (the map is nodes, not tiles) |
| Growing | 1 EXP a step; no evolution there; a move learned with four known pushes the oldest out | Emerald `daycare.c` |
| Taking it back | $100 + $100 for each level grown; it comes back healed; refused with a full party ("Your Pokemon team is full ...") or too little money | Emerald / FireRed |
| An Egg | every 256 steps, two Pokemon left together make one at their compatibility in percent: the same species 50, two species with an egg group in common 20, with Ditto 20 (the player's own: one trainer ID); never with an Undiscovered Pokemon, two Dittos, two of one gender, or a genderless one without Ditto. The Egg is the first of the mother's line (with Ditto: the other parent's) | Emerald `daycare.c` |
| The Egg offered | before anything else: "Ah, it's you! ... You do want it, yes?"; YES carries it ("... received the Egg from the Day-Care Man."); NO leaves it there to be offered again | ROM lines; **site choice** (NO keeps it) |
| Hatching | after the species' egg cycles x 256 steps, at level 5, into the party (the PC when the party is full), with the ROM's "... hatched from the Egg!" on the map; no wild Pokemon on that arrival | Emerald; **site choice** (Eggs are carried apart from the party) |

Test: `node tools/pokemonTactics_daycare_test.mjs`.

## Friendship (2026-12-18, v1.1.25; owner: "get to fucking work there is so fucking much to add")

Each Pokemon has its own friendship, 0 .. 255 (optional `member.fr`; a member without one has its species' ROM base friendship: SoulGold's
table gives 50 to Pichu, for one). progress.js `friendOf` / `friendAdd`, promote.js, `js/friend_rom.js` (the raters).

| | Rule | Source |
|---|---|---|
| A level gained | +5 below 100, +3 below 200, +2 from 200 (not in the Day-Care) | pokeemerald `sFriendshipEventModifiers` |
| Walking | each road walked on the world map is 128 steps: each party member +1, half the time | pokeemerald (every 128 steps, `Random() & 1`); **site choice** (a road is 128 steps) |
| A faint | a member down at the end of a won battle: -1, or -5 / -5 / -10 when the strongest foe was 30+ levels above it | pokeemerald `AdjustFriendshipOnBattleFaint` (the foe that knocked it out; **site choice**: the strongest foe) |
| Friendship evolutions | Pichu, Cleffa, Igglybuff, Golbat, Chansey, Togepi, Johto's Eevee (Espeon, Umbreon, Sylveon), ...: offered at a level-up once friendship reaches the ROM's number (SoulGold: its condition, 160; Ultra Violet: FireRed's 220), at any level; a Fairy move is not checked, as before (the player chooses); the time of day is ("Day and night") | ROM; "Promotion" |
| The raters | the first Pokemon rated in the ROM's seven lines (0; 1-49; 50-99; 100-149; 150-199; 200-254; 255): Johto at Goldenrod City (SoulGold `0x2DCF6B` ..), Kanto by DAISY in Pallet Town (FireRed's "Your POKeMON grow to love you ...", `0x18D9A5`, her lines `0x18DA16` ..); the row's word FRIENDSHIP is the site's | ROM lines |
| An older save | its Pokemon start at their species' base friendship | **site choice** |

Test: `node tools/pokemonTactics_friend_test.mjs`.

## The Weekday family (2026-12-18, v1.1.26; owner: "get to fucking work there is so fucking much to add")

SoulGold's seven brothers and sisters (Monica, Tuscany, Wesley, Arthur, Frieda, Santos, Sunny), each with a row under their ROM name on the
road the ROM's notice names (`0x3BFEB7`: "Monday, Monica / Route 40 ..."). `js/weekday.js`; the talk is drawn in the DAY-CARE's windows.

| | Rule | Source |
|---|---|---|
| Where | Monica Route 40, Tuscany Route 29, Wesley Lake of Rage, Arthur Route 36, Frieda Route 32, Santos Blackthorn City, Sunny Route 37 | the ROM's notice |
| The talk | their intro; the ROM's day list (Sunday .. Saturday, CANCEL); the right day: their line, the ROM's "obtained" line with the item, what it does; a wrong day: their own line ("Not that one."); B or CANCEL ends it | SoulGold v1.1.1's scripts (multichoice `0x73`, a compare of the choice); every line the ROM's |
| The gift | once each, into the bag: Sharp Beak, Silk Scarf, Black Belt, Hard Stone, Poison Barb, Spell Tag, Magnet (the ROM's item names) | each script's `giveitem` |
| The clock | none: this ROM's scripts check no clock (they stand there every day; the guess is the game) | the scripts |
| Kanto | none (Ultra Violet has no Weekday family) | |
| The save | `run.wk`: one bit each (0 .. 127) | **site choice** |

Test: `node tools/pokemonTactics_weekday_test.mjs`.

## The Name Rater and the Move Deleter (2026-12-18, v1.1.27; owner: "get to fucking work there is so fucking much to add")

The ROMs' two houses that change a Pokemon you already have: a NAME RATER row (Goldenrod City; Lavender Town in Kanto) and a MOVE DELETER row
(Blackthorn City; Fuchsia City in Kanto). `js/services.js`; the talk is drawn in the DAY-CARE's windows, the new name typed in the nickname entry.

| | Rule | Source |
|---|---|---|
| Name Rater | his intro, "Which POKeMON should I rate?", the party, his offer ("... a better name?"); YES opens the nickname entry (10 letters); a new name: his "better name" line; the same name, or none typed: his "same" line; NO or B: his goodbye | SoulGold v1.1.1 and Ultra Violet's scripts; every line the ROM's |
| The name | the species' own name, or an empty name, takes the nickname off | **site choice** |
| Move Deleter | his intro, the party, "Which move should be forgotten?" with the Pokemon's moves and CANCEL, his "Hm! ... forget?" line; YES: the move is gone, his "done" line; a Pokemon that knows one move: his "only one move" line | the ROMs' scripts |
| Which moves | any move, HMs too (SoulGold's line that keeps Surf is not used) | **site choice** |
| PP | the moves kept keep their PP | **site choice** |
| The save | the member's own nickname and move list, as before (no new field) | |

Test: `node tools/pokemonTactics_services_test.mjs`.

## Day and night (2026-12-18, v1.1.28; owner: "get to fucking work there is so fucking much to add")

Johto's clock is the device's: SoulGold's time of day (`wild_ow.js` timeOfDay: morning 4:00-9:59, day 10:00-19:59, night 20:00-3:59), the
same block that already picks the ROM's wild tables. `js/daynight.js`.

| | Rule | Source |
|---|---|---|
| The light | outdoors in Johto (a town, a city, a route, the sea: the map header's type), the map, its people and the player are drawn in the time's light: morning warm, day as the ROM draws it, night dark blue; the message box and every menu keep their colours; indoors, caves and Kanto keep the ROM's colours | **site choice** (the ROM's own lighting code is not run; the colours are this site's) |
| Evolutions | a SoulGold evolution with a time-of-day condition is offered only at that time: Espeon, Lucario, Roselia, Tyrantrum, Happiny's Chansey by day or morning; Umbreon, Chimecho, Gliscor, Weavile, Aurorus at night; Dewott, Bergmite, Dartrix, Rockruff, Cosmoem take the form of the time; an evening condition (the dusk Rockruff) is not checked (the ROM's wild tables have no evening) | SoulGold v1.1.1's evolution table: condition `[1, t]` the time is t, `[2, t]` it is not (INFERRED from the species that carry them) |
| Kanto | none: Ultra Violet (FireRed) has no clock | |

Test: `node tools/pokemonTactics_daynight_test.mjs`.

## The Hall of Fame (2026-12-18, v1.1.29; owner: "get to fucking work there is so fucking much to add")

Each time the story reaches the Hall of Fame (the `hall-of-fame` beat, both zones), the party that entered it is recorded; every Pokemon Center
then has the PC's HALL OF FAME row (FireRed's PC option), which shows the records again. `js/fame.js`.

| | Rule | Source |
|---|---|---|
| The record | the party (at most 6): each Pokemon's species, level and name; the newest 50 kept | FireRed's HALL_OF_FAME_MAX_TEAMS (50) |
| The row | at every Pokemon Center once there is a record, named by the ROM ("Hall of Fame"; Ultra Violet "HALL OF FAME") | SoulGold v1.1.1 / Ultra Violet text |
| The viewer | "Hall of Fame No. n" (the ROM's line), the Pokemon's front picture, its name and level, the party's icons; LEFT / RIGHT, A or a tap: the Pokemon; UP / DOWN or L / R: the record; B: back | **site choice** (drawn in the credits' look; the ROM's own screen is not run) |
| The save | `run.hof`: [{ mons: [{ species, level, name }] }] | **site choice** |

Test: `node tools/pokemonTactics_fame_test.mjs`.

## Fishing (2026-12-18, v1.1.30; owner: "get to fucking work there is so fucking much to add")

Once the story's own ROM script has given a rod (SoulGold: an Old Rod, Good Rod or Super Rod into the story's items; Ultra Violet the same),
A facing water casts it. Read from each ROM's own fishing task (its step table: SoulGold 0x5C8DE4, Ultra Violet 0x35B8CC). `js/fishing.js`.

| | Rule | Source |
|---|---|---|
| The rod | the best rod held (Super, then Good, then Old): SoulGold items 711 / 712 / 713, Ultra Violet 262 / 263 / 264 | ROM items |
| Casting | A facing water when nothing there answers the ROM's own A (no person, no sign); the ROM uses the rod from the BAG or SELECT, which are not drawn for this | **site choice** |
| The dots | after 60 frames, a dot every 20 frames, 4 to 10 of them (rand % 10 + 4, at most 10); A while they show does nothing | ROM (both) |
| The bite | none on a map with no fishing table ("Not even a nibble..."); SoulGold: 25 / 50 / 75 % by rod (Old / Good / Super), twice that (at most 100) when the lead has Suction Cups or Sticky Hold; Ultra Violet: 50 % (Random() & 1) | ROM (both) |
| Reeling in | SoulGold: "Oh! A bite!" under the dots, then A, with no time limit; Ultra Violet: no press, straight to the hook. Both ROMs skip the third game's reel window and its extra rounds | ROM (both) |
| The hook | "A Pokemon's on the hook!" (the ROM's line), then the wild battle's intro as in the grass: a Pokemon from the map's fishing table, the rod's slots at the ROM's odds (Old 0-1, Good 2-4, Super 5-9), its level within the slot's range | ROM |
| ENCOUNTERS and Repel | fishing is not a random encounter: neither changes it | **site choice** |
| The player | the player's sprite stays the walking one (no rod drawn) | **site choice** |

Test: `node tools/pokemonTactics_fish_test.mjs`.

## Berry trees (2026-12-18, v1.1.38; owner: "get to fucking work there is so fucking much to add")

SoulGold's 54 berry-tree objects (graphics id 60, the tree's id in the object's trainer-range field) run the ROM's own berry-tree script
(0x31CBF2) unchanged; its specials are the routines `js/berry.js` reads from the ROM. Kanto (Ultra Violet) is not covered yet.

| | Rule | Source |
|---|---|---|
| The trees at the start | the new game's 42 setberrytree commands: each of those trees has berries, waiting to be talked to before it grows | ROM |
| Picking | "You found N ... Berries!", YES picks them all into the bag, the soil is bare again (the tree is gone, nothing drawn) | ROM script |
| Planting | at bare soil with berries in the bag: the bag's berries are listed by their ROM names over the field (the ROM opens its bag screen), one is planted | ROM script, **site choice** (the list) |
| Mulch | with mulch in the bag the soil offers FERTILIZE first; the mulch is the item's id - 179 and stays on the planted tree | ROM |
| Growth | five stages (planted, sprouted, taller, flowering, berries), each growth x 15 minutes (Cheri: 3 hours); GROWTH MULCH x 3/4, DAMP MULCH x 3/2; berries stay 4 stages (STABLE MULCH 6), then drop and the tree sprouts again, the 10th time (GOOEY MULCH 15th) it is gone | ROM |
| The clock | the device's clock, as SoulGold's real-time clock; time passed while the site is closed counts when a map with trees is next entered or a tree is talked to | **site choice** |
| Watering | the SQUIRTBOTTLE (item 722) waters the stage the tree is at (planted, sprouted, taller, flowering); berries take none | ROM |
| The yield | worked out as the flowers turn to berries: the fewest with no water (+2 with RICH or AMAZE MULCH), each stage watered a share more, up to the most | ROM (CalcBerryYield) |
| The flowers' line | "cutely" (none watered), "very beautifully" (all four), "prettily" (between) | ROM script |
| The pictures | the ROM's picture table for the berry, the stage's anim and palette | ROM |
| Left out | a tree left 71 stages dying at once, SURPRISE and BOOST MULCH, the soil's moisture: the ROM's script never asks for them | **site choice** |

Test: `node tools/pokemonTactics_berry_test.mjs`.

## In-game trades (2026-12-18, v1.1.39; owner: "get to fucking work there is so fucking much to add")

SoulGold's trade scripts (the people who offer a Pokemon of theirs for one of yours) run unchanged; their specials (0x115 .. 0x118) and the party
screen they open (native 0x810037D) are answered from the ROM's trade table, which `js/trade.js` reads. Kanto's (Ultra Violet: specials 0xFC,
0x9F, 0xFF, 0xFD, 0xFE; its own trade table) the same way.

| | Rule | Source |
|---|---|---|
| The trades | each ROM's table (SoulGold 15, Ultra Violet 9): each a nickname, the species offered, its held item and the species asked for | ROM (sIngameTrades) |
| Asking | the trader's own lines; NO (or B on the party screen) is "Aww..." | ROM script |
| The party screen | the roster listed by name (a nickname where it has one) over the field; the ROM opens its party screen | **site choice** (the list) |
| The check | the ROM's own: the species in that slot must be the one asked for, else the trader's "That doesn't look like a ..." | ROM script |
| The trade | the member in that slot leaves; the trade's Pokemon joins in its place at the same level, with its ROM nickname and held item; the dex marks it caught; the script's flag is set, so the trader asks after it from then on | ROM (CreateInGameTradePokemon), **site choice** (the site's member: its own moves for that level) |
| Left out | the trade scene (the Pokemon crossing the screen), its original trainer, IVs, nature and ribbons | **site choice** |

Test: `node tools/pokemonTactics_trade_test.mjs`.

## Money and coins in scripts (2026-12-18, v1.1.40; owner: "get to fucking work there is so fucking much to add")

The ROM's own scripts that take or give money (checkmoney / addmoney / removemoney) and the COIN CASE's coins (checkcoins / addcoins /
removecoins) now use the run's money and the story's coins, and the MONEY and COINS boxes they open are drawn. Before this, a script's money
was always enough and never spent, and there were no coins.

| | Rule | Source |
|---|---|---|
| Money | the run's money (the mart's): checkmoney is "enough?", addmoney / removemoney change it (never below 0, at most 999,999) | ROM script commands |
| Coins | the COIN CASE holds up to 9,999 (addcoins past it is refused, removecoins of more than you have is refused); kept with the story | ROM (MAX_COINS) |
| The boxes | showmoneybox / showcoinsbox at the script's tile: the ROM's word over the amount (MONEY / Money), "{STR_VAR_1} COINS"; a box left up goes when the script ends | ROM words, **site choice** (the box's size) |
| Two-column rows | a list row with the ROM's CLEAR_TO control ("50 COINS .. $1,000", the prize lists) is drawn in two columns where the ROM puts the second; the list window is as wide as its widest row | ROM text |
| Settling the story | a replay or a headless run (the story caught up after a battle) spends no money and is never short | **site choice** |
| The Game Corner | Celadon's coin clerk, its people who give coins and its prize windows work; the slot machines play from v1.1.41 ("The slot machines") | ROM scripts |

Test: `node tools/pokemonTactics_corner_test.mjs`.

## The slot machines (2026-12-18, v1.1.41; owner: "get to fucking work there is so fucking much to add")

The Game Corner's slot machines play (Ultra Violet's Celadon): sit at one facing it with a COIN CASE, say yes, and the ROM's own machine
runs (js/slots.js), with the ROM's reels, payouts, lines, odds and symbols.

| | Rule | Source |
|---|---|---|
| The seat | "A slot machine! Want to play?"; no COIN CASE: the ROM's refusal; the machine's number is the ROM's (a table picked at random, 0..5) | ROM script, special 0x11e |
| Betting | DOWN bets one coin (taken at once), up to 3; the third coin, or running out of coins, starts the reels; A starts with any bet | ROM (PlaySlotMachine) |
| Lines | 1 coin lights the middle line, 2 adds the top and bottom, 3 adds the diagonals; every lit line pays | ROM line table |
| Stopping | A stops the reels left to right; the machine decides the outcome first from its odds table (per machine) and slides a reel up to 4 symbols to land it, as the ROM does | ROM odds and reel logic |
| Payouts | cherry on the left: 2 (two cherries: 6); three of a kind: SHELLDER or MAGNEMITE 8, PIKACHU or PSYDUCK 15, ROCKET 100, 7 300 | ROM payout table |
| The combos | RIGHT shows the payouts with the ROM's symbols | ROM pictures, **site choice** (the page's layout) |
| Quitting | B: "Quit playing?"; YES gives back a bet not yet spun; no coins left: "You've run out of COINS. Game over!" | ROM words |
| Coins | at most 9,999, kept with the story | ROM (MAX_COINS) |
| Not kept | the ROM's "lucky" counter (it never changes an outcome in this ROM); R for the largest bet is not offered | **site choice** |
| Replays | a replay or a headless run plays no slots | **site choice** |

Test: `node tools/pokemonTactics_slots_test.mjs`.

## Goldenrod's slot machines (2026-12-22, v1.1.61; owner: "get to fucking work there is so fucking much to add")

SoulGold's Goldenrod Game Corner machines play: sit at one with a COIN CASE and the ROM's own machine runs (js/slots_emer.js). SoulGold's
machine is the Emerald one, and every table is read from the ROM: the reels, the payouts, the six machines' draw odds, the Reel Time odds.
From v1.1.65 the machine is drawn with the ROM's own pictures and keeps the ROM's own show and its timing (js/slots_emer_show.js).

| | Rule | Source |
|---|---|---|
| The seat | the seat's script sets its number; special 0x13D picks its machine (one of six) from the ROM's seed table | ROM script, special 0x13D |
| Betting | DOWN bets one coin (taken at once), R bets up to three; A starts with any bet; the third coin starts the reels | ROM (the slot task) |
| Lines | 1 coin lights the middle row, 2 adds the top and bottom rows, 3 adds the two diagonals | ROM (CheckMatch) |
| Payouts | three red or blue 7s 300, red-red-blue or blue-blue-red 90, AZURILL 12, LOTAD 6, POWER 3, a cherry on the left 2 (top or bottom row: 4), REPLAY 0 | ROM payout table |
| The draw | each spin the machine may draw a special bias (straight 7s, mixed 7s, Reel Time) and a regular one (POWER, AZURILL, LOTAD, cherry, REPLAY) at the ROM's odds for that machine and bet; a 7 bias stays until the 7s come | ROM (DrawMachineBias) |
| Stopping | A stops the reels left to right; a reel goes on to its next symbol and up to 4 more toward the bias symbol; with no bias (or once it can't be lined up) the machine turns the reels away from every win | ROM (the stop routines) |
| REPLAY | three REPLAYs spin again for the same bet, with no new coins | ROM |
| POWER | every POWER win lights a bolt (16 at most); the bolts raise the Reel Time spins | ROM |
| Reel Time | a Reel Time bias plays Pikachu's Reel Time machine: it lands on 0-5 free spins (or explodes), drawn from the ROM's odds by the bolts held; a won draw uses up the bolts; in its spins the reels may slow down and stop where A is pressed | ROM (the Reel Time tasks) |
| The lucky game | a blue-7 win makes the game lucky (more POWER, less REPLAY, other Reel Time odds); a red-7 win makes it unlucky; the first game is a coin toss | ROM |
| The pays | SELECT fades to the ROM's info box: its own picture of the payouts and its REEL TIME words; B or SELECT fades back to the machine | ROM (the info box tasks), pictures and words |
| The pictures | the ROM's own, in its own layers: the machine (the bet badges, the POWER meter, the stop buttons, CREDIT and PAYOUT) over the reels' white and the seven symbols, the reels' shading blended over them as the ROM blends it, the coin digits | ROM pictures (slots_emer_show.js slotMachineArt) |
| The show | the bet lights its lines' badges; a won line flashes (four full flashes before its coins come, then softer ones until they are paid); the top lights flash through a win, and the next spin waits for them; a POWER win's bolt spins into its meter cell before the game goes on; a won Reel Time empties the meter a cell each 20 frames; A holds the stop button down 12 frames; the screen fades in and out | ROM (the match line, light, bolt and button tasks) |
| The panel | the screen on the right plays the ROM's seven scenes with its own sprites, frames and routines: INSERT (the pad, then the A button, uncovered by the ROM's window), STOP (the letters drop, the A button comes out of a mosaic, the POKé BALL bounces), WIN (the ball shines), LOSE (the smoke), REEL TIME (the spins left), REG BONUS and BIG BONUS; the game waits for the Reel Time scene as the ROM does | ROM (the digital display tables and routines) |
| Quitting | B: "Quit the game?"; YES gives back a bet not yet spun; out of coins: "You've run out of COINS. Game over!" | ROM words |
| Coins | at most 9,999 ("You've got 9,999 COINS.") | ROM |
| The seat's machine | the ROM adds a saved number from a part of Emerald the Johto story never shows; here it is 0, so each seat keeps one machine | **site choice** |
| Reel Time's window | from v1.1.66 the ROM's own: the window slides in a column at a time with Pikachu, the machine (its antennae, its number reel, the gap), the shadows; Pikachu charges faster as the numbers slow, the bolts and the aura flash by the ROM's delays; Pikachu cheers or falls over; the machine may blow up (the screen shakes, the ducks circle, the broken machine smokes until the ROM's smoke has grown and faded) and the window slides out; every step keeps the ROM's own timing | ROM (the Reel Time tasks, sprites and pictures) |
| The sounds | from v1.1.67 the ROM's own, found by their names in the ROM: a coin bet SE-SHOP, a stop SE-CONTEST-PLACE, each coin paid SE-PIN (not while a fanfare plays), a win MUS-SLOTS-WIN, a 7s win MUS-SLOTS-JACKPOT; Reel Time plays MUS-ROULETTE until Pikachu reacts, then MUS-SLOTS-WIN or MUS-TOO-BAD; the blast SE-M-EXPLOSION | ROM (the slot tasks' PlaySE / PlayFanfare / PlayNewMapMusic) |
| Not yet as the ROM | START's quick payout does not wait for the fanfare to end (the ROM: only once it has); the payout's coins come every 9 frames, every 5 after A is pressed (the ROM: while A is held); the mosaic is drawn from each sprite's corner, not the screen's | **site choice** |
| Replays | a replay or a headless run plays no slots | **site choice** |

Test: `node tools/pokemonTactics_slots_emer_test.mjs`.

## Goldenrod's roulette (2026-12-22, v1.1.63; owner: "get to fucking work there is so fucking much to add")

SoulGold's Goldenrod roulette tables play: special 0xAD is the Emerald roulette, and its tables, wheel, board and lines are read from the
ROM (js/roulette.js); from v1.1.64 it is drawn with the ROM's own pictures. The ball's roll is the ROM's own arithmetic, in its 32-bit floats.

| | Rule | Source |
|---|---|---|
| The tables | the left table's wager is 1 coin, the right's 3; the game asks "The minimum wager at this table is N. Do you want to play?"; too few coins: "You don't have enough COINS." | ROM script (VAR 0x8004), tables and words |
| Betting | the pad moves over the board: a column (one Pokemon in every colour), a row (one colour's four Pokemon) or one square; A bets the wager; a space already hit can't be bet on | ROM (the board's input) |
| Multipliers | a square 12; a column 4, then 6 and 12 as its other squares are hit; a row 3, then 4, 6 and 12 | ROM (GetMultiplier) |
| The wheel | it turns all the time; while you choose it slows, and when you bet the ball rolls in from one of four places by the clock's hour and a random draw | ROM (Task_SpinWheel, Task_InitBallRoll) |
| The roll | the ball slows, drops toward the centre and lands in the slot under it; a slot already hit bounces it to a neighbour; if that is hit too, Shroomish or Taillow carries it 2-6 slots on to an empty one (toward your bet 3 times in 4 when that Pokemon is in your party) | ROM (the ball's sprite routines, SetBallStuck) |
| A hit | "It's a hit!" (a square: "Jackpot!") and the wager times the multiplier, coin by coin; a miss: "Nothing doing!" | ROM words |
| The board | six balls, then "The ROULETTE board will be cleared."; "Keep playing?" after each ball; NO ends it; "No COINS left..." ends it; the case holds 9,999 at most | ROM |
| The ending | VAR 0x8004 comes back 1 when the case holds less than the wager | ROM (ExitRoulette) |
| The pictures | the ROM's own: the wheel (its 8bpp background, turned by the wheel's angle as the ROM's affine background, its matrix from the ROM's own sine table) with its twelve Pokemon icons and its centre, the board (its background and the highlight pieces on the choice), the Pokemon and colour headers, the icons of the squares not yet hit, the balls (their own spinning and stopping frames; at rest on the board the still frame), CREDIT and its digits, the multiplier, the ball counter and the cursor on the square hit, each where the ROM puts it, sliding as the ROM slides them; the backdrop the code's red or green. From v1.1.68: the selection box blinking on the board (30 frames on, 30 off), the hit square blinking between its ball and its icon, a hit slot's wheel icon gone at its turn's end (back when the board is cleared) | ROM pictures (roulette.js rouletteArt), ROM (UpdateGridSelectionRect, Task_FlashBallOnWinningSquare, Task_EndTurn) |
| The question | from v1.1.68 asked over the field with the COINS box at the top left, as PlayRoulette asks it; YES fades the field to black, the roulette screen loads (nine frames) and fades in a level a frame, then waits for A or B; B or NO leaves VAR 0x8004 as the script set it. Leaving fades the screen out (the wheel stops) and the field fades back in before the script goes on | ROM (Task_PrintRouletteEntryMsg, Task_AcceptMinBet, Task_StartPlaying, ExitRoulette) |
| Frame by frame | from v1.1.68 the game runs as the ROM's tasks do, one step a frame in their order (the game's, then the wheel's, then a fanfare's), then the sprites, then the flashes: a button counts on the frame after it is pressed; the bet is placed the next frame and the ball rolls 37 frames after A; the waits for A or B are the ROM's, each with its SE_SELECT; a hit waits out its fanfare (MUS_SLOTS_WIN 150 frames, MUS_SLOTS_JACKPOT 250, read from the ROM's fanfare table) before its coins come | ROM (the roulette's tasks, Task_WaitForNextTask, IsFanfareTaskInactive) |
| A stuck ball | from v1.1.68 the ROM's own: in the wheel's upper and lower quarters Shroomish's shadow falls in, Shroomish lands (the screen shakes) and knocks the ball across the wheel into the slot the ROM chose; at the sides Taillow glides in, picks the ball up, carries it while the wheel turns and drops it in. Their pictures, animations, paths, shadows (Shroomish's blended, Taillow's shrinking), the angles they wait for and the delays are the ROM's tables; the two Pokemon are found in the party by the numbers in the ROM's own code | ROM (SetBallStuck, CreateShroomishSprite, CreateTaillowSprite and their sprite routines) |
| The wheel's flashes | from v1.1.68 the ROM's own (RouletteFlash): the chosen square's Pokemon icons and its slot's colour brighten and fade back, a row's four colours, a column's icons; a hit flashes the wheel's rim. Their colours, slots, speeds and steps are the ROM's settings, and they keep running while the ball rolls, as the ROM's do | ROM (FlashSelectionOnWheel, palette_util.c) |
| The sounds | from v1.1.67 the ROM's own, by their names: the cursor SE-SELECT, a bet SE-SHOP (on a square already hit SE-BOO), the roll SE-ROULETTE-BALL, the drop toward the centre SE-ROULETTE-BALL2, a bounce SE-BALL-BOUNCE-1, the landing SE-BRIDGE-WALK, a hit MUS-SLOTS-WIN (a square: MUS-SLOTS-JACKPOT), a miss SE-FAILURE, each coin paid SE-PIN (cut short after 3 frames, as the ROM stops it), A past a message SE-SELECT. From v1.1.68 the helpers': their cries (Taillow's from its side), SE-FALL as Shroomish's shadow or Taillow comes in, SE-M-STRENGTH as Shroomish lands, SE-TAILLOW-WING-FLAP while Taillow carries the ball (stopped as it leaves), SE-BALL-THROW as it drops it, SE-FALL as it flies off | ROM (the roulette's PlaySE / m4aSongNumStart / m4aSongNumStop / PlayCry_Normal / PlayFanfare) |
| Not yet as the ROM | the ROM pans the rolling ball's sound with the ball and Taillow's with Taillow, and pans the cries; here each sound keeps the side it started on and the cries play in the middle. After "Nothing doing!" the ROM waits for SE_FAILURE to end before A or B count; here they count at once. The field's fade to black darkens the people with the ground (the ROM darkens its sprites a frame after its background). The field fades back in at its own speed (a level a frame), not FadeInFromBlack's | **site choice** |
| Replays | a replay or a headless run plays no roulette | **site choice** |

Test: `node tools/pokemonTactics_roulette_test.mjs`.

## The Safari Zone (2026-12-18, v1.1.42; owner: "get to fucking work there is so fucking much to add")

Ultra Violet's SAFARI ZONE plays its SAFARI GAME (js/safari.js): the entrance's own script takes the $500 and starts it, and a wild Pokémon met
inside is the ROM's safari battle, not a battle on the board.

| | Rule | Source |
|---|---|---|
| The entrance | the counter's own script: the welcome, $500 paid, "Excuse me! Your PC BOX is full." when the party is full and the PC has no room, then 30 SAFARI BALLS and 600 steps | ROM script, specials 0xCD and 0x130 |
| Steps | each step in the game counts down; at 0 the PA's "Ding-dong! Time's up!" and the player is sent back to the entrance | ROM (SafariZoneTakeStep), ROM script |
| The battle | BALL, BAIT, ROCK, RUN (the ROM's menu words), the SAFARI BALLS left beside it, the ROM's battle lines | ROM strings |
| The factors | catch factor = the species' catch rate x 100 / 1275; escape factor = its safari flee rate x 100 / 1275, at least 2 | ROM (the battle's start) |
| BAIT | eating + (2..6, at most 6), angry gone, catch factor halved (at least 3) | ROM |
| ROCK | angry + (2..6, at most 6), eating gone, catch factor doubled (at most 20) | ROM |
| Its turn | angry: one less, and at 0 the catch factor is the species' again ("watching carefully"); eating: one less; else "watching carefully" | ROM (HandleAction_WatchesCarefully) |
| Fleeing | each turn it flees when Random() % 100 < 5 x (angry: 2 x escape, at most 20; eating: escape / 4, at least 1; else escape) | ROM (the AI's safari flee) |
| A throw | one SAFARI BALL (x1.5), the Pokémon at full health: the Gen III shake checks ("Catching") | ROM |
| A catch | the party, else the PC box; the CAUGHT screen (the nickname); a new species: "... data was added to the POKéDEX." | ROM words, "Catching" |
| Out of balls | the last ball missing: "You're out of SAFARI BALLS! Game over!", then the entrance ("Did you catch your fair share?"); the last ball catching: the PA's "You are out of SAFARI BALLS!" | ROM scripts |
| Leaving early | walking out through the entrance: the ROM's "Are you going to leave the SAFARI ZONE early?" | ROM script |
| Not drawn | the ROM's throw and bait animations: the ball rocks where the Pokémon was, once a shake | **site choice** |
| Kept | the balls and steps left are saved with the story while the game is on | **site choice** |

Test: `node tools/pokemonTactics_safari_test.mjs`.

## The Bug-Catching Contest (2026-12-18, v1.1.43; owner: "get to fucking work there is so fucking much to add")

SoulGold's National Park holds the Bug-Catching Contest (js/contest.js): the gate attendant's own script starts it, the park's own scripts end
and judge it, and the hack's routines behind its specials (gSpecials 0x256..0x25C) are read from the ROM and played the same way.

| | Rule | Source |
|---|---|---|
| The gate | the attendant's own script: the rules, the party's first Pokémon only (the rest left with the Contest Helper), 30 SAFARI BALLS, into the park | ROM script, specials 0x30 and 0x256, command 0xE9 |
| The time | 28,800 frames from the start; then the PA's "Ding-dong! Time's up!" | ROM (0x0FD1FC), ROM script |
| Out of balls | after a battle with no SAFARI BALL left: the same "Time's up!" | ROM (0x0FD17C) |
| Wild Pokémon | the park's own wild table (the bugs, by time of day); a wild battle there is one on one | ROM table, the overworld's wild battle |
| Nothing caught | "Time's up!" with only the Pokémon that came in: the ROM's "you didn't catch anything" and back to the gate | ROM script |
| The pick | the Pokémon to be judged, picked from the party; the Pokémon that came in is refused and the pick asked again | ROM script, special 0x25B |
| Judging | shiny: first; level 40 or less: third; 41..46: second when Random() % 100 is 0..49, else third; 47: first when 0..74, else second; 48 and up: first | ROM (0x0FD294) |
| Prizes | first: one of seven stones (the ROM's list); second: one of three; third: one of the table's eight items at 0x47F2C4 | ROM scripts, ROM table |
| After | the judged Pokémon to the PC, the party given back as it was before the contest (Exp gained in the park undone), the SAFARI BALLS taken away, back at the gate | ROM script, specials 0x258, 0x31, 0x25A |
| One kept | only the Pokémon picked for judging stays; any other caught in the park goes with the contest (the ROM holds one caught Pokémon at a time) | ROM (as played) |
| The party screen | the pick is a list of the party's names in a box | **site choice** |
| The clock | counts only frames on the field (not menus, battles or boxes) | **site choice** |
| Shiny | no Pokémon here is shiny, so the shiny win never happens | **site choice** |
| A lost battle | is RETRY or BACK, as everywhere, so the ROM's "out of usable Pokémon" end is never reached | **site choice** |
| Kept | the clock and the party the gate holds are saved while the contest is on | **site choice** |

Test: `node tools/pokemonTactics_contest_test.mjs`.

## Voltorb Flip (2026-12-19, v1.1.49; owner: "get to fucking work there is so fucking much to add")

SoulGold's Goldenrod Game Corner has Voltorb Flip at its tables (js/voltorb.js): the table's own script takes the coins and asks to go on, and the
board between is the hack's own game (special 0x08), read from its code and its board table and played the same way.

| | Rule | Source |
|---|---|---|
| The table | a COIN CASE and 50 coins; the ROM's "It's Voltorb Flip! It costs 50 Coins to play." | ROM script |
| The level | VAR 0x410C: 0 and 1 play level 1, 8 and up level 8; a board cleared adds one; a Voltorb, B or taking the coins sets it to 0 | ROM (0x226EAA, 0x22682A, 0x2267BE) |
| The board | one of the level's five boards (Random() % 5), from the table at 0x08F2C96C: its Voltorbs, 2s and 3s placed in that order on cells drawn at random (a taken cell drawn again); the rest are 1s | ROM (0x226E94), ROM table |
| The hints | each row and column: its points without the Voltorbs, and its Voltorbs | ROM (0x226070) |
| The coins | the first card's value, then each 2 doubles and each 3 triples; the screen shows the session's coins and this board's, 9,999 at most | ROM (0x2268BA) |
| Cleared | every 2 and 3 turned over: "You've made N Coins. Keep going?"; YES deals the next board, NO puts the coins in the COIN CASE | ROM, ROM script |
| A Voltorb | the board ends: "Too bad. Try again soon!", the session's coins lost | ROM, ROM script |
| The buttons | the D-pad moves, A turns the card over or (in a memo mode) marks it, L and R change the mode, B ends the game as a Voltorb does | ROM (0x2265EA) |
| Memos | four marks a card can carry (a Voltorb, 1, 2, 3), shown in its corners | ROM (the cell's mark bits) |
| SELECT | also steps round the modes, for a pad without L and R | **site choice** |
| The pictures | plain cards, digits in the ROM font and a red-and-white ball for a Voltorb; the ROM's board art is not drawn | **site choice** |
| The end | the board stays a moment after the last card (A goes on at once) | **site choice** |
| VARs | the script engine reads VARs up to 0x41FF (SoulGold's own vars) | ROM (GetVarPointer) |

Test: `node tools/pokemonTactics_vflip_test.mjs`.

## The Pokégear (2026-12-22, v1.1.53; owner: "get to fucking work there is so fucking much to add")

SoulGold's Pokégear (js/gear.js) is on the START menu once the game has given it. It opens on its apps: the map, the DexNav (js/dexnav.js),
the trophies (js/trophy.js) and the radio (v1.1.58 for all but the radio).

| | Rule | Source |
|---|---|---|
| The START row | after the Bag, once flag 0x98E is set | ROM (the START table at 0x08F3C7CC, 0x248092) |
| The dial | 0 to 63, LEFT and RIGHT | ROM (0x1EAA6C) |
| The stations | 13 Oak's Pokémon Talk, 22 Pokémon Music, 32 Buena's Password; 41 the Unown's signal in the Ruins of Alph (map section 0xFA); anywhere else "- - - -" | ROM (0x1EA36C) |
| Team Rocket | their broadcast in place of Oak's while VAR 0x4059 is 6 to 9 | ROM |
| Oak's Pokémon Talk | one of the ROM's 8 shows, drawn at random each time the station is found | ROM (Random() >> 16 & 7, the table at 0x087C6118) |
| Pokémon Music | DJ Ben, then March on an even day, Lullaby on an odd one | ROM |
| Buena's Password | from 18:00 to midnight, today's password (one of the ROM's 30, by the day); else "Buena's Password is off air." | ROM (0x0FD038, 0x0FD0D8) |
| The lines | a station's lines one at a time, the next every 90 frames, round again | ROM (0x1EAA50) |
| The music | each station's ROM song (Oak, March, Lullaby, Buena, the Unown, Team Rocket); noise plays the map's song | ROM |
| The day | the device's day count stands for the ROM's clock days; the password's per-save number is 0 | **site choice** |
| The pictures | plain windows and a drawn dial; the ROM's Pokégear art is not drawn | **site choice** |
| The row's word | POKéGEAR in capitals, as the menu's other rows | **site choice** |
| The apps | Map (UP), Trophies (DOWN), Radio (LEFT), by their pad buttons; B goes back to the apps, B there closes the Pokégear; the radio's song stops when you leave it | ROM (the names and buttons at 0x087C4CE8); the layout **site choice** |
| The map | the region map; the cursor starts on your place and the pad moves it to the nearest place that way; the place's ROM name below; your place blinks | ROM (the map sections and their names); the moves **site choice** |
| The trophies | the ROM's 121, in its order: name, description, tier (marked bronze, silver, gold, platinum), "Locked" or a counter's progress ("0/100"); the count held at the top | ROM (the table at 0x083EE264, 0x087C4E60, 0x083F0740, 0x083F0748); the tier colours **site choice** |
| Earning a trophy | checked once a second on the field: a badge's flag, a group of flags, a VAR, a species caught, a Pokemon at Lv. 100, a counter at its goal, a rematch trainer beaten; I Choose You! with the starter, Champion with the Hall of Fame, Bug Catcher with first place in the contest; Master of Johto once every other trophy is held | ROM (the check functions 0x0037CC..0x003FEC, 0x004458, 0x004534) |
| The counters | Pokemon caught with a Ball, critical hits your side lands, Day-Care Eggs received, Eggs hatched, Pokemon evolved, money earned and spent are counted from the game; Berries planted and the title defended are the ROM's VARs 0x411B and 0x4115; TMs held and the Pokedex's caught count are read when checked | ROM (0x00490C, 0x00424C) |
| Never earned here | this game has no Battle Tower, Pyramid, Factory, Arcade, Battle Café, Endless Challenge, Battle Points or shiny Pokemon, so those trophies stay locked, as do the ten whose award is not decoded (Let's Go!, Johto Professor, Mega Collector, Blood Moon, Crown Jewel, Paradoxical and the four Café ones); Master of Johto with them | **site choice** |
| The legendary birds | their trophies have no check in the ROM's code; here each is held once its bird is caught | **inferred** from the text |
| The DexNav | RIGHT on the Pokégear once flags 0x98D and 0x36B are set: the place's land Pokémon (up to 12) and water Pokémon (up to 5), each once; one not seen is "?", its name "--------"; the cursor's Pokémon: its name, "SEARCH Lv. n" (the times the DexNav found it) and "Capture first!" until it is caught | ROM (0x087C4E6C, 0x084D876C, 0x084D88C8, 0x084D8794); the counts **inferred** from pokeemerald-expansion |
| The search | A on a Pokémon seen: it hides on a cell of its kind (grass or water) 3 to 8 cells away, marked by the ROM's "!" bubble; walk onto it for the wild battle, at a level in its table slot's range; no other wild Pokémon meanwhile. Running within 4 cells of it: "The Pokémon got away! Try moving more slowly." Leaving the map: "The Pokémon got away!" 15 seconds without reaching it: "There is no reaction. The signal was lost!" No cell of its kind in range: "It couldn't be found nearby. Try looking in a different area!" | ROM (the lines at 0x0836F3B2..); the distances and time **inferred** from pokeemerald-expansion; the mark **site choice** (the ROM shakes the grass) |
| Not modelled | the DexNav's bonus levels, chains, potential, Hidden Abilities and Egg Moves (this game's wild Pokémon have none of them) | **site choice** |

Test: `node tools/pokemonTactics_gear_test.mjs`, `node tools/pokemonTactics_trophy_test.mjs`, `node tools/pokemonTactics_dexnav_test.mjs`.

## SoulGold's battle options (2026-12-22, v1.1.56; owner: "everything!!!!")

SoulGold's OPTIONS has four settings that change battles. Each is read from the ROM's own code (`js/battle_opts.js` names the routines) and
each is OFF by default, so a run plays as before until it is turned on. A battle keeps what it began with: a saved battle resumes with the same
trainers and wild Pokémon, whatever the options say later.

| Option | What it does here (as the ROM's code does it) |
|---|---|
| LEVEL CAPS NONE / SOFT / HARD | The cap is the first entry of the ROM's cap table (11 caps, each tied to a story flag) whose step is not behind the run; all behind: 100. The steps: the first four badges, the fifth, sixth and seventh badge in any order, the Radio Tower freed, Clair's badge, Ho-Oh met or the Hall of Fame, the Hall of Fame. A flag the run's story state set counts, else this story's own step. EXP from a battle won: NONE as it is; HARD none for a member at or past the cap; SOFT as it is below the cap, and at or past it divided by the ROM's table (4, 8, 16, 32, 64 by levels past; 4 or more: 64). Each member's EXP is cut at its level when the battle began; the KO and ASSIST parts of the EXP screen are cut too and still add up. Johto (SoulGold) only: the Kanto zone is another game's story and has no cap. |
| TRAINER SCALING OFF / ON | The party level: the average level of your Pokémon within 6 levels of your highest. Each trainer's target: that level + 1, less 0 or 1 (a draw seeded by the battle). Each of its Pokémon: the target less how far it stood below the trainer's highest (at most 2), at least 1, at most 100: up or down. Moves and species stay the trainer's. Every zone. |
| WILD SCALING OFF / ON | A wild Pokémon: the party level less 8, less 0..2 more (a draw), never below its own encounter level (3 for level 2 or less), at most 100. A legendary on its own field is the game's scripted one and keeps its level. Every zone. |
| DIFFICULTY NORMAL / HARD | HARD: a SoulGold trainer with a team in the ROM's hard table (the trainer table's second copy, right after the first: Gym Leaders, the Elite Four, Team Rocket's admins and others) fights with that team; a trainer the difficulty curve already scaled keeps its own. The ROM's Hard also makes those battles Doubles: a tactics map has no singles or doubles, so that part is left out. |

Left out, with why: BATTLE STYLE SHIFT / SET (a free switch when a foe faints: every member fights on the map, nobody waits to switch in);
TRAINER FORMAT DEFAULT / SINGLES / DOUBLES (no singles or doubles on a map); BATTLE SPEED (the site's own SPEED row already sets it); FAST
MEGAS and FAST WEATHER (the battles here have no Mega Evolution and no weather); UI ANIMATIONS and FOLLOWERS (not battle options: built in
v1.1.60, below).

## UI animations and followers (2026-12-22, v1.1.60; owner: "everything!!!!")

Two more of SoulGold's OPTIONS rows, each OFF by default (today's screens), each with the ROM's own guide line (SELECT).

| Row | ON | Source |
|---|---|---|
| UI ANIMATIONS (after BATTLE INTRO) | The overworld's START menu slides in from the right, x 42, 30, 21, 21, 9, 5, 3, 1 px right of its place on its first eight frames, and out again on B (3, 9, 9, 21, then gone); a conversation's box rises from below the screen (28, 20, 14, 9, 6, 3, 3, 1 px low, no words yet) and sinks with its last words when it ends (2, 14, 28, then gone). | the running game, frame by frame |
| FOLLOWERS (after LEVEL CAPS) | The first party member with HP walks a tile behind the player in its ROM follower sprite (the species' own overworld pictures; female pictures where the ROM has them). It takes the tile the player leaves, a step with each of the player's, so it turns every corner after the player; after a door, a warp or a battle it waits in its Poke Ball and comes out on the player's first step (v1.1.69); it goes back into its ball as the player starts to surf and rides in it while surfing; hidden while the player is hidden. The SoulGold zones only: the Kanto zone's ROM (Ultra Violet) has no follower sprites. The follower is not an obstacle and cannot be talked to (the game's follower emotes and lines are not built). | ROM sprites; the trail as the running game shows it |


The follower from v1.1.69, frame by frame on the running game (`js/follower_ball.js`, the follower part of `js/campaign.js`):

| What | As the game does it | Source |
|---|---|---|
| Out of its ball | On the player's first step after a door, a warp, a battle or surfing, on the tile the player leaves: the ball's frames 1, 2, 3 (a frame each), a blank frame, its picture all white for two frames, then its picture; it stays on that tile until the player's next step | the running game |
| Back into its ball | As the player sets off onto water, on its own tile: its picture all white for four frames, the ball's frames 4, 3, 2, 1, frame 0 for four, then nothing | the running game |
| The ball | The one it was caught in (a catch keeps its ball; none recorded: the POKE BALL), the ball's own overworld pictures and palette, 27 balls | ROM (0x4EAEE0, 0x4EA01C, the palette table 0x4E9C84) |
| Its walk and bob | Its picture turns between its stand and walk frames and it bobs 1 px on its own clock: in a step starting at frame s the bob turns at s + 2 and every 8 frames, the picture at s + 5 and every 8 (a running step) or s + 7 and every 16 (a walking step), from its stand frame when the step starts from standing; standing, from the frame the last step ended (e), the bob turns at e + 6 and every 8, the picture at e + 7 and every 16 | the running game |

Not checked on the running game: crossing a map's edge (the follower keeps its tile there); the game asks before surfing and plays the HM
picture, the site's surf has neither, so the ball's frames come as the step onto the water starts.
## Party icons and motion (2026-12-22, v1.1.62; owner: "everything is exact")

Measured frame by frame on the running game (OAM, the icons' VRAM, the rows' place on screen); `js/party_rom.js` says how each is read.

| What | As the game does it | Source |
|---|---|---|
| The icons | Every member's icon flips between its two pictures from the frame the screen opens, by the ROM's animation for its HP (full: 7 / 8 frames; more than half: 9 / 10; more than a fifth: 15 / 16; less: 23 / 24; fainted: holds its first picture). The cursor's icon moves 3 up / 1 down with the animation's command, from the first command that begins once it is the cursor's; HGSS / BW: it also stands 4 px right; CUSTOM: 2 px right of its row | ROM (the pointer table at 0xF076E8) + the running game |
| CUSTOM's rows | The highlighted row slides 8 px left over 8 frames (2, 3, 5, 6, 6, 7, 7, 8 px) and the one left slides back; the screen opens on the slide's first frame | the running game |
| CUSTOM's arrow | Glides to its new row along one curve for every distance (3, 6, 9, 12, 14 .. px of 24), from wherever it is | the running game |
| A new member in CUSTOM's panel | The press's own frame: the rows' colours change, everything else holds (the game spends the frame loading the picture), then all moves on | the running game |

From v1.1.69 (the game's code and RAM read frame by frame, and every frame compared with the running game's picture):

| What | As the game does it | Source |
|---|---|---|
| CUSTOM's rows and arrow | The game's own tweens (its code at 0x8100E40): a cubic ease-out, `256 - (u x u / 256) x u / 256` with `u = 256 - elapsed x 256 / frames`, all truncated; a row goes 0 to -8 px in 12 frames, the arrow between rows in 20, the place on screen `(value + 128) >> 8`. A press stops the rows' clock for its frame; a row whose way changes starts again from where it stands (to 1/256 px), the others carry on; the arrow starts again from its pixel. The press's frame shows the rows where they stood two frames before and the sprites one frame before. Two and three presses 3 to 9 frames apart, and wraps, match the game on every frame | ROM code + the running game |
| The half-loaded picture | On the press's frame the CUSTOM panel shows the old member's picture in the new member's colours (the palette is loaded a frame before the picture) | the running game |
| The fade in | All three styles: the screen's first frame is black; the palette then fades in two frames a step (blended toward black by 14/16, 12/16 .. 2/16, as the game's palette blend: `c + (-c x coeff >> 4)` on each 5-bit colour); the sprites fade a frame behind the rest; from frame 15 it is all there. BW's windows blend over its background on the faded colours | the running game |
| HGSS's HP numbers | Each number right-aligned in three places of 5 px (the font's digit) | the running game |

Not built, with why: the CUSTOM panel's picture plays the species' own front animation each time it changes: the ROM has 154 of these
animations (its table at 0xF07430, one routine of the engine's code each; 84 of them used by the species' front pictures), code to port, not a
table to read. The overworld's 16-frame fade out before the party screen and the black frames while it loads, and the game ignoring presses for
the screen's first 21 frames, are not drawn or kept (the site opens the screen at once).

## Versions

`js/version.js` holds the game's version (`GAME_VERSION`), the only place it is written; the title screen shows `v` + that number in its
bottom-right corner (ROM font, words.js `version`) and the page's line under the picture names it.

- **v1**: the first live release (2026-12-16): catching, the Kanto and Johto story chapters.
- **v1.0.1**: the owner's phone playtest fixes: facing right when walking right, the first rival battle's music from its start, fades
  in place of flashes and cuts between screens and boxes, a Pokemon turning to its chosen facing; the version on the start screen.
- **v1.0.2**: wild Pokemon start 2 to 4 walking steps from the squad ("Wild placement", rule feature `near`).
- **v1.0.3**: PC fullscreen fills the screen; EXPORT SAVE also gives a save link (README.md "v1.0.3").
- **v1.0.4**: a won story battle runs its ROM post-battle script by every path (Pewter's gym guide after Brock; README.md "v1.0.4").
- **v1.0.5**: every boss stage is a ROUT, every foe down ("Objectives", rule feature `rout`); the QUEST TRACKER: the goal and its progress on the
  turn tag in every phase, and VICTORY says why the battle was won ("Objectives").
- **v1.0.6**: trainer battles open a short walk apart, a GAP of 3 to 4 between the sides ("Where a trainer battle starts", rule feature `meet`),
  and are fought on a window of the map cut around the trainers ("The ground a trainer battle is fought on", rule feature `win`).
- **v1.0.7**: customize the touch controls: move, resize, opacity, per orientation (page UI, README.md "Touch controls: the layout editor"; no
  rule of the game changes).
- **v1.0.9**: the quest tracker's fixes: VICTORY says how the battle was really won (a rout on any stage), the turn line TURN n/limit, the
  tag clear of the mark and the acting units ("Objectives").

- **v1.1.0**: the full product: the whole story (Johto to the Hall of Fame, Ultra Violet's Kanto to the Hall of Fame; "The story"); the
  overworld: Poke Balls under ITEM and the trainer's ball block (`ballblock`), wild encounters walking the story's maps (ENCOUNTERS: ROM / LESS /
  OFF), trainers who spot you, the ROM's ground field effects, the catching demonstration and where wild Pokemon live; the Teachy TV and HOW TO
  PLAY; the Mart's ROM music; the Pokemon's own genes, moves, PP, status and held items (`struggle`, `held`, `carry`, `genes`, `sexp`; "Ported
  from tfix-5"). Save schema 10 (8 the story track's stage order, 9 the overworld encounters, 10 the member's fields).
- **v1.1.8**: a trainer battle whose cut window was too small for the trainers grows the window until it fits, in place of the whole map
  ("The window that grows", rule feature `win2`); a list that would cover the unit moves the map instead (no rule changes).
- **v1.1.18**: the POKeDEX ("The Pokedex"; no rule changes).
- **v1.1.22**: the TRAINER CARD ("The trainer card"; no rule changes).
- **v1.1.23**: THE PC ("The PC"; no rule changes).
- **v1.1.24**: the DAY-CARE ("The Day Care"; no rule changes in battle).
- **v1.1.25**: FRIENDSHIP ("Friendship"): a friendship evolution waits for the Pokemon's friendship, not level 20 ("Promotion").
- **v1.1.26**: the WEEKDAY FAMILY ("The Weekday family"; no rule changes in battle).
- **v1.1.27**: the NAME RATER and the MOVE DELETER ("The Name Rater and the Move Deleter"; no rule changes in battle).
- **v1.1.28**: DAY AND NIGHT ("Day and night"): a time-of-day evolution waits for its time ("Promotion").
- **v1.1.29**: the HALL OF FAME's records ("The Hall of Fame"; no rule changes in battle).
- **v1.1.30**: FISHING with the ROM's rods ("Fishing"; no rule changes in battle).
- **v1.1.31**: the BAG's pockets and menus, TMs and HMs taught from the BAG, the party menu and the summary's move order ("The BAG's pockets and
  menus", "TMs and HMs", "The party menu"; the save keeps `run.bagOrder`, `run.reg` and each member's move order, no schema change).
- **v1.1.33**: SoulGold's own bag screen ("The BAG's pockets and menus": The screen; no rule changes).
- **v1.1.34**: the TM / HM discs as the BAG's icons (no rule changes).
- **v1.1.35**: OPTIONS' TEXT SPEED (no rule changes).
- **v1.1.36**: OPTIONS' BUTTON MODE (no rule changes).
- **v1.1.37**: the field moves on the party menu ("The party menu": Field moves; no rule changes in battle).
- **v1.1.38**: BERRY TREES ("Berry trees"; no rule changes in battle).
- **v1.1.39**: IN-GAME TRADES ("In-game trades"; no rule changes in battle).
- **v1.1.40**: MONEY AND COINS IN SCRIPTS ("Money and coins in scripts"; no rule changes in battle).
- **v1.1.41**: THE SLOT MACHINES ("The slot machines"; no rule changes in battle).
- **v1.1.42**: THE SAFARI ZONE ("The Safari Zone"; no rule changes in battle).
- **v1.1.43**: THE BUG-CATCHING CONTEST ("The Bug-Catching Contest"; no rule changes in battle).
- **v1.1.44**: the quick battle draws 4 random Pokemon a side at L15 from a pool of strong ones (the quick battle table: "The quick battle from
  1.1.44"; its suspend record adds `roster: 'r15'`, older records resume as they were).
- **v1.1.45**: OPTIONS' FRAME (no rule changes).
- **v1.1.46**: VERSUS modes (objective.js `captain`, `hill`, `timed`, VERSUS only), PRACTICE, RENTAL SETS, BUILD A SET ("Versus modes, PRACTICE, rental sets and BUILD A SET"). Story, quick battle and saves unchanged.
- **v1.1.47**: SoulGold's OPTIONS: its order, TEXT SPEED INST, SOUND MONO / STEREO, BUTTON MODE LR, AUTORUN, the OPTIONS GUIDE (no rule changes).
- **v1.1.48**: OPTIONS' BAG UI DARK and OW SPEED (no rule changes).
- **v1.1.49**: VOLTORB FLIP ("Voltorb Flip"; no rule changes in battle).
- **v1.1.50**: OPTIONS' SURF MUSIC and BATTLE INTRO (no rule changes).
- **v1.1.51**: OPTIONS' UI DARK on every screen (no rule changes).
- **v1.1.52**: SoulGold's own PARTY screen (no rule changes).
- **v1.1.53**: THE POKéGEAR'S RADIO ("The Pokégear"; no rule changes in battle).
- **v1.1.54**: a Gym won through one of its trainers runs its leader's post-battle script once, not twice (story_mode.js stageCleared; no rule changes).
- **v1.1.55**: OPTIONS' PARTY MENU: SoulGold's HGSS and BW party screens ("The screen" in the party table; no rule changes).
- **v1.1.56**: SoulGold's battle options: LEVEL CAPS, TRAINER SCALING, WILD SCALING, DIFFICULTY ("SoulGold's battle options"; all OFF by default: no rule changes unless turned on).
- **v1.1.57**: OPTIONS' PARTY MENU: SoulGold's third style, CUSTOM ("The screen" in the party table; no rule changes).
- **v1.1.58**: THE POKéGEAR'S MAP, DEXNAV AND TROPHIES ("The Pokégear"; no rule changes in battle).
- **v1.1.59**: the party menu's Pokédex and Move ("The party menu"; held items move between members, no rule changes in battle).
- **v1.1.60**: OPTIONS' UI ANIMATIONS and FOLLOWERS ("UI animations and followers"; both OFF by default, no rule changes).
- **v1.1.61**: GOLDENROD'S SLOT MACHINES ("Goldenrod's slot machines"; no rule changes in battle).
- **v1.1.62**: the party screens' icons and Custom's motion as the running game shows them, the field moves from the ROM's table ("The party
  menu", "Party icons and motion"; no rule changes).
- **v1.1.63**: GOLDENROD'S ROULETTE ("Goldenrod's roulette"; no rule changes in battle).
- **v1.1.64**: the roulette drawn with the ROM's own pictures ("Goldenrod's roulette"; no rule changes).
- **v1.1.65**: the Goldenrod slot machine drawn with the ROM's own pictures and its own show ("Goldenrod's slot machines"; the info box is one page, as the ROM's).
- **v1.1.66**: Reel Time's window drawn with the ROM's own pictures and sprites, at its own timing ("Goldenrod's slot machines"; a blown-up machine now smokes as long as the ROM's does).
- **v1.1.67**: the slot machines' and the roulette's own sounds and fanfares, and Reel Time's music ("Goldenrod's slot machines", "Goldenrod's roulette"; no rule changes).
- **v1.1.68**: the roulette frame by frame as the ROM: Shroomish and Taillow clearing a stuck ball, the wheel's flashes, the blinking selection box, the question over the field and the fades ("Goldenrod's roulette"; no rule changes).
- **v1.1.69**: the follower's own Poke Ball, its walk and bob on the game's clock; the party screen's fade in, half-loaded picture and
  slides as the game's own tweens ("UI animations and followers", "Party icons and motion"; no rule changes).

## The story (Johto part 2: Route 32 .. Jasmine; `story.part.johto-2.json`)

- A ZONE'S STORY IN PARTS (`js/story_parts.js`): `story.manifest.json` regions[z].parts names, in order, part files that each continue the story
  where the one before ends. A part = `{schema 1, zone, part, after: {stage, chapter}, stages, rivals?, nodes, chapters, noStage?}`; its stages,
  rivals, world nodes and chapters are appended to the zone's (a stage's place in the story is its index: `run.cleared` counts them). A part's
  world node names its unlock as a stage id (`need`: it opens once the stages before that one are won); the count is worked out when the part is
  applied, so a stage added earlier in the story (Johto's friend battle, schema 6) moves it along. ONE loader places every part: by `order`, or
  by `after: {stage, chapter}` (pinned straight after the part that owns that chapter; after the zone's own beat file it comes before every
  ordered part), and a chapter's `requires` entry `'@prev'` is the chapter merged just before it. Johto's parts merge as johto-2 (after Violet),
  johto-rockets (order 30), johto-league (order 40). A part that does not fit is left out and reported, and the zone keeps the story it has. Several builders can each add a stretch of the road without editing the same arrays. The same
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
