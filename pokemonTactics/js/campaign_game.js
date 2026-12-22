// pokemonTactics/js/campaign_game.js -- wires the whole single-player game from the ROM: the shared ROM kit, the story (story.js), the quick battle
// (game.js buildGame, stage.manifest.json), every campaign stage on demand (game.js buildCampaignStage), the campaign state machine (campaign.js)
// and its renderer (campaign_screen.js). Used by boot.js (the page) and by the tests (Node), so both run the SAME game.
//
//   const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest });
//   G.C (campaign.js), G.render(c) -> { width, height, rgba }, G.stage(c) -> { game, model } | null, G.story, G.kit, G.quick, G.region (world.js),
//   G.saveWorld (progress.js decodeSave's world argument), G.looks (trainer.js trainerOptions)
//   G.regions[id] = { id, story, region, stageGame, wildGame } for every zone that loads, G.order (their ids), G.regionErrors (the ones that did not);
//   G.story / G.region / G.stageGame / G.wildGame are the first zone's (Johto)
//   G.press(c, a) / G.pointer(c, ev) / G.type(c, input) / G.tick(c) -> { model, effects }: C's, with THE TEXT ENTRY in front of it: a nameEntry effect
//   opens the Arena's own text entry (textentry.js, charset 'name', at most NAME_MAX letters); while it is open every input goes to it, and its OK hands
//   the name to C.setName. G.entry() is its view (null when closed). G.render(c) draws it over the picture.
//
//   ZONES ON THE SECOND ROM (a region with rom 'uv': Kanto from Pokemon Ultra Violet): such a zone loads only when its ROM is handed over,
//   G.addRom('uv', bytes) (boot.js fetches it when the zone list is opened or a save needs it) or buildCampaignGame({ uv }). Until then it is pending:
//   G.romsWanted() names the ROMs still wanted, G.zones() lists the zones the picker shows ({ id, ready }), G.failRom('uv') drops its zones from the
//   list (the ROM is missing or not the pinned one: the zone is hidden, never offered half-built). A region with `hidden: true` (the SoulGold
//   stand-in Kanto, kept only so a run saved in it still loads) is never listed. Each zone has its own kit (pack, world, pictures, combat):
//   G.regions[id].kit / .pack / .stats; G.packFor(id) is the pack a save of that zone is checked against.
//
// Pure ES module: no DOM, no clock, no storage. NOTHING ROM-DERIVED IS WRITTEN HERE.

import { createDexRom } from './dex_rom.js';   // (dex)
import { createBadgeArt } from './badges_rom.js';   // (card)
import { createBagArt } from './bag_rom.js';   // [bag-rom]
import { createPartyArt, readFieldMoves } from './party_rom.js';   // [party-rom] [field-rom]
import { createSlotArt } from './slots.js';   // (slots)
import { rouletteArt, ROULETTE_ROM } from './roulette.js';   // (roulette) the tables' own pictures
import { slotMachineArt } from './slots_emer_show.js';   // (slots-emer) the Goldenrod machine's own pictures
import { createFrameArt } from './frames_rom.js';   // [frame]
import { darkBegin, darkFinish, darkKit } from './dark_ui.js';   // [darkui]
import { createPcRom } from './pcbox_rom.js';         // (pc) the PC's ROM wallpapers and words
import { buildKit, buildGame, quickRoster, buildCampaignStage, buildWildStage, buildTrainerStage, owBattleField, buildUvKit, fillPlayer, foeNameOf } from './game.js';
import { encounterSong } from './audio.js';                 // (ow-sight) SoulGold's trainer encounter music
import { uvEncounterSong } from './rom_frlg.js';           // (ow-sight) FireRed's (Ultra Violet's) trainer encounter music
import { loadStory, regionIds, regionManifest, sectionName, romText, scaleTrainers } from './story.js';
import { createStoryMode } from './story_mode.js';
import { OPS_FRLG } from './script_ops_frlg.js';
import { OPS_EMER } from './script_ops_emer.js';
import { readTrainer } from './trainers_rom.js';
import { scaleTrainerParty, draw as lvDraw, readLevelCaps } from './battle_opts.js';   // [battleopts]
import { readFrlgTrainer, FRLG, romName } from './rom_frlg.js';
// [curve] begin
import { curveEntry, curveTrainers } from './curve.js';
import { RULE_FEATURES } from './sim.js';   // (a stage game built with no feature set: a new battle's)
// [curve] end
import { loadRegion } from './world.js';
import { romLines } from './promote.js';   // [track-b:promote] the ROM's evolution lines
import { memberUnits } from './units.js';
import { createCampaign } from './campaign.js';
import { createCampaignScreen } from './campaign_screen.js';
import { trainerOptions, NAME_MAX } from './trainer.js';
import { sumOf } from './progress.js';
import { word } from './words.js';
import { createEntrySlot } from '../../pokemonarena/js/textentry.js';
// [genre:stage] begin
import { extraFoes } from './genre_stage.js';
// [genre:stage] end
import { waveWild } from './mapx_stage.js';   // [mapx:stage]
import { pcLines, ballIdOf } from './catch_art.js';   // [catch] (safari) ballIdOf
const SAFARI_BALL_ITEM = 5;   // (safari) SoulGold's SAFARI BALL item (its ball picture: the ball every zone's catches use)
import { createTeachyHost } from './teachy_game.js';   // (teachy) the TEACHY TV / HOW TO PLAY
// [mart] begin
import { stockOf, romFill, SHOP_TEXT, FIELD_TEXT, MART_ROM, martNode, badgesOf, badgeFlags } from './mart.js';   // [t5] (badgesOf)
import { prizeOf, startMoney } from './money.js';
// [mart] end

//   THE STORY: beatFiles[id] (story.beats.<id>.json, boot.js fetches them) gives zone `id` its story mode (story_mode.js) when an engine table for
//   its `engine` is here: opsTables (default { frlg: OPS_FRLG, emer: OPS_EMER }: FireRed's and Emerald's command sets). G.regions[id].storyMode.
/** [B2] FireRed-engine item id -> the battle kit's item id with the same ROM name (case, accents and spacing ignored), 0 when the kit has none. */
const itemKey = (n) => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
export function frlgToKit(rom, K) {
  let map = null;
  return (it) => {
    if (!map) {
      map = new Map();
      if (K) for (let k = 1; k < 2000; k++) { const inf = K.info(k); if (inf && inf.name && !map.has(itemKey(inf.name))) map.set(itemKey(inf.name), k); }
    }
    if (!(it > 0 && it < FRLG.items.count)) return 0;
    return map.get(itemKey(romName(rom, FRLG.items.offset + it * FRLG.items.stride, FRLG.items.nameLen))) || 0;
  };
}
export function buildCampaignGame({ rom, manifest, storyManifest, textManifest = null, kit: kit0 = null, uv = null, beatFiles = null, opsTables = null }) {
  const OPS = { frlg: OPS_FRLG, emer: OPS_EMER, ...(opsTables || {}) };
  const kit = kit0 || buildKit({ rom, textManifest });
  const quick = buildGame({ rom, manifest, kit, team: 4 });   // (quick4) the title's QUICK BATTLE: 4 a side
  // (quick4) an older quick battle suspend (its record has no `team`) resumes on the 3-a-side game it was played on (built when first needed)
  let quick3 = null;
  const quickOld = () => quick3 || (quick3 = buildGame({ rom, manifest, kit, team: 3 }));
  // (quickr) THE QUICK BATTLE NOW: 4 random Pokemon a side at L15, drawn from the battle's seed (game.js quickRoster); the last few are kept
  const quickR = new Map();
  const quickFor = (seed) => {
    const k = seed >>> 0;
    if (quickR.has(k)) return quickR.get(k);
    const g = buildGame({ rom, manifest, kit, roster: quickRoster(k) });
    quickR.set(k, g); if (quickR.size > 4) quickR.delete(quickR.keys().next().value);
    return g;
  };
  // THE ZONES: every region of the story manifest that LOADS (its story and its world from its ROM); one that throws is left out (regionErrors), never
  // offered. The first region of the manifest's order must load (it is the game as it was before the zones: G.story / G.region are its).
  const regions = {}, order = [], regionErrors = {}, kits = { sg: kit }, failed = new Set();
  const all = regionIds(storyManifest), romOf = (id) => regionManifest(storyManifest, id).rom || 'sg', hiddenOf = (id) => !!regionManifest(storyManifest, id).hidden;
  const statsOf = (zk) => {
    const memo = new Map();
    return (m) => {
      // [t5] a member's own genes and moves change its stats: they are part of the key and of the member the stats are read from
      const own = { species: m.species, level: m.level, exp: 0 };
      for (const f of ['iv', 'ev', 'nature', 'ability', 'abilitySlot', 'gender', 'moves']) if (m[f] !== undefined) own[f] = m[f];
      const k = JSON.stringify(own);
      let u = memo.get(k);
      if (!u) { const x = memberUnits(zk.pack, [own])[0]; u = { maxHp: x.maxHp, stats: x.stats, moves: x.moves.map((mv) => ({ id: mv.id, pp: mv.pp, maxPp: mv.maxPp })) }; memo.set(k, u); }
      return u;
    };
  };
  let playerName = word('playerDefault');
  function load(id) {
    const zk = kits[romOf(id)];
    try {
      const st = loadStory(zk.rom, zk.pack, zk.world, storyManifest, id);
      for (const stg of st.stages) for (const s0 of st.starters) stg.trainers(s0.species);     // every stage's ROM trainers and lines read now: a zone that does not load is not offered
      const rg = loadRegion(zk.rom, zk.world, storyManifest, st);
      const named = (list) => (zk.zoneRom ? list.map((t) => ({ ...t, intro: fillPlayer(t.intro, playerName), defeat: fillPlayer(t.defeat, playerName) })) : list);
      // [battleopts] OPTIONS' DIFFICULTY HARD and TRAINER SCALING for this battle (cx.lvs, set when it began: battle_opts.js): a SoulGold trainer
      // with a hard team fights with it (a party the curve already scaled keeps its own); then the party's levels go by the player's party level
      const lvApply = (list, lvs) => (!lvs ? list : list.map((x) => {
        let t = x.trainer;
        if (!t || !Array.isArray(t.party)) return x;
        if (lvs.hard && zk.zoneRom !== 'uv' && Number.isInteger(t.id) && !t.party.some((m) => m.romLevel)) { const h = readTrainer(zk.rom, zk.pack, t.id, { hard: true }); if (h) t = { ...t, party: h.party }; }
        if (lvs.stat > 0) t = { ...t, party: scaleTrainerParty(t.party, lvs.stat, lvDraw(lvs.seed, t.id | 0, 2)) };
        return t === x.trainer ? x : { ...x, trainer: t };
      }));
      regions[id] = {
        id, story: st, region: rg, kit: zk, pack: zk.pack, ui: zk.ui, world: zk.world, rom: romOf(id), hidden: hiddenOf(id), stats: statsOf(zk),
        // [genre:stage] plain: a battle saved before the genre rules (sim.js RULES_VERSION): the old unit list (no foe cap, no extra wild Pokemon) and the old rules
        // [curve] feat: the rules features the battle is played under (sim.js RULE_FEATURES; a saved battle: its own) -- 'curve' patches the entry (curve.js)
        // [mapx:stage] fog + waves only when the battle's features hold 'mapx' (a battle saved before it: none)
        // [catch] cx = { dex, barred, dungeon } (campaign.js stageGameOf): the battle's dex snapshot, the starter families, a dungeon map (read only under 'catch')
        stageGame: (i, starter, members, bag = null, plain = false, feat = RULE_FEATURES, cx = {}) => { const e0 = st.stages[i].entry, e = curveEntry(id, e0, plain ? [] : feat); return buildCampaignStage(zk, { entry: e, trainers: lvApply(named(curveTrainers(id, e0, st.stages[i].trainers(starter), plain ? [] : feat, (t, lv) => scaleTrainers(t, lv, zk.pack))), cx && cx.lvs), members, bag, extra: plain ? [] : extraFoes(e, rg, i), plain, feat, mapx: plain || !(feat || []).includes('mapx') ? null : { wild: waveWild(e, rg, i) }, ...(cx || {}) }); },
        wildGame: (nodeIdx, foes, members, bag = null, plain = false, feat = RULE_FEATURES, cx = {}, field = null) => buildWildStage(zk, { field: field ? { id: 'wild-story', ...field } : rg.nodes[nodeIdx].field, foes, members, bag, plain, feat, ...(cx || {}) }),   // [story:k3] (field: a legendary's own field)
        // [ow-wild] a story-overworld encounter: the field cut round the player (wild_ow.js owField: { map, rect, player, foe })
        owWildGame: (owf, foes, members, bag = null, plain = false, feat = RULE_FEATURES, cx = {}) => buildWildStage(zk, { field: owBattleField('ow-' + owf.map.group + '.' + owf.map.num + '-' + owf.player.join('.'), owf) /* the overworld field, shared with ow-sight */, foes, members, bag, plain, feat, ...(cx || {}), dungeon: true /* an indoor map with wild Pokemon (Sprout Tower) is a dungeon: game.js darkMap */ }),
        // (ow-sight) a ROM trainer outside the stages, fought where it stands (spec: story_mode.js trainerSpec); its name for the screens' headers
        trainerGame: (spec, members, bag = null, plain = false, feat = RULE_FEATURES, cx = {}) => buildTrainerStage(zk, { spec, trainer: lvApply(named([st.trainerAt(spec.id, spec.at)]), cx && cx.lvs)[0], members, bag, plain, feat, ...(cx || {}) }),
        trainerName: (spec) => { try { return foeNameOf(zk, st.trainerAt(spec.id, spec.at).trainer); } catch (_e) { return ''; } },
        trainerClass: (spec) => { try { return st.trainerAt(spec.id, spec.at).trainer.classId | 0; } catch (_e) { return -1; } },
      };
      const bf = beatFiles && beatFiles[id];
      if (bf && OPS[bf.engine] && (bf.rom || 'sg') === romOf(id)) {
        const rm = regionManifest(storyManifest, id), P = zk.pack;
        const rival = (rm.rivals && Object.values(rm.rivals)[0]) || rm.rival || null;    // FireRed's meetings, or SoulGold's one rival
        let rivalName = '';
        // {RIVAL} is the rival trainer's ROM name (SoulGold: the name his trainer entry carries; the ROM's name-entry screen is not drawn here)
        try { const t = rival ? (zk.zoneRom === 'uv' ? readFrlgTrainer(zk.rom, P, rival.trainer[0]) : readTrainer(zk.rom, P, rival.trainer[0])) : null; rivalName = t ? t.name : ''; } catch (_e) { rivalName = ''; }
        regions[id].rivalName = rivalName;   // (friend) DAISY's {RIVAL}
        // [tm] a FireRed-engine zone's TMs / HMs are its story bag's items tmItem0 + k (the machine table order): the BAG lists them by that number and
        // names their item from the zone's own ROM (campaign.js bagRows; machines.js)
        if (zk.zoneRom === 'uv' && OPS[bf.engine].tmItem0 > 0) { regions[id].machineItem0 = OPS[bf.engine].tmItem0; regions[id].romItemName = (it) => (it > 0 && it < FRLG.items.count ? romName(zk.rom, FRLG.items.offset + it * FRLG.items.stride, FRLG.items.nameLen) : ''); }
        regions[id].storyMode = createStoryMode({ id, rom: zk.rom, ops: OPS[bf.engine], world: zk.world, beatFile: bf, manifest: rm,
          abilityIdOf: (m) => { const sl = Number.isInteger(m.abilitySlot) ? m.abilitySlot : Number.isInteger(m.ability) ? m.ability : 0, sp = P.species[m.species]; return (sp && Array.isArray(sp.abilities) && sp.abilities[sl]) | 0; },   // (fish)
          sectionName: (sec) => sectionName(zk.rom, rm.sectionNames, sec), rivalName: () => rivalName,
          speciesName: (sp) => (P.species[sp] ? P.species[sp].label || P.species[sp].name : ''), itemName: (it) => (zk.zoneRom === 'uv' ? (it > 0 && it < FRLG.items.count ? romName(zk.rom, FRLG.items.offset + it * FRLG.items.stride, FRLG.items.nameLen) : '') : P.items && P.items[it] ? P.items[it].name : ''),
          // [B2] the run's BAG is numbered by the battle kit (kit.items), a FireRed-engine script by its own ROM: a gift reaches the bag as the kit item
          // with the same ROM name (Oak's five POKe BALLS are Poke Balls, not kit id 4 = Master Ball); an item the kit does not have (TEACHY TV, a key
          // item) stays in the story state only
          nodeOf: (nid) => rg.nodes.find((n) => n.id === nid) || null,   // (playtest M4) STORY at a town starts in that town
          regionNodes: () => rg.places || rg.nodes,   // (gear) the Pokégear's map: the ROM's map sections
          bagItem: zk.zoneRom === 'uv' ? frlgToKit(zk.rom, kit.items) : (it) => it,
          moveName: (mv) => (P.moves && P.moves[mv] ? P.moves[mv].name : ''), textAt: (a) => romText(zk.rom, a),
          // [story:full-2] a field move: its HM (the machine table's entry for it, item tmItem0 + k) in the story bag, and the first roster member whose species
          // can learn it (the ROM's TM/HM table, pack species.teachable) -> that member's slot; 6: none
          fieldMove: (roster, move, items) => {
            const ops = OPS[bf.engine], k = Array.isArray(P.machines) ? P.machines.findIndex((m) => m && m.move === move && m.kind === 'HM') : -1;
            if (k < 0 || !(ops.tmItem0 > 0) || !((items[String(ops.tmItem0 + k)] | 0) > 0)) return 6;
            const i = roster.findIndex((m) => P.species[m.species] && (P.species[m.species].teachable || []).includes(move));
            return i < 0 ? 6 : i;
          },
          pack: P /* [story:k3] partyMove */,
          // (ow-sight) the trainer's ROM encounter music (FireRed's switch, SoulGold's table) and whether its party and lines read (a trainer battle)
          encounterMusic: (tid) => { try { return zk.zoneRom === 'uv' ? uvEncounterSong(zk.rom, tid) : encounterSong(zk.rom, tid); } catch (_e) { return 0; } },
          canFight: (tid, at) => { try { return !!st.trainerAt(tid, at); } catch (_e) { return false; } } });
      }
      delete regionErrors[id];
    } catch (e) { if (!order.length && id === all[0]) throw e; regionErrors[id] = String((e && e.message) || e); }
  }
  for (const id of all) if (kits[romOf(id)]) load(id);
  const sync = () => { order.length = 0; for (const id of all) if (regions[id]) order.push(id); };
  sync();
  const story = regions[order[0]].story, region = regions[order[0]].region;
  const stageGame = regions[order[0]].stageGame, wildGame = regions[order[0]].wildGame;
  const stats = regions[order[0]].stats;
  const looks = trainerOptions(rom || kit.rom, kit.world);
  /** the zones the CHOOSE A STARTING ZONE list shows, in the manifest's order: loaded or still waiting for their ROM; never a hidden one, a failed
   *  ROM's or one that threw */
  // (saves track) a zone still waiting for its ROM carries how much of it has arrived: pct (0..100) once the download runs, null before (G.romProgress)
  const romPct = {};
  const zones = () => all.filter((id) => !hiddenOf(id) && !failed.has(romOf(id)) && !(id in regionErrors)).map((id) => ({ id, ready: !!regions[id], pct: regions[id] ? 100 : (Number.isInteger(romPct[romOf(id)]) ? romPct[romOf(id)] : null) })).filter((z) => z.ready || !kits[romOf(z.id)]);
  // [mart] begin -- money, the POKe MARTs and the field items' ROM lines (campaign.js host.shop): the shop's windows, words and items are SoulGold's in
  // every zone; a zone's stock, prize money, starting money and clerk greeting are its own ROM's (RULES.md "Money, Marts, items")
  const zoneRomBytes = (zone) => (romOf(zone) === 'uv' ? (kits.uv ? kits.uv.rom : null) : kit.rom);
  const shop = {
    text: (k, vals = [], codes = {}) => romFill(kit.rom, SHOP_TEXT[k], vals, codes),
    field: (k, vals = [], codes = {}) => romFill(kit.rom, FIELD_TEXT[k], vals, codes),
    stock: (zone, node, progress) => stockOf({ sg: kit.rom, uv: kits.uv ? kits.uv.rom : null, pack: regions[zone] ? regions[zone].pack : kit.pack, kit: kit.items }, zone, node, progress),
    prize: (zone, trainers) => (zoneRomBytes(zone) ? prizeOf(zoneRomBytes(zone), romOf(zone), trainers) : 0),
    startMoney: (zone) => (zoneRomBytes(zone) ? startMoney(zoneRomBytes(zone), romOf(zone)) : 0),
    greet: (zone) => { const M = MART_ROM[zone], r = M ? (M.rom === 'uv' ? (kits.uv ? kits.uv.rom : null) : kit.rom) : null; return r ? romFill(r, M.greet) : ''; },
    bye: (zone) => { const M = MART_ROM[zone], r = M ? (M.rom === 'uv' ? (kits.uv ? kits.uv.rom : null) : kit.rom) : null; return r ? romFill(r, M.bye) : ''; },
    room: (zone, node) => { const n = martNode(zone, node); return n ? { group: n.room[0], num: n.room[1] } : null; },
    badges: (zone, progress) => badgesOf(zone, progress),   // [t5] (F19 / F59) the TRAINER card's BADGES: the zone's cleared gym-leader stages (mart.js)
    badgeFlags: (zone, progress) => badgeFlags(zone, progress),   // (card) the TRAINER CARD's eight badges, one flag each
  };
  // [mart] end
  // (teachy) the TEACHY TV's ROM programs and picture (Ultra Violet), SoulGold's pocket names, the HOW TO CATCH demo frames, the hints already shown
  const TV = createTeachyHost({ kit, uvKit: () => kits.uv || null, region: (id) => regions[id] || null, toKit: frlgToKit,
    wildAt: (zone, field, foes, members, bag) => buildWildStage(regions[zone].kit, { field, foes, members, bag, feat: RULE_FEATURES }) });
  // (dex) the POKeDEX's entries (category, height, weight, text) from the zone's own ROM (dex_rom.js)
  const DEX = createDexRom({ sg: kit.rom, uv: () => (kits.uv ? kits.uv.rom : null) });
  // (card) the TRAINER CARD's badge pictures from the zone's own ROM (badges_rom.js)
  const BADGES = createBadgeArt({ sg: kit.rom, uv: () => (kits.uv ? kits.uv.rom : null) });
  const BAGART = createBagArt(kit.rom);   // [bag-rom] SoulGold's bag screen and bag (the BAG is the kit's, SoulGold's, in every zone)
  let slotEmerMemo; const SLOTEMERART = () => (slotEmerMemo !== undefined ? slotEmerMemo : (slotEmerMemo = slotMachineArt(kit.rom)));   // (slots-emer) read once
  let roulMemo; const ROULART = () => (roulMemo !== undefined ? roulMemo : (roulMemo = rouletteArt(kit.rom, ROULETTE_ROM.emer)));   // (roulette) read once
  const SLOTART = createSlotArt({ uv: () => (kits.uv ? kits.uv.rom : null), sg: () => kit.rom });   // (slots) the slot machine's reel symbols
  const PCROM = createPcRom({ sg: kit.rom, uv: () => (kits.uv ? kits.uv.rom : null) });   // (pc)
  const C = createCampaign({ story, pack: kit.pack, quick, quickOld, quickFor, stageGame, region, wildGame, regions, order, zones, stats, looks, items: kit.items, evoLines: romLines(kit.rom) /* [track-b:promote] */, pcText: pcLines(kit.rom) /* [catch] */, measure: (font, s) => kit.ui.measure(font, s), msgPx: kit.ui.R.msg.w - 4, msg: (k, r) => kit.text.compose(k, r), lines: kit.lines /* (tfix-4) */, levelCaps: readLevelCaps(kit.rom) /* [battleopts] */, fieldMoves: readFieldMoves(kit.rom) /* [field-rom] */,
    setPlayer: (name) => { playerName = name || word('playerDefault'); }, shop /* [mart] */,
    teachy: TV.teachy, pocketName: TV.pocketName, tipSeen: TV.tipSeen /* (teachy) */,
    romOf, dexEntry: DEX.entry /* (dex) */, pcRom: PCROM /* (pc) */, dcRom: (k) => (k === 'uv' ? (kits.uv ? kits.uv.rom : null) : kit.rom) /* (daycare) */ });
  const screen = createCampaignScreen({ ui: kit.ui, titleScreen: quick.screen, world: kit.world, region, regions, items: kit.items, art: kit.art, badgeArt: (z) => BADGES.badges(romOf(z)) /* (card) */, bagArt: BAGART /* [bag-rom] */, partyArt: createPartyArt(kit.rom) /* [party-rom] */, pcWall: (z, k) => PCROM.wall(romOf(z), k) /* (pc) */, slotArt: (z) => SLOTART.icons(romOf(z)) /* (slots) */, rouletteArt: (z) => (romOf(z) === 'sg' ? ROULART() : null) /* (roulette) */, slotEmerArt: (z) => (romOf(z) === 'sg' ? SLOTEMERART() : null) /* (slots-emer) */, safariBall: () => kit.balls.frames(ballIdOf(kit.rom, SAFARI_BALL_ITEM)) /* (safari) */ });
  const slot = createEntrySlot();
  let done = null;
  function opened(r) {
    for (const e of r.effects || []) if (e.type === 'nameEntry') {
      slot.open({ id: 'name', title: word('yourName'), value: e.value || '', max: NAME_MAX, charset: 'name' }, (res) => { done = { res, thenSave: !!e.thenSave }; return []; });
    } else if (e.type === 'nickEntry') {                                                     // [catch] a catch's nickname (the CAUGHT screen)
      slot.open({ id: 'nick', title: word('cNickname'), value: e.value || '', max: e.max || 10, charset: 'name' }, (res) => { done = { res, nick: true }; return []; });
    } else if (e.type === 'raterEntry') {                                                    // (services) the Name Rater's new nickname
      slot.open({ id: 'rater', title: word('cNickname'), value: e.value || '', max: 10, charset: 'name' }, (res) => { done = { res, rater: true }; return []; });
    } else if (e.type === 'boxNameEntry') {                                                  // (pc) a box's NAME
      slot.open({ id: 'boxname', title: word('pcBoxName'), value: e.value || '', max: e.max || 8, charset: 'name' }, (res) => { done = { res, boxName: true }; return []; });
    }
    return r;
  }
  function viaEntry(c, fn) {
    fn();
    if (!done) return { model: c, effects: [] };
    const d = done; done = null;
    if (d.nick) { const r = C.setNick(c, d.res.ok ? d.res.value : ''); return { model: r.model, effects: [{ type: 'nickDone', value: d.res.ok ? d.res.value : '' }, ...r.effects] }; }   // [catch] (cancel = no nickname)
    if (d.rater) return C.setRaterName(c, d.res.ok ? d.res.value : null);   // (services) (cancel: the goodbye line)
    if (d.boxName) return d.res.ok ? C.setBoxName(c, d.res.value) : { model: c, effects: [] };   // (pc) (cancel = the name as it was)
    if (!d.res.ok) return { model: c, effects: [{ type: 'nameCancel' }] };
    const r = C.setName(c, d.res.value, d.thenSave);
    return { model: r.model, effects: [{ type: 'nameDone', value: d.res.value }, ...r.effects] };
  }
  const press = (c, a) => (slot.isOpen() ? viaEntry(c, () => slot.press(a)) : opened(C.press(c, a)));
  const pointer = (c, ev) => (slot.isOpen() ? viaEntry(c, () => slot.pointer(ev)) : opened(C.pointer(c, ev)));
  const type = (c, input) => (slot.isOpen() ? viaEntry(c, () => slot.type(input)) : { model: c, effects: [] });
  const tick = (c, held = null) => C.tick(c, held);   // [genre:core] the held keys (boot.js)
  // [ctrlhelp] the key hints drawn in the picture (ctrlhelp.js pictureHints): the page hands in { keys: { a, start } (the bound keys' labels) | null, note }
  // on a keyboard (G.setHelp); null = none (a touch screen, a controller, every Node test that does not ask for them)
  let help = null;
  const setHelp = (x) => { help = x && typeof x === 'object' ? { keys: x.keys && typeof x.keys === 'object' ? { a: String(x.keys.a || ''), start: String(x.keys.start || '') } : null, note: !!x.note } : null; };
  // [frame] OPTIONS > FRAME: SoulGold's twenty window frames (frames_rom.js) round every window the tactics screens draw (each zone's ui); 0 = the
  // site's own ring. The frame of the model being drawn is the one used (render sets it).
  const FRAMES = createFrameArt(kit.rom);
  let frameNow = 0;
  for (const u of new Set([kit.ui, ...Object.values(regions || {}).map((z) => z && z.ui)].filter(Boolean))) {
    const base = u.drawWindow, draw = FRAMES.drawWindow(base, (u.TEXT && u.TEXT.white) || [255, 255, 255]);
    u.drawWindow = (f, x, y, w, h, o) => (frameNow ? draw(f, frameNow, x, y, w, h, o) : base(f, x, y, w, h, o));
    darkKit(u);   // [darkui] the ring (any FRAME) and the panels are UI pieces
  }
  const render = (c) => {
    frameNow = c && Number.isInteger(c.frame) ? c.frame : 0; const s = C.stage(c);
    darkBegin(!!(c && c.dark));   // [darkui] OPTIONS > UI DARK: the picture's UI pieces recoloured (dark_ui.js)
    const r = screen.render(TV.attach(c, C.view(c)) /* (teachy) */, s ? s.game.screen : null, slot.view(), help);
    if (!(c && c.dark)) return r;
    const out = { ...r, rgba: darkFinish(new Uint8Array(r.rgba)) }; darkBegin(false); return out;
  };
  /** Every string drawn by the campaign's own screens and the stage screens used so far. */
  const said = (c) => { const s = C.stage(c); return [...screen.said(), ...quick.screen.said(), ...(s && s.game !== quick ? s.game.screen.said() : [])]; };
  /** progress.js decodeSave's world argument: the node ids, the start, each stage's node, which nodes hold wild battles. */
  //  (zones) saveWorld.regions[id] is the same for each region, with its story length; saveWorld itself is the first region's (older callers)
  const worldOf = (id) => { const rg = regions[id].region; return { ids: rg.nodes.map((n) => n.id), start: rg.nodes[rg.start].id, nodeOfStage: (i) => rg.nodes[C.nodeOfStage(i, id)].id, wild: (nid) => rg.nodes.some((n) => n.id === nid && !!n.wild && !!n.field), storyLen: regions[id].story.stages.length, startMoney: shop.startMoney(id) /* [mart] */,
    // (schema 5) the stage ids and each stage's manifest checksum: a save keeps its progress by id, and a battle whose stage changed is set aside
    stageIds: regions[id].story.stages.map((s) => s.id), sums: regions[id].story.stages.map((s) => sumOf(JSON.stringify(s.entry))) }; };
  const saveWorld = { ...worldOf(order[0]), order: order.slice(), regions: Object.fromEntries(order.map((id) => [id, worldOf(id)])) };
  const syncSave = () => { saveWorld.order = order.slice(); for (const id of order) if (!saveWorld.regions[id]) saveWorld.regions[id] = worldOf(id); };
  /** Hand over the second ROM's verified bytes: its zones load now (each one that throws is left out, regionErrors). -> the ids that loaded. */
  function addRom(romId, bytes) {
    if (romId !== 'uv') throw new Error('unknown zone ROM ' + romId);
    if (kits.uv) return order.filter((id) => romOf(id) === 'uv');
    kits.uv = buildUvKit(kit, bytes);
    for (const id of all) if (romOf(id) === 'uv') load(id);
    sync(); syncSave();
    return order.filter((id) => romOf(id) === 'uv');
  }
  /** The zone ROMs a listed zone still waits for (['uv'] until G.addRom('uv') or G.failRom('uv')). */
  const romsWanted = () => [...new Set(all.filter((id) => !hiddenOf(id) && !kits[romOf(id)] && !failed.has(romOf(id))).map(romOf))];
  /** The pack a save of zone `id` is checked against (the first zone's when `id` is not a loaded zone). */
  const packFor = (id) => (regions[id] ? regions[id].pack : kit.pack);
  /** The zone ROM a region needs ('sg' or 'uv'), or null for an id the manifest does not have. */
  const romFor = (id) => (all.includes(id) ? romOf(id) : null);
  if (uv) addRom('uv', uv);
  return { kit, quick, quickOld /* (quick4) the 3-a-side quick battle (old suspends) */, quickFor /* (quickr) the quick battle of a seed */, story, region, regions, order, regionErrors, stageGame, wildGame, stats, saveWorld, C, screen, render, setHelp, help: () => help, said, looks, press, pointer, type, tick, entry: () => slot.view(), closeEntry: () => slot.close(),
    /** (saves track) how much of a zone ROM has arrived (boot.js's download progress): the zone list shows it */
    romProgress: (romId, got, total) => { romPct[romId] = total > 0 ? Math.max(0, Math.min(99, Math.floor((got * 100) / total))) : 0; },
    addRom, failRom: (romId) => { failed.add(romId); }, romsWanted, zones, packFor, romFor, teachyHost: TV /* (teachy) */ };
}
