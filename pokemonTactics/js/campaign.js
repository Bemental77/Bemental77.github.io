// pokemonTactics/js/campaign.js -- THE SINGLE-PLAYER CAMPAIGN AROUND THE STAGE GAME: title -> choose the starter -> THE WORLD MAP (the ROM's region
// map: walk node to node; story battles unlock in story order; routes hold random WILD battles from the ROM's wild tables; towns hold a Pokemon
// Center; every node has PARTY and SAVE) -> deploy -> the stage (model.js, unchanged rules) -> the trainers' ROM defeat lines -> EXP / level-ups /
// evolutions -> recruit one -> back on the world map, saved.
//
//   const C = createCampaign(host);
//   let c = C.init({ seed, saved, quick });          // saved: progress.js decodeSave(...) or null; quick: the quick battle's suspend save or null
//   ({ model: c, effects } = C.press(c, 'a'));       // the same actions as model.js; C.pointer(c, { kind, x, y }); C.tick(c)
//   C.view(c)                                         // what campaign_screen.js draws (JSON); a stage's own view is in view.inner
//   C.saveRecord(c)                                   // what boot.js stores now: { key: 'campaign' | 'quick', record } or null
//   C.stage(c)                                        // the live stage game + its model ({ game, model }) or null
//   C.battleRecord(c)                                 // the campaign battle held (as a save keeps it: seed + every command) or null (debug_report.js)
//
// host = {
//   story,                                  // story.js loadStory
//   pack,                                   // the ROM pack (names, EXP tables, learnsets, evolutions)
//   quick,                                  // game.js buildGame(...) of the one-stage quick battle (stage.manifest.json)
//   quickOld() -> the 3-a-side quick battle (quick4: a suspend record without `team`, written before it went 4 a side); absent: quick
//   quickFor(seed) -> (quickr) THE QUICK BATTLE NOW: 4 random Pokemon a side at L15, drawn from the seed; `quick` is then the fixed 4-a-side battle a
//   suspend record with `team: 4` and no `roster` was played on; absent: quick
//   stageGame(index, starter, members),     // game.js buildCampaignStage for that stage, those deployed members (deterministic: the same arguments give
//                                           //   the same stage, so a saved battle replays exactly)
//   region,                                 // world.js loadRegion: the region map's nodes, roads, wild tables
//   wildGame(nodeIdx, foes, members),       // game.js buildWildStage on that node's field (deterministic as stageGame)
//   stats(member) -> { maxHp, stats, moves } // units.js memberUnits of one member (the party screen)
//   measure(font, s), msgPx,                // ROM font widths (message wrapping)
//   msg(key, roles)                         // battle_text.js compose (the ROM's result lines)
//   looks                                   // trainer.js trainerOptions (the ROM's looks, colours, hair, front figures); absent: no TRAINER screen
//   shop                                    // [mart] campaign_game.js: { text(key, vals, codes), field(key, vals, codes), stock(zone, node, progress),
//                                           //   prize(zone, trainers), startMoney(zone), greet(zone), bye(zone), room(zone, node) }; absent: no money, no marts
// }
//
// [mart] MONEY, THE POKe MART, FIELD ITEMS (RULES.md "Money, Marts, items"): run.money starts at the zone ROM's own starting money; a trainer stage pays
// its ROM prize on its FIRST clear only; a town with a ROM mart has a POKe MART row (scene 'mart': mart.js); the BAG uses an Escape Rope (a dungeon node
// -> the last Center used, run.center), a Repel (run.repel node arrivals), a Rare Candy and an HP medicine on a member. Under the rule feature 'items3' a lost,
// retreated or fled battle keeps the bag as the battle left it (the items spent stay spent).
//
// THE PLAYER'S TRAINER (the Pokemon Arena account, trainer.js / account.js): c.me = the active Arena trainer ({ id, name, gfx, paint, hair, front } or
// null), set from outside with C.setMe(c, me, stats); it is the world map's marker (the ROM walker of the look, in its colours) and the front figure of
// the battle intro. The TRAINER screen (scene 'profile', from the title and from any town) edits a draft of it: NAME (effect nameEntry: the host opens
// the Arena's text entry, then C.setName), LOOK / COLOURS / HAIR / FIGURE (left / right through the ROM's lists), SAVE (effect saveTrainer with the
// draft: the host writes it through trainer_store.js and answers C.saved(c, result)), BACK.
//
// THE ZONES: NEW GAME -> CHOOSE A STARTING ZONE (scene 'zone', only with more than one zone: host.order) -> that zone's starters; the run carries
// run.region and every scene reads the zone of its run (see use() below).
//
// THE STORY (a zone with a beat file: story_mode.js): NEW GAME starts in the overworld on the ROM's maps (scenes 'ow' / 'card' / 'chron'), the ROM's own
// event scripts play, the starter the ROM gives makes the run, every ROM trainer battle hands off to that trainer's stage (deploy -> battle -> back on
// the map), chapters end on the ROM's own story vars; the world map's STORY row walks the chapter waiting at a node, and a stage the chapter being
// played holds back is not offered. run.story[zone] is the ROM state (vars, flags, beats seen, the log).
//
// PURE as model.js is: no DOM, no clock, no storage, no randomness of its own (a stage's seed is derived from the run's seed with model.js nextSeed).

import { word, versionLabel } from './words.js';
import { nextSeed } from './model.js';
import { LVCAPS, readLevelCaps, capNow, stepDone, capExp, partyLevel, draw as lvDraw, scaleWildLevel } from './battle_opts.js';   // [battleopts]
import { MONEY_CAP, newMember, gainExp, expGain, expSplit, recruitOptions, wildRecruitOptions, starterFamilies, expAt, sumOf, MAX_ROSTER, MAX_BOX, rollMember, addEvs, teach, swapMoves /* [party] */, reminderMoves, movesOf, stageExp, foughtBy, carriedStatus /* [t5-fix] */, friendAdd, friendOf /* (friend) */ } from './progress.js';   // [t5] (rollMember .. stageExp)
import { isOpen, pathBetween, nodeToward, nodeOfStage, pendingAt, drawWild, encounterChance } from './world.js';
import { drawExtra, ENC_MODES, timeOfDay } from './wild_ow.js';   // [ow-wild] (daynight: timeOfDay)
import { draftOf, cycle, placeOf } from './trainer.js';
import { bagAdd, bagList, equip, unequip, bagTake } from './bag.js';   // [mart] (bagTake)
import { POCKET, POCKET_ORDER } from './items.js';   // [teach] a Poke Ball in the BAG [tm] (POCKET_ORDER)
import { machineRows, compat, spendMachine } from './machines.js';   // [tm] TMs and HMs from the BAG
import { hpGain } from './item_use.js';   // [mart]
import { wildHeld, dropDraw } from './drops.js';
import { word as wordOf } from './words.js';
import { newTv, tvPress, tvPointer, tvView } from './tv.js';   // (teachy) the TEACHY TV / HOW TO PLAY
import { openDexAt, openDexEntryAt, dexPress, dexPointer, dexView } from './dex.js';   // (dex) the POKeDEX
import { cardView, cardPress } from './card.js';   // (card) the TRAINER CARD
import { openPcBox, pcBoxPress, pcBoxPointer, pcBoxView } from './pcbox.js';   // (pc) the PC's boxes
import { rename as renameBox, NAME_MAX as BOX_NAME_MAX } from './storage.js';   // (pc)
import { raterAt, raterTalk } from './friend_rom.js';   // (friend) the friendship raters
import { dayCareAt, walk as dcWalk, dcLine, STEPS_PER_ROAD } from './daycare.js';   // (daycare) the DAY-CARE
import { openDayCare, dcPress, dcPointer, dcView } from './daycare_menu.js';   // (daycare)
import { weekdayAt, sibName, wkLine, openWeekday, wkPress, wkPointer, wkView } from './weekday.js';   // (weekday) the Weekday family
import { serviceAt, svLine, openService, svPress, svPointer, svView, svNamed } from './services.js';
import { FAME_TEXT, fameLine, fameRecord, openFame, famePress, famePointer, fameView } from './fame.js';   // (fame) the Hall of Fame's records   // (services) the Name Rater, the Move Deleter
// [genre:campaign] begin
import { speedOf, nextSpeed } from './tempo.js';
import { BAG_FRAMES } from './bag_rom.js';   // [bag-rom]
import { PARTY_SLOTS, PARTY_CANCEL, PARTY_STYLE_IDS, CUSTOM_ROWS, customMotion, customPress } from './party_rom.js';   // [party-rom] [party-custom] [party-fastpress]
import { RELEASE, RECALL } from './follower_ball.js';   // [follow-ball]
import { FRAME_ROM } from './frames_rom.js';   // [frame]
import { animOf, nextAnim } from './genre.js';
import { RULES_VERSION, GENRE_RULES, RULE_FEATURES, featOn } from './sim.js';   // [rules:features] (GENRE_RULES, RULE_FEATURES) [items3] (featOn)
import { specOf } from './objective.js';   // [blockers:rout]
import { layout } from './place.js';   // [uiclear] the formation map's boxes join the battle's placement
import { limitFor, DEPLOY_MAX } from './deploy_limit.js';   // [deploy5]
// [trackA:fainting] begin
import { FAINT_MODES, DEFAULT_MODE, fallenOf, leave } from './fainting.js';
// [trackA:fainting] end
import { extraFoes } from './genre_stage.js';
// [genre:campaign] end
// [track-b] begin -- PREPARATIONS (the deploy screen's MAP / ITEMS, scene 'prepmap'), PROMOTION (scene 'promote'), SUPPORTS (scene 'bond', the member card)
import { pairKey, rankOf, bondsFor, pointsOf, addPoints, remapSwap, cleanSup, SUPPORT, RANK_WORD } from './support.js';
import { optionsAt, optionsFor, evoItems, romLines, EVO_END } from './promote.js';
// [track-b] end
// [catch] begin
import { dexOf, seeAll, placeCatches, setNick, withdraw, deposit, swap as pcSwap, NICK_MAX, BOX_MAX } from './pc.js';
// [catch] end
// [mart] begin
import { martNode, openMart, martPress, martView, FIELD_USE } from './mart.js';
import { addMoney } from './money.js';
// [mart] end

/* (items track) THE STAGE-CLEAR REWARD, a site rule (RULES.md "Items"): every foe knocked out also yields its species' ROM wild held item at the ROM's
 * wild rates (common 50 %, rare 5 %: drops.js wildHeld), drawn from the battle seed's own draw (SPOILS_SALT keeps it apart from a wild unit's roll). */
export const SPOILS_SALT = 0x5f0115;

export const CAMPAIGN_VERSION = 2;
export const WALK_T = 10;                    // ticks the marker takes along one road (site choice)
export const OW_WILD_T = 150;                // [teach] site choice: frames the overworld's WILD POKeMON box stays after a map is entered
export const WILD_MAX = DEPLOY_MAX;          // site choice: a wild battle has as many wild Pokemon as you may deploy, at most this many ([deploy5] 5: the campaign's limit after Misty)
export const CGEOM = Object.freeze({
  // the title menu: left, under the title window; pitch 16, never below 14 (the font is 13 tall: rows never crowd); at most TITLE_MAX rows (titleGeom)
  titleMenu: Object.freeze({ x: 8, y: 54, w: 100, pitch: 16, top: 52, bottom: 154, min: 14 }),
  summary: Object.freeze({ x: 116, y: 54, w: 116, h: 74 }),                                  // CONTINUE's run summary, beside the menu
  starter: Object.freeze({ y: 28, w: 60, h: 64, xs: Object.freeze([14, 90, 166]), nameH: 14, typeY: 112 }),
  yesNo: Object.freeze({ x: 180, y: 78, w: 44, pitch: 16 }),                                  // above the message box's right end (HGSS), never a sliver beside it (F142)
  ask: Object.freeze({ x: 172, y: 74, w: 56, pitch: 16 }),
  partyMenu: Object.freeze({ x: 160, w: 74, pitch: 14, bottom: 114 }),                       // [party] the member's menu: right-aligned above the message box                                   // a NO / YES window over the message box (erase, recruit, release)
  wmenu: Object.freeze({ x: 6, y: 26, w: 124, pitch: 16, max: 7 }),                         // a node's menu: 7 rows on screen, the rest scroll
  wprev: Object.freeze({ x: 142, y: 26, w: 92, h: 40 }),                                     // the stage under the cursor: objective, foes, levels (its ROM frame meets the menu's, never over CLEAR)
  wildPrev: Object.freeze({ x: 142, y: 26, w: 92, h: 66 }),                                  // [teach] WILD POKeMON under the cursor: the route's ROM table (its ROM frame meets the menu's, as wprev's does; it was 6 px over it)
  owWild: Object.freeze({ x: 6, y: 6, w: 124, h: 46 }),                                       // [teach] the overworld: who lives on this map
  detail: Object.freeze({ x: 4, w: 232, h: 50 }),                                            // RECRUIT: the candidate's types, stats, moves (under the grid)
  card: Object.freeze({ tabs: Object.freeze({ x: 180, y: 6, w: 54, h: 18 }), moves: Object.freeze({ x: 6, y: 28, w: 228, pitch: 18 }) }),
  swap: Object.freeze({ x: 56, y: 6, w: 58, h: 18 }),                                       // the summary's SWAP chip (the top row: header | SWAP | SUPPORT | page tab)
  grid: Object.freeze({ x: 4, y: 28, w: 114, h: 20, pitch: 21, cols: 2, rows: 6 }),
  chip: Object.freeze({ x: 172, y: 6, w: 62, h: 18 }),
  split: Object.freeze({ x: 4, y: 76, w: 232, pitch: 14, name: 62, cols: Object.freeze([80, 114, 154, 202]) }),   // the EXP screen's KO / ASSIST breakdown (under a 2-row grid); [tr3-f:F141] name width, column centres
  gainGrid: Object.freeze({ x: 4, y: 28, w: 114, h: 28, pitch: 31, cols: 2, rows: 2 }),       // (tfix-4) the EXP screen's members: name, LV, +EXP and the ROM EXP bar filling
  gainSplit: Object.freeze({ x: 4, y: 94, w: 232, pitch: 12, name: 62, cols: Object.freeze([80, 114, 154, 202]) }),   // ... and the breakdown under them ([tr3-f:F141] four labelled columns)
  // [deploy5] more members than gainGrid's 2 rows hold (5 after Misty): the grid takes a third row and the breakdown gets a page of its own (one more A),
  // drawn under the header where the grid was -- both never fit the 160 px picture together
  gainSplitPage: Object.freeze({ x: 4, y: 30, w: 232, pitch: 12, name: 62, cols: Object.freeze([80, 114, 154, 202]) }),
  gainFit: 4,
  lvPanel: Object.freeze({ x: 126, y: 28, w: 106, pitch: 11 }),                               // the level-up window: each stat, its new value and the rise
  lostSum: Object.freeze({ x: 8, y: 8, w: 224, h: 28 }),                                      // the loss summary (F80): the stage, the turn, the foes left
  prof: Object.freeze({ x: 102, y: 24, w: 134, pitch: 16 }),
  bagList: Object.freeze({ x: 8, y: 28, w: 152, h: 78, pitch: 13, rows: 6 }),         // (items track) the BAG screen's list, its detail window
  bagSide: Object.freeze({ x: 172, y: 28, w: 60, h: 78 }),
  bagHead: Object.freeze({ x: 8, y: 6, w: 150, h: 14 }),                                     // [bag] the pocket's name between its arrows (a tap on a half: that way)
  bagQty: Object.freeze({ x: 172, y: 90, w: 60, h: 14 }),
  // [bag-rom] SoulGold's own bag screen (bag_rom.js): the pocket's name in the ROM's top-left window (a tap on the sand's left / right half: that
  // way), the list in the ROM's right window under the TAKE chip, the item's icon in the ROM's icon box, its ROM description in the box below
  bagRomHead: Object.freeze({ x: 0, y: 4, w: 106, h: 22 }),
  bagRomList: Object.freeze({ x: 110, y: 28, w: 124, h: 130, pitch: 13, rows: 10 }),
  bagRomChip: Object.freeze({ x: 174, y: 9, w: 58, h: 16 }),                                    // [bag] TOSS: how many (over the detail window's foot)
  zone: Object.freeze({ x: 6, y: 30, w: 100, pitch: 30 }),                    // CHOOSE A STARTING ZONE: the list; the preview is drawn right of it
  fmode: Object.freeze({ x: 20, y: 30, w: 200, pitch: 34 }),                  // [trackA:fainting] CLASSIC / CASUAL: the two rows (the hint in the message box)
  // [track-b] begin -- PREPARATIONS' chips (a story battle's deploy screen: MAP, ITEMS beside BEGIN), the map peek's BACK, the member card's SUPPORT
  prepMap: Object.freeze({ x: 8, y: 6, w: 50, h: 18 }),
  prepItems: Object.freeze({ x: 62, y: 6, w: 48, h: 18 }),
  prepBack: Object.freeze({ x: 172, y: 28, w: 62, h: 18 }),
  supChip: Object.freeze({ x: 118, y: 6, w: 58, h: 18 }),          // the summary's top row, never over the stats or the move text
  // [track-b] end
});
/** The words.js key of each zone's name (site words: the ROM has no zone name as a label; RULES.md "Zones"). */
/** [catch] The world menu for n rows: pitch 16 while n rows fit above the picture's bottom (8 rows), tighter beyond (a town with its PC row). */
export function wmenuGeom(n) { const g = CGEOM.wmenu, room = 160 - 6 - g.y; return n * g.pitch <= room ? g : { ...g, pitch: Math.max(12, Math.floor(room / Math.max(1, n))) }; }
export const ZONE_WORD = Object.freeze({ johto: 'zoneJohto', kanto: 'zoneKanto', 'kanto-uv': 'zoneKanto' });
const clone = (v) => JSON.parse(JSON.stringify(v));
/** The most rows a title menu has (CONTINUE, NEW GAME, the held run, QUICK BATTLE, VERSUS, TRAINER, OPTIONS): CONTROLS / SPEED / SOUND / the save
 *  file live under OPTIONS, so the menu always fits at a pitch of at least 14 (the font's height) with its border on the picture. */
export const TITLE_MAX = 7;
/** The title menu for n rows: at y 54, pitch 16 while that fits above the picture's bottom; else tightened, never under CGEOM.titleMenu.min. */
export const OPT_SHOWN = 6;                                          // [options] OPTIONS shows six rows at a time (pitch 16, as the title's), scrolling
export function titleGeom(n) {
  const g = CGEOM.titleMenu, top = g.top, bottom = g.bottom, min = g.min, room = bottom - top;
  const pitch = Math.max(min, n * g.pitch <= room ? g.pitch : Math.floor(room / Math.max(1, n)));
  return { x: g.x, y: Math.max(top, Math.min(g.y, bottom - n * pitch)), w: g.w, pitch };
}
/** A play time (frames at 59.7275 Hz) as hours and minutes. */
export function playClock(frames) { const min = Math.floor((frames | 0) / 59.7275 / 60); return { h: Math.floor(min / 60), m: min % 60 }; }

export function createCampaign(host) {
  // (quick4) the quick battle's game: 4 a side (host.quick), or the 3-a-side game an older suspend was played on (c.q3)
  // (quickr) and now, with neither mark: the random battle of the seed (host.quickFor); c.q4 = the fixed 4-a-side battle an older suspend was played on
  const quickOf = (c, seed) => (c && c.q3 && host.quickOld ? host.quickOld() : c && c.q4 ? host.quick : host.quickFor ? host.quickFor(seed !== undefined ? seed : c && c.inner ? c.inner.seed : 0) : host.quick);
  let pack = host.pack, STATS = host.stats;
  const CAPS = host.levelCaps || null;          // [battleopts] SoulGold's level cap table (battle_opts.js readLevelCaps), or none
  const SHOP = host.shop || null;                // [mart] money, marts, field items (absent: none of them)      // (zones) the zone's own: REG[id].pack / .stats when it has them (a zone on the second ROM)
  /* THE ZONES (story manifest schema 2): host.regions[id] = { story, region, stageGame, wildGame }, host.order = their ids (the zones that load). A host
   * with no regions is the one region 'johto' (host.story, host.region, ...). The run carries its zone (run.region); every function below reads the
   * zone of the model it is handed: use(c) points story / region / NODES / N at it (the model decides, so the functions stay pure). */
  const REG = host.regions || { johto: { id: 'johto', story: host.story, region: host.region, stageGame: host.stageGame, wildGame: host.wildGame } };
  // host.order is the live list of the zones that loaded (a zone on the second ROM joins it when that ROM arrives: campaign_game.js addRom);
  // host.zones() is what CHOOSE A STARTING ZONE lists ({ id, ready }: a zone still waiting for its ROM is listed, not ready; a hidden one never)
  const ORD = () => (host.order || Object.keys(REG)).filter((id) => REG[id]);
  const LIST = () => (host.zones ? host.zones() : ORD().filter((id) => !REG[id].hidden).map((id) => ({ id, ready: true })));
  let RID, story, region, N, DEPLOY, NODES, BARRED;      // BARRED: HGSS / FRLG give ONE starter -- no starter-family species is ever a recruit
  function useId(id) {
    const r = REG[id] ? id : ORD()[0]; RID = r; story = REG[r].story; region = REG[r].region; N = story.stages.length; DEPLOY = story.deploy || 4; NODES = region.nodes;
    pack = REG[r].pack || host.pack; STATS = REG[r].stats || host.stats; BARRED = starterFamilies(pack, story.starters);
  }
  const zoneOf = (c) => (c && c.run && c.run.region) || (c && c.zone) || ORD()[0];
  /* ---- THE STORY (story_mode.js): the zone's story mode, or null ---- */
  const SM = () => REG[RID].storyMode || null;
  let FX = [];                                                        // the effects of the press / tick in progress (toWorld's story hand-back)
  function storyApi(c) {
    return {
      word: wordOf,
      createRun(species, level, S) { beginRun(c, species, level, { story: { [RID]: S } }); },   // (saves track) one run per zone; the CLASSIC / CASUAL choice kept; [mart] (integrated) a story run starts with the zone's money too (beginRun)
      // [catch-fix] a ROM script's additem / removeitem (a gift: Oak's Poke Balls, a Potion) reaches the run's BAG too, not only the story state's own count
      giveItem(item, n) { if (SHOP && c.run && kit.info(item)) c.run.bag = bagAdd(c.run.bag, item, n | 0); },
      takeItem(item, n) { if (SHOP && c.run) { const b = bagTake(c.run.bag, item, Math.min(n | 0, (c.run.bag || {})[item] | 0)); if (b) c.run.bag = b; } },
      // (teachy) the overworld's START menu: BAG (the TEACHY TV is used from it: openBag, the [ow-wild] row below), and HOW TO PLAY where the run has no TEACHY TV
      openTv() { if (c.run) openTv(c, 'ow', FX); },
      owRows(m) { return m && m.run ? ['dex', 'card', ...(!tvRom(m) ? ['howto'] : [])] : []; },   // (dex) the POKeDEX row, (card) the TRAINER CARD
      openCard() { if (c.run) openCard(c, 'ow'); },   // (card)
      openDex() { if (c.run) openDex(c, 'ow', FX); },   // (dex)
      addMember(species, level) { if (c.run && c.run.roster.length < MAX_ROSTER && pack.species[species]) c.run.roster.push(RULE_FEATURES.includes('genes') ? rollMember(pack, species, level, (c.seed ^ c.run.roster.length * 0x9e3779b1) >>> 0) : newMember(pack, species, level)); },   // [t5] (genes)
      heal() { if (c.run) for (const m of c.run.roster) healMember(m); },   // [t5] HP, PP and status
      toDeploy(i) { toDeploy(c, { kind: 'story', stage: i, node: nodeOfStage(region, i) }); },
      // [story:legend] a legendary's battle from the overworld: a WILD battle of the ROM's Pokemon on the chapter node's field (the recruit offer after
      // it is the catch until tactics-catch lands: CATCH HOOK)
      // [story:k3] opts.field (optional): the battle's own field cut from the overworld map the Pokemon stands on (story_mode.js legendField), kept with
      // the battle (saved, resumed); without one, the node's WILD field. [story:full-2] opts.recruit false: the Tower ghost (no recruit)
      toWild(nodeId, foes, { recruit = true, field = null } = {}) { const i = NODES.findIndex((n) => n.id === nodeId); if (i < 0 || (!field && !region.nodes[i].field)) return false; toDeploy(c, { kind: 'wild', node: i, foes, ...(recruit ? {} : { noRecruit: 1 }) /* [story:full-2] the Tower ghost: no recruit */, ...(field ? { field: clone(field) } : {}) }); return true; },
      toTrainer(spec) { toDeploy(c, { kind: 'trainer', stage: -1, node: here(c), trainer: clone(spec) }); },   // (ow-sight) a ROM trainer outside the stages
      toWorld(open) { c.ow = null; toWorld(c, open); },
      // [ow-wild] begin -- the overworld's wild Pokemon (story_mode.js + wild_ow.js): the ENCOUNTERS setting, the device's hour (SoulGold's time of
      // day), the Repel line, the BAG, and the hand-off: the encountered Pokemon plus the site's extra wild Pokemon from the same ROM table (as many as
      // you may deploy, at most WILD_MAX: the world map's wild-battle rule), on the field cut round the player
      encMode() { return ENC_MODES.includes(c.enc) ? c.enc : 'rom'; },
      textSpeed() { return tspdOf(c); },   // [options] TEXT SPEED (the overworld's letters a frame)
      autorun() { return c.auto === 'on'; },   // [optguide] AUTORUN: B held walks
      owSpeed() { return owsOf(c); },   // [owspeed] OW SPEED
      battleIntro() { return c.bintro !== 'off'; },   // [bintro] BATTLE INTRO
      hour() { return Number.isInteger(c.hour) ? c.hour : new Date().getHours(); },
      day() { return Number.isInteger(c.day) ? c.day : Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000); },   // (gear) the device's day count (the radio's days)
      moneyText() { return c.run && SHOP && SHOP.text ? SHOP.text('money', [c.run.money | 0]) : ''; },   // (corner) the MONEY box's amount, as the mart shows it
      // (corner) the script's money: 'check' (enough?), 'add', 'remove' on the run's money (the cap MONEY_CAP, never below 0)
      money(op, n) {
        if (!c.run) return op !== 'check';
        const have = c.run.money | 0;
        if (op === 'check') return have >= (n >>> 0);
        c.run.money = op === 'add' ? Math.min(MONEY_CAP, have + (n >>> 0)) : Math.max(0, have - (n >>> 0));
        return true;
      },
      // (trade) an in-game trade: the member in that party slot leaves, the trade's Pokemon joins in its place at the same level (its nickname, its
      // held item where the pack has it); the dex marks it seen and caught
      tradeIn(slot, species, nick, held) {
        const r = c.run, m0 = r && r.roster[slot];
        if (!m0 || !pack.species[species]) return false;
        const m = newMember(pack, species, m0.level | 0 || 1);
        if (typeof nick === 'string' && nick.length >= 1 && nick.length <= NICK_MAX) m.nick = nick;
        if (held > 0 && pack.items && pack.items[held]) m.held = held;
        r.roster[slot] = m;
        if (SHOP) { const d = dexOf(r); d.seen = [...new Set([...d.seen, species])].sort((a, b) => a - b); d.caught = [...new Set([...d.caught, species])].sort((a, b) => a - b); r.dex = d; }
        return true;
      },
      mins() { return Number.isInteger(c.mins) ? c.mins : Math.floor(Date.now() / 60000); },   // (berry) the clock the berry trees grow by (a test sets c.mins)
      repelOffText() { const id = repelItem(); return SHOP && id ? SHOP.field('repelOff', [kit.info(id).name]) : ''; },
      openBag() { if (c.run) openBag(c, 'ow'); },
      useRegistered() { return !!c.run && useReg(c, 'ow', FX); },        // [bag] SELECT in the overworld: the registered item, else the chronicle
      lines(text) { return pagesOf(text)[0] || [text]; },
      wildBattle({ first, table, odds, owf, seed }) {
        const count = Math.max(1, Math.min(WILD_MAX, DEPLOY, c.run.roster.length));
        const foes = [{ species: first.species, level: first.level }, ...drawExtra(table, odds, seed, count - 1).foes];
        c.owBattle = { wild: 1 };
        toDeploy(c, { kind: 'wild', node: here(c), foes, owf: clone(owf) });
        return foes;
      },
      // (safari) the SAFARI ZONE: a PC box with room (the entrance's question), the POKeDEX's seen / caught, and a catch: the party or the box,
      // then the CAUGHT screen (the nickname) and back to the field
      boxRoom() { return !c.run || !Array.isArray(c.run.box) || c.run.box.length < BOX_MAX; },
      dexCaught(sp) { return !!c.run && dexOf(c.run).caught.includes(sp); },
      safariSeen(sp) { if (c.run) c.run = seeAll(c.run, [sp]); },
      safariCatch(species, level) {
        if (!c.run || !pack.species[species]) return;
        const r = placeCatches(c.run, [{ species, level }], pack, (m) => STATS(m).maxHp);
        c.run = r.run;
        if (SM() && SM().trophyOn) SM().trophyCount(c, 1, 1);   // (trophy) a Pokemon caught with a Ball
        c.caughtUi = { list: r.placed, i: 0, cur: 1, ask: true, after: 'ow' };
        c.scene = 'caught';
      },
      // (contest) THE BUG-CATCHING CONTEST's party (contest.js): the gate keeps the party (run.hold) and leaves its first Pokemon; the one that
      // entered is marked (ct) so the PA's question can tell it from a catch; the kept catch goes to the PC; the end puts the party back
      contest(op, k = 0) {
        const r = c.run;
        if (!r || !Array.isArray(r.roster)) return op === 'member' ? null : 0;
        const plain = (m) => { const o = clone(m); delete o.ct; return o; };
        switch (op) {
          case 'save': r.hold = r.roster.map(plain); return 1;
          case 'hold': if (!r.hold) return 0; r.roster = r.roster.slice(0, 1); return 1;
          case 'load': if (!r.hold) return 0; r.roster = r.hold; delete r.hold; return 1;
          case 'mark': if (r.roster[0]) r.roster[0].ct = 1; return 1;
          case 'member': return r.roster[k] ? clone(r.roster[k]) : null;
          case 'keep': {
            const m = r.roster[k];
            if (!m || m.ct) return 0;
            if (!Array.isArray(r.box)) r.box = [];
            if (r.box.length >= BOX_MAX) return 0;
            r.box.push(plain(m)); r.roster.splice(k, 1); return 1;
          }
          case 'balls': return (r.bag || {})[k] | 0;
          default: return 0;
        }
      },
      // [ow-wild] end
    };
  }
  let ME = '';
  let c0Starter = 0;      // the run's starter (the rival's party, so a stage's title, depends on it): set by use()
  const use = (c) => { useId(zoneOf(c)); ME = (c && c.me && c.me.name) || ''; c0Starter = (c && c.run && c.run.starter) || 0; if (host.setPlayer) host.setPlayer(ME); };
  const extraWild = (entry, s) => extraFoes(entry, region, s);
  useId(ORD()[0]);
  // [story:side] a SIDE STAGE (story.manifest.json stage `side: true`, written by a story part): a side chapter's battle -- fought when its side
  // chapter reaches it, whatever the campaign's `cleared`, and winning it never moves `cleared` (the main story's order stays the ROM's)
  const sideStage = (i) => !!(story && story.stages[i] && story.stages[i].entry && story.stages[i].entry.side === true);
  const idxOf = (id) => { const i = NODES.findIndex((n) => n.id === id); return i < 0 ? region.start : i; };
  const memo = new Map();
  function stageGameOf(b, starter) {
    const cx = { dex: b.dex || null, barred: [...new Set([...BARRED, ...(b.noRecruit && Array.isArray(b.foes) ? b.foes.map((f) => f.species) : [])])].sort((x, y) => x - y) /* (v2+v1) the Tower ghost is no catch either */, dungeon: NODES[idxOf(b.node)] ? NODES[idxOf(b.node)].kind === 'dungeon' : false };   // [catch] the battle's dex snapshot, the barred species, a dungeon map
    if (b.lvs) cx.lvs = b.lvs;   // [battleopts]
    const key = RID + '|' + ME + '|' + (b.kind || 'story') + '|' + b.stage + '|' + b.node + '|' + JSON.stringify(b.foes || null) + '|' + JSON.stringify(b.field || null) + '|' + JSON.stringify(b.lvs || null) /* [battleopts] */ /* [story:k3] */ + '|' + JSON.stringify(b.owf || null) /* [ow-wild] */ + '|' + JSON.stringify(b.trainer || null) /* (ow-sight) */ + '|' + starter + '|' + JSON.stringify(b.roster) + '|' + JSON.stringify(b.bag || null) + '|' + (b.plain ? 1 : 0) + '|' + (b.feat || []).join(',') + '|' + JSON.stringify(cx);   // [genre:campaign] (plain) [rules:features] (feat) [catch] (cx)
    let g = memo.get(key);
    if (!g) {
      g = b.kind === 'trainer' ? REG[RID].trainerGame(b.trainer, b.roster, b.bag || {}, !!b.plain, b.feat || [], cx)   // (ow-sight)
        : b.kind === 'wild' && b.owf ? REG[RID].owWildGame(b.owf, b.foes, b.roster, b.bag || {}, !!b.plain, b.feat || [], cx)   // [ow-wild] the field round the player
        : b.kind === 'wild' ? REG[RID].wildGame(idxOf(b.node), b.foes, b.roster, b.bag || {}, !!b.plain, b.feat || [], cx, b.field || null /* [story:k3] */) : REG[RID].stageGame(b.stage, starter, b.roster, b.bag || {}, !!b.plain, b.feat || [], cx);   // [rules:features] (b.feat)   // [genre:campaign] (plain) [catch] (cx)
      memo.set(key, g); if (memo.size > 3) memo.delete(memo.keys().next().value);
    }
    return g;
  }
  const name = (sp) => pack.species[sp].label || pack.species[sp].name;     // (zones) the zone ROM's own spelling
  /** (ow-sight) a trainer battle's header: the ROM trainer's class and name (game.js foeNameOf) */
  const trainerTitle = (spec) => (spec && REG[RID].trainerName ? REG[RID].trainerName(spec) : '') || word('story');
  // [t5] begin
  const moveName = (id) => (pack.moves[id] ? pack.moves[id].label || pack.moves[id].name : '');
  const holdOf = (id) => (id > 0 && pack.items && pack.items[id] ? pack.items[id].holdEffect | 0 : 0);
  /** A member healed as a Center heals: HP, PP (a member with its own list) and status. */
  function healMember(m) {
    delete m.hp; delete m.st; delete m.sc;
    if (Array.isArray(m.moves) && m.moves.length) m.pp = m.moves.map((id) => (pack.moves[id] ? pack.moves[id].pp | 0 : 0));
  }
  /** The badges a run has: the cleared gym-leader stages of its zone (mart.js badgesOf, through host.shop). */
  /** [battleopts] OPTIONS > LEVEL CAPS: the cap now for a SoulGold run (battle_opts.js capNow; the ROM's table, each flag read from the run's own story
   *  state, else from the step of this story it stands for), or 0 (no cap: NONE, another zone's ROM, no table read). */
  function levelCapFor(c) {
    const run = c && c.run, z = (run && run.region) || RID, R = REG[z];
    if (!run || !CAPS || !LVCAPS.includes(c.lvcap) || c.lvcap === 'none' || !R || !R.story || R.rom === 'uv') return 0;
    const clearedIds = R.story.stages.slice(0, run.cleared | 0).map((st) => (st.entry ? st.entry.id : st.id)), S = run.story && run.story[z];
    const p = { flags: (S && S.flags) || null, badges: SHOP && SHOP.badgeFlags ? SHOP.badgeFlags(z, { cleared: run.cleared | 0, clearedIds }) : [], cleared: clearedIds, seen: (S && S.seen) || [] };
    return capNow(CAPS, (flag) => stepDone(flag, p));
  }
  function badgesFor(run) {
    if (!run || !SHOP || !SHOP.badges) return 0;
    const z = run.region || RID, R = REG[z];
    if (!R || !R.story) return 0;
    return SHOP.badges(z, { cleared: run.cleared | 0, clearedIds: R.story.stages.slice(0, run.cleared | 0).map((st) => (st.entry ? st.entry.id : st.id)) }) | 0;
  }
  // [t5] end

  /* ---- messages (model.js's wrapping, the same box) ---- */
  function wrapLine(s, maxPx = 0) {
    const max = maxPx || host.msgPx || 216, out = [];
    let line = '';
    for (const wd of s.split(' ')) { const t = line ? line + ' ' + wd : wd; if (!line || host.measure('normal', t) <= max) line = t; else { out.push(line); line = wd; } }
    if (line) out.push(line);
    return out;
  }
  function pagesOf(text, maxPx = 0) {
    const pages = [];
    for (const page of String(text).split('\\p')) {
      const lines = [];
      for (const ln of page.split('\n')) if (ln.trim()) lines.push(...wrapLine(ln.trim(), maxPx));
      for (let i = 0; i < lines.length; i += 2) pages.push(lines.slice(i, i + 2));
    }
    return pages;
  }

  /* ---- init ---- */
  /* THE TITLE (saves track): CONTINUE is the campaign's only; the quick battle's suspend is its own row (RESUME QUICK BATTLE in place of QUICK
   * BATTLE), so a suspended quick battle never hides the story run; CONTROLS / SPEED / SOUND / the save file are under OPTIONS. */
  function titleRows(c) {
    const rows = [];
    if (c.saved) rows.push({ id: 'continue', label: word('continue') });
    rows.push({ id: 'new', label: word('newGame') });
    // the run kept aside: KANTO RUN (boot.js: effect swapRun); greyed while its zone's ROM is not here (the run is kept, it cannot be played yet)
    if (c.held) rows.push({ id: 'held', label: word(ZONE_WORD[c.held.region] || 'zone') + ' ' + word('heldRun'), disabled: !c.held.ready });
    rows.push({ id: 'quick', label: word(c.quickSave ? 'resumeQuick' : 'quick') }, { id: 'versus', label: word('versus') });     // VERSUS: versus.js (boot.js hands the picture to it)
    if (host.looks) rows.push({ id: 'trainer', label: word('trainer') });
    rows.push({ id: 'options', label: word('options') });
    return rows;
  }
  const speedRow = (c) => ({ id: 'gxSpeed', label: c.speed === 'skip' ? word('txSpeedSkip') : word('txSpeedRow', { n: { '1x': 1, '2x': 2, '4x': 4 }[speedOf(c.speed)] }) });   // [genre:tempo]
  // [ow-wild] OPTIONS > ENCOUNTERS (site choice): the story overworld's wild Pokemon at the ROM's rate, at half of it, or none
  const encOf = (c) => (ENC_MODES.includes(c.enc) ? c.enc : 'rom');
  const TSPDS = Object.freeze(['mid', 'fast', 'inst']);   // [options] TEXT SPEED: SoulGold's NORMAL / FAST / INST (an older 'slow' reads as NORMAL)
  const tspdOf = (c) => (TSPDS.includes(c.tspd) ? c.tspd : 'mid');
  const frameOf = (c) => (Number.isInteger(c.frame) && c.frame >= 0 && c.frame <= FRAME_ROM.count ? c.frame : 0);   // [frame] 0: the site's ring, 1..20: SoulGold's
  const frameRow = (c) => ({ id: 'frame', label: frameOf(c) ? word('frameType', { n: frameOf(c) }) : word('frameClassic') });
  const nextFrame = (c, d) => { c.frame = (frameOf(c) + (FRAME_ROM.count + 1) + (d < 0 ? -1 : 1)) % (FRAME_ROM.count + 1); return c.frame; };
  const BTNS = Object.freeze(['normal', 'lr', 'la']);        // [options] BUTTON MODE: SoulGold's NORMAL / LR / L=A
  const btnOf = (c) => (BTNS.includes(c.btn) ? c.btn : 'normal');
  const btnRow = (c) => ({ id: 'btn', label: word({ normal: 'btnNormal', lr: 'btnLR', la: 'btnLA' }[btnOf(c)]) });
  const nextBtn = (c, d = 1) => { const i = BTNS.indexOf(btnOf(c)); c.btn = BTNS[(i + BTNS.length + (d < 0 ? -1 : 1)) % BTNS.length]; return c.btn; };
  const autoRow = (c) => ({ id: 'auto', label: word(c.auto === 'on' ? 'autoOn' : 'autoOff') });   // [optguide] AUTORUN: SoulGold's ON / OFF
  const nextAuto = (c) => { c.auto = c.auto === 'on' ? 'off' : 'on'; return c.auto; };
  const owsOf = (c) => (Number.isInteger(c.ows) && c.ows >= 1 && c.ows <= 4 ? c.ows : 1);   // [owspeed] SoulGold's OW SPEED: 1x..4x
  const owsRow = (c) => ({ id: 'ows', label: word('owSpeed', { n: owsOf(c) }) });
  const nextOws = (c, d) => { c.ows = ((owsOf(c) - 1 + 4 + (d < 0 ? -1 : 1)) % 4) + 1; return c.ows; };
  const pstyleRow = (c) => ({ id: 'pstyle', label: word(c.pstyle === 'bw' ? 'pstyleBw' : c.pstyle === 'custom' ? 'pstyleCustom' : 'pstyleHgss') });   // [party-styles] SoulGold's PARTY MENU (HGSS / BW / CUSTOM)
  const surfRow = (c) => ({ id: 'surfmus', label: word(c.surfMus === 'off' ? 'surfMusOff' : 'surfMusOn') });   // [surfmus] SoulGold's SURF MUSIC ON / OFF
  // [battleopts] SoulGold's LEVEL CAPS, TRAINER SCALING, WILD SCALING and DIFFICULTY (battle_opts.js): off by default, so a run plays as before
  const followRow = (c) => ({ id: 'follow', label: word(c.follow === 'on' ? 'followOn' : 'followOff') });   // [follow] SoulGold's FOLLOWERS (OFF: today's overworld)
  const lvcapRow = (c) => ({ id: 'lvcap', label: word({ none: 'lvCapNone', soft: 'lvCapSoft', hard: 'lvCapHard' }[LVCAPS.includes(c.lvcap) ? c.lvcap : 'none']) });
  const tscaleRow = (c) => ({ id: 'tscale', label: word(c.tscale === 'on' ? 'tScaleOn' : 'tScaleOff') });
  const wscaleRow = (c) => ({ id: 'wscale', label: word(c.wscale === 'on' ? 'wScaleOn' : 'wScaleOff') });
  const diffRow = (c) => ({ id: 'diff', label: word(c.diff === 'hard' ? 'diffHard' : 'diffNormal') });
  const bintroRow = (c) => ({ id: 'bintro', label: word(c.bintro === 'off' ? 'bIntroOff' : 'bIntroOn') });   // [bintro] SoulGold's BATTLE INTRO ON / OFF
  const uianimRow = (c) => ({ id: 'uianim', label: word(c.uianim === 'on' ? 'uiAnimOn' : 'uiAnimOff') });   // [uianim] SoulGold's UI ANIMATIONS (OFF: today's screens)
  const darkRow = (c) => ({ id: 'dark', label: word(c.dark ? 'bagDark' : 'bagLight') });   // [bagdark] [darkui] SoulGold's Battle/Bag UI: LIGHT / DARK (every screen: dark_ui.js)
  const stereoRow = (c) => ({ id: 'stereo', label: word(c.mono ? 'sndMono' : 'sndStereo') });   // [optguide] SOUND: SoulGold's MONO / STEREO
  const nextStereo = (c) => { c.mono = !c.mono; return c.mono ? 'mono' : 'stereo'; };
  /** [optguide] SELECT on OPTIONS: the guide box -- the ROM's own description where SoulGold's options menu has the setting, the site's own line otherwise */
  const OPT_GUIDE = Object.freeze({ pstyle: 'optPartyMenu' /* [party-custom] all three styles built: the ROM's own line */, lvcap: 'optLevelCaps', tscale: 'optTrainerScale', wscale: 'optWildScale' /* [battleopts] */, surfmus: 'optSurfMusic' /* [surfmus] */, bintro: 'optBattleIntro' /* [bintro] */, uianim: 'optUiAnim' /* [uianim] */, follow: 'optFollow' /* [follow] */, tspd: 'optTextSpeed', gxAnim: 'optBattleScene', stereo: 'optSound', btn: 'optButton', frame: 'optFrame', auto: 'optAutorun', back: 'optClose' });
  const OPT_OWN = Object.freeze({ diff: 'guideDiff' /* [battleopts] */, dark: 'guideDark' /* [bagdark] */, ows: 'guideOws' /* [owspeed] */, controls: 'guideControls', gxSpeed: 'guideSpeed', enc: 'guideEnc', sound: 'guideSound', export: 'guideExport', import: 'guideImport' });
  function guideOf(row) {
    const k = OPT_GUIDE[row.id], L = LL(), rom = k && L && typeof L.opt === 'function' ? L.opt(k) : null;
    const head = (L && typeof L.opt === 'function' && L.opt('optGuide')) || word('options');
    if (rom) return { head, lines: rom.split('\n'), rom: true };
    return OPT_OWN[row.id] ? { head, lines: [word(OPT_OWN[row.id])], rom: false } : null;
  }
  const tspdRow = (c) => ({ id: 'tspd', label: word({ mid: 'txtMid', fast: 'txtFast', inst: 'txtInst' }[tspdOf(c)]) });
  const nextTspd = (c, d) => { const i = TSPDS.indexOf(tspdOf(c)); c.tspd = TSPDS[(i + TSPDS.length + (d < 0 ? -1 : 1)) % TSPDS.length]; return c.tspd; };
  const encRow = (c) => ({ id: 'enc', label: word({ rom: 'encRom', less: 'encLess', off: 'encOff' }[encOf(c)]) });
  const nextEnc = (c, d) => { const i = ENC_MODES.indexOf(encOf(c)); c.enc = ENC_MODES[(i + ENC_MODES.length + (d < 0 ? -1 : 1)) % ENC_MODES.length]; return c.enc; };
  const animRow = (c) => ({ id: 'gxAnim', label: word({ on: 'txAnimOn', map: 'txAnimMap', off: 'txAnimOff' }[animOf(c.anim)]) });   // [options] BATTLE SCENE: the same three as the battle map's menu
  /** OPTIONS: the settings and the save file (EXPORT writes every saved run to a file, IMPORT reads one back: boot.js). */
  function optionRows(c) {
    // [optguide] SoulGold's order: TEXT SPEED, BATTLE SCENE, SOUND, BUTTON MODE, FRAME, .. AUTORUN; then the site's own rows
    return [{ id: 'controls', label: word('controls') }, tspdRow(c) /* [options] */, animRow(c) /* [options] the battle scene, as in the games' OPTIONS */, stereoRow(c) /* [optguide] */, btnRow(c) /* [options] */, frameRow(c) /* [frame] */, lvcapRow(c) /* [battleopts] */, followRow(c) /* [follow] */, autoRow(c) /* [optguide] */, owsRow(c) /* [owspeed] */, speedRow(c), tscaleRow(c), wscaleRow(c), diffRow(c) /* [battleopts] */, bintroRow(c) /* [bintro] */, uianimRow(c) /* [uianim] */, darkRow(c) /* [bagdark] */, pstyleRow(c) /* [party-styles] */, surfRow(c) /* [surfmus] */, encRow(c) /* [ow-wild] */, { id: 'sound', label: word('sound') }, { id: 'export', label: word('exportSave') }, { id: 'import', label: word('importSave') }, { id: 'back', label: word('back') }];
  }
  function init({ seed = 1, saved = null, quick = null, held = null, speed = null, anim = null, tick = null, note = null, enc = null, tspd = null, btn = null, frame = null, auto = null, mono = null, dark = null, ows = null, surfMus = null, bintro = null, uianim = null, follow = null, pstyle = null, lvcap = null, tscale = null, wscale = null, diff = null } = {}) {
    const c = { speed: speedOf(speed) /* [genre:tempo] */, tspd: TSPDS.includes(tspd) ? tspd : 'mid' /* [options] */, btn: BTNS.includes(btn) ? btn : 'normal' /* [options] */, frame: Number.isInteger(frame) && frame >= 0 && frame <= FRAME_ROM.count ? frame : 0 /* [frame] */, auto: auto === 'on' ? 'on' : 'off', mono: mono === true /* [optguide] */, dark: dark === true /* [bagdark] */, ows: Number.isInteger(ows) && ows >= 1 && ows <= 4 ? ows : 1 /* [owspeed] */, surfMus: surfMus === 'off' ? 'off' : 'on' /* [surfmus] */, bintro: bintro === 'off' ? 'off' : 'on' /* [bintro] */, uianim: uianim === 'on' ? 'on' : 'off' /* [uianim] */, follow: follow === 'on' ? 'on' : 'off' /* [follow] */, pstyle: PARTY_STYLE_IDS.includes(pstyle) ? pstyle : 'hgss' /* [party-styles] */, lvcap: LVCAPS.includes(lvcap) ? lvcap : 'none', tscale: tscale === 'on' ? 'on' : 'off', wscale: wscale === 'on' ? 'on' : 'off', diff: diff === 'hard' ? 'hard' : 'normal' /* [battleopts] */, enc: ENC_MODES.includes(enc) ? enc : 'rom' /* [ow-wild] */, anim: animOf(anim), ctick: tick === true /* (tfix-4) [dpad-silent] default OFF */, v: CAMPAIGN_VERSION, scene: 'title', tick: 0, seed: seed >>> 0, cur: 0, saved: saved ? clone(saved) : null, quickSave: quick ? clone(quick) : null,
      held: held && typeof held.region === 'string' ? { region: held.region, ready: held.ready !== false, run: held.run && typeof held.run === 'object' ? clone(held.run) : null } : null,
      run: null, sel: 0, deploy: [], pending: null, battle: null, inner: null, pages: null, gain: null, recruit: null, confirm: null, lost: null, games: 0,
      zone: null, wsel: 0, walk: null, wmenu: null, wmsg: null, party: null, member: null, me: null, mestats: { won: 0, lost: 0 }, prof: null, bagUi: null, loot: null, ow: null, pre: null, card: null, chron: null, owMenu: null, owNote: null, owBattle: null, owResult: null, replay: null, prep: null, promo: null, bond: null /* [track-b] */,
      caughtUi: null, pcUi: null /* [catch] */, note: Array.isArray(note) && note.length ? note.slice(0, 2) : null, ask: null, reward: null, box: null, opt: 0 };
    return c;
  }
  /* ---- (saves track) a NEW GAME never erases a run without asking: ONE RUN PER ZONE. The run in the zone you start is the one replaced; a run in
   * another zone is kept aside (the held slot, a title row of its own). What a new run in zone z would erase: its zone's run, or (both slots full
   * with other zones) the held one. -> the erased run's zone, or null (nothing is erased). ---- */
  const savedZoneOf = (c) => (c.saved && c.saved.run ? c.saved.run.region || ORD()[0] : null);
  function erasedBy(c, z) {
    const a = savedZoneOf(c), h = c.held ? c.held.region : null;
    if (a === z) return a;
    if (a && h) return h;
    if (!a && h === z) return h;
    return null;
  }
  function askErase(c, z, then) {
    const e = erasedBy(c, z);
    if (!e) return false;
    c.ask = { what: 'erase', zone: z, then, cur: 0, lines: [word(e === 'johto' ? 'eraseJohto' : 'eraseKanto'), word('eraseOk')] };     // default NO
    return true;
  }
  /** A new run in zone RID (the starter chosen): ONE RUN PER ZONE -- a stored run of another zone is KEPT (c.held; boot.js moves it to the held slot),
   *  a stored run of this zone (the erase question already answered YES) is replaced. Carries the CLASSIC / CASUAL choice and a zeroed play clock.
   *  -> keep (the newRun effect's: boot.js keeps the other zone's run). */
  function beginRun(c, species, level, extra = {}) {
    const a0 = savedZoneOf(c), h0 = c.held ? c.held.region : null, keep = !!a0 && a0 !== RID;
    if (keep) c.held = { region: a0, ready: true, run: clone(c.saved.run) };
    else if (!a0 && h0 === RID) c.held = null;
    c.run = { starter: species, roster: [RULE_FEATURES.includes('genes') ? rollMember(pack, species, level, c.seed >>> 0) : newMember(pack, species, level)] /* [t5] a new run's starter has its own genes */, cleared: 0, at: NODES[region.start].id, bag: {}, region: RID, faint: c.faint || DEFAULT_MODE /* [trackA:fainting] */, time: 0, ...extra };
    if (SHOP) Object.assign(c.run, { money: SHOP.startMoney(RID) | 0, box: [], dex: { seen: [species], caught: [species] }, repel: 0, center: NODES[region.start].id });   // [mart] schema 6's fields (a story run too)
    c.saved = null;
    return keep;
  }
  /** (story) Back into the zone's overworld at its active chapter: a run saved before the story has its ROM state settled from its stages won first. */
  function enterStory(c, fx) {
    if (!SM() || !c.run) return;
    if (!c.run.story || !c.run.story[RID]) { c.run.story = { ...(c.run.story || {}), [RID]: SM().settle(c.run) }; fx.push({ type: 'storySettled', cleared: c.run.cleared }); }
    SM().repair(c, storyApi(c), fx);                                  // every stage won has run its ROM post-battle script (a save that lost one: repaired)
    SM().enterNode(c, (SM().B.active(c.run.story[RID]) || {}).node, storyApi(c), fx);
  }
  /** The summary of a stored run beside CONTINUE (or a held run's row): zone, place, story count, play time, the party. */
  function summaryOf(run, zid) {
    if (!run || typeof run !== 'object' || !Array.isArray(run.roster)) return null;
    const R = REG[zid], rg = R ? R.region : null, node = rg ? rg.nodes.find((n) => n.id === run.at) : null, len = R ? R.story.stages.length : 0;
    const t = playClock(run.time | 0), pk = R ? R.pack || host.pack : null;
    return { zone: word(ZONE_WORD[zid] || 'zone'), place: node ? node.name : '', story: len ? word('storyCount', { a: Math.min(run.cleared | 0, len), b: len }) : '',
      time: word(t.m < 10 ? 'playTime0' : 'playTime', { a: t.h, b: t.m }), party: run.roster.slice(0, 6).filter((m) => m && pk && pk.species[m.species]).map((m) => m.species), region: zid };
  }

  /* ---- the world map ---- */
  const here = (c) => idxOf(c.run.at);
  /** (daynight) the time of day now (wild_ow.js timeOfDay of the device's hour, or c.hour where a test sets it): SoulGold's evolution conditions */
  const todNow = (c) => timeOfDay(Number.isInteger(c.hour) ? c.hour : new Date().getHours());
  /** Back on the map; withMenu: true = the node's menu as it opens (openMenu), a row id = the menu with the cursor back on that row (PARTY, BAG, ...). */
  function toWorld(c, withMenu = false) {
    if (c.ow && SM()) {                                               // the story: back into the overworld (a handed-off battle's result, PARTY)
      c.party = null; c.member = null; c.wmenu = null; c.pending = null; c.bagUi = null; c.wmsg = null;
      if (c.owBattle) { const res = c.owResult || 'refuse'; c.owResult = null; SM().battleDone(c, res, storyApi(c), FX); fameCheck(c, FX); }
      else { c.scene = 'ow'; if (typeof withMenu === 'string') SM().openMenu(c, withMenu); }   // (1.0.3) PARTY's B: back on the START menu, on PARTY
      return;
    }
    c.scene = 'world'; c.wsel = here(c); c.walk = null; c.wmsg = null; c.wmsgQ = null; c.party = null; c.member = null; c.pending = null;
    c.wmenu = null;
    if (withMenu === true) openMenu(c);
    else if (typeof withMenu === 'string') { const rows = menuRows(c, here(c)); c.wmenu = { cursor: Math.max(0, rows.findIndex((r) => r.id === withMenu)), top: 0 }; scrollMenu(c, rows.length); }
    if (c.pendingNote) { c.wmsg = c.pendingNote; c.pendingNote = null; }
  }
  /** The rows of node i's menu: its story stages up to the next one (the next one first when it waits here), WILD, CENTER, PARTY, SAVE, TITLE. */
  function menuRows(c, i) {
    const n = NODES[i], rows = [];
    if (SM()) for (const ch of SM().storyRows(c, n.id)) rows.push({ id: 'story', chapter: ch.id, label: word(ch.optional ? 'storySide' : 'storyRow') });   // [story:parts] a side chapter's row
    for (const s of n.stages) if (s <= c.run.cleared && (!SM() || SM().stageOpen(c, s))) rows.push({ id: 'stage', stage: s, no: word('stageNo', { n: s + 1 }), label: stageTitle(s), place: story.stages[s].name, clear: s < c.run.cleared ? word('cleared') : '' });
    if (n.wild && n.field) rows.push({ id: 'wild', label: word('wild') });
    if (n.center) rows.push({ id: 'center', label: word('center') });   // (pc) the BOX row is now the PC's (one storage system, as in the games)
    else if (i === region.start) rows.push({ id: 'home', label: word('home') });                          // [t5] HOME: the start town heals as a Center does
    if (n.center) rows.push({ id: 'reminder', label: word('reminder') });                                // [t5] the Move Reminder
    if (n.center) rows.push({ id: 'pc', label: host.pcText ? host.pcText.move : word('cBox') });   // [catch] the PC (the ROM's "Move Pokemon")
    if (n.center && host.dcRom && FAME_TEXT[RID] && Array.isArray(c.run.hof) && c.run.hof.length) rows.push({ id: 'hof', label: fameLine(host.dcRom(dcKind()), FAME_TEXT[RID].title) || word('creditsFame') });   // (fame) the PC's HALL OF FAME
    if (SHOP && martNode(RID, n.id)) rows.push({ id: 'mart', label: word('mart') });                // [mart] the town's POKe MART
    if (dayCareAt(RID, n.id) && host.dcRom) rows.push({ id: 'daycare', label: word('dayCare') });
    if (raterAt(RID, n.id) && host.dcRom) rows.push({ id: 'rater', label: word('friendRow') });
    if (host.dcRom) for (const sv of serviceAt(RID, n.id)) rows.push({ id: 'svc', kind: sv.kind, label: word(sv.kind === 'rater' ? 'nameRater' : 'moveDeleter') });   // (services) the Name Rater's / the Move Deleter's house
    if (weekdayAt(RID, n.id) && host.dcRom && host.dcRom('sg')) rows.push({ id: 'weekday', label: sibName(host.dcRom('sg'), weekdayAt(RID, n.id)) });   // (weekday) the Weekday family member on this road (their ROM name)          // (friend) the friendship rater   // (daycare) the road's DAY-CARE house
    if (n.center && host.looks) rows.push({ id: 'trainer', label: word('trainer') });
    rows.push({ id: 'dex', label: word('dex') });                                                // (dex) the POKeDEX
    rows.push({ id: 'card', label: word('card') });                                              // (card) the TRAINER CARD
    rows.push({ id: 'tv', label: tvRom(c) ? kit.info(tvRom(c).item).name : word('tvHowTo') });   // (teachy) the TEACHY TV (its ROM item name), else HOW TO PLAY
    rows.push({ id: 'party', label: word('party') }, { id: 'bag', label: word('bag') }, { id: 'save', label: word('save') }, { id: 'sound', label: word('sound') }, { id: 'title', label: word('toTitle') }, { id: 'back', label: word('back') });
    return rows;
  }
  /** A stage's own title in a node's menu (F64: three Cerulean stages must not all read CERULEAN CITY): its last ROM trainer (the leader, the
   *  rival, the one the stage builds to), class and name as the ROM spells them, and how many more trainers it holds. */
  function stageTitle(s) {
    const st = story.stages[s];
    let ts = [];
    try { ts = st.trainers(c0Starter || story.starters[0].species); } catch (_e) { ts = []; }
    const t = ts[ts.length - 1];
    if (!t) return st.name;
    const nm = [t.trainer.className, t.trainer.name].filter(Boolean).join(' ');
    return ts.length > 1 ? nm + ' ' + word('plusN', { n: ts.length - 1 }) : nm;
  }
  /** [teach] A node's wild Pokemon, from its ROM land table: each species once, in slot order (the commonest first), and the levels they come at. */
  function wildInfo(n) {
    const sl = (n.wild && n.wild.slots) || [], mons = [];
    for (const q of sl) if (q.species && !mons.includes(q.species)) mons.push(q.species);
    const lo = Math.min(...sl.map((q) => q.min)), hi = Math.max(...sl.map((q) => q.max));
    return { mons, levels: sl.length ? (lo === hi ? '{LV}' + lo : '{LV}' + lo + '-' + hi) : '' };
  }
  /** The stage under a menu cursor: where, the objective, how many foes, their levels (the stage's ROM trainers + its wild extras). */
  function stagePreview(c, s) {
    const st = story.stages[s], e = st.entry || {};
    let ts = []; try { ts = st.trainers(c.run.starter); } catch (_e) { ts = []; }
    let mons = []; for (const t of ts) for (const p of t.trainer.party) mons.push(p.level);
    if (Number.isInteger(e.foeCap) && e.foeCap > 0) mons = mons.slice(0, e.foeCap);
    let extra = []; try { extra = extraWild(e, s); } catch (_e) { extra = []; }
    for (const x of extra) mons.push(x.level);
    const lo = Math.min(...mons), hi = Math.max(...mons), ob = specOf(e.objective || null, RULE_FEATURES) /* [blockers:rout] a new battle's objective */, k = ob && ob.kind;
    const goal = k === 'boss' ? word('txBoss') : k === 'seize' ? word('txSeize') : k === 'defend' ? word('txDefend', { n: ob.turns | 0 }) : k === 'survive' ? word('txSurvive', { n: ob.turns | 0 }) : word('txRout');
    const boss = k === 'boss' && ts[ob.trainer | 0] ? ts[ob.trainer | 0].trainer.name : '';
    return { place: st.name, goal, boss, foes: word('foeCount', { n: mons.length }), levels: mons.length ? (lo === hi ? '{LV}' + lo : '{LV}' + lo + '-' + hi) : '' };
  }
  function openMenu(c) {
    const rows = menuRows(c, here(c)), p = rows.findIndex((r) => r.id === 'stage' && r.stage === c.run.cleared);
    // the cursor starts on the story battle waiting here; with none, on the town's STORY chapter or its CENTER (playtest M2: a town menu that opened
    // on BACK, scrolled to the bottom, hid STORY / CENTER / MART), else on BACK -- never on a wild battle, so a mashed A never starts one (F97)
    const at = (id) => rows.findIndex((r) => r.id === id);
    const cur = p >= 0 ? p : at('story') >= 0 ? at('story') : at('center') >= 0 ? at('center') : at('back');
    c.wmenu = { cursor: cur, top: 0 };
    scrollMenu(c, rows.length);
  }
  function scrollMenu(c, n) {
    const R = CGEOM.wmenu.max, M = c.wmenu;
    M.top = Math.max(0, Math.min(M.top | 0, n - R));
    if (M.cursor < M.top) M.top = M.cursor;
    if (M.cursor >= M.top + R) M.top = M.cursor - R + 1;
  }
  function encounter(c, i, fx) {
    const n = NODES[i];
    const count = Math.min(WILD_MAX, DEP(c), c.run.roster.length);   // [deploy5]
    c.seed = nextSeed(c.seed);
    const d = drawWild(n.wild, c.seed, count);
    toDeploy(c, { kind: 'wild', node: i, foes: d.foes });
    fx.push({ type: 'wild', node: n.id, foes: d.foes.map((f) => f.species) });
  }
  /** The marker reaches the end of its walk: the run is at that node; a route with no story battle waiting may start a wild battle (the FFT green
   *  dot); a node with a story battle waiting opens its menu on that battle. */
  function arrive(c, fx) {
    const path = c.walk.path, dest = path[path.length - 1];
    c.walk = null; c.run.at = NODES[dest].id; c.wsel = dest;
    fx.push({ type: 'arrive', node: NODES[dest].id });
    const n = NODES[dest], pend = pendingAt(region, dest, c.run.cleared);
    friendWalk(c, path.length - 1);                                                         // (friend) 128 steps a road: +1 friendship, half the time
    const hatch = dcSteps(c, path.length - 1, fx);                                          // (daycare) the steps walked: the Day-Care, the Eggs
    const repel = n.wild && n.field ? repelStep(c) : false;                                 // [mart] a Repel counts node arrivals [catch-fix] where a wild Pokemon can appear (a town / a stage stop uses none)
    if (pend >= 0 || (SM() && SM().storyRows(c, n.id).length)) { openMenu(c); repelDone(c, fx); if (hatch) c.wmsg = hatch; return; }
    if (hatch) { repelDone(c, fx); c.wmsg = hatch; return; }                                 // (daycare) an Egg hatched: no wild Pokemon this time
    if (n.wild && n.field) {
      c.seed = nextSeed(c.seed);
      if (((c.seed >>> 16) % 100) < encounterChance(n.wild.rate)) {
        // [mart] begin -- Repel (the series' rule): the encounter is cancelled when every wild Pokemon drawn is below the lead member's level
        if (repel) { const cnt = Math.min(WILD_MAX, DEP(c), c.run.roster.length), d = drawWild(n.wild, nextSeed(c.seed), cnt); if (d.foes.every((f) => f.level < c.run.roster[0].level)) { repelDone(c, fx); return; } }   // [catch-fix] strictly below (pokeemerald IsWildLevelAllowedByRepel: wildLevel < ourLevel is kept away; from memory of the source)
        // [mart] end
        encounter(c, dest, fx);
      }
    }
    repelDone(c, fx);
  }
  // [mart] begin -- Repel steps: one per node arrival; the ROM's "...'s effect wore off..." when the last one is used
  function repelStep(c) { if (!(c.run.repel > 0)) return false; c.run.repel--; c.repelOff = c.run.repel === 0; return true; }
  function repelDone(c, fx) { if (c.repelOff && SHOP && c.scene === 'world') { c.wmsg = pagesOf(SHOP.field('repelOff', [kit.info(repelItem()).name]))[0] || null; fx.push({ type: 'repelOff' }); } c.repelOff = false; }
  function repelItem() { for (let k = 1; k < 1000; k++) { const i = kit.info(k); if (!i) break; if (i.fieldUse === FIELD_USE.REPEL) return k; } return 0; }
  // [mart] end
  /** [playtest:island] The NEXT stage can always be gone to: Kanto's Route 20 opens with its first battle while its only roads (Seafoam, Cinnabar)
   *  wait for later stages, and Johto's Route 44 is the same. The story puts the marker there as the chapter starts, but a marker that stands
   *  elsewhere (an older save; a CONTINUE) was refused on every A while the header said NEXT ROUTE 20. The next stage's own node, open, with its
   *  battle open and no open road to it, is gone to straight (the marker crosses to it); any other node with no road is still refused. */
  function nextCutOff(c, t) {
    const cl = c.run.cleared | 0;
    return cl < N && t === nodeOfStage(region, cl) && isOpen(NODES[t], cl) && (!SM() || SM().stageOpen(c, cl));
  }
  function goTo(c, target, fx) {
    const at = here(c);
    if (target === at) { openMenu(c); return; }
    const path = pathBetween(region, at, target, c.run.cleared);
    if (path.length > 1) c.walk = { path, seg: 0, t: 0 };
    else if (nextCutOff(c, target)) c.walk = { path: [at, target], seg: 0, t: 0 };   // [playtest:island]
    else fx.push({ type: 'blocked', node: NODES[target].id });
  }
  const n0 = (c) => NODES[here(c)].id;
  function worldPress(c, action, fx) {
    const ud = action === 'up' ? -1 : action === 'down' ? 1 : 0;
    if (c.wmsg) { if (action === 'a' || action === 'b' || action === 'start') c.wmsg = (c.wmsgQ && c.wmsgQ.shift()) || null; return; }   // (friend) a talk of several pages reads on
    if (c.walk) { if (action === 'a' || action === 'b' || action === 'start') { c.walk.seg = c.walk.path.length - 1; arrive(c, fx); } return; }
    if (c.wmenu) {
      const rows = menuRows(c, here(c));
      if (ud) { c.wmenu.cursor = (c.wmenu.cursor + rows.length + ud) % rows.length; scrollMenu(c, rows.length); return; }
      if (action === 'b') { c.wmenu = null; return; }
      if (action !== 'a' && action !== 'start') return;
      const r = rows[c.wmenu.cursor];
      if (r.id === 'story') { c.wmenu = null; SM().enterNode(c, n0(c), storyApi(c), fx, { atNode: true, chapter: r.chapter }); }
      else if (r.id === 'stage') toDeploy(c, { kind: 'story', stage: r.stage, node: here(c) });
      else if (r.id === 'wild') encounter(c, here(c), fx);
      else if (r.id === 'home') { for (const m of c.run.roster) healMember(m); c.wmenu = null; c.wmsg = [word('healed')]; fx.push({ type: 'heal' }); }   // [t5]
      else if (r.id === 'reminder') { c.wmenu = null; c.scene = 'remind'; c.remind = { mode: 'member', mcur: 0, cur: 0, top: 0, note: null }; }   // [t5]
      else if (r.id === 'center') { for (const m of c.run.roster) healMember(m); /* [t5] HP, PP, status */ c.scene = 'center'; c.wmenu = null; fx.push({ type: 'heal' }); if (SHOP) c.run.center = NODES[here(c)].id; /* [mart] the Escape Rope's way back */ }
      else if (r.id === 'box') { c.wmenu = null; openBox(c); }
      else if (r.id === 'mart') { c.wmenu = null; openShop(c); fx.push({ type: 'mart', node: NODES[here(c)].id }); }   // [mart]
      else if (r.id === 'trainer') openProfile(c, 'world');
      else if (r.id === 'daycare') { c.wmenu = null; openDc(c); }
      else if (r.id === 'weekday') { c.wmenu = null; openWk(c); }   // (weekday)
      else if (r.id === 'svc') { c.wmenu = null; openSv(c, r.kind); }
      else if (r.id === 'hof') { c.wmenu = null; c.fame = openFame(c.run); c.scene = 'hof'; }   // (fame)   // (services)
      else if (r.id === 'rater') { const R = raterAt(RID, n0(c)), m = c.run.roster[0], t = raterTalk(host.dcRom(dcKind()), R, friendOf(pack, m), playerName(c), REG[RID].rivalName || ''); c.wmsgQ = t.flatMap((x) => pagesOf(x)); c.wmsg = c.wmsgQ.shift() || null; fx.push({ type: 'rater', species: m.species }); }   // (friend) the first Pokemon's friendship, in the ROM's words                              // (daycare)
      else if (r.id === 'pc') { c.wmenu = null; openPcb(c); }                                  // (pc) the PC's boxes
      else if (r.id === 'party') { c.scene = 'party'; c.party = { cur: 0, hold: -1 }; c.wmenu = null; }
      else if (r.id === 'bag') { c.wmenu = null; openBag(c); }
      else if (r.id === 'tv') openTv(c, 'world', fx);                                         // (teachy)
      else if (r.id === 'dex') openDex(c, 'world', fx);                                       // (dex)
      else if (r.id === 'card') openCard(c, 'world');                                         // (card)
      // SAVE: the host writes now and answers C.saveResult (SAVED, or NOT SAVED and why): the message never claims a save that did not happen
      else if (r.id === 'save') { c.wmenu = null; c.wmsg = [word('saving')]; fx.push({ type: 'save' }); }
      else if (r.id === 'sound') { fx.push({ type: 'sound' }); }
      else if (r.id === 'title') { c.scene = 'title'; c.cur = 0; c.wmenu = null; c.saved = { run: clone(c.run), battle: null, at: 0 }; }
      else if (r.id === 'back') { c.wmenu = null; }
      return;
    }
    if (action === 'select' && useReg(c, 'map', fx)) return;                                 // [bag] SELECT: the registered item (the TEACHY TV)
    if (action === 'x' || action === 'select' || action === 'r') { openBag(c); return; }      // (items track) the BAG from the world map
    if (action === 'up' || action === 'down' || action === 'left' || action === 'right') { c.wsel = nodeToward(region, c.wsel, action, c.run.cleared); return; }
    if (action === 'a' || action === 'start') { goTo(c, c.wsel, fx); return; }
    if (action === 'b') { c.wsel = here(c); return; }
  }

  // [mart] begin -- under the rule feature 'items3' a battle that is lost, retreated from or fled keeps the bag as the battle left it (RULES.md); without it: nothing
  function keepBag(c) {
    const s = c.inner && c.inner.sim;
    if (!(s && featOn(s, 'items3') && c.run)) return;
    // [catch-fix] the battle's bag, with every ITEM used on a Pokemon handed back: the roster comes back as it went in, so the item that healed it does too
    // (FE: an item's use stays with its effect). Thrown balls stay thrown (their catches are kept) and an escape item (Poke Doll) stays used (it worked).
    let bag = clone(s.bag || {});
    if (c.battle) for (const cmd of stageGameOf(c.battle, c.run.starter).tactics.commands(c.inner)) {
      if (!cmd || cmd.t !== 'item' || !(cmd.item > 0)) continue;
      const inf = kit.info(cmd.item);
      if (!(inf && inf.effect && inf.effect.escape)) bag = bagAdd(bag, cmd.item, 1);
    }
    c.run.bag = bag;
  }
  // [mart] end
  // [mart] begin -- THE POKe MART scene's tap areas (mart.js MGEOM): the menu rows, the list rows, YES / NO, the quantity window (left -1, right +1, middle A)
  function martHits(mv) {
    const out = [];
    if (mv.mode === 'menu' && mv.menu) mv.menu.rows.forEach((_, i) => out.push({ kind: 'mmenu', i, x: mv.menu.x, y: mv.menu.y + i * mv.menu.pitch, w: mv.menu.w, h: mv.menu.pitch }));
    if (mv.mode === 'list' && mv.list) mv.list.rows.forEach((_, i) => out.push({ kind: 'mlist', i: mv.list.top + i, x: mv.list.x, y: mv.list.y + i * mv.list.pitch, w: mv.list.w, h: mv.list.pitch }));
    if (mv.yesNo) [0, 1].forEach((i) => out.push({ kind: 'myn', i, x: mv.yesNo.x, y: mv.yesNo.y + i * mv.yesNo.pitch, w: mv.yesNo.w, h: mv.yesNo.pitch }));
    if (mv.qty) { const q = mv.qty, t = Math.floor(q.w / 3); out.push({ kind: 'mqty', i: -1, x: q.x, y: q.y, w: t, h: q.h }, { kind: 'mqty', i: 0, x: q.x + t, y: q.y, w: q.w - 2 * t, h: q.h }, { kind: 'mqty', i: 1, x: q.x + q.w - t, y: q.y, w: t, h: q.h }); }
    return out;
  }
  // THE POKe MART scene (mart.js: the ROM's BUY / SELL / QUIT flow over the town's ROM lists)
  const progressOf = (c) => ({ cleared: c.run.cleared, clearedIds: story.stages.slice(0, c.run.cleared).map((st) => st.entry ? st.entry.id : st.id) });
  /** [deploy5] how many members this run may deploy now: the zone's row of deploy_limit.js DEPLOY_BY_BADGES for the badges it holds (its cleared gym-leader
   *  stages; 5 once Misty's badge is held); a build without the rule feature 'deploy5': the manifest's story.deploy. */
  const DEP = (c) => (RULE_FEATURES.includes('deploy5') ? limitFor(RID, progressOf(c).clearedIds) : DEPLOY);
  function openShop(c) {
    if (c.run.money === undefined) c.run.money = 0;
    const node = NODES[here(c)].id;
    c.shop = { node, st: openMart(SHOP.stock(RID, node, progressOf(c)), SHOP.greet(RID)) };
    c.scene = 'mart';
  }
  const shopText = (k, vals) => (k === 'bye' ? SHOP.bye(RID) : SHOP.text(k, vals));
  function shopPress(c, action, fx) {
    const r = martPress(c.shop.st, c.run, action, kit, shopText);
    c.shop.st = r.st; c.run = r.run; fx.push(...r.fx);
    if (r.close) { c.shop = null; toWorld(c, true); }
  }
  // [mart] end
  /* ---- the stage ---- */
  /** (tfix-4) the settings the stage's map menu shows: the battle speed, the animation setting, the cursor sound */
  const prefs = (T, m, c) => T.setPrefs(T.setSpeed(m, speedOf(c.speed)), { anim: animOf(c.anim), tick: c.ctick === true });
  /** [track-b] The battle record of pending p with these deployed members on this seed: what FIGHT begins and what PREPARATIONS' map shows (the same
   *  record, so the peek is the battle). The support ranks (support.js) ride on the deployed members (member.bond, by slot). */
  function battleOf(c, p, deploy, seed) {
    const roster = deploy.map((i) => clone(c.run.roster[i]));
    if (RULE_FEATURES.includes('sup')) bondsFor(c.run.sup, deploy).forEach((bd, k) => { if (bd.length) roster[k].bond = bd; });   // [track-b:support] [rules:features]
    const b = { kind: p.kind, stage: p.kind === 'story' ? p.stage : -1, node: NODES[p.node].id, deploy: deploy.slice(), roster, seed: seed >>> 0, bag: clone(c.run.bag || {}), feat: RULE_FEATURES.slice() /* [rules:features] a new battle: this build's */ };
    if (p.kind === 'story') { b.stageId = story.stages[p.stage].id; b.sum = sumOf(JSON.stringify(story.stages[p.stage].entry)); }   // (schema 6) the stage by id + its checksum
    if (p.kind === 'wild') b.foes = clone(p.foes);
    if (p.kind === 'wild' && p.field) b.field = clone(p.field);   // [story:k3]
    if (p.kind !== 'wild' && sideStage(p.stage)) b.side = 1;     // [story:side] kept with the battle (progress.js)
    if (p.noRecruit) b.noRecruit = 1;   // [story:full-2] (not saved: a resumed battle offers its recruit)
    if (p.kind === 'wild' && p.owf) b.owf = clone(p.owf);                 // [ow-wild] an overworld encounter: the field round the player
    if (p.kind === 'trainer') b.trainer = clone(p.trainer);                                     // (ow-sight, schema 8) the trainer and its field
    if (RULE_FEATURES.includes('catch')) b.dex = dexOf(c.run).caught;   // [catch] the dex as it is now (the Repeat Ball)
    // [battleopts] TRAINER SCALING / DIFFICULTY HARD: what the trainers are built with, kept with the battle (a resumed battle is built the same);
    // WILD SCALING: the wild Pokemon's levels themselves (a legendary on its own field is the game's scripted one: as it is)
    const stat = partyLevel(c.run.roster.map((m) => m.level));
    if (p.kind !== 'wild' && (c.tscale === 'on' || c.diff === 'hard')) b.lvs = { seed: b.seed, ...(c.tscale === 'on' && stat > 0 ? { stat } : {}), ...(c.diff === 'hard' ? { hard: 1 } : {}) };
    if (p.kind === 'wild' && c.wscale === 'on' && !p.field && stat > 0) b.foes = b.foes.map((f, i) => ({ ...f, level: scaleWildLevel(f.level, stat, lvDraw(b.seed, 0x100 + i, 3)) }));
    return b;
  }
  /** (present.js) the battle about to start, for its ROM battle transition: trainer or wild, and the LEAD's level on each side (battle_setup.c
   *  GetSumOfEnemyPartyLevel / GetSumOfPlayerPartyLevel with one Pokemon) -> { battle, foeLv, myLv } | null */
  function battleInfo(c) {
    const p = c && (c.pending || c.battle); if (!p || !c.run) return null;
    try {
      const b = c.battle && !c.pending ? c.battle : battleOf(c, p, c.deploy && c.deploy.length ? c.deploy : [0], 0), g = stageGameOf(b, c.run.starter);
      const lead = (side) => { const u = g.units.find((x) => x.side === side); return u ? u.level | 0 : 0; };
      return { battle: p.kind === 'wild' ? 'wild' : 'trainer', foeLv: lead(1), myLv: lead(0) };
    } catch (_e) { return { battle: p.kind === 'wild' ? 'wild' : 'trainer', foeLv: 0, myLv: 0 }; }
  }
  function startBattle(c, p, deploy, seed, opts = null) {   // (tfix-4) opts.skipIntro: a RETRY starts at the send-out (F166)
    c.caught = null;   // [story:k3]
    c.battle = battleOf(c, p, deploy, seed);          // [track-b]
    c.prep = null;
    if (featOn({ feat: c.battle.feat }, 'catch')) c.run = seeAll(c.run, stageGameOf(c.battle, c.run.starter).units.filter((u) => u.side === 1).map((u) => u.species));   // [catch] its foes are seen
    c.inner = stageGameOf(c.battle, c.run.starter).tactics.begin(c.battle.seed, null, { ...(opts || {}), ballHint: !c.ballHinted /* [ballblock] once a visit (not saved) */ });
    if (c.inner.ballHinted) c.ballHinted = true;                                  // [ballblock] the hint was read: not again this visit
    c.inner = prefs(stageGameOf(c.battle, c.run.starter).tactics, c.inner, c);   // [genre:tempo] (tfix-4: + ANIM, CLICK)
    c.scene = 'battle'; c.lost = null; c.pending = null;
  }
  /** A saved battle: the same stage (or wild field and wild Pokemon), the same deployed members as they were when it began, the same seed, every
   *  command replayed. */
  function resumeBattle(c, b) {
    c.battle = { kind: b.kind || 'story', stage: b.stage, node: b.node, deploy: b.deploy.slice(), roster: clone(b.roster), seed: b.seed >>> 0, bag: clone(b.bag || {}) };
    if (b.kind === 'wild') c.battle.foes = clone(b.foes);
    if (b.kind === 'wild' && b.owf) c.battle.owf = clone(b.owf);         // [ow-wild]
    else if (b.kind === 'trainer') c.battle.trainer = clone(b.trainer);                         // (ow-sight)
    else if (b.kind !== 'wild') { c.battle.stageId = story.stages[b.stage].id; c.battle.sum = sumOf(JSON.stringify(story.stages[b.stage].entry)); }
    if (!(b.genre && b.genre.gr >= GENRE_RULES) && Array.isArray(b.commands) && b.commands.length) c.battle.plain = 1;   // [genre:campaign] saved before the genre rules: the old stage
    // [rules:features] a battle with commands keeps the features it was played under (none: saved before them); one not begun takes this build's
    c.battle.feat = Array.isArray(b.commands) && b.commands.length ? (b.genre && Array.isArray(b.genre.ft) ? b.genre.ft.slice() : []) : RULE_FEATURES.slice();
    if (!c.battle.feat.includes('sup')) for (const m of c.battle.roster) delete m.bond;   // [track-b:support] played without supports (saved before them): no bonds
    if (Array.isArray(b.dex)) c.battle.dex = b.dex.slice();   // [catch] the dex the battle began with (the Repeat Ball replays the same)
    if (b.kind === 'wild' && b.field) c.battle.field = clone(b.field);   // [story:k3]
    if (b.side === 1) c.battle.side = 1;                                  // [story:side]
    if (b.lvs && typeof b.lvs === 'object') c.battle.lvs = clone(b.lvs);   // [battleopts] the trainers as they were built
    c.inner = stageGameOf(c.battle, c.run.starter).tactics.begin(c.battle.seed, { seed: c.battle.seed, commands: b.commands, genre: b.genre || null /* [genre:core] */ });
    c.inner = prefs(stageGameOf(c.battle, c.run.starter).tactics, c.inner, c);   // [genre:tempo]
    c.scene = 'battle'; c.lost = null;
  }
  const pendingOf = (b) => ({ kind: b.kind, stage: b.stage, node: idxOf(b.node), foes: b.foes ? clone(b.foes) : undefined, trainer: b.trainer ? clone(b.trainer) : undefined, ...(b.field ? { field: clone(b.field) } : {}) /* [story:k3] */, ...(b.owf ? { owf: clone(b.owf) } : {}) /* [ow-wild] */ });
  function stageSeed(c) { c.seed = nextSeed(c.seed); return c.seed; }
  // [trackA:fainting] the picker opens on CASUAL (what every run before it played)
  function toFaintMode(c) { c.scene = 'fmode'; c.cur = FAINT_MODES.indexOf(c.faint || DEFAULT_MODE); c.confirm = null; }
  /** The stage is won: EXP for each knock-out (shared by the units that fought the foe, a kill bonus to the KO-er), level-ups and evolutions, the HP each member carries away (a fainted one:
   *  1), the defeat lines, the recruits. */
  function cleared(c, fx = null) {
    const b = c.battle, g = stageGameOf(b, c.run.starter), wild = b.kind === 'wild';
    const rp = g.replay(b.seed, g.tactics.commands(c.inner), (c.inner.sim && c.inner.sim.feat) || [] /* [rules:features] */), rep = rp, ev = rp.events || [];
    const FT = (f) => featOn(rp.state, f);                                 // [t5] the rules this battle was played under (an old battle keeps its own)
    const poolOf = (id) => { const foe = g.units.find((u) => u.id === id); return foe ? expGain(pack, foe.species, foe.level, wild) : 0; };
    const unitEnd = (k) => (rp.state ? rp.state.units.find((x) => x.id === 'P' + k) || null : null);
    let split;
    if (FT('sexp')) {
      // [t5] (rule feature 'sexp') the stage's EXP (progress.js stageExp): the knock-out split + action EXP + level scaling, nothing for a unit down at
      // the end; under 'held' an Exp. Share holder takes a half share of what it did not fight, a Lucky Egg x1.5
      const foes = g.units.filter((u) => u.side === 1), levelOf = (id) => { const foe = g.units.find((u) => u.id === id); return foe ? foe.level : 1; };
      const down = new Set(b.roster.map((_, k) => k).filter((k) => { const u = unitEnd(k); return !u || !u.alive; }));
      const share = new Set(), egg = new Set();
      if (FT('held')) b.roster.forEach((m, k) => { const h = holdOf(m.held | 0); if (h === 25) share.add(k); if (h === 39) egg.add(k); });   // items.js HOLD.EXP_SHARE / LUCKY_EGG
      const avgPool = foes.length ? Math.floor(foes.reduce((a, u) => a + poolOf(u.id), 0) / foes.length) : 0;
      const avgLevel = foes.length ? Math.round(foes.reduce((a, u) => a + u.level, 0) / foes.length) : 1;
      split = stageExp(ev, { n: b.roster.length, poolOf, foeLevel: levelOf, levelOf: (k) => b.roster[k].level, down, share, egg, avgPool, avgLevel });
    } else {
      // EXP (RULES.md "EXP"): each fainted foe's ROM EXP split among the units that fought it, the KO-er taking a kill bonus of half (progress.js expSplit)
      split = expSplit(ev, poolOf, b.roster.length);
    }
    // [battleopts] OPTIONS > LEVEL CAPS (SoulGold's EXP rule, battle_opts.js capExp): each member's EXP at its level against the cap now; the KO and
    // ASSIST parts the gain screen shows are cut the same way (KO EXP + ASSIST EXP = EXP still)
    const capL = levelCapFor(c);
    if (capL) split = split.map((x, k) => {
      const lv = b.roster[k].level | 0, e = capExp(c.lvcap, lv, capL, x.exp, CAPS.div);
      if (e === x.exp) return x;
      const ko = Math.min(e, capExp(c.lvcap, lv, capL, x.ko | 0, CAPS.div));
      return { ...x, exp: e, ko, assist: e - ko, act: 0, share: 0 };
    });
    const exp = split.map((x) => x.exp);
    const endHp = b.roster.map((_, k) => { const u = unitEnd(k); return u ? (u.alive && u.hp > 0 ? u.hp : 1) : null; });
    // [t5] (rule feature 'genes') EVs: each foe knocked out (not caught) gives its species' ROM EV yield; [t5-fix] only to the members that FOUGHT
    // that foe (progress.js foughtBy) and earned EXP in the stage (a unit down at the end gets none), and under 'held' to an Exp. Share holder
    const koed = FT('genes') && rp.state ? g.units.filter((u) => u.side === 1 && rp.state.units.some((x) => x.id === u.id && !x.alive && !x.caught)) : [];
    const fby = koed.length ? foughtBy(ev, b.roster.length) : new Map();
    const evShare = (k) => FT('held') && holdOf(b.roster[k].held | 0) === 25;   // items.js HOLD.EXP_SHARE
    const rows = [], learn = [];
    b.deploy.forEach((ri, k) => {
      let before = c.run.roster[ri];
      const u = unitEnd(k);
      if (FT('carry') && u) {
        // [t5] (rule feature 'carry') the moves (its own list from now on), the PP and the status it carries away (a fainted one: no status)
        before = clone(before);
        const own = u.moves.filter((mv) => !mv.struggle), ids = own.map((mv) => mv.id);
        if (ids.length >= 1 && ids.length <= 4 && new Set(ids).size === ids.length && ids.every((id) => !!pack.moves[id])) { before.moves = ids; before.pp = own.map((mv) => Math.max(0, mv.pp | 0)); }
        // [t5-fix] progress.js carriedStatus: badly poisoned leaves the battle as regular poison with no counter; a sleep keeps the turns it has left
        delete before.st; delete before.sc;
        const cs = u.alive ? carriedStatus(u.st, u.sc) : null;
        if (cs) Object.assign(before, cs);
        delete before.hp;
        if (endHp[k] !== null && endHp[k] < STATS(before).maxHp) before.hp = endHp[k];
      }
      if (exp[k] > 0) for (const f of koed) { if (!((fby.get(f.id) || new Set()).has(k) || evShare(k))) continue; const sp = pack.species[f.species]; if (sp && sp.evYield) before = addEvs(before, sp.evYield); }
      // [track-b:promote] the evolution is OFFERED after the battle (scene 'promote'); [tr3-f:F89] so a row never carries an evolution;
      // [t5] 'held': an Everstone holder does not evolve; 'carry': a level-up raises the HP it carries by what its max HP rose
      const r = gainExp(pack, before, exp[k], { hold: true, everstone: FT('held') && holdOf(before.held | 0) === 37, statsOf: FT('carry') ? STATS : null });
      const m = r.member;
      if (FT('carry')) { if (Number.isInteger(m.hp) && m.hp >= STATS(m).maxHp) delete m.hp; }
      else {
        delete m.hp;
        if (endHp[k] !== null && endHp[k] < STATS(m).maxHp) m.hp = endHp[k];
      }
      c.run.roster[ri] = m;
      if (u && !u.alive) { const top = Math.max(1, ...g.units.filter((x) => x.side === 1).map((x) => x.level | 0)); c.run.roster[ri] = friendAdd(pack, m, top - m.level >= 30 ? 'faintLarge' : 'faint'); }   // (friend) fainted in the battle
      for (const id of r.ask || []) learn.push({ ri, move: id });             // [t5] the learn prompt: a fifth level-up move
      // (tfix-4) what the EXP screen animates and the level-up window shows: the EXP before and after, the stats before and after, the moves that
      // came and went (the four newest level-up moves are the moveset: progress.js), so no move is ever replaced without the player being told
      const s0 = STATS(before), s1 = STATS(m), ids0 = s0.moves.map((x) => x.id), ids1 = s1.moves.map((x) => x.id);
      rows.push({ species: m.species, from: before.species, level: m.level, exp: exp[k], ko: split[k].ko, koN: split[k].koN, assist: split[k].assist + (split[k].act | 0) + (split[k].share | 0) /* [t5] 'sexp': the action and Exp. Share EXP read in ASSIST EXP (KO EXP + ASSIST EXP = EXP) */, assistN: split[k].assistN + (split[k].actN | 0), up: r.levels.length > 0, learned: r.learned, ri, levelled: r.levels.length > 0,
        lv0: before.level, exp0: before.exp | 0, exp1: m.exp | 0,
        stats0: { hp: s0.maxHp, ...s0.stats }, stats1: { hp: s1.maxHp, ...s1.stats },
        got: ids1.filter((id) => !ids0.includes(id)), gone: ids0.filter((id) => !ids1.includes(id)) });
    });
    c.gain = { rows, t: 0, phase: 'fill', page: 0, pages: null, lvNow: rows.map((r) => r.lv0) };
    c.learn = learn.length ? { q: learn, cur: 0, phase: 'ask', pages: null, i: 0, then: null } : null;   // [t5]
    // (items track) the stage's items: the bag as the battle left it (medicines spent), each deployed member's held item as it ended (a berry eaten is
    // gone), the foes' drops (the loot), and the spoils (each knocked-out foe's species' ROM wild held item at the ROM rates, seeded by the battle)
    const end = rp.state, got = [];
    c.run.bag = clone(end.bag || b.bag || {});
    b.deploy.forEach((ri, k) => { const u = end.units.find((x) => x.id === 'P' + k); if (u) c.run.roster[ri].held = u.item | 0; });
    for (const l of end.loot || []) { c.run.bag = bagAdd(c.run.bag, l.item, 1); got.push({ id: l.item, src: 'drop' }); }
    end.units.filter((u) => u.side === 1 && !u.alive).forEach((u, k) => {
      const sp = pack.species[u.species], id = sp ? wildHeld(sp.heldItems, dropDraw((b.seed ^ SPOILS_SALT) >>> 0, u.slot)) : 0;
      if (id > 0 && pack.items[id]) { c.run.bag = bagAdd(c.run.bag, id, 1); got.push({ id, src: 'spoils' }); }
    });
    c.loot = got.length ? { items: got } : null;
    // [track-b:promote] begin -- every member that levelled up and meets a ROM evolution's site rule (promote.js) is offered it, in deploy order
    const q = [];
    for (const r of rows) { if (!r.levelled) continue; const o = FT('held') && holdOf(c.run.roster[r.ri].held | 0) === 37 ? [] /* [t5] Everstone */ : optionsAt(pack, c.run.roster[r.ri], c.run.bag, todNow(c)); if (o.length) { q.push({ ri: r.ri, opts: o }); r.promo = true; } }
    c.promo = q.length ? { q, from: 'gain', phase: 'idle', cur: 0, t: 0, pick: null } : null;
    // [track-b:promote] end
    // [track-b:support] begin -- the points this battle earned (support.js pointsOf: a hit with a partner next to the attacker), the rank-ups
    if ((b.feat || []).includes('sup') && b.deploy.length > 1 && rp.state && rp.state.terrain) {
      const st0 = g.replay(b.seed, []).state, cells0 = {};
      for (const u of st0.units) cells0[u.id] = u.cell;
      const add = addPoints(c.run.sup, pointsOf(ev, cells0, b.deploy, rp.state.terrain.w));
      c.run.sup = add.sup;
      c.bond = add.ups.length ? { ups: add.ups } : null;
    } else c.bond = null;
    // [track-b:support] end
    // [trackA:fainting] begin -- CLASSIC: a member whose unit is down at the end of a won story stage leaves for good (its held item to the bag); its
    // EXP row is dropped; the ROM's faint line + the site's line are read first. Before the recruit offer, so a recruit can take its place.
    const fallen = fallenOf(c.run, b, end), fallenText = [];
    if (fallen.length) {
      const fallenSp = new Set(fallen.map((ri) => c.run.roster[ri].species));
      for (const ri of fallen) fallenText.push(host.msg('fainted', { subj: name(c.run.roster[ri].species) }) + '\n' + word('fmGone'));
      const lv = leave(c.run, fallen);
      c.run.roster = lv.roster;
      for (const it of lv.items) c.run.bag = bagAdd(c.run.bag, it, 1);
      c.gain.rows = c.gain.rows.filter((r, k) => fallen.indexOf(b.deploy[k]) < 0);
      c.fallen = { species: [...fallenSp] };
    } else c.fallen = null;
    // [trackA:fainting] end
    // [integrate] begin -- CLASSIC removals renumber the roster: the promotion queue, the EXP rows, the support points and rank-ups follow it
    if (fallen.length) {
      const gone = new Set(fallen), to = (i) => (gone.has(i) ? -1 : i - fallen.filter((f) => f < i).length);
      if (c.promo) { c.promo.q = c.promo.q.filter((e) => !gone.has(e.ri)).map((e) => ({ ...e, ri: to(e.ri) })); if (!c.promo.q.length) c.promo = null; }
      if (c.learn) { c.learn.q = c.learn.q.filter((e) => !gone.has(e.ri)).map((e) => ({ ...e, ri: to(e.ri) })); if (!c.learn.q.length) c.learn = null; }   // [t5]
      for (const r of c.gain.rows) r.ri = to(r.ri);
      if (c.run.sup) { const out = {}; for (const [key, pts] of Object.entries(c.run.sup)) { const [i, j] = key.split('-').map(Number); if (!gone.has(i) && !gone.has(j)) out[pairKey(to(i), to(j))] = pts; } c.run.sup = out; }
      if (c.bond) { c.bond.ups = c.bond.ups.filter((u) => !gone.has(u.a) && !gone.has(u.b)).map((u) => ({ ...u, a: to(u.a), b: to(u.b) })); if (!c.bond.ups.length) c.bond = null; }
    }
    // [integrate] end
    // [catch] the rule feature 'catch': RECRUIT ONE is retired -- the Pokemon caught on the board join (pc.js: the party, else the PC box; appended
    // after the CLASSIC removals, so no index above moves); a battle played without the feature still recruits
    const r3 = featOn(end, 'catch');
    c.caughtUi = r3 ? keepCatches(c, end) : null;
    // RECRUIT ONE (no 'catch'): offered also with a full party (the pick then goes to the BOX, and the screen says so); none once the BOX is full as well
    const room = c.run.roster.length < MAX_ROSTER || (c.run.box || []).length < MAX_BOX;
    const opts = !r3 && room && !b.noRecruit /* [story:full-2] */ ? (wild ? wildRecruitOptions(b.foes, BARRED) : recruitOptions(g.trainers, BARRED)) : [];
    c.recruit = opts.length ? { options: opts, cursor: opts.length } : null;        // the cursor starts on SKIP: a mashed A never recruits (F97)
    const defeat = [...fallenText /* [trackA:fainting] */, ...(wild ? [] : g.trainers.map((t) => t.defeat).filter(Boolean))].join('\\p');
    // (C2) who speaks each page: the trainer's ROM class + name (the message's name plate); a fallen member's line (CLASSIC) has no plate
    const who = [...(fallenText.length ? pagesOf(fallenText.join('\\p')).map(() => null) : []), ...(wild ? [] : g.trainers.filter((t) => t.defeat).flatMap((t) => pagesOf(t.defeat).map(() => (t.trainer ? [t.trainer.className, t.trainer.name] : null))))];
    c.pages = { lines: pagesOf(defeat), i: 0, then: 'gain', who };
    if (!c.pages.lines.length) { c.pages = null; c.scene = 'gain'; } else c.scene = 'story';
    // [mart] begin -- the trainers' ROM prize on a won trainer stage ([catch-fix] a replay pays again; a wild battle pays nothing)
    c.prize = 0;
    if (!wild && SHOP) { c.prize = SHOP.prize(RID, g.trainers) | 0;   /* [catch-fix] every won trainer stage pays, a replay too (the series' rematches pay again): money (and so Poke Balls) never runs out for good */ if (c.prize > 0) c.run.money = addMoney(c.run.money, c.prize); }
    if (c.prize > 0) {                                     // the ROM's "You got $n for winning!" after the defeat lines, over the battle map
      const pl = pagesOf(SHOP.field('prize', [], { 0: c.prize }));
      if (c.pages) c.pages.lines.push(...pl); else { c.pages = { lines: pl, i: 0, then: 'gain' }; c.scene = 'story'; }
    }
    // [mart] end
    if (b.kind === 'story' && !sideStage(b.stage)) { c.run.cleared = Math.max(c.run.cleared, b.stage + 1); c.run.last = story.stages[c.run.cleared - 1].id; }   // [story:side] a side stage never moves the campaign on
    if (b.kind === 'story' && SM()) { SM().stageCleared(c, b.stage, !!c.owBattle, fx); if (c.owBattle) c.owResult = 'won'; }
    if (b.kind === 'trainer' && SM()) { SM().trainerBeaten(c, b.trainer.id); if (c.owBattle) c.owResult = 'won'; }   // (ow-sight) beaten for good: its ROM flag
    // the stage is over: the run stands on its node and carries every reward NOW; the screens still to show are c.reward's (the save keeps them,
    // so a reload resumes on these screens, never back in the battle: F167)
    c.run.at = b.node;
    c.reward = { kind: b.kind, stage: b.stage, node: b.node, ow: c.owBattle || b.owf ? 1 : 0 /* [ow-wild] an overworld encounter goes back to its tile */ };
    if (wild && SM() && c.owBattle) c.owResult = 'won';               // [story:legend] the overworld's legendary battle: the script goes on
    c.cur = 0;
    c.gain.turns = c.inner && c.inner.sim ? c.inner.sim.turn | 0 : 0;
  }
  /* ---- (tfix-4) THE EXP SCREEN (F84 / F33): the ROM EXP bars fill (all members at once, the level counting up as each bar fills: audio.js plays the
   * ROM's EXP sound and its full-bar sound), then one page per member that grew: the ROM's "X grew to Lv. N!" with a window of each stat's new value
   * and rise (FE's level-up screen; the level-up fanfare), then the ROM's "X forgot A..." / "X learned B!" for each move that changed. A finishes a fill
   * at once, then steps through the pages; NEXT goes on to the items and the recruit as before. ---- */
  const FILL_BASE = 40, FILL_PER_LEVEL = 28, FILL_MAX = 160;
  const fillLen = (r) => Math.min(FILL_MAX, FILL_BASE + FILL_PER_LEVEL * Math.max(0, r.level - r.lv0));
  /** row r at frame t of the fill: { exp, level, into, span } (the level from the ROM EXP table of the species it started as: one growth rate a family) */
  function fillAt(r0, t) {
    // (a row without the fill fields -- a gain built before tfix-4 -- shows full at its level)
    const r = r0.lv0 === undefined ? { ...r0, from: r0.from === undefined ? r0.species : r0.from, lv0: r0.level, exp0: expAt(pack, r0.species, r0.level), exp1: expAt(pack, r0.species, r0.level) } : r0;
    const D = fillLen(r), f = Math.max(0, Math.min(1, t / D)), e = Math.round(r.exp0 + (r.exp1 - r.exp0) * f), sp = r.from;
    let lv = r.lv0;
    while (lv < 100 && e >= expAt(pack, sp, lv + 1)) lv++;
    const a = expAt(pack, sp, lv), b = lv >= 100 ? a + 1 : expAt(pack, sp, lv + 1);
    return { exp: e, level: lv, into: e - a, span: Math.max(1, b - a) };
  }
  function gainPages(c) {
    const L = host.lines || null, pages = [];
    c.gain.rows.forEach((r, i) => {
      if (!r.up) return;
      const nm = name(r.species);
      pages.push({ row: i, kind: 'grew', lines: pagesOf((L && L.grew(nm, r.level)) || (nm + ' ' + word('lvUp')))[0] || [] });
      const n = Math.max(r.got.length, r.gone.length);
      for (let k = 0; k < n; k++) {
        const txt = [r.gone[k] ? L && L.forgot(nm, moveLabel(r.gone[k])) : null, r.got[k] ? L && L.learned(nm, moveLabel(r.got[k])) : null].filter(Boolean).join('\\p');
        for (const pg of pagesOf(txt)) pages.push({ row: i, kind: 'move', lines: pg });
      }
    });
    return pages;
  }
  const moveLabel = (id) => (pack.moves[id] ? pack.moves[id].label || pack.moves[id].name : '');
  function gainTick(c) {
    const G0 = c.gain;
    if (!G0 || G0.phase !== 'fill') return;
    G0.t++;
    G0.lvNow = G0.rows.map((r) => fillAt(r, G0.t).level);
    if (G0.rows.every((r) => G0.t >= fillLen(r))) gainFilled(c);
  }
  /** [deploy5] the EXP breakdown is on a page of its own: more members than CGEOM.gainFit (the grid and the breakdown fit the picture together up to 4) */
  const splitPaged = (c) => !!(c.gain && c.gain.rows.length > CGEOM.gainFit && c.gain.rows.some((r) => r.ko !== undefined));
  function gainFilled(c) {
    const G0 = c.gain;
    G0.t = Math.max(G0.t, ...G0.rows.map(fillLen));
    G0.lvNow = G0.rows.map((r) => r.level);
    G0.pages = gainPages(c); G0.page = 0;
    G0.phase = G0.pages.length ? 'lv' : 'done';
  }
  // [catch] begin
  /** The rule feature 'catch': the battle's catches into the run (pc.js) -> the CAUGHT screen's state, or null when nothing was caught. */
  function keepCatches(c, end) {
    if (!end || !(end.caught && end.caught.length)) return null;
    const r = placeCatches(c.run, end.caught, pack, (m) => STATS(m).maxHp, featOn(end, 'genes') && c.battle ? c.battle.seed >>> 0 : null);   // [t5] 'genes': each catch rolls its own
    c.run = r.run;
    if (SM() && SM().trophyOn) SM().trophyCount(c, 1, end.caught.length);   // (trophy) the Pokemon caught with a Ball
    // [story:k3] (merge v3b) a story wild battle's Pokemon caught on the board is CAUGHT for the ROM's script (B_OUTCOME_CAUGHT: LATIAS, then LATIOS)
    if (c.battle && c.battle.kind === 'wild') { const sp = (c.battle.foes || []).map((f) => f.species), hit = end.caught.find((e) => sp.includes(e.species)); if (hit) c.caught = hit.species; }
    return { list: r.placed, i: 0, cur: 1, ask: true };   // [catch-fix] the cursor starts on NO: A held through the catch never drops a keyboard player into the text entry
  }
  /** The rule feature 'catch', a battle lost or left (RETREAT, TIME UP, an escape item): what it caught and the bag as it left it are kept (RULES.md "Catching"); the
   *  roster comes back as it went in. */
  function keepOnLoss(c) {
    const b = c.battle;
    if (!b || !c.inner || !c.inner.sim || !featOn(c.inner.sim, 'catch')) return null;
    const g = stageGameOf(b, c.run.starter), end = g.replay(b.seed, g.tactics.commands(c.inner)).state;
    if (!featOn(c.inner.sim, 'items3')) c.run.bag = clone(end.bag || {});   // (integration) under items3 the bag is keepBag's ([mart]: the live battle's bag), set just before
    return keepCatches(c, end);
  }
  /** [catch-fix] A battle lost or left with catches: the CAUGHT screen still shows them (TO PARTY / TO BOX, the nickname), then `after` ('lost': RETRY / BACK;
   *  'world': the map, with the map's own line -- "You got away safely!" -- kept for after). */
  function keptScreen(c, kept, after, fx) {
    if (!kept || !kept.list.length) return;
    c.caughtUi = { ...kept, after, wmsg: after === 'world' ? c.wmsg || null : null };
    if (after === 'world') c.wmsg = null;
    c.scene = 'caught';
  }
  /** The CAUGHT screen: for each catch in turn, GIVE A NICKNAME? YES opens the text entry (effect nickEntry; the host answers C.setNick). */
  function caughtPress(c, action, fx) {
    const U = c.caughtUi;
    if (action === 'up' || action === 'down') { U.cur = 1 - U.cur; return; }
    if (action === 'b' || (action === 'a' && U.cur === 1)) { nextCatch(c, fx); return; }
    if (action === 'a' || action === 'start') {
      const p = U.list[U.i];
      if (p && p.to !== 'none') fx.push({ type: 'nickEntry', value: '', max: NICK_MAX, species: p.species });
      else nextCatch(c, fx);
    }
  }
  function nextCatch(c, fx) {
    const U = c.caughtUi;
    U.i++; U.cur = 1;   // [catch-fix] NO first
    if (U.i < U.list.length) return;
    c.caughtUi = null;
    if (U.after === 'lost') { c.scene = 'lost'; return; }                                       // [catch-fix] a lost battle's catches: then RETRY / BACK
    if (U.after === 'world') { toWorld(c); if (U.wmsg) c.wmsg = U.wmsg; return; }               // [catch-fix] a retreat / an escape item's catches: then the map
    if (U.after === 'ow') { c.scene = 'ow'; return; }                                           // (safari) a safari catch: back to the field
    nextReward(c, fx);
  }
  /** The host's text entry closed with a nickname for the catch on screen. */
  function setNickOf(c0, nick) {
    const c = clone(c0), fx = [];
    if (c.scene !== 'caught' || !c.caughtUi) return { model: c, effects: fx };
    use(c);
    const p = c.caughtUi.list[c.caughtUi.i];
    if (p && p.to !== 'none') c.run = setNick(c.run, p, nick);
    nextCatch(c, fx);
    return { model: c, effects: fx };
  }
  /* the PC at a Pokemon Center: the BOX (withdraw; with a full party, swap with a party member) and the PARTY (deposit) */
  const PC_PAGE = 12;
  function openPc(c) { if (!Array.isArray(c.run.box)) c.run.box = []; c.scene = 'pc'; c.pcUi = { view: c.run.box.length ? 'box' : 'party', cur: 0, swap: -1, note: null }; }
  function pcPress(c, action, fx) {
    const P = c.pcUi, list = P.view === 'box' ? c.run.box : c.run.roster, G = CGEOM.grid;
    const n = list.length, total = n + 1;                          // the last cell is the chip: BOX <-> PARTY
    const ud = action === 'up' ? -1 : action === 'down' ? 1 : 0, lr = action === 'left' ? -1 : action === 'right' ? 1 : 0;
    P.note = null;
    // [catch-fix] a move waits for YES: A on a Pokemon asks first (WITHDRAW / DEPOSIT / SWAP WITH ...?), the cursor on YES; B or NO keeps it where it is
    if (P.ask) {
      if (ud) { P.ask.cur = 1 - P.ask.cur; return; }
      if (action === 'b' || (action === 'a' && P.ask.cur === 1)) { P.ask = null; return; }
      if (action !== 'a' && action !== 'start') return;
      P.ask = null;
      pcDo(c, P, fx);
      return;
    }
    if (ud) { P.cur = Math.max(0, Math.min(total - 1, P.cur + ud * G.cols)); return; }
    if (lr) { P.cur = Math.max(0, Math.min(total - 1, P.cur + lr)); return; }
    if (action === 'b') { if (P.swap >= 0) { P.swap = -1; P.view = 'box'; P.cur = 0; return; } c.pcUi = null; toWorld(c, true); return; }
    if (action !== 'a' && action !== 'start') return;
    if (P.cur >= n) { P.view = P.view === 'box' ? 'party' : 'box'; P.cur = 0; P.swap = -1; return; }
    if (P.view === 'box' && P.swap < 0 && c.run.roster.length >= MAX_ROSTER) { P.swap = P.cur; P.view = 'party'; P.cur = 0; P.note = 'cPartyFull'; return; }
    if (P.view === 'party' && P.swap < 0 && c.run.roster.length <= 1) { P.note = 'cPartyLast'; return; }
    P.ask = { cur: 0 };
  }
  function pcDo(c, P, fx) {
    if (P.view === 'box') {
      const r = withdraw(c.run, P.cur);
      if (r.ok) { c.run = r.run; fx.push({ type: 'withdraw' }); P.cur = Math.min(P.cur, c.run.box.length); }   // an emptied box stays on screen (THE BOX IS EMPTY), the cursor on the chip
      else if (r.why === 'party-full') { P.swap = P.cur; P.view = 'party'; P.cur = 0; P.note = 'cPartyFull'; }
      return;
    }
    if (P.swap >= 0) { const r = pcSwap(c.run, P.cur, P.swap); if (r.ok) { c.run = r.run; fx.push({ type: 'swap' }); } P.swap = -1; P.view = 'box'; P.cur = 0; return; }
    const r = deposit(c.run, P.cur);
    if (r.ok) { c.run = r.run; fx.push({ type: 'deposit' }); P.cur = Math.min(P.cur, c.run.roster.length); }
    else P.note = r.why === 'last-one' ? 'cPartyLast' : r.why === 'box-full' ? 'cBoxFull' : null;
  }
  function pcView(c, v) {
    const P = c.pcUi, box = P.view === 'box', list = box ? c.run.box : c.run.roster, top = box ? Math.floor(P.cur / PC_PAGE) * PC_PAGE : 0;
    v.header = host.pcText ? (box ? host.pcText.withdraw : host.pcText.deposit) : word(box ? 'cBox' : 'party');
    v.count = box ? word('cBoxCount', { a: c.run.box.length, b: 420 }) : '';
    if (!v.count) delete v.count;
    v.cells = list.slice(top, top + PC_PAGE).map((m) => { const h = hpOf(m); return memberView(m, { held: m.held | 0, exp: word('hpOf', { a: h.hp, b: h.max }) }); });
    v.grid = CGEOM.grid; v.cursor = P.cur >= list.length ? v.cells.length : P.cur - top;
    v.chip = { label: word(box ? 'party' : 'cBox'), ...CGEOM.chip };
    v.hits = gridHits(v.cells.length, true).map((h) => (h.i === v.cells.length ? { ...h, i: list.length } : { ...h, i: h.i + top }));
    if (P.ask) {                                                     // [catch-fix] the YES / NO before a move
      const m = list[P.cur], nm = m ? (m.nick || name(m.species)) : '';
      v.msg = [word(box ? 'cWithdrawAsk' : P.swap >= 0 ? 'cSwapAsk' : 'cDepositAsk'), nm];
      const Y = CGEOM.yesNo;
      v.menu = { rows: [{ id: 'yes', label: word('yes') }, { id: 'no', label: word('no') }], cursor: P.ask.cur, ...Y };
      v.hits = [0, 1].map((i) => ({ kind: 'yn', i, x: Y.x, y: Y.y + i * Y.pitch, w: Y.w, h: Y.pitch }));
    }
    else if (P.note) v.msg = [word(P.note)];
    else if (box && !list.length) v.msg = [word('cBoxEmpty')];
    return v;
  }
  // [catch] end
  function finishStage(c) {
    const at = c.battle ? c.battle.node : c.reward ? c.reward.node : c.run.at;
    const owLost = !!(c.reward && c.reward.ow && !c.ow);              // (saves track) an overworld battle's results resumed after a reload: no overworld yet
    c.battle = null; c.inner = null; c.gain = null; c.recruit = null; c.pages = null; c.loot = null; c.promo = null; c.bond = null; c.reward = null; c.prize = 0;   // [track-b] [mart] (prize)
    c.learn = null;   // [t5]
    c.caughtUi = null;   // [catch]
    c.run.at = at;
    toWorld(c);
    if (owLost && SM()) enterStory(c, FX || []);                       // back into the story's overworld, as CONTINUE does
  }
  /* ---- [track-b] the rewards after the EXP screen, in order: the items, the support rank-ups, the promotions, the recruit; then the world map ---- */
  function nextReward(c, fx) {
    if (c.learn && c.learn.q.length && !c.learn.then) { openLearn(c); return; }   // [t5] the learn prompts first
    if (c.loot) { c.scene = 'loot'; return; }
    if (c.bond) { c.scene = 'bond'; return; }
    if (c.promo && c.promo.q.length) { openPromo(c, fx); return; }
    c.promo = null;
    if (c.caughtUi && c.caughtUi.list.length && c.scene !== 'caught') { c.scene = 'caught'; c.caughtUi.i = 0; c.caughtUi.cur = 1; /* [catch-fix] NO first */ return; }   // [catch] the catches (each may be given a nickname)
    if (c.recruit) { c.scene = 'recruit'; c.recruit.cursor = c.recruit.options.length; return; }   // the cursor starts on SKIP: a mashed A never recruits (F97)
    finishStage(c); fx.push({ type: 'stageClear' });
  }
  /* ---- [t5] THE LEARN PROMPT (RULES.md "Moves"): a member with its own list of four that reaches a ROM level-up move (or picks one at the Move
   * Reminder) is asked, in the ROM's own battle lines: "X wants to learn the move M." / "However, X already knows four moves." / "Should another
   * move be forgotten and replaced with M?", then "Which move should be forgotten?" over its four moves and the new one (NEW). A on one of the four:
   * the ROM's "X forgot A..." / "X learned M!"; A on NEW or B: "X did not learn M." Nothing here is site dialogue. ---- */
  const LL = () => host.lines || null;
  const romSay = (k, ...a) => { const L = LL(); const t = L && typeof L[k] === 'function' ? L[k](...a) : null; return t || null; };
  function openLearn(c) {
    const L = c.learn, e = L.q[0], m = c.run.roster[e.ri], nm = name(m.species), mv = moveName(e.move);
    c.scene = 'learn'; L.cur = 0;
    const txt = [romSay('wantLearn', nm, mv), romSay('fourMoves', nm), romSay('replaceAsk', mv)].filter(Boolean).join('\\p');
    L.pages = txt ? pagesOf(txt) : []; L.i = 0; L.yn = 0;
    // [t5-fix] the ROM's "Should another move be forgotten and replaced with M?" is a question: its last page stands over a NO / YES window (NO first)
    L.phase = L.pages.length ? (L.pages.length > 1 ? 'ask' : 'yn') : 'pick';
  }
  function learnRows(c) {
    const e = c.learn.q[0], m = c.run.roster[e.ri], own = movesOf(pack, m);
    // [t5-fix] each move the member knows shows the PP it has now (its own pp: 'carry'; else full)
    const ppNow = (id, k) => (Array.isArray(m.pp) && m.pp.length === own.length ? m.pp[k] | 0 : pack.moves[id] ? pack.moves[id].pp | 0 : 0);
    return [...own.map((id, k) => ({ id, name: moveName(id), tag: word('ppN', { n: ppNow(id, k) }) })), { id: e.move, name: moveName(e.move), tag: word('newMove') }];
  }
  /** The prompt's last page read: the next move asked, or the scene it came from. */
  function learnDone(c, fx) {
    const L = c.learn;
    if (L.q.length) { openLearn(c); return; }
    const then = L.then; c.learn = null;
    if (then === 'remind') { c.scene = 'remind'; return; }
    if (then === 'bagtm') { c.scene = 'bag'; if (c.bagUi) { c.bagUi.mode = 'list'; c.bagUi.tm = null; bagClamp(c); } return; }   // [tm] back to the BAG
    nextReward(c, fx);
  }
  function learnNote(c, lines, fx) {
    const L = c.learn;
    L.ri = L.q[0].ri;                                                     // the member the note is about (the queue moves on)
    L.q.shift();
    L.pages = lines.length ? pagesOf(lines.join('\\p')) : []; L.i = 0;
    if (L.pages.length) L.phase = 'note'; else learnDone(c, fx);
  }
  function learnPress(c, action, fx) {
    const L = c.learn, go = action === 'a' || action === 'b' || action === 'start';
    if (L.phase === 'ask' || L.phase === 'note') {
      if (!go) return;
      L.i++;
      if (L.phase === 'ask' && L.i >= L.pages.length - 1) { L.i = L.pages.length - 1; L.phase = 'yn'; L.yn = 0; return; }   // [t5-fix] the question's page
      if (L.i < L.pages.length) return;
      learnDone(c, fx); return;
    }
    if (L.phase === 'yn') {                                               // [t5-fix] NO (or B): "X did not learn M."; YES: "Which move should be forgotten?"
      if (action === 'up' || action === 'down') { L.yn = 1 - (L.yn | 0); return; }
      if (!go) return;
      if (action !== 'b' && (L.yn | 0) === 1) { L.phase = 'pick'; L.cur = 0; return; }
      const e = L.q[0], nm = name(c.run.roster[e.ri].species);
      fx.push({ type: 'learnSkip', member: e.ri, move: e.move });
      learnNote(c, [romSay('notLearn', nm, moveName(e.move))].filter(Boolean), fx); return;
    }
    const rows = learnRows(c), ud = action === 'up' ? -1 : action === 'down' ? 1 : 0;
    if (ud) { L.cur = (L.cur + rows.length + ud) % rows.length; return; }
    const e = L.q[0], m = c.run.roster[e.ri], nm = name(m.species);
    if (action === 'b' || ((action === 'a' || action === 'start') && L.cur >= rows.length - 1)) {
      fx.push({ type: 'learnSkip', member: e.ri, move: e.move });
      learnNote(c, [romSay('notLearn', nm, moveName(e.move))].filter(Boolean), fx); return;
    }
    if (action !== 'a' && action !== 'start') return;
    const old = rows[L.cur].id;
    c.run.roster[e.ri] = teach(pack, m, e.move, L.cur);
    if (L.then === 'bagtm' && L.tm) c.run = spendMachine(c.run, RID, L.tm);   // [tm] a TM is used up once its move is learned (an HM is kept)
    fx.push({ type: 'learn', member: e.ri, move: e.move, forgot: old });
    learnNote(c, [romSay('forgot', nm, moveName(old)), romSay('learned', nm, moveName(e.move))].filter(Boolean), fx);
  }
  function learnView(c, v) {
    const L = c.learn, e = L.q[0], G = CGEOM.bagList;
    if (L.phase !== 'pick') {
      const ri = L.phase === 'note' ? L.ri : e ? e.ri : -1, m = c.run.roster[ri] || null;
      v.header = m ? name(m.species) : '';
      v.side = m ? { ...CGEOM.bagSide, item: 0, species: m.species, grey: false, tag: '{LV}' + m.level } : { ...CGEOM.bagSide, item: 0, grey: false, tag: '' };
      v.list = m ? { ...G, top: 0, cursor: -1, rows: movesOf(pack, m).map((id) => ({ id: 0, name: moveName(id), count: '', grey: false })) } : { ...G, top: 0, cursor: -1, rows: [] };
      v.msg = (L.pages[L.i] || []).slice();
      v.hits = [];
      if (L.phase === 'yn') {                                             // [t5-fix] the ROM question over the site's NO / YES window (askView's geometry)
        const g = CGEOM.ask;
        v.ask = { lines: v.msg, menu: { rows: [{ id: 'no', label: word('no') }, { id: 'yes', label: word('yes') }], cursor: L.yn | 0, ...g } };
        delete v.msg; if (v.side) v.side.tag = '';                         // (the window stands over the side panel's LV line)
        v.hits = [0, 1].map((i) => ({ kind: 'ask', i, x: g.x, y: g.y + i * g.pitch, w: g.w, h: g.pitch }));
      }
      return v;
    }
    const m = c.run.roster[e.ri], rows = learnRows(c);
    v.header = name(m.species);
    v.list = { ...G, top: 0, cursor: L.cur, rows: rows.map((r) => ({ id: 0, name: r.name, count: r.tag, grey: false })) };
    v.side = { ...CGEOM.bagSide, item: 0, species: m.species, grey: false, tag: '{LV}' + m.level };
    const q = romSay('whichForget');
    v.msg = q ? pagesOf(q)[0] || [] : [];
    v.hits = rows.map((_, i) => ({ i, x: G.x, y: G.y + i * G.pitch, w: G.w, h: G.pitch }));
    return v;
  }
  /* ---- [t5] THE MOVE REMINDER (a Center): a member, then a ROM level-up move at or below its level that it does not know now (progress.js
   * reminderMoves); a free slot learns it at once (the ROM's learned line), a full list opens the learn prompt. ---- */
  function remindPress(c, action, fx) {
    const R = c.remind;
    if (R.note) { if (action === 'a' || action === 'b' || action === 'start') R.note = null; return; }
    const ud = action === 'up' ? -1 : action === 'down' ? 1 : 0, lr = action === 'left' ? -1 : action === 'right' ? 1 : 0;
    if (R.mode === 'member') {
      const G = CGEOM.grid, n = c.run.roster.length;
      if (ud) { R.mcur = Math.max(0, Math.min(n - 1, R.mcur + ud * G.cols)); return; }
      if (lr) { R.mcur = Math.max(0, Math.min(n - 1, R.mcur + lr)); return; }
      if (action === 'b') { c.remind = null; toWorld(c, true); return; }
      if (action === 'a' || action === 'start') { if (!reminderMoves(pack, c.run.roster[R.mcur]).length) R.note = [word('noMoves')]; else { R.mode = 'moves'; R.cur = 0; R.top = 0; } }
      return;
    }
    const list = reminderMoves(pack, c.run.roster[R.mcur]), n = list.length, L = CGEOM.bagList;
    if (ud && n) { R.cur = (R.cur + n + ud) % n; if (R.cur < R.top) R.top = R.cur; if (R.cur >= R.top + L.rows) R.top = R.cur - L.rows + 1; return; }
    if (action === 'b') { R.mode = 'member'; return; }
    if ((action === 'a' || action === 'start') && n) {
      const id = list[R.cur], m = c.run.roster[R.mcur];
      fx.push({ type: 'remind', member: R.mcur, move: id });
      R.mode = 'member';
      if (movesOf(pack, m).length < 4) {
        c.run.roster[R.mcur] = teach(pack, m, id);
        const t = romSay('learned', name(m.species), moveName(id));
        R.note = t ? pagesOf(t)[0] || null : null;
        return;
      }
      c.learn = { q: [{ ri: R.mcur, move: id }], cur: 0, phase: 'ask', pages: null, i: 0, then: 'remind' };
      openLearn(c);
    }
  }
  function remindView(c, v) {
    const R = c.remind;
    if (R.mode === 'member') {
      v.header = word('reminder');
      v.cells = c.run.roster.map((mb) => ({ species: mb.species, name: name(mb.species), level: mb.level, exp: word('movesN', { n: reminderMoves(pack, mb).length }), held: mb.held | 0 }));
      v.grid = CGEOM.grid; v.cursor = R.mcur;
      v.hits = gridHits(v.cells.length, false);
    } else {
      const m = c.run.roster[R.mcur], list = reminderMoves(pack, m), L = CGEOM.bagList;
      v.header = name(m.species);
      v.list = { ...L, top: R.top, cursor: R.cur, rows: list.slice(R.top, R.top + L.rows).map((id) => ({ id: 0, name: moveName(id), count: word('ppN', { n: pack.moves[id] ? pack.moves[id].pp | 0 : 0 }), grey: false })) };
      v.side = { ...CGEOM.bagSide, item: 0, species: m.species, grey: false, tag: '{LV}' + m.level };
      v.msg = [word('remindHint')];
      v.hits = v.list.rows.map((_, i) => ({ i: R.top + i, x: L.x, y: L.y + i * L.pitch, w: L.w, h: L.pitch }));
    }
    if (R.note) v.msg = R.note.slice();
    return v;
  }
  /* ---- [track-b:promote] the PROMOTION scene: a branch choice when there is more than one form, the ROM's evolution scene, CANCEL with B ---- */
  function openPromo(c, fx) {
    const P = c.promo, e = P.q[0];
    c.scene = 'promote'; P.cur = 0; P.t = 0;
    if (e.opts.length > 1) { P.phase = 'choose'; P.pick = null; }
    else { P.phase = 'anim'; P.pick = clone(e.opts[0]); fx.push({ type: 'evolving', species: c.run.roster[e.ri].species }); }
  }
  function promoNext(c, fx) {
    const P = c.promo;
    P.q.shift(); P.pick = null; P.phase = 'idle';
    if (P.q.length) { openPromo(c, fx); return; }
    if (P.from === 'bag') { c.promo = null; c.scene = 'bag'; return; }
    c.promo = null; nextReward(c, fx);
  }
  function promoApply(c, fx) {
    const P = c.promo, e = P.q[0], m = c.run.roster[e.ri], o = P.pick;
    const from = m.species;
    m.species = o.target;
    if (o.how === 'item' && o.item > 0) { c.run.bag[o.item] = (c.run.bag[o.item] | 0) - 1; if (c.run.bag[o.item] <= 0) delete c.run.bag[o.item]; }
    if (o.held && (m.held | 0) === o.held) m.held = 0;                  // the held item the evolution names is used up (the ROM's trade-with-item)
    P.phase = 'done'; P.from0 = from;
    fx.push({ type: 'evolved', species: o.target, from });
  }
  function promoPress(c, action, fx) {
    const P = c.promo, e = P.q[0], n = e.opts.length, G = CGEOM.grid;
    const ud = action === 'up' ? -1 : action === 'down' ? 1 : 0, lr = action === 'left' ? -1 : action === 'right' ? 1 : 0;
    if (P.phase === 'choose') {
      if (ud) { P.cur = Math.max(0, Math.min(n, P.cur + ud * G.cols)); return; }
      if (lr) { P.cur = Math.max(0, Math.min(n, P.cur + lr)); return; }
      if (action === 'b' || ((action === 'a' || action === 'start') && P.cur === n)) { fx.push({ type: 'evoCancel' }); promoNext(c, fx); return; }
      if (action === 'a' || action === 'start') { P.pick = clone(e.opts[P.cur]); P.phase = 'anim'; P.t = 0; fx.push({ type: 'evolving', species: c.run.roster[e.ri].species }); }
      return;
    }
    // B stops it (the ROM's cancel); A / START skips the flashing to the end (the site's SKIP, as the battle's: the evolution completes)
    if (P.phase === 'anim') { if (action === 'b') { P.phase = 'stopped'; fx.push({ type: 'evoStop' }); } else if (action === 'a' || action === 'start') { P.t = EVO_END; promoApply(c, fx); } return; }
    if (action === 'a' || action === 'b' || action === 'start') promoNext(c, fx);
  }
  // [track-b:promote] end

  /* ---- [track-b:prep] PREPARATIONS' MAP: the stage exactly as FIGHT will begin it (the same record, on the seed FIGHT will draw), read-only: the cursor,
   * any unit's window and STATUS (X), the danger zone (SELECT); A on one of your units then on another swaps their starting places (the deploy order:
   * sim.js places units on the deploy tiles in slot order); START = FIGHT; B = back to the deploy grid ---- */
  function openPrep(c, fx) {
    const seed = nextSeed(c.seed);                                       // = stageSeed(c) at FIGHT: the peek is the battle
    c.prep = { b: battleOf(c, c.pending, c.deploy, seed), hold: -1, seed };
    c.inner = stageGameOf(c.prep.b, c.run.starter).tactics.preview(seed);
    c.scene = 'prepmap';
    fx.push({ type: 'prepMap' });
  }
  function closePrep(c) { c.prep = null; c.inner = null; c.scene = 'deploy'; }
  function prepPress(c, action, fx) {
    const P = c.prep, T = stageGameOf(P.b, c.run.starter).tactics, m = c.inner;
    if (m.mode === 'status') { if (action === 'a' || action === 'b' || action === 'x' || action === 'select') c.inner = T.press(m, 'b').model; return; }
    if (['up', 'down', 'left', 'right', 'l', 'r', 'select'].includes(action)) { c.inner = T.press(m, action).model; return; }
    if (action === 'x') { c.inner = T.press(m, 'x').model; return; }
    if (action === 'start') { closePrep(c); beginSelected(c); fx.push({ type: 'start', mode: 'campaign', stage: c.battle.stage, kind: c.battle.kind }); return; }
    if (action === 'b') { if (P.hold >= 0) P.hold = -1; else closePrep(c); return; }
    if (action !== 'a') return;
    const u = m.sim.units.find((x) => x.alive && x.cell === m.cursor);
    if (!u) { P.hold = -1; return; }
    if (u.side !== 0) { P.hold = -1; c.inner = T.press(m, 'x').model; return; }        // a foe: its STATUS
    const k = Number(u.id.slice(1));
    if (P.hold < 0) { P.hold = k; return; }
    if (P.hold === k) { P.hold = -1; return; }
    const d = c.deploy, t = d[P.hold]; d[P.hold] = d[k]; d[k] = t;
    P.hold = -1;
    P.b = battleOf(c, c.pending, c.deploy, P.seed);
    const nm = stageGameOf(P.b, c.run.starter).tactics.preview(P.seed);
    nm.cursor = m.cursor; nm.cam = m.cam; nm.camGoal = m.camGoal;
    c.inner = nm;
    fx.push({ type: 'formation' });
  }

  // [uiclear] the formation map's own boxes, placed by place.js with the battle's: the FIGHT / BACK column (a corner, the top right first) and the
  // title line (FORMATION + the stage, or SWAP WITH? while a unit is held; the top left first)
  function prepPlace(v, held, text) {
    const F = CGEOM.chip, B = CGEOM.prepBack, gap = B.y - F.y, colH = gap + B.h, HH = 14;
    const HW = Math.min(156, (host.measure ? host.measure('normal', text) : 152) + 8);      // as wide as its words (SWAP WITH? is short), at most the old 156
    const cols = [[F.x, F.y], [6, F.y], [F.x, 160 - 6 - colH], [6, 160 - 6 - colH]];
    const chips = { id: 'prepChips', levels: 2, cands: cols.map(([x, y]) => ({ rects: [{ x: x - 2, y: y - 2, w: F.w + 4, h: colH + 4 }], set: [x, y] })),
      apply: (s) => { const [x, y] = s || cols[0]; v.chips[0].x = x; v.chips[0].y = y; v.chips[1].x = x; v.chips[1].y = y + gap; } };
    // the top left first; then beside the column, the other corners, the bottom edge's middle
    const heads = []; for (const y of [6, 160 - 6 - HH]) for (const x of [8, F.x - 2 - 6 - 6 - HW, 6 + F.w + 2 + 6 + 6, 240 - 8 - HW, 120 - (HW >> 1)]) heads.push([x, y]);
    const head = { id: 'prepHead', levels: held >= 0 ? 1 : 0, cands: heads.map(([x, y]) => ({ rects: [{ x: x - 6, y: y - 6, w: HW + 12, h: HH + 12, in: { x, y, w: HW, h: HH } }], set: [x, y] })),
      apply: (s) => { v.head = s ? { x: s[0], y: s[1], w: HW, h: HH, text, prompt: held >= 0 } : null; } };
    const inner = v.inner;
    delete inner.boxes;
    layout(inner, { keep: [held], extra: [chips, head] });
    v.boxes = inner.boxes.filter((b) => b.layer === 'outer');
  }
  function toDeploy(c, p) {
    c.pending = p; c.scene = 'deploy'; c.wmenu = null;
    c.deploy = c.run.roster.map((_, i) => i).slice(0, Math.min(DEP(c), c.run.roster.length));   // [deploy5]
    c.cur = c.run.roster.length;        // the cursor starts on BEGIN: a mashed A starts the battle with the default squad, it never benches the lead (F97)
  }
  function beginSelected(c) {
    startBattle(c, c.pending, c.deploy, stageSeed(c));
    c.games++;
  }

  /* ---- the TRAINER screen (the Arena account's trainer: name, look, colours, hair, front figure) ---- */
  const PROF_ROWS = ['name', 'look', 'paint', 'hair', 'front', 'save', 'back'];
  const CYCLED = ['look', 'paint', 'hair', 'front'];
  function openProfile(c, from) {
    c.prof = { from, row: c.me ? 1 : 0, draft: draftOf(c.me, host.looks), msg: null, busy: false };
    c.scene = 'profile'; c.wmenu = null;
  }
  function closeProfile(c) {
    const from = c.prof.from; c.prof = null;
    if (from === 'world' && c.run) toWorld(c, 'trainer');
    else { c.scene = 'title'; c.cur = Math.max(0, titleRows(c).findIndex((r) => r.id === 'trainer')); }
  }
  function profilePress(c, action, fx) {
    const P = c.prof, ud = action === 'up' ? -1 : action === 'down' ? 1 : 0, lr = action === 'left' ? -1 : action === 'right' ? 1 : 0;
    if (P.busy) return;
    if (P.msg) { if (action === 'a' || action === 'b' || action === 'start') P.msg = null; return; }
    if (ud) { P.row = (P.row + PROF_ROWS.length + ud) % PROF_ROWS.length; return; }
    const id = PROF_ROWS[P.row];
    if (lr) { if (CYCLED.includes(id)) { P.draft = cycle(P.draft, id, lr, host.looks); fx.push({ type: 'look', key: id }); } return; }
    if (action === 'b') { closeProfile(c); return; }
    if (action !== 'a' && action !== 'start') return;
    if (id === 'name') { fx.push({ type: 'nameEntry', value: P.draft.name }); return; }
    if (CYCLED.includes(id)) { P.draft = cycle(P.draft, id, 1, host.looks); fx.push({ type: 'look', key: id }); return; }
    if (id === 'save') {
      if (!P.draft.name.trim()) { fx.push({ type: 'nameEntry', value: '', thenSave: true }); return; }
      P.busy = true; fx.push({ type: 'saveTrainer', draft: clone(P.draft) }); return;
    }
    if (id === 'back') closeProfile(c);
  }
  /** The host's text entry closed with a name: the draft takes it (and, when SAVE asked for the name first, the save goes on). */
  function setName(c0, name, thenSave = false) {
    const c = clone(c0), fx = [];
    if (c.scene !== 'profile' || !c.prof) return { model: c, effects: fx };
    c.prof.draft.name = String(name);
    if (thenSave && c.prof.draft.name.trim()) { c.prof.busy = true; c.prof.row = PROF_ROWS.indexOf('save'); fx.push({ type: 'saveTrainer', draft: clone(c.prof.draft) }); }
    return { model: c, effects: fx };
  }
  /** The host wrote the draft (a trainer_store.js result): SAVED, or why not. */
  function saved(c0, r) {
    const c = clone(c0);
    if (c.scene !== 'profile' || !c.prof) return c;
    c.prof.busy = false;
    if (r && r.ok) c.prof.msg = r.notSaved ? [word('saved'), word('notKept')] : [word('saved')];
    else c.prof.msg = [word('notSaved'), r && r.code === 'read-only' ? word('readOnly') : r && r.code === 'name' ? word('badName') : ''].filter(Boolean);
    return c;
  }
  /** The active Arena trainer (trainer.js meOf) and its Tactics record ({ won, lost }). An open TRAINER screen whose draft was not edited follows it. */
  function setMe(c0, me, stats) {
    const c = clone(c0);
    c.me = me ? clone(me) : null;
    if (stats) c.mestats = { won: stats.won | 0, lost: stats.lost | 0 };
    if (c.prof && !c.prof.busy && !c.prof.msg && JSON.stringify(c.prof.draft) === JSON.stringify(draftOf(c0.me, host.looks))) c.prof.draft = draftOf(c.me, host.looks);
    return c;
  }
  // (teachy) begin -- THE TEACHY TV / HOW TO PLAY (tv.js, RULES.md "The Teachy TV and HOW TO PLAY"): the old man's gift is used from the BAG, the
  // world map's node menu and (through the BAG) the overworld's START menu; a run without it gets HOW TO PLAY, the site's programs alone
  /** the run's TEACHY TV: host.teachy() (the ROM's programs, read from Ultra Violet) when the run's bag holds its item, else null */
  function tvRom(c) { const t = host.teachy ? host.teachy() : null; return t && c && c.run && ((c.run.bag || {})[t.item] | 0) > 0 ? t : null; }
  const tvRomView = (c) => (c.tv && c.tv.kind === 'teachy' ? tvRom(c) : null);
  function openTv(c, from, fx) { c.tv = newTv(tvRom(c) ? 'teachy' : 'howto', from); c.scene = 'tv'; c.wmenu = null; if (fx) fx.push({ type: 'tv', kind: c.tv.kind, from }); }
  function closeTv(c) {
    const from = c.tv.from; c.tv = null;
    if (from === 'bag') { c.scene = 'bag'; return; }
    if (from === 'ow' && c.ow) { c.scene = 'ow'; return; }
    if (from === 'map') { toWorld(c); return; }                         // [bag] SELECT's registered TEACHY TV: back on the map itself
    toWorld(c, 'tv');                                                   // back on the node menu, on its TEACHY TV / HOW TO PLAY row
  }
  function tvApply(c, r) { c.tv = r.tv; if (r.close) closeTv(c); }
  // (dex) begin -- THE POKeDEX (dex.js, RULES.md "The Pokedex"): the run's seen / caught record (pc.js dexOf) as the games' list, its orders, each
  // species' ROM entry (host.dexEntry: category, height, weight, text) and its AREA on the zone's own map (the nodes whose wild tables hold it)
  function dexCtx(c) {
    const kind = host.romOf ? host.romOf(RID) : 'sg';
    const entry = (sp) => (host.dexEntry ? host.dexEntry(kind, pack, sp) : null);
    return {
      pack, dex: dexOf(c.run), entry, measure: entry,
      areas: (sp) => NODES.map((n, i) => (n.wild && (n.wild.slots || []).some((s) => s && s.species === sp) ? i : -1)).filter((i) => i >= 0),
    };
  }
  function openDex(c, from, fx) { c.dexUi = openDexAt(from, dexCtx(c)); c.scene = 'dex'; c.wmenu = null; if (fx) fx.push({ type: 'dex', from }); }
  /** [party-more] the party menu's POKeDEX: the member's own entry (its cry plays as it opens, as from the list) */
  function openDexEntry(c, sp, fx) {
    c.dexUi = openDexEntryAt('party', dexCtx(c), sp); c.scene = 'dex';
    if (fx) fx.push({ type: 'dex', from: 'party' });
    if (c.dexUi.page && c.dexUi.sp) FX.push({ type: 'owAudio', kind: 'cry', id: c.dexUi.sp, region: RID });
  }
  function closeDex(c) {
    const from = c.dexUi.from; c.dexUi = null;
    if (from === 'party') { c.scene = 'party'; c.party.menu = { kind: 'main', cur: 0 }; return; }   // [party-more] back on the member's menu (the game: on its top row)
    toWorld(c, 'dex');                                                  // the node menu, or the overworld's START menu, on its POKeDEX row
    if (from === 'ow' && c.ow && c.scene !== 'ow') c.scene = 'ow';
  }
  function dexApply(c, r) {
    c.dexUi = r.dex;
    if (r.cry) FX.push({ type: 'owAudio', kind: 'cry', id: r.cry, region: RID });
    if (r.close) closeDex(c);
  }
  // (dex) end
  // (card) begin -- THE TRAINER CARD (card.js, RULES.md "The trainer card"): the name, money, Pokedex, time, story and record, the trainer's
  // picture and the zone's eight badges (the ROM's pictures; host.shop.badgeFlags: which leaders' stages are won)
  function openCard(c, from) { c.cardUi = { from }; c.scene = 'tcard'; c.wmenu = null; }
  function closeCard(c) { c.cardUi = null; toWorld(c, 'card'); }
  function cardCtx(c) {
    const run = c.run, z = (run && run.region) || RID, R = REG[z], t = playClock((run && run.time) | 0), d = dexOf(run);
    const flags = SHOP && SHOP.badgeFlags && R && R.story ? SHOP.badgeFlags(z, { cleared: run.cleared | 0, clearedIds: R.story.stages.slice(0, run.cleared | 0).map((st) => (st.entry ? st.entry.id : st.id)) }) : [];
    return {
      name: playerName(c), money: SHOP && SHOP.text ? SHOP.text('money', [run.money | 0]) : '', caught: d.caught.length, seen: d.seen.length,
      time: word(t.m < 10 ? 'playTime0' : 'playTime', { a: t.h, b: t.m }), story: word('storyCount', { a: Math.min(run.cleared | 0, N), b: N }),
      record: word('wonLost', { a: c.mestats ? c.mestats.won | 0 : 0, b: c.mestats ? c.mestats.lost | 0 : 0 }), badges: flags,
      front: c.me && Number.isInteger(c.me.front) ? c.me.front : null, look: c.me && Number.isInteger(c.me.gfx) ? { gfx: c.me.gfx, paint: c.me.paint, hair: c.me.hair } : null,
      kind: host.romOf ? host.romOf(z) : 'sg',
    };
  }
  // (card) end
  // (pc) begin -- THE PC (pcbox.js over storage.js, RULES.md "The PC"): 14 boxes of 30 places, each with a name and the zone's ROM wallpaper,
  // MOVE / WITHDRAW / STORE / RELEASE and the box's JUMP / WALLPAPER / NAME, in the zone's ROM words (host.pcRom: pcbox_rom.js)
  function pcbCtx(c) {
    const kind = host.romOf ? host.romOf(RID) : 'sg', R = host.pcRom || null;
    return {
      text: R ? R.text(kind) : null, wallCount: R ? R.count(kind) : 0, defaultWall: (b) => (R ? R.defaultWall(kind, b) : 0),
      label: (m) => { const mv = memberView(m); return { name: mv.name, level: word('pcLv', { a: mv.level }) }; },
      words: { party: word('pcParty'), close: word('pcClose'), keys: word('pcKeys'), yes: word('yes'), no: word('no') },
    };
  }
  // (daycare) begin -- the DAY-CARE (daycare.js / daycare_menu.js): its talk, every line the zone ROM's own
  const dcKind = () => (host.romOf ? host.romOf(RID) : 'sg');
  function dcCtx(c) {
    const kind = dcKind(), rom = host.dcRom ? host.dcRom(kind) : null;
    return {
      kind, pack,
      say: (key, vals) => { const t = dcLine(rom, kind, key, vals, playerName(c)); return t ? pagesOf(t) : []; },
      name: (m) => memberView(m).name,
      label: (m) => { const mv = memberView(m); return { name: mv.name, level: word('pcLv', { a: mv.level }) }; },
      words: { yes: word('yes'), no: word('no'), cancel: host.pcRom ? host.pcRom.text(kind).menu.cancel : word('back') },
    };
  }
  function openDc(c) { const d = dayCareAt(RID, NODES[here(c)].id); if (!d) return; const r = openDayCare(c.run, d, dcCtx(c)); c.dc = r.ui; c.run = r.run; for (const e of r.effects) FX.push(e); c.scene = 'care'; }
  function dcApply(c, r) { c.dc = r.ui; c.run = r.run; for (const e of r.effects || []) FX.push(e); if (r.close) { c.dc = null; toWorld(c, 'daycare'); } }
  /** the roads walked: the Day-Care's Pokemon grow, an Egg may come, the Eggs carried hatch (the ROM's "... hatched from the Egg!") */
  function dcSteps(c, roads, fx) {
    if (!(roads > 0) || (!c.run.care && !c.run.eggs)) return null;
    const d = DAYCARE_OF(), rand = () => { c.seed = nextSeed(c.seed); return (c.seed >>> 16) % 100; };
    const r = dcWalk(c.run, pack, roads * STEPS_PER_ROAD, { eggs: !!(d && d.eggs), rand, maxHpOf: (m) => STATS(m).maxHp, seed: c.seed });
    c.run = r.run;
    if (!r.hatched.length) return null;
    for (const h of r.hatched) fx.push({ type: 'hatch', species: h.species, to: h.to });
    const h = r.hatched[0], m = (h.to === 'box' ? c.run.box : c.run.roster)[h.index];
    const t = dcLine(host.dcRom ? host.dcRom(dcKind()) : null, dcKind(), 'hatched', [m ? memberView(m).name : name(h.species)], playerName(c));
    return t ? pagesOf(t)[0] || null : null;
  }
  /** (friend) each road walked is 128 steps: each party member +1 friendship half the time (pokeemerald: every 128 steps, Random() & 1) */
  function friendWalk(c, roads) {
    for (let k = 0; k < roads; k++) c.run.roster = c.run.roster.map((m, i) => ((nextSeed((c.seed ^ Math.imul(k * 7 + i + 1, 0x9e3779b1) ^ Math.imul(c.tick | 0, 0x85ebca6b)) >>> 0) >>> 16) & 1 ? m : friendAdd(pack, m, 'walk')));   // (its own draw: the map's encounters keep theirs)
  }
  const DAYCARE_OF = () => { for (const n of NODES) { const d = dayCareAt(RID, n.id); if (d) return d; } return null; };
  // (daycare) end
  // (weekday) begin -- the Weekday family (weekday.js): their talk, the ROM's day list, their item
  function wkCtx(c) {
    const rom = host.dcRom ? host.dcRom('sg') : null;
    return { rom, say: (at, vals) => { const t = wkLine(rom, at, vals, playerName(c)); return t ? pagesOf(t) : []; }, itemName: (id) => (kit.info(id) ? kit.info(id).name : ''),
      words: { cancel: host.pcRom ? host.pcRom.text('sg').menu.cancel : word('back') } };
  }
  function openWk(c) { const s = weekdayAt(RID, NODES[here(c)].id); if (!s) return; const r = openWeekday(c.run, s, wkCtx(c)); c.wk = r.ui; c.run = r.run; for (const e of r.effects) FX.push(e); c.scene = 'wkd'; }
  function wkApply(c, r) { c.wk = r.ui; c.run = r.run; for (const e of r.effects || []) FX.push(e); if (r.close) { c.wk = null; toWorld(c, 'weekday'); } }
  // (weekday) end
  // (services) begin -- the Name Rater and the Move Deleter (services.js): their talk, every line the zone ROM's own
  function svCtx(c) {
    const kind = dcKind(), rom = host.dcRom ? host.dcRom(kind) : null;
    return {
      pack, say: (at, vals) => { const t = svLine(rom, at, vals, playerName(c)); return t ? pagesOf(t) : []; },
      name: (m) => memberView(m).name, speciesName: (m) => name(m.species), moveName,
      label: (m) => { const mv = memberView(m); return { name: mv.name, level: word('pcLv', { a: mv.level }) }; },
      words: { yes: word('yes'), no: word('no'), cancel: host.pcRom ? host.pcRom.text(kind).menu.cancel : word('back') },
    };
  }
  /** (fame) the story reached the Hall of Fame (its beat seen, not replayed): the party is recorded */
  function fameCheck(c, fx) {
    if (!c.run || !fx.some((e) => e && e.type === 'storyBeat' && e.beat === 'hall-of-fame' && !e.headless)) return;
    c.run = fameRecord(c.run, c.run.roster.map((m) => ({ species: m.species, level: m.level, name: memberView(m).name })));
    fx.push({ type: 'fameRecord', n: c.run.hof.length });
  }
  function fameText(c) { const rom = host.dcRom ? host.dcRom(dcKind()) : null, T = FAME_TEXT[RID] || {}; return { no: (n) => fameLine(rom, T.no, [String(n)]) || word('creditsFame') + ' ' + n, lv: word('creditsLv') }; }
  function openSv(c, kind) { const sv = serviceAt(RID, NODES[here(c)].id).find((x) => x.kind === kind); if (!sv) return; const r = openService(c.run, kind, sv.cfg, svCtx(c)); c.sv = r.ui; c.run = r.run; for (const e of r.effects) FX.push(e); c.scene = 'svc'; }
  function svApply(c, r) { c.sv = r.ui; c.run = r.run; for (const e of r.effects || []) FX.push(e); if (r.close) { c.sv = null; toWorld(c, 'svc'); } }
  /** the Name Rater's text entry answered (effect raterEntry; null: cancelled) */
  function setRaterNameOf(c0, nick) {
    const c = clone(c0); FX = [];
    if (c.scene === 'svc' && c.sv && c.run) svApply(c, svNamed(c.sv, c.run, nick == null ? null : String(nick).slice(0, NICK_MAX), svCtx(c)));
    return { model: c, effects: FX };
  }
  // (services) end
  function openPcb(c) { c.pcb = openPcBox(c.run); c.scene = 'pcb'; c.wmenu = null; }
  function pcbApply(c, r) {
    c.pcb = r.ui; c.run = r.run;
    for (const e of r.effects || []) FX.push(e);
    if (r.close) { c.pcb = null; toWorld(c, 'pc'); }
  }
  /** the box's NAME (effect boxNameEntry: the host's text entry answers here; an empty name gives the box its ROM name back) */
  function setBoxNameOf(c0, nm) {
    const c = clone(c0); FX = [];
    if (c.scene === 'pcb' && c.pcb && c.run) c.run = renameBox(c.run, c.pcb.b, String(nm || '').slice(0, BOX_NAME_MAX));
    return { model: c, effects: FX };
  }
  // (pc) end
  /** THE FIRST BALLS (a site hint): the press / tap / tick that takes the run's Poke Balls from none to some (bought, given by a story script, a drop)
   *  marks a hint, shown once per zone (host.tipSeen: the browser's record, boot.js) at the next quiet moment on the world map or the overworld */
  const ballsIn = (c) => Object.entries((c && c.run && c.run.bag) || {}).reduce((a, [id, n]) => { const inf = kit.info(Number(id)); return a + (inf && inf.ball > 0 ? n | 0 : 0); }, 0);
  const quiet = (c) => (c.scene === 'world' && !c.wmenu && !c.walk && !c.wmsg && !c.ask) || (c.scene === 'ow' && !!SM() && SM().owIdle(c) && !c.owNote && !c.owMenu);
  function tipAfter(c0, r) {
    const c = r && r.model;
    if (!c || c === c0 || !c.run || !c0 || !c0.run) return r;
    const k = 'balls:' + (c.run.region || RID), seen = (c.tips && c.tips[k]) || (host.tipSeen && host.tipSeen(k));
    if (!c.tipPending && !seen && ballsIn(c0) === 0 && ballsIn(c) > 0) c.tipPending = k;
    if (c.tipPending && quiet(c)) {
      const line = word(tvRom(c) ? 'tipTv' : 'tipHowTo');
      if (c.scene === 'world') c.wmsg = [line]; else c.owNote = { text: line };
      c.tips = { ...(c.tips || {}), [c.tipPending]: 1 };
      r.effects.push({ type: 'tip', key: c.tipPending }); c.tipPending = null;
    }
    return r;
  }
  // (teachy) end
  /* ---- (items track) the BAG: the run's items (ROM icons, names, descriptions) and EQUIP / TAKE onto the roster (Fire Emblem's preparations) ---- */
  const kit = host.items;
  /* ---- [tm] TMs AND HMs (RULES.md "TMs and HMs"; machines.js): a SoulGold TM / HM is a bag item, and its row carries its machine; a FireRed-engine
   * zone's lives in the zone's story bag only (item tmItem0 + k), and joins the list as a row of its own where the TMs pocket stands (its icon: the
   * kit's TM / HM of the same number; its name: the ROM move; its count: the zone ROM's item name). ---- */
  function machinesOf(c) { const S = c.run.story && c.run.story[RID]; return machineRows(pack, { bag: c.run.bag, storyItems: S && S.items, storyItem0: (REG[RID] && REG[RID].machineItem0) | 0 }); }
  const kitMachine = (e) => { const m = ((host.pack && host.pack.machines) || []).find((x) => x && x.kind === e.kind && x.number === e.number); return m && kit.info(m.item | 0) ? m.item | 0 : 0; };
  const machOf = (e) => ({ k: e.k, kind: e.kind, number: e.number, move: e.move, item: e.item, sid: e.sid });          // (the model's copy: no Infinity)
  function bagRows(c) {
    const rows = bagList(c.run.bag || {}, kit), ms = machinesOf(c);
    if (!ms.length) return rows;
    const at = new Map(ms.filter((e) => e.item > 0).map((e) => [e.item, e]));
    for (const r of rows) if (at.has(r.id)) r.mach = machOf(at.get(r.id));
    const extra = ms.filter((e) => !(e.item > 0)).map((e) => ({ id: kitMachine(e), count: e.count === Infinity ? 1 : e.count, pocket: POCKET.TMS, mach: machOf(e) }));
    if (!extra.length) return rows;
    const rank = (q) => { const i = POCKET_ORDER.indexOf(q); return i < 0 ? 99 : i; }, k = rows.findIndex((r) => rank(r.pocket) > rank(POCKET.TMS));
    rows.splice(k < 0 ? rows.length : k, 0, ...extra);
    return rows;
  }
  /** a machine row's name and count: SoulGold's ROM item ("TM01 Work Up") and x n (an HM: none); a story-bag one's ROM move and the zone ROM's item name */
  function machLabel(r) {
    const e = r.mach;
    if (e.item > 0) return { name: kit.info(r.id).name, count: e.kind === 'HM' ? '' : word('times', { n: r.count }) };
    const rn = REG[RID] && REG[RID].romItemName ? REG[RID].romItemName(REG[RID].machineItem0 + e.k) : '';
    return { name: moveName(e.move), count: rn };
  }
  const rowInfo = (r) => (r && r.id ? kit.info(r.id) : null);
  /** A on a TM / HM: the ROM's "Booted up a TM." / "It contained M. Teach M to a Pokemon?" over NO / YES, then the party with ABLE / NOT ABLE / LEARNED */
  function tmOpen(c, e) {
    const B = c.bagUi, mv = moveName(e.move);
    const txt = [romSay(e.kind === 'HM' ? 'bootHm' : 'bootTm'), romSay('tmContains', mv)].filter(Boolean).join('\\p');
    B.tm = e; B.pages = txt ? pagesOf(txt) : []; B.i = 0; B.yn = 0;
    if (B.pages.length) { B.mode = 'tmAsk'; B.tphase = B.pages.length > 1 ? 'pages' : 'yn'; } else { B.mode = 'tmMember'; B.mcur = 0; }
  }
  const tmState = (c, mb, e) => compat(pack, mb, e.move, movesOf(pack, mb));
  function tmTeach(c, ri, fx) {
    const B = c.bagUi, e = B.tm, m = c.run.roster[ri];
    if (!m || !e) return;
    const nm = name(m.species), mv = moveName(e.move);
    const say = (t) => { const p = t ? pagesOf(t) : []; B.say = p[0] || null; B.sayMore = p.slice(1); };
    const st = tmState(c, m, e);
    if (st === 'not') { say(romSay('notCompat', nm, mv) || word('notAble')); return; }      // the ROM's "X and M are not compatible. M can't be learned."
    if (st === 'learned') { say(romSay('knowsMove', nm, mv) || word('learnedTag')); return; }   // "X already knows M."
    fx.push({ type: 'tm', member: ri, move: e.move, kind: e.kind });
    if (movesOf(pack, m).length < 4) {
      c.run.roster[ri] = teach(pack, m, e.move);
      c.run = spendMachine(c.run, RID, e);                                // a TM is used up, an HM is kept
      fx.push({ type: 'learn', member: ri, move: e.move });
      B.mode = 'list'; B.tm = null; bagClamp(c);
      say(romSay('learned', nm, mv));
      return;
    }
    B.mode = 'list';                                                      // four moves: the learn prompt (the TM is spent when a move is forgotten for it)
    c.learn = { q: [{ ri, move: e.move }], cur: 0, phase: 'ask', pages: null, i: 0, then: 'bagtm', tm: e };
    openLearn(c);
  }
  /* ---- [bag] THE BAG'S POCKETS AND MENUS (RULES.md "The BAG"), SoulGold's own: one ROM pocket at a time (LEFT / RIGHT, or a tap on the header's
   * halves: the ROM's pocket names), A on an item = the ROM item menu (Use / Give / Toss / Register / Cancel, each only where it does something here)
   * under "<item> is selected.", TOSS with a quantity ("Toss out how many <item>?", UP / DOWN 1, LEFT / RIGHT 10, then "Throw away this <item>?" over
   * NO / YES and "Threw away <n> <item>."), SELECT = MOVE ("Move to where?": the pocket's order, kept in run.bagOrder), START = the hack's sort menu
   * ("Sort items how?": Name / Type / Amount / Index), and Register: the TEACHY TV on SELECT (world map, overworld; run.reg). The pocket and the
   * cursor in each are kept while the game runs (c.bagLast). Nothing here is site dialogue but the fallbacks when a ROM line did not read. ---- */
  const bagSay = (k, ...a) => romSay('bag', k, ...a);
  const BAG_WORD = Object.freeze({ menuUse: 'bagUse', menuGive: 'bagGive', menuToss: 'bagToss', menuRegister: 'bagReg', menuDeselect: 'bagDesel', menuCancel: 'cancel', sortName: 'sortName', sortType: 'sortType', sortAmount: 'sortAmount', sortIndex: 'sortIndex' });
  const bagLabel = (k) => bagSay(k) || word(BAG_WORD[k]);
  const sayLines = (t, k) => (t ? pagesOf(t)[0] || [] : k ? [word(k)] : []);
  const SORTS = Object.freeze(['sortName', 'sortType', 'sortAmount', 'sortIndex']);
  /** the pockets: every pocket the ROM names, in the kit's order (items.js POCKET_ORDER); without the ROM's table, all of them */
  function pocketsOf() { const named = POCKET_ORDER.filter((p) => host.pocketName && host.pocketName(p)); return named.length ? named : POCKET_ORDER.slice(); }
  const pocketLabel = (p) => (host.pocketName && host.pocketName(p)) || word('bag');
  const rowName = (r) => (r.mach ? machLabel(r).name : (kit.info(r.id) || {}).name || '');
  /** one pocket's rows, in the run's own order (run.bagOrder: MOVE / SORT), the rest by the ROM's index after them */
  function pocketRows(c, p = c.bagUi ? c.bagUi.pocket : POCKET_ORDER[0]) {
    const rows = bagRows(c).filter((r) => r.pocket === p), o = Array.isArray(c.run.bagOrder) ? c.run.bagOrder : [];
    if (!o.length) return rows;
    const at = new Map(o.map((id, i) => [id, i])), rk = (r) => (at.has(r.id) ? at.get(r.id) : Infinity);
    return rows.map((r, i) => [r, i]).sort((a, b) => (rk(a[0]) - rk(b[0])) || (a[1] - b[1])).map((x) => x[0]);
  }
  /** a pocket's new order: its ids first in `ids` order, the other pockets' kept (the order holds only items the bag still has) */
  function setOrder(c, ids) {
    const have = new Set(bagRows(c).map((r) => r.id)), keep = (Array.isArray(c.run.bagOrder) ? c.run.bagOrder : []).filter((id) => have.has(id) && !ids.includes(id));
    c.run.bagOrder = [...keep, ...ids.filter((id) => have.has(id))];
  }
  function bagClamp(c) { const B = c.bagUi; if (!B) return; const k = pocketRows(c).length; B.cur = Math.max(0, Math.min(B.cur, k)); const L = CGEOM.bagRomList; B.top = Math.max(0, Math.min(B.top, Math.max(0, k - L.rows))); if (B.cur < B.top) B.top = B.cur; if (B.cur < k && B.cur >= B.top + L.rows) B.top = B.cur - L.rows + 1; }   // [bag-rom] the list's rows on SoulGold's screen
  function bagRemember(c) { const B = c.bagUi; if (!B) return; const last = c.bagLast && typeof c.bagLast === 'object' ? c.bagLast : { cur: {} }; c.bagLast = { pocket: B.pocket, cur: { ...(last.cur || {}), [B.pocket]: B.cur } }; }
  function openBag(c, from = 'world') {
    if (!c.run.bag) c.run.bag = {};
    const ps = pocketsOf(), last = c.bagLast && typeof c.bagLast === 'object' ? c.bagLast : null;
    const p = last && ps.includes(last.pocket) ? last.pocket : ps.find((q) => pocketRows(c, q).length) ?? ps[0];
    c.scene = 'bag'; c.bagUi = { cur: last && last.cur ? last.cur[p] | 0 : 0, top: 0, mode: 'list', pick: 0, mcur: 0, note: null, from, pocket: p };   // [track-b:prep] from: 'deploy' = PREPARATIONS' ITEMS
    bagClamp(c);
  }
  function setPocket(c, d) {
    const B = c.bagUi, ps = pocketsOf(), i = Math.max(0, ps.indexOf(B.pocket));
    bagRemember(c);
    B.pocket = ps[(i + d + ps.length) % ps.length];
    B.cur = c.bagLast && c.bagLast.cur ? c.bagLast.cur[B.pocket] | 0 : 0; B.top = 0;
    bagClamp(c);
  }
  /** [track-b:promote] an item some member of the roster evolves with (the BAG's USE on a member: promote.js optionsFor) */
  const evoItem = (c, id) => c.run.roster.some((m) => evoItems(pack, m.species).includes(id));
  const canReg = (c, id) => !!tvRom(c) && id === tvRom(c).item;                    // (Register: the TEACHY TV, the one key item used here)
  /** the item menu's entries for row r: what each does here (USE where the item is used, GIVE a held item, TOSS all but a key item or an HM) */
  function itemActs(c, r) {
    const B = c.bagUi, inf = r.mach ? null : kit.info(r.id), out = [];
    const tv = !r.mach && canReg(c, r.id);
    if (r.mach || (tv && B.from !== 'deploy') || fieldKind(r.id) || evoItem(c, r.id) || (inf && inf.pocket === POCKET.BALLS)) out.push('use');
    if (inf && inf.hold) out.push('give');
    if (r.mach ? r.mach.item > 0 && r.mach.kind !== 'HM' : inf && inf.pocket !== POCKET.KEY) out.push('toss');
    if (tv) out.push(c.run.reg === r.id ? 'dereg' : 'reg');
    if (out.length) out.push('cancel');
    return out;
  }
  const ACT_KEY = Object.freeze({ use: 'menuUse', give: 'menuGive', toss: 'menuToss', reg: 'menuRegister', dereg: 'menuDeselect', cancel: 'menuCancel' });
  /** USE on row r */
  function useRow(c, r, fx, out) {
    const B = c.bagUi, id = r.id;
    if (r.mach) { tmOpen(c, r.mach); return out(); }                                 // [tm]
    if (canReg(c, id) && B.from !== 'deploy') { openTv(c, 'bag', fx); return out(); }   // (teachy) the TEACHY TV: watch it
    const k = fieldKind(id);
    if (k === 'rope' || k === 'repel') { fieldUse(c, id, k, -1, fx); return out(); }   // [mart]
    if (k) { B.mode = 'member'; B.pick = id; B.use = true; B.act = 'use'; B.mcur = 0; return out(); }
    if (evoItem(c, id)) { B.mode = 'member'; B.pick = id; B.act = 'use'; B.mcur = 0; return out(); }   // [track-b:promote]
    B.note = isBall(id) ? 'ballHint' : 'noEffect';                                  // [teach] a Poke Ball: where and how it is used
    return out();
  }
  /** SELECT on the world map / the overworld: the registered item (the TEACHY TV), when the bag still holds it */
  function useReg(c, from, fx) {
    const id = c.run && c.run.reg | 0;
    if (!id || !((c.run.bag || {})[id] > 0) || !canReg(c, id)) return false;
    openTv(c, from, fx); return true;
  }
  function sortPocket(c, how) {
    const rows = pocketRows(c), nm = (r) => String(rowName(r)).toLowerCase(), byName = (a, b) => (nm(a) < nm(b) ? -1 : nm(a) > nm(b) ? 1 : a.id - b.id);
    const ty = (r) => (r.mach ? (r.mach.kind === 'HM' ? 1 : 0) : (kit.info(r.id) || {}).type | 0);
    const cmp = how === 'sortName' ? byName : how === 'sortType' ? (a, b) => ty(a) - ty(b) || byName(a, b) : how === 'sortAmount' ? (a, b) => b.count - a.count || a.id - b.id : (a, b) => a.id - b.id;
    setOrder(c, rows.slice().sort(cmp).map((r) => r.id));
  }
  function tossName(c, r, n) { const nm = rowName(r); return n > 1 ? nm + ' ' + word('times', { n }) : nm; }
  function bagPress(c, action, fx, out0) {
    const B = c.bagUi, rows = pocketRows(c), n = rows.length, total = n + 1;              // the last cell is TAKE (a held item back into the bag)
    const out = () => { if (c.bagUi) bagRemember(c); return out0(); };
    const ud = action === 'up' ? -1 : action === 'down' ? 1 : 0, lr = action === 'left' || action === 'l' ? -1 : action === 'right' || action === 'r' ? 1 : 0;
    if (B.note) { B.note = null; if (action === 'a' || action === 'b') return out(); }   // a note on the list (NO EFFECT, a ball's hint) is read first: A or B closes it
    if (B.say) { if (B.sayMore && B.sayMore.length) { B.say = B.sayMore.shift(); return out(); } B.say = null; B.sayMore = null; if (B.next) { const e = B.next; B.next = null; c.promo = { q: [e], from: 'bag', phase: 'idle', cur: 0, t: 0, pick: null }; openPromo(c, fx); } return out(); }   // [mart] a ROM line read: the next press closes it (a Rare Candy's level may offer its evolution)
    if (B.mode === 'list') {
      if (ud) B.cur = Math.max(0, Math.min(total - 1, B.cur + ud));
      else if (lr) { setPocket(c, lr); fx.push({ type: 'pocket', pocket: B.pocket }); return out(); }
      else if (action === 'b') { const from = B.from; bagRemember(c); c.bagUi = null; if (from === 'deploy') { c.scene = 'deploy'; return out0(); } if (from === 'party') { c.scene = 'party'; return out0(); } toWorld(c, 'bag'); return out0(); }   // [track-b:prep] [party]
      else if (action === 'select' && B.cur < n && n > 1) { B.mode = 'move'; B.from0 = B.cur; return out(); }
      else if (action === 'start') { if (n < 2) { B.say = sayLines(bagSay('sortNone'), 'noItems'); return out(); } B.mode = 'sort'; B.scur = 0; return out(); }
      else if (action === 'a' && B.giveTo >= 0) { if (rows[B.cur]) return giveFromParty(c, rows[B.cur], fx, out0); }   // [party] Item > Give: the item chosen is held
      else if (action === 'a') {
        if (B.cur === n) { B.mode = 'member'; B.pick = 0; B.act = 'take'; B.mcur = 0; }
        else if (rows[B.cur]) { const acts = itemActs(c, rows[B.cur]); if (acts.length) { B.mode = 'menu'; B.acts = acts; B.acur = 0; B.item = rows[B.cur].id; } else B.note = 'noEffect'; }
      }
      bagClamp(c);
      return out();
    }
    if (B.mode === 'menu') {
      const acts = B.acts || ['cancel'], r = rows.find((x) => x.id === B.item);
      if (ud) { B.acur = ((B.acur | 0) + ud + acts.length) % acts.length; return out(); }
      if (action === 'b' || !r) { B.mode = 'list'; return out(); }
      if (action !== 'a' && action !== 'start') return out();
      const act = acts[B.acur | 0]; B.mode = 'list';
      if (act === 'use') return useRow(c, r, fx, out);
      if (act === 'give') { B.mode = 'member'; B.pick = r.id; B.act = 'give'; B.mcur = 0; return out(); }
      if (act === 'toss') { B.qn = 1; B.yn = 0; B.mode = r.count > 1 ? 'qty' : 'tossAsk'; return out(); }
      if (act === 'reg') { c.run.reg = r.id; fx.push({ type: 'register', item: r.id }); }
      if (act === 'dereg') { delete c.run.reg; fx.push({ type: 'register', item: 0 }); }
      return out();
    }
    if (B.mode === 'qty') {                                               // TOSS: how many (the mart's quantity keys)
      const r = rows.find((x) => x.id === B.item), max = r ? r.count : 1;
      if (ud || lr) { const d = ud ? -ud : lr * 10; B.qn = (((B.qn | 0) - 1 + d) % max + max) % max + 1; if (lr) B.qn = Math.max(1, Math.min(max, (B.qn | 0))); return out(); }
      if (action === 'b' || !r) { B.mode = 'list'; return out(); }
      if (action === 'a' || action === 'start') { B.mode = 'tossAsk'; B.yn = 0; }
      return out();
    }
    if (B.mode === 'tossAsk') {                                           // "Throw away this <item>?" over NO / YES (NO first)
      const r = rows.find((x) => x.id === B.item);
      if (ud) { B.yn = 1 - (B.yn | 0); return out(); }
      if (action !== 'a' && action !== 'b' && action !== 'start') return out();
      B.mode = 'list';
      if (action === 'b' || (B.yn | 0) !== 1 || !r) return out();
      const k = Math.max(1, Math.min(r.count, B.qn | 0));
      if (r.mach && r.mach.item > 0) for (let i = 0; i < k; i++) c.run = spendMachine(c.run, RID, r.mach);   // [tm] a TM tossed: from the run's story copy too
      else c.run.bag = bagTake(c.run.bag, r.id, k) || c.run.bag;
      fx.push({ type: 'toss', item: r.id, n: k });
      B.say = sayLines(bagSay('threwAway', rowName(r), k)); if (!B.say.length) B.say = null;
      if (Array.isArray(c.run.bagOrder)) setOrder(c, pocketRows(c).map((x) => x.id));
      bagClamp(c);
      return out();
    }
    if (B.mode === 'move') {                                              // SELECT: "Move to where?" (A / SELECT puts it there, B leaves it)
      if (ud) { B.cur = Math.max(0, Math.min(n - 1, B.cur + ud)); bagClamp(c); return out(); }
      if (action === 'b') { B.cur = B.from0 | 0; B.mode = 'list'; bagClamp(c); return out(); }
      if (action === 'a' || action === 'select' || action === 'start') {
        const ids = rows.map((r) => r.id), [id] = ids.splice(B.from0 | 0, 1); ids.splice(B.cur, 0, id);
        setOrder(c, ids); B.mode = 'list'; fx.push({ type: 'bagMove', item: id, to: B.cur });
      }
      return out();
    }
    if (B.mode === 'sort') {                                              // START: the hack's sort menu
      const opts = [...SORTS, 'menuCancel'];
      if (ud) { B.scur = ((B.scur | 0) + ud + opts.length) % opts.length; return out(); }
      if (action === 'b') { B.mode = 'list'; return out(); }
      if (action !== 'a' && action !== 'start') return out();
      const how = opts[B.scur | 0]; B.mode = 'list';
      if (how !== 'menuCancel') { sortPocket(c, how); B.cur = 0; B.top = 0; fx.push({ type: 'bagSort', how }); }
      return out();
    }
    if (B.mode === 'tmAsk') {                                             // [tm] the ROM's lines; the last one's question over NO / YES (NO first)
      const go = action === 'a' || action === 'b' || action === 'start';
      if (B.tphase === 'pages') { if (!go) return out(); B.i++; if (B.i >= B.pages.length - 1) { B.i = B.pages.length - 1; B.tphase = 'yn'; B.yn = 0; } return out(); }
      if (ud) { B.yn = 1 - (B.yn | 0); return out(); }
      if (!go) return out();
      if (action !== 'b' && (B.yn | 0) === 1) { B.mode = 'tmMember'; B.mcur = 0; return out(); }
      B.mode = 'list'; B.tm = null; return out();
    }
    if (B.mode === 'tmMember') {                                          // [tm] the party: ABLE / NOT ABLE / LEARNED; A teaches
      const G = CGEOM.grid, m = c.run.roster.length;
      if (ud) { B.mcur = Math.max(0, Math.min(m - 1, B.mcur + ud * G.cols)); return out(); }
      if (lr) { B.mcur = Math.max(0, Math.min(m - 1, B.mcur + lr)); return out(); }
      if (action === 'b') { B.mode = 'list'; B.tm = null; return out(); }
      if (action === 'a' || action === 'start') tmTeach(c, B.mcur, fx);
      return out();
    }
    const G = CGEOM.grid, m = c.run.roster.length;
    if (ud) { B.mcur = Math.max(0, Math.min(m - 1, B.mcur + ud * G.cols)); return out(); }
    if (lr) { B.mcur = Math.max(0, Math.min(m - 1, B.mcur + lr)); return out(); }
    if (action === 'b') { B.mode = 'list'; B.use = false; return out(); }
    if (action === 'a' && B.use) { fieldUse(c, B.pick, fieldKind(B.pick), B.mcur, fx); return out(); }      // [mart] a field item on a member
    if (action === 'a') {
      // [track-b:promote] an evolution item USED on a member it evolves: the PROMOTION scene (the item is used up when the evolution completes)
      const evo = B.pick && B.act !== 'give' ? optionsFor(pack, c.run.roster[B.mcur], B.pick, todNow(c)) : [];
      if (evo.length) { B.mode = 'list'; c.promo = { q: [{ ri: B.mcur, opts: evo }], from: 'bag', phase: 'idle', cur: 0, t: 0, pick: null }; openPromo(c, fx); return out(); }
      if (B.pick && (B.act === 'use' || !kit.info(B.pick).hold)) { B.note = 'noEffect'; return out(); }
      const r = B.pick ? equip(c.run, B.mcur, B.pick, kit) : unequip(c.run, B.mcur);
      if (r.ok) { c.run = r.run; fx.push({ type: B.pick ? 'equip' : 'unequip', member: B.mcur, item: B.pick || 0 }); B.mode = 'list'; bagClamp(c); }
      else B.note = r.why === 'nothing-held' ? 'noneHeld' : 'noEffect';
    }
    return out();
  }
  /* ---- [party] THE PARTY MENU (RULES.md "The party menu"): A on a member opens the Emerald engine's party menu, "Do what with this PKMN?" over
   * Summary / Switch / Item / Cancel (the ROM's words); Item opens "Do what with an item?" over Give / Take / Cancel. Give opens the BAG on the member:
   * the item chosen is held ("<pk> was given the <item> to hold."; what it held goes back to the bag); Take puts the held item in the bag ("Received
   * the <item> from <pk>." / "<pk> isn't holding anything."). ---- */
  const partySay = (k, ...a) => romSay('party', k, ...a);
  // [party-more] SoulGold's menus as the running game shows them: POKeDEX after Item (it opens the member's own entry), MOVE after Take (the held
  // item rides with the cursor to another member: given, or the two swapped)
  const PARTY_ACTS = Object.freeze({ main: ['partySummary', 'partySwitch', 'partyItem', 'partyDex', 'menuCancel'], item: ['menuGive', 'partyTake', 'partyMove', 'menuCancel'] });
  const PARTY_WORD = Object.freeze({ partySummary: 'summary', partySwitch: 'swap', partyItem: 'item', partyTake: 'take', partyMove: 'moveItem', partyDex: 'dex', menuGive: 'bagGive', menuCancel: 'cancel' });
  const nickOf = (mb) => (mb ? mb.nick || name(mb.species) : '');   // the game's lines name the member by its nickname
  const partyLabel = (k) => (k.startsWith('fm:') ? (pack.moves[Number(k.slice(3))] || {}).name || '' : partySay(k) || word(PARTY_WORD[k]));
  /* [field] THE FIELD MOVES on the party menu (the Emerald engine's party menu lists them above Summary): the moves the member knows that are in
   * the ROM's own field-move table (party_rom.js readFieldMoves: 16 in SoulGold, CUT .. WHIRLPOOL; no HEADBUTT), in the member's move order. What
   * each does: FIELD_KIND (story_mode.js fieldMove does the field's part); DIVE and SECRET POWER are listed (the ROM lists them) and answer the
   * ROM's "Can't use that here." (no dive or Secret Base is built). With no ROM table read: the names below. */
  const FIELD_KIND = Object.freeze({ cut: 'cut', rocksmash: 'face', strength: 'face', whirlpool: 'face', waterfall: 'face', rockclimb: 'face', surf: 'surf', fly: 'fly',
    dig: 'escape', teleport: 'escape', flash: 'flash', softboiled: 'share', milkdrink: 'share', sweetscent: 'scent', dive: 'none', secretpower: 'none' });
  const FIELD_ROM = Array.isArray(host.fieldMoves) && host.fieldMoves.length ? new Set(host.fieldMoves.map((e) => e.move)) : null;
  const fieldKey = (id) => String((pack.moves[id] || {}).name || '').toLowerCase().replace(/[^a-z]/g, '');
  const fieldMovesOf = (mb) => (mb ? movesOf(pack, mb).filter((id) => (FIELD_ROM ? FIELD_ROM.has(id) : FIELD_KIND[fieldKey(id)])) : []);
  const partyActs = (c, kind) => (kind === 'item' ? PARTY_ACTS.item : [...fieldMovesOf(c.run.roster[c.party.cur]).map((id) => 'fm:' + id), ...PARTY_ACTS.main]);
  const itemRow = (c) => partyActs(c, 'main').indexOf('partyItem');
  /** [field] use field move `id` of member i: on the field (the party opened from the story's START menu) story_mode.js does it; SOFT-BOILED / MILK DRINK
   *  share HP anywhere; anything else here: the ROM's "Can't use that here." */
  function fieldUseMove(c, i, id, fx) {
    const P = c.party, kind = FIELD_KIND[fieldKey(id)], mb = c.run.roster[i], say = (k, ...a) => { P.say = sayLines(partySay(k, ...a), 'noEffect'); };
    P.menu = null;
    if (!kind || kind === 'none') { say('cantUseHere'); return; }      // [field-rom] DIVE, SECRET POWER (and a table move with no field part here)
    if (kind === 'share') {                                            // the ROM's: a fifth of the user's max HP to another member (not with that little left)
      const h = hpOf(mb), n = Math.floor(h.max / 5);
      if (h.hp <= n) { say('notEnoughHp'); return; }
      P.share = { from: i, n }; return;
    }
    if (kind === 'flash' || !(P.from === 'ow' && c.ow && SM())) {
      if (kind === 'escape' && !c.ow && NODES[here(c)].kind === 'dungeon') {   // on the world map: DIG / TELEPORT out of a dungeon node, as the Escape Rope
        const to = c.run.center && NODES.some((n) => n.id === c.run.center) ? c.run.center : NODES[region.start].id;
        c.run.at = to; toWorld(c); fx.push({ type: 'fieldMove', move: id, member: i, to }); return;
      }
      say('cantUseHere'); return;                                      // FLASH: no map here is dark
    }
    const t = clone(c), tf = [];
    t.party = null; t.scene = 'ow';
    const r = SM().fieldMove(t, kind, storyApi(t), tf);
    if (r !== 'ok') { say({ nothingToCut: 'nothingToCut', cantSurf: 'cantSurfHere', alreadySurf: 'alreadySurfing', nothing: 'nothingHere' }[r] || 'cantUseHere'); return; }
    for (const k of Object.keys(c)) delete c[k];
    Object.assign(c, t);
    fx.push({ type: 'fieldMove', move: id, member: i }, ...tf);
  }
  function sharePress(c, action, fx) {                                  // [field] SOFT-BOILED / MILK DRINK: "Use on which Pokemon?"
    const P = c.party, S = P.share;
    if (action === 'b') { P.share = null; return; }
    if (action !== 'a' && action !== 'start') return;
    const to = c.run.roster[P.cur], from = c.run.roster[S.from];
    if (!to || P.cur === S.from) return;
    const h = hpOf(to);
    if (h.hp <= 0 || h.hp >= h.max) { P.share = null; P.say = [word('noEffect')]; return; }
    const got = Math.min(S.n, h.max - h.hp);
    from.hp = hpOf(from).hp - S.n; to.hp = h.hp + got;
    P.share = null; P.say = sayLines(partySay('hpRestoredBy', name(to.species), String(got)), 'noEffect');
    fx.push({ type: 'heal', member: P.cur, by: got });
  }
  function partyMenuPress(c, action, fx) {
    const P = c.party, M = P.menu, acts = partyActs(c, M.kind), ud = action === 'up' ? -1 : action === 'down' ? 1 : 0;
    if (ud) { M.cur = ((M.cur | 0) + ud + acts.length) % acts.length; return; }
    if (action === 'b') { P.menu = M.kind === 'item' ? { kind: 'main', cur: itemRow(c) } : null; return; }
    if (action !== 'a' && action !== 'start') return;
    const act = acts[M.cur | 0], i = P.cur, mb = c.run.roster[i];
    if (act.startsWith('fm:')) { fieldUseMove(c, i, Number(act.slice(3)), fx); return; }   // [field]
    if (act === 'menuCancel') { P.menu = M.kind === 'item' ? { kind: 'main', cur: itemRow(c) } : null; return; }
    if (act === 'partySummary') { P.menu = null; c.scene = 'member'; c.member = { i, page: 0, mv: 0, swap: -1 }; return; }
    if (act === 'partySwitch') { P.menu = null; P.hold = i; return; }
    if (act === 'partyItem') { P.menu = { kind: 'item', cur: 0 }; return; }
    if (act === 'partyDex') { P.menu = null; openDexEntry(c, mb.species, fx); return; }   // [party-more]
    if (act === 'partyMove') {                                                          // [party-more]
      P.menu = null;
      if (mb && mb.held | 0) { P.item = i; fx.push({ type: 'partyMenu' }); }
      else P.say = sayLines(partySay('notHolding', nickOf(mb)), 'noneHeld');
      return;
    }
    if (act === 'menuGive') { P.menu = null; openBag(c, 'party'); c.bagUi.giveTo = i; return; }
    if (act === 'partyTake') {
      P.menu = null;
      const held = mb && mb.held | 0, r = held ? unequip(c.run, i) : { ok: false };
      if (r.ok) { c.run = r.run; fx.push({ type: 'unequip', member: i, item: held }); P.say = sayLines(partySay('takeItem', nickOf(mb), kit.info(held).name), 'take'); }
      else P.say = sayLines(partySay('notHolding', nickOf(mb)), 'noneHeld');
    }
  }
  /** [party-more] MOVE's second press: the item of member s goes to member t ("<t> was given the <item> to hold."), or, when t holds one too, the two
   *  change places ("<s>'s <item> and / <t>'s <item> were swapped!"); t = s puts it back with no line (the running game, held items in a save) */
  function moveItemTo(c, s, t, fx) {
    const P = c.party, r = c.run.roster, a = r[s], b = r[t]; P.item = -1;
    if (!a || !b || s === t) return;
    const ia = a.held | 0, ib = b.held | 0; if (!ia) return;
    a.held = ib; b.held = ia;
    fx.push({ type: 'moveItem', from: s, to: t, item: ia });
    const iname = (id) => kit.info(id).name;
    P.say = ib ? sayLines([partySay('swapAnd', nickOf(a), iname(ia)), partySay('swapped', nickOf(b), iname(ib))].filter(Boolean).join('\n'), 'hold')
      : sayLines(partySay('givenHold', nickOf(b), iname(ia)), 'hold');
  }
  function giveFromParty(c, row, fx, out0) {
    const B = c.bagUi, i = B.giveTo, mb = c.run.roster[i], inf = row.mach ? null : kit.info(row.id);
    if (!mb || !inf || !inf.hold) { B.note = 'noEffect'; return out0(); }                  // only an item that works held can be held (RULES.md "Items and drops")
    const r = equip(c.run, i, row.id, kit);
    if (!r.ok) { B.note = 'noEffect'; return out0(); }
    c.run = r.run; fx.push({ type: 'equip', member: i, item: row.id });
    bagRemember(c); c.bagUi = null; c.scene = 'party';
    c.party.say = sayLines(partySay('givenHold', nickOf(mb), inf.name), 'hold');
    return out0();
  }
  function bagView(c, v) {
    const B = c.bagUi, rows0 = pocketRows(c), romBag = B.mode !== 'member' && B.mode !== 'tmMember', L = romBag ? CGEOM.bagRomList : CGEOM.bagList;   // [bag-rom]
    let rows = rows0;
    if (B.mode === 'move' && rows0[B.from0 | 0]) { rows = rows0.slice(); const [mv] = rows.splice(B.from0 | 0, 1); rows.splice(B.cur, 0, { ...mv, moving: true }); }   // the item rides with the cursor
    const tmRow = B.tm ? bagRows(c).find((r) => r.mach && r.mach.k === B.tm.k) || { id: kitMachine(B.tm), mach: B.tm, count: 1 } : null;   // [tm]
    const pocketed = B.mode === 'list' || B.mode === 'menu' || B.mode === 'qty' || B.mode === 'tossAsk' || B.mode === 'move' || B.mode === 'sort';
    v.header = B.mode === 'member' ? (B.pick ? kit.info(B.pick).name : word('take')) : (B.mode === 'tmAsk' || B.mode === 'tmMember') && tmRow ? machLabel(tmRow).name : pocketLabel(B.pocket);
    if (pocketed) { v.arrows = pocketsOf().length > 1; if (B.mode === 'list') { const H = CGEOM.bagRomHead; v.headHits = [{ kind: 'pocket', i: -1, x: H.x, y: H.y, w: H.w / 2, h: H.h }, { kind: 'pocket', i: 1, x: H.x + H.w / 2, y: H.y, w: H.w / 2, h: H.h }]; } }
    if (pocketed || B.mode === 'tmAsk') {
      v.list = { ...L, top: B.top, cursor: B.cur, rows: rows.slice(B.top, B.top + L.rows).map((r) => { if (r.mach) { const ml = machLabel(r); return { id: r.id, name: ml.name, count: ml.count, grey: false, moving: !!r.moving }; } const inf = kit.info(r.id); return { id: r.id, name: inf.name, count: word('times', { n: r.count }), grey: !inf.hold && !inf.heal && !fieldKind(r.id) /* [mart] */ && !isBall(r.id) /* [teach] */ && !canReg(c, r.id), moving: !!r.moving }; }) };
      v.chip = { label: word('take'), ...CGEOM.bagRomChip, on: B.cur === rows.length && B.mode === 'list' };   // [bag-rom] inside the list's window
      const cur = rows[B.cur], ci = cur && !cur.mach ? kit.info(cur.id) : null;
      if (cur && cur.mach) v.side = { ...CGEOM.bagSide, item: cur.id, grey: false, tag: word('teachTag') };   // [tm]
      else v.side = { ...CGEOM.bagSide, item: cur ? cur.id : 0, grey: !!cur && !ci.hold && !ci.heal && !fieldKind(cur.id) && !isBall(cur.id) && !canReg(c, cur.id), tag: cur ? (ci.hold ? word('hold') : ci.heal || fieldKind(cur.id) ? word('item') : isBall(cur.id) ? word('cThrow') /* [teach] */ : canReg(c, cur.id) && B.from !== 'deploy' ? word('tvUse') : word('noEffect')) : '' };   // [mart] (fieldKind)
      // [bag-rom] the ROM description in the ROM's description box (its own line breaks); the screen's message box stays for the ROM's lines
      const desc = cur ? (cur.mach ? (pack.moves[cur.mach.move] && pack.moves[cur.mach.move].desc) || (ci && ci.desc) : ci.desc) : null;
      v.rom = { dark: c.dark === true /* [bagdark] */, frame: 1 + Math.max(0, pocketsOf().indexOf(B.pocket)) % (BAG_FRAMES - 1), desc: desc ? String(desc).split('\n') : rows.length ? [word('takeHint')] : [word('bagEmpty'), word('takeHint')] };
      if (!rows.length) v.list.empty = word('noItems');          // (F37) an empty pocket says so in its list
      v.hits = v.list.rows.map((_, i) => ({ i: B.top + i, x: L.x, y: L.y + i * L.pitch, w: L.w, h: L.pitch })).concat(B.mode === 'list' ? [{ i: rows.length, ...CGEOM.bagRomChip }] : [], v.headHits || []);
      delete v.headHits;
      const r0 = rows0.find((x) => x.id === B.item), menuAt = (n, pitch = 14) => ({ x: CGEOM.bagSide.x, w: CGEOM.bagSide.w, pitch, y: CGEOM.bagSide.y + CGEOM.bagSide.h - n * pitch });
      const askOf = (lines, labels, cursor, g) => { v.ask = { lines, menu: { rows: labels.map((label, i) => ({ id: String(i), label })), cursor, ...g } }; delete v.msg; v.hits = labels.map((_, i) => ({ kind: 'ask', i, x: g.x, y: g.y + i * g.pitch, w: g.w, h: g.pitch })); };
      if (B.mode === 'menu' && r0) askOf(sayLines(bagSay('isSelected', rowName(r0))), B.acts.map((a) => bagLabel(ACT_KEY[a])), B.acur | 0, menuAt(B.acts.length));
      else if (B.mode === 'sort') askOf(sayLines(bagSay('sortHow')), [...SORTS, 'menuCancel'].map(bagLabel), B.scur | 0, menuAt(SORTS.length + 1, 15));   // five rows: the whole side panel
      else if (B.mode === 'tossAsk' && r0) askOf(sayLines(bagSay('throwAway', tossName(c, r0, B.qn | 0))), [word('no'), word('yes')], B.yn | 0, CGEOM.ask);
      else if (B.mode === 'qty' && r0) { const q = CGEOM.bagQty; v.msg = sayLines(bagSay('tossHowMany', rowName(r0))); v.qty = { ...q, text: word('times', { n: B.qn | 0 }) }; const t = Math.floor(q.w / 3); v.hits = [{ kind: 'bqty', i: -1, x: q.x, y: q.y, w: t, h: q.h }, { kind: 'bqty', i: 0, x: q.x + t, y: q.y, w: q.w - 2 * t, h: q.h }, { kind: 'bqty', i: 1, x: q.x + q.w - t, y: q.y, w: t, h: q.h }]; }
      else if (B.mode === 'move') { v.msg = sayLines(bagSay('moveWhere')); v.hits = v.hits.filter((h) => h.kind === undefined && h.i < rows.length); }
      if (B.mode === 'tmAsk') {                                           // [tm] the ROM's lines; the question over the site's NO / YES window (learnView's)
        v.msg = (B.pages[B.i] || []).slice(); v.hits = [];
        if (B.tphase === 'yn') {
          const g = CGEOM.ask;
          v.ask = { lines: v.msg, menu: { rows: [{ id: 'no', label: word('no') }, { id: 'yes', label: word('yes') }], cursor: B.yn | 0, ...g } };
          delete v.msg; if (v.side) v.side.tag = '';
          v.hits = [0, 1].map((i) => ({ kind: 'ask', i, x: g.x, y: g.y + i * g.pitch, w: g.w, h: g.pitch }));
        }
      }
    } else if (B.mode === 'tmMember') {                                   // [tm] who can learn it: the ROM's TM / HM table (and what each knows now)
      const TAG = { able: 'able', not: 'notAble', learned: 'learnedTag' };
      v.cells = c.run.roster.map((mb) => { const st = tmState(c, mb, B.tm); return { species: mb.species, name: name(mb.species), level: mb.level, tag: word(TAG[st]), out: st === 'not', held: mb.held | 0 }; });
      v.grid = CGEOM.grid; v.cursor = B.mcur;
      v.hits = gridHits(v.cells.length, false);
    } else {
      v.cells = c.run.roster.map((mb) => ({ species: mb.species, name: name(mb.species), level: mb.level, exp: B.use ? word('hpOf', { a: hpOf(mb).hp, b: hpOf(mb).max }) /* [mart] */ : mb.held ? kit.info(mb.held).name : word('none'), held: mb.held | 0 }));
      v.grid = CGEOM.grid; v.cursor = B.mcur;
      v.hits = gridHits(v.cells.length, false);
    }
    if (B.note) { v.msg = [word(B.note)]; delete v.ask; }
    if (B.say) { v.msg = B.say.slice(); delete v.ask; delete v.qty; }                          // [mart] a ROM line (field items, TOSS)
    // the side panel names the ROM pocket of the item under the cursor (TMs & HMs ...)
    if (pocketed && v.side) { const cur = rows[B.cur]; if (cur && host.pocketName) v.side.pocket = host.pocketName(cur.mach ? POCKET.TMS : kit.info(cur.id).pocket) || ''; if (v.ask || v.qty) { v.side.tag = ''; v.side.pocket = ''; } }   // (a menu over the detail window: its words make room)
    return v;
  }
  /** [teach] a Poke Ball (the ROM's Balls pocket): the BAG says THROW and how, not NO EFFECT */
  const isBall = (id) => { const inf = kit.info(id); return !!inf && inf.pocket === POCKET.BALLS; };
  // [mart] begin -- FIELD ITEMS from the BAG (RULES.md "Money, Marts, items"): what an item does on the world map, by its ROM field-use function
  function fieldKind(id) {
    if (!SHOP) return null;
    const inf = kit.info(id);
    if (!inf) return null;
    if (inf.fieldUse === FIELD_USE.ESCAPE_ROPE) return 'rope';
    if (inf.fieldUse === FIELD_USE.REPEL) return 'repel';
    if (inf.fieldUse === FIELD_USE.RARE_CANDY && inf.effect && inf.effect.levelUp) return 'candy';
    if (inf.fieldUse === FIELD_USE.MEDICINE && inf.effect && inf.effect.hp > 0) return 'hp';
    return null;
  }
  const playerName = (c) => (c.me && c.me.name) || word('playerDefault');
  /** Use field item `id` (kind k) -- on roster member `k0` for candy / hp. A ROM line says what happened; nothing is spent when it would do nothing. */
  function fieldUse(c, id, k, k0, fx) {
    const B = c.bagUi, inf = kit.info(id), say = (t) => { B.say = pagesOf(t)[0] || []; };
    const none = () => { say(SHOP.field('noEffect')); return false; };
    if (k === 'rope' && c.ow && SM()) {                                  // [ow-wild] in the story overworld: the ROM's rule (the map lets you escape; back to the escape warp)
      if (!SM().canEscape(c)) return none();
      c.run.bag = bagTake(c.run.bag, id, 1) || c.run.bag;
      c.bagUi = null; SM().escape(c, storyApi(c), fx); c.scene = 'ow';
      { const t = SHOP.field('usedThe', [playerName(c), inf.name], { 1: playerName(c) }); c.owNote = { text: t, lines: pagesOf(t)[0] || [t] }; }
      fx.push({ type: 'escapeRope', ow: true });
      return true;
    }
    if (k === 'rope') {
      if (NODES[here(c)].kind !== 'dungeon') return none();
      c.run.bag = bagTake(c.run.bag, id, 1) || c.run.bag;
      const to = c.run.center && NODES.some((n) => n.id === c.run.center) ? c.run.center : NODES[region.start].id;
      c.bagUi = null; c.run.at = to; toWorld(c);
      c.wmsg = pagesOf(SHOP.field('usedThe', [playerName(c), inf.name], { 1: playerName(c) }))[0] || null;
      fx.push({ type: 'escapeRope', to });
      return true;
    }
    if (k === 'repel') {
      if (c.run.repel > 0) return none();
      c.run.bag = bagTake(c.run.bag, id, 1) || c.run.bag;
      c.run.repel = Math.max(1, Math.min(5, Math.floor((inf.param | 0) / 50)));
      say(SHOP.field('usedThe', [playerName(c), inf.name], { 1: playerName(c) }));
      fx.push({ type: 'repel', steps: c.run.repel });
      return false;
    }
    const m = c.run.roster[k0];
    if (!m) return false;
    if (k === 'candy') {
      if (m.level >= 100) return none();
      const r = gainExp(pack, m, expAt(pack, m.species, m.level + 1) - m.exp, { hold: true });   // (the evolution is OFFERED, as after a battle: [track-b:promote])
      c.run.roster[k0] = r.member;
      c.run.bag = bagTake(c.run.bag, id, 1) || c.run.bag;
      say(SHOP.field('elevated', [name(r.member.species), r.member.level]));
      fx.push({ type: 'rareCandy', member: k0, level: r.member.level });
      const evo = optionsAt(pack, r.member, c.run.bag, todNow(c));
      if (evo.length) { B.mode = 'list'; B.use = false; B.next = { ri: k0, opts: evo }; return false; }
    } else if (k === 'hp') {
      const max = STATS(m).maxHp;
      if (!Number.isInteger(m.hp) || m.hp >= max) return none();
      const to = Math.min(max, m.hp + hpGain(inf.effect, max)), got = to - m.hp;
      if (to >= max) delete m.hp; else m.hp = to;
      c.run.bag = bagTake(c.run.bag, id, 1) || c.run.bag;
      say(SHOP.field('hpRestored', [name(m.species), got]));
      fx.push({ type: 'fieldHeal', member: k0, hp: got });
    }
    B.mode = 'list'; B.use = false;
    bagClamp(c);
    return false;
  }
  // [mart] end
  function descLines(text) { return pagesOf(String(text || '').replace(/\n/g, ' '))[0] || []; }

  /* ---- (saves track) helpers: the zone pick, a NO / YES question, a battle that was already over when it was saved, the result screens resumed ---- */
  function pickZone(c, id, fx) {
    c.zone = id; useId(c.zone); toFaintMode(c); c.confirm = null;   // [trackA:fainting] the mode picker, then the starters
    fx.push({ type: 'zone', region: c.zone });
  }
  /** c.ask = { what, cur (0 = NO, the default; 1 = YES), lines, ... }: a question over the message box. */
  function askPress(c, action, fx) {
    const A = c.ask;
    if (action === 'up' || action === 'down') { A.cur = 1 - A.cur; return; }
    if (action === 'b' || ((action === 'a' || action === 'start') && A.cur === 0)) { c.ask = null; return; }
    if (action !== 'a' && action !== 'start') return;
    c.ask = null;
    if (A.what === 'erase') { if (A.then === 'zone') pickZone(c, A.zone, fx); else { c.zone = A.zone; useId(c.zone); toFaintMode(c); } return; }
    if (A.what === 'release') { const bx = c.run.box || []; if (bx[A.i]) { fx.push({ type: 'release', species: bx[A.i].species }); bx.splice(A.i, 1); c.run.box = bx; c.box.cur = Math.max(0, Math.min(c.box.cur, boxCells(c).length)); } }
  }
  /** The id of a battle (its kind, stage, node and seed): the page counts a battle WON / LOST once per id, however often its end is replayed. */
  const battleId = (b) => [b.kind, b.stage, b.node, b.seed >>> 0].join(':');
  /** A battle whose last command was saved (the reload came during its final animations): its end is played at once (F167). */
  function settleOver(c, fx) {
    if (!c.inner || !c.inner.sim || !c.inner.sim.over) return;
    battleOver(c, c.inner.sim.over.winner, fx);
  }
  /** A battle's end (its result screen, or settleOver after a reload): won -> cleared; [mart] a Poke Doll / Fluffy Tail escape -> back on the map;
   *  else lost. [catch] the catches and the bag are kept on a loss or an escape. WON / LOST carry the battle's id (counted once per id). */
  function battleOver(c, w, fx) {
    if (SM() && SM().trophyOn && c.inner && c.inner.crits > 0) SM().trophyCount(c, 0, c.inner.crits | 0);   // (trophy) the critical hits the player's side landed
    if (w === 0) { cleared(c, fx); fx.push({ type: 'won', stage: c.battle.stage, kind: c.battle.kind, id: battleId(c.battle) }); }
    // [mart] begin -- a Poke Doll / Fluffy Tail (item_use.js escape): away safely, back on the map where it was fought, the bag as it was left
    else if (w === -1 && c.inner && c.inner.sim && c.inner.sim.over && c.inner.sim.over.fled) {
      keepBag(c); const kept = keepOnLoss(c); /* [catch] the catches are kept */ const b = c.battle; fx.push({ type: 'fled', stage: b.stage, kind: b.kind });
      if (kept) fx.push({ type: 'caughtKept', n: kept.list.length });   // [catch]
      c.battle = null; c.inner = null; c.lost = null; c.run.at = b.node; toWorld(c);
      if (SHOP) c.wmsg = pagesOf(SHOP.field('gotAway'))[0] || null;
      if (SHOP && c.scene === 'ow' && c.ow) { const t = SHOP.field('gotAway'); c.owNote = { text: t, lines: pagesOf(t)[0] || [t] }; }   // [ow-wild] back on the overworld tile
      keptScreen(c, kept, 'world', fx);   // [catch-fix]
    }
    // [mart] end
    else { keepBag(c); /* [mart] */ const kept = keepOnLoss(c); /* [catch] the catches and the bag are kept */ c.scene = 'lost'; c.lost = { cur: 0, page: 0, turn: c.inner && c.inner.sim ? c.inner.sim.turn | 0 : 0, left: c.inner && c.inner.sim ? c.inner.sim.units.filter((u) => u.side === 1 && u.alive).length : 0 } /* (tfix-4) F80 the loss summary */; fx.push({ type: 'lost', stage: c.battle.stage, kind: c.battle.kind, id: battleId(c.battle) }); if (kept) fx.push({ type: 'caughtKept', n: kept.list.length }); keptScreen(c, kept, 'lost', fx); /* [catch-fix] */ }
  }
  /** The result screens of a stage won before a reload (the save's after record): the rewards are already in the run. */
  function resumeAfter(c, a, fx) {
    c.battle = null; c.inner = null; c.lost = null;
    c.reward = { kind: a.kind, stage: a.stage, node: a.node, ow: a.ow ? 1 : 0 };
    c.pages = a.pages ? clone(a.pages) : null; c.gain = clone(a.gain); c.loot = a.loot ? clone(a.loot) : null; c.recruit = a.recruit ? clone(a.recruit) : null;
    c.bond = a.bond ? clone(a.bond) : null;                                                                  // [track-b] the support rank-ups still to show
    c.promo = a.promo ? { q: clone(a.promo.q), from: 'gain', phase: 'idle', cur: 0, t: 0, pick: null } : null;   // [track-b] the evolutions still to offer
    c.learn = a.learn && Array.isArray(a.learn.q) && a.learn.q.length ? { q: clone(a.learn.q), cur: 0, phase: 'ask', pages: null, i: 0, then: null } : null;   // [t5]
    c.run.at = a.node; c.scene = a.scene; c.cur = 0;
    if (c.scene === 'story' && !c.pages) c.scene = 'gain';
    if (c.scene === 'learn' && !c.learn) c.scene = 'gain';                 // [t5]
    if (c.scene !== 'story' && c.scene !== 'gain') nextReward(c, fx);     // the first of the rewards still pending (loot, rank-ups, evolutions, recruit)
  }
  /* ---- (saves track) the BOX: a Center's PC. Members kept out of the party (up to MAX_BOX), deposited / withdrawn / released ---- */
  const BOX_PAGE = 12;
  function openBox(c) { if (!c.run.box) c.run.box = []; c.scene = 'box'; c.box = { side: 'party', cur: 0, page: 0, note: null }; }
  function boxCells(c) { const B = c.box; return B.side === 'party' ? c.run.roster : (c.run.box || []).slice(B.page * BOX_PAGE, B.page * BOX_PAGE + BOX_PAGE); }
  function boxPress(c, action, fx) {
    const B = c.box, G = CGEOM.grid, cells = boxCells(c), n = cells.length, total = n + 1;      // the last cell is the chip (the other side)
    const pages = Math.max(1, Math.ceil((c.run.box || []).length / BOX_PAGE));
    B.note = null;
    if (action === 'up' || action === 'down') { B.cur = Math.max(0, Math.min(total - 1, B.cur + (action === 'up' ? -1 : 1) * G.cols)); return; }
    if (action === 'left' || action === 'right') { B.cur = Math.max(0, Math.min(total - 1, B.cur + (action === 'left' ? -1 : 1))); return; }
    if ((action === 'l' || action === 'r') && B.side === 'box') { B.page = (B.page + pages + (action === 'l' ? -1 : 1)) % pages; B.cur = Math.min(B.cur, boxCells(c).length); return; }
    if (action === 'b') { c.box = null; toWorld(c, 'box'); return; }
    if ((action === 'select' || action === 'x') && B.side === 'box' && B.cur < n) {
      const i = B.page * BOX_PAGE + B.cur, m = c.run.box[i];
      c.ask = { what: 'release', i, cur: 0, lines: [name(m.species) + ' {LV}' + m.level, word('releaseAsk')] };
      return;
    }
    if (action !== 'a' && action !== 'start') return;
    if (B.cur === n) { B.side = B.side === 'party' ? 'box' : 'party'; B.cur = 0; B.page = 0; return; }
    if (B.side === 'party') {
      if (c.run.roster.length <= 1) { B.note = 'lastOne'; return; }
      if ((c.run.box || []).length >= MAX_BOX) { B.note = 'boxFull'; return; }
      const [m] = c.run.roster.splice(B.cur, 1); c.run.box = [...(c.run.box || []), m]; fx.push({ type: 'deposit', species: m.species });
      B.cur = Math.min(B.cur, c.run.roster.length);
    } else {
      if (c.run.roster.length >= MAX_ROSTER) { B.note = 'partyFull'; return; }
      const i = B.page * BOX_PAGE + B.cur, [m] = c.run.box.splice(i, 1); c.run.roster.push(m); fx.push({ type: 'withdraw', species: m.species });
      if (B.page * BOX_PAGE >= c.run.box.length && B.page > 0) B.page--;
      B.cur = Math.min(B.cur, boxCells(c).length);
    }
  }

  /* ---- input ---- */
  const LR_MENUS = new Set(['options', 'bag', 'mart', 'party', 'member', 'box', 'pc', 'pcb', 'dex', 'learn', 'remind']);   // [optguide] BUTTON MODE LR's menus
  function deployCount(c) { return c.run ? c.run.roster.length : 0; }
  function press(c0, action) {
    if (action === 'l' && c0 && c0.btn === 'la') action = 'a';        // [options] BUTTON MODE L=A: L is A everywhere (the games' accessibility setting)
    else if ((action === 'l' || action === 'r') && c0 && c0.btn === 'lr' && LR_MENUS.has(c0.scene)) action = action === 'l' ? 'left' : 'right';   // [optguide] LR: L / R are left / right in the menus
    const c = clone(c0), fx = []; FX = fx;
    const out = () => ({ model: c, effects: fx });
    const ud = action === 'up' ? -1 : action === 'down' ? 1 : 0, lr = action === 'left' ? -1 : action === 'right' ? 1 : 0;
    if (c.ask) { askPress(c, action, fx); return out(); }
    switch (c.scene) {
      case 'title': {
        const rows = titleRows(c);
        if (c.note) { if (action === 'a' || action === 'b' || action === 'start') c.note = null; return out(); }    // a message over the title (a save set aside, an import)
        if (ud) { c.cur = (c.cur + rows.length + ud) % rows.length; return out(); }
        if (action !== 'a' && action !== 'start') return out();
        const id = rows[c.cur].id;
        if (id === 'trainer') { openProfile(c, 'title'); return out(); }
        if (id === 'versus') { fx.push({ type: 'versus' }); return out(); }
        if (id === 'options') { c.scene = 'options'; c.opt = 0; return out(); }
        if (id === 'held') { if (c.held.ready) fx.push({ type: 'swapRun' }); return out(); }          // boot.js swaps the two stored runs and starts the title again
        if (id === 'new') {
          c.confirm = null; c.run = null;
          // CHOOSE A STARTING ZONE (only with more than one zone); a zone whose ROM has not arrived is asked for (effect zoneList) only once its row
          // is highlighted, so a player who picks Johto never downloads Ultra Violet
          if (LIST().length > 1) { c.scene = 'zone'; c.cur = 0; c.zone = null; if (!LIST()[0].ready) fx.push({ type: 'zoneList' }); return out(); }
          // one zone: its run (if any) would be replaced -- ask first (default NO)
          if (askErase(c, ORD()[0], 'starter')) return out();
          c.zone = ORD()[0]; useId(c.zone); toFaintMode(c); return out();   // [trackA:fainting] (was: straight to the starters)
        }
        if (id === 'quick') {
          // RESUME QUICK BATTLE: the quick battle's suspend (its own row; the campaign's CONTINUE is never hidden by it)
          if (c.quickSave) {
            try { const q3 = c.quickSave.team !== 4, q4 = !q3 && c.quickSave.roster !== 'r15', Q = quickOf({ q3, q4 }, c.quickSave.seed >>> 0); c.inner = prefs(Q.tactics, Q.tactics.begin(c.quickSave.seed, c.quickSave), c) /* [genre:tempo] (tfix-4: + ANIM, CLICK) */; c.scene = 'quick'; if (q3) c.q3 = true; else delete c.q3; if (q4) c.q4 = true; else delete c.q4; c.seed = c.quickSave.seed >>> 0; c.quickSave = null; c.games++; fx.push({ type: 'continue', mode: 'quick' }); }
            catch (_e) { delete c.q3; delete c.q4; c.quickSave = null; c.cur = 0; c.scene = 'title'; c.inner = null; c.note = [word('badQuick'), word('setAside')]; fx.push({ type: 'badSave', mode: 'quick' }); }
            return out();
          }
          delete c.q3; delete c.q4; c.scene = 'quick'; const qs = c.games ? nextSeed(c.seed) : c.seed, QN = quickOf(c, qs); c.inner = prefs(QN.tactics, QN.tactics.begin(qs), c) /* [genre:tempo] (tfix-4: + ANIM, CLICK) */; if (c.games) c.seed = nextSeed(c.seed); c.games++; fx.push({ type: 'start', seed: c.inner.seed, mode: 'quick' }); return out();
        }
        if (id === 'continue') {
          try {
            c.run = clone(c.saved.run);
            if (c.run.sup !== undefined) c.run.sup = cleanSup(c.run.sup, Array.isArray(c.run.roster) ? c.run.roster.length : 0);   // [track-b:support]
            if (!c.run.region || !REG[c.run.region]) c.run.region = ORD()[0];
            use(c);
            if (!c.run.at) c.run.at = NODES[region.start].id;
            if (SM() && c.run.story && c.run.story[RID]) { const ran = SM().catchUp(c.run); if (ran.length) fx.push({ type: 'storyCaughtUp', beats: ran }); }   // (v2 playtest) a won stage's battle beat never played (v1's world-map Route 22 rival)
            if (c.saved.battle) {
              const b = c.saved.battle;
              // [genre:campaign] begin -- a saved battle that no longer replays costs that battle, never the run: back on the map where it was fought
              try { resumeBattle(c, b); c.seed = b.seed; settleOver(c, fx); } catch (_e) { c.battle = null; c.inner = null; c.lost = null; c.run.at = b.node || c.run.at; toWorld(c); c.wmsg = [word('battleSetAside')]; fx.push({ type: 'battleDropped', stage: b.stage, kind: b.kind }); }
              // [genre:campaign] end
            } else if (c.saved.after) resumeAfter(c, c.saved.after, fx);           // the stage was won before the reload: back on its result screens (F167)
            else { toWorld(c); if (SM()) enterStory(c, fx); }                    // (story) back into the overworld
            if (c.saved.dropped && c.scene === 'world') { c.wmsg = [word('stageChanged'), word('battleSetAside')]; fx.push({ type: 'battleDropped', why: c.saved.dropped }); }
            c.games++; fx.push({ type: 'continue', mode: 'campaign' });
          } catch (_e) { c.saved = null; c.run = null; c.battle = null; c.inner = null; c.scene = 'title'; c.cur = 0; c.note = [word('badRun'), word('setAside')]; fx.push({ type: 'badSave', mode: 'campaign' }); }
          return out();
        }
        return out();
      }
      case 'options': {
        const rows = optionRows(c);
        if (c.guide) { if (['a', 'b', 'select', 'start'].includes(action)) c.guide = false; return out(); }   // [optguide] any of A / B / SELECT / START closes the guide
        if (action === 'select') { if (guideOf(rows[c.opt])) c.guide = true; return out(); }
        if (ud) { c.opt = (c.opt + rows.length + ud) % rows.length; return out(); }
        if (lr && rows[c.opt].id === 'gxSpeed') { c.speed = nextSpeed(speedOf(c.speed), lr); fx.push({ type: 'speed', value: c.speed }); return out(); }   // [genre:tempo]
        if (lr && rows[c.opt].id === 'frame') { fx.push({ type: 'frame', value: nextFrame(c, lr) }); return out(); }   // [frame]
        if (lr && rows[c.opt].id === 'btn') { fx.push({ type: 'buttonMode', value: nextBtn(c, lr) }); return out(); }   // [options]
        if (lr && rows[c.opt].id === 'auto') { fx.push({ type: 'autorun', value: nextAuto(c) }); return out(); }   // [optguide]
        if (lr && rows[c.opt].id === 'stereo') { fx.push({ type: 'stereo', value: nextStereo(c) }); return out(); }   // [optguide]
        if ((lr || action === 'a' || action === 'start') && rows[c.opt].id === 'lvcap') { const i = LVCAPS.indexOf(LVCAPS.includes(c.lvcap) ? c.lvcap : 'none'); c.lvcap = LVCAPS[(i + (action === 'left' ? LVCAPS.length - 1 : 1)) % LVCAPS.length]; fx.push({ type: 'levelCaps', value: c.lvcap }); return out(); }   // [battleopts]
        if ((lr || action === 'a' || action === 'start') && rows[c.opt].id === 'tscale') { c.tscale = c.tscale === 'on' ? 'off' : 'on'; fx.push({ type: 'trainerScale', value: c.tscale }); return out(); }
        if ((lr || action === 'a' || action === 'start') && rows[c.opt].id === 'wscale') { c.wscale = c.wscale === 'on' ? 'off' : 'on'; fx.push({ type: 'wildScale', value: c.wscale }); return out(); }
        if ((lr || action === 'a' || action === 'start') && rows[c.opt].id === 'diff') { c.diff = c.diff === 'hard' ? 'normal' : 'hard'; fx.push({ type: 'difficulty', value: c.diff }); return out(); }
        if ((lr || action === 'a' || action === 'start') && rows[c.opt].id === 'pstyle') { const k = PARTY_STYLE_IDS.length, at = Math.max(0, PARTY_STYLE_IDS.indexOf(c.pstyle)); c.pstyle = PARTY_STYLE_IDS[(at + (lr || 1) + k) % k]; fx.push({ type: 'partyStyle', value: c.pstyle }); return out(); }   // [party-styles] HGSS / BW / CUSTOM
        if ((lr || action === 'a' || action === 'start') && rows[c.opt].id === 'surfmus') { c.surfMus = c.surfMus === 'off' ? 'on' : 'off'; fx.push({ type: 'surfMusic', value: c.surfMus }); return out(); }   // [surfmus]
        if ((lr || action === 'a' || action === 'start') && rows[c.opt].id === 'follow') { c.follow = c.follow === 'on' ? 'off' : 'on'; c.fol = null; fx.push({ type: 'followers', value: c.follow }); return out(); }   // [follow]
        if ((lr || action === 'a' || action === 'start') && rows[c.opt].id === 'uianim') { c.uianim = c.uianim === 'on' ? 'off' : 'on'; c.uia = null; fx.push({ type: 'uiAnim', value: c.uianim }); return out(); }   // [uianim]
        if ((lr || action === 'a' || action === 'start') && rows[c.opt].id === 'bintro') { c.bintro = c.bintro === 'off' ? 'on' : 'off'; fx.push({ type: 'battleIntro', value: c.bintro }); return out(); }   // [bintro]
        if (lr && rows[c.opt].id === 'ows') { fx.push({ type: 'owSpeed', value: nextOws(c, lr) }); return out(); }   // [owspeed]
        if (lr && rows[c.opt].id === 'dark') { c.dark = !c.dark; fx.push({ type: 'bagDark', value: c.dark }); return out(); }   // [bagdark]
        if (lr && rows[c.opt].id === 'tspd') { fx.push({ type: 'textSpeed', value: nextTspd(c, lr) }); return out(); }   // [options]
        if (lr && rows[c.opt].id === 'gxAnim') { c.anim = nextAnim(c.anim, lr); fx.push({ type: 'anim', value: c.anim }); return out(); }   // [options]
        if (lr && rows[c.opt].id === 'enc') { fx.push({ type: 'encounters', value: nextEnc(c, lr) }); return out(); }   // [ow-wild]
        if (action === 'b') { c.scene = 'title'; c.guide = false; c.cur = titleRows(c).findIndex((r) => r.id === 'options'); return out(); }
        if (action !== 'a' && action !== 'start') return out();
        const id = rows[c.opt].id;
        if (id === 'controls') fx.push({ type: 'controls' });
        else if (id === 'sound') fx.push({ type: 'sound' });
        else if (id === 'gxSpeed') { c.speed = nextSpeed(speedOf(c.speed), 1); fx.push({ type: 'speed', value: c.speed }); }   // [genre:tempo]
        else if (id === 'frame') fx.push({ type: 'frame', value: nextFrame(c, 1) });   // [frame]
        else if (id === 'btn') fx.push({ type: 'buttonMode', value: nextBtn(c) });   // [options]
        else if (id === 'auto') fx.push({ type: 'autorun', value: nextAuto(c) });   // [optguide]
        else if (id === 'stereo') fx.push({ type: 'stereo', value: nextStereo(c) });   // [optguide]
        else if (id === 'ows') fx.push({ type: 'owSpeed', value: nextOws(c, 1) });   // [owspeed]
        else if (id === 'dark') { c.dark = !c.dark; fx.push({ type: 'bagDark', value: c.dark }); }   // [bagdark]
        else if (id === 'tspd') fx.push({ type: 'textSpeed', value: nextTspd(c, 1) });   // [options]
        else if (id === 'gxAnim') { c.anim = nextAnim(c.anim, 1); fx.push({ type: 'anim', value: c.anim }); }   // [options]
        else if (id === 'enc') fx.push({ type: 'encounters', value: nextEnc(c, 1) });   // [ow-wild]
        else if (id === 'export') fx.push({ type: 'exportSave' });
        else if (id === 'import') fx.push({ type: 'importSave' });
        else if (id === 'back') { c.scene = 'title'; c.cur = titleRows(c).findIndex((r) => r.id === 'options'); }
        return out();
      }
      case 'zone': {
        const L = LIST();
        c.cur = Math.min(c.cur, L.length - 1);
        if (ud) { c.cur = (c.cur + L.length + ud) % L.length; if (!L[c.cur].ready) fx.push({ type: 'zoneList' }); return out(); }
        if (action === 'b') { c.scene = 'title'; c.cur = Math.max(0, titleRows(c).findIndex((r) => r.id === 'new')); c.zone = null; return out(); }
        if (action !== 'a' && action !== 'start') return out();
        if (!L[c.cur].ready) { fx.push({ type: 'zoneList' }); return out(); }           // its ROM is still on the way: nothing to start yet
        if (askErase(c, L[c.cur].id, 'zone')) return out();                               // that zone's run would be replaced: ask first (default NO)
        pickZone(c, L[c.cur].id, fx);
        return out();
      }
      case 'starter': {
        if (c.confirm) {
          if (ud) { c.confirm.cur = 1 - c.confirm.cur; return out(); }
          if (action === 'b' || (action === 'a' && c.confirm.cur === 1)) { c.confirm = null; return out(); }
          if (action === 'a') {
            const st = story.starters[c.cur];
            const keep = beginRun(c, st.species, st.level);          // [mart] schema 6's fields: beginRun
            c.confirm = null; toWorld(c); fx.push({ type: 'newRun', starter: st.species, region: RID, keep });
          }
          return out();
        }
        if (lr) { const k = story.starters.length; c.cur = (c.cur + k + lr) % k; return out(); }
        if (action === 'a') { c.confirm = { cur: 0 }; return out(); }
        if (action === 'b') { c.scene = 'fmode'; c.cur = Math.max(0, FAINT_MODES.indexOf(c.faint || DEFAULT_MODE)); return out(); }   // [trackA:fainting] back to the mode picker
        return out();
      }
      // [trackA:fainting] begin -- CLASSIC / CASUAL (fainting.js): up / down, A picks, B goes back to the zones (or the title)
      case 'fmode': {
        if (ud) { c.cur = (c.cur + FAINT_MODES.length + ud) % FAINT_MODES.length; return out(); }
        if (action === 'b') { const L = LIST(); if (L.length > 1) { c.scene = 'zone'; c.cur = Math.max(0, L.findIndex((z) => z.id === RID)); } else { c.scene = 'title'; c.cur = Math.max(0, titleRows(c).findIndex((r) => r.id === 'new')); } return out(); }
        if (action !== 'a' && action !== 'start') return out();
        c.faint = FAINT_MODES[c.cur] || DEFAULT_MODE; c.scene = 'starter'; c.cur = Math.min(1, story.starters.length - 1); c.confirm = null;
        fx.push({ type: 'faintMode', mode: c.faint });
        if (SM()) SM().newGame(c, storyApi(c), fx);   // [story] the story mode begins once the fainting mode is chosen (it shows the ROM's own starter event)
        return out();
      }
      // [trackA:fainting] end
      case 'world': worldPress(c, action, fx); return out();
      case 'ow': case 'card': case 'chron': if (SM()) { SM().press(c, action, storyApi(c), fx); fameCheck(c, fx); } return out();
      case 'profile': profilePress(c, action, fx); return out();
      case 'center': { if (action === 'a' || action === 'b' || action === 'start') { toWorld(c); openMenu(c); } return out(); }   // back on the menu at the stage that waits here
      case 'party': {
        const n = c.run.roster.length, G = CGEOM.grid, P = c.party, total = n + 1;    // the last cell is BACK
        if (P.say) { if (action === 'a' || action === 'b' || action === 'start') P.say = null; return out(); }   // [party] a ROM line is read first
        if (P.menu) { partyMenuPress(c, action, fx); return out(); }                   // [party] the member's menu (Summary / Switch / Item)
        if (P.share && !ud && !lr) { sharePress(c, action, fx); return out(); }       // [field] SOFT-BOILED / MILK DRINK: the member to heal
        const list = c.pstyle === 'custom' && n <= 6;                                  // [party-custom] the Custom list: one column, no CANCEL; UP / DOWN wrap
        if (list && P.cur >= n) P.cur = n - 1;
        if (list && ud) { P.cur = (P.cur + ud + n) % n; return out(); }
        if (list && lr) return out();
        if (ud) { P.cur = Math.max(0, Math.min(total - 1, P.cur + ud * G.cols)); return out(); }
        if (lr) { P.cur = Math.max(0, Math.min(total - 1, P.cur + lr)); return out(); }
        if (action === 'b') { if (P.item >= 0) P.item = -1; else if (P.hold >= 0) P.hold = -1; else toWorld(c, 'party'); return out(); }
        if (action !== 'a' && action !== 'start') return out();
        if (P.item >= 0) { if (P.cur < n) moveItemTo(c, P.item, P.cur, fx); else P.item = -1; return out(); }   // [party-more] MOVE: where the item goes
        if (P.cur === n) { toWorld(c, 'party'); return out(); }
        if (P.hold >= 0) {
          if (P.hold !== P.cur) { const r = c.run.roster, t = r[P.hold]; r[P.hold] = r[P.cur]; r[P.cur] = t; if (c.run.sup) c.run.sup = remapSwap(c.run.sup, P.hold, P.cur) /* [track-b:support] */; fx.push({ type: 'swap' }); }
          P.hold = -1; return out();
        }
        P.menu = { kind: 'main', cur: 0 }; fx.push({ type: 'partyMenu' }); return out();   // [party] A: the member's menu, as in the games
      }
      // THE SUMMARY (HGSS's pages): LEFT / RIGHT turn the page (INFO: types, item, ability, nature, EXP and to the next level, the stats; MOVES: one
      // move per row, type, PP, power, accuracy, the ROM description of the move under the cursor); UP / DOWN: the next member (on MOVES: the move
      // cursor); L / R: the next member on any page; A on INFO: SWAP; B: back
      case 'member': {
        const n = c.run.roster.length, M = c.member;
        const next = (d) => { M.i = (M.i + n + d) % n; c.party.cur = M.i; M.mv = 0; M.swap = -1; };
        // [track-b:support] X / SELECT (or the SUPPORT chip): the member's supports; B, A or X again: back to the card (any direction: the next member)
        if (action === 'x' || action === 'select') { M.sup = !M.sup; return out(); }
        if (M.sup) { if (action === 'b' || action === 'a' || action === 'start') M.sup = false; else if (lr || ud || action === 'l' || action === 'r') next(lr || ud || (action === 'l' ? -1 : 1)); return out(); }
        if (lr) { M.page = ((M.page | 0) + 2 + lr) % 2; M.swap = -1; return out(); }
        if (action === 'l' || action === 'r') { next(action === 'l' ? -1 : 1); return out(); }
        if (ud) { if ((M.page | 0) === 1) { const k = STATS(c.run.roster[M.i]).moves.length; M.mv = Math.max(0, Math.min(k - 1, (M.mv | 0) + ud)); } else next(ud); return out(); }
        if ((M.page | 0) === 1 && M.swap >= 0) {                                       // [party] a move picked up: A puts it where the cursor is, B leaves it
          if (action === 'a' || action === 'start') { if (M.swap !== (M.mv | 0)) { c.run.roster[M.i] = swapMoves(pack, c.run.roster[M.i], M.swap, M.mv | 0); fx.push({ type: 'moveOrder', member: M.i }); } M.swap = -1; }
          else if (action === 'b') M.swap = -1;
          return out();
        }
        if ((M.page | 0) === 1 && (action === 'a' || action === 'start')) { if (STATS(c.run.roster[M.i]).moves.length > 1) M.swap = M.mv | 0; return out(); }   // [party] A on a move: move it
        if (action === 'b') { c.scene = 'party'; return out(); }
        if ((action === 'a' || action === 'start') && (M.page | 0) === 0) { c.party.hold = M.i; c.party.cur = M.i; c.scene = 'party'; return out(); }
        return out();
      }
      case 'box': boxPress(c, action, fx); return out();
      case 'deploy': {
        const n = deployCount(c), G = CGEOM.grid, total = n + 1;           // the last cell is BEGIN
        // [track-b:prep] begin -- PREPARATIONS (a story battle): MAP (n + 1) and ITEMS (n + 2) are chips beside BEGIN (n), in the order MAP ITEMS BEGIN on
        // the picture; R / L opens the MAP, X / SELECT the ITEMS
        if (c.pending && (c.pending.kind === 'story' || c.pending.kind === 'trainer')) {   // (ow-sight) a trainer outside the stages: PREPARATIONS too
          const row = [n + 1, n + 2, n];
          if (action === 'r' || action === 'l') { openPrep(c, fx); return out(); }
          if (action === 'x' || action === 'select') { openBag(c, 'deploy'); return out(); }
          if (c.cur > n) {
            if (lr) { c.cur = row[Math.max(0, Math.min(2, row.indexOf(c.cur) + lr))]; return out(); }
            if (action === 'up') { c.cur = n - 1; return out(); }
            if (action === 'down') return out();
            if (action === 'a') { if (c.cur === n + 1) openPrep(c, fx); else openBag(c, 'deploy'); return out(); }
          } else if (c.cur === n && action === 'left') { c.cur = n + 2; return out(); }
        }
        // [track-b:prep] end
        if (ud) { c.cur = Math.max(0, Math.min(total - 1, c.cur + ud * G.cols)); if (c.cur >= total) c.cur = total - 1; return out(); }
        if (lr) { c.cur = Math.max(0, Math.min(total - 1, c.cur + lr)); return out(); }
        if (action === 'b') { const story0 = c.pending && (c.pending.kind === 'story' || c.pending.kind === 'trainer'); toWorld(c, story0); return out(); }
        if (action === 'start') { beginSelected(c); fx.push({ type: 'start', mode: 'campaign', stage: c.battle.stage, kind: c.battle.kind }); return out(); }
        if (action === 'a') {
          if (c.cur === n) { beginSelected(c); fx.push({ type: 'start', mode: 'campaign', stage: c.battle.stage, kind: c.battle.kind }); return out(); }
          const at = c.deploy.indexOf(c.cur);
          if (at >= 0) { if (c.deploy.length > 1) c.deploy.splice(at, 1); }
          else if (c.deploy.length < DEP(c)) { c.deploy.push(c.cur); c.deploy.sort((a, b) => a - b); }
          return out();
        }
        return out();
      }
      case 'story': {
        if (action === 'a' || action === 'b' || action === 'start') { c.pages.i++; if (c.pages.i >= c.pages.lines.length) { c.scene = c.pages.then; c.pages = null; } }
        return out();
      }
      case 'gain': {
        if ((action === 'a' || action === 'b' || action === 'start') && c.gain && c.gain.phase === 'fill') { gainFilled(c); return out(); }
        if ((action === 'a' || action === 'b' || action === 'start') && c.gain && c.gain.phase === 'lv') { c.gain.page++; if (c.gain.page >= c.gain.pages.length) c.gain.phase = 'done'; return out(); }
        if ((action === 'a' || action === 'b' || action === 'start') && c.gain && c.gain.phase === 'done' && splitPaged(c)) { c.gain.phase = 'split'; return out(); }   // [deploy5] the breakdown's own page
        if (action === 'a' || action === 'b' || action === 'start') nextReward(c, fx);   // [track-b] the items, the rank-ups, the promotions, [catch] the catches, the recruit
        return out();
      }
      case 'loot': {                                                    // (items track) what the stage gave: drops and spoils, into the bag
        if (action === 'a' || action === 'b' || action === 'start') { c.loot = null; nextReward(c, fx); }   // [track-b]
        return out();
      }
      // [track-b] begin
      case 'bond': { if (action === 'a' || action === 'b' || action === 'start') { c.bond = null; nextReward(c, fx); } return out(); }
      case 'promote': promoPress(c, action, fx); return out();
      case 'prepmap': prepPress(c, action, fx); return out();
      // [track-b] end
      case 'bag': return bagPress(c, action, fx, out);
      case 'learn': learnPress(c, action, fx); return out();            // [t5] the learn prompt
      case 'remind': remindPress(c, action, fx); return out();          // [t5] the Move Reminder
      case 'caught': caughtPress(c, action, fx); return out();          // [catch]
      case 'pc': pcPress(c, action, fx); return out();                  // [catch]
      case 'mart': shopPress(c, action, fx); return out();                     // [mart]
      case 'tv': tvApply(c, tvPress(c.tv, action, tvRomView(c))); return out();   // (teachy)
      case 'dex': if (!c.dexUi) { toWorld(c); return out(); } dexApply(c, dexPress(c.dexUi, action, dexCtx(c))); return out();   // (dex)
      case 'tcard': if (!c.cardUi || cardPress(action).close) closeCard(c); return out();   // (card)
      case 'pcb': if (!c.pcb) { toWorld(c, 'pc'); return out(); } pcbApply(c, pcBoxPress(c.pcb, c.run, action, pcbCtx(c))); return out();   // (pc)
      case 'care': if (!c.dc) { toWorld(c, 'daycare'); return out(); } dcApply(c, dcPress(c.dc, c.run, action, dcCtx(c))); return out();   // (daycare)
      case 'wkd': if (!c.wk) { toWorld(c, 'weekday'); return out(); } wkApply(c, wkPress(c.wk, c.run, action, wkCtx(c))); return out();   // (weekday)
      case 'svc': if (!c.sv) { toWorld(c, 'svc'); return out(); } svApply(c, svPress(c.sv, c.run, action, svCtx(c))); return out();   // (services)
      case 'hof': { if (!c.fame) { toWorld(c, 'hof'); return out(); } const r = famePress(c.fame, c.run, action); c.fame = r.ui; if (r.close) { c.fame = null; toWorld(c, 'hof'); } return out(); }   // (fame)
      case 'recruit': {
        const n = c.recruit.options.length, total = n + 1, G = CGEOM.grid;     // the last cell is SKIP
        if (ud) { c.recruit.cursor = Math.max(0, Math.min(total - 1, c.recruit.cursor + ud * G.cols)); return out(); }
        if (lr) { c.recruit.cursor = Math.max(0, Math.min(total - 1, c.recruit.cursor + lr)); return out(); }
        if (action === 'a') {
          const k = c.recruit.cursor;
          let boxed = false;
          if (k < n) {
            const o = c.recruit.options[k], m = c.battle && featOn({ feat: c.battle.feat }, 'genes') ? rollMember(pack, o.species, o.level, (c.battle.seed ^ (k + 1) * 0x9e3779b1) >>> 0) : newMember(pack, o.species, o.level);   // [t5] (genes)
            // a full party: the recruit goes to the BOX (a Center's PC), and the map says so
            if (c.run.roster.length < MAX_ROSTER) c.run.roster.push(m); else { c.run.box = [...(c.run.box || []), m]; boxed = true; }
            fx.push({ type: 'recruit', species: o.species, box: boxed });
            c.caught = o.species;   // [story:k3] caught: the ROM script's battle outcome
          }
          finishStage(c); fx.push({ type: 'stageClear' });
          if (boxed) c.wmsg = [word('partyFull'), word('sentToBox')];
        }
        return out();
      }
      case 'lost': {
        // F90: first the ROM's white-out lines, one page a press; then the loss line, the summary and RETRY / BACK
        if (lostPages(c).length && (c.lost.page | 0) < lostPages(c).length) { if (action === 'a' || action === 'b' || action === 'start') c.lost.page = (c.lost.page | 0) + 1; return out(); }
        if (ud) { c.lost.cur = 1 - c.lost.cur; return out(); }
        if (action === 'a') {
          const b = c.battle;
          // F166: a RETRY has read the trainers' lines already: it starts at the send-out and the banner
          if (c.lost.cur === 0) { startBattle(c, pendingOf(b), b.deploy, stageSeed(c), { skipIntro: true }); fx.push({ type: 'start', mode: 'campaign', stage: b.stage, kind: b.kind }); }
          else { const node = b.node, owLost = !!b.owf && !c.ow; c.battle = null; c.inner = null; c.lost = null; c.run.at = node; if (c.owBattle) c.owResult = 'lost'; toWorld(c); if (owLost && SM()) enterStory(c, fx); /* [ow-wild] resumed after a reload: back on the overworld tile */ }
        }
        return out();
      }
      case 'battle': case 'quick': return inner(c, fx, (T, m) => T.press(m, action));
      case 'away': { if (action === 'a' || action === 'start') fx.push({ type: 'reclaim' }); return out(); }
      default: return out();
    }
  }
  function innerGame(c) {
    if (c.scene === 'quick') return quickOf(c);
    if (c.scene === 'prepmap' && c.prep && c.prep.b) return stageGameOf(c.prep.b, c.run.starter);   // [track-b:prep] the map peek's stage
    if ((c.scene === 'battle' || c.scene === 'lost' || c.scene === 'story' || c.scene === 'gain' || c.scene === 'loot' || c.scene === 'recruit' || c.scene === 'learn' /* [t5] */) && c.battle) return stageGameOf(c.battle, c.run.starter);
    return null;
  }
  function inner(c, fx, f) {
    const g = innerGame(c);
    const r = f(g.tactics, c.inner);
    c.inner = r.model;
    for (const e of r.effects || []) {
      if (c.scene === 'quick' && e.type === 'title') { delete c.q3; delete c.q4; c.scene = 'title'; c.inner = null; c.cur = 0; fx.push(e); continue; }
      // [genre:campaign] begin -- SPEED set in a battle is the setting; RETREAT / TIME UP leave the stage as a loss's BACK does (the roster comes back as it went in: RULES.md)
      if (e.type === 'speed') c.speed = speedOf(e.value);
      if (e.type === 'anim') c.anim = animOf(e.value);
      if (e.type === 'tick') c.ctick = e.value === true;
      // the quick battle's RETREAT (its map menu, confirmed): the battle is given up and its suspend dropped (boot.js: effect quickQuit), back on the title
      if (e.type === 'retreat' && c.scene === 'quick') { fx.push(e, { type: 'quickQuit' }); delete c.q3; delete c.q4; c.scene = 'title'; c.inner = null; c.quickSave = null; c.cur = Math.max(0, titleRows(c).findIndex((r) => r.id === 'quick')); return { model: c, effects: fx }; }
      if (e.type === 'retreat' && c.scene === 'battle' && c.battle) { const b = c.battle; keepBag(c); /* [mart] */ const kept = keepOnLoss(c); /* [catch] */ fx.push(e, { type: 'retreated', stage: b.stage, kind: b.kind, why: e.why }); c.battle = null; c.inner = null; c.lost = null; c.run.at = b.node; toWorld(c); keptScreen(c, kept, 'world', fx); return { model: c, effects: fx }; }
      // [genre:campaign] end
      fx.push(e);
    }
    if (c.scene === 'battle' && c.inner.scene === 'result' && c.inner.result) {
      battleOver(c, c.inner.result.winner, fx);
    }
    return { model: c, effects: fx };
  }

  /* ---- pointer: a tap / click picks what is under it (the rows and cells of view.hits) ---- */
  function pointer(c0, ev) {
    if (!ev || !Number.isFinite(ev.x) || !Number.isFinite(ev.y)) return { model: c0, effects: [] };
    if (c0.scene === 'battle' || c0.scene === 'quick') { const c = clone(c0); return inner(c, [], (T, m) => T.pointer(m, ev)); }
    // [track-b] begin -- the map peek: FIGHT / BACK chips, else a tap on a cell puts the cursor there (a click = A); the evolution scene / its lines: a tap = A
    if (c0.scene === 'prepmap') {
      const v0 = view(c0), click = ev.kind === 'click';
      const ch = (v0.hits || []).find((r) => ev.x >= r.x && ev.y >= r.y && ev.x < r.x + r.w && ev.y < r.y + r.h);
      if (ch) return click ? press(c0, ch.i === 0 ? 'start' : 'b') : { model: c0, effects: [] };
      const c = clone(c0), g = innerGame(c);
      if (c.inner.mode === 'status') return click ? press(c0, 'b') : { model: c0, effects: [] };
      const cell = g.tactics.cellAt(c.inner, ev.x, ev.y);
      if (!Number.isInteger(cell) || cell < 0) return { model: c0, effects: [] };
      c.inner.cursor = cell;
      return click ? press(c, 'a') : { model: c, effects: [] };
    }
    if ((c0.scene === 'promote' && c0.promo && c0.promo.phase !== 'choose') || c0.scene === 'bond') return ev.kind === 'click' ? press(c0, 'a') : { model: c0, effects: [] };
    if (c0.scene === 'member' && c0.member && c0.member.sup) return ev.kind === 'click' ? press(c0, 'b') : { model: c0, effects: [] };
    // [track-b] end
    if (c0.scene === 'party' && c0.party && c0.party.say) return ev.kind === 'click' ? press(c0, 'a') : { model: c0, effects: [] };   // [party] a line: a tap reads on
    const v = view(c0), click = ev.kind === 'click';
    // (1.0.3) the overworld: a tap on a START menu row picks it (a hover moves the cursor), a tap off the menu closes it, a tap reads on past a note
    if (c0.scene === 'ow') {
      if (c0.owNote || c0.owFish) return click ? press(c0, 'a') : { model: c0, effects: [] };   // (fish) a tap is A on the cast's box
      if (!c0.owMenu) return { model: c0, effects: [] };
      const row = (v.hits || []).find((r) => r.kind === 'owrow' && ev.x >= r.x && ev.y >= r.y && ev.x < r.x + r.w && ev.y < r.y + r.h);
      if (!row) return click ? press(c0, 'b') : { model: c0, effects: [] };
      const c = clone(c0); c.owMenu.cur = row.i;
      return click ? press(c, 'a') : { model: c, effects: [] };
    }
    if (c0.scene === 'tv' && c0.tv) {                                   // (teachy) a list row, or a page (the next page)
      const hit = ((v.tv && v.tv.hits) || []).find((r) => ev.x >= r.x && ev.y >= r.y && ev.x < r.x + r.w && ev.y < r.y + r.h);
      if (!click || !hit) return { model: c0, effects: [] };
      const c = clone(c0); FX = []; tvApply(c, tvPointer(c.tv, hit, tvRomView(c))); return { model: c, effects: FX };
    }
    if (c0.scene === 'pcb' && c0.pcb) {                                 // (pc) a place, a button, a menu row, YES / NO
      const hit = ((v.pcb && v.pcb.hits) || []).find((r) => ev.x >= r.x && ev.y >= r.y && ev.x < r.x + r.w && ev.y < r.y + r.h);
      if (!click) return { model: c0, effects: [] };
      const c = clone(c0); FX = []; pcbApply(c, pcBoxPointer(c.pcb, c.run, hit || null, pcbCtx(c))); return { model: c, effects: FX };
    }
    if (c0.scene === 'care' && c0.dc) {                                 // (daycare) a YES / NO row, a list row, the message
      const hs = (v.dc && v.dc.hits) || [], inR = (r) => ev.x >= r.x && ev.y >= r.y && ev.x < r.x + r.w && ev.y < r.y + r.h;
      const hit = hs.find((r) => r.kind !== 'msg' && inR(r)) || hs.find((r) => r.kind === 'msg' && inR(r));
      if (!click) return { model: c0, effects: [] };
      const c = clone(c0); FX = []; dcApply(c, dcPointer(c.dc, c.run, hit || null, dcCtx(c))); return { model: c, effects: FX };
    }
    if (c0.scene === 'hof' && c0.fame) {                                // (fame) the arrows' halves, a Pokemon's icon
      if (!click) return { model: c0, effects: [] };
      const hs = (v.fame && v.fame.hits) || [], hit = hs.find((r) => ev.x >= r.x && ev.y >= r.y && ev.x < r.x + r.w && ev.y < r.y + r.h);
      const c = clone(c0); FX = []; const r = famePointer(c.fame, c.run, hit || null); c.fame = r.ui; if (r.close) { c.fame = null; toWorld(c, 'hof'); } return { model: c, effects: FX };
    }
    if (c0.scene === 'svc' && c0.sv) {                                  // (services) a YES / NO row, a list row, the message
      const hs = (v.dc && v.dc.hits) || [], inR = (r) => ev.x >= r.x && ev.y >= r.y && ev.x < r.x + r.w && ev.y < r.y + r.h;
      const hit = hs.find((r) => r.kind !== 'msg' && inR(r)) || hs.find((r) => r.kind === 'msg' && inR(r));
      if (!click) return { model: c0, effects: [] };
      const c = clone(c0); FX = []; svApply(c, svPointer(c.sv, c.run, hit || null, svCtx(c))); return { model: c, effects: FX };
    }
    if (c0.scene === 'wkd' && c0.wk) {                                  // (weekday) a day row, the message
      const hs = (v.dc && v.dc.hits) || [], inR = (r) => ev.x >= r.x && ev.y >= r.y && ev.x < r.x + r.w && ev.y < r.y + r.h;
      const hit = hs.find((r) => r.kind !== 'msg' && inR(r)) || hs.find((r) => r.kind === 'msg' && inR(r));
      if (!click) return { model: c0, effects: [] };
      const c = clone(c0); FX = []; wkApply(c, wkPointer(c.wk, c.run, hit || null, wkCtx(c))); return { model: c, effects: FX };
    }
    if (c0.scene === 'tcard') { if (!click) return { model: c0, effects: [] }; const c = clone(c0); FX = []; closeCard(c); return { model: c, effects: FX }; }   // (card) a tap closes it
    if (c0.scene === 'dex' && c0.dexUi) {                               // (dex) a list row, an order, the picture (its cry), INFO / AREA, BACK
      const hit = ((v.dex && v.dex.hits) || []).find((r) => ev.x >= r.x && ev.y >= r.y && ev.x < r.x + r.w && ev.y < r.y + r.h);
      if (!click || !hit) return { model: c0, effects: [] };
      const c = clone(c0); FX = []; dexApply(c, dexPointer(c.dexUi, hit, dexCtx(c))); return { model: c, effects: FX };
    }
    if (c0.scene === 'story' || c0.scene === 'gain' || c0.scene === 'center' || c0.scene === 'loot') return click ? press(c0, 'a') : { model: c0, effects: [] };
    if (c0.scene === 'lost' && c0.lost && (c0.lost.page | 0) < lostPages(c0).length) return click ? press(c0, 'a') : { model: c0, effects: [] };
    if (c0.scene === 'world' && (c0.wmsg || c0.walk)) return click ? press(c0, 'a') : { model: c0, effects: [] };
    if (c0.scene === 'profile' && (c0.prof.msg || c0.prof.busy)) return click ? press(c0, 'a') : { model: c0, effects: [] };
    if (c0.scene === 'mart' && c0.shop.st.mode === 'msg') return click ? press(c0, 'a') : { model: c0, effects: [] };     // [mart] a ROM line: a tap reads on
    if (c0.scene === 'bag' && c0.bagUi && (c0.bagUi.say || (c0.bagUi.mode === 'tmAsk' && c0.bagUi.tphase === 'pages'))) return click ? press(c0, 'a') : { model: c0, effects: [] };       // [mart] a field item's ROM line
    if ((c0.scene === 'learn' && c0.learn && c0.learn.phase !== 'pick' && c0.learn.phase !== 'yn') || (c0.scene === 'remind' && c0.remind && c0.remind.note)) return click ? press(c0, 'a') : { model: c0, effects: [] };   // [t5] a ROM line: a tap reads on
    if ((c0.scene === 'title' && c0.note) || c0.scene === 'away') return click ? press(c0, 'a') : { model: c0, effects: [] };
    const under = (v.hits || []).filter((r) => ev.x >= r.x && ev.y >= r.y && ev.x < r.x + r.w && ev.y < r.y + r.h);
    // a node's tap area reaches 4 px past its box, so neighbours overlap: the first row hit wins, else the node whose box centre is nearest the tap
    // (a tap inside a node's own box goes to the smallest such box first, so a dungeon pin on top of a route stays tappable)
    const inBox = (r) => { const b = NODES[r.i].box; return ev.x >= b.x && ev.y >= b.y && ev.x < b.x + b.w && ev.y < b.y + b.h; };
    const own = under.filter((r) => r.kind === 'node' && inBox(r)), area = (r) => NODES[r.i].box.w * NODES[r.i].box.h;
    const d2 = (r) => (r.kind === 'node' ? (ev.x - NODES[r.i].cx) ** 2 + (ev.y - NODES[r.i].cy) ** 2 : -1);
    const rowHit = under.find((r) => r.kind !== 'node');
    const hit = rowHit || (own.length ? own.reduce((a, b) => (area(b) < area(a) || (area(b) === area(a) && d2(b) < d2(a)) ? b : a)) : under.length ? under.reduce((a, b) => (d2(b) < d2(a) ? b : a)) : undefined);
    if (!hit) {
      if (click && ((c0.scene === 'world' && c0.wmenu) || c0.scene === 'member' || (c0.scene === 'party' && c0.party.menu))) return press(c0, 'b');     // a tap off the menu / the card closes it
      return { model: c0, effects: [] };
    }
    const c = clone(c0);
    if (c.ask) { if (hit.kind !== 'ask') return { model: c0, effects: [] }; c.ask.cur = hit.i; }
    else if (c.scene === 'starter' && c.confirm) { if (hit.kind !== 'yn') return { model: c0, effects: [] }; c.confirm.cur = hit.i; }
    else if (c.scene === 'options') c.opt = hit.i;
    else if (c.scene === 'box') c.box.cur = hit.i;
    else if (c.scene === 'recruit') c.recruit.cursor = hit.i;
    else if (c.scene === 'learn') {                                                                                       // [t5]
      if (c.learn.phase === 'yn') { if (hit.kind !== 'ask') return { model: c0, effects: [] }; c.learn.yn = hit.i; }
      // [t5-fix] a first tap on another move only moves the cursor to it; a tap on the one under the cursor picks it (a forget is never one stray tap)
      else if (hit.i !== c.learn.cur) { c.learn.cur = hit.i; return { model: c, effects: [] }; }
    }
    else if (c.scene === 'remind') {                                                                                      // [t5]
      if (c.remind.mode === 'member') c.remind.mcur = hit.i;
      else if (hit.i !== c.remind.cur) { c.remind.cur = hit.i; return { model: c, effects: [] }; }   // [t5-fix] the same: a first tap selects
    }
    else if (c.scene === 'caught') { if (hit.kind !== 'yn') return { model: c0, effects: [] }; c.caughtUi.cur = hit.i; }   // [catch]
    else if (c.scene === 'pc') { if (c.pcUi.ask) { if (hit.kind !== 'yn') return { model: c0, effects: [] }; c.pcUi.ask.cur = hit.i; } else if (hit.kind === 'yn') return { model: c0, effects: [] }; else c.pcUi.cur = hit.i; }   // [catch] [catch-fix] the move's YES / NO
    else if (c.scene === 'lost') c.lost.cur = hit.i;
    else if (c.scene === 'world') { if (hit.kind === 'row') c.wmenu.cursor = hit.i; else if (hit.kind === 'node') { if (c.wmenu) return click ? press(c0, 'b') : { model: c0, effects: [] }; c.wsel = hit.i; } }
    else if (c.scene === 'party') { if (c.party.menu) { if (hit.kind !== 'ask') return { model: c0, effects: [] }; c.party.menu.cur = hit.i; } else if (hit.kind === 'ask') return { model: c0, effects: [] }; else c.party.cur = hit.i; }   // [party] the member's menu rows
    else if (c.scene === 'profile') { c.prof.row = hit.i; if (click && hit.arrow) return press(c, hit.arrow); }
    else if (c.scene === 'member') {
      if (hit.kind === 'tab') return click ? press(c0, 'right') : { model: c0, effects: [] };          // the page tab: the other page
      if (hit.kind === 'mv') { if (click && hit.i === c.member.mv && (c.member.page | 0) === 1) return press(c, 'a'); c.member.mv = hit.i; return { model: c, effects: [] }; }   // a move row: its description; [party] a tap on the shown one picks it up / puts it there
      if (hit.i === 1) return click ? press(c, 'x') : { model: c, effects: [] };                     // [track-b:support] the SUPPORT chip; i 0: the SWAP chip
    }
    else if (c.scene === 'promote') c.promo.cur = hit.i;          // [track-b:promote] the branch choice
    else if (c.scene === 'bag') {
      const B = c.bagUi;
      if (hit.kind === 'pocket') return click ? press(c0, hit.i < 0 ? 'left' : 'right') : { model: c0, effects: [] };   // [bag] a half of the pocket's header
      if (B.mode === 'menu' || B.mode === 'sort' || B.mode === 'tossAsk') { if (hit.kind !== 'ask') return { model: c0, effects: [] }; if (B.mode === 'menu') B.acur = hit.i; else if (B.mode === 'sort') B.scur = hit.i; else B.yn = hit.i; }   // [bag] the item menu, the sort menu, NO / YES
      else if (B.mode === 'qty') { if (hit.kind !== 'bqty' || !click) return { model: c0, effects: [] }; return press(c, hit.i < 0 ? 'down' : hit.i > 0 ? 'up' : 'a'); }   // [bag] TOSS: the mart's quantity thirds
      else if (B.mode === 'move') { if (hit.kind !== undefined) return { model: c0, effects: [] }; B.cur = hit.i; }   // [bag] MOVE: a tap puts it there
      else if (c.bagUi.mode === 'tmAsk') { if (hit.kind !== 'ask') return { model: c0, effects: [] }; c.bagUi.yn = hit.i; }   // [tm] NO / YES
      else if (c.bagUi.mode === 'tmMember' && hit.i !== c.bagUi.mcur) { c.bagUi.mcur = hit.i; return { model: c, effects: [] }; }   // [tm] a first tap selects (a TM is never spent by one stray tap)
      else if (c.bagUi.mode === 'list') c.bagUi.cur = hit.i; else c.bagUi.mcur = hit.i;
    }
    else if (c.scene === 'fmode' && hit.i !== c.cur) { c.cur = hit.i; return { model: c, effects: [] }; }   // [fix:fmode] a first tap on the other mode shows its rule in the message box; a tap on the shown one picks it
    else if (c.scene === 'mart') {                                                                  // [mart] the shop's menu, list, YES / NO, quantity
      const S = c.shop.st;
      if (hit.kind === 'mmenu') S.menu = hit.i; else if (hit.kind === 'mlist') S.cur = hit.i; else if (hit.kind === 'myn') S.yes = hit.i;
      else if (hit.kind === 'mqty') { if (!click) return { model: c, effects: [] }; return press(c, hit.i < 0 ? 'down' : hit.i > 0 ? 'up' : 'a'); }
    }
    else c.cur = hit.i;
    if (!click) return { model: c, effects: c.scene === 'zone' && LIST()[c.cur] && !LIST()[c.cur].ready ? [{ type: 'zoneList' }] : [] };
    return press(c, 'a');
  }

  /** THE PLAY TIME (F155): every frame of a run outside the title counts (the TRAINER card's / CONTINUE's TIME). */
  const counts = (c) => !!c.run && !['title', 'options', 'zone', 'fmode', 'starter', 'away'].includes(c.scene);
  function tick(c0, held = null) {                                   // [genre:campaign] held: the keys down this frame, for the battle (model.js tick)
    if (c0.scene === 'battle' || c0.scene === 'quick') { const c = clone(c0); c.tick = (c.tick + 1) >>> 0; if (counts(c)) c.run.time = Math.min(0x7fffffff, (c.run.time | 0) + 1); return inner(c, [], (T, m) => T.tick(m, held)); }
    const c = clone(c0), fx = []; c.tick = (c.tick + 1) >>> 0; FX = fx;
    if (counts(c)) c.run.time = Math.min(0x7fffffff, (c.run.time | 0) + 1);
    if ((c.scene === 'ow' || c.scene === 'card') && SM()) { SM().tick(c, held, storyApi(c), fx); fameCheck(c, fx); }
    // [track-b] begin -- the evolution scene runs on ticks; the map peek's cursor pulses
    if (c.scene === 'promote' && c.promo && c.promo.phase === 'anim') { c.promo.t++; if (c.promo.t >= EVO_END) promoApply(c, fx); }
    if (c.scene === 'prepmap' && c.inner) { const g = innerGame(c); if (g) c.inner = g.tactics.tick(c.inner).model; }
    // [track-b] end
    if (c.scene === 'gain') gainTick(c);                               // (tfix-4) the EXP bars fill
    if (c.scene === 'world' && c.walk) {
      c.walk.t++;
      if (c.walk.t >= WALK_T) { c.walk.t = 0; c.walk.seg++; if (c.walk.seg >= c.walk.path.length - 1) arrive(c, fx); }
    }
    return { model: c, effects: fx };
  }

  /** F90: the ROM's white-out lines for this player (romlines.js), as pages; [] when the ROM line cannot be read */
  function lostPages(c) {
    const L = host.lines, who = (c.me && c.me.name) || word('playerDefault');
    const t = L && L.whiteout ? L.whiteout(who) : null;
    return t ? pagesOf(t) : [];
  }
  /* ---- the view ---- */
  function memberView(m, extra = {}) { return { species: m.species, name: m.nick || name(m.species) /* [catch] a nickname */, level: m.level, ...extra }; }
  function hpOf(m) { const max = STATS(m).maxHp; return { hp: Number.isInteger(m.hp) ? Math.min(m.hp, max) : max, max }; }
  function gridHits(n, cursorExtra) {
    const G = CGEOM.grid, hits = [];
    for (let i = 0; i < n; i++) hits.push({ i, x: G.x + (i % G.cols) * (G.w + 4), y: G.y + ((i / G.cols) | 0) * G.pitch, w: G.w, h: G.h });
    if (cursorExtra) hits.push({ i: n, ...CGEOM.chip });
    return hits;
  }
  /** Where the marker stands now: on its node, or along the road it is walking (pixels of the region map), and the way it faces. */
  function markerOf(c) {
    const at = NODES[here(c)];
    if (!c.walk) return { x: at.cx, y: at.cy, dir: 'down', step: 0 };
    const a = NODES[c.walk.path[c.walk.seg]], b = NODES[c.walk.path[Math.min(c.walk.seg + 1, c.walk.path.length - 1)]], t = c.walk.t / WALK_T;
    const dx = b.cx - a.cx, dy = b.cy - a.cy;
    const dir = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
    return { x: Math.round(a.cx + dx * t), y: Math.round(a.cy + dy * t), dir, step: [1, 0, 2, 0][(c.tick >> 3) & 3] };
  }
  const uniqT = (sp) => [...new Set((pack.species[sp] && pack.species[sp].types) || [])];
  const statWords = () => ['atk', 'def', 'spa', 'spd', 'spe'].map((k) => ({ key: k, label: host.msg('stat.' + k, {}) }));
  /** A member (or a candidate: species + level) as the summary and RECRUIT show it: types, stats, moves; the ROM's ability, nature and EXP. */
  function summaryCard(m) {
    const st = STATS(m), sp = pack.species[m.species], h = hpOf(m);
    // [t5] the member's own ability slot and nature (progress.js rollMember); a member without them: slot 0, nature 0 (the site's record rule)
    const aSlot = Number.isInteger(m.abilitySlot) ? m.abilitySlot : Number.isInteger(m.ability) ? m.ability : 0;
    const abId = sp && sp.abilities ? (sp.abilities[aSlot] || sp.abilities[0]) : 0;
    const ab = abId && pack.abilities ? pack.abilities[abId] : null;
    const nat = pack.natures && pack.natures[Number.isInteger(m.nature) ? m.nature : 0] ? pack.natures[Number.isInteger(m.nature) ? m.nature : 0] : null;
    const nextAt = m.level < 100 ? expAt(pack, m.species, m.level + 1) : 0;
    return {
      species: m.species, name: name(m.species), level: m.level, hp: h.hp, maxHp: h.max, types: uniqT(m.species), st: m.st > 0 ? m.st | 0 : 0 /* [t5-fix] a carried status */,
      held: m.held ? { id: m.held, name: host.items ? host.items.info(m.held).name : String(m.held) } : null,
      ability: ab ? { name: ab.name, desc: String(ab.short || '').replace(/\n/g, ' ') } : null, nature: nat ? nat.name : '',
      exp: m.exp | 0, toNext: m.level < 100 ? Math.max(0, nextAt - (m.exp | 0)) : 0,
      stats: statWords().map((s) => ({ ...s, value: st.stats[s.key] })),
      // [t5-fix] the PP the member carries ('carry': its own pp, same length as its own moves), not the full PP of the stats cache
      moves: st.moves.map((mv, k) => { const md = pack.moves[mv.id], pp = Array.isArray(m.pp) && Array.isArray(m.moves) && m.pp.length === st.moves.length ? Math.max(0, Math.min(mv.maxPp, m.pp[k] | 0)) : mv.pp; return { id: mv.id, name: md.label || md.name, type: md.type, cat: md.category | 0, pp, maxPp: mv.maxPp, power: md.power | 0, acc: md.accuracy | 0 }; }),
    };
  }
  const askView = (c, v) => {
    const A = c.ask, g = CGEOM.ask;
    v.ask = { lines: A.lines.slice(), menu: { rows: [{ id: 'no', label: word('no') }, { id: 'yes', label: word('yes') }], cursor: A.cur, ...g } };
    v.hits = [0, 1].map((i) => ({ kind: 'ask', i, x: g.x, y: g.y + i * g.pitch, w: g.w, h: g.pitch }));
    return v;
  };
  function view(c) {
    use(c);
    const v = view0(c);
    if (c.ask) askView(c, v);
    return v;
  }
  function view0(c) {
    const v = { scene: c.scene, tick: c.tick, region: RID };
    switch (c.scene) {
      case 'title': {
        const rows = titleRows(c), g = titleGeom(rows.length), cur = rows[c.cur] ? rows[c.cur].id : '';
        v.title = { text: word('title'), sub: word('story'), version: versionLabel(), menu: { rows, cursor: c.cur, ...g } };
        // CONTINUE's summary (F155): the run you would continue, beside the menu; on the held run's row, that run
        if (cur === 'continue' && c.saved) v.title.summary = { ...summaryOf(c.saved.run, c.saved.run.region || ORD()[0]), ...CGEOM.summary };
        else if (cur === 'held' && c.held && c.held.run) v.title.summary = { ...summaryOf(c.held.run, c.held.region), ...CGEOM.summary };
        if (v.title.summary && !v.title.summary.zone) delete v.title.summary;
        v.hits = rows.map((_, i) => ({ i, x: g.x, y: g.y + i * g.pitch, w: g.w, h: g.pitch }));
        if (c.note) { v.msg = c.note.slice(); v.hits = []; }
        return v;
      }
      case 'options': {
        // [options] at most OPT_SHOWN rows at the title's own pitch; the window scrolls with the cursor (the ROM's arrow glyphs say there is more)
        const rows = optionRows(c), shown = Math.min(rows.length, OPT_SHOWN), g = titleGeom(shown), top = Math.max(0, Math.min(rows.length - shown, c.opt - shown + 2));
        v.title = { text: word('title'), sub: word('options'), menu: { rows, cursor: c.opt, top, shown, ...g } };
        if (c.guide) { const gd = guideOf(rows[c.opt]); if (gd) v.title.guide = gd; }   // [optguide] the guide box over the menu
        else if (guideOf(rows[c.opt])) v.title.guideHint = word('guideHint');            // [optguide] the ROM's "SELECT Help" in the corner
        v.hits = rows.slice(top, top + shown).map((_, j) => ({ i: top + j, x: g.x, y: g.y + j * g.pitch, w: g.w, h: g.pitch }));
        return v;
      }
      case 'away': {                                       // (F96) another tab of the game took over: this one stops writing until A plays here again
        v.msg = [word('otherTab'), word('playHere')];
        return v;
      }
      case 'zone': {
        const Z = CGEOM.zone;
        v.header = word('chooseZone');
        const L = LIST(), cur = Math.min(c.cur, L.length - 1);
        // a zone still waiting for its ROM: CHOOSE TO LOAD until its download starts (highlighting the row starts it), then LOADING n% (F37 / F105)
        const waiting = (z) => (Number.isInteger(z.pct) ? word('zonePct', { n: z.pct }) : word('zoneTap'));
        v.zones = L.map((z, i) => { const rg = z.ready ? REG[z.id].region : null; return { id: z.id, ready: z.ready, label: word(ZONE_WORD[z.id] || 'zone'), sub: rg ? rg.nodes[rg.start].name : waiting(z), y: Z.y + i * Z.pitch, on: i === cur }; });
        v.zoneGeom = Z;
        v.preview = L[cur] && L[cur].ready ? L[cur].id : null;
        v.loading = L[cur] && !L[cur].ready ? waiting(L[cur]) : word('zoneLoading');
        v.hits = v.zones.map((z, i) => ({ i, x: Z.x, y: z.y, w: Z.w, h: Z.pitch }));
        return v;
      }
      // [trackA:fainting] begin
      case 'fmode': {
        const F = CGEOM.fmode, cur = Math.max(0, Math.min(FAINT_MODES.length - 1, c.cur));
        v.header = word('fmHeader');
        v.fmodes = FAINT_MODES.map((id, i) => ({ id, label: word(id === 'classic' ? 'fmClassic' : 'fmCasual'), x: F.x, y: F.y + i * F.pitch, w: F.w, h: F.pitch - 6, on: i === cur }));
        v.msg = FAINT_MODES[cur] === 'classic' ? [word('fmClassicHint1'), word('fmClassicHint2')] : [word('fmCasualHint1'), word('fmCasualHint2')];
        v.hits = v.fmodes.map((r, i) => ({ i, x: r.x, y: r.y, w: r.w, h: r.h }));
        return v;
      }
      // [trackA:fainting] end
      case 'starter': {
        const S = CGEOM.starter;
        v.header = word('choose');
        v.starters = story.starters.map((s, i) => ({ species: s.species, name: name(s.species), level: s.level, lv: '{LV}' + s.level, types: uniqT(s.species), x: S.xs[i], y: S.y, w: S.w, h: S.h, on: i === c.cur }));
        v.hits = v.starters.map((s, i) => ({ i, x: s.x - 6, y: s.y - 6, w: s.w + 12, h: s.h + S.nameH + 16 }));
        if (c.confirm) {
          const Y = CGEOM.yesNo;
          v.msg = [word('thisOne'), name(story.starters[c.cur].species)];
          v.menu = { rows: [{ id: 'yes', label: word('yes') }, { id: 'no', label: word('no') }], cursor: c.confirm.cur, ...Y };
          v.hits = [0, 1].map((i) => ({ kind: 'yn', i, x: Y.x, y: Y.y + i * Y.pitch, w: Y.w, h: Y.pitch }));
        }
        return v;
      }
      case 'world': return worldView(c, v);
      case 'profile': {
        const P = c.prof, d = P.draft, G = CGEOM.prof, L = host.looks;
        const run = c.run || (c.saved && c.saved.run) || null;
        v.header = word('trainer');
        v.draft = clone(d);
        v.rows = PROF_ROWS.map((id) => {
          const label = word({ paint: 'colours', front: 'figure' }[id] || id);
          if (id === 'name') return { id, label, value: d.name || word('none') };
          if (id === 'save' || id === 'back') return { id, label, value: '' };
          const p = placeOf(id, d, L);
          return { id, label, value: word('count', { a: p.i, b: p.n }), arrows: p.n > 1 };
        });
        v.menu = { rows: v.rows, cursor: P.row, ...G };
        v.stats = [word('storyCount', { a: run ? Math.min(run.cleared, N) : 0, b: N }), word('badgeCount', { n: badgesFor(run) }), word('wonLost', { a: c.mestats.won, b: c.mestats.lost })];   // [t5] (F19 / F59) + BADGES
        v.me = c.me ? { id: c.me.id, name: c.me.name } : null;
        v.busy = !!P.busy;
        if (P.msg) v.msg = P.msg.slice();
        v.hits = [];
        v.rows.forEach((r, i) => {
          const y = G.y + i * G.pitch;
          if (r.arrows) v.hits.push({ i, arrow: 'left', x: G.x + 40, y, w: 28, h: G.pitch }, { i, arrow: 'right', x: G.x + G.w - 28, y, w: 28, h: G.pitch });
          v.hits.push({ i, x: G.x, y, w: G.w, h: G.pitch });
        });
        return v;
      }
      case 'center': {
        v.center = NODES[here(c)].center;
        v.header = NODES[here(c)].name;
        v.msg = [word('healed')];
        v.roster = c.run.roster.map((m) => memberView(m));
        return v;
      }
      case 'party': {
        // ONE SELECTION RULE (F30): the cursor's panel is the only highlighted one; a member picked for SWAP is marked with a word, and the header asks
        const itemAt = c.party.item >= 0 ? c.party.item : -1, holdAt = c.party.hold >= 0 ? c.party.hold : itemAt;   // [party-more] MOVE holds a member too
        v.header = holdAt >= 0 ? word('moveWhere') : word('party');
        v.cells = c.run.roster.map((m, i) => { const h = hpOf(m); return memberView(m, { exp: word('hpOf', { a: h.hp, b: h.max }), held: m.held | 0, ...(m.st > 0 ? { st: m.st | 0 } /* [t5-fix] a carried status */ : {}), ...(i === c.party.hold ? { tag: word('swap') } : {}) }); });
        v.chip = { label: word('back'), ...CGEOM.chip };
        v.cursor = c.party.cur; v.grid = CGEOM.grid; v.hold = c.party.hold;
        v.hits = gridHits(v.cells.length, true);
        // [party-rom] SoulGold's own party screen (party_rom.js): the six ROM slots in reading order, the ROM's CANCEL, its prompt at the bottom left
        const custom = c.pstyle === 'custom';
        v.partyRom = { style: PARTY_STYLE_IDS.includes(c.pstyle) ? c.pstyle : 'hgss' /* [party-styles] */, open: c.party && Number.isInteger(c.party.t0) ? (c.tick | 0) - c.party.t0 : -1 /* [party-fade] frames since the screen was built */, t: iconClock(c.party, c.tick | 0), curT: iconClock(c.party, c.party && c.party.mv && (c.tick | 0) < c.party.mv.at ? c.party.mv.prevAt | 0 : (c.party && c.party.curAt) | 0) /* [party-icons] */, lag: c.party && c.party.mv && (c.tick | 0) < c.party.mv.at ? c.party.mv.prev : -1 /* [party-motion] the press's own frame: the cursor's icon and the panel still the member left */, motion: c.party ? customMotion(c.party, c.tick | 0) : null /* [party-motion] */, ...(custom ? { rows: CUSTOM_ROWS.slice(0, 6), kind: c.run.roster.map((m) => name(m.species)),
            heldName: c.run.roster.map((m) => (m.held && host.items && host.items.info(m.held) ? host.items.info(m.held).name : null)) } : {}) /* [party-custom] the list beside the highlighted member */, hold: holdAt, ...(itemAt >= 0 ? { moving: c.run.roster[itemAt].held | 0 } : {}) /* [party-more] the item riding with the cursor */, slots: PARTY_SLOTS.slice(0, 6), cancel: { ...PARTY_CANCEL, label: partySay('menuCancel') || word('back') },
          line: holdAt >= 0 ? partySay('moveWhere') || word('moveWhere') : c.party.share ? partySay('useOnWhich') || word('party') : partySay('chooseMon') || word('party'),
          hp: c.run.roster.map((m) => { const h = hpOf(m); return h.max > 0 ? h.hp / h.max : 0; }), hpN: c.run.roster.map((m) => { const h = hpOf(m); return [h.hp, h.max]; }), gender: c.run.roster.map((m) => m.gender || '-'), fainted: c.run.roster.map((m) => hpOf(m).hp <= 0) };
        if (c.run.roster.length <= 6) v.hits = custom ? v.cells.map((_, i) => ({ i, ...CUSTOM_ROWS[i] })) : v.cells.map((_, i) => ({ i, ...PARTY_SLOTS[i] })).concat([{ i: v.cells.length, ...PARTY_CANCEL }]);
        const P = c.party;                                                             // [party] the member's menu over the message box; a ROM line read
        if (P.say) { v.msg = P.say.slice(); v.hits = []; }
        else if (P.share) v.msg = sayLines(partySay('useOnWhich'), 'party');   // [field] the member to heal
        else if (P.menu) {
          const acts = partyActs(c, P.menu.kind);
          // [party-custom] the Custom screen's menu: no prompt; a window at the bottom right (content right edge 232, bottom 152), 16 px a row,
          // 10 tiles wide (the member's menu) or 6 (the item's), the cursor at its edge and the words 8 px into it (the running game's screen); the item
          // menu clears the panel's held-item words under it, as the game does
          const g = custom ? { x: 232 - (P.menu.kind === 'item' ? 48 : 80), w: P.menu.kind === 'item' ? 48 : 80, pitch: 16, y: 152 - acts.length * 16, textDx: 8, curDx: 0, exact: true }
            : { ...CGEOM.partyMenu, y: CGEOM.partyMenu.bottom - acts.length * CGEOM.partyMenu.pitch };
          const lines = custom ? [] : P.menu.kind === 'item' ? sayLines(partySay('itemDo'), 'item') : sayLines(partySay('partyDo'), 'party');
          if (custom && P.menu.kind === 'item') v.partyRom.panelOff = true;
          v.ask = { lines, ...(custom ? { noBox: true } : {}), menu: { rows: acts.map((k, i) => ({ id: String(i), label: partyLabel(k) })), cursor: P.menu.cur | 0, ...g } };
          v.hits = acts.map((_, i) => ({ kind: 'ask', i, x: g.x, y: g.y + i * g.pitch, w: g.w, h: g.pitch }));
        }
        return v;
      }
      case 'member': {
        const m = c.run.roster[c.member.i], M = c.member, page = M.page | 0, card = summaryCard(m);
        v.header = word(page === 0 ? 'pageInfo' : 'pageMoves');
        v.page = page;
        v.member = { ...card, hpLabel: word('hp'),
          labels: { type: word('typeLabel'), item: word('item'), ability: word('ability'), nature: word('nature'), exp: word('expPoints'), next: word('toNext'), pow: word('power'), acc: word('accuracy'), none: word('none') } };
        v.tab = { label: word(page === 0 ? 'pageMoves' : 'pageInfo'), ...CGEOM.card.tabs };
        if (page === 1) {
          const mv = card.moves[Math.min(M.mv | 0, card.moves.length - 1)];
          v.mv = Math.min(M.mv | 0, card.moves.length - 1);
          v.msg = mv ? descLines(pack.moves[mv.id].desc) : [];
          if (M.swap >= 0) { v.swapMv = M.swap; v.msg = sayLines(partySay('moveWhere'), 'moveWhere'); }   // [party] a move picked up: "Move to where?"
          const g = CGEOM.card.moves;
          v.hits = card.moves.map((_, i) => ({ kind: 'mv', i, x: g.x, y: g.y + i * g.pitch, w: g.w, h: g.pitch })).concat([{ kind: 'tab', i: 0, ...CGEOM.card.tabs }]);
        } else {
          v.chip = { label: word('swap'), ...CGEOM.swap };
          v.hits = [{ i: 0, ...CGEOM.swap }, { kind: 'tab', i: 0, ...CGEOM.card.tabs }];
        }
        // [track-b:support] the SUPPORT chip, and the member's supports page (X): every partner with points, its rank and the points to the next
        v.supChip = { label: word('support'), ...CGEOM.supChip };
        v.hits.push({ i: 1, ...CGEOM.supChip });
        if (c.member.sup) {
          const sup = c.run.sup || {}, me = c.member.i, top = SUPPORT.ranks[SUPPORT.ranks.length - 1];
          const cells = [];
          c.run.roster.forEach((o, j) => {
            if (j === me) return;
            const pts = sup[pairKey(me, j)] | 0;
            if (!pts) return;
            const r = rankOf(pts), nx = r + 1 < SUPPORT.ranks.length ? SUPPORT.ranks[r + 1] : top;
            cells.push({ species: o.species, name: name(o.species), level: o.level, exp: word('supPts', { a: pts, b: nx }), mark: r ? word(RANK_WORD[r]) : '' });
          });
          v.supPage = { header: word('supports'), name: name(m.species), cells, grid: CGEOM.grid, empty: cells.length ? null : [word('noSupports')] };
          v.hits = [{ i: 1, ...CGEOM.chip }];
          v.supPage.chip = { label: word('back'), ...CGEOM.chip };
        }
        return v;
      }
      // [track-b] begin
      case 'prepmap': {
        const g = innerGame(c), P = c.prep;
        v.inner = g.tactics.view(c.inner);
        delete v.inner.turnTag;
        v.header = c.pending && c.pending.kind === 'story' ? story.stages[c.pending.stage].name : c.pending && c.pending.kind === 'trainer' ? trainerTitle(c.pending.trainer) : word('wildBattle');
        v.chips = [{ id: 'fight', label: word('fight'), ...CGEOM.chip, on: false }, { id: 'back', label: word('back'), ...CGEOM.prepBack, on: false }];
        let held = -1;
        if (P.hold >= 0) {
          const u = c.inner.sim.units.find((x) => x.id === 'P' + P.hold);
          if (u && u.alive) { held = u.cell; v.hold = { cell: u.cell, x: (u.cell % c.inner.sim.terrain.w) * 16 - c.inner.cam.x, y: ((u.cell / c.inner.sim.terrain.w) | 0) * 16 - c.inner.cam.y }; }
        }
        v.formation = word('formation');
        // [uiclear] ONE placement system (place.js) for the formation map too: the FIGHT / BACK column and the title line join the battle's own boxes
        // (the unit window, the terrain window), none over another, none over the cursor or the unit a swap holds, see-through over any unit. The
        // swap's prompt (SWAP WITH?) is the title line's words while a unit is held: the 48-px message box covered the bottom rows, where the
        // deploy tiles are.
        prepPlace(v, held, P.hold >= 0 ? word('swapWith') : v.formation + ' ' + v.header);
        v.hits = v.chips.map((ch, i) => ({ kind: 'chip', i, x: ch.x, y: ch.y, w: ch.w, h: ch.h }));
        return v;
      }
      case 'promote': {
        const P = c.promo, e = P.q[0], m = c.run.roster[e.ri], L = host.evoLines || null;
        v.header = word('promotion');
        v.promo = { phase: P.phase, t: P.t, from: P.phase === 'done' ? P.from0 : m.species, to: P.pick ? P.pick.target : null, level: m.level };
        const fromName = name(v.promo.from);
        if (P.phase === 'choose') {
          v.header = word('chooseForm');
          v.cells = e.opts.map((o) => ({ species: o.target, name: name(o.target), level: m.level, on: true, exp: o.how === 'item' && kit ? kit.info(o.item).name : '' }));
          v.grid = CGEOM.grid; v.cursor = P.cur;
          v.chip = { label: word('cancel'), ...CGEOM.chip };
          v.hits = gridHits(v.cells.length, true);
          v.promo.show = e.opts[Math.min(P.cur, e.opts.length - 1)].target;
        }
        const line = (t) => (t ? pagesOf(t)[0] || [] : []);
        if (L) {
          if (P.phase === 'choose' || P.phase === 'anim') v.msg = line(L.evolving(fromName));
          else if (P.phase === 'done') v.msg = line(L.done(fromName, name(m.species)));
          else if (P.phase === 'stopped') v.msg = line(L.stopped(fromName));
        }
        return v;
      }
      case 'box': {
        const B = c.box, bx = c.run.box || [], pages = Math.max(1, Math.ceil(bx.length / BOX_PAGE));
        v.header = B.side === 'party' ? word('party') : word('boxPage', { a: B.page + 1, b: pages });
        v.count = B.side === 'party' ? word('count', { a: c.run.roster.length, b: MAX_ROSTER }) : word('count', { a: bx.length, b: MAX_BOX });
        v.cells = boxCells(c).map((m) => { const h = hpOf(m); return memberView(m, { exp: word('hpOf', { a: h.hp, b: h.max }), held: m.held | 0 }); });
        v.chip = { label: word(B.side === 'party' ? 'box' : 'party'), ...CGEOM.chip };
        v.cursor = B.cur; v.grid = CGEOM.grid;
        v.hits = gridHits(v.cells.length, true);
        v.msg = B.note ? [word(B.note)] : B.side === 'party' ? [word('depositHint')] : [word('withdrawHint'), word('releaseHint')];
        return v;
      }
      case 'bond': {
        v.header = word('supports');
        v.cells = c.bond.ups.map((u) => { const a = c.run.roster[u.a], b = c.run.roster[u.b]; return { species: a.species, name: name(a.species), level: a.level, exp: name(b.species), mark: word(RANK_WORD[u.rank]), partner: b.species }; });
        v.grid = CGEOM.grid; v.cursor = -1;
        v.chip = { label: word('next'), ...CGEOM.chip };
        return v;
      }
      // [track-b] end
      case 'deploy': {
        const p = c.pending;
        v.header = p.kind === 'wild' ? word('wildBattle') : p.kind === 'trainer' ? trainerTitle(p.trainer) : story.stages[p.stage].name;
        v.kind = p.kind;
        // a wild battle names what you are about to fight (F69 / F103): each wild Pokemon's ROM name and level
        if (p.kind === 'wild') v.foes = p.foes.map((f) => ({ species: f.species, name: name(f.species), level: f.level, lv: '{LV}' + f.level }));
        v.count = word('deploy', { a: c.deploy.length, b: Math.min(DEP(c), c.run.roster.length) });   // [deploy5]
        // IN / OUT are words (F30): the cursor's panel is the only highlight
        v.cells = c.run.roster.map((m, i) => { const on = c.deploy.indexOf(i) >= 0; return memberView(m, { tag: word(on ? 'deployIn' : 'deployOut'), out: !on, held: m.held | 0 /* [track-b:prep] */ }); });
        v.chip = { label: word('begin'), ...CGEOM.chip };
        v.cursor = c.cur; v.grid = CGEOM.grid;
        v.hits = gridHits(v.cells.length, true);
        // [track-b:prep] PREPARATIONS: MAP and ITEMS beside BEGIN (a story battle); the stage name moves to the MAP screen's header
        if (p.kind === 'story' || p.kind === 'trainer') {   // (ow-sight)
          const n = v.cells.length;
          v.prepChips = [{ id: 'map', label: word('prepMap'), ...CGEOM.prepMap, on: c.cur === n + 1 }, { id: 'items', label: word('prepItems'), ...CGEOM.prepItems, on: c.cur === n + 2 }];
          v.hits.push({ i: n + 1, ...CGEOM.prepMap }, { i: n + 2, ...CGEOM.prepItems });
        }
        return v;
      }
      case 'gain': {
        // F33: the header says the battle was WON (VICTORY), the stage's ROM name (or WILD BATTLE) and the turns it took beside it
        const Gn = c.gain, filling = Gn.phase === 'fill';
        if (!Gn.pages) Gn.pages = [];
        v.header = word('victory');
        if (Gn.turns) v.headRight = word('turn', { n: Gn.turns });
        v.cells = Gn.rows.map((r, i) => {
          const f = fillAt(r, filling ? Gn.t : 1e9), up = r.lv0 === undefined ? !!r.up : f.level > r.lv0;
          const sp = up && r.evolved && f.level >= r.level ? r.species : r.from === undefined ? r.species : r.from;
          return { species: sp, name: name(sp), level: f.level, exp: word('expGain', { n: r.exp }),
            mark: up || (!filling && r.levelled) ? word('lvUp') : '' /* [tr3-f:F89] the EXP screen only LEVELS: LV UP; an evolution is OFFERED on PROMOTION next */, bar: Math.max(0, Math.min(64, Math.floor((f.into * 64) / f.span))), on: !(Gn.phase === 'lv' && Gn.pages[Gn.page].row !== i) };
        });
        v.grid = CGEOM.gainGrid; v.cursor = -1; v.phase = Gn.phase;
        // [tr3-f:F89] NEXT reads EVOLVE when A leads to the PROMOTION offer
        v.chip = { label: c.promo && c.promo.q && c.promo.q.length ? word('canEvolve') : word('next'), ...CGEOM.chip };
        if (Gn.phase === 'lv') {
          const pg = Gn.pages[Gn.page], r = Gn.rows[pg.row], P = CGEOM.lvPanel;
          v.msg = pg.lines.slice();
          if (pg.kind === 'grew') v.lvPanel = { ...P, rows: [['hp', word('hp')], ...['atk', 'def', 'spa', 'spd', 'spe'].map((k) => [k, host.msg('stat.' + k, {})])].map(([k, label]) => ({ label, value: r.stats1[k] | 0, rise: (r.stats1[k] | 0) - (r.stats0[k] | 0) })) };
        }
        // [tr3-f:F141] begin -- the breakdown under the grid, every number labelled: per member, the foes it knocked out (KOs) and their EXP (KO EXP), the
        // foes it fought that another unit knocked out (ASSISTS) and its shares of them (ASSIST EXP)
        if (Gn.phase === 'split') { v.cells = []; v.grid = CGEOM.gainGrid; }   // [deploy5] the breakdown's own page: no grid
        if (c.gain.rows.some((r) => r.ko !== undefined) && (!splitPaged(c) || Gn.phase === 'split')) {
          const ex = (n) => (n > 0 ? word('expPlus', { n }) : '0');
          v.split = { head: [word('expKoN'), word('expKoExp'), word('expAssistN'), word('expAssistExp')],
            rows: c.gain.rows.map((r) => ({ name: name(r.species), cols: [String(r.koN | 0), ex(r.ko | 0), String(r.assistN | 0), ex(r.assist | 0)] })), ...(splitPaged(c) ? CGEOM.gainSplitPage : CGEOM.gainSplit) /* (tfix-4) under the EXP bars' grid */ };
        }
        // [tr3-f:F141] end
        return v;
      }
      case 'bag': return bagView(c, v);
      case 'learn': return learnView(c, v);     // [t5]
      case 'remind': return remindView(c, v);   // [t5]
      case 'tv': v.tv = tvView(c.tv, tvRomView(c)); return v;          // (teachy)
      case 'dex': v.dex = c.dexUi ? dexView(c.dexUi, dexCtx(c)) : null; v.zone = RID; return v;   // (dex)
      case 'tcard': v.tcard = c.run ? cardView(cardCtx(c)) : null; return v;   // (card)
      case 'pcb': v.pcb = c.pcb ? pcBoxView(c.pcb, c.run, pcbCtx(c)) : null; v.zone = RID; return v;   // (pc)
      case 'care': v.dc = c.dc ? dcView(c.dc, c.run, dcCtx(c)) : null; v.zone = RID; return v;   // (daycare)
      case 'wkd': v.dc = c.wk ? wkView(c.wk, c.run, wkCtx(c)) : null; v.zone = RID; return v;   // (weekday)
      case 'svc': v.dc = c.sv ? svView(c.sv, c.run, svCtx(c)) : null; v.zone = RID; return v;
      case 'hof': v.fame = c.fame ? fameView(c.fame, c.run, fameText(c)) : null; v.zone = RID; return v;   // (fame)   // (weekday) drawn as the DAY-CARE's talk
      // [catch] begin
      case 'caught': {
        const U = c.caughtUi, p = U.list[U.i];
        v.header = word('cCaught');
        v.cells = U.list.map((x, i) => ({ species: x.species, name: name(x.species), level: x.level, exp: x.to === 'box' ? word('cToBox') : x.to === 'party' ? word('cToParty') : '', on: i >= U.i }));
        v.grid = CGEOM.grid; v.cursor = U.i;
        v.msg = [word('cNickAsk'), p ? name(p.species) : ''];
        const Y = CGEOM.yesNo;
        v.menu = { rows: [{ id: 'yes', label: word('yes') }, { id: 'no', label: word('no') }], cursor: U.cur, ...Y };
        v.hits = [0, 1].map((i) => ({ kind: 'yn', i, x: Y.x, y: Y.y + i * Y.pitch, w: Y.w, h: Y.pitch }));
        return v;
      }
      case 'pc': return pcView(c, v);
      // [catch] end
      case 'mart': {                                                          // [mart] the shop (mart.js martView; mart_screen.js draws it)
        v.header = NODES[here(c)].name; v.mart = martView(c.shop.st, c.run, kit, shopText); v.room = SHOP.room(RID, c.shop.node);
        if (v.mart.msg) v.mart.msgLines = pagesOf(v.mart.msg)[0] || [];
        if (v.mart.qty) v.mart.qty.label = word('times', { n: v.mart.qty.n });
        if (v.mart.yesNo) v.mart.yesNo.labels = [word('yes'), word('no')];
        v.hits = martHits(v.mart);
        return v;
      }
      case 'loot': {
        v.header = word('obtained');
        v.cells = c.loot.items.map((it) => { const inf = kit.info(it.id); return { item: it.id, name: inf.name, exp: it.src === 'drop' ? word('dropped') : word('spoils') }; });
        v.grid = CGEOM.grid; v.cursor = -1;
        v.chip = { label: word('next'), ...CGEOM.chip };
        return v;
      }
      case 'recruit': {
        v.header = word('recruit');
        v.cells = c.recruit.options.map((o) => ({ species: o.species, name: name(o.species), level: o.level }));
        v.chip = { label: word('skip'), ...CGEOM.chip };
        v.cursor = c.recruit.cursor; v.grid = CGEOM.grid;
        v.hits = gridHits(v.cells.length, true);
        // the candidate under the cursor (F42): its types, stats and moves, under the grid; a full party: it goes to the BOX
        const o = c.recruit.options[c.recruit.cursor], G = CGEOM.grid, D = CGEOM.detail;
        const y = G.y + Math.ceil(v.cells.length / G.cols) * G.pitch + 4;
        if (o && y + D.h <= 160) { const card = summaryCard(newMember(pack, o.species, o.level)); v.detail = { ...D, y, types: card.types, stats: card.stats, hp: card.maxHp, hpLabel: word('hp'), moves: card.moves.map((mv) => mv.name) }; }
        if (c.run.roster.length >= MAX_ROSTER) v.full = [word('partyFull'), word('toBox')];
        return v;
      }
      case 'story': {
        const g = innerGame(c);
        if (g && c.inner) v.inner = g.tactics.view(c.inner);
        if (v.inner) { delete v.inner.result; delete v.inner.turnTag; v.inner.cursor = null; }
        v.msg = c.pages.lines[c.pages.i].slice();
        v.msgOpts = { more: true, tick: v.tick | 0, who: (c.pages.who && c.pages.who[c.pages.i]) || null };   // (C2) the plate + the ROM arrow (A turns the page)
        return v;
      }
      case 'lost': {
        const g = innerGame(c);
        v.inner = g.tactics.view(c.inner);
        delete v.inner.result; delete v.inner.turnTag;
        v.fade = 16;                                                       // the map is gone to black behind the white-out (BLDY 16)
        const wp = lostPages(c), pg = c.lost.page | 0;
        if (pg < wp.length) { v.msg = wp[pg].slice(); return v; }
        // F34: the loss line wraps to the width left of the RETRY / BACK window (its ring included), so nothing runs under it
        const Y = CGEOM.yesNo, MX = 170, wrapPx = MX - 6 - 4 - 8;
        v.msg = pagesOf(host.msg('result.lose', { foeName: g.env.foeName }), wrapPx)[0] || [];
        v.msgW = wrapPx;
        // F80: what beat you: the stage, the turn it ended on, the foes still standing
        const b = c.battle;
        v.summary = { ...CGEOM.lostSum, lines: [b && b.kind === 'wild' ? word('wildBattle') : b && b.kind === 'trainer' ? trainerTitle(b.trainer) : b && story.stages[b.stage] ? story.stages[b.stage].name : word('story'), [word('turn', { n: c.lost.turn | 0 }), word('foesLeft', { n: c.lost.left | 0 })]] };
        v.menu = { rows: [{ id: 'retry', label: word('retry') }, { id: 'back', label: word('back') }], cursor: c.lost.cur, ...Y, x: MX, w: 56 };
        v.hits = [0, 1].map((i) => ({ i, x: MX, y: Y.y + i * Y.pitch, w: 56, h: Y.pitch }));
        return v;
      }
      case 'battle': case 'quick': {
        v.inner = innerGame(c).tactics.view(c.inner);
        v.mode = v.inner.mode;
        // the battle intro: the player's own front figure beside the first PLAYER PHASE banner (the Arena trainer's card.front)
        if (c.scene === 'battle' && c.me && Number.isInteger(c.me.front) && v.inner.banner && v.inner.banner.side === 0 && c.inner.sim && c.inner.sim.turn === 1) v.intro = { front: c.me.front, name: c.me.name };
        return v;
      }
      case 'ow': case 'card': case 'chron': {
        // [v2] a chapter card that leads to the world map (the chapter is fought from its nodes, story_mode.js card(c, a, 'world')) is drawn over the
        // world map, as every other card is drawn over its overworld (it used to be drawn on a blank white picture)
        const bg = c.scene === 'card' && c.card && c.card.then === 'world' && !c.ow && c.run ? worldView(c, { ...v, scene: 'world', hits: [] }) : null;
        const vv = SM() ? SM().view(c, v, { word: wordOf, lines: (t) => pagesOf(t)[0] || [t] /* [ow-wild] */, hour: () => (Number.isInteger(c.hour) ? c.hour : new Date().getHours()) /* (daynight) */ }) : v;
        if (bg) { delete bg.hits; delete bg.menu; delete bg.msg; delete bg.next; delete bg.preview; delete bg.wildPrev; vv.worldBg = bg; }
        // [teach] a map with a ROM wild table: for OW_WILD_T frames after it is entered (the ROM's map-name popup's moment), while nothing runs, the box
        // of who lives here and how they are met. (integration) The view key is owWildBox -- v.owWild is the [ow-wild] encounter's intro. With
        // ENCOUNTERS on, the hint says where the ROM's wild encounters happen on this map (tall grass; anywhere in a dungeon); OFF, the world map.
        const o = c.ow;
        if (c.scene === 'ow' && o && c.run && vv.ow && !vv.ow.msg && !vv.ow.scene && !c.owMenu && !c.owNote && !c.owWild && !c.owFish && ((o.tick | 0) - (o.loadTick | 0)) < OW_WILD_T) {
          const n = NODES.find((q) => q.wild && q.field && q.wild.group === o.map.group && q.wild.num === o.map.num);
          if (n && isOpen(n, c.run.cleared)) {
            const wi = wildInfo(n), rows = Math.min(2, Math.ceil(wi.mons.length / 5));
            const hint = encOf(c) === 'off' ? word('owWildHint') : n.kind === 'dungeon' ? word('owWildHintCave') : word('owWildHintGrass');
            vv.owWildBox = { ...wi, mons: wi.mons.slice(0, 10), label: word('wild'), hint, ...CGEOM.owWild, h: 24 + 22 * rows, rows, t: (o.tick | 0) - (o.loadTick | 0) /* the icons bob on the map's own clock (the page's campaign tick also counted the title) */ };
          }
        }
        if (c.scene === 'ow') { const sl = uiSlideOf(c); if (sl) vv.uiSlide = sl; folView(c, vv); }   // [uianim] [follow]
        return vv;
      }
      default: return v;
    }
  }

  /** The world map's view fields (scene 'world'; [v2] also the backdrop of a card that leads to it) */
  function worldView(c, v) {
    const cl = c.run.cleared, at = here(c);
    const marks = SM() ? SM().marks(c) : new Set();
    v.nodes = NODES.map((n, i) => ({ id: n.id, kind: n.kind, box: n.box, cx: n.cx, cy: n.cy, open: isOpen(n, cl), next: pendingAt(region, i, cl) >= 0, here: i === at, ...(marks.has(n.id) ? { story: true } : {}), ...(n.pin ? { pin: true } : {}), ...(n.wild && n.field ? { wild: true } : {}) /* [teach] */ }));
    v.cursorNode = c.walk ? -1 : c.wsel;
    v.header = NODES[c.walk ? c.walk.path[c.walk.path.length - 1] : c.wsel].name;
    v.marker = { ...markerOf(c), species: c.run.roster[0].species };
    if (c.me && Number.isInteger(c.me.gfx)) v.marker.look = { gfx: c.me.gfx, paint: c.me.paint, hair: c.me.hair };
    v.walking = !!c.walk;
    v.hits = v.nodes.map((n, i) => ({ kind: 'node', i, x: n.box.x - 4, y: n.box.y - 4, w: n.box.w + 8, h: n.box.h + 8 })).filter((h) => v.nodes[h.i].open);
    // the objective (F38 / F63): NEXT: the place and the stage the story waits on
    // [teach] the map cursor no longer opens a WILD POKeMON box (the owner: "World map has terrible overlap of which wild pokemon are there, it
    // should show that after choosing wild pokemon on that stage"); who lives at a node is shown once its menu's WILD POKeMON row is chosen (v.wildPrev)
    if (!c.wmenu && !c.walk && cl < N) { const k = nodeOfStage(region, cl); v.next = { label: word('nextGoal'), place: NODES[k] ? NODES[k].name : '', title: stageTitle(cl), node: k }; }
    if (c.wmenu) {
      const rows = menuRows(c, at), g = CGEOM.wmenu, top = Math.max(0, Math.min(c.wmenu.top | 0, Math.max(0, rows.length - g.max))), shown = rows.slice(top, top + g.max);
      v.menu = { rows: shown, cursor: c.wmenu.cursor - top, top, total: rows.length, up: top > 0, down: top + g.max < rows.length, ...g };
      v.hits = shown.map((_, k) => ({ kind: 'row', i: top + k, x: g.x, y: g.y + k * g.pitch, w: g.w, h: g.pitch })).concat(v.hits);
      const r = rows[c.wmenu.cursor];
      if (r && r.id === 'stage') v.preview = { ...stagePreview(c, r.stage), ...CGEOM.wprev };
      if (r && r.id === 'wild') { const wi = wildInfo(NODES[at]), rows = Math.max(2, Math.min(3, Math.ceil(wi.mons.length / 3))); v.wildPrev = { ...wi, label: word('wildChance', { n: encounterChance(NODES[at].wild.rate) }), hint: word('wildHint'), ...CGEOM.wildPrev, h: 22 + 22 * rows, rows }; }   // [teach]
    }
    if (c.wmsg) v.msg = c.wmsg.slice();
    return v;
  }

  /** What boot.js stores now (or null: nothing to store). The campaign: the run + the battle in progress (the seed and every sim command, so a reload
   *  mid-stage resumes mid-stage). A battle that just ended keeps its LAST command too (a reload during its final animations plays its end at once),
   *  and the result screens are saved with the rewards already in the run (after: what is still to show), so a reload never goes back into a
   *  finished battle and a win is never counted twice (F167). A lost battle saves the run as it went in (the loss changes nothing).
   *  The quick battle: model.js's suspend record (as before). */
  const AFTER = ['story', 'gain', 'loot', 'bond', 'promote', 'learn' /* [t5] */, 'recruit'];   // the result screens a save resumes on (progress.js validAfter)
  /** The campaign battle on the stage as a save keeps it (the stage or the wild field and its Pokemon, the deployed members as they began it, the seed,
   *  every sim command so far): saveRecord's battle in the 'battle' scene, and (the debug report, debug_report.js) the battle just fought in any scene
   *  that still holds it (lost, the result screens). null when no campaign battle with a sim is held. */
  function battleRecord(c) {
    if (!c || !c.run || !c.battle || !c.inner || !c.inner.sim) return null;
    const b = c.battle;
    const battle = { kind: b.kind, stage: b.stage, node: b.node, deploy: b.deploy.slice(), roster: clone(b.roster), seed: b.seed, bag: clone(b.bag || {}), commands: stageGameOf(b, c.run.starter).tactics.commands(c.inner) };
    if (b.kind === 'story') { battle.stageId = story.stages[b.stage].id; battle.sum = sumOf(JSON.stringify(story.stages[b.stage].entry)); }
    if (b.kind === 'trainer') battle.trainer = clone(b.trainer);                         // (ow-sight)
    if (b.lvs) battle.lvs = clone(b.lvs);                                  // [battleopts]
    const gs = stageGameOf(b, c.run.starter).tactics.genreSave(c.inner); if (gs) battle.genre = gs;   // [genre:core] the danger toggle, the Turnwheel charges
    if (b.kind === 'wild') battle.foes = clone(b.foes);
    if (b.kind === 'wild' && b.owf) battle.owf = clone(b.owf);           // [ow-wild] (schema 9)
    if (Array.isArray(b.dex)) battle.dex = b.dex.slice();                  // [catch] the dex the battle began with (the Repeat Ball replays the same)
    if (b.kind === 'wild' && b.field) battle.field = clone(b.field);   // [story:k3]
    if (b.side === 1) battle.side = 1;                                    // [story:side]
    return battle;
  }
  function saveRecord(c) {
    if (c.scene === 'away') return null;                                   // another tab owns the save (F96): this one writes nothing
    if (c.scene === 'quick') {
      if (!c.inner || c.inner.scene !== 'map' || !c.inner.sim) return null;
      if (c.inner.sim.over) return { key: 'quick', record: null };
      const Q = quickOf(c), cmds = Q.tactics.commands(c.inner);
      // (quick4) team: 4 = played 4 a side; a record without it is a 3-a-side battle and resumes on that game
      return cmds.length ? { key: 'quick', record: { v: 1, ...(c.q3 ? {} : c.q4 ? { team: 4 } : { team: 4, roster: 'r15' } /* (quickr) */), seed: c.inner.seed >>> 0, commands: cmds, genre: Q.tactics.genreSave(c.inner) /* [genre:core] */ } } : null;
    }
    if (!c.run) return null;
    const run = clone(c.run);
    if (run.cleared > 0 && story.stages[run.cleared - 1]) run.last = story.stages[run.cleared - 1].id; else delete run.last;     // (schema 5) by id
    const battle = c.scene === 'battle' ? battleRecord(c) : null;
    if (c.scene === 'ow' && SM() && SM().owIdle(c)) return { key: 'campaign', record: { run, battle: null } };   // (story) the overworld, nothing running
    if (AFTER.includes(c.scene) && c.reward && c.gain) {
      const R = c.reward, q = c.promo && c.promo.q ? clone(c.promo.q) : [];
      if (c.scene === 'promote' && c.promo.phase === 'done') q.shift();          // that evolution is already in the run
      const P = q.length ? { q } : null;
      return { key: 'campaign', record: { run, battle: null, after: { scene: c.scene, kind: R.kind, stage: R.stage, node: R.node, ow: R.ow ? 1 : 0, pages: c.pages ? clone(c.pages) : null, gain: { rows: clone(c.gain.rows) }, loot: c.loot ? clone(c.loot) : null, recruit: c.recruit ? clone(c.recruit) : null,
        bond: c.bond ? clone(c.bond) : null, promo: P /* [track-b] the support rank-ups and the evolutions still to offer */,
        ...(c.learn && !c.learn.then && c.learn.q.length ? { learn: { q: clone(c.learn.q) } } : {}) /* [t5] the moves still to ask about */ } } };
    }
    if (c.scene === 'lost' && c.battle) { run.at = c.battle.node; return { key: 'campaign', record: { run, battle: null } }; }
    if (c.scene === 'learn' && c.learn && (c.learn.then === 'remind' || c.learn.then === 'bagtm' /* [tm] */)) return { key: 'campaign', record: { run, battle: null } };   // [t5] the Move Reminder's prompt (on the map)
    if (!['battle', 'world', 'deploy', 'title', 'options', 'party', 'member', 'center', 'profile', 'bag', 'box', 'pc' /* [catch] */, 'pcb' /* (pc) */, 'care' /* (daycare) */, 'wkd' /* (weekday) */, 'svc' /* (services) */, 'hof' /* (fame) */, 'mart' /* [mart] */, 'remind' /* [t5] */].includes(c.scene)) return null;     // mid-reward (no after record): the save waits for the map
    return { key: 'campaign', record: { run, battle } };
  }
  /** The host wrote (or failed to write) the save the SAVE row asked for: SAVED, or NOT SAVED and why (F102). */
  function saveResult(c0, ok) {
    const c = clone(c0);
    if (c.scene === 'world' && c.wmsg && c.wmsg[0] === word('saving')) c.wmsg = ok ? [word('saved')] : [word('notSaved'), word('noStorage')];
    if (c.scene === 'ow' && c.owNote && c.owNote.text === word('saved') && !ok) c.owNote = { text: [word('notSaved'), word('noStorage')] };   // (1.0.3) the START menu's SAVE
    return c;
  }
  /** A message over the title or the map (a save that could not be written or was set aside, an import): two lines. */
  function notice(c0, lines) {
    const c = clone(c0), L = (lines || []).slice(0, 2);
    if (c.scene === 'title') c.note = L;
    else if (c.scene === 'world' && !c.walk) c.wmsg = L;
    else c.pendingNote = L;
    return c;
  }
  /** (F96) another tab took the game over: this one shows THIS GAME IS OPEN IN ANOTHER TAB and saves nothing until A (effect reclaim). */
  function away(c0) { const c = clone(c0); if (c.scene !== 'away') { c.awayFrom = c.scene; c.scene = 'away'; } return c; }
  function stage(c) { const g = innerGame(c); return g && c.inner ? { game: g, model: c.inner } : null; }

  const zoned = (f) => (c, ...a) => { use(c); return f(c, ...a); };
  // (trophy) the Pokégear's counters (trophy.js): what a press / tick / tap changed -- the money earned or spent, the Eggs received and hatched,
  // the evolutions -- added to the zone's record when its story mode keeps trophies (SoulGold)
  function trophyNote(c0, r) {
    const sm = SM(), c = r && r.model, fx = (r && r.effects) || [];
    if (!sm || !sm.trophyOn || !c || !c.run || !c0 || !c0.run || c.scene === 'title' || c0.scene === 'title' || c.run.starter !== c0.run.starter) return r;
    const dm = (c.run.money | 0) - (c0.run.money | 0);
    if (dm > 0) sm.trophyCount(c, 0xf9, dm); else if (dm < 0) sm.trophyCount(c, 0xf8, -dm);
    const hatched = fx.filter((e) => e && e.type === 'hatch').length, evolved = fx.filter((e) => e && e.type === 'evolved').length;
    const eggs = ((c.run.eggs || []).length - (c0.run.eggs || []).length) + hatched;
    if (hatched) sm.trophyCount(c, 4, hatched);
    if (eggs > 0) sm.trophyCount(c, 3, eggs);
    if (evolved) sm.trophyCount(c, 0xf6, evolved);
    return r;
  }
  // [uianim] UI ANIMATIONS ON (SoulGold's option, measured frame by frame on the running game): the overworld's START menu slides in from the right
  // (its x this much right of its place, a frame each) and out again; a conversation's box rises from below the screen and sinks when it ends, its
  // words with it (none while it rises). A press or tick that opens or closes one stamps the frame (c.uia); the view turns it into offsets.
  const UIA = Object.freeze({ menuIn: [42, 30, 21, 21, 9, 5, 3, 1], menuOut: [3, 9, 9, 21], msgIn: [28, 20, 14, 9, 6, 3, 3, 1], msgOut: [2, 14, 28] });
  function uiAnim(c0, r) {
    const c = r && r.model; if (!c || c === c0 || !c0) return r;
    if (c.uianim !== 'on') { if (c.uia) c.uia = null; return r; }
    const t = c.tick | 0, u = { ...(c.uia || {}) }, ow = (m) => m.scene === 'ow';
    const menu0 = ow(c0) && !!c0.owMenu, menu1 = ow(c) && !!c.owMenu, msg0 = ow(c0) && !!(c0.ow && c0.ow.msg), msg1 = ow(c) && !!(c.ow && c.ow.msg);
    if (!menu0 && menu1) { u.menuIn = t; delete u.menuOut; }
    if (menu0 && !menu1 && ow(c)) { const v0 = view(c0); if (v0.owMenu) u.menuOut = { at: t, menu: v0.owMenu }; }
    if (!msg0 && msg1) { u.msgIn = t; delete u.msgOut; }
    if (msg0 && !msg1 && ow(c)) { const v0 = view(c0), M = v0.ow && v0.ow.msg; if (M && M.screen) u.msgOut = { at: t, lines: (M.screen.lines || []).slice(0, 2), color: M.color | 0 }; }
    for (const k of ['menuIn', 'msgIn']) if (u[k] !== undefined && t - u[k] >= UIA[k].length) delete u[k];
    for (const k of ['menuOut', 'msgOut']) if (u[k] && t - u[k].at >= UIA[k].length) delete u[k];
    c.uia = Object.keys(u).length ? u : null;
    return r;
  }
  function uiSlideOf(c) {
    const u = c.uia, t = c.tick | 0; if (!u || c.uianim !== 'on') return null;
    const at = (tab, s) => (s === undefined || t - s < 0 || t - s >= tab.length ? 0 : tab[t - s]);
    const s = { menuDx: at(UIA.menuIn, u.menuIn), msgDy: at(UIA.msgIn, u.msgIn) };
    if (u.menuOut && t - u.menuOut.at < UIA.menuOut.length && !c.owMenu) s.menuOut = { dx: UIA.menuOut[t - u.menuOut.at], menu: u.menuOut.menu };
    if (u.msgOut && t - u.msgOut.at < UIA.msgOut.length && !(c.ow && c.ow.msg)) s.msgOut = { dy: UIA.msgOut[t - u.msgOut.at], lines: u.msgOut.lines, color: u.msgOut.color };
    return s.menuDx || s.msgDy || s.menuOut || s.msgOut ? s : null;
  }
  // [follow] FOLLOWERS ON (SoulGold's option: "Shows your first usable Pokemon behind you in the overworld"): the first member with HP walks a tile
  // behind the player, in the ROM's own follower sprite (world_rom.js GFX.MON | species, female / its own pictures where the ROM has them). It
  // takes the tile the player leaves, a step at a time with the player's own step, so it trails every turn; after a door, a warp or a battle it
  // waits in its ball (unseen) and comes out on the player's first step; it goes back in to surf. Hidden while the player is hidden. Only the SoulGold zones: the
  // Kanto zone's ROM (Ultra Violet) has no follower sprites. c.fol: { map, x, y, dir, step: { from: [x, y], to: [x, y], dir } | null, inBall, rel / rec (coming out / going back: { at }), an (its clock) }.
  const FOL_MON = 0x4000, FOL_FEMALE = 0x2000;
  function folMember(c) { const r = c.run && c.run.roster; if (!r) return null; for (const m of r) if (m && hpOf(m).hp > 0) return m; return null; }
  /* [follow-anim] the follower as the running game shows it (measured frame by frame; RULES.md "Followers"): its picture flips between its stand
   * and walk frames and bobs 1 px, on a clock of its own. A step (starting at s): the bob turns at s + 2 and every 8 frames; the picture turns at
   * s + 5 and every 8 (a running step, 8 frames) or s + 7 and every 16 (a walking step, 16 frames). Standing (from the frame the last step ends,
   * e): the bob turns at e + 6 and every 8, the picture at e + 7 and every 16. */
  const FOL_WATER = (c) => { const R = REG[RID], W = R && R.world, ops = SM() && SM().ops; const map = W && W.map && c.ow ? W.map(c.ow.map.group, c.ow.map.num) : null; return (x, y) => !!(map && ops && map.inside(x, y) && (ops.waterBehaviors || []).includes(map.behavior[y * map.width + x])); };
  const folAt = (A, T) => {                                                      // the anchor's picture (0 stand / 1 walk) and bob (0 / -1) at frame T
    if (!A) return { g: 0, b: 0 };
    const n = (first, per) => (T >= A.at + first ? Math.floor((T - A.at - first) / per) + 1 : 0);
    const g = T < A.at + (A.gStart | 0) ? A.gPrev : (A.g0 ^ (n(A.gFirst, A.gPer) & 1)) & 1;
    return { g, b: (n(A.bFirst, 8) & 1) ? (A.b0 ? 0 : -1) : A.b0 };
  };
  const FOL_BATTLE = new Set(['deploy', 'battle', 'prepmap']);
  function follow(c0, r) {
    const c = r && r.model; if (!c || c === c0) return r;
    if (c.follow !== 'on') { if (c.fol) c.fol = null; return r; }
    if (FOL_BATTLE.has(c.scene) && c.fol && !c.fol.inBall) c.fol = { ...c.fol, inBall: true, home: true };   // [follow-ball] a battle: back in its ball
    if (c.scene !== 'ow' || !c.ow || !c.ow.player || !c.ow.map) return r;
    const R = REG[RID]; if (!R || R.rom === 'uv') { if (c.fol) c.fol = null; return r; }
    const p = c.ow.player, mp = c.ow.map, T = c.tick | 0, wet = FOL_WATER(c);
    let F = c.fol;
    const same = F && F.map && F.map.group === mp.group && F.map.num === mp.num;
    // a new map: through a door or a warp (standing) it waits in its ball; across a map's edge (walking on) it is behind the player at once
    if (!same) F = { map: { group: mp.group, num: mp.num }, x: p.x, y: p.y, dir: p.dir, step: null, inBall: !p.walk, an: null };
    else F = { ...F, step: F.step ? { ...F.step } : null };
    if (F.home) { F.x = p.x; F.y = p.y; F.step = null; F.home = false; }       // [follow-ball] after the battle: on the player's tile, in its ball
    if (F.step && (p.x !== F.step.to[0] || p.y !== F.step.to[1] || !p.walk)) { F.x = F.step.to[0]; F.y = F.step.to[1]; F.dir = F.step.dir; F.step = null; }   // the step ended
    if (p.walk) {
      const s = T - (p.walk.t | 0), [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[p.walk.dir] || [0, 0];
      const onto = wet(p.x + dx * (p.walk.tiles || 1), p.y + dy * (p.walk.tiles || 1)), from = wet(p.x, p.y);
      if (!from && onto && !F.inBall) { F.rec = { at: s, x: F.x, y: F.y, dir: F.dir, an: F.an }; F.inBall = true; F.step = null; }   // starting to surf: back into its ball
      if (F.inBall && !from && !onto && !F.rel && (!F.rec || T - F.rec.at >= RECALL.length) && s !== F.relDone) {
        F.inBall = false; F.rel = { at: s }; F.x = p.x; F.y = p.y; F.dir = p.walk.dir; F.step = null; F.relDone = s;   // the first step on land: it comes out
        F.an = { mode: 'walk', at: s, n: p.walk.frames, g0: 1, b0: -1, gFirst: p.walk.frames <= 8 ? 5 : 7, gPer: p.walk.frames <= 8 ? 8 : 16, bFirst: 2 };
      }
      if (F.inBall) { F.x = p.x; F.y = p.y; }
      else if (!F.step && (F.x !== p.x || F.y !== p.y) && !(F.rel && F.rel.at === s)) {   // the player has just set off from (p.x, p.y): the follower takes that tile
        const ddx = p.x - F.x, ddy = p.y - F.y;
        if (Math.abs(ddx) + Math.abs(ddy) === 1) F.step = { from: [F.x, F.y], to: [p.x, p.y], dir: ddx > 0 ? 'right' : ddx < 0 ? 'left' : ddy > 0 ? 'down' : 'up' };
        else { F.x = p.x; F.y = p.y; F.dir = p.dir; }                            // too far behind (a jump, a slide, a script's move): it waits where the player was
      }
      if (!F.an || F.an.mode !== 'walk' || F.an.at !== s) {                     // a step begins: the clock turns from here
        const v = folAt(F.an, s), fresh = !F.an || F.an.mode !== 'walk' || s > F.an.at + (F.an.n | 0);
        // from standing, the picture is set to its stand frame the frame after (it then turns to walk at s + 5 / s + 7); a step straight after
        // another carries on (the game's checks: steps from standing at four phases of its idle clock, and runs of steps)
        F.an = { mode: 'walk', at: s, n: p.walk.frames, gPrev: v.g, gStart: fresh ? 1 : 0, g0: fresh ? 0 : v.g, b0: v.b, gFirst: p.walk.frames <= 8 ? 5 : 7, gPer: p.walk.frames <= 8 ? 8 : 16, bFirst: 2 };
      }
    } else if (F.an && F.an.mode === 'walk') {                                   // the last step ended (at an + its length): standing
      const e = F.an.at + (F.an.n | 0), v = folAt(F.an, e);
      F.an = { mode: 'idle', at: e, g0: v.g, b0: v.b, gFirst: 7, gPer: 16, bFirst: 6 };
    }
    if (!p.walk && wet(p.x, p.y)) { F.inBall = true; F.x = p.x; F.y = p.y; F.step = null; }
    if (F.rel && T - F.rel.at >= 8) F.rel = null;
    if (F.rec && T - F.rec.at >= RECALL.length) F.rec = null;
    c.fol = F;
    return r;
  }
  function folView(c, vv) {
    const F = c.fol, o = vv.ow, p = c.ow && c.ow.player; if (!F || !o || !p || c.follow !== 'on' || p.hidden) return;
    const m = folMember(c); if (!m || !pack.species[m.species]) return;
    const T = c.tick | 0, gfx = FOL_MON | (m.species & 0x1fff) | (m.gender === 'F' ? FOL_FEMALE : 0), ball = Number.isInteger(m.ball) ? m.ball : 1;
    const pl = (o.actors || []).find((a) => a.player);
    const put = (act) => { o.actors = [...(o.actors || []), { id: 'follower', follower: true, emote: null, prio: pl ? pl.prio : 2, sub: pl ? pl.sub + (act.y < pl.y ? 1 : -1) : 0, foot: act.y + 16, ...act }].sort((a, b) => a.y - b.y || (a.player ? 1 : 0) - (b.player ? 1 : 0)); };
    if (F.rec) {                                                                 // [follow-ball] going back into its ball on its tile
      const k = T - F.rec.at, st = RECALL[k], v = folAt(F.rec.an, T); if (st === undefined) return;
      if (st === 'white') put({ gfx, dir: F.rec.dir, frame: v.g, x: F.rec.x * 16, y: F.rec.y * 16, bob: v.b, white: true });
      else put({ gfx, ball, ballFrame: st.ball, dir: F.rec.dir, frame: 0, x: F.rec.x * 16, y: F.rec.y * 16 });
      return;
    }
    if (F.inBall) return;
    const v = folAt(F.an, T);
    if (F.rel) {                                                                 // [follow-ball] coming out of its ball on the tile the player left
      const k = T - F.rel.at, st = RELEASE[k];
      if (st === null) return;
      if (st && st !== 'white') { put({ gfx, ball, ballFrame: st.ball, dir: F.dir, frame: 0, x: F.x * 16, y: F.y * 16 }); return; }
      put({ gfx, dir: F.dir, frame: v.g, x: F.x * 16, y: F.y * 16, bob: v.b, white: st === 'white' });
      return;
    }
    let x = F.x * 16, y = F.y * 16;
    if (F.step && p.walk) {
      const f = p.walk.t / p.walk.frames, [sx, sy] = F.step.from, [tx, ty] = F.step.to;
      x = Math.round((sx + (tx - sx) * f) * 16); y = Math.round((sy + (ty - sy) * f) * 16);
    } else if (F.x === p.x && F.y === p.y && !p.walk) return;                   // on the player's tile, the player standing: not seen (out of its ball,
                                                                                 // it stays on the tile the player is leaving until that step is done)
    put({ gfx, dir: F.step && p.walk.t >= 1 ? F.step.dir : F.dir, frame: v.g, x, y, bob: v.b });
  }
  /** [party-icons] the icons' clock at tick: frames since the screen opened, less one for each new member the panel loaded (from that frame on) */
  const iconClock = (P, tick) => (P ? tick - (P.t0 | 0) - ((P.lags | 0) - (tick < (P.lagAt | 0) ? 1 : 0)) : 0);
  /** [party-icons] the party screen's own clock: the frame it opened on (its icons' animations start there, as the game's sprites do when the
   *  screen is built; coming back from the summary or the Pokedex builds it again; [party-fade] the screen fades in from there) */
  function partyClock(c0, r) {
    const c = r && r.model;
    if (!c || c === c0 || c.scene !== 'party' || !c.party) return r;
    const P = c.party, T = c.tick | 0;
    if (!c0 || c0.scene !== 'party' || !c0.party || P.t0 === undefined) { P.t0 = T; P.mv = null; P.tw = null; P.lag = null; P.curAt = T; P.lags = 0; P.lagAt = T; return r; }
    // [party-motion] the cursor or the row out (the member picked up to SWITCH) changed: the slides and the glide start from where they were
    const P0 = c0.party, out0 = P0.hold >= 0 ? P0.hold : P0.cur, out1 = P.hold >= 0 ? P.hold : P.cur;
    if (P0.cur === P.cur && out0 === out1) return r;
    // the press's own frame: the rows' colours change at once, all else holds (the panel still names the member left); the motion begins the next
    // [party-fastpress] the rows' and the arrow's tweens as the game runs them (party_rom.js customPress): the press's frame stops the rows' clock,
    // a row whose way changes starts again from where it stands, the arrow from its pixel; that frame shows the rows two frames back
    const pr = customPress(P0, P, T); P.tw = pr.tw; P.lag = pr.lag;
    P.mv = { at: T + 1, prev: P0.cur, prevAt: P0.curAt | 0 };
    // a new member in the panel costs the game a frame (its picture loads): the icons' animations stand still for it
    if (P0.cur !== P.cur) { P.curAt = T + 1; P.lags = (P0.lags | 0) + 1; P.lagAt = T; }
    return r;
  }
  const tipped = (f) => zoned((c, ...a) => partyClock(c, follow(c, uiAnim(c, tipAfter(c, trophyNote(c, f(c, ...a)))))));   // (teachy) the first-ball hint; [uianim] the slides; [follow]
  return { init, press: tipped(press), pointer: tipped(pointer), tick: tipped(tick), view, saveRecord: zoned(saveRecord), stage: zoned(stage), titleRows, optionRows, menuRows: zoned(menuRows), CGEOM,
    saveResult, notice, away, summaryCard: zoned((c, m) => summaryCard(m)), stagePreview: zoned(stagePreview), stageTitle: zoned((c, s) => stageTitle(s)),
    region: REG[ORD()[0]].region, regions: REG, get order() { return ORD(); }, zoneOf,
    nodeOfStage: (i, id = ORD()[0]) => nodeOfStage(REG[id] ? REG[id].region : REG[ORD()[0]].region, i), setMe, setName, saved, PROF_ROWS,
    setNick: zoned(setNickOf) /* [catch] */, setBoxName: zoned(setBoxNameOf) /* (pc) */, setRaterName: zoned(setRaterNameOf) /* (services) */, battleInfo: zoned(battleInfo) /* present.js */, battleRecord: zoned(battleRecord) /* debug_report.js */ };
}
