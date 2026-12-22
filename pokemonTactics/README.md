# Pokemon Tactics

A Fire Emblem style tactics game built on Pokemon SoulGold v1.1.1, a sibling of Pokemon Arena (`/pokemonarena/`). Served at `/pokemonTactics/`
(`/pokemonTactics.html` redirects there and keeps the query string).

**Every visible pixel is decoded at runtime from the ROM the site already serves** (`/gba/gbaWasm/roms/Pokemon SoulGold (v1.1.1).gba`, verified
by length, header and SHA-256 before anything is drawn), through the Arena's decoders, imported unchanged from `/pokemonarena/js/`. Nothing
ROM-derived is committed here: the stage manifest holds ids, offsets, sizes and SHA-1 checks. The screen test's golden holds FNV hashes, never pixels.
Every player feature is drawn inside the 240x160 picture. The only DOM is the Arena's allowed chrome (`pokemonarena/INAPP.md`).

The rules, with every site choice marked, are in `RULES.md`. The module contracts are in `CONTRACT.md`.

## Files

| File | What it is |
|---|---|
| `index.html` | the page: the Arena's skeleton (header Home / Fullscreen / Controls, touch pad, status and hint lines, live region, Controls panel with its Debug report button, the fullscreen corner buttons (exit, Debug), the PC fullscreen overlay's Debug, ROM error screen) and one canvas |
| `js/catch_demo.js` | the ROM's catching demonstration (FireRed's old man): its Pokemon read from the tutorial routine's code, its timeline (lines, throw, wobbles, the caught song), the ball's arc; played by `town.js` on the special's wait (RULES.md "Teaching the catch") |
| `js/world.js` | the world map from the ROM: the region map picture (tiles, tilemap, palette), its nodes (the ROM's map sections and their boxes), the roads (ROM map connections + warps), each route's ROM wild table, the wild draw, the unlock order |
| `story.manifest.json` | the campaign (story v1) + its `world` section (region-map / section / wild-table offsets; each node's id, kind, unlock count, ROM maps, stages, wild map, Center flag, wild-battle field): the starters' lab-script offsets, the rival's three trainerbattle offsets, the map-section name table, and each stage's map, rectangle, warp and trainers (ids, object / step-trigger indexes, script offsets). Numbers only |
| `js/story.js` | reads the story from the ROM: starters (checked), rival per starter, stage names, trainer intro / defeat lines |
| `js/rom_frlg.js` | THE SECOND ROM (Pokemon Ultra Violet, FireRed's layouts) for the Kanto zone: the pinned fetch + check + Cache Storage, its pack in the Arena engine's shape (species, moves, learnsets, type chart, numbered as Ultra Violet numbers them; abilities / items bridged to SoulGold's by name), FireRed trainers and script text, party icons and battle pictures |
| `js/world_frlg.js` | Ultra Violet's overworld in world_rom.js's shape (maps, tilesets, 2-layer metatiles, people, Centers, connections) + FireRed's region map picture and section grid |
| `js/progress.js` | EXP (the knock-out split: `expSplit`), level-ups, learnsets, evolution, recruits (ROM tables) and the campaign save (schema 9 = schema 8 (schema 7 (schema 6 = schema 5's story state + the MART fields: money, the PC box, nicknames, the dex, Repel, the last Center) + stages by id + manifest sums, play time, the result screens as `after`) + the story track's stage order (Kanto's Route 22 rival before the forest, Johto's friend as stage 0)) + the overworld's wild-step state, an overworld encounter's battle field and the `trainer` battle of a trainer who spotted you; schemas 1-8 migrated on load, `decodeSave` never throws) |
| `js/campaign.js` / `js/campaign_screen.js` / `js/campaign_game.js` | the campaign state machine around the stage game (title + OPTIONS + CONTINUE's summary, the erase question, starter, WORLD MAP, scrolling node menu + stage preview + NEXT, Pokemon Center, BOX, PC, POKe MART, party + the INFO / MOVES summary, deploy, story text, EXP, recruit / catches, wild battles, the other-tab screen), its ROM-drawn screens, and the wiring |
| `stage.manifest.json` | the quick battle's stage: map 3.5, the rectangle, trainer 19, the squad (species ids + level), `team4` (the 4th member each side, 1.1.20), SHA-1 checks of what the ROM must contain |
| `screen.golden.json` | FNV-1a 32 hashes of key frames (`tools/pokemonTactics_screen_test.mjs --update` writes it) |
| `js/boot.js` | page glue: ROM load + error screen, the 59.7275 Hz clock, input, fullscreen, Controls panel, live region, the test hook `window.__tacticsHub` |
| `js/landfit.js` | A PHONE HELD SIDEWAYS (`landFit`): the picture fills the height between the pad columns, the arms give way (52 .. 44 px), the ROM line only where it fits; README "Touch controls: research and decisions" |
| `js/pcfull.js` | FULLSCREEN ON A PC (the whole-number scale rule `pcFullScale`, the overlay + idle cursor `createPcOverlay`) and the page keys (`pageKeyOf`: F fullscreen, - / = volume); README "Volume and fullscreen on a PC" |
| `js/game.js` | builds one stage from the ROM: pack, world, ROM art, battle text, units, combat, the model and the renderer (the same in Node and Chrome) |
| `js/model.js` | the state machine: `press` / `pointer` / `tick` / `view`, pure (a model in, a new model + effects out). Holds the sim state, the animation queue, the cursor, menus, camera |
| `js/screen.js` | the renderer: `render(view)` -> a 240x160 RGBA frame, drawn only from ROM assets |
| `js/anim.js` | the ROM move animations: the Arena's animator (`pokemonarena/js/move_anim.js`, unchanged) played as a Fire Emblem-style cut-in (ANIM ON), for its sounds only (MAP), or not at all (OFF); status animations for their sound (RULES.md "The battle presentation") |
| `js/romlines.js` | ROM lines the battle text table lacks (grew to Lv. / learned / forgot / caught / whited out) and the rival's name, at pinned offsets, checked and searched for, composed at run time |
| `js/frame.js` | the frame buffer and text helpers (the Arena hub's Frame, copied) |
| `js/place.js` | ONE PLACEMENT SYSTEM for every box on the battle map and the formation map (README "Boxes on the map"): where each box goes, and the see-through blend of a box over a unit |
| `js/camera.js` | camera follow / centre / glide in 16 px cells |
| `js/words.js` | the ledger of the few words that are not in the ROM, drawn in the ROM font |
| `js/debug_report.js` / `js/debug_ui.js` | THE DEBUG REPORT (README "Debug report"): the rings the page fills (faults, console lines, input, frames), the report's fields, the battle's replay record; the buttons, the download and the copy (the site's `lib/debugreport.js` for its device / audio / input text and its copy window) |
| `js/version.js` | the game's version (`GAME_VERSION`), the one place the number is written (README "Versions") |
| `js/sim.js`, `reach.js`, `terrain.js`, `turn.js`, `foe_ai.js`, `status.js` | the rules: deterministic, seeded, hashable (see `CONTRACT.md`); `status.js` = status conditions, secondary effects, drain / recoil, berries, the phase-start upkeep (RULES.md "Status") |
| `js/field.js`, `trainers_rom.js`, `units.js`, `combat.js` | the ROM side: the map grid, trainer 19's party, the units, damage through the Arena's battle engine |
| `js/genre.js` / `js/genre_screen.js` | the tactics-genre layer (RULES.md "Genre track"), hooked into model.js / screen.js by fenced `[genre:...]` blocks: map menu rows (STATUS, DANGER, REWIND, SPEED, RETREAT), the END TURN prompt, the turnwheel scrubber, TIME UP, the danger zone, terrain window, initiative strip, objective banner and STATUS panel |
| `js/terrain_fx.js`, `objective.js`, `ai_tags.js`, `danger.js`, `turnwheel.js`, `initiative.js`, `tempo.js`, `genre_stage.js` | pure rules for it: terrain DEF / AVO, chapter objectives, foe AI tags, the danger cells, the rewind stack, the next actors / Speed order, the battle speeds, a stage's objective / extra wild Pokemon / foe cap from `story.manifest.json` |
| `story.beats.kanto-uv.json` | THE STORY of the Kanto zone (schema 1, `js/story_contract.js` BeatFile): 8 chapters (Pallet Town .. Cerulean City), 1-7 walked in the overworld (each a free-roam area of ROM maps, every stage met where the ROM's trainer stands), 8 a run of world-map stages, ended by a ROM var / flag condition, with its beats = ROM triggers (coord / object / sign / map-script entries). Ids, map numbers and var / flag numbers only |
| `story.beats.johto.json` / `js/script_ops_emer.js` | THE STORY of the Johto zone: 6 chapters (New Bark Town .. Violet City, Falkner), SoulGold's own scripts through the Emerald command table (ids, offsets, var / flag numbers only) |
| `story.part.johto-2.json` / `js/story_parts.js` | Johto's story, part 2 (RULES.md "The story (Johto part 2)"): 17 chapters, Route 32 .. Jasmine, with their 43 stages and 21 world nodes, appended to the zone's story at its pinned seam (`story.manifest.json` regions[z].parts; ids, map numbers and var / flag numbers only) |
| `story.part.johto-rockets.json` / `js/story_parts.js` | Johto's later chapters in parts (RULES.md "Johto's later chapters in parts"): the Rockets' span, 7 chapters (Mahogany .. Blackthorn, Clair and the Dragon's Den), merged after the chapters before it. Parts are placed by `order` (or pinned by `after`) and merged by ONE loader |
| `story.part.johto-league.json` | Johto's League part, order 40, 10 chapters after Blackthorn (`'@prev'`): Elm's Master Ball, the Dance Theater and the five Kimono Girls, the Tin Tower and Ho-Oh (Lugia in the Whirl Islands by the Radio Director's answer), Routes 27 and 26, the Victory Road gate and rival, the Elite Four, Lance and the Hall of Fame's map script, then the end credits (`js/credits.js`) |
| `js/story_contract.js` | the pinned interface between the story engine and an engine table / beat file (OpsTable, createVm, Beat, Chapter, Cond, BeatFile) + the conformance checks |
| `js/script_ops_frlg.js` | FireRed's field-script command set (0x00-0xD5), movement codes, trainerbattle layouts, text codes, map-script table address: the engine table for Ultra Violet |
| `js/script_vm.js` | the field-script interpreter: runs the ROM's own event scripts against a story state of ROM vars and flags (plain JSON), every visible effect through a host |
| `js/credits.js` | [credits] the end credits after Johto's Hall of Fame (special 0x12E): the ROM's own credits pages read from its entry table, the HALL OF FAME with each Pokemon's cry, THE END; a pure state machine the story mode plays over the overworld (RULES.md "The end credits") |
| `js/wild_ow.js` | [ow-wild] the story overworld's wild Pokemon: the ROM wild headers (both engines, SoulGold's time of day), the cell's encounter type, the FireRed / Emerald step rules and Repel, the extra wild Pokemon, the battle field cut round the player, the ROM line |
| `js/town.js` | the overworld: the ROM maps walked (collision, ledges, connections, warps, doors), the ROM's people, coord / object / sign / map-script triggers, messages, choices, fades, skip, headless runs |
| `js/scene_screen.js` / `js/scene.js` | the ROM message box's screens (the typewriter); the overworld drawn from the ROM (maps with their connected maps, people and their walk frames, emotes, fades, the Pokemon picture, the yes / no box) and the chapter card |
| `js/beats.js` / `js/story_mode.js` / `js/chronicle.js` | the chapters and their gates; the story mode inside the campaign (NEW GAME into the overworld, battle hand-off to the stages, chapter cards, world-map STORY rows, settle / migration); the Chronicle (EVENTS replay, LOG) |
| `story.lines.golden.json` / `story.scene.golden.json` | SHA-1 of each beat's decoded ROM lines; FNV-1a of each story scene picture (hashes only) |

| `js/curve.js`, `js/fainting.js` | (track A) the early-stage difficulty curve (rules feature `curve`) and the CLASSIC / CASUAL fainting modes; BREAK is sim.js `breaks` (rules feature `break`); the feature scheme is CONTRACT.md "Rule features" |
| `js/support.js`, `js/promote.js` | track B: SUPPORTS (pair points, ranks, the HIT / AVO bonus through the sim) and EVOLUTION AS PROMOTION (which ROM evolution is offered when, the ROM's evolution lines, the scene's timeline); PREPARATIONS' MAP lives in campaign.js (RULES.md "Track B") |
| `js/facing.js`, `js/facing_view.js`, `js/facing_screen.js` | track D: FFT FACING + HEIGHT (rules feature `fh`): side / back HIT, high ground, height-dependent reach, climbing cost; the facing select at WAIT, the forecast marks, the terrain window's height (RULES.md "Track D") |
| `prep.golden.json` | FNV-1a 32 hashes of the PREPARATIONS / PROMOTION / SUPPORTS frames (`tools/pokemonTactics_prep_test.mjs --update`) |
| `js/fog.js`, `waves.js`, `mapx_stage.js`, `mapx_view.js`, `mapx_screen.js`, `rules_features.js` | Track C, the map systems (RULES.md "Track C"), hooked in by fenced `[mapx:...]` blocks: fog of war (sight, hidden foes, the ambush stop), reinforcement waves (arrival, the warning mark, the rout that waits for them), a stage's `fog` / `reinforce` from `story.manifest.json`, and the rule-feature list saves and versus check |
| `genre.golden.json` | FNV-1a 32 hashes of the genre frames (the `tools/pokemonTactics_*_test.mjs` below, `--update`) |

## How it looks

- Units are each Pokemon's **overworld follower sprite** (`world.ow.walker(GFX.MON | species)`, 32x32, with its ROM walk frames). Their **party icons**
  are used in the windows (unit window, forecast, exchange).
- Reach (blue), attack range (red), a foe's reach (purple) and the danger zone (red) TINT the map's own pixels with the GBA's alpha blend toward a
  ROM colour (the Water / Poison type badges' colours, the ROM text red), steady. Every unit has a side mark (a blue / red blend at its feet) and a
  14x4 HP gauge in the ROM HP bar's fill colour. RULES.md "How it looks" has every rule.
- Windows, fonts, HP bars, type badges, the "!" emote, messages: the ROM's own (via `battle_ui.js`, `editor_art.js`, `battle_text.js`).

### Boxes on the map

The owner (a phone screenshot of Pewter Gym's FORMATION): "Swapping is overlapping shit, sometimes in the battle the map gets covered by ui
menu stuff too, it should be transparent when pokemon are behind ui in battle". `js/place.js` places every box drawn over the map -- in battle
and on PREPARATIONS' map -- in one pass (`layout`, called last by model.js `view` and again by campaign.js for the formation's own boxes):

- **(a) No box over another.** Boxes are placed one at a time in a fixed priority; a box only takes a slot that touches no box placed before
  it (the ROM window ring, the type badges, the held item and the tabs count as the box). Priority: the boxes the input reads where they are
  (action / map menu, move / item list, forecast with FIGHT / BACK, catch forecast, facing select's chips, rewind, YES / NO, result), the
  message box, the formation's FIGHT / BACK column and title line, the banners (phase, objective, REINFORCEMENTS, VICTORY), the exchange's
  HP windows, the unit window, the initiative strips (NEXT, CHARGE), the turn tag (with the quest tracker's goal row), the terrain window.
- **(b) Never over what you are looking at.** A slot that would cover the cursor (its ROM ring corners and the {DOWN} arrow over it), the
  selected unit, the aimed cell and every cell the aim hits, the two units of an exchange or the unit a formation swap holds is skipped, so
  the box jumps to the other corner or side first (Fire Emblem's info windows); among the free slots the one covering the fewest units wins
  -- counted where the camera is GOING (`v.camGoal`), so a unit scrolling under a corner while the camera glides never makes a box swap
  corners and back; the cursor is kept clear both where it is drawn and where the camera is going, and a key that moves it sets that goal on
  its own frame (model.js `press` / `goalOf`). When a box would still have to cover something kept, the boxes placed before it try their other slots (`layout`'s
  search: one box moved, then two) and the layout covering the LEAST of what is kept wins, measured by area (a 4-px clip is not a whole
  unit). Slots: the unit window -- the four corners, two middle rows, then any row (2 px apart) down either side; the turn tag -- the four corners, then just inside a top or bottom strip; the terrain window -- the four corners,
  else not drawn; a banner -- five bands; the exchange -- top, bottom, one window over the other down either side, middle rows, then (only when
  clear of everything) each window in a place of its own; the formation's
  FIGHT / BACK -- the four corners; its title line (FORMATION + the stage, or SWAP WITH? while a unit is held: the 48-px message box covered the
  deploy rows) -- as wide as its words, the corners and beside the column; the message box -- the speaker's side, else the other (the whole
  layout is tried both ways and the side leaving fewer boxes out of place wins). The lists the input reads stay where model.js puts them --
  the half away from the unit (sideMenu, movesGeom, forecastGeom) -- now chosen through the same rule: the move list drops its who-chooses tab
  when that tab is what would cover the unit, and FIGHT / BACK under the forecast take the first of six rows (far edge centred / left / right,
  then beside the window), then any row between the window and the far edge, then FIGHT over BACK in a column down either edge -- the first
  clear of the target, the attacker (both at their sprite's width), every unit the aim hits and the cursor with its arrow.
  **The map moves, the list does not go see-through (1.1.8, model.js listCam).** When the move / item / ball list or the forecast is open and
  both of its places would cover the selected unit, its target or the cursor, the camera slides instead (Fire Emblem's map scrolls under its
  windows): the nearest camera within 112 px across and 96 down / up from which the list, placed by its own rule there, covers none of them.
  Only where none does (a map no bigger than the picture) the list stays see-through over the unit. The camera is not the sim: no replay changes.
  `tools/pokemonTactics_uiclear_test.mjs` fails when a list still covers a kept unit after the camera settled and a nearby camera would clear it.
- **(b'') The exchange is framed first.** The camera glides to where the message box and the exchange's two HP windows fit clear of both
  units (`exchangeCam`: centred on the two, else the nearest camera that leaves room), and the exchange's steps wait until it is there; its
  windows and its message open on a picture they do not cover.
- **(c) See-through.** A box with ANY unit (ally or foe) or the cursor under it is blended with the map under it: its FILL (the ROM window's
  white, the message box's white, a party-menu chip's panel shade, FIGHT / BACK's unchosen shade: the colours read off the ROM's own drawing
  of each, where they cover a fifth of the box's interior) becomes the GBA alpha blend 8/16 fill + 8/16 map (`SEE`), inside the window's
  interior only; the ROM ring, the words and their shadow, the icons, the badges and the HP bars stay opaque, so the text reads as before. When no slot is free a box may relax: the exchange's windows and the banners are always
  drawn (over a kept unit if they must, see-through); the facing select's window too; the unit window, the terrain window, the turn tag and
  the formation's title line are left out instead (the unit window only when no layout of the boxes before it leaves it a slot).
- **(d)** The formation map: the map is not moved out from under FIGHT / BACK (Pewter Gym is 208 px wide, the column needs 74 of the 240), so
  the column follows (b) and (c).

Test: `node tools/pokemonTactics_uiclear_test.mjs` (judges what the screens DRAW, not place.js: every ROM window / chip / message box recorded
with the function that drew it; the cursor swept over every cell of Pewter Gym's and two Johto stages' formation maps -- free and with a unit
held for SWAP WITH? -- and of six battle maps in free and select mode, then every step of a scripted battle on each, to the end of its last
exchange and the result; fails on 1.0.5). The independent verify's tests: `node tools/pokemonTactics_uiclear_cases_test.mjs` (its failing cases
on their own: the camera-glide flash, the exchange's boxes over its units, FIGHT / BACK over the attacker, the formation's unit window over the
cursor) and `node tools/pokemonTactics_uiclear_break_test.mjs` (every story stage, every formation map with each unit held; `BREAK_QUICK=1`).

## Controls

Arrows / WASD move the cursor. M (or Z, Enter, Space) is A. N (or X, Backspace, Escape) is B. P is Start (the map menu). Click or tap a cell or a
menu row to choose it. A click or tap also skips a message. Keys and controller buttons can be changed in the Controls panel. Bindings are stored
under `tactics.bindings`.

**The keys list** (`js/ctrlhelp.js`, painted by `boot.js`; the owner: "what button do i hit on pc?" ... "like they can just be read handy on the side on
pc" ... "they are on the bottom, they just read like shit and flip around"). It replaced the one run-on hint sentence under the picture:
- one action a line, the BOUND key as a key cap + plain words (`P` Menu: party, save, map), written for the screen in use (story mode, a story
  scene, reading, menus, the world map, battle, battle lost, VERSUS), in `js/words.js` HINTS.help;
- written for a DEVICE CLASS (keyboard / controller / touch), not for the last input source: a mouse never changes it (the keyboard list stays and
  carries one fixed mouse line), only a real switch of device class does; a rebinding shows at once;
- WHERE (the rule): in a PC window with room, a panel BESIDE the picture (`body[data-keys="side"]`), only when the picture keeps at least the size it
  had with the old line under it (`sideRoom`); otherwise under the picture (`below`, a block that holds its height); in PC fullscreen it sits in the
  right-hand black margin when that is at least 180 px plus a 16 px gap each side (`full`), else it is hidden (`off`); on a touch screen the pad is on
  and the list is hidden, as before. A Hide / Keys button folds it, remembered in `tactics.keyshelp`.
- In the picture, in the ROM font, on a keyboard only: `P: MENU` in the story overworld, `M: NEXT` / `M: CHOOSE` on the loss screen (the bound keys);
  once, on the title: CONTROLS: THE BUTTON AT THE TOP (`tactics.ctlnote` remembers it was seen).
- The Controls panel opens with "What each button does": every action grouped (Moving, Choosing, Menus, Battle, Sound & screen), what it does in
  this game, its keyboard keys (all bound ones), controller button and touch button, read from the live bindings. The shared Arena panel is unchanged;
  the guide is added by this page. Test: `TACTICS_PORT=55300 TACTICS_CDP=55800 node tools/pokemonTactics_ctrlhelp_test.mjs`.

## Volume and fullscreen on a PC

The owner: "having the volume slider handy and full screen can be improved on pc".

- **The volume is one click away**: the Arena's audio bar (`pokemonarena/js/audiobar.js` + `audiobar.css`, unchanged) sits in the header between
  Controls and Fullscreen: a speaker (mute; it shows the muted speaker and says Unmute (O)) and the MASTER slider with its percent. It drives the page's one
  mixer, so it IS the SOUND panel's Master (one stored setting, `tactics.audio`; moving either moves the other at once; a reload keeps both). On a touch
  screen or a window up to 600 px wide it is folded to one speaker button in the header's own row (a tap opens the slider under it, a tap elsewhere closes
  it; a press on the picture that closes it is only that and does not reach the game); the phone's picture, ROM line and pad do not move (measured: `tools/pokemonTactics_controls_test.mjs` prints the same geometry at all 24 phone /
  tablet cells as before). A phone held sideways in fullscreen gets the Arena's floating speaker beside the exit button.
- **Keys** (not game actions, so they are listed in the Controls panel instead of having a row to rebind): **F** fullscreen, **-** / **=** (or + and
  the keypad's - / +) the master volume down / up by 5 %, **O** mute (the Arena's key). None is a default game key, and a key the player binds to a game
  action stays that action's. Esc leaves the browser's fullscreen (the browser's own key; screenfit.js then drops the full layout. Not measured: headless
  Chrome refuses the Fullscreen API, so the tests run the page's full layout, which is what the API's fullscreen shows at the screen's size). When the
  layout is on but the browser is NOT in its own fullscreen (a reload keeps the layout for the tab and the browser can re-enter only from a gesture, which
  Esc is not; or the browser refused), the page takes Esc before the game reads it as B and leaves the layout (boot.js, capture phase; not while a panel,
  a text entry or a key capture has the keyboard). **F11** is the browser's own fullscreen, which the page cannot tell apart from a big window: it gets the
  windowed layout at that size; F is the key for the whole-number layout.
- **Fullscreen on a PC** (`body[data-pcfull="1"]`: no touch pad, the full layout, not a phone held sideways): the whole screen is the picture's, on black,
  no header, no hint lines. THE RULE: the largest WHOLE number of device pixels per GBA pixel that fits, `k = floor(min(W / 240, H / 160))` in device
  pixels, so every GBA pixel is a k x k block (nearest neighbour, never blurred), centred with its corner on a whole device pixel. A whole scale is kept
  while it covers at least 80 % of the limiting side, which every scale from 4x up does; only a screen under 960 x 640 device pixels can fall below it,
  and there the picture fills the room as the windowed page does (screenfit.js). Measured: 1920x1080 -> 6x (1440x960), 1366x768 -> 4x (960x640),
  2560x1440 -> 9x (2160x1440), 1280x720 -> 4x (960x640), 1536x864 at 125 % -> 6x device (1152x768 css). The header becomes a small overlay at the top
  right (Debug -- the Debug report, since Controls is hidden --, mute, slider, exit; 60 px tall; the volume keys' toast sits under it) that shows on a mouse move and fades 2 s after the mouse stops (it stays while the pointer or the keyboard
  is on it); the cursor hides with it. The game keeps the keyboard after entering and leaving. **No double-click** toggle: two clicks on an empty cell already open the
  map menu, and two quick clicks on rows are two choices.
- Tests: `tools/pokemonTactics_pcfs_test.mjs` (Node: the scale rule, the keys; desktop: header order, slider <-> SOUND panel both ways, mute icon, O,
  - / =, a bound key yields, the Controls row, reload; at the five sizes: F in / out, the scale and corner, black, the SCREENSHOT equal to the frame blown up
  k x k, the overlay on a mouse move / hover / idle, the cursor, the overlay's mute and exit, the overlay above the picture and the toast below the
  overlay, Esc out of the layout without a B; a narrow window: a click on the picture that folds the speaker is no game press; phone: the folded speaker,
  nothing else moves).

## Debug report

After a freeze or a glitch: **Controls -> Debug report**. Where Controls is hidden there is a **Debug** button: in fullscreen held sideways
(no header) at the top right corner, the exit button's mirror (the top left is the exit button's and the floating speaker's); in fullscreen on a PC
the overlay's first button (left of the mute button; it shows with the overlay on a mouse move). The page saves ONE file, `pokemon-tactics-debug-<UTC time>.json`, and opens a window with Copy (and Share where the
browser has it) to paste it to the developer. Nothing is sent anywhere: the file is made in the page and downloaded; no ROM bytes are in it
(the ROMs' SHA-256 only). The game is paused while the window is open. Its fields (`js/debug_report.js` REPORT_FIELDS, in this order):

| Field | What it holds |
|---|---|
| `kind`, `v`, `at`, `atMs` | `tactics.debug`, the report format, the time of the press (ISO UTC and ms) |
| `game` | `GAME_VERSION`, `RULES_VERSION`, `GENRE_RULES`, the rule features, the save schema (and the schemas read), the page state, the seed, the zones, story on / off, the account |
| `rom` | each ROM's SHA-256, cached / verified (no bytes) |
| `device` | user agent, platform, language, device pixel ratio, viewport + visual viewport, screen + orientation, touch points, pointer / hover, cores, memory |
| `page` | layout, touch pad, fullscreen (wanted / real / element), the picture's scale, focus, panels open, the versus link, uptime |
| `scene` | the campaign scene and mode, the run (zone, starter, cleared, roster), the overworld map + position, the stage's scene / mode / turn / phase / units, the animation queue, and what holds the clock (a panel, a fade, a move animation) |
| `battle` | THE BATTLE: campaign or quick, its seed, rule features, every sim command, the live sim hash and sim.replay's hash of the same log, and what rebuilds it (the campaign: the run + the battle record as a save keeps it; the quick battle: its suspend record) |
| `save` | the saves as the game stores them (`tactics.campaign.v1`, `tactics.suspend.v1`, the stats), the record it would write now, write counts / failures |
| `settings` | every other `tactics.*` key in localStorage (the bindings among them), the fullscreen wish, the battle speed / ANIM / cursor-sound settings, vibration |
| `errors` | the frames that threw (by where, the first, the last 40, with stacks), the last 60 `console.error` / `console.warn` lines (with stacks), window errors and rejected promises, the sound / animation / account errors |
| `input` | the last 160 presses / taps / clicks / typed keys with the scene each met (a press dropped by a fade or the A-swallow says so), counts by kind, the device last used, the keys held, the gamepads |
| `audio` | the sound system's own `state()` and the move animator's, their errors |
| `timing` | frames, long frames (> 50 ms), frames that hit the 8-step clamp, the last 300 frame intervals and work times, fps, p50 / p95 |
| `site` | the site's `lib/debugreport.js` text (device, display, audio context, input, main thread) |

Replay a report's battle in Node: `node tools/pokemonTactics_debug_replay.mjs <report.json>` (`--json`, `--upto N` for the state after the
first N commands). It builds the game as the page did (the ROMs in `gba/gbaWasm/roms`, `TACTICS_ROM` / `TACTICS_UV`), puts the battle back
through the save path (CONTINUE / RESUME QUICK BATTLE) and checks the sim hash, sim.replay's hash, the command count, the turn / phase and
every unit against the report: exit 0 `REPRODUCED`, 1 `NOT REPRODUCED`, 2 `NOT REPLAYED` (no battle in it / it does not decode here).

## Touch controls: research and decisions

The touch pad (`index.html`'s `<style>`; the Arena's shared `arena.css` / `input.css` are unchanged) is built from documented rules, not taste. Each
rule id below also appears in the comment block in `index.html`, and `tools/pokemonTactics_controls_test.mjs` measures every one of them at 320x568,
360x780, 375x667, 390x844, 412x917, 430x932 (portrait), 568x320, 667x375, 844x390, 932x430 (landscape), 768x1024 and 1024x768 (tablets, which
screenfit.js lays out as portrait), in the normal layout and in fullscreen. Direct touch on the picture stays the first path (tap a unit,
tap a cell, tap a menu row); the pad is the second, for precise cursor work (Apple: "consider letting players tap objects to select them").
Millimetres are converted at 0.1875 mm per CSS px, INFERRED from Google's "48x48dp results in a physical size of about 9mm"; the real figure on a
given phone is not measured.

| Decision | Rule it follows | Source |
|---|---|---|
| S1: d-pad arms, A, B are at least 52 px at every size (portrait 56 / 64, 52 / 56 under 360 px wide, where the page gutter drops to 8 px instead; landscape 52 / 56 where the picture still fills the height, down to 44 / 48 where it would not: js/landfit.js, 1.1.13) | 9.6 mm for serial thumb tapping (Parhi et al. 2006); Apple's 44 pt plus Hoober's "about 20% larger"; Li et al. 2021: 12 mm buttons were 100 % accurate two-thumbed | https://www.telerik.com/docs/default-source/blogs-docs/parhi-mobilehci06-pdf , https://developer.apple.com/design/human-interface-guidelines/game-controls , https://www.uxmatters.com/mt/archives/2017/07/design-for-fingers-touch-and-people-part-3.php , https://arxiv.org/pdf/2110.08753 |
| S2: L, R, INFO, MENU are at least 48 x 48 px | Google "at least 48x48dp"; WCAG 2.5.5 44 x 44; Apple menus at least 28 x 28 pt | https://support.google.com/accessibility/android/answer/7101858 , https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html |
| G1: at least 12 px between targets of different functions (the picture, header and exit buttons included); the four d-pad arms are one control. This takes Apple's padding at its smallest: Apple asks for about 12 pt AROUND each bezelled element, which between two such elements reads as up to 24 pt. Centre to centre the closest pair (A / B, or B / the right arm) is 69-77 px, about 13-14 mm (measured) | Apple "about 12 points of padding around elements that include a bezel" (more than Google's 8dp; NN/g's 2 mm); Delta's d-pad is "only one [mapping] for the entire D-Pad" | https://developer.apple.com/design/human-interface-guidelines/accessibility , https://www.nngroup.com/articles/touch-target-size/ , https://noah978.gitbook.io/delta-docs/skins |
| G2: the map menu opens with its cursor on BACK (`model.js`), so MENU then A, or A then A on an empty cell, goes back and never ends the turn; END TURN always takes a deliberate second choice. MENU also keeps at least 32 px (about 6 mm, my inference from Hoober's 12 mm) from A and B and sits on the d-pad side | NN/g: "consider a confirmation dialog before actions that cannot be undone" (a default on BACK is the lighter form of that guard); Hoober: accuracy is 12 mm at the corners (a 6 mm radius); "design to avoid catastrophic actions" next to frequent ones; Microsoft: targets "that have severe consequences if touched in error should have greater padding" | https://www.uxmatters.com/mt/archives/2017/07/design-for-fingers-touch-and-people-part-3.php , https://learn.microsoft.com/en-us/windows/apps/design/input/guidelines-for-targeting |
| P1: L and R are a mirrored pair: same size, same top, same inset from their own edge, the top row of the controls above the d-pad and A / B | Delta's GBA skin (`"l"` x 0 y 2, `"r"` x 212 y 2, 108 x 30 each, above the d-pad and A / B) and RetroArch's gba.cfg (`l,0.104,0.619` / `r,0.896,0.619`); Apple maps the shoulders to navigate left / right | https://raw.githubusercontent.com/rileytestut/GBADeltaCore/HEAD/GBADeltaCore/Controller%20Skin/info.json , https://raw.githubusercontent.com/libretro/common-overlays/HEAD/gamepads/gba/gba.cfg |
| P2: one top row in both orientations, L, MENU, INFO, R: MENU beside L on the d-pad side, INFO beside R; d-pad on the left, A high and outer, B low and inner. No row is spent above L / R, so on a short phone that height goes to the picture (375x667: 286.5x191 before, 375x250 now; 320x568: 174x116 before, 306x204 now) | RetroArch gba.cfg puts select at L / R's height; Apple: "Place secondary controls, like menus, at the top of the screen" and "players expect to control movement using the left side"; Delta's A / B frames. The literal top of the screen (the header) was rejected: its 48 px row sits 8 px above the picture, under G1 | https://raw.githubusercontent.com/libretro/common-overlays/HEAD/gamepads/gba/gba.cfg , https://developer.apple.com/design/human-interface-guidelines/game-controls |
| P3: nothing off-screen or over the picture, the ROM line included (in landscape it sits under the picture, between the columns); the body keeps its `env(safe-area-inset-*)` padding, so no control is flush with the glass | Apple: "Take into account the device's boundaries and safe areas"; Hoober: "phones are not flat", edges are worse | https://developer.apple.com/design/human-interface-guidelines/game-controls , https://www.uxmatters.com/mt/archives/2017/07/design-for-fingers-touch-and-people-part-3.php |
| P4: landscape: the d-pad and A / B sit at the bottom of their side columns, 12 px above the bottom edge, their centres 13.8-27.5 mm from their lower corner (measured: d-pad 24.4, A 14.8, B 24.4 mm); L / R in the top corners | Li et al. 2021 (two thumbs, landscape): the most comfortable radius is 27.5-41.3 mm, but designers RECOMMEND the secondary zone, 13.8-27.5 mm, as the design area for the stick and the main button, with the stick's centre 9.8-19.4 mm from the left and bottom edges (here 90 px = 16.9 mm and 94 px = 17.6 mm, measured at 844x390); Delta's landscape skin ends A / B 15 pt above the bottom and puts L / R in the top corners | https://arxiv.org/pdf/2110.08753 |
| F1: a pressed button glows well past its own edge | Apple: a press state "they can see even when their finger is covering the control"; buttons fire on touch-down (Apple sample: `minimumPressDuration = 0`) | https://developer.apple.com/design/human-interface-guidelines/game-controls |
| Portrait is the main case | Hoober: of two-handed users, 90 % held the phone upright | https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php |

Done in the controls pass (2026-12-16): **the d-pad rolls** -- page-local in `boot.js` wireDpad, not the shared layer: the four arms are one control,
the direction is the angle of the touch from the pad's centre (a dead zone in the middle keeps the held one), read on every move, so a thumb slides
LEFT -> UP without lifting; presses go through `input.press` / `release` with a per-pointer token, so repeats, `isDown` and the hints are the pad's.
**Haptics**: a 40 ms vibration when a choice is refused (with the ROM's error sound), a toggle in the Controls panel ("Vibrate when a choice is
refused", `tactics.vibrate`, on by default), shown only where `navigator.vibrate` exists (not iOS Safari). The Controls panel's rows are renamed for
this game (`words.js` HINTS.ctl: INFO is "Unit stats (INFO)", L "Next ready unit", MENU "Map menu" -- the shared panel names them for the Arena), the
fullscreen button hands the keyboard back to the picture, and the hint line names the stats key, the long press and the drag. L / R keep their
letters (the game's own text says L / R); their buttons read "L ▶" (next ready unit) and "R STATS".

**Held sideways, the picture comes first (1.1.13, js/landfit.js; the owner on 1.1.10: "WHY THE FUCK IS IT NOT FULL SCREEN??? WE ALREADY DID THIS!!!").**
The Arena's own sideways fullscreen gave the picture the rest of the screen after compact 44 px pads; this page's pad rebuild (2026-12-15) put 52 px arms
in every sideways layout, kept a 44 px band under the picture for the ROM line and snapped the scale down to a whole number (up to 6 %), so on the owner's
phone (2244x1008 at 2.625) the picture was 457x305 css with a 79 px black band. Now, for the touch pad held sideways (normal and fullscreen):
- the picture's room is the whole height the page gives it (fullscreen: the top and bottom edges, only the safe area kept) and the width between the columns;
- the arm is the LARGEST of 52 .. 44 px that still lets the picture fill that height; where even 44 px does not, it is 44 (A / B the arm + 4, their inset
  the arm - 32) and the picture fills the width;
- the exact fit, cut to whole device pixels, drawn nearest neighbour (no whole-scale snap);
- the ROM line takes no height: it sits under the picture where it fits, else it is hidden and the picture is centred in the height (never over it, P3).
Measured by the model (`node tools/pokemonTactics_landfit_test.mjs`), fullscreen: 855x384 (the owner) 533x355 (92 % of the height, was 79 %), 915x412
592x395 (96 %), 851x393 528x352 (90 %), 800x360 478x319 (88 %), 932x430 610x407 (95 %); the normal layout fills its height under the header at every
size 800 px wide and up. Not measured in a browser here (no Chrome on the build machine): the controls test (`tools/pokemonTactics_controls_test.mjs`, S1 now
44 / 48 held sideways) is the browser half. The picture is still width-limited in fullscreen on these phones: filling the last 4-12 % of the height
would need the d-pad or A / B over the picture's edges (P3 forbids it).

## Touch controls: the layout editor

The owner: "Need to be able to customize where the controls are on mobile, resize, etc". `js/padlayout.js` (page UI; its words are `words.js`
HINTS.padEdit; nothing is drawn on the picture). The rules above stay the STANDARD layout, unchanged: a player who never opens the editor gets exactly it.

- **Reached**: Controls > **Edit touch controls** (the row shows only while the touch pad does; a PC has no pad and no row), or a **long press (600 ms)
  on an empty spot** of the page (beside the pad: not a button, the picture, the header or a panel). The game is paused behind it and ignores every
  input, as behind the Controls panel; a tap on a control there chooses its box and never reaches the game.
- **Edit**: every control is a box: L, MENU, INFO, R STATS, the **d-pad as ONE control**, B, A, and **the picture**. Drag a box to move it; resize the
  chosen one by its round corner handle, a two-finger **pinch** (one finger on it) or its **Size** slider (50-200 % of the standard size; the picture
  30-100 % of the largest 3:2 box that fits, kept to a whole number of device pixels per GBA pixel by screenfit.js's SNAP rule); **All sizes**
  (60-160 %); **Opacity** (20-100 %); the picture's **Top / Middle / Bottom** (Bottom: 8 px above the highest control under it, which removes the empty band
  under an upright picture); **Snap** to an 8 px grid with yellow align guides (another control's centre line / top / bottom, the screen's centre line,
  and the mirror of a control's partner: L / R, MENU / INFO, d-pad / A); **Reset** (the standard layout), **Cancel**, **Done**. The panel sits where it
  covers no control (between the columns when held sideways), folds to one row, and moves top / bottom; only its middle scrolls, so its title row
  and Reset / Cancel / Done stay on screen however short the screen is.
- **Play-safety rules** (each refused change says why, on the panel): R1 a control can be hidden (1.1.8: choose it, press Hide), but never lost: the
  editor opens from Controls > Edit touch controls or by holding an empty spot, never from a game control, and a hidden control stays in it as a
  dotted box with its name and "hidden"; choose it and press Show. Each control is somewhere the only touch route to something (L / R turn the box's
  pages, INFO is Release in the box, MENU is START), so the message says so when one is hidden. A hidden control keeps its place (R2 / R3 count it);
  the record writes `hide: true` on it (a field v1 adds; an older build drops it and shows the control). R2 every control lies wholly inside the safe area. R3 no two controls overlap or come
  within 4 px (the fullscreen exit, speaker and Debug corner buttons count): a control dropped onto another moves to the nearest free spot, and with none it goes
  back. A SAVED layout that does not fit the screen it is loaded on (made on a bigger one, or the browser's bar took room) is drawn smaller, every
  size times the same factor down to 0.3 (never under R4), until nothing overlaps; if nothing fits, the standard layout is drawn. The record is not
  changed by that. R4 nothing under 44 x 44 px, each d-pad arm
  included (WCAG 2.5.5, Apple 44 pt). R5 opacity never under 20 %, and a pressed control is drawn fully opaque. Controls MAY lie over the picture.
- **Hit areas are the drawn buttons**: the real `<button>`s are moved (`position: fixed`), so after Done a tap, the rolling d-pad and multi-touch (the
  d-pad held while A is tapped) work exactly where they are drawn. The ROM line under the picture follows it and gives way to a control put over it.
- **Storage** (localStorage, per device): `tactics.padlayout` = `{ "v": 1, "portrait": Layout | null, "landscape": Layout | null }` (null = standard),
  Layout = `{ g, o, items: { dpad | a | b | l | r | menu | info: { x, y, s } }, pic: { x, y, k } }`. **Portrait and landscape are separate**, by
  the screen's shape (wider than tall = landscape; so a tablet held sideways has its own layout, though the stylesheet lays it out as upright):
  the editor edits the current one; Done replaces only the orientation(s) edited (the record is read again first) and keeps in memory exactly what
  it wrote (rounded), so the layout drawn after Done is the one a reload draws; the layout is restored on load and on every rotation. **Done with
  no change writes nothing** (a newer version's record stays; only a record no version can read is removed). **Scaling rule**: x / y are each control's CENTRE as a fraction of the safe area (the viewport less the safe-area insets, the
  header while it shows, and 4 px), so they stretch with another screen; sizes are multiples of the standard size ON THIS PHONE (a thumb does not
  change with the screen), never pixels; then R2 / R3 are applied. **Migration rule**: v1 is the first version; a record with another `v` (or none) or
  that does not parse is not read (the standard layout is used) and stays until Done writes v1; unknown fields are ignored, missing or out-of-range ones
  take the standard value, so a later version may add fields; a v2 must convert v1, never drop it.
- **Taken from** (checked in each one's source or docs, 2026-12-16): **PPSSPP**'s "Edit touch control layout" (`UI/TouchControlLayoutScreen.cpp`:
  drag to move, a per-control scale clamped 0.5-3, Snap to a grid with centre guides, Reset, positions saved as fractions of the layout bounds, a
  visibility screen per control); **Azahar / Citra Android** (`strings.xml`: Edit Layout, Adjust Scale, Global Scale, Adjust Opacity, Toggle Controls,
  Reset Overlay, Done; `InputOverlay.kt` keys saved positions with a `-Portrait` suffix, so portrait and landscape are separate. It saves pixels; this
  page saves fractions, PPSSPP's way); **RetroArch** (`input_overlay_opacity` / `input_overlay_scale`, overlay descriptors in normalized 0-1
  coordinates); **Delta** skins (a portrait and a landscape representation, each placing the game screen with an `outputFrame`: the picture's place is
  part of the layout; the d-pad is one control). Neither PPSSPP (a single-finger Resize mode) nor Citra (sliders) resizes by pinching; the pinch here
  is this page's addition, beside the corner handle and the slider. Lemuroid was not checked.
- Tests: `tools/pokemonTactics_padedit_test.mjs` (Node: migration, cleaning, the scaling rule, settling a pile, the 44 px floor, freeSpot, snap / guides.
  Phone, at 390x844 and 412x915, portrait and landscape: the standard layout untouched, the editor from the Controls panel, presses swallowed and the
  game paused, a real drag / corner resize / pinch / slider, All sizes, Opacity, Hide then Show (R1), picture Top / Middle / Bottom, Done ->
  stored, a tap on the moved A / the resized d-pad reaches the game, multi-touch, every control on screen and none overlapping, elementFromPoint at each
  centre is that button, rotation and reload restore each orientation; the long press, Cancel, a drop onto another control, the fold, Reset + Done,
  fullscreen both ways, a 390x844 layout on 412x915, a mouse drops the pad and the layout. PC: a stored layout changes nothing), and the verify's
  `tools/pokemonTactics_padedit_break_test.mjs` (360x640 to a 768x1024 tablet, upright and sideways, notch insets; drags past every edge and onto
  other controls, smallest / largest sizes, rapid taps while editing, real taps at the centre and 2 px inside each edge, the rolling d-pad,
  multi-touch, rotation mid-edit and mid-drag, corrupt / old / newer records, a big layout on a small screen, the tablet held sideways, the
  picture's SNAP rule, the header buttons and Controls panel, a d-pad held while the editor opens).

## The trainer (shared with the Pokemon Arena account)

Tactics opens the Arena's own profile store (`pokemonarena/js/store.js`, the same IndexedDB) and takes the ACTIVE Arena trainer as the player
(`js/account.js`, `js/trainer.js`): its name, its card's look (the ROM walker, in its ROM colours and hair: `look_paint.js`) and its front figure.
The look is the world-map marker; the front figure and the name stand beside the first PLAYER PHASE banner of every campaign battle. TRAINER (on the
title, and in every town's menu) is an in-picture profile: NAME (the Arena's text entry, `textentry.js`; a real keyboard types), LOOK, COLOURS, HAIR,
FIGURE (left / right, or a tap on the arrows, through the ROM's lists), SAVE, BACK, and the Tactics record (STORY cleared / stages, battles WON and
LOST). SAVE writes back only through `trainer_store.js` (`updateTrainer`: name + card, a compare-and-swap; `createTrainer` when the browser has no
trainer yet), copies the look to `arena.avatar` as the Arena does, and refuses a profile of a newer build (read-only). The battle record is kept
OUT of the profile (`localStorage tactics.stats.v1`, per trainer id) so Tactics never fills the profile's undo ring. The ROM's story lines Tactics
shows hold no player-name buffer (no 0xFD byte in any of them, checked against the ROM), so there is no {PLAYER} slot to fill yet.

## Sound

The Pokemon Arena's sound system (`pokemonarena/js/sound_system.js`: the mixer, the MP2K engine playing the ROM's own song table, the cries, the SOUND panel, the O mute key, the "tap for sound" prompt) is mounted unchanged by `js/audio.js`, which only decides which ROM song each scene plays. Sound starts at the first tap, click or key. SOUND in the title's OPTIONS and in the world map menu opens the panel (master / music / effects volume, mute, soundtrack); the settings live in `localStorage['tactics.audio']` (the Arena keeps its own `arena.audio`).

| Scene | Song (SoulGold song-table index, read from the ROM at run time) | Rule |
|---|---|---|
| Title, starter | 413 MUS-TITLE | music_map.js `title` |
| World map, party | the node's map music: u16 at +16 of its first map's ROM header (New Bark 811, Route 29 818, Cherrygrove 812, Routes 30/31 819, Violet 813, Sprout Tower 844) | pokeemerald MapHeader.music |
| Preparations (deploy, its MAP and ITEMS) | the battle's own song (next row): the ROM starts it with the battle transition, so it plays from the first frame of the battle start and BEGIN goes on with it (no restart) | pokefirered / pokeemerald BattleSetup_Start* -> PlayMapChosenOrBattleBGM |
| Battle | GetBattleBGM by trainer class: wild 887, rival (50) 890, Leader / Elite Four (32 / 31) 889, Champion (38) 895, Rocket (68 / 80) 891, others 888 | ROM code @0x081EFBEC |
| Win | Leader 354, others (and a wild win, INFERRED) 899 | victory handler @0x0808B810 |
| EXP | level-up fanfare 947 / evolved 950, then the victory music | sFanfares |
| Lost | 391 (the ROM's only sad fanfare; a design choice) | music_map.js `defeat` |
| Pokemon Center | heal fanfare 946, then 400 MUS-POKE-CENTER | sFanfares, name table |

Cries: a unit sent out, a unit that faints, a Pokemon that joins (starter, recruit), a STATUS / member / recruit card, the starter at YES / NO. Menu sounds: the ROM's select / back SE on A and B in menus. A D-pad move makes NO sound on any screen (the owner: "the noise on every dpad move"): moving a menu's cursor, the START menu's, a YES / NO's or the battle map's is silent, and the map cursor's tick plays only when CLICK is turned ON in the map menu's OPTIONS (OFF on a fresh profile since v1.1.6; test: `node tools/pokemonTactics_dpad_test.mjs`). A tap on the picture is not always A: a tap that only moves the cursor (the first tap on an empty map cell, on another row of a picker, on a world-map node) is silent, and a tap that picks something is the select sound (`audio.js tapSound`; test: `node tools/pokemonTactics_tapsound_test.mjs`). Test: `node tools/pokemonTactics_audio_test.mjs` (Node + a muted headless Chrome; `TACTICS_NO_BROWSER=1` for Node only). The battle song from the first frame of the battle start (every story stage, both zones, the lab rival played through, a world-map start): `node tools/pokemonTactics_battle_music_test.mjs`.

**The battle presentation's sounds (tfix-4)** are found BY NAME in the ROM's own song-name tables (the SoulGold build keeps the sound-test names: 269
SE names from song 1 at 0x4CC990, 210 music names from song 349 at 0x4CCDC4; `audio.js romSongNames`), so no number is written in the code:

| Moment | Sound | Where it comes from |
|---|---|---|
| The trainers' lines and the send-out | the battle song goes on (the ROM never goes back from the battle song to the trainer's ENCOUNTER music; the story's own scripts play that on the overworld before the hand-off) | ob-music; the encounter table (trainer row +29 -> 0x447620) is still read |
| The enemy phase | the FireRed/LeafGreen arrangement of the battle song (MUS-RG-VS-WILD / -TRAINER / -GYM-LEADER / -CHAMPION; the rival MUS-VS-RIVAL, a villain MUS-VS-AQUA-MAGMA); the two songs take turns, each picking up where it was left (v1.1.3: `audio.js phaseGroup`) | name table; FE's phase music (site choice) |
| The last foe of a trainer stage (of 2+) | the leader's battle song | site choice (FE's boss music) |
| A phase banner | SE-MUGSHOT | name table |
| A step onto a cell / over a ledge | SE-BRIDGE-WALK / SE-LEDGE | name table |
| A miss | se_flee | music_map.js |
| A stat up / down | SE-M-STAT-INCREASE / -DECREASE | name table |
| An item used, a save | se_use_item, se_save | music_map.js |
| Low HP | se_lowhp once when one of your units' drain ends in the red (0 < HP <= max / 5, the Arena's isLowHp); stopped when the exchange ends | the ROM's HandleLowHpMusicChanges rule |
| The send-out | se_ball_open + the cry (a wild one: the cry) | music_map.js, cries |
| The VICTORY banner | the victory music (or the defeat fanfare) starts with it | |
| The EXP bars | SE-EXP as they start, SE-EXP-MAX on each level; the level-up fanfare on the level-up page | music_map.js |
| A recruit | se_ball_throw, then MUS-CAUGHT as a fanfare (it plays to its end) | name table |
| The spoils | the item fanfare, then the victory music | music_map.js `item` |
| A move | its ROM battle animation's own sounds and cries (ANIM ON / MAP) | the animator |

These are SoulGold songs: with the Ultra Violet soundtrack the music falls back to the scene's own key and the named SEs are silent. Test:
`node tools/pokemonTactics_present_test.mjs` (`TACTICS_BROWSER=1` adds the page: the animator loads, a strike plays its cut-in, A ends it).

## Tests

The version (README "Versions"): `node tools/pokemonTactics_version_test.mjs` (Node: the one source, the title's label and its pixels);
`TACTICS_BROWSER=1` adds the phone and desktop page; `TACTICS_BASE=<site>` points the page checks at a deployed site.

The debug report (README "Debug report"): `node tools/pokemonTactics_debug_test.mjs` (Node: the rings, the fields, the replay tool on a quick,
a world-map and a story battle); `TACTICS_BROWSER=1` adds the page (the button, the downloaded file, its replay).

Items and drops (held items, the BAG, a foe's drop, the spoils, the ITEM action): see RULES.md "Items and drops". Tests:
`node tools/pokemonTactics_items_test.mjs` (Node + the screen goldens in items.golden.json), `TACTICS_BROWSER=1` adds the browser journey.

The Teachy TV and HOW TO PLAY (RULES.md): `node tools/pokemonTactics_teachy_test.mjs` (Node; needs the Ultra Violet ROM), `TACTICS_BROWSER=1`
adds the page (phone + desktop). PNGs in `$TACTICS_OUT/teachy`.


THE STORY (Kanto, Ultra Violet; RULES.md "The story"). Each needs `gba/gbaWasm/roms/pokemonUltraViolet.gba` (or `TACTICS_UV`):

```bash
node tools/pokemonTactics_story_decode_test.mjs      # the engine table and beat file against the contract; every beat script statically walked + run headless
node tools/pokemonTactics_story_lines_test.mjs       # each beat's ROM lines vs story.lines.golden.json (SHA-1 only; TACTICS_UPDATE=1 rewrites)
node tools/pokemonTactics_story_gate_test.mjs        # chapters in order on the ROM vars, stage gates, NOT YET, the world map's STORY "!"
node tools/pokemonTactics_teach_test.mjs             # the old man's catching demonstration (ROM code, lines, sounds, START), where wild Pokemon live, the BAG's balls, THROW's reason
node tools/pokemonTactics_story_skip_test.mjs        # START-skipped opening == played opening (vars, flags, beats, run, tile)
node tools/pokemonTactics_story_listmenu_test.mjs    # CERULEAN's badge house: the ROM's scrolling list (specials 0x158 / 0x159) answered, shown again, left
node tools/pokemonTactics_story_edge_test.mjs        # a step off the chapter's maps (a road, a door, a YES that sails off) says why, once a spot
node tools/pokemonTactics_stages_test.mjs            # stat stages: Growl / Screech / Swords Dance stack to -6 / +6 by the ROM ratios; the forecast, unit window and STATUS show the stacked stage
node tools/pokemonTactics_story_island_test.mjs      # the next stage's node can always be gone to after a CONTINUE (Route 20, Route 44)
node tools/pokemonTactics_story_gymbadge_test.mjs    # a Johto Gym won through one of its trainers gives its badge (Morty: Ecruteak's friend comes)
node tools/pokemonTactics_story_oldplace_test.mjs    # an older save opens in its chapter's maps (Union Cave, Route 34, Morty, Blackthorn), not the bedroom
node tools/pokemonTactics_story_sideplace_test.mjs   # side stories left halfway: the main story's place kept, the side story goes on where it was left (SEVII)
node tools/pokemonTactics_menuwalk_test.mjs          # START while walking: the step finishes, then the menu (held direction, wall, script, warp, fade, coord event); every row; the pointer (TACTICS_BROWSER=1: P key, phone MENU, a tap)
node tools/pokemonTactics_story_walk_test.mjs        # Viridian -> Mt. Moon walked: Route 22 rival, forest, gym (intro first), Route 3, Mt. Moon, fossil; the pocket line; refused step pushes back
node tools/pokemonTactics_story_scene_test.mjs       # every story scene picture vs story.scene.golden.json (PNGs written to look at)
node tools/pokemonTactics_story_johto_test.mjs       # JOHTO: the Emerald table + Johto beat file vs the contract, every beat script walked, New Bark .. Falkner played (PNGs), 3 starters, Johto saves k=0..6
node tools/pokemonTactics_story_johto2_test.mjs      # JOHTO PART 2 (story.part.johto-2.json): Route 32 .. Jasmine -- the part vs its shape and seam, every beat script walked + its researched ROM lines, the rival per starter, the road PLAYED from Falkner's save to Jasmine (tools/pokemonTactics_story_autoplay.mjs; PNGs), every save after Falkner continues, (TACTICS_BROWSER=1) each chapter's start on the page = Node
node tools/pokemonTactics_story_rockets_test.mjs     # JOHTO, the Rockets' span: the part, every beat script walked, every stage built and reachable, Mahogany .. Dragon's Den played by the autoplayer (PNGs), saves
node tools/pokemonTactics_story_league_test.mjs      # JOHTO, the League: the part, every beat script walked, every stage built, Dragon's Den .. Hall of Fame played by the autoplayer (PNGs), saves
node tools/pokemonTactics_credits_test.mjs           # the end credits: the ROM's credits table and special 0x12E, the state machine, the Hall of Fame to THE END played (cries, songs, PNGs), START, settle
node tools/pokemonTactics_story_migration_test.mjs   # save schema 5: schemas 1-4 load, story packing, CONTINUE settles a run of k stages
node tools/pokemonTactics_story_pewter_test.mjs      # a won story battle runs its ROM post-battle script by every path (Brock, Misty, Falkner); broken saves repaired
TACTICS_PORT=11300 TACTICS_CDP=12500 TACTICS_BROWSER=1 node tools/pokemonTactics_story_phone_test.mjs   # the opening replayed on the page at 390x844: same state + pictures as Node
```

Preparations, promotion, supports: `node tools/pokemonTactics_prep_test.mjs` (Node + prep.golden.json), `TACTICS_BROWSER=1` adds the page journey.

Run from the repo root, one at a time:

```bash
node tools/pokemonTactics_rules_test.mjs        # the rules (sim / reach / terrain / AI) with mutants
node tools/pokemonTactics_rom_test.mjs          # the ROM side: stage, trainer, units, combat against the ROM
node tools/pokemonTactics_screen_test.mjs       # key frames of a whole scripted game vs screen.golden.json (--update to rewrite)
node tools/pokemonTactics_rule_audit_test.mjs   # the asset rule: files, manifest keys, drawing, every drawn string accounted for
TACTICS_PORT=8400 TACTICS_CDP=9600 node tools/pokemonTactics_page_test.mjs   # headless Chrome (muted, throwaway profile): keyboard win, tap turn, error screens
TACTICS_PORT=9300 TACTICS_CDP=10500 node tools/pokemonTactics_controls_test.mjs   # the touch pad against its rules at 6 sizes x normal / fullscreen, and every button tapped

node tools/pokemonTactics_versus_test.mjs      # VERSUS protocol + lobby in Node: a modified peer refused, forfeit, rematch, squad header
node tools/pokemonTactics_campaign_test.mjs    # the campaign: ROM story, progression math, save + corruption, stage sanity, a Node journey
TACTICS_PORT=8400 TACTICS_CDP=9600 TACTICS_BROWSER=1 node tools/pokemonTactics_campaign_test.mjs   # + phone journey: new game, starter, stage 1, reload, CONTINUE, mid-stage reload
node tools/pokemonTactics_owwild_test.mjs      # [ow-wild] overworld wild Pokemon: ROM headers both zones, seeded replay, ROM / LESS / OFF, Repel, the start, deploy, THROW -> party + dex, back on the tile, schema 8, Escape Rope
node tools/pokemonTactics_world_test.mjs       # the world map: region picture, nodes, roads, unlock order, ROM wild tables, wild battle + recruit, Center, party, save v2 + migration
TACTICS_PORT=8400 TACTICS_CDP=9600 TACTICS_BROWSER=1 node tools/pokemonTactics_world_test.mjs      # + phone journey: world map, Cherrygrove, a wild battle on Route 30, Center, reload, CONTINUE
node tools/pokemonTactics_zones_test.mjs       # the zones: schema-2 manifest (Johto deep-equal + 9 frames vs the pre-zones code), save v4, CHOOSE A STARTING ZONE, Kanto from the ROM (zones.golden.json)
TACTICS_PORT=8400 TACTICS_CDP=9600 TACTICS_BROWSER=1 node tools/pokemonTactics_zones_test.mjs      # + phone journey: the zone list; a stored SoulGold-Kanto run CONTINUEs; NEW GAME -> JOHTO as before
node tools/pokemonTactics_uv_test.mjs          # Kanto from Ultra Violet: the FireRed-layout adapter (rom_frlg.js / world_frlg.js), Oak's starters, the rival per starter, the walkthrough stages, wild tables, music, saves (uv.golden.json)
TACTICS_PORT=8400 TACTICS_CDP=9600 TACTICS_BROWSER=1 node tools/pokemonTactics_uv_test.mjs         # + phone journey: NEW GAME -> KANTO (fetches Ultra Violet) -> Oak's starter -> world -> the lab rival battle -> reload CONTINUE

node tools/pokemonTactics_inplace_test.mjs     # the knock-out EXP split (exact numbers + real replays + a 4-member campaign EXP screen) and attacking where a unit stands / tapping a foe to attack it
TACTICS_PORT=11640 TACTICS_CDP=12840 TACTICS_BROWSER=1 node tools/pokemonTactics_inplace_test.mjs   # + phone journey: real taps, unit -> foe -> forecast -> FIGHT, the unit never moves

node tools/pokemonTactics_status_test.mjs      # the status layer on the ROM: move data, burn / frostbite damage, a status move by keys (forecast, ROM lines, icons), upkeep, sleep skip, berry, AI, replay
node tools/pokemonTactics_trainer_test.mjs     # the trainer: ROM looks / figures, the Arena profile read and written back (name + card only), TRAINER screen, marker, battle intro
TACTICS_PORT=8400 TACTICS_CDP=9600 TACTICS_BROWSER=1 node tools/pokemonTactics_trainer_test.mjs    # + cross-app proof: a trainer made on the Arena page shows in Tactics; a change in Tactics shows in the Arena hub
```

The genre track (RULES.md "Genre track"), one at a time:

```bash
node tools/pokemonTactics_saves_test.mjs       # the saves track: one run per zone (the erase question), schema 5 (stage ids, sums, 4->5), the result screens survive a reload, play time + CONTINUE summary, title rows, node menu, summary pages, BOX, one selection rule + contrast, versus equal squads + seat token
TACTICS_PORT=8400 TACTICS_CDP=9600 TACTICS_BROWSER=1 node tools/pokemonTactics_saves_test.mjs      # + the page: .bad backups x3, the in-picture notes, a refused write, persist(), EXPORT / IMPORT, two tabs (one owns the save), the A-swallow
node tools/pokemonTactics_danger_test.mjs      # danger cells = the union of every foe's reach + strike; SELECT / DANGER row; kept in the save
node tools/pokemonTactics_tempo_test.mjs       # SPEED 1x / 2x / 4x / SKIP change frames only (same end state); SKIP enemy phase <= 25 % of 1x
node tools/pokemonTactics_present_test.mjs     # the battle presentation: attack order, strike / number / miss / faint / VICTORY, typing, send-out, EXP screen, loss, sounds, ROM cut-ins
node tools/pokemonTactics_retreat_test.mjs     # RETREAT, TIME UP at turn 31, Sprout 2F no longer deadlocks, the END TURN prompt and START held (only a press made on the prompt; MENU held never ends the turn)
node tools/pokemonTactics_input_test.mjs       # the controls pass at model level: the press latch, every move's forecast, L / R in it, refusals, lockout, snap, pan, UNITS / MAP
node tools/pokemonTactics_terrain_test.mjs     # terrain DEF / AVO: the forecast is exactly what resolve does over 200 seeds per class
node tools/pokemonTactics_objective_test.mjs   # ROUT / DEFEAT / SURVIVE / HOLD THE MARK / SEIZE: a win and a loss each; banner; STATUS
node tools/pokemonTactics_ai_test.mjs          # AI tags: HOLD never moves, ZONE wakes on entry, BOSS stays home, stranded foes walk, focus fire
node tools/pokemonTactics_turnwheel_test.mjs   # REWIND restores the byte-identical state and cuts the log; charges saved; none in VERSUS
node tools/pokemonTactics_compat_test.mjs      # saves from before the genre rules resume under their own rules (plain); a broken battle costs only that battle; versus refuses other rules
node tools/pokemonTactics_initiative_test.mjs  # the strip = the order foe_ai.js acts in; Speed order with stages
node tools/pokemonTactics_genre_campaign_test.mjs   # the whole campaign scripted on 3 seeds: no battle hangs; every stage ends
node tools/pokemonTactics_break_test.mjs        # (track A) BREAK: a super-effective damaging hit cancels the counter; the forecast mark and the cue; off for version-2 saves
node tools/pokemonTactics_fainting_test.mjs     # (track A) CLASSIC / CASUAL: the picker after the zone; a fainted member leaves for good in CLASSIC
node tools/pokemonTactics_difficulty_test.mjs [seeds] [tries]   # (track A) the curve's stages, and the whole campaign by the scripted player with a Center visit per try
TACTICS_PORT=10440 TACTICS_CDP=11640 node tools/pokemonTactics_genre_page_test.mjs   # headless Chrome, desktop + phone: banner, danger, terrain, STATUS, REWIND, prompt
```

Track C, the map systems (RULES.md "Track C"):

```bash
node tools/pokemonTactics_mapx_test.mjs        # reinforcements (arrival, telegraph, rout waits) + fog of war (sight, hidden foes, ambush) on the sim and the campaign; ft saves (feature mapx); versus feat
```

`tools/pokemonTactics_play.mjs` is the scripted player the screen, audit and page tests use. Scratch output goes to `TACTICS_OUT` (default
`<tmp>/tactics-out`).

## Differences from the Arena page

- No `coi-serviceworker.js`: the game needs no SharedArrayBuffer. (The Arena hub page does not load it either.)
- No Sound button or volume bar: M1 has no sound.

## Versions

The number is written in ONE place, `js/version.js` (`GAME_VERSION`); the title screen draws it small in its bottom-right corner in the ROM
font (the `v` is the words.js ledger's `version` entry), and the line under the picture names it. `tools/pokemonTactics_version_test.mjs`
checks both and that no other file of the game writes the number.

- **v1** (commit 73448c98, live 2026-12-16): the first live release: catching, the Kanto (Ultra Violet) and Johto (SoulGold) story
  chapters, the playtest blocker fixes (see "v1" below).
- **v1.0.1**: the owner's first phone playtest fixes (2026-12-16): the player faces right when walking right; the battle music starts
  when the first rival battle starts; screens and boxes change with the ROM's fades instead of flashing or cutting; a Pokemon turns to
  the facing chosen for it. The version is shown on the start screen from this release on.
- **v1.0.3** (2026-12-16): PC fullscreen FILLS the screen (the owner: "why isnt full screen actually full screen?"): the exact fit of the screen's height or width, drawn
  nearest neighbour (2560x1080 and 1920x1080: 1620x1080), not the whole-number scale under it; and EXPORT SAVE also gives a SAVE LINK ("or when exporting - it
  can provide a link"): the save rides inside the link's #fragment (deflated, never sent to the server), shared from a phone's share sheet or copied on a PC; opening
  it on any device loads that save (the runs it replaces are kept aside). Export save / Import save buttons in the page bar on a wide window.
- **v1.0.4** (2026-12-16): Pewter's gym guide no longer walks you back to Brock after he is beaten (the owner: "I got the bolderbadge and the guyu
  blocking to cerulean is still bringin me to brock"). A won story battle now runs its ROM post-battle script (the trainerbattle's continue script:
  Brock's sets Pewter's scene var 0x406C to 1, which retires the guide's coord events and starts the Running Shoes scene) by EVERY path: in the
  overworld, from the world map's stage row (it used to set the trainer flags first, so the script took the "already beaten" branch: Brock and
  Misty lost their badge scripts there), and after a reload in the battle or on its result screens (the waiting overworld script was lost with the
  page). A save that already lost a script is repaired on CONTINUE: each stage won whose script's effects are missing from the story state (running
  it would move a story var forward, none back, or set a flag not set) has it run once (`S.post` records the stages done, so nothing runs twice).
  The story save also keeps the flags above its bitset (SoulGold's private trainer flags, 0x10000 + trainer), which were dropped before.
  Test: `node tools/pokemonTactics_story_pewter_test.mjs`.
  The paths it covers: Brock won in the gym first try, after a loss and BACK, after a loss and RETRY, from the world map, with a reload
  mid-battle and on the result screens, a save that lost his script, and a world-map replay over such a save; Misty and Falkner the same way.
- **v1.0.2**: wild Pokemon start near the squad (2026-12-16; the owner: "boy the wild pokemon sure start very far away"): in a wild
  battle each wild Pokemon starts 2 to 4 walking steps from the nearest squad cell, never next to it, preferring the ROM's tall grass
  (rule feature `near`, RULES.md "Wild placement"; a battle saved before it keeps the old placement).
  Also in v1.0.2: a volume control one click away in the page bar (mute + master slider, the same setting as the SOUND panel) and a
  better fullscreen on a PC (the owner: "having the volume slider handy and full screen can be improved on pc").
- **v1.0.5**: every boss battle is a ROUT (2026-12-16; the owner: "all pokemon need to die... duh"): the story stages that were DEFEAT
  (Falkner, Sage Li, Brock, the Mt. Moon fossil trainer, Misty) are won only when every foe is down (rule feature `rout`, RULES.md
  "Objectives"; a battle saved before it keeps its DEFEAT). Test: `node tools/pokemonTactics_blockers_test.mjs`.
  Also in v1.0.5, THE QUEST TRACKER (the owner, after Route 3 west -- HOLD THE MARK 7 TURNS -- was won with foes standing: "maybe a tiny little
  quota or quest tracker"): the turn tag carries the battle's goal on its own row, in the player's and the foe's phase -- DEFEAT ALL FOES,
  REACH THE MARK, HOLD THE MARK, SURVIVE -- over its live progress (TURN a/b of a defend / survive stage, FOES n still standing). It sits in the
  corner the turn tag already picks (the one clear of the cursor, the selected unit, the unit window and an open menu; in the foe's phase never the
  top edge, where the NEXT strip is). VICTORY says why the battle was won: ALL FOES DEFEATED, REACHED THE MARK, HELD THE MARK 7 TURNS,
  SURVIVED n TURNS. Seize / defend / survive rules are unchanged. Test: `node tools/pokemonTactics_tracker_test.mjs`.
- **v1.0.6** (2026-12-17):
  - Trainer battles open a short walk apart: your deploy tiles walk up from the stage's ROM entry to a GAP of 3 to 4 from the trainers, no unit
    within 3 cells of a foe (rule feature `meet`, RULES.md "Where a trainer battle starts"); and they are fought on a WINDOW of the ROM map cut
    around where the trainers stand (17x12 up to 20x14, a far-apart pair gets the smallest piece holding them), so the battle no longer starts
    across a whole route (rule feature `win`, RULES.md "The ground a trainer battle is fought on"). A battle saved before either keeps its old field.
    Tests: `node tools/pokemonTactics_meet_test.mjs`, `node tools/pokemonTactics_win_test.mjs`, `node tools/pokemonTactics_afoot_test.mjs` (rule feature `afoot`: every foe can be met).
  - The attack animation's HP boxes show the HP on screen before the strike and drain in the cut-in at the map's drain rate; the scene stays up for
    the drain, the lines, recoil, a drain move's heal and a faint, and a counter or the next hit opens its own cut-in. Test: `node tools/pokemonTactics_hpanim_test.mjs`.
  - THE KEYS LIST (README "The keys list"; the owner: "they are on the bottom, they just read like shit and flip around"): one action a line, per
    screen, beside the picture on a PC window with room (in the side space of a filled PC fullscreen when there is room), the Controls panel's guide.
    Test: `node tools/pokemonTactics_ctrlhelp_test.mjs`.
  - START / MENU while walking in story mode: the step finishes, then the menu opens. Test: `node tools/pokemonTactics_menuwalk_test.mjs`.
  - The Debug report (README "Debug report"): one local JSON file to send after a freeze or a glitch, and a Node replay tool. Test: `node tools/pokemonTactics_debug_test.mjs`.
  - PC fullscreen: Esc leaves the kept layout, the click that folds the speaker is not a game press; the fill rule of v1.0.3 is unchanged.
- **v1.0.7** (2026-12-17): customize the touch controls: move, resize, opacity, per orientation (the owner: "Need to be able to customize where
  the controls are on mobile, resize, etc"). Controls > Edit touch controls, or a long press on an empty spot beside the pad: drag a button, resize
  it (corner handle, pinch, Size), All sizes, Opacity, and the picture's place and size (Bottom closes the empty band between the picture and the
  pad); portrait and landscape each keep their own layout. See "Touch controls: the layout editor". Tests:
  `node tools/pokemonTactics_padedit_test.mjs`, `node tools/pokemonTactics_padedit_break_test.mjs`.
- **v1.0.8** (2026-12-17): in the campaign the number of Pokemon you may deploy follows your badges (the owner: "The amount of pokemon you are
  allowed to have out is based on badges, maybe it goes to 5 pokemon out at a time after misty, maybe later, maybe just part of the campaign"):
  4, and 5 once you hold Misty's Cascade Badge (Johto: the 2nd badge, Bugsy's Hive Badge, the equivalent point; the Johto story does not reach
  it yet). ONE table, `js/deploy_limit.js DEPLOY_BY_BADGES`; a wild battle in the campaign fields as many wild Pokemon as you may deploy, so 5
  after Misty. Quick battle (4 a side from 1.1.20, random L15 from 1.1.44), VERSUS, the Tower, the Trainer Center and online keep 4. The deploy grid reads n/5, PREPARATIONS swaps any two of
  the 5, the EXP screen shows 5 bars (its KO / ASSIST breakdown on a page of its own). Rule feature `deploy5` (RULES.md "The deploy limit"); a
  battle saved before it keeps the members it was saved with, and no older save is refused. Tests: `node tools/pokemonTactics_deploy5_test.mjs`,
  `node tools/pokemonTactics_deploy5_verify_test.mjs`.
- **v1.0.9**: the quest tracker's fixes (an independent verify of v1.0.5, `tools/pokemonTactics_tracker_break_test.mjs`):
  VICTORY says how the battle was REALLY won -- any stage won by downing every foe before its own rule was met says ALL FOES DEFEATED (Route 3
  west won at turn 5 with no foe left had said HELD THE MARK 7 TURNS); the tracker's turn line is the opening banner's, TURN n/30 (the turn limit
  before TIME UP) on DEFEAT ALL FOES and REACH THE MARK stages; the turn tag keeps clear of the mark and of the units of the action being played (a
  walk's whole path, a strike's attacker and target), in the foe's phase its top corners sit under the NEXT strip, and in your phase it never
  covers the unit window's type badges. Tests: `node tools/pokemonTactics_tracker_break_test.mjs`, `node tools/pokemonTactics_tracker_test.mjs`.
- **v1.0.10** (2026-12-17): the boxes over the map (the owner: "Swapping is overlapping shit, sometimes in the battle the map gets covered by ui
  menu stuff too, it should be transparent when pokemon are behind ui in battle"). ONE placement system, `js/place.js` (see "Boxes on the map"),
  for the battle and the formation map: no two boxes overlap; the formation's swap prompt (SWAP WITH?) is the title line's words, not a 48-px
  message box over the bottom rows; the cursor, the selected unit, the aim and the two Pokemon of an exchange are kept clear (the camera frames
  the exchange first), and a box that still sits over a Pokemon is drawn see-through (GBA BLDALPHA on the ROM fill colours). Tests:
  `node tools/pokemonTactics_uiclear_test.mjs`, `node tools/pokemonTactics_uiclear_cases_test.mjs`, `node tools/pokemonTactics_uiclear_break_test.mjs`.
- **v1.1.0** (2026-12-17): the full product, the next minor after v1.0.10 (it holds v1.0.7-v1.0.10 above). Save schema 10, one chain: 8 = the story track's stage order
  (`migrateOrder`), 9 = the overworld encounters (`migrateOwWild`), 10 = the member's own fields (`migrateGenes`); every live version's saves
  (schemas 1-7) load. Rule features added: `ballblock`, `carry`, `curve2`, `genes`, `held`, `sexp`, `struggle` (a battle saved before them keeps its list).
  - THE WHOLE STORY: Johto from Route 32 to the Hall of Fame (Route 32 .. Jasmine, the Rockets' span Mahogany .. Dragon's Den, the League part)
    and Ultra Violet's Kanto from Route 24 / 25 to the Hall of Fame with its own side chapters, each part merged by the one parts loader
    (`js/story_parts.js`); a won story battle's ROM post-battle script runs once by every path (RULES.md "The story").
    Tests: `node tools/pokemonTactics_story_johto2_test.mjs`, `..._story_rockets_test.mjs`, `..._story_league_test.mjs`,
    `..._story_k1k2_test.mjs`, `..._story_k3_test.mjs`.
  - THE TEACHY TV (RULES.md "The Teachy TV and HOW TO PLAY"): the old man's TEACHY TV in KEY ITEMS with the ROM's programs and the site's how-tos;
    a run with no TEACHY TV (Johto; Kanto before the gift) has HOW TO PLAY. Test: `node tools/pokemonTactics_teachy_test.mjs`.
  - SOUND: the POKe MART plays its own ROM map's music; story mode's overworld no longer rings SE-SELECT on every press.
    Test: `node tools/pokemonTactics_martmusic_test.mjs`.
  - THE POKEMON'S OWN (RULES.md "Ported from tfix-5"): Struggle, three more held items on the grid and Exp. Share / Lucky Egg / Everstone off it,
    IVs / nature / gender / ability and EV yields, PP and status carried between battles, the learn-move ask, the Center's MOVE REMINDER, HOME
    heal, BADGES on the trainer card, the stage's EXP. Test: `node tools/pokemonTactics_progress_test.mjs`.
  - THE OVERWORLD, answering the owner's phone playtest ("I bought pokeballs and couldn't use them? ... When am I supposed
    to catch pokemon? ... trainers who want to battle? Wild encounters?"):
    - Poke Balls are listed under the battle's ITEM (after the medicines, the ROM bag's order) as well as THROW; a ball thrown at a trainer's
      Pokemon is blocked as the ROM blocks it (rule feature `ballblock`; RULES.md "Catching").
    - Wild encounters walking the story's ROM maps: tall grass and caves roll the ROM's own wild tables and step rule (both regions, SoulGold's
      time of day), with the wild battle transition, the ROM picture, cry and line; Repel and Escape Rope from the overworld BAG; OPTIONS >
      ENCOUNTERS: ROM / LESS / OFF (RULES.md "Wild Pokemon in the story overworld"). Save schema 9.
    - Trainers who spot you: the ROM's trainer sight ("!", encounter music, the walk up), then the battle; any ROM trainer outside the stages is
      fought where it stands (battle kind `trainer`; RULES.md "Trainers who spot you").
    - Ground field effects: tall grass rustling round the player, people and trainers, footprints in sand, splashes and ripples, ledge
      landings, decoded from each ROM's field-effect tables (RULES.md GROUND FIELD EFFECTS).
    - The catch taught: the Viridian old man's ROM catching demonstration plays; the world map and the overworld show who lives where and how
      they are met; a ball in the BAG says where it is used; a greyed THROW says why (RULES.md "Teaching the catch").
    - One encounter path: an overworld wild battle and a sight battle share one battle field (`game.js owBattleField`, checked by
      `progress.js validOwField`), and an overworld wild battle is the world map's wild battle (`buildWildStage`, the same extra wild Pokemon,
      and v1.0.2's wild placement: they start 2 to 4 walking steps from the squad, rule feature `near`).
  - FIXED AT THE MERGE: the Route 22 rival's curve patch (the story track's, measured again under the v1.1.0 rules: L1 under `act`, 12/12 first
    tries; L2 was 9/12) is behind the new rule feature `curve2`, so a Route 22 battle saved by v1.0.10 or earlier replays with the levels it was played with;
    meet.js places your squad from the nearest standable cell when a stage's entry cell is water (Bond Bridge east); a won stage's story trainers
    get their ROM trainer flags (story_mode.js `setStageFlags`, also on CONTINUE), so Sprout Tower's Sage no longer spots you for a battle you won.
    A trainer who spots you in the overworld (ow-sight) and is also a story beat's trigger no longer replays that beat after you win (story_mode.js
    `stageCleared`: the beat is marked seen), which had shut the Cinnabar Gym quiz doors; and ow-sight's headless run of a stage's other battle beats
    is kept to a stage with ONE battle beat (a gym's leader), so a stage of one beat per trainer (Johto's Rocket Hideout B3F, Route 43, the Radio Tower)
    is as the story had it -- each other trainer beaten and played by talking to it, the B3F grunts telling the passwords that open the door. With v1.0.7-v1.0.10's `deploy5`: a 5-member squad's walled-pocket
    rule moves only the 5th member (sim.js: the story's VERSUS Victory Road map moved a 4th), and a unit whose anchor sits on water it cannot stand on
    starts on the nearest standable cell (reach.js `nearestStandCells`: VERSUS Route 40 threw "no spawn cell"). The badge count (mart.js `badgeStages`)
    counts every gym leader the story now reaches (8 per zone), so Johto's deploy limit reaches 5 at Bugsy's Hive Badge, as deploy_limit.js says.
    With v1.0.10's one placement system (place.js) on the story's new rooms (uiclear BREAK over every story stage): the unit window's width is one number
    (model.js `infoWidth`, the story's 3-digit HP widening) for place.js and screen.js, so a wide window is placed where it is drawn (Lance's room hid a
    unit under it); a key that moves the cursor sets the camera's goal on that same frame (model.js `press` / `goalOf`) and place.js keeps the cursor
    clear both where it is drawn and where the camera is going, so the turn tag and the unit window no longer swap corners for one frame (Route 6,
    Victory Road); when no pair is clear of the exchange's two units, its two windows may each take a place of their own that is clear (S.S. Anne's
    deck), and where none exists at all (Celadon Gym, Lorelei) the BREAK test proves it by an exhaustive search before it excuses the frame; a forecast listing 5 targets closes its rows to 10 px so FIGHT / BACK fit (Lance). The
    touch pad's MENU label outside the overworld is index.html's own again, and the screen-reader line of a move on itself no longer throws.
    Tests at the merge: the story autoplay plays a battle a trainer starts by spotting the player on the way to a warp (it had taken it for a dead
    end); `deploy5_verify_test` runs its sections side by side and stops a bot game at turn 150 (the story's 200+ stages took one pass past 9000 s; the
    Lake of Rage leaves a ground 5th facing a Venusaur across the water, a stand-off the bot played to its 400000th step), compares the 5's falls with the
    first 4's over three seeds (one more allowed), judges a game that does not end against the first 4 (Victory Road's rival never reaches the
    Magikarp on the water, with 5 or 4), and accepts a 5th felled before its first turn (an ally's Earthquake, the bot's choice).
- **v1.1.1** (2026-12-17): a tap that only moves the cursor no longer beeps (the owner's friend on a fresh profile: "it makes a noise every time
  they press a button" at the start of a new game). boot.js handed every tap on the picture to the sound as the A button, so the first tap on an
  empty map cell, on another row of the CLASSIC / CASUAL picker or on a world-map node rang SE-SELECT though it only moved the cursor. Now a tap
  that only points is silent on the map and the cursor sound in a menu; a tap that picks something, and every key and pad button, keep their
  ROM sounds (menus: cursor / select / back; the overworld: the START menu, a message's next page, YES / NO). Test: `node tools/pokemonTactics_tapsound_test.mjs`.
- **v1.1.2** (2026-12-17; the patch after v1.1.1, the tap-sound fix made the same day): the story never puts you where you cannot walk (the owner: "Hitting story button in cerulean city before beating the rival spawns you in the water... it has be soft locked now, I cannot fight the rival anymore"). STORY at a world-map town and CONTINUE enter the overworld at the place the story last kept; a save that kept Cerulean's old chapter start (3.3 (1,18), the river by Route 4, before the v2 fix moved it to (1,21)) landed the player on the water. Now a kept place on water the story cannot SURF on yet, in a wall that is no warp, off its map or shut in with no warp or edge (story_mode.js `stuckAt`) is replaced by the chapter's own start (else the town's spot, else the file's start) and the save is mended there, so a run already stuck that way walks to the rival again on its next STORY or CONTINUE. Test: `node tools/pokemonTactics_story_unstuck_test.mjs` (the owner's place, CONTINUE, kept places, every walked chapter of both zones).
- **v1.1.3** (2026-12-17): the Brock battle glitches (the owner on v1.0.1, on a PC busy with other work: "overlapping sprites during the battle, the
  selection arrow was all wonky and music skipped"). Played on the page in a headless browser: no fault and no stall at full speed; on a slowed CPU,
  frames came 50-200 ms late and the loop then ran up to 8 game ticks in one frame, so the units, the cursor and its arrow leapt across the map; and
  on the SoulGold soundtrack the battle song and its enemy-phase arrangement started over at every phase change. Now each of the two phase songs
  picks up where it was left (the music director's song groups, music.js `play(i, { keep: true })`); a late frame catches up at most 4 ticks
  (debug_report.js `CATCH_UP`; the rest of the time is dropped, so a busy computer slows the game instead of making it jump); the ticks of one frame
  write the save once. Test: `node tools/pokemonTactics_brock_test.mjs`.
- **v1.1.4** (2026-12-17): every battle can be won. Lake of Rage, Dragon's Den and the Victory Road rival opened with foes no unit of yours could
  ever reach (the lake's far shores, the den's far islands; at Victory Road a cliff with no slope down to the rival's party, which holds its
  ground), so once your flyers and swimmers fell those battles could not end until TIME UP. The new rule feature `afoot` (RULES.md "Every foe can
  be met", `meet.js`) opens such a stage on ground that meets every foe, or has each party you could not meet walk up onto your ground; SURVIVE and
  HOLD THE MARK stages are left as they are, and a battle saved before keeps its old opening. `deploy5_verify_test` now FAILS a bot game still on at
  turn 150 (it was excused when the first 4 did not win either). Tests: `node tools/pokemonTactics_afoot_test.mjs`, `deploy5_verify_test`.
- **v1.1.5** (2026-12-17): the world map's wild list only after choosing WILD POKeMON (the owner: "World map has terrible overlap of which wild
  pokemon are there, it should show that after choosing wild pokemon on that stage"). The map cursor no longer opens a WILD POKeMON window over the
  map (it covered nodes and roads in a bottom corner); a node's menu shows who lives there, their levels, the arrival chance and how to catch once
  the cursor is on its WILD POKeMON row, in a window beside the menu whose ROM frame meets the menu's (it lay 6 px over it), 3 Pokemon a row. The
  marks of where wild Pokemon live stay on the nodes. Test: `node tools/pokemonTactics_teach_test.mjs`.
- **v1.1.6** (2026-12-18): no sound on a D-pad move, anywhere (the owner: "the noise on every dpad move"). Before, the arrow keys, the touch
  pad's arrows and a gamepad's D-pad played the cursor sound (SE-SELECT) on every move in the title, OPTIONS, the zone and CLASSIC / CASUAL
  pickers, the START menu, a YES / NO, a world-map node's menu, the battle's action menu and map menu, and on every cell of the battle map
  (CLICK defaulted to ON). Now all of those are silent; CLICK is OFF unless the player turns it on. A, B, the START menu opening, a message's
  next page and a pick keep their sounds. Test: `node tools/pokemonTactics_dpad_test.mjs`.
- **v1.1.7** (2026-12-18): Nugget Bridge (the owner: "I am able to get a nugget over and over and the rocket member keeps saying join rocket over
  and over and the game says 'not yet'"). The Rocket on Route 24 is a step trigger whose battle belongs to the next chapter: every step onto it played
  his whole scene again before the battle was refused. Now the first refusal holds that trigger while its stage waits: a step onto it only steps you
  back, and the note says why (NOT YET / FINISH THIS CHAPTER FIRST: the Cerulean Gym and Misty come first). Also: a counter that faints its
  attacker turned the counter-striker toward an empty cell (face -1), and that unit's next WAIT broke the facing select (found in the Cerulean Gym
  on the owner's save). Tests: `node tools/pokemonTactics_story_nugget_test.mjs`, `pokemonTactics_facing_test`.
- **v1.1.8** (2026-12-18): the audit's small fixes. A list over the map (moves, items, balls, a target, the forecast) that would cover the unit or the cursor slides the map so the list sits clear, where the map's edge allows (`model.js listCam`), in place of going see-through. The touch-controls editor has Hide / Show for one control; a hidden control stays in the editor as a dotted box (R1). The deploy screen's wild list shows 4 foes (6 in two columns) a page and turns its pages, so 7 or more no longer cut names off. Trainer battles whose cut window was too small for the trainers (Viridian Forest north, Misty in Ultra Violet's Kanto, Rocket Hideout B3F, Silph 7F, the Mansion 1F, Victory Road 2F east) now grow the window until it fits (rule feature `win2`; older saves keep the whole map). Pewter's gym guide checked on a real v1.0.3 save. Tests: `node tools/pokemonTactics_uiclear_test.mjs`, `pokemonTactics_padedit_test.mjs`, `pokemonTactics_deploy5_test.mjs`, `pokemonTactics_win_test.mjs`, `pokemonTactics_oldsave_pewter_test.mjs`.
- **v1.1.9** (2026-12-18): the man in CERULEAN's badge house can be left (found playing the owner's Cerulean save). He asks which BADGE to explain
  with FireRed's scrolling list (specials 0x158 ListMenu / 0x159 ReturnToListMenu), which the story did not know: the answer stayed 0, so he
  explained the BOULDERBADGE again and again and the player could never walk away. The list is now a choice of the ROM's own rows (BOULDERBADGE ..
  EARTHBADGE, EXIT; `OPS_FRLG.listMenu`, 6 rows shown at a time), the answer the row, B the ROM's cancel, and it comes back with the cursor where
  it was. A sweep of every person and sign on every Kanto and Johto map (a fresh story; Kanto also the owner's save), answering each choice with
  its default and again with NO / B, found no other talk in a chapter's walkable area that cannot be ended (the Johto ones that loop -- the Porygon
  remote PCs, a move tutor's list -- are on maps no chapter walks). Test: `node tools/pokemonTactics_story_listmenu_test.mjs`.
- **v1.1.10** (2026-12-18): a step off a chapter's maps says why (a hunt for places that feel soft locked, after the Nugget Bridge, Brock and
  Cerulean reports). A chapter walks its own maps, and a road's end, a door or a YES that leads off them was refused with no word at all: the player
  pushed into nothing and stood (Cerulean's road south before Misty, Route 4 into Cerulean before Mt. Moon is done, Lavender's, Celadon's and
  Fuchsia's roads, Diglett's Cave from Route 2, Johto's roads out of Violet). Now a note says why, once for that spot: NOT YET / FINISH THIS
  CHAPTER FIRST where a chapter of the story still to come walks there, else THE STORY IS NOT THIS WAY / THE WORLD MAP IS IN THE MENU (before the
  first Pokemon, the first line alone). Also checked in this hunt: random play from every Kanto chapter, later trainers never spotting the player,
  and every point of both stories having a STORY row or the next stage open. Test: `node tools/pokemonTactics_story_edge_test.mjs`.
- **v1.1.11** (2026-12-18): Export save / Import save on a phone held upright (the owner, on Android: "Needs import and export save buttons on
  vertical"). The header's pair is hidden up to 760 px wide (no room in its one row), so an upright phone had them only in OPTIONS. Now they have a
  row of their own (`index.html` #saveRow) between the touch pad and the ROM line, 40 px tall, the same buttons and the same actions (a file plus a
  save link; a file read back, the runs it replaces kept aside). `boot.js` fit() counts the row under the picture, so the picture gives it the room
  and it never covers a control (checked at 320x568, 360x780, 375x667, 390x844, 412x917; 768x1024 and wider keep the header's pair only). In the
  player's own touch layout the row follows the picture as the ROM line does and gives way to a control put there. Held sideways it stays hidden
  (OPTIONS there). The save link shown in the note when there is no share sheet or clipboard now wraps instead of running off the screen.
- **v1.1.13** (2026-12-18): a phone held sideways fills the screen's height again (the owner, on an Android phone in fullscreen: "WHY THE FUCK IS
  IT NOT FULL SCREEN??? WE ALREADY DID THIS!!!"). The 2026-12-15 pad rebuild had undone the Arena's sideways fill (52 px columns, a 44 px band kept for
  the ROM line, the whole-scale snap). js/landfit.js gives the picture the height first: the arms go 52 .. 44 px, the ROM line shows under the picture
  only where it fits, the exact fit on whole device pixels. The owner's phone: 457x305 -> 533x355 css in fullscreen. See "Touch controls: research and
  decisions". PC fullscreen (v1.0.3's fill) and portrait are unchanged. Test: `node tools/pokemonTactics_landfit_test.mjs`. (1.1.12 was held for the
  stat-stages change, which shipped as v1.1.14.)
- **v1.1.14** (2026-12-18): stat changes show as stacked stages (the owner's report: "the modifier only ever shows -1"). The battle already ran
  Gen III's stages (-6..+6, stacking, the ROM ratios; the ROM lines fell / harshly fell / won't go any lower), but the screens only ever said the
  one change: the forecast read Attack -1 for every Growl, and the unit window showed a bare arrow. Now the forecast also says where the stat lands
  (Attack -1 {RIGHT}-3; NONE {RIGHT}-6 at the limit; Swords Dance +2 {RIGHT}+4), the unit window's arrow carries the furthest stage ({DOWN}3), and
  STATUS shows Accuracy and Evasion both when both are off 0 (Evasion was left out). Display only: the battle rules, saves and replays are the
  same, so a battle saved before it resumes unchanged. Test: `node tools/pokemonTactics_stages_test.mjs`.
- **v1.1.15** (2026-12-18): the next stage can always be gone to (the same hunt). Kanto's Route 20 opens with its first battle while its only
  roads, Seafoam and Cinnabar, wait for later stages (Johto's Route 44 is the same). The story puts the marker there as the chapter starts, but a
  CONTINUE whose marker stood elsewhere (an older save, a save from the world map) showed NEXT ROUTE 20 and every A on it was refused: the main
  story could not go on. Now A on the next stage's own node takes the marker there when no open road does; the marker stays where it was saved
  (a side story there stays playable) and any other node with no road is still refused. Also checked: a save and CONTINUE before 41 story beats
  (Pallet to the S.S. Anne) and after each Kanto chapter replays no scene and gives nothing twice. Test: `node tools/pokemonTactics_story_island_test.mjs`.
- **v1.1.16** (2026-12-18): no more stops after a Johto Gym or an older save (the same hunt). A Gym won through one of its trainers (in Morty's
  Gym a trainer spots the player on the way to Morty) ran that trainer's script and never Morty's own: no Fog Badge, so Ecruteak's friend never
  came and the story stopped until Morty was talked to again, which nothing said. Now the leader's own post-battle script runs when its badge is
  missing (Bugsy, Whitney, Morty and Chuck checked; nothing given twice). A save from before the story mode, CONTINUEd in Union Cave's, Route 34's
  or Morty's chapter, opened in the player's bedroom in New Bark, a region away; it now opens in the chapter's own maps. Blackthorn's opened on
  Clair's platform with the Gym's bridges never built, walled in; it now opens in town. Also checked: every Kanto and Johto stage CONTINUEd from
  an older save opens where the player can walk on. Tests: `node tools/pokemonTactics_story_gymbadge_test.mjs`,
  `node tools/pokemonTactics_story_oldplace_test.mjs`.
- **v1.1.17** (2026-12-18): Export save / Import save always reachable on a phone held upright (the owner, on Android: "Still not seeing the
  export save on mobile vertical"). With a saved custom touch layout (Controls), the v1.1.11 save row followed the picture and hid itself
  whenever it met a control or ran off the screen, so it never showed. It now finds the nearest free spot under the picture, clear of every
  button, and the Controls panel carries Export save / Import save too. On a short phone (568 tall) the row is slimmer so the ROM line stays on
  screen. Test: `node tools/pokemonTactics_saverow_test.mjs`.
- **v1.1.18** (2026-12-18): the POKeDEX. Its own row in the world map's node menu and the overworld START menu. The list of every Pokemon seen
  and caught (a ball beside the caught ones) in seven orders, as Gold / Silver / Crystal and FireRed have them: NUMERICAL, A TO Z, TYPE (L / R
  for the type), HEAVIEST, LIGHTEST, TALLEST, SMALLEST. A opens a Pokemon's entry: its picture, cry, number, name, category, height and weight
  and the ROM's own Pokedex text (SoulGold's in Johto, Ultra Violet's in Kanto); a Pokemon only seen shows ?? as the games do. RIGHT shows its
  AREA: the places on the zone's map whose wild tables hold it. RULES.md "The Pokedex". Test: `node tools/pokemonTactics_dex_test.mjs`.
- **v1.1.19** (2026-12-18): side stories left halfway (the same hunt, side stories played out of order). MEW, 4-POINTS ISLE and BURIED ALIVE
  open long before the main story gets near them. The START menu's WORLD MAP inside one saved the side story's map as the main story's place, so
  the next STORY row or CONTINUE put the main chapter back at its start (the walking since lost) or, for a chapter with no start of its own, on
  the side story's map. Now the main story's place is kept. And a side story walked again started over from its start: the SEVII trip left on
  ONE ISLAND (WORLD MAP, or a save) came back at CINNABAR with BILL gone and the ferry asking for the TRI-PASS, so it could never be finished.
  Now a side story goes on from where it was left (the place is kept in the save). Also checked: 4-POINTS ISLE played to its end right after
  Cerulean, and the main story picks up where it was. Test: `node tools/pokemonTactics_story_sideplace_test.mjs`.
- **v1.1.20** (2026-12-18): the quick battle is 4 a side (the owner's ask). Your squad adds Mareep (L12) to the three starters, and Falkner adds his
  gym's own Bird Keeper Rod's Natu (L10) to his Pidgey, Gligar and Pidgeotto. Everyone starts on a cell of their own, the scripted player plays it
  to a result on every seed tried, and a quick battle suspended before this version still resumes, 3 a side, on the same replay (its save has no
  `team`; a new one says `team: 4`). Test: `node tools/pokemonTactics_quick4_test.mjs`.
- **v1.1.21** (2026-12-18): Johto's end credits. After Lance, the Hall of Fame's ROM script asks for the credits (special 0x12E) and waits;
  they now play: the HALL OF FAME (each Pokemon of the party with its cry, then the whole party), the ROM's own 22 credits pages (SoulGold's
  staff and thanks, read from the ROM) under MUS-CREDITS, then THE END, before the script ends and the story is played through. START skips
  to THE END, B held speeds the pages up. Kanto's credits are not played yet. Test: `node tools/pokemonTactics_credits_test.mjs`.
- **v1.1.22** (2026-12-18): the TRAINER CARD. Its own row in the world map's node menu and the overworld START menu. The card shows the
  trainer's name and picture, money, the POKeDEX count, play time, story progress and the won / lost record, and the zone's eight Gym badges
  in the ROM's own badge pictures (SoulGold's Johto badges in Johto, Ultra Violet's Kanto badges in Kanto), each in colour once its leader is
  beaten and a dim outline before. A, B or a tap close it. RULES.md "The trainer card". Test: `node tools/pokemonTactics_card_test.mjs`.
- **v1.1.23** (2026-12-18): THE PC. A Pokémon Center's PC row opens the games' storage system: 14 boxes of 30 places, each with its name
  on a banner and the zone's own ROM wallpaper (SoulGold's 40 in Johto, FireRed's 16 in Kanto), the Pokémon under the cursor shown with its
  picture, name and level. A on a Pokémon: MOVE (pick it up, put it down in any box or in the party, or SHIFT with the one there), WITHDRAW,
  STORE (a party member), RELEASE (asked, on NO) or CANCEL; on the banner: JUMP, WALLPAPER, NAME. L / R or the arrows turn the boxes. Every
  word and message is the zone ROM's own ("The BOX is full.", "Your party's full!", "Bye-bye, ...!"). The old BOX row is folded into the PC
  row. Old saves keep every stored Pokémon: they fill box 1 on. RULES.md "The PC". Test: `node tools/pokemonTactics_pc_test.mjs`.
- **v1.1.24** (2026-12-18): the DAY-CARE. Johto's Route 34 and Kanto's Route 5 have a DAY-CARE row. Leave a Pokémon there (two in
  Johto, one in Kanto) and it gains 1 EXP for every step you take on the world map (each road counts 128 steps); it never evolves there.
  Taking it back costs $100 plus $100 for each level it grew, and it comes back healed. In Johto two Pokémon left together can make an Egg
  (the games' odds), which the Day-Care Man offers you; carried Eggs hatch at level 5 as you walk. Every line is the zone ROM's own (the
  Day-Care Lady and Man in SoulGold, FireRed's Route 5 man in Ultra Violet). RULES.md "The Day Care". Test:
  `node tools/pokemonTactics_daycare_test.mjs`.
- **v1.1.25** (2026-12-18): FRIENDSHIP. Every Pokémon has its own friendship, as in the games: it rises with each level (+5, +3, +2 as it
  grows) and as you walk the world map, and falls a little when it faints in battle. Pichu, Cleffa, Igglybuff, Golbat, Chansey, Togepi,
  Johto's Eevee and the rest evolve when their friendship is high enough (the ROM's own number: 160 in Johto, 220 in Kanto), not at level 20 as
  before. Goldenrod City's friendship checker and DAISY in Pallet Town tell you how much your first Pokémon likes you, in the ROM's own
  lines. RULES.md "Friendship". Test: `node tools/pokemonTactics_friend_test.mjs`.
- **v1.1.26** (2026-12-18): the WEEKDAY FAMILY. SoulGold's seven brothers and sisters stand on their roads (Monica on Route 40, Tuscany on
  Route 29, Wesley at the Lake of Rage, Arthur on Route 36, Frieda on Route 32, Santos in Blackthorn City, Sunny on Route 37), each with a row
  under their name. Guess their favorite day from the ROM's day list and they give you their item (Sharp Beak, Silk Scarf, Black Belt, Hard
  Stone, Poison Barb, Spell Tag, Magnet), once. Every line is the ROM's own. RULES.md "The Weekday family". Test:
  `node tools/pokemonTactics_weekday_test.mjs`.
- **v1.1.27** (2026-12-18): the NAME RATER and the MOVE DELETER. Goldenrod City (Lavender Town in Kanto) has a NAME RATER row: pick a
  Pokémon and type it a new nickname. Blackthorn City (Fuchsia City in Kanto) has a MOVE DELETER row: pick a Pokémon and one of its moves to
  forget, any move, HMs too. Every line is the ROM's own. RULES.md "The Name Rater and the Move Deleter". Test:
  `node tools/pokemonTactics_services_test.mjs`.
- **v1.1.28** (2026-12-18): DAY AND NIGHT. Johto follows your device's clock: outdoors the map is drawn in morning light, plain by day, and dark
  blue at night (menus and the message box keep their colours). Eevee becomes Espeon by day and Umbreon at night, and the other SoulGold
  evolutions that ask for a time (Gligar, Sneasel, Riolu, Budew, Chingling, Happiny and the rest) wait for it. Kanto has no clock and is unchanged.
  RULES.md "Day and night". Test: `node tools/pokemonTactics_daynight_test.mjs`.
- **v1.1.29** (2026-12-18): the HALL OF FAME's records. Each time you enter the Hall of Fame your party is recorded, and every Pokémon Center
  gets the PC's HALL OF FAME row: look back at each record ("Hall of Fame No. 1" in the ROM's words), each Pokémon with its level. RULES.md "The
  Hall of Fame". Test: `node tools/pokemonTactics_fame_test.mjs`.
- **v1.1.30** (2026-12-18): FISHING. Once the story gives you a rod, A facing water casts it: the dots, then "Oh! A bite!" (Johto) or
  straight to "A Pokémon's on the hook!", and a wild battle with a Pokémon from that water's fishing table. The bite odds and the rods' Pokémon are
  each ROM's own. RULES.md "Fishing". Test: `node tools/pokemonTactics_fish_test.mjs`.
- **v1.1.31** (2026-12-18): the BAG, the party menu and TMs as in the games (the owner's ask: the ROMs' menus, options and conveniences).
  The BAG works as in the games (RULES.md "The BAG's pockets and menus"). One ROM pocket at a time, switched with
  LEFT / RIGHT or a tap on the header; A on an item opens the ROM's item menu (Use, Give, Toss, Register, Cancel, only where each does
  something); TOSS asks how many and NO / YES with the ROM's lines; SELECT moves an item (the order is saved); START sorts the pocket by name,
  type, amount or index; the BAG reopens on the pocket and item it was left on; the TEACHY TV can be registered to SELECT. Test:
  `node tools/pokemonTactics_bag_test.mjs`.
  TMs and HMs teach from the BAG (RULES.md "TMs and HMs"). A on a TM or HM boots it up with the ROM's own lines ("Booted up a TM.", "It
  contained M. Teach M to a Pokemon?"), then the party shows ABLE / NOT ABLE / LEARNED from the ROM's TM / HM table; a free slot learns it at
  once, four moves go through the learn prompt; a TM is used up, an HM is kept. Kanto's TMs, which the Ultra Violet scripts gave to the story
  bag only and the BAG never listed, now show in it. Test: `node tools/pokemonTactics_tm_test.mjs`.
  The party menu (RULES.md "The party menu"): A on a party member opens the ROM's menu (Summary, Switch, Item: Give / Take with the ROM's
  lines, Cancel). On the summary's MOVES page, A on a move and A on another swaps them (their PP too; saved). The title's OPTIONS has the
  battle scene (ANIM ON / MAP / OFF). Test: `node tools/pokemonTactics_party_test.mjs`.
- **v1.1.32** (2026-12-18): Export save / Import save sit in the header beside Controls on a phone held upright, shortened to Export / Import
  on a narrow phone (the owner: "Put export and import at the top, by controls, remove the home back button"). The row under the touch pad is gone,
  and the header has no Home link. Test: `node tools/pokemonTactics_saverow_test.mjs`.
- **v1.1.33** (2026-12-18): the BAG FROM THE ROM (the owner: "THE BAG FROM THE ROMS!!!"). The BAG is now SoulGold's own bag screen,
  read from the ROM: its windows over the sand, the bag picture (a frame for each pocket), the pocket's name in the ROM's top-left window,
  the list in the ROM's right window, the item's icon in the ROM's icon box and its ROM description in the box under it (RULES.md "The BAG's
  pockets and menus"). Test: `node tools/pokemonTactics_bag_test.mjs`.
- **v1.1.34** (2026-12-18): TMs and HMs show the ROM's discs in the BAG, in the colours of their move's type (the expansion's TM / HM
  icons; before, a "?"). Test: `node tools/pokemonTactics_tm_test.mjs`.
- **v1.1.35** (2026-12-18): OPTIONS has TEXT SPEED, as in the games: SLOW, MID (as before) or FAST, for the overworld's message box (kept on the
  device). Test: `node tools/pokemonTactics_textspeed_test.mjs`.
- **v1.1.36** (2026-12-18): OPTIONS has BUTTON MODE, as in the games: NORMAL, or L=A (L does what A does, everywhere; kept on the device).
  OPTIONS now shows six rows at a time at the title's own spacing and scrolls. Test: `node tools/pokemonTactics_textspeed_test.mjs`.
- **v1.1.37** (2026-12-18): the field moves on the party menu, as in the games: a Pokemon's field moves stand above Summary. SWEET SCENT meets a
  wild Pokemon at once, FLY opens the world map, DIG / TELEPORT leave a cave, CUT, STRENGTH, ROCK SMASH, WHIRLPOOL, WATERFALL and HEADBUTT work on
  what is ahead, SURF steps onto the water, SOFT-BOILED / MILK DRINK give HP to another Pokemon, each with the ROM's own lines ("There's nothing to
  cut.", "You can't surf here.", "Can't use that here."). RULES.md "The party menu". Test: `node tools/pokemonTactics_field_test.mjs`.
- **v1.1.38** (2026-12-18): BERRY TREES. Johto's berry trees work as in SoulGold: pick the berries, plant one from the bag in the soft soil,
  put mulch down first, water it with the SQUIRTBOTTLE, and it grows by the device's clock through the ROM's stages (planted, sprouted, taller,
  flowering, berries), each drawn with the ROM's own pictures. Watering gives more berries. RULES.md "Berry trees". Test:
  `node tools/pokemonTactics_berry_test.mjs`.
- **v1.1.39** (2026-12-18): IN-GAME TRADES. The people in Johto and Kanto who offer a Pokémon of theirs for one of yours now trade: say yes, pick the
  Pokémon they asked for from your party, and theirs joins you at the same level with its own nickname and held item. RULES.md "In-game trades".
  Test: `node tools/pokemonTactics_trade_test.mjs`.
- **v1.1.40** (2026-12-18): THE GAME CORNER'S COINS. The ROM's scripts now really take and give money, and the COIN CASE holds coins:
  Celadon's clerk sells 50 or 500 COINS with the MONEY and COINS boxes on screen, the prize windows trade coins for their Pokémon and items,
  and lists with a price column show it in two columns. RULES.md "Money and coins in scripts". Test: `node tools/pokemonTactics_corner_test.mjs`.
- **v1.1.41** (2026-12-18): THE SLOT MACHINES. Celadon's Game Corner machines play with the ROM's reels, odds and payouts: bet up to three coins,
  stop the reels one by one, and RIGHT shows the payouts. RULES.md "The slot machines". Test: `node tools/pokemonTactics_slots_test.mjs`.
- **v1.1.42** (2026-12-18): THE SAFARI ZONE. Pay $500 at the entrance for 30 SAFARI BALLS and 600 steps; wild Pokémon inside are the ROM's
  safari battle (BALL, BAIT, ROCK, RUN) with its own catch and flee odds, and the PA calls you out when the steps or the balls run out.
  RULES.md "The Safari Zone". Test: `node tools/pokemonTactics_safari_test.mjs`.
- **v1.1.43** (2026-12-18): THE BUG-CATCHING CONTEST. National Park's gate starts the contest with your first Pokémon and 30 SAFARI BALLS;
  catch bugs in the park until the PA calls time, then pick one to be judged by the ROM's rules for a stone or an item. Your party comes back as it
  was and the judged Pokémon goes to the PC. RULES.md "The Bug-Catching Contest". Test: `node tools/pokemonTactics_contest_test.mjs`.
- **v1.1.44** (2026-12-19): the quick battle draws 4 random Pokemon a side, all at L15 (the owner: "quick battle should be way more interesting,
  better pokemon, say lvl 15s and have 4 random everytime"). Each new QUICK BATTLE picks 4 different species for you and 4 for Falkner from a pool
  of 53 strong Pokemon of many types (`game.js QUICK_POOL`), each with at least two damaging moves at L15, both sides by the same rule. The draw
  comes from the battle's seed, so a suspended battle resumes on the same eight; an older suspend resumes as it was. Test:
  `node tools/pokemonTactics_quickr_test.mjs`.
- **v1.1.45** (2026-12-19): OPTIONS has FRAME, as in the games: SoulGold's own twenty window frames, read from the ROM, round every window
  (CLASSIC, the site's own ring, stays the default; kept on the device). Test: `node tools/pokemonTactics_textspeed_test.mjs`.
- **v1.1.46** (2026-12-19): VERSUS has MODES, chosen by the host after READY (the owner: "VS mode should [have] multiple modes - check what other modes FFT or FE have done"):
  BATTLE (every foe down), CAPTAIN (KO the other side's first Pokemon), KING OF THE HILL (hold the mark through the other side's turn) and
  5-TURN SCORE (after 5 turns, more Pokemon standing wins), from FFT's Melee, Fire Emblem's Link Arena and Fire Emblem Heroes' Summoner Duels.
  PRACTICE plays any mode against the CPU on your own device. Eight RENTAL SETS of four (READY takes the whole set) and BUILD A SET (pick from
  48 well-known Pokemon, AUTO fills by type, the moves are chosen for you) give a first-time player a squad (RULES.md "Versus modes, PRACTICE,
  rental sets and BUILD A SET"). Test: `node tools/pokemonTactics_vsmodes_test.mjs`.
- **v1.1.47** (2026-12-19): OPTIONS follows SoulGold's own options menu: its order, TEXT SPEED NORMAL / FAST / INST, SOUND MONO / STEREO, BUTTON
  MODE NORMAL / LR / L=A, AUTORUN, and SELECT opens its OPTIONS GUIDE with the ROM's own description of each setting. Test:
  `node tools/pokemonTactics_textspeed_test.mjs`.
- **v1.1.48** (2026-12-19): OPTIONS has SoulGold's BAG UI LIGHT / DARK (DARK draws the hack's own dark bag screen, read from the ROM, with its
  white letters) and OW SPEED 1x / 2x / 3x / 4x (the overworld plays that many frames a tick; R held plays it at 1x). Tests:
  `node tools/pokemonTactics_bag_test.mjs`, `node tools/pokemonTactics_textspeed_test.mjs`.
- **v1.1.49** (2026-12-19): VOLTORB FLIP. The Goldenrod Game Corner's tables play SoulGold's Voltorb Flip: 50 coins a game, turn over the
  cards for coins and find the 2s and 3s without hitting a Voltorb, mark cards with memos, and go on to harder boards or take the coins.
  RULES.md "Voltorb Flip". Test: `node tools/pokemonTactics_vflip_test.mjs`.
- **v1.1.50** (2026-12-19): OPTIONS has SoulGold's SURF MUSIC (ON, the default: the ROM's own surf song while you surf; OFF keeps the map's
  song) and BATTLE INTRO (OFF skips the overworld wild battle's transition). Test: `node tools/pokemonTactics_textspeed_test.mjs`.
- **v1.1.51** (2026-12-22): dark mode for the whole game (the owner: "dark mode for all the ui should be added"). OPTIONS > UI DARK now darkens
  every window, menu, panel, message box and button on every screen (the title, the world map, the overworld, the party, the battle map), with
  light letters; Pokemon, icons and maps keep their colours, and the bag keeps SoulGold's own dark screen. Test:
  `node tools/pokemonTactics_darkui_test.mjs`.
- **v1.1.52** (2026-12-22): the PARTY screen is SoulGold's own, read from the ROM: its background with six slots in two staggered columns, each
  member's icon, name, level, HP bar (in the ROM party palette's green / yellow / red) and HP, the ROM's "Choose a Pokémon." and its CANCEL button
  (taps land on the ROM slots). UI DARK darkens it too. Test: `node tools/pokemonTactics_party_test.mjs`.
- **v1.1.53** (2026-12-22): THE POKéGEAR. Once the game gives it, the START menu has POKéGEAR after the BAG. It opens on SoulGold's radio:
  turn the dial for Oak's Pokémon Talk, DJ Ben's Pokémon Music, Buena's Password (6 PM to midnight) and, at the right time and place, Team
  Rocket and the Unown, each with its own lines and music. RULES.md "The Pokégear". Test: `node tools/pokemonTactics_gear_test.mjs`.
- **v1.1.54** (2026-12-22): a fix behind the scenes. When a Gym trainer stops you on the way to the leader and you win, the leader's after-battle
  script (the badge, the TM) ran twice in the background; it now runs once. Nothing a player saw changed. Test: `node tools/pokemonTactics_story_johto_test.mjs`.
- **v1.1.55** (2026-12-22): OPTIONS > PARTY MENU picks SoulGold's party screen style: HGSS (the default, the screen v1.1.52 brought) or BW,
  both read from the ROM and matched to the running game: each slot's colours for the cursor, a fainted member and a switch, the Poké Balls,
  the gender marks, the HP numbers, every word at the game's own place, BW's see-through windows, and the prompt in the player's FRAME.
  Tests: `node tools/pokemonTactics_party_test.mjs`, `node tools/pokemonTactics_textspeed_test.mjs`.
- **v1.1.56** (2026-12-22): SoulGold's battle options in OPTIONS, each read from the game's own code and off by default: LEVEL CAPS
  (NONE / SOFT / HARD: the game's story caps and its EXP cut), TRAINER SCALING and WILD SCALING (trainers and wild Pokémon set by your party's
  level, as the game sets them) and DIFFICULTY HARD (the game's tougher teams for Gym Leaders, the Elite Four and other bosses).
  RULES.md "SoulGold's battle options". Test: `node tools/pokemonTactics_battleopts_test.mjs`.
- **v1.1.57** (2026-12-22): OPTIONS > PARTY MENU gets SoulGold's third style, CUSTOM: the hack's own list of six rows beside the highlighted
  member's picture, species, level and held item, read from the ROM and matched to the running game pixel for pixel (each row's colours for
  the cursor, a fainted member and a switch, the hopping icon, the boxed FNT mark, the cursor arrow, the picture's shadow, and the member's
  menu alone at the bottom right). UP and DOWN wrap round the list, and B goes back, as in the game. OPTIONS' guide for the row is now the
  ROM's own line. Tests: `node tools/pokemonTactics_party_test.mjs`, `node tools/pokemonTactics_textspeed_test.mjs`.
- **v1.1.58** (2026-12-22): THE POKéGEAR'S MAP, DEXNAV AND TROPHIES. The Pokégear now opens on its apps: press UP for the map (the region map,
  the cursor on where you are, the pad moving it place to place with each place's name), RIGHT for the DexNav (once the game gives it: the
  place's wild Pokémon; pick one you've seen and it hides nearby, marked, for you to walk up to), DOWN for the trophies, LEFT for the radio.
  The trophies are SoulGold's own 121, earned as the ROM earns them: the badges, catching Pokemon and legendaries, the Pokedex, Eggs, TMs,
  evolutions, money, the contest, the rematches and more. The ones for places this game doesn't have (the Battle Tower and the other battle
  facilities) stay locked. RULES.md "The Pokégear". Tests: `node tools/pokemonTactics_gear_test.mjs`, `node tools/pokemonTactics_trophy_test.mjs`,
  `node tools/pokemonTactics_dexnav_test.mjs`.
- **v1.1.59** (2026-12-22): the party menu as SoulGold has it. A member's menu gains POKéDEX (it opens that Pokémon's own entry; B goes to
  the list, B again back to the menu) and the item menu gains MOVE (the held item rides with the cursor to another member: given to one holding
  nothing, or the two items swapped, each with the game's own line). The Custom screen now shows held items as the game does (its own mark
  on the row, the item's icon beside "Held Item") and its lines in its own dark box. Lines name the Pokémon by its nickname, as the game does.
  Tests: `node tools/pokemonTactics_party_test.mjs`, `node tools/pokemonTactics_field_test.mjs`.
- **v1.1.60** (2026-12-22): the last two of SoulGold's OPTIONS rows that mean something here, both OFF by default. UI ANIMATIONS: the
  START menu slides in from the right and a conversation's box rises from below the screen, frame by frame as the game does it. FOLLOWERS:
  your first Pokémon with HP walks behind you in the overworld, in its own sprite from the ROM, a tile behind and turning every corner after
  you (SoulGold's zones; the Kanto zone's ROM has no follower sprites). RULES.md "UI animations and followers". Tests:
  `node tools/pokemonTactics_uianim_test.mjs`, `node tools/pokemonTactics_follow_test.mjs`.
- **v1.1.61** (2026-12-22): GOLDENROD'S SLOT MACHINES. The Goldenrod Game Corner's slot machines play, with SoulGold's own machine (the
  Emerald one): DOWN or R to bet, A to stop each reel, SELECT for the pays. Each machine has its own odds; it may line up a symbol for you,
  REPLAY spins again, POWER lights bolts, and Reel Time with Pikachu can give free spins. RULES.md "Goldenrod's slot machines".
  Test: `node tools/pokemonTactics_slots_emer_test.mjs`.
- **v1.1.62** (2026-12-22): the party screens checked against the running game frame by frame. Every member's icon now flips between its
  two pictures at the speed the ROM gives for its HP (full, more than half, more than a fifth, less, fainted), not only the cursor's; in
  the HGSS and BW styles the cursor's icon stands 4 px right. CUSTOM: the highlighted row slides 8 px out over 8 frames and the one left
  slides back, the arrow glides to its new row along the game's curve (for any distance, and from wherever a glide had got to), and the
  screen holds for one frame as each new member's panel loads, as the game does. The party menu's field moves are now the ROM's own list
  (16 moves: DIVE and SECRET POWER are on it, HEADBUTT is not). RULES.md "The party menu". Tests: `node tools/pokemonTactics_party_test.mjs`,
  `node tools/pokemonTactics_field_test.mjs`.
- **v1.1.63** (2026-12-22): GOLDENROD'S ROULETTE. The Goldenrod Game Corner's two roulette tables play (1 coin and 3 coins a ball), with
  SoulGold's own game: bet on a square, a column or a colour, the ball rolls in and lands where the turning wheel puts it, and a hit pays the
  wager times its multiplier (up to 12). Six balls a board. RULES.md "Goldenrod's roulette". Test: `node tools/pokemonTactics_roulette_test.mjs`.
- **v1.1.64** (2026-12-22): the Goldenrod roulette now looks like the game's: the ROM's own wheel turns with its twelve Pokémon (WYNAUT,
  AZURILL, SKITTY, MAKUHITA), the board has its own headers and icons, and CREDIT, the multiplier and the ball counter are the game's
  pictures, each where the game puts it. RULES.md "Goldenrod's roulette". Test: `node tools/pokemonTactics_roulette_test.mjs`.
- **v1.1.65** (2026-12-22): the Goldenrod slot machine now looks and moves like the game's: the ROM's own machine, reels and shading, the
  bet badges that light, the flashing won line and top lights, the POWER bolt spinning into its meter, the stop buttons, and the screen on the
  right playing its own INSERT, STOP, WIN, LOSE, REEL TIME and BONUS scenes. SELECT opens the game's own info box. RULES.md "Goldenrod's slot
  machines". Test: `node tools/pokemonTactics_slots_emer_test.mjs`.
- **v1.1.66** (2026-12-22): the slot machine's Reel Time is the game's own: its window slides in with Pikachu and the little number machine,
  Pikachu charges up as the numbers slow, then cheers or falls over, and the machine can blow up with the shake, the circling ducks and the
  smoke. RULES.md "Goldenrod's slot machines". Test: `node tools/pokemonTactics_slots_emer_test.mjs`.
- **v1.1.67** (2026-12-22): the Game Corner games now sound like the game's: the slots' coin, stop and payout sounds, the win and jackpot
  fanfares and Reel Time's own music; the roulette's ball rolling, dropping, bouncing and landing, the hit fanfares and the miss. RULES.md
  "Goldenrod's slot machines", "Goldenrod's roulette". Tests: `node tools/pokemonTactics_slots_emer_test.mjs`, `node tools/pokemonTactics_roulette_test.mjs`.
- **v1.1.68** (2026-12-22): the roulette plays frame for frame as the game's: when the ball gets stuck, Shroomish drops in and knocks it on
  (the screen shakes) or Taillow swoops down, carries it and drops it into a free slot, with their cries and sounds; the wheel's colours and
  icons flash for your choice and its rim for a hit; the selection box blinks; the question is asked over the Game Corner with the COINS
  box, and the screen fades in and out as the game's does. RULES.md "Goldenrod's roulette". Test: `node tools/pokemonTactics_roulette_test.mjs`.
- **v1.1.69** (2026-12-22): the follower and the party screen checked against the running game frame by frame. With FOLLOWERS on, the
  follower waits in the Poke Ball it was caught in after a door, a warp or a battle and comes out on the first step (the ball opening, a white
  flash), goes back in as you start to surf, and walks and bobs on the game's own clock. The party screen fades in from black as the game's
  does (all three styles); CUSTOM's panel shows the half-loaded picture on a press's frame, and its rows and arrow now run on the game's own
  slide code, so quick presses match too. HGSS's HP numbers sit where the game puts them; BW's windows blend as the game's do. RULES.md "UI
  animations and followers", "Party icons and motion". Tests: `node tools/pokemonTactics_follow_test.mjs`,
  `node tools/pokemonTactics_party_test.mjs`.

## v1

v1 (commit 73448c98, pushed to prod 2026-12-16) is the first live release with catching: THROW a Poké Ball at a wild foe unit
(`js/catch.js`), the Kanto (Ultra Violet) and Johto (SoulGold) story chapters, and the playtest blocker fixes covered by
`tools/pokemonTactics_v1fix_test.mjs`. The remaining story keeps going after v1.
