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
| `index.html` | the page: the Arena's skeleton (header Home / Fullscreen / Controls, touch pad, status and hint lines, live region, Controls panel, ROM error screen) and one canvas |
| `js/world.js` | the world map from the ROM: the region map picture (tiles, tilemap, palette), its nodes (the ROM's map sections and their boxes), the roads (ROM map connections + warps), each route's ROM wild table, the wild draw, the unlock order |
| `story.manifest.json` | the campaign (story v1) + its `world` section (region-map / section / wild-table offsets; each node's id, kind, unlock count, ROM maps, stages, wild map, Center flag, wild-battle field): the starters' lab-script offsets, the rival's three trainerbattle offsets, the map-section name table, and each stage's map, rectangle, warp and trainers (ids, object / step-trigger indexes, script offsets). Numbers only |
| `js/story.js` | reads the story from the ROM: starters (checked), rival per starter, stage names, trainer intro / defeat lines |
| `js/progress.js` | EXP, level-ups, learnsets, evolution, recruits (ROM tables) and the campaign save (schema 2, schema 1 migrated on load, `decodeSave` never throws) |
| `js/campaign.js` / `js/campaign_screen.js` / `js/campaign_game.js` | the campaign state machine around the stage game (title, starter, WORLD MAP, node menu, Pokemon Center, party + member card, deploy, story text, EXP, recruit, wild battles), its ROM-drawn screens, and the wiring |
| `stage.manifest.json` | the quick battle's stage: map 3.5, the rectangle, trainer 19, the squad (species ids + level), SHA-1 checks of what the ROM must contain |
| `screen.golden.json` | FNV-1a 32 hashes of key frames (`tools/pokemonTactics_screen_test.mjs --update` writes it) |
| `js/boot.js` | page glue: ROM load + error screen, the 59.7275 Hz clock, input, fullscreen, Controls panel, live region, the test hook `window.__tacticsHub` |
| `js/game.js` | builds one stage from the ROM: pack, world, ROM art, battle text, units, combat, the model and the renderer (the same in Node and Chrome) |
| `js/model.js` | the state machine: `press` / `pointer` / `tick` / `view`, pure (a model in, a new model + effects out). Holds the sim state, the animation queue, the cursor, menus, camera |
| `js/screen.js` | the renderer: `render(view)` -> a 240x160 RGBA frame, drawn only from ROM assets |
| `js/frame.js` | the frame buffer and text helpers (the Arena hub's Frame, copied) |
| `js/camera.js` | camera follow / centre / glide in 16 px cells |
| `js/words.js` | the ledger of the few words that are not in the ROM, drawn in the ROM font |
| `js/sim.js`, `reach.js`, `terrain.js`, `turn.js`, `foe_ai.js`, `status.js` | the rules: deterministic, seeded, hashable (see `CONTRACT.md`); `status.js` = status conditions, secondary effects, drain / recoil, berries, the phase-start upkeep (RULES.md "Status") |
| `js/field.js`, `trainers_rom.js`, `units.js`, `combat.js` | the ROM side: the map grid, trainer 19's party, the units, damage through the Arena's battle engine |

## How it looks

- Units are each Pokemon's **overworld follower sprite** (`world.ow.walker(GFX.MON | species)`, 32x32, with its ROM walk frames). Their **party icons**
  are used in the windows (unit window, forecast, exchange).
- Reach and attack range dim the map's own pixels in those cells, blinking (the GBA's brightness blend). No colour is painted on.
- Windows, fonts, HP bars, type badges, the "!" emote, messages: the ROM's own (via `battle_ui.js`, `editor_art.js`, `battle_text.js`).

## Controls

Arrows / WASD move the cursor. M (or Z, Enter, Space) is A. N (or X, Backspace, Escape) is B. P is Start (the map menu). Click or tap a cell or a
menu row to choose it. A click or tap also skips a message. Keys and controller buttons can be changed in the Controls panel. Bindings are stored
under `tactics.bindings`.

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

## Tests

Run from the repo root, one at a time:

```bash
node tools/pokemonTactics_rules_test.mjs        # the rules (sim / reach / terrain / AI) with mutants
node tools/pokemonTactics_rom_test.mjs          # the ROM side: stage, trainer, units, combat against the ROM
node tools/pokemonTactics_screen_test.mjs       # key frames of a whole scripted game vs screen.golden.json (--update to rewrite)
node tools/pokemonTactics_rule_audit_test.mjs   # the asset rule: files, manifest keys, drawing, every drawn string accounted for
TACTICS_PORT=8400 TACTICS_CDP=9600 node tools/pokemonTactics_page_test.mjs   # headless Chrome (muted, throwaway profile): keyboard win, tap turn, error screens
node tools/pokemonTactics_campaign_test.mjs    # the campaign: ROM story, progression math, save + corruption, stage sanity, a Node journey
TACTICS_PORT=8400 TACTICS_CDP=9600 TACTICS_BROWSER=1 node tools/pokemonTactics_campaign_test.mjs   # + phone journey: new game, starter, stage 1, reload, CONTINUE, mid-stage reload
node tools/pokemonTactics_world_test.mjs       # the world map: region picture, nodes, roads, unlock order, ROM wild tables, wild battle + recruit, Center, party, save v2 + migration
TACTICS_PORT=8400 TACTICS_CDP=9600 TACTICS_BROWSER=1 node tools/pokemonTactics_world_test.mjs      # + phone journey: world map, Cherrygrove, a wild battle on Route 30, Center, reload, CONTINUE
node tools/pokemonTactics_status_test.mjs      # the status layer on the ROM: move data, burn / frostbite damage, a status move by keys (forecast, ROM lines, icons), upkeep, sleep skip, berry, AI, replay
node tools/pokemonTactics_trainer_test.mjs     # the trainer: ROM looks / figures, the Arena profile read and written back (name + card only), TRAINER screen, marker, battle intro
TACTICS_PORT=8400 TACTICS_CDP=9600 TACTICS_BROWSER=1 node tools/pokemonTactics_trainer_test.mjs    # + cross-app proof: a trainer made on the Arena page shows in Tactics; a change in Tactics shows in the Arena hub
```

`tools/pokemonTactics_play.mjs` is the scripted player the screen, audit and page tests use. Scratch output goes to `TACTICS_OUT` (default
`<tmp>/tactics-out`).

## Differences from the Arena page

- No `coi-serviceworker.js`: the game needs no SharedArrayBuffer. (The Arena hub page does not load it either.)
- No Sound button or volume bar: M1 has no sound.
