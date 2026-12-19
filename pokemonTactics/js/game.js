// pokemonTactics/js/game.js -- wires one stage together from the ROM: the pack, the world, the ROM art, the battle messages, the stage, the two
// sides, the combat, the state machine and the renderer. Used by boot.js (the page) and by the tests (Node), so both run the SAME game.
//
//   const g = buildGame({ rom, manifest, textManifest });     // rom: the verified SoulGold v1.1.1 bytes; manifest: stage.manifest.json;
//                                                             // textManifest: pokemonarena/text_manifest.json (or null: battle_text.js scans)
//   g.tactics (model.js), g.screen (screen.js), g.env, g.stage, g.trainer, g.units, g.combat, g.replay(seed, commands) -> { hash, state }
//
// Pure ES module: no DOM, no clock, no storage. NOTHING ROM-DERIVED IS WRITTEN HERE: everything below is decoded from `rom` when called.

import { loadPack, typeEffectiveness } from '../../pokemonarena/js/tables.js';
import { loadWorld } from '../../pokemonarena/js/world_rom.js';
import { createBattleUi } from '../../pokemonarena/js/battle_ui.js';
import { createArtKit } from '../../pokemonarena/js/editor_art.js';
import { loadBattleText } from '../../pokemonarena/js/battle_text.js';
import { loadStage, loadCampaignStage, loadFieldStage } from './field.js';
import { readTrainer } from './trainers_rom.js';
import { squadUnits, foeUnits, memberUnits, armyUnits } from './units.js';
import { WILD_IV } from './world.js';
import { createCombat } from './combat.js';
import { createTactics } from './model.js';
import { createScreen } from './screen.js';
import { replay, RULE_FEATURES } from './sim.js';   // [rules:features] (RULE_FEATURES)
import { createItemKit } from './items.js';
import { romLines } from './romlines.js';
import { word } from './words.js';
// [genre:stage] begin
import { applyStage } from './genre_stage.js';
// [genre:stage] end
import { applyMapx } from './mapx_stage.js';   // [mapx:stage]
import { applyNear } from './wild_near.js';   // [wild:near]
import { hasFeature } from './rules_features.js';   // [wild:near]
import { meetStage, MEET } from './meet.js';   // [meet:stage]
import { windowStage } from './win.js';   // [win:stage]
import { loadFrlgPack, createFrlgUi } from './rom_frlg.js';
import { loadFrlgWorld } from './world_frlg.js';
// [catch] begin
import { RULES_VERSION } from './sim.js';
import { ballIdOf, createBallArt, catchLines } from './catch_art.js';
/** A map the Dusk Ball counts as dark: the ROM map type UNDERGROUND (4: Mt. Moon), or INDOOR (8) on a dungeon node (Sprout Tower) -- RULES.md "Catching". */
export const darkMap = (mapType, dungeon) => mapType === 4 || (mapType === 8 && !!dungeon);
const mapTypeOf = (world, stage) => { try { return world.map(stage.map.group, stage.map.num).mapType | 0; } catch (_e) { return 0; } };
// [catch] end

/** The ROM pieces every stage shares (decoded once). */
export function buildKit({ rom, textManifest = null, pack = null, ui = null }) {
  const p = pack || loadPack(rom, { verify: 'header', dexText: false });
  const items = createItemKit(rom, p);           // (items track) ROM item names, descriptions, pockets, icons
  return { rom, pack: p, world: loadWorld(rom), ui: ui || createBattleUi(rom), art: createArtKit(rom), text: loadBattleText(rom, textManifest), items, combat: createCombat(p, { pocketOf: (id) => items.pocketOf(id), ballOf: (id) => ballIdOf(rom, id) /* [catch] */, effectOf: (id) => { const i = items.info(id); return i ? i.effect : null; } /* [items3] */ }),
    balls: createBallArt(rom), catchText: catchLines(rom) /* [catch] SoulGold's in every zone */, lines: romLines(rom) /* (tfix-4) */ };
}

/**
 * The kit of a zone on the SECOND ROM (Pokemon Ultra Violet, FireRed's layouts): its pack (rom_frlg.js loadFrlgPack: this ROM's species, moves,
 * learnsets, type chart, numbered as this ROM numbers them), its world (world_frlg.js), its Pokemon pictures (createFrlgUi over SoulGold's battle UI)
 * and a combat over that pack. The battle engine, the window art, the fonts, the battle messages and the items stay SoulGold's (kit.text / art /
 * items): RULES.md "Zones". One zone is one ROM: no unit of this kit is ever a SoulGold species.
 */
export function buildUvKit(kit, uv) {
  const pack = loadFrlgPack(uv, kit.pack);
  return { ...kit, rom: uv, sgRom: kit.rom, pack, world: loadFrlgWorld(uv, kit.world), ui: createFrlgUi(uv, kit.ui, pack), zoneRom: 'uv',
    combat: createCombat(pack, { pocketOf: (id) => kit.items.pocketOf(id), ballOf: (id) => ballIdOf(kit.rom, id) /* [catch] the bag is SoulGold's */, effectOf: (id) => { const i = kit.items.info(id); return i ? i.effect : null; } /* [items3] */ }) };
}
/** A ROM line with the player's name where FireRed's script names the player ({FD}{01}, rom_frlg.js frlgText's '{PLAYER}'). */
export const fillPlayer = (s, name) => (typeof s === 'string' ? s.split('{PLAYER}').join(name) : s);

/**
 * F35: the name a trainer is called by in the battle lines. Two ROM spellings are not shown as they are: the PKMN ligature ({PK}{MN}: two 8-px mini
 * glyphs that read as noise at the message box's size) is spelled out the way the ROM's own dialogue spells it, "Pokemon" (with the ROM's e-acute);
 * and the rival, whose ROM trainer name is a placeholder ("???" or the {FD}{06} rival-name code the game fills in at run time), takes the name the
 * ROM's own rival dialogue uses (romlines.js L.rival), else words.js 'rivalName'.
 */
export function foeNameOf(kit, t) {
  const cls = String(t.className || '').split('{PK}{MN}').join('Pok\u00e9mon');
  let nm = String(t.name || '');
  if (!nm || /^\?+$/.test(nm) || nm.includes('{FD}') || /^\{[^}]*\}\S?$/.test(nm)) nm = (kit.lines && kit.lines.rival) || word('rivalName');
  return (cls ? cls + ' ' : '') + nm;
}

function envFor(kit, stage, units, foeName, extra = {}) {
  const pack = kit.pack, text = kit.text, ui = kit.ui;
  const uniq = (xs) => [...new Set(xs)];
  return {
    stage: { w: stage.raw.w, h: stage.raw.h, raw: stage.raw, anchors: stage.anchors },
    units, combat: kit.combat,
    // (zones) a zone on the second ROM names its Pokemon and moves as that ROM does (label); `name` is the engine's key (SoulGold's spelling)
    speciesName: (id) => pack.species[id].label || pack.species[id].name,
    moveName: (id) => pack.moves[id].label || pack.moves[id].name,
    moveKey: (id) => pack.moves[id].name,                                 // [cx:env] the engine's key (charge.js' ROM first-turn line is chosen by it)
    itemName: (id) => (pack.items[id] ? pack.items[id].name : ''),
    moveType: (id) => pack.moves[id].type,
    speciesTypes: (id) => uniq(pack.species[id].types),
    eff: (moveId, unit) => {
      const t = pack.moves[moveId].type;
      let m = 0x1000;
      for (const d of uniq(pack.species[unit.species].types)) m = Math.floor((m * typeEffectiveness(pack, t, d)) / 0x1000);
      return m;
    },
    msg: (key, roles) => text.compose(key, roles),
    // (C2 unit info) the ROM records the STATUS screen reads: a move's power / accuracy / category / description, a unit's ability and nature, the
    // growth-rate EXP table. All decoded from the pack (tables.js); null when this ROM's pack lacks the record
    moveData: (id) => { const mv = pack.moves[id]; return mv ? { power: mv.power | 0, accuracy: mv.accuracy | 0, category: mv.category | 0, desc: String(mv.desc || '') } : null; },
    abilityOf: (species, slot) => { const sp = pack.species[species], ab = pack.abilities && sp && sp.abilities ? pack.abilities[sp.abilities[slot | 0] || sp.abilities[0]] : null; return ab && ab.name ? { name: ab.name, desc: String(ab.long || ab.short || '') } : null; },
    natureOf: (id) => { const n = pack.natures ? pack.natures[id | 0] : null; return n ? { name: n.name, up: n.up, down: n.down } : null; },
    expAt: (species, level) => { const sp = pack.species[species], row = sp && pack.exp ? pack.exp[sp.growthRate] : null; return row && Number.isInteger(row[level]) ? row[level] : null; },
    itemName: (id) => (pack.items[id] ? pack.items[id].name : ''),       // (items track) ROM item names
    items: kit.items,
    catchText: kit.catchText,                                            // [catch] the ROM's catch lines
    foeName,
    measure: (font, s) => ui.measure(font, s),
    msgPx: ui.R.msg.w - 4,
    ...extra,
  };
}

/**
 * (quickr) THE RANDOM QUICK BATTLE: each new quick battle draws 4 Pokemon for each side from QUICK_POOL, all at QUICK_LEVEL, with the games' own rule
 * for moves (the last four level-up moves learned by that level) and your squad's IVs and nature on BOTH sides. The pool is fully evolved or strong
 * Pokemon of many types that each know at least two damaging moves at QUICK_LEVEL in this ROM. The draw comes from the battle's seed (its own
 * generator, not the battle's), so a seed always gives the same eight Pokemon: a suspended quick battle and a replay rebuild the same battle.
 */
export const QUICK_LEVEL = 15;
export const QUICK_SIDE = 4;
export const QUICK_POOL = Object.freeze([
  6, 9, 18, 28, 31, 34, 38, 51, 53, 57, 59, 62, 68, 76, 78, 82, 87, 91, 94, 101, 103, 105, 106, 107, 110, 112, 115, 121, 123, 125, 126, 128,
  130, 143, 149, 157, 160, 169, 171, 182, 184, 186, 197, 203, 208, 212, 214, 217, 226, 227, 232, 237, 248,
]);
/** The eight Pokemon a quick battle on `seed` fields: { squad: [4 species], foes: [4 species] } (no species twice on one side). */
export function quickRoster(seed) {
  let a = ((seed >>> 0) ^ 0x9e3779b9) >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };   // mulberry32
  const draw = () => { const bag = QUICK_POOL.slice(), out = []; while (out.length < QUICK_SIDE) out.push(bag.splice(Math.floor(next() * bag.length), 1)[0]); return out; };
  const squad = draw();
  return { squad, foes: draw() };
}

/**
 * (quickr) `roster` ({ squad, foes } from quickRoster): THE QUICK BATTLE NOW -- those species at QUICK_LEVEL on each side (the leader's name and lines
 * stay the stage trainer's). Without `roster`, as before:
 * (quick4) `team`: 3 = the stage's manifest squad against the trainer's ROM party (the quick battle as it was before it went 4 a side; a quick battle suspended
 * then resumes on it), 4 = THE QUICK BATTLE NOW: the manifest's `team4` adds one member to each side -- `team4.squad` (species at the squad's
 * level) to yours, and `team4.foes` (a ROM trainer's party member, `{ trainer, slot }`: Violet Gym's own Bird Keeper Rod's Natu) to the leader's
 * (RULES.md "Quick battle"). The added foe fights as the leader's (his name in the lines), slot 3.
 */
export function buildGame({ rom, manifest, textManifest = null, stageIndex = 0, pack: pack0 = null, ui: ui0 = null, kit: kit0 = null, team = 3, roster = null }) {
  const kit = kit0 || buildKit({ rom, textManifest, pack: pack0, ui: ui0 });
  const { pack, world, ui, art, text, combat } = kit;
  const entry = manifest.stages[stageIndex];
  const stage = loadStage(world, entry);
  const trainer = readTrainer(kit.rom, pack, stage.trainer);
  if (!trainer) throw new Error('stage ' + entry.id + ': trainer ' + stage.trainer + ' is not in the ROM');
  let squad = stage.squad, party = trainer;
  if (team === 4) {
    const t4 = entry.team4;
    if (!t4 || !Array.isArray(t4.squad) || !Array.isArray(t4.foes)) throw new Error('stage ' + entry.id + ': no team4 in the manifest');
    squad = { species: [...stage.squad.species, ...t4.squad], level: stage.squad.level };
    const more = t4.foes.map((f) => { const t = readTrainer(kit.rom, pack, f.trainer); const p = t && t.party[f.slot]; if (!p) throw new Error('stage ' + entry.id + ': team4 foe ' + f.trainer + '/' + f.slot + ' is not in the ROM'); return p; });
    party = { ...trainer, party: [...trainer.party, ...more] };
  } else if (team !== 3) throw new RangeError('buildGame: team ' + team);
  const units = roster
    ? [...squadUnits(pack, { species: roster.squad.slice(), level: QUICK_LEVEL }), ...squadUnits(pack, { species: roster.foes.slice(), level: QUICK_LEVEL }, 1)]
    : [...squadUnits(pack, squad), ...foeUnits(pack, party)];
  if (roster) team = QUICK_SIDE;
  const env = envFor(kit, stage, units, foeNameOf(kit, trainer), { foeWho: [trainer.className, trainer.name] });
  const tactics = createTactics(env);
  const screen = createScreen({ ui, world, art, stage, items: kit.items, balls: kit.balls /* [catch] */ });
  return {
    kit, pack, world, ui, art, text, entry, stage, trainer, units, combat, env, tactics, screen, team, roster: roster ? { squad: roster.squad.slice(), foes: roster.foes.slice() } : null,
    /** sim.replay of this stage: the same seed and commands give the same hash in Node and in the browser. */
    replay: (seed, commands, feat = RULE_FEATURES) => replay({ seed, raw: stage.raw, anchors: stage.anchors, units, commands, feat }, combat),   // [rules:features] (feat: a resumed save's own)
  };
}

/**
 * One CAMPAIGN stage: a story.js stage, its trainers for this run (story.stages[i].trainers(starter)) and the deployed members (progress.js).
 * The trainers' ROM intro lines are read at the start (the camera on each trainer in turn); the leader (the last trainer) is the one named in the
 * ROM's challenge and result lines.
 */
export function buildCampaignStage(kit, { entry, trainers, members, bag = null, extra = [], plain = false, feat = RULE_FEATURES, mapx = null, dex = null, barred = null, dungeon = false, stage: stage0 = null }) {   // (ow-sight) stage0: a field already cut (buildTrainerStage)   // [rules:features] feat: the battle's rules features   // [mapx:stage] mapx: { wild } (mapx_stage.js) or null: no fog, no waves   // [genre:stage] plain: a battle saved before the genre rules   // [catch] (dex, barred, dungeon)
  const { pack, world, ui, art, combat } = kit;
  const stageA = stage0 || loadCampaignStage(world, entry);   // (ow-sight) a field already cut (buildTrainerStage), else the stage's own
  /** the stage's units, objective, fog / waves and opening on one field (the ROM rect, or [win:stage] a window cut from it) */
  const lay = (field) => {
    let stage = field;
    // [genre:stage] begin -- the manifest's objective, AI tags, turn limit, foe cap and extra wild Pokemon (genre_stage.js)
    const raw0 = [...memberUnits(pack, members), ...armyUnits(pack, trainers.map((t) => t.trainer), stage.trainerAnchors)];
    const gx = plain ? { units: raw0, objective: null, aiTags: null, turnLimit: null, bossName: null, plain: true } : applyStage(pack, { entry, trainers, stage, extra, units: raw0, feat /* [blockers:rout] */ });   // (plain: the old unit list, so its command log replays)
    // [genre:stage] end
    // [mapx:stage] begin -- fog of war and the reinforcement waves (mapx_stage.js); a wave trainer reads no intro (it is not on the map yet)
    const mx = mapx && !plain ? applyMapx(pack, world, { entry, stage, units: gx.units, trainers, wild: mapx.wild || [] }) : { units: gx.units, fog: null, waves: null, late: [] };
    // [mapx:stage] end
    // [meet:stage] begin -- rule feature 'meet' (meet.js, RULES.md "Where a trainer battle starts"): the battle opens a short walk apart -- your
    // deploy area walks up to the trainers (on a DEFEND stage the nearest trainer's party walks up to you); a battle saved without it is built as before
    const mt = !plain && hasFeature(feat, 'meet') ? meetStage({ raw: stage.raw, anchors: stage.anchors, units: mx.units, feat, objective: gx.objective, tags: gx.aiTags /* [afoot] which foes come to you */ }) : null;
    if (mt && mt.moved) stage = { ...stage, anchors: mt.anchors };
    // [meet:stage] end
    return { stage, gx, mx, mt, units: mt ? mt.units : mx.units };
  };
  // [win:stage] begin -- rule feature 'win' (win.js, RULES.md "The ground a trainer battle is fought on"): the battle is fought on a window of the ROM
  // map cut around where the trainers stand, you coming in on the side of the stage's ROM entry; the first window (in win.js's order) whose opening
  // is as close as the whole rect's (meet's band, or the least GAP the map allows) and leaves no more foes out of walking reach is taken. A battle
  // saved without 'win' keeps the stage's rect
  const L0 = lay(stageA);
  let L = L0, wn = null;
  if (!plain && !stage0 && hasFeature(feat, 'win')) {   // (ow-sight) a field already cut keeps its cut
    const far = L0.mt ? Math.max(MEET.max, L0.mt.gap) : Infinity;
    let got = null;
    wn = windowStage(stageA, entry, (cut) => { const l = lay(cut); const ok = !l.mt || (l.mt.gap >= MEET.min && l.mt.gap <= far && (!L0.mt || !L0.mt.stuck || !l.mt.stuck || (l.mt.stuck.foes <= L0.mt.stuck.foes && (l.mt.stuck.mark || !L0.mt.stuck.mark)))); if (ok) got = l; return ok; }, { grow: hasFeature(feat, 'win2') /* [win2] */ });
    if (wn.win.mode === 'cut') L = got || lay(wn.stage);
  }
  // [win:stage] end
  const { gx, mx, mt, units } = L;
  let stage = L.stage;
  const lead = trainers[trainers.length - 1].trainer;
  const intro = trainers.map((t, i) => ({ cell: mt && mt.mode === 'foe' && mt.trainer === i ? mt.cell : mt && mt.afoot && mt.afoot.walked && Number.isInteger(mt.afoot.walked[i]) ? mt.afoot.walked[i] /* [afoot] */ : stage.trainerAnchors[i] /* [meet:stage] a party that walked up is looked at where it stands */, text: mx.late.includes(i) ? '' : t.intro, who: [t.trainer.className, t.trainer.name] })).filter((x) => x.text);   // who: the speaker's ROM class + name (the message's name plate)
  const env = envFor(kit, stage, units, foeNameOf(kit, lead), { intro, foeWho: [lead.className, lead.name], campaign: true, memberExp: members.map((mb) => mb.exp | 0), bag: bag ? { ...bag } : null, objective: gx.objective, aiTags: gx.aiTags, turnLimit: gx.turnLimit, bossName: gx.bossName, plain: !!gx.plain /* [genre:stage] */, fog: mx.fog, waves: mx.waves, mapxOff: !mapx || !!plain /* [mapx:stage] */, feat: plain ? [] : feat.slice() /* [rules:features] */,
    dex: dex ? dex.slice() : null, barred: barred ? barred.slice() : null, dark: darkMap(mapTypeOf(world, stage), dungeon) /* [catch] */ });
  const tactics = createTactics(env);
  const screen = createScreen({ ui, world, art, stage, items: kit.items, balls: kit.balls /* [catch] */ });
  return {
    kit, entry, stage, trainers, units, combat, env, tactics, screen, bag: env.bag, win: wn ? { ...wn.win, from: { ...wn.win.from } } : null /* [win:stage] */, meet: mt ? { mode: mt.mode, gap: mt.gap, tiles: mt.tiles.slice(), cell: Number.isInteger(mt.cell) ? mt.cell : -1, trainer: Number.isInteger(mt.trainer) ? mt.trainer : -1, afoot: mt.afoot ? JSON.parse(JSON.stringify(mt.afoot)) : null /* [afoot] */ } : null,   // [meet:stage]
    replay: (seed, commands, feat = env.feat) => replay({ seed, raw: stage.raw, anchors: stage.anchors, units, bag: env.bag, commands, objective: env.objective, plain: env.plain /* [genre:objective] */, feat /* [rules:features] */, fog: env.fog, waves: env.waves /* [mapx:stage] */, dex: env.dex, barred: env.barred, dark: env.dark /* [catch] */ }, combat),
  };
}

/**
 * (ow-sight) One ROM TRAINER fought where it stands in the story's overworld (story_mode.js trainerSpec): the field is a window of the map it stands
 * on (field.js loadFieldStage: the player's units from the player's tile, the trainer's party from the trainer's tile), the trainer is the ROM's
 * (party, intro line read at the start with the camera on it, defeat line, prize), the battle otherwise a story stage's (no objective of its own:
 * ROUT, no extra wild Pokemon, no waves). `trainer` = story.trainerAt's { id, trainer, intro, defeat }.
 */
/**
 * (integration: ONE ENCOUNTER PATH) The field of a battle met in the story overworld -- a trainer who spotted you (ow-sight) or a wild Pokemon in the
 * grass (ow-wild): the same shape `{ map: { group, num }, rect: { x, y, w, h }, player: [x, y], foe: [x, y] }` (progress.js validOwField checks it for
 * both), loaded by the same field loader as the world map's wild fields (field.js loadFieldStage). `id` names the field for its errors and memo.
 */
export function owBattleField(id, spec) {
  return { id, map: { group: spec.map.group, num: spec.map.num }, rect: { ...spec.rect }, player: spec.player.slice(), foe: spec.foe.slice() };
}
export function buildTrainerStage(kit, { spec, trainer, members, bag = null, plain = false, feat = RULE_FEATURES, dex = null, barred = null, dungeon = false }) {
  const stage = loadFieldStage(kit.world, owBattleField('trainer-' + spec.id, spec));
  const entry = { id: 'trainer-' + spec.id, map: { ...spec.map }, rect: { ...spec.rect }, trainers: [{ id: spec.id }] };
  return buildCampaignStage(kit, { entry, trainers: [trainer], members, bag, extra: [], plain, feat, mapx: null, dex, barred, dungeon, stage });
}

/**
 * One WILD battle on the world map: a route node's field (world.js node.field), the wild Pokemon drawn from the ROM's land table (species + level;
 * IVs WILD_IV, nature 0, no item, the last four ROM level-up moves) and the deployed members. No trainer: no challenge line and no defeat line; the
 * ROM's result lines name the first wild Pokemon.
 */
export function buildWildStage(kit, { field, foes, members, bag = null, plain = false, feat = RULE_FEATURES, dex = null, barred = null, dungeon = false }) {   // [rules:features] (feat)   // [genre:stage] plain: a battle saved before the genre rules   // [catch] (dex, barred, dungeon)
  const { pack, world, ui, art, combat } = kit;
  const stage = loadFieldStage(world, field);
  const six = (v) => ({ hp: v, atk: v, def: v, spa: v, spd: v, spe: v });
  const wild = { party: foes.map((f) => ({ species: f.species, level: f.level, nature: 0, abilitySlot: 0, heldItem: 0, ev: six(0), iv: six(WILD_IV), moves: [] })) };
  const foeUnits = armyUnits(pack, [wild], stage.trainerAnchors);
  // [wild:near] begin -- rule feature 'near' (wild_near.js, RULES.md "Wild placement"): the wild Pokemon start 2..4 walking steps from the squad,
  // in the ROM's tall grass where there is some, as an encounter does; a battle saved before the feature keeps the field's foe cell (its replay)
  if (!plain && hasFeature(feat, 'near')) applyNear({ raw: stage.raw, anchors: stage.anchors, units: [...memberUnits(pack, members), ...foeUnits], key: field.id + '|' + foes.map((f) => f.species + ':' + f.level).join(','), back: hasFeature(feat, 'deploy5') /* [deploy5] the squad's cells as createState places them */ });
  // [wild:near] end
  // (items track) a wild Pokemon may carry its species' ROM held item (common 50 % / rare 5 %), rolled by sim.createState on the stage seed
  for (const u of foeUnits) { const sp = pack.species[u.species]; u.wild = { common: sp && sp.heldItems ? sp.heldItems.common | 0 : 0, rare: sp && sp.heldItems ? sp.heldItems.rare | 0 : 0 }; }
  const units = [...memberUnits(pack, members), ...foeUnits];
  const env = envFor(kit, stage, units, (pack.species[foes[0].species].label || pack.species[foes[0].species].name), { intro: [], campaign: true, memberExp: members.map((mb) => mb.exp | 0), noChallenge: true, bag: bag ? { ...bag } : null, plain: !!plain /* [genre:stage] */, feat: plain ? [] : feat.slice() /* [rules:features] */,
    dex: dex ? dex.slice() : null, barred: barred ? barred.slice() : null, dark: darkMap(mapTypeOf(world, stage), dungeon) /* [catch] */ });
  const tactics = createTactics(env);
  const screen = createScreen({ ui, world, art, stage, items: kit.items, balls: kit.balls /* [catch] */ });
  return {
    kit, entry: { id: field.id }, stage, trainers: [], wild: foes.map((f) => ({ ...f })), units, combat, env, tactics, screen, bag: env.bag,
    replay: (seed, commands, feat = env.feat) => replay({ seed, raw: stage.raw, anchors: stage.anchors, units, bag: env.bag, commands, plain: env.plain /* [genre:stage] */, feat /* [rules:features] */, dex: env.dex, barred: env.barred, dark: env.dark /* [catch] */ }, combat),
  };
}
