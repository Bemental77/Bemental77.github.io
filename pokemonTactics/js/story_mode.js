// pokemonTactics/js/story_mode.js -- THE STORY CAMPAIGN between the battles (FFT / Fire Emblem): the zone's ROM maps walked in the overworld, the ROM's
// own event scripts played on them (town.js + script_vm.js), chapter by chapter (beats.js, story.beats.<zone>.json), each ROM trainer battle handed
// to the campaign's stage of that trainer (story.manifest.json), the Chronicle (chronicle.js), and the save's story state (progress.js schema 5).
//
//   const M = createStoryMode({ id, rom, ops, world, beatFile, manifest, sectionName, rivalName, itemName, speciesName })
//   M.newGame(c, api, fx)        NEW GAME of this zone: the ROM's new-game flags, chapter 1's card, the bedroom
//   M.press(c, action, api, fx) / M.tick(c, held, api, fx)      scenes 'ow' (the overworld), 'card' (a chapter card), 'chron' (the Chronicle)
//   M.battleDone(c, result, api, fx)                           back from a handed-off battle: 'won' | 'lost' | 'refuse'
//   M.stageCleared(c, stageIndex)                              a stage won (overworld or world map): its trainers' flags; from the world map, its boss
//                                                              scene's effects (the ROM script after the battle, run headless)
//   M.repair(c, api, fx)                                       every stage won: its trainers' flags, its ROM post-battle script run once (S.post)
//                                                              (ow-sight) M.stageCleared(c, i, fromOw, fx): won in the overworld through another of the
//                                                              stage's trainers (one who spotted the player), its battle beat runs headless too
//   M.stageOpen(c, stageIndex) / M.storyRows(c, nodeId) / M.marks(c) / M.enterNode(c, nodeId, api, fx) / M.view(c) / M.settle(run) / M.state(c)
//
// api (campaign.js): { createRun(species, level, S), toDeploy(stageIndex), toTrainer(spec) (ow-sight), toWorld(openMenu), heal(), addMember(species, level), word }.
// (ow-sight) encounterMusic(trainerId) -> ROM song id, canFight(trainerId, scriptOffset) -> bool: the zone's trainer reader (campaign_game.js).
// Everything in the model is plain JSON (campaign.js clones it on every press). NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module.

import { createTown, newStory, inArea, FADE_STEPS, mapConnections } from './town.js';
import { loadBeats } from './beats.js';
import { flagSet, flagGet, varRaw, varSet, VAR } from './script_vm.js';
import { gearOk, stationAt, tune, radioStart, noKeys, nodeToward } from './gear.js';   // (gear) the Pokégear
import { trophyOk, readTrophies, trophyState, trophyCheck, trophyAdd, counterValue, tmsHeld } from './trophy.js';   // (trophy) the Pokégear's trophies
import { dexnavList, hideCell, searchStart, searchStep, searchTick, searchLevel } from './dexnav.js';   // (dexnav) the Pokégear's DexNav
import { romFill } from './mart.js';   // (gear) a ROM line with its buffers filled
import { chronicleRows, LOG_ROWS } from './chronicle.js';
import { MAX_ROSTER } from './progress.js';   // [story:wild]
import { levelUpMoves } from './units.js';                      // [story:k3] partyMove
import { decodeText } from '../../pokemonarena/js/charset.js';
import { wildHeader, timeOfDay, tileKind, newWildState, validWild, stepCheck, owField, wildLine, wildRand, scentEncounter, WATER_ODDS } from './wild_ow.js';   // [ow-wild]
import { LAND_ODDS } from './world.js';   // (dexnav) the land odds a DexNav battle's extra wild Pokemon are drawn with
import { romText } from './story.js';   // (corner) a list row's two columns
import { FISH_ROM, bestRod, rodItem, biteOdds, fishStart, fishTick, rodTable, fishPick, fishTexts, fishDot } from './fishing.js';   // (fish)
import { demoMon, caughtSong } from './catch_demo.js';   // [teach]
import { creditsPages, creditsStart, creditsFrame, creditsPress, creditsOver, pageLight } from './credits.js';   // [credits]
import { readSlots, slotStart, slotPress, slotTick, MAX_BET } from './slots.js';   // (slots)
import { readSlotsEmer, slotStartEmer, slotPressEmer, slotTickEmer, LINES as EMER_LINES, MAX_BET as EMER_BET, MAX_BOLTS, SYM as EMER_SYM, rtSymbol, symbolAtRest as emerSymbolAt } from './slots_emer.js';
import { showView as slotShowView } from './slots_emer_show.js';   // (slots-emer) the machine's own show   // (slots-emer) SoulGold's Goldenrod machines
import { textScreens } from './scene_screen.js';   // (safari) the battle's lines with their buffer codes
import { safariOk, safariRates, safariStart, safariPress, safariTick, menuWords, noBallsWarp } from './safari.js';   // (safari)
import { contestOk } from './contest.js';   // (contest)
import { vflipOk, boardTable, deal, hints, vflipStart, vflipPress, vflipTick, MODES as VF_MODES } from './voltorb.js';   // (vflip)
import { readRoulette, rouletteStart, roulettePress, rouletteTick, rouletteLayout, BALLS as RL_BALLS } from './roulette.js';   // (roulette)

const clone = (v) => JSON.parse(JSON.stringify(v));
const addrOf = (p) => (p >= 0x08000000 ? p - 0x08000000 : -1);
export const OW_MENU = Object.freeze(['chronicle', 'party', 'bag', 'save', 'world', 'title']);   // [ow-wild] + BAG (Repel, Escape Rope, medicine in the overworld)
/** the START menu's window (campaign_screen.js draws it here; the rows are the tap targets): top right, one 16 px row each */
export const OW_MENU_BOX = Object.freeze({ x: 156, y: 8, w: 80, pitch: 16 });
/** [ow-wild] the wild battle's intro on the overworld (frames): the ROM's two grey blinks (battle_transition.c CreateIntroTask(0, 0, 2, 2, 2): to
 *  RGB(11,11,11) and back, 2 steps of 16 a frame, twice = 32), then the transition (site length), then the wild Pokemon with its cry and the ROM line */
export const WILD_INTRO = Object.freeze({ blink: 32, wipe: 44, appear: 30 });
const OUTDOORS = [1, 2, 3, 5, 6];      // IsMapTypeOutdoors (pokefirered overworld.c): TOWN, CITY, ROUTE, UNDERWATER, OCEAN_ROUTE
const UNDERGROUND = 4;
export const CARD_MIN = 30;          // ticks a chapter card stands before A dismisses it (site choice)

/** bufferstdstring's text: the ROM offset its std string table (ops.stdStrings, an engine pointer table) holds for index v, or 0 (no table / out of range). */
export function stdAddr(rom, ops, v) {
  if (!ops || !ops.stdStrings || !(v >= 0) || (ops.stdStringCount !== undefined && !(v < ops.stdStringCount))) return 0;   // emer: no count recorded
  const o = ops.stdStrings + 4 * v, a = ((rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0) - 0x08000000;
  return a > 0 && a < rom.length ? a : 0;
}
/** (ow-sight) THE FIELD of a ROM trainer fought where it stands (site choice, RULES.md "Trainers who spot you"): a FIELD_W x FIELD_H window of the
 *  map the trainer stands on (the whole map when it is smaller), centred between the player and the trainer, clamped to the map; the player's
 *  units start at the player's tile, the trainer's at the tile the trainer stood on before it walked up (its object's position). */
export const FIELD_W = 18, FIELD_H = 16;
export function trainerField(m, p, f) {
  const w = Math.min(m.width, FIELD_W), h = Math.min(m.height, FIELD_H);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const x = clamp(Math.round((p[0] + f[0] + 1) / 2 - w / 2), 0, m.width - w), y = clamp(Math.round((p[1] + f[1] + 1) / 2 - h / 2), 0, m.height - h);
  const inR = (c) => c[0] >= x && c[0] < x + w && c[1] >= y && c[1] < y + h;
  return inR(p) && inR(f) ? { x, y, w, h } : null;
}
export const MAX_COINS = 9999;   // (corner) the COIN CASE holds 9,999 (the ROM's addcoins refuses past it)
export function createStoryMode({ id, rom, ops, world, beatFile, manifest, abilityIdOf = () => 0 /* (fish) a roster member's ability id */, sectionName = () => '', rivalName = () => '', speciesName = () => '', itemName = () => '', bagItem = (it) => it, moveName = () => '', textAt = () => '', nodeOf = () => null, fieldMove = null /* [story:full-2] */, pack = null /* [story:k3] */, encounterMusic = () => 0, canFight = () => false /* (ow-sight) */, regionNodes = () => [] /* (gear) the region map's places */ }) {
  const B = loadBeats(beatFile);
  const stageIds = manifest.stages.map((s) => s.id);
  const stageIdx = (sid) => stageIds.indexOf(sid);
  const trainerStage = new Map();
  // a stage trainer's ROM trainer ids: a FireRed rival meeting (t.rival: its three ids), SoulGold's rival (id 0 with the region's one `rival`: his three
  // ids, one per starter -- story.js rivalFor), else the trainer itself
  // `also` (v2) / `alias` ([story:parts]): the other ROM trainer ids the same battle has (SoulGold's friend: 866 / 867 by the player's gender; Pryce, one
  // id per badge count): the ROM script picks one, the stage is the same; the stage fights t.id
  const idsOf = (t) => (t.rival ? manifest.rivals[t.rival].trainer : t.id === 0 && manifest.rival ? manifest.rival.trainer : [t.id, ...(Array.isArray(t.also) ? t.also : []), ...(Array.isArray(t.alias) ? t.alias : [])]);
  manifest.stages.forEach((s, i) => { for (const t of s.trainers || []) for (const tid of idsOf(t)) if (!trainerStage.has(tid)) trainerStage.set(tid, i); });
  // (integrated v1) a stage's `storyTrainers`: ROM trainers whose overworld battle hands off to the stage although its battle map does not field them
  // (Sprout Tower 2F: rules v3 fields Sage 491 alone -- the SEIZE stage -- while the story's alt trigger, object 2, is Sage 222)
  manifest.stages.forEach((s, i) => { for (const tid of s.storyTrainers || []) if (!trainerStage.has(tid)) trainerStage.set(tid, i); });
  const stageTrainers = (i) => (manifest.stages[i].trainers || []).flatMap(idsOf);
  // trainers whose scripted battle has no stage (beat file `noStage`, none today: SoulGold's friend has its stage since schema 6): the ROM's script goes on as if won
  const noStage = new Set(beatFile.noStage || []);
  const wildJoin = new Set(beatFile.wildJoin || []);   // [story:wild]
  const starters = manifest.starters || null;
  // [story:side] a side stage (manifest stage `side: true`) is fought when a chapter that lists it is open, whatever `cleared` says (campaign.js)
  const sideOpen = (i, S) => !!(manifest.stages[i] && manifest.stages[i].side === true && S && B.chapters.some((ch) => (ch.stages || []).includes(stageIds[i]) && B.open(ch, S)));
  const engine = beatFile.engine === 'emer' ? 'emer' : 'frlg';            // [ow-wild] the ROM engine's wild-encounter rule (wild_ow.js)
  const WILD = manifest.world && manifest.world.wild ? manifest.world.wild : null;
  // [teach] the catching demonstration's Pokemon (catch_demo.js demoMon: from the ROM's code) and the song its caught line plays; read once
  let demoMemo;
  const demo = () => { if (demoMemo === undefined) { const m = demoMon(rom, ops); demoMemo = m ? { ...m, song: caughtSong(rom, ops, ops.catchDemo.text.gotcha) } : null; } return demoMemo; };

  // the hooks see the model of the call in progress (set by each entry point; never kept between calls)
  let cur = null;
  const town = createTown({
    rom, ops, world, beats: B,
    names: () => (cur ? cur.names : { player: '', rival: '' }),
    hooks: {
      holdCoord: (ow, S, ci) => holdCoord(ow, S, ci),   // (the Nugget Bridge fix)
      givemon: (species, level) => { if (cur && !cur.replay) cur.given.push({ species, level }); return 0; },
      name: (b) => {
        if (b.species) return speciesName(b.species);
        if (b.item) return itemName(b.item);
        if (b.num !== undefined) return String(b.num);
        // (a run settled headless may carry no party: settle({ cleared, starter, seed }) -- the name is then '')
        if ((b.lead || b.nick !== undefined) && cur && cur.c.run && Array.isArray(cur.c.run.roster)) { const m = cur.c.run.roster[b.lead ? 0 : b.nick | 0]; return m ? speciesName(m.species) : ''; }
        if (b.move) return moveName(b.move);
        if (b.text > 0) return textAt(b.text);
        // bufferstdstring (playtest M8: "put the POTION in the ." printed a blank pocket): the ROM's std string table, by the engine's own pointer
        if (b.std !== undefined) { const a = stdAddr(rom, ops, b.std); return a > 0 ? textAt(a) : ''; }
        return '';
      },
      item: (op, item, n) => {
        if (!cur) return op === 'check' ? 0 : 1;
        const S = cur.S; S.items = S.items || {};
        const k = String(item), have = S.items[k] | 0;
        if (op === 'add') { if (!cur.replay) { S.items[k] = have + (n | 0); if (cur0.giveItem) cur0.giveItem(bagItem(item | 0), n | 0); } return 1; }   // [catch-fix] giveItem: the run's bag
        if (op === 'remove') { if (!cur.replay) { S.items[k] = Math.max(0, have - (n | 0)); if (!S.items[k]) delete S.items[k]; if (cur0.takeItem) cur0.takeItem(bagItem(item | 0), n | 0); } return 1; }
        if (op === 'check') return have >= (n | 0) ? 1 : 0;
        return 1;                                                   // room in the bag: always
      },
      party: () => (cur && cur.c.run ? cur.c.run.roster.length : 0),
      // (corner) the script's money is the run's (checkmoney / addmoney / removemoney); the COIN CASE's coins are the story's (S.coins, at most 9999)
      money: (op, n) => {
        if (!cur || !cur.live || !cur0.money || cur.replay) return 1;   // a replay or a headless run (settling the story) spends nothing and is never short
        if (op === 'check') return cur0.money('check', n) ? 1 : 0;
        if (!cur.replay) cur0.money(op, n);
        return 1;
      },
      coins: (op, n) => {
        if (!cur) return 0;
        const S = cur.S, have = S.coins | 0;
        if (op === 'check') return have;
        const next = op === 'add' ? have + (n | 0) : have - (n | 0);
        if (next < 0 || next > MAX_COINS) return 0;
        if (!cur.replay) { if (next) S.coins = next; else delete S.coins; }
        return 1;
      },
      // (slots) playslotmachine: the player's own walk plays it (a replay or a headless run plays none: the script goes on at once)
      slots: () => !!(cur && cur.live && !cur.replay && cur.c.run && slotTab()),
      roulette: () => !!(cur && cur.live && !cur.replay && cur.c.run && rlTab()),   // (roulette) the Goldenrod tables: the player's own walk plays them
      vflip: () => !!(cur && cur.live && !cur.replay && cur.c.run && VF),   // (vflip) Voltorb Flip: the player's own walk plays it
      // a trainer's intro box is shown in the field only before a battle that will be handed off (never before a NOT YET / NO BATTLE HERE refusal)
      canBattle: (t) => { if (!cur || cur.replay || !cur.c.run) return false; const i = trainerStage.get(t.trainer); return i !== undefined && i <= cur.c.run.cleared; },
      // (ow-sight) TRAINER SIGHT: a trainer whose story stage is open now spots the player (its stage is handed off); one outside the stages spots
      // the player when its party and lines read (canFight); never in a replay, never before the run (no Pokemon yet), never a noStage trainer
      canSpot: (tb, o) => {
        if (!cur || cur.replay || !cur.c.run || !cur.c.ow) return false;
        const tid = tb.trainer;
        if (noStage.has(tid)) return false;
        if (trainerStage.has(tid)) return trainerStage.get(tid) <= cur.c.run.cleared && storyReady(trainerStage.get(tid), cur.S);
        return !!canFight(tid, o.script);
      },
      encounterMusic: (tid) => encounterMusic(tid) | 0,
      mins: () => (cur0.mins ? cur0.mins() | 0 : 0),
      // (trade) the party screen of an in-game trade (each member's name: its nickname or its species) and the trade itself (trade.js: an entry)
      // (contest) the Bug-Catching Contest's party (campaign.js api.contest): 'on' -- a contest under way; a replay changes nothing
      contest: (op, k) => {
        if (op === 'on') return cur && cur.S && cur.S.contest ? 1 : 0;
        if (!cur || !cur.c.run || cur.replay || !cur0.contest) return op === 'member' ? null : 0;
        return cur0.contest(op, k);
      },
      roster: () => (cur && cur.c.run && Array.isArray(cur.c.run.roster) ? cur.c.run.roster.map((m) => ({ species: m.species, level: m.level, label: m.nick || speciesName(m.species) })) : []),
      trade: (slot, e) => { if (cur && !cur.replay && cur0.tradeIn) { const nick = e.nickAt > 0 ? textAt(e.nickAt) : ''; cur0.tradeIn(slot, e.species, nick, e.held > 0 ? bagItem(e.held) : 0); } },   // (berry) the device's clock in minutes: the berry trees grow by it
      // a native starter screen (SoulGold's case: ops.natives) -> the site's choice of the region's three starters; the answer sets the vars the ROM's
      // script reads next (ops.starterVars) and gives the Pokemon (script_vm.js resume)
      special: (meaning) => {
        // [teach] the ROM's tutorial battle (FireRed's old man): the demonstration town.js plays -- its Pokemon read from the ROM's own routine
        if (meaning === 'catchDemo') { const mon = demo(); return mon ? { kind: 'demo', species: mon.species, level: mon.level, item: ops.catchDemo.ball, song: mon.song, text: { ...ops.catchDemo.text } } : 0; }
        // [credits] the Hall of Fame's GameClear: the end credits (credits.js), played by this story mode; the ROM script waits for them
        if (meaning === 'credits') return ops.credits && pages().length ? { kind: 'credits' } : 0;
        // (safari) EnterSafariMode / ExitSafariMode: the SAFARI GAME's balls and steps in the story's save (S.safari); the entrance's question when
        // the party is full: does a PC box have room (1)
        if (meaning === 'safariEnter') { if (SAF && cur && !cur.replay) cur.S.safari = { balls: SAF.balls, steps: SAF.steps }; return 0; }
        if (meaning === 'safariExit') { if (cur && !cur.replay) delete cur.S.safari; return 0; }
        if (meaning === 'boxRoom') return cur0.boxRoom ? (cur0.boxRoom() ? 1 : 0) : 1;
        if (meaning !== 'starter' || !starters || !ops.starterVars) return 0;
        return { kind: 'choice', choice: 'starter', values: starters.species.slice(), def: 0, noB: 1, give: starters.level || 5, sets: [[ops.starterVars.species, 'value'], [ops.starterVars.index, 'index']] };
      },
      // [story:full-2] SITE RULE (RULES.md "The story"): an HM is a field key, not a move slot -- checkpartymove answers with the first roster member whose
      // species can learn the move by the ROM's TM/HM table while that HM is in the story bag (the script itself checks the badge); 6: none
      // [story:johto-2] (merge v3b) an engine that names its field moves (ops.fieldMoves: SoulGold) keeps the johto-2 rule: usable when the story bag
      // holds the HM and its badge flag is set; any other engine: the full-2 rule above
      partyMove: (move) => {
        const fm = ops.fieldMoves && ops.fieldMoves[move];
        if (fm) { if (!cur) return 6; const S = cur.S; return (S.items && (S.items[String(fm.item)] | 0) > 0) && (!fm.flag || flagGet(S, fm.flag)) ? 0 : 6; }
        const r = cur && cur.c && cur.c.run && Array.isArray(cur.c.run.roster) && fieldMove ? fieldMove(cur.c.run.roster, move, cur.S.items || {}) : 6;
        if (r !== 6) return r;
        // [story:k3] (merge v3b: after the full-2 rule) the first of the six deployable members that knows the move at its level, or whose species the
        // ROM lets learn it from a TM / HM the story bag holds (STRENGTH, the 4-POINTS ISLE EARTHQUAKE); 6 = none
        if (!cur || !cur.c.run || !Array.isArray(cur.c.run.roster) || !pack) return 6;
        const items = (cur.S && cur.S.items) || {}, k = (pack.machines || []).findIndex((m) => m && m.move === move);
        const tm = k >= 0 && Number.isInteger(ops.tmItem0) ? (items[String(ops.tmItem0 + k)] | 0) > 0 : false;
        const roster = cur.c.run.roster;
        for (let i = 0; i < Math.min(6, roster.length); i++) {
          const m = roster[i], sp = pack.species[m.species];
          if (!sp) continue;
          if (levelUpMoves(pack, m.species, m.level).includes(move) || (tm && (sp.teachable || []).includes(move))) return i;
        }
        return 6;
      },
    },
  });
  // (corner) a list row with the ROM's CLEAR_TO control (FC 13 x: the rest starts x pixels in): 'left\tright' and x; any other row: its text
  function rowLabel(t) {
    let e = t; while (e < rom.length && rom[e] !== 0xff && e - t < 200) e++;
    for (let i = t; i < e - 2; i++) {
      if (rom[i] !== 0xfc) continue;
      if (rom[i + 1] !== 0x13) { i++; continue; }
      const seg = (a, b) => romText(Uint8Array.from([...rom.subarray(a, b), 0xff]), 0);
      return { label: seg(t, i) + '\t' + seg(i + 3, e), tab: rom[i + 2] };
    }
    return { label: textAt(t) };
  }
  // (corner) the boxes: the MONEY box (the ROM's word and the run's money as the mart shows it), the COINS box (the ROM's "{STR_VAR_1} COINS")
  function boxView(c) {
    const B = c.ow.boxes, T = ops.boxText || {}, out = {};
    if (B.money && T.money > 0) out.money = { x: B.money.x, y: B.money.y, label: textAt(T.money), value: cur0.moneyText ? cur0.moneyText() : '' };
    if (B.coins && T.coins > 0) out.coins = { x: B.coins.x, y: B.coins.y, value: String(((SOf(c) || {}).coins) | 0) + ' ' + textAt(T.coins) };
    return out;
  }
  const names = (c) => ({ player: (c.me && c.me.name) || cur0.word('playerDefault'), rival: rivalName() });
  let cur0 = { word: (k) => k };
  const SOf = (c) => (c.replay ? c.replay.S : c.run && c.run.story && c.run.story[id] ? c.run.story[id] : c.pre ? c.pre.S : null);
  function bind(c, api, fx) { cur0 = api; cur = { c, S: SOf(c), names: names(c), given: [], replay: !!c.replay, fx, live: true /* (corner) the player's own walk: the money hook is the run's */ }; return cur.S; }

  /** the script a beat's trigger runs (file offset; -1 none) */
  function beatScript(b, S, trig = b.trigger) {
    const m = world.map(b.map.group, b.map.num), ev = m.events;
    if ('script' in trig) return trig.script;
    if ('object' in trig) { const o = ev.objects.find((x) => x.localId === trig.object); return o ? addrOf(o.script) : -1; }
    if ('coord' in trig) { const o = ev.coords[trig.coord]; return o ? addrOf(o.script) : -1; }
    if ('bg' in trig) { const o = ev.bgs[trig.bg]; return o ? addrOf(o.data) : -1; }
    if ('mapScript' in trig) {
      for (const e of town.mapScripts(b.map)) if (e.type === trig.mapScript.type && e.table) { const r = e.table.find((q) => q.var === trig.mapScript.var && q.value === trig.mapScript.value); if (r) return r.script; }
      return -1;
    }
    return -1;
  }
  /** where a beat's trigger stands (a scratch overworld for its headless run is loaded there) */
  function beatAt(b, trig = b.trigger) {
    const ev = world.map(b.map.group, b.map.num).events;
    let x = 0, y = 0, dir = 'up';
    // [story:full-2] a person or a sign is talked to from a tile the player can stand on: below it, else above, left, right (the Celadon Mansion's
    // old lady sits behind a table: "below her" was inside it, and a run settled there could not walk out)
    const beside = (o) => { const m = world.map(b.map.group, b.map.num); for (const [dx, dy, d] of [[0, 1, 'up'], [0, -1, 'down'], [-1, 0, 'right'], [1, 0, 'left']]) if (m.walkable(o.x + dx, o.y + dy)) return [o.x + dx, o.y + dy, d]; return [o.x, o.y + 1, 'up']; };
    if ('object' in trig) { const o = ev.objects.find((q) => q.localId === trig.object); if (o) [x, y, dir] = beside(o); }
    else if ('coord' in trig) { const o = ev.coords[trig.coord]; if (o) { x = o.x; y = o.y; } }
    else if ('bg' in trig) { const o = ev.bgs[trig.bg]; if (o) [x, y, dir] = beside(o); }
    else if (ev.warps[0]) { x = ev.warps[0].x; y = ev.warps[0].y; }
    return { map: { ...b.map }, x, y, dir };
  }
  const stops = [];                  // commands a headless run met that the VM does not know (the decode test wants none)
  /** a beat run to its end with nothing shown (settle / migration / world-map stage clears): battles answered by `won(stageIndex)` */
  function runBeat(S, b, { pick = null, won = () => true, run = null } = {}) {
    let trig = b.trigger;
    if (b.pick && pick !== null && b.pick[String(pick)] !== undefined) trig = { object: b.pick[String(pick)] };
    const addr = beatScript(b, S, trig);
    if (addr <= 0) return { stop: 'noscript' };
    const ow = town.enter(S, beatAt(b, trig), { fadeIn: false });
    const ctx = 'object' in trig ? { talked: trig.object, facing: 2 } : { facing: 2 };
    // [story:full-2] the hooks (the story bag, the party) read the state being run and ITS run (`run`: the party a field move is checked on), never
    // the model of the last call (a stale one answered Cut's checkpartymove from another run's party)
    const keep = cur; cur = { c: { run }, S, names: keep ? keep.names : { player: '', rival: '' }, given: [], replay: false, fx: [] };
    // [story:parts] b.answers: the answers, in order, a headless run gives the beat's choices -- a list (a quiz whose ROM default asks again: Blackthorn's
    // Elder) and, [story:johto-2], a yes / no box (Goldenrod's Radio Quiz: the ROM's own right answers); a yes / no box past the list answers YES
    const ans = Array.isArray(b.answers) ? b.answers.slice() : null;
    const answer = (w) => (w.choice === 'starter' ? Math.max(0, w.values.indexOf(pick)) : ans && ans.length ? ans.shift() | 0 : w.choice === 'yesno' ? 1 : w.def | 0);   // the run's own starter
    const battle = (w) => { const i = trainerStage.get(w.tb ? w.tb.trainer : -1); return i === undefined || won(i) ? 'won' : null; };
    let r = town.runHeadless(ow, S, addr, ctx, { trig, follow: false, answer, battle });
    // [story:full-2] a beat's `chain`: the triggers the player sets off next on the same map, run on at once (no map load between: the temp flags a
    // scene set for the next one stay, as when it is walked -- Bill's TELEPORTER: talk to him, run the PC, talk to him again)
    for (const t of b.chain || []) {
      if (r && r.stop) break;
      const a2 = beatScript({ ...b, trigger: t }, S, t);
      if (a2 <= 0) continue;
      r = town.runHeadless(ow, S, a2, 'object' in t ? { talked: t.object, facing: 2 } : { facing: 2 }, { trig: t, follow: false, answer, battle });
    }
    cur = keep;
    r.at = { map: { ...ow.map }, x: ow.player.x, y: ow.player.y, dir: ow.player.dir };
    if (!S.seen.includes(b.id)) S.seen.push(b.id);
    for (const e of ow.events || []) if (e.type === 'stop') stops.push({ beat: b.id, pc: e.pc, op: e.op });
    return r;
  }
  function freshStory(seed) {
    const S = newStory(seed);
    const ow = town.enter(S, beatFile.start, { fadeIn: false });
    if (ops.newGame > 0) town.runHeadless(ow, S, ops.newGame, {}, { follow: false });
    S.chapterId = null; S.at = clone(beatFile.start); S.items = {};
    return S;
  }
  // (the full merge: story x ow-sight) a won stage flags its `storyTrainers` too: their overworld battle IS the stage (Sprout Tower 2F's Sage 222 for
  // sprout2), so once it is won they are beaten -- unflagged, trainer sight had Sage 222 spot the player and hand the won stage off again (a save
  // that won it on the world map, or settled on CONTINUE). repair() runs this for every won stage on CONTINUE, so older saves get the flags too
  function setStageFlags(S, i) { for (const t of stageTrainers(i).concat(manifest.stages[i] && manifest.stages[i].storyTrainers || [])) flagSet(S, ops.trainerFlag(t), true); }

  /* ---- THE ROM'S POST-BATTLE SCRIPT: ONCE, BY EVERY PATH (owner, v1.0.3: "I got the bolderbadge and the guyu blocking to cerulean is still bringin
   * me to brock") ---- A won trainerbattle goes on in the ROM's continue script (its cont pointer; a scripted battle of type 3 / 9: the script after
   * the command). Brock's sets Pewter's scene var (0x406C = 1): the gym guide's coord events (var == 0) stop, the Running Shoes ones (var == 1)
   * start. The overworld's own script runs it when the battle is handed back (battleDone). A stage won on the world map, or an overworld battle whose
   * page was reloaded before the hand-back (in battle, or on the result screens), used to lose it: the world map set the trainer flags FIRST, so the
   * headless trainerbattle took the "already beaten" branch and never the continue script, and a reload dropped the waiting overworld script. Now:
   * a first win on the world map plays the beat with its battle won (as settle does); anything else runs the continue script only when its effects
   * are missing from the state (a save of v1.0.0-1.0.3: CONTINUE repairs it); S.post lists the stages done this way, so it never runs twice. */
  const STORY_VAR = (v) => v >= 0x4010 && v < 0x4100;            // the saved vars (script_vm.js isVar) without the map's temps 0x4000-0x400F (town.js)
  const TEMP_FLAG = (f) => f < 0x20;                              // town.js: temp flags 0x01-0x1F are cleared on every map change
  const postsMemo = new Map();
  /** the trainerbattle commands of stage i's battle beats (a static walk of each beat's script: nothing is run) -> [{ b, trig, addr: post script }] */
  function postsOf(i, pick) {
    const key = i + ':' + pick;
    if (postsMemo.has(key)) return postsMemo.get(key);
    const want = new Set(stageTrainers(i)), out = [];
    for (const b of B.beats) {
      if (b.kind !== 'battle' || !b.stage || stageIdx(b.stage) !== i) continue;
      const trig = b.pick && pick !== null && b.pick[String(pick)] !== undefined ? { object: b.pick[String(pick)] } : b.trigger;
      const addr0 = beatScript(b, null, trig); if (addr0 <= 0) continue;
      const seen = new Set(), q = [addr0];
      while (q.length && seen.size < 4000) {
        let pc = q.shift();
        while (pc > 0 && pc < rom.length && !seen.has(pc)) {
          seen.add(pc);
          const d = ops.args(rom, pc); if (!d) break;
          const nm = d.name, a = d.a || [];
          if (nm === 'trainerbattle' && a[0] && want.has(a[0].trainer)) {
            const t = a[0], post = t.cont > 0 ? t.cont : (t.type === 9 || t.type === 3 ? t.next : -1);
            if (post > 0 && !out.some((o) => o.addr === post)) out.push({ b, trig, addr: post });
          }
          if ((nm === 'goto' || nm === 'call') && a[0] > 0) q.push(a[0]);
          if ((nm === 'goto_if' || nm === 'call_if') && a[1] > 0) q.push(a[1]);
          if (ops.terminal(nm) && !nm.endsWith('_if')) break;
          pc = d.next;
        }
      }
    }
    postsMemo.set(key, out);
    return out;
  }
  /** run a post-battle script headless where its beat stands (the town's hooks act on `cur`: a scratch state runs with nothing given) */
  function runPost(S, p) {
    const ow = town.enter(S, beatAt(p.b, p.trig), { fadeIn: false });
    const ctx = 'object' in p.trig ? { talked: p.trig.object, facing: 2 } : { facing: 2 };
    town.runHeadless(ow, S, p.addr, ctx, { trig: p.trig, follow: false, answer: (w) => (w.choice === 'yesno' ? 1 : w.def | 0), battle: () => 'won' });
  }
  function scratch(S2, f) { const keep = cur; cur = { ...(cur || { c: {}, names: { player: '', rival: '' }, fx: [] }), S: S2, given: [], replay: true }; try { f(); } finally { cur = keep; } }
  /** the script's effects are missing from S: running it moves a story var forward (none back) or sets a flag that is not set */
  function postMissing(S, p) {
    const A = clone(S), Z = clone(S);
    scratch(A, () => town.enter(A, beatAt(p.b, p.trig), { fadeIn: false }));    // (the map's own load scripts, on both sides of the comparison)
    scratch(Z, () => runPost(Z, p));
    let up = false, down = false, fl = false;
    for (const k of new Set([...Object.keys(A.vars), ...Object.keys(Z.vars)])) { const v = +k; if (!STORY_VAR(v)) continue; const x = varRaw(A, v), y = varRaw(Z, v); if (y > x) up = true; else if (y < x) down = true; }
    for (const k of Object.keys(Z.flags)) { const f = +k; if (!TEMP_FLAG(f) && flagGet(Z, f) && !flagGet(A, f)) fl = true; }
    return !down && (up || fl);
  }
  const markPost = (S, i) => { const sid = stageIds[i]; if (!sid) return; S.post = S.post || []; if (!S.post.includes(sid)) S.post.push(sid); };
  /** stage i won: its ROM post-battle script has run on S (run now when its effects are missing) -> true when it ran here */
  function ensurePost(S, i, pick) {
    if ((S.post || []).includes(stageIds[i])) return false;
    if (manifest.stages[i] && manifest.stages[i].side === true) { markPost(S, i); return false; }   // (merge story) [story:side] a side stage's scripts are its side chapter's, walked by the player
    let ran = false;
    for (const p of postsOf(i, pick)) if (postMissing(S, p)) { runPost(S, p); ran = true; }
    markPost(S, i);
    return ran;
  }
  /** every stage the run has won: its trainers beaten, its post-battle script run (once) -> true when anything changed the story */
  function repair(c, api = cur0, fx = []) {
    const S = SOf(c); if (!S || !c.run || c.replay) return false;
    bind(c, api, fx);
    let ran = false;
    for (let i = 0; i < Math.min(c.run.cleared | 0, stageIds.length); i++) { setStageFlags(S, i); if (ensurePost(S, i, c.run.starter)) { ran = true; fx.push({ type: 'storyRepaired', stage: stageIds[i] }); } }
    if (ran) {
      for (const ch of B.chapters) if (!S.done.includes(ch.id) && B.done(ch, S)) S.done.push(ch.id);
      const a = B.active(S); S.chapterId = a ? a.id : null; S.chapter = a ? B.chapters.indexOf(a) : B.chapters.length;
      if (a && a.start && !(S.at && inArea(a.area, S.at.map))) S.at = clone(a.start);
    }
    return ran;
  }

  /** THE MIGRATION / SKIP: a run with `cleared` stages won and no story state (a save of schema 1-4) -> the story state a player who played to there
   *  would have: every beat before the first stage still to win, in order, run headless; the stages' trainers beaten. Pure (the ROM's scripts). */
  function settle(run) {
    // [story:johto-2] the hooks see the settled story while it runs (the bag: a ROM `checkitem` of an item an earlier beat gave -- Route 36's
    // Squirtbottle -- answers as the player's bag would; before, the hooks saw no state and every checkitem failed)
    const prev = cur;
    try { return settle0(run); } finally { cur = prev; }
  }
  function settle0(run) {
    const k = run.cleared | 0, S = freshStory(run.seed || 1);
    cur = { c: {}, S, names: { player: '', rival: rivalName() }, given: [], replay: false, fx: [] };   // [story:johto-2]
    let lastAt = null;
    const openAt = B.chapters.findIndex((ch) => !ch.optional /* [story:side] a side chapter's stages never hold the main story */ && (ch.stages || []).some((sid) => stageIdx(sid) >= k));
    for (let ci = 0; ci < B.chapters.length; ci++) {
      const ch = B.chapters[ci];
      if (openAt >= 0 && ci > openAt) break;
      if (ch.optional) continue;                                   // [story:parts] a side chapter is never settled: it is the player's to walk
      for (const b of ch.beats || []) {
        if (b.optional) continue;
        const si = b.stage ? stageIdx(b.stage) : -1;
        if (ci === openAt && si >= k) break;                       // the first battle still to win: the story stops before it
        const r = runBeat(S, b, { pick: run.starter, won: (i) => i < k, run });
        if (r && r.at) lastAt = { ch: ch.id, at: r.at };
      }
      if (ci !== openAt && B.done(ch, S) && !S.done.includes(ch.id)) S.done.push(ch.id);
    }
    for (let i = 0; i < k; i++) setStageFlags(S, i);
    // (merge: the Pewter fix) every stage settled here has had its battle beats run with the battle won -- its post-battle script with them: recorded, so the
    // repair never runs it a second time (a script that counts -- addvar: Morty's 0x4090, the Kimono Girls' 0x4052 -- would move on twice)
    for (let i = 0; i < Math.min(k, stageIds.length); i++) if (!(manifest.stages[i] && manifest.stages[i].side === true)) markPost(S, i);
    const a = B.active(S);
    S.chapterId = a ? a.id : null;
    S.chapter = a ? B.chapters.indexOf(a) : B.chapters.length;
    S.at = a && lastAt && lastAt.ch === a.id && inArea(a.area, lastAt.at.map) ? lastAt.at : a && a.start ? clone(a.start) : null;   // mid-chapter: where its last beat ended
    return S;
  }

  /* ---- entering the overworld ---- */
  const areaOf = (ch) => (ch && ch.walk ? ch.area : null);
  function enterAt(c, at, ch) {
    const S = SOf(c);
    c.ow = town.enter(S, at, { area: areaOf(ch) });
    c.ow.events = [];
    c.owMenu = null; c.owNote = null;
  }
  function card(c, ch, then) {
    const n = B.chapters.indexOf(ch) + 1, S = SOf(c);
    if (S) { S.carded = S.carded || []; if (!S.carded.includes(ch.id)) S.carded.push(ch.id); }
    c.card = { ch: ch.id, n, then, t: 0, section: ch.title.section };
    c.scene = 'card';
  }
  function newGame(c, api, fx) {
    const S = freshStory(c.seed || 1);
    c.pre = { S }; c.replay = null;
    const ch = B.active(S);
    S.chapterId = ch.id; S.chapter = 0;
    enterAt(c, ch.start, ch);
    card(c, ch, 'ow');
    fx.push({ type: 'storyStart', region: id, chapter: ch.id });
  }
  /** [story:k3] SITE CHOICE: a legendary is fought WHERE IT STANDS -- the battle field is cut from the overworld map the scene runs on: the player's
   *  cell, the Pokemon's (the object or sign the player faces; else the nearest shown object: a coord event's), the rect around both (at most
   *  15 x 13, inside the map). The Pokemon stands on the nearest open cell when its own is a wall (a statue). -> { map, rect, player, foe } | null */
  function legendField(ow) {
    if (!ow || !ow.map) return null;
    const m = world.map(ow.map.group, ow.map.num), p = ow.player, D = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[p.dir] || [0, 1];
    const open = (x, y) => m.inside(x, y) && !m.collision[y * m.width + x] && !(x === p.x && y === p.y);
    const fx0 = p.x + D[0], fy0 = p.y + D[1], shown = (ow.objs || []).filter((o) => o.vis && !o.gone);
    let foe = shown.find((o) => o.x === fx0 && o.y === fy0) || null;
    if (!foe && !(m.inside(fx0, fy0) && m.collision[fy0 * m.width + fx0])) foe = shown.slice().sort((a, b) => (Math.abs(a.x - p.x) + Math.abs(a.y - p.y)) - (Math.abs(b.x - p.x) + Math.abs(b.y - p.y)))[0] || null;
    let [fx, fy] = foe ? [foe.x, foe.y] : [fx0, fy0];
    if (!open(fx, fy)) {
      const seen = new Set([fx + ',' + fy]), q = [[fx, fy]]; let hit = null;
      while (q.length && !hit) { const [x, y] = q.shift(); for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) { const nx = x + dx, ny = y + dy, k = nx + ',' + ny; if (seen.has(k) || !m.inside(nx, ny) || Math.abs(nx - fx) + Math.abs(ny - fy) > 6) continue; seen.add(k); if (open(nx, ny)) { hit = [nx, ny]; break; } q.push([nx, ny]); } }
      if (!hit) return null;
      [fx, fy] = hit;
    }
    // [story:surf] a player surfing up to a Pokemon on the water (DREAD MOUNTAIN's KYOGRE): the side enters from the nearest shore, so a unit that
    // cannot swim has ground to stand on
    let px = p.x, py = p.y;
    const wet = (x, y) => (ops.waterBehaviors || []).includes(m.behavior[y * m.width + x]);
    if (m.inside(px, py) && wet(px, py)) {
      const seen = new Set([px + ',' + py]), q = [[px, py]]; let hit = null;
      while (q.length && !hit) { const [x0, y0] = q.shift(); for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) { const nx = x0 + dx, ny = y0 + dy, k = nx + ',' + ny; if (seen.has(k) || !m.inside(nx, ny) || m.collision[ny * m.width + nx]) continue; seen.add(k); if (!wet(nx, ny) && Math.abs(nx - fx) + Math.abs(ny - fy) <= 20) { hit = [nx, ny]; break; } q.push([nx, ny]); } }
      if (hit) [px, py] = hit;
    }
    const span = (a, b, size, max) => { const w = Math.min(max, Math.max(size, Math.abs(a - b) + 3)); let s = Math.round((a + b) / 2 - w / 2); s = Math.max(0, Math.min(s, max - w)); return [s, w]; };
    const [x, w] = span(px, fx, 15, m.width), [y, h] = span(py, fy, 13, m.height);
    if (!(px >= x && px < x + w && fx >= x && fx < x + w && py >= y && py < y + h && fy >= y && fy < y + h)) return null;
    return { map: { group: ow.map.group, num: ow.map.num }, rect: { x, y, w, h }, player: [px, py], foe: [fx, fy] };
  }
  /** the chapters that may be walked at a world node now (the world map's STORY row) */
  function storyRows(c, nodeId) {
    const S = SOf(c); if (!S) return [];
    const a = B.active(S);
    return [...(a && a.walk && a.node === nodeId ? [a] : []), ...B.sides(S).filter((ch) => ch.node === nodeId)];   // [story:parts] + the side chapters here
  }
  function marks(c) {
    const S = SOf(c); if (!S) return new Set();
    const a = B.active(S);
    return new Set(a && a.node ? [a.node] : []);
  }
  /** (playtest M4) STORY picked at a world-map town: the player starts in that town (one step below its POKeMON CENTER door, the door the game
   *  puts you at when you leave it; else below its first warp), not where the chapter's last scene ended (Oak's lab, a route away) */
  function nodeSpot(a, nodeId) {
    const n = nodeOf(nodeId);
    if (!n || !n.maps || !n.maps.length) return null;
    const mp = { group: n.maps[0][0], num: n.maps[0][1] };
    if (!inArea(a.area, mp)) return null;
    let m = null; try { m = world.map(mp.group, mp.num); } catch (_e) { m = null; }
    const ws = (m && m.events && m.events.warps) || [];
    const c = n.center && ws.find((q) => q.destGroup === n.center.group && q.destNum === n.center.num);
    // [playtest:oldsave] a route or a cave has no Pokemon Center: its first warp is used, and the tile beside it that the player can stand on (below
    // first, as at a door) -- Union Cave's first ladder had a wall below it, so an old save there came back in the player's bedroom instead
    const water = ops.waterBehaviors || [];
    for (const w of c ? [c] : ws) for (const [dx, dy, dir] of [[0, 1, 'down'], [0, -1, 'up'], [-1, 0, 'left'], [1, 0, 'right']]) {
      const x = w.x + dx, y = w.y + dy, i = y * m.width + x;
      if (!m.inside(x, y) || m.collision[i] || water.includes(m.behavior[i]) || ws.some((q) => q.x === x && q.y === y)) continue;
      return { map: mp, x, y, dir };
    }
    return null;
  }
  /** (the water fix, the owner: "Hitting story button in cerulean city before beating the rival spawns you in the water... it has be soft locked now") a
   *  saved place the player could not walk from: no map, outside it, a wall that is no warp (a door the player stands in after a warp is one), water
   *  the story cannot SURF on yet (town.js blockedAt's rule), or a tile shut in by those with no warp and no map edge to leave by. -> true when it is */
  function stuckAt(S, at) {
    if (!at || !at.map || !Number.isInteger(at.x) || !Number.isInteger(at.y)) return true;
    let m = null; try { m = world.map(at.map.group, at.map.num); } catch (_e) { m = null; }
    if (!m || !m.inside(at.x, at.y)) return true;
    const water = ops.waterBehaviors || [], surf = !!(ops.surfItem && S && S.items && (S.items[String(ops.surfItem)] | 0) > 0);
    const warp = new Set(((m.events && m.events.warps) || []).map((w) => w.x + ',' + w.y));
    const shut = (x, y) => { const i = y * m.width + x; return (m.collision[i] && !warp.has(x + ',' + y)) || (water.includes(m.behavior[i]) && !(surf && m.behavior[i] !== ops.waterfallBehavior)); };
    if (shut(at.x, at.y)) return true;
    const seen = new Set([at.x + ',' + at.y]), q = [[at.x, at.y]];
    while (q.length) {
      const [x, y] = q.shift();
      if (warp.has(x + ',' + y) || x === 0 || y === 0 || x === m.width - 1 || y === m.height - 1 || seen.size > 8) return false;
      for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) { const nx = x + dx, ny = y + dy, k = nx + ',' + ny; if (seen.has(k) || !m.inside(nx, ny) || shut(nx, ny)) continue; seen.add(k); q.push([nx, ny]); }
    }
    return true;
  }
  /** [playtest:oldsave] the player cannot reach a warp or a map edge that leads on from where `ow` stands: every walkable cell of the map searched (the
   *  cells a script has laid -- ow.tiles -- as town.js; objects, heights and ledges are left out, so this says walled-in only when no step could leave) */
  function walledIn(ow, S) {
    if (!ow || !ow.map || !ow.player) return false;
    let m = null; try { m = world.map(ow.map.group, ow.map.num); } catch (_e) { m = null; }
    if (!m || !m.inside(ow.player.x, ow.player.y)) return false;
    const water = ops.waterBehaviors || [], surf = !!(ops.surfItem && S && S.items && (S.items[String(ops.surfItem)] | 0) > 0);
    const warp = new Set(((m.events && m.events.warps) || []).map((w) => w.x + ',' + w.y));
    let con = []; try { con = mapConnections(rom, ops, ow.map.group, ow.map.num) || []; } catch (_e) { con = null; }
    if (con === null) return false;
    const dirs = new Set(con.map((k) => k.dir));
    const shut = (x, y) => { const i = y * m.width + x, t = ow.tiles && ow.tiles[x + ',' + y]; return ((t ? t.c : m.collision[i]) && !warp.has(x + ',' + y)) || (water.includes(m.behavior[i]) && !(surf && m.behavior[i] !== ops.waterfallBehavior)); };
    const seen = new Set([ow.player.x + ',' + ow.player.y]), q = [[ow.player.x, ow.player.y]];
    while (q.length) {
      const [x, y] = q.shift();
      if (warp.has(x + ',' + y) || (y === 0 && dirs.has('up')) || (y === m.height - 1 && dirs.has('down')) || (x === 0 && dirs.has('left')) || (x === m.width - 1 && dirs.has('right'))) return false;
      for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) { const nx = x + dx, ny = y + dy, k = nx + ',' + ny; if (seen.has(k) || !m.inside(nx, ny) || shut(nx, ny)) continue; seen.add(k); q.push([nx, ny]); }
    }
    return true;
  }
  /** the first of `places` the player can walk from (stuckAt) -> a copy, or null */
  const firstFree = (S, ...places) => { for (const p of places) if (p && !stuckAt(S, p)) return clone(p); return null; };
  function enterNode(c, nodeId, api, fx, { atNode = false, chapter: chapterId = null } = {}) {
    const S = SOf(c); repair(c, api, fx); bind(c, api, fx); held.clear(); edgeAt = null;   // (merge: the Pewter fix) every won stage's ROM post-battle script run once
    // [story:parts] a side chapter named by the STORY row: walked from its start; the world map again when its `until` holds (progress)
    const side = chapterId ? B.sides(S).find((ch) => ch.id === chapterId && ch.node === nodeId) : null;
    if (side) {
      S.side = side.id;
      // [playtest:sides] a side story left halfway (WORLD MAP, or a save and CONTINUE) is walked on from where it was left, not from its start: the
      // SEVII trip left on ONE ISLAND before CELIO's TRI-PASS came back at CINNABAR with BILL gone and no ferry, and could never be finished
      const was = S.sideAt && S.sideAt.chapter === side.id && S.sideAt.map && inArea(side.area, S.sideAt.map) && !stuckAt(S, S.sideAt) ? S.sideAt : null;
      enterAt(c, was ? { map: { ...was.map }, x: was.x, y: was.y, dir: was.dir } : side.start || beatFile.start, side);
      c.scene = 'ow';
      if (!(S.carded || []).includes(side.id)) card(c, side, 'ow');
      fx.push({ type: 'storyEnter', chapter: side.id, side: true });
      return true;
    }
    S.side = null;
    const a = B.active(S);
    if (!a || !a.walk) return false;
    // only for a chapter with no start of its own (a chapter's designed start, e.g. Violet's gate with its EXP. SHARE scene, is never bypassed)
    const here = atNode && !a.start && S.at && inArea(a.area, S.at.map) && !(nodeOf(nodeId) || { maps: [] }).maps.some((q) => q[0] === S.at.map.group && q[1] === S.at.map.num) ? nodeSpot(a, nodeId) : null;
    // [playtest:oldsave] a place outside the chapter's maps and no start of its own: the chapter's town (an older save settled on CONTINUE has no place,
    // and the file's start -- the player's bedroom in New Bark -- left a Union Cave, Route 34 or Morty chapter a whole region away)
    const home = (p) => !!(p && p.map && beatFile.start && beatFile.start.map && p.map.group === beatFile.start.map.group && p.map.num === beatFile.start.map.num);
    let at = here || (S.at && inArea(a.area, S.at.map) ? S.at : a.start || (S.at && !home(S.at) ? S.at : null) || nodeSpot(a, nodeId) || S.at || beatFile.start);
    // (the water fix) a saved place the player cannot walk from (water: the Cerulean report) is never entered: the chapter's own start, else the town's
    // spot, else the file's start -- and the save is mended there, so a run already stuck that way walks again on its next STORY / CONTINUE
    if (stuckAt(S, at)) {
      const to = firstFree(S, a.start, nodeSpot(a, nodeId), beatFile.start);
      if (to) { fx.push({ type: 'storyUnstuck', from: clone(at), to: clone(to), chapter: a.id }); at = to; S.at = clone(to); }
    }
    enterAt(c, at, a);
    // [playtest:oldsave] a place walled in on every side (an older save settled on Clair's platform: the Gym's bridges are the player's own boulders,
    // never pushed in that run) where nothing of the chapter is left to do: the chapter's town instead, and the save mended there
    if (walledIn(c.ow, S) && !(a.beats || []).some((b) => !b.optional && !S.seen.includes(b.id) && b.map && b.map.group === c.ow.map.group && b.map.num === c.ow.map.num)) {
      const to = firstFree(S, a.start, nodeSpot(a, nodeId), beatFile.start);
      if (to && !(to.map.group === at.map.group && to.map.num === at.map.num && to.x === at.x && to.y === at.y)) { fx.push({ type: 'storyUnstuck', from: clone(at), to: clone(to), chapter: a.id }); at = to; S.at = clone(to); enterAt(c, at, a); }
    }
    c.scene = 'ow';
    if (!(S.carded || []).includes(a.id)) card(c, a, 'ow');            // a chapter's first steps open on its card
    fx.push({ type: 'storyEnter', chapter: a.id });
    return true;
  }
  /** a world-map stage row is held back while the chapter that gates it is still being played */
  function stageOpen(c, i) {
    const S = SOf(c); if (!S) return true;
    return !B.stageGate(stageIds[i], S);
  }

  /* ---- (the Nugget Bridge fix; the owner: "I am able to get a nugget over and over and the rocket member keeps saying join rocket over and over and
     the game says "not yet" soft locked again") a step trigger whose battle was refused (its stage comes later: Route 24's Rocket is the next chapter's
     boss) is held while that stage still waits: one step back and the note, not the ROM's scene again. Kept for this walk only (every STORY / CONTINUE
     starts fresh), and dropped as soon as the stage may be fought. ---- */
  const held = new Map();
  const coordKey = (m, ci) => m.group + '.' + m.num + '#' + ci;
  function holdCoord(ow, S, ci) {
    const c = cur && cur.c, k = coordKey(ow.map, ci);
    if (!held.has(k) || !c || !c.run || (cur && cur.replay)) return false;
    const i = held.get(k);
    if (i <= c.run.cleared || sideOpen(i, S)) { held.delete(k); return false; }
    return true;
  }
  /** NOT YET, and when the stage is another chapter's: "FINISH THIS CHAPTER FIRST" (Cerulean's Misty before the bridge's Rocket) */
  function laterNote(i, S, api) {
    const a = api.word('storyLater'), ch = B.chapters.find((x) => (x.stages || []).includes(stageIds[i]));
    const here = S && (S.side || S.chapterId);
    return ch && here && ch.id !== here ? { text: a, lines: [a, api.word('storyLaterChapter')] } : { text: a };
  }

  /* ---- [playtest:edge] (the owner: "look for more issues like the nugget rocket, getting stuck on brock and the path to cerulean, places that feel like
     its soft locked") a step off the chapter's maps -- a route's end, a door, a YES that sails away -- was refused with no word: the player walked into
     nothing and stood. Now a note says why, once for that spot (one more push against it says nothing; a step elsewhere and back says it again):
     NOT YET + FINISH THIS CHAPTER FIRST where a chapter of the story still to come walks there (a side chapter is the world map's), else THE STORY IS NOT THIS WAY + where the world map is (once there is a run: its START menu has WORLD MAP). ---- */
  let edgeAt = null;
  function edgeNote(c, e, api, fx) {
    if (c.replay || !c.ow) return;
    const o = c.ow, k = o.map.group + '.' + o.map.num + '@' + o.player.x + ',' + o.player.y + (e.choice ? '?' : o.player.dir);
    if (k === edgeAt) return;
    edgeAt = k;
    const S = SOf(c), here = S && (S.side || S.chapterId), to = e.to;
    const later = !!to && B.chapters.some((ch) => ch.id !== here && !ch.optional && Array.isArray(ch.area) && !(S && S.done || []).includes(ch.id) && inArea(ch.area, to));
    const lines = later ? [api.word('storyLater'), api.word('storyLaterChapter')] : c.run ? [api.word('storyEdge'), api.word('storyEdgeWorld')] : [api.word('storyEdge')];   // (no run yet: no WORLD MAP row)
    c.owNote = { text: lines[0], lines };
    fx.push({ type: 'storyEdge', to: to || null, later });
  }

  function handle(c, evs, api, fx) {
    const S = cur.S;
    for (const e of evs) {
      if (e.type === 'battle' && e.tb && e.tb.wild) {             // [story:legend] a legendary's battle (special 0x138): a WILD battle of that one Pokemon
        const node = (B.chapterOf(S.side || S.chapterId) || {}).node;
        if (c.replay) { handle(c, town.battleDone(c.ow, S, 'won'), api, fx); continue; }
        if (!c.run || !api.toWild || !node || !api.toWild(node, [{ species: e.tb.wild.species, level: e.tb.wild.level }], { recruit: !e.tb.resultVar /* [story:full-2] the Tower ghost */, field: legendField(c.ow) /* [story:k3] its own field */ })) {
          // [story:wild] (v3 merge) a zone whose beat file has a `wildJoin` list (Johto's Rockets' span: the red Gyarados, the hideout's Electrodes)
          // and no wild field on the chapter's node: the ROM script goes on as after a won battle, and a species the list names joins the run (the
          // recruit path: only while the roster has room); any other is passed as beaten
          if (c.run && Array.isArray(beatFile.wildJoin)) {
            const w = e.tb.wild, r = town.battleDone(c.ow, S, 'won');
            const joined = wildJoin.has(w.species) && c.run.roster.length < MAX_ROSTER;
            if (joined) api.addMember(w.species, w.level);
            fx.push({ type: 'storyWild', species: w.species, level: w.level, joined });
            handle(c, r, api, fx); continue;
          }
          c.owNote = { text: api.word('storyNoStage') };
          handle(c, town.battleDone(c.ow, S, 'refuse'), api, fx); continue;
        }
        c.owBattle = { wild: true };
        fx.push({ type: 'storyWild', species: e.tb.wild.species, level: e.tb.wild.level, node });   // CATCH HOOK: tactics-catch replaces the recruit offer here
        return;
      }
      if (e.type === 'battle') {
        const i = trainerStage.has(e.tb.trainer) ? trainerStage.get(e.tb.trainer) : -1;
        if (c.replay) { const r = town.battleDone(c.ow, S, 'won'); handle(c, r, api, fx); continue; }
        if (i < 0 && noStage.has(e.tb.trainer)) { const r = town.battleDone(c.ow, S, 'won'); fx.push({ type: 'storyNoStage', trainer: e.tb.trainer }); handle(c, r, api, fx); continue; }
        // (ow-sight) a ROM trainer that is no stage's: fought where it stands (its ROM party and lines, a field cut around it), once (its ROM flag)
        if (i < 0 && c.run && api.toTrainer) {
          const spec = trainerSpec(c, e);
          if (spec && canFight(spec.id, spec.at)) {
            c.owBattle = { trainer: spec.id };
            api.toTrainer(spec);
            fx.push({ type: 'storyBattle', stage: -1, trainer: spec.id, kind: 'trainer' });
            return;
          }
        }
        if (!c.run || i < 0 || (i > c.run.cleared && !sideOpen(i, S))) {   // [story:side]
          const t = c.ow && c.ow.trig;
          if (i >= 0 && t && 'coord' in t) held.set(coordKey(c.ow.map, t.coord), i);   // (the Nugget Bridge fix) this step trigger is held while the stage waits
          const r = town.battleDone(c.ow, S, 'refuse');
          c.owNote = i < 0 ? { text: api.word('storyNoStage') } : laterNote(i, S, api);
          fx.push({ type: 'storyRefused', stage: i, trainer: e.tb.trainer });
          handle(c, r, api, fx); continue;
        }
        c.owBattle = { stage: i, trainer: e.tb.trainer };   // (the full merge) + the trainer fought (stageCleared: its own beat is played)
        api.toDeploy(i);
        fx.push({ type: 'storyBattle', stage: i, trainer: e.tb.trainer });
        return;
      }
      if (e.type === 'held') { const i = held.get(coordKey(e.map, e.coord)); c.owNote = laterNote(i, S, api); fx.push({ type: 'storyRefused', stage: i, held: true, coord: e.coord }); continue; }   // (the Nugget Bridge fix)
      if (e.type === 'bump') { if (e.why === 'area') edgeNote(c, e, api, fx); continue; }   // [playtest:edge]
      if (e.type === 'stepped') { edgeAt = null; if (owStep(c, e, api, fx)) return; continue; }   // [ow-wild]
      if (e.type === 'map') { owMapChanged(c, e); continue; }                    // [ow-wild] the escape warp
      if (e.type === 'heal') api.heal();
      else if (e.type === 'menu') c.owMenu = { cur: 0 };
      else if (e.type === 'chronicle') { if (!(api.useRegistered && api.useRegistered())) openChron(c, 'ow'); }   // [bag] SELECT: the registered item first
      else if (e.type === 'audio') fx.push({ type: 'owAudio', kind: e.kind, id: e.id, region: id });
      else if (e.type === 'credits') startCredits(c, fx);                                // [credits]
      else if (e.type === 'slots') startSlots(c, e.machine, fx);
      else if (e.type === 'roulette') startRoulette(c, fx);                             // (roulette)
      else if (e.type === 'vflip') startVflip(c, fx);                                   // (vflip)                         // (slots)
      else if (e.type === 'seen') fx.push({ type: 'storyBeat', beat: e.beat });
      else if (e.type === 'stop') fx.push({ type: 'storyStop', pc: e.pc, op: e.op });
    }
    for (const g of cur.given) {
      if (!c.run) { api.createRun(g.species, g.level, S); c.pre = null; fx.push({ type: 'newRun', starter: g.species, region: id }); }
      else api.addMember(g.species, g.level);
    }
    cur.given = [];
    progress(c, api, fx);
  }
  /** (ow-sight) site choice: a stage trainer spots the player only when its stage's story battle beat may run (every beat it `requires` seen), so
   *  sight never runs a stage ahead of the story's own order (Sprout Tower 3F: the Sages' line crosses the stairs, the rival's scene comes first) */
  function storyReady(si, S) {
    const sid = stageIds[si], bs = B.beats.filter((b) => b.kind === 'battle' && b.stage === sid);
    return !bs.length || !S || bs.some((b) => (b.requires || []).every((r) => (S.seen || []).includes(r)));
  }
  /** (ow-sight) the battle record's trainer of a trainerbattle event: { id, at (the command's offset), map, obj, rect, player, foe } or null */
  function trainerSpec(c, e) {
    const ow = c.ow; if (!ow || !(e.at > 0)) return null;
    const m = world.map(ow.map.group, ow.map.num), o = ow.objs.find((q) => q.id === e.obj) || null;
    const p = [ow.player.x, ow.player.y];
    const DXY = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] }, fd = DXY[ow.player.dir] || [0, 1];
    let f = o ? [o.px, o.py] : [p[0] + fd[0], p[1] + fd[1]];
    if (f[0] === p[0] && f[1] === p[1]) f = o ? [o.x, o.y] : f;
    if (!m.inside(f[0], f[1]) || (f[0] === p[0] && f[1] === p[1])) return null;
    const rect = trainerField(m, p, f);
    return rect ? { id: e.tb.trainer, at: e.at, map: { group: ow.map.group, num: ow.map.num }, obj: o ? o.id : -1, rect, player: p, foe: f } : null;
  }
  /** (ow-sight) a trainer won where it stands: its ROM flag (the script's own trainerbattle sets it too when the overworld is still there) */
  function trainerBeaten(c, tid) { const S = SOf(c); if (S && ops.trainerFlag) flagSet(S, ops.trainerFlag(tid), true); }
  /** after each step: a chapter whose ROM condition now holds is done; the next one's card shows (walked here, or on the world map) */
  function progress(c, api, fx) {
    if (c.replay || !c.ow || town.busy(c.ow) || c.scene !== 'ow') return;
    const S = SOf(c);
    // [story:parts] a side chapter being walked: back to the world map once its own `until` holds (the main chapter's place is kept)
    if (S.side) {
      const sc = B.chapterOf(S.side);
      // [story:k3] a side chapter left by the ROM's own way out (the ferry home lands off its area): the world map again, not done
      if (sc && !B.done(sc, S) && sc.area && sc.area.length && c.ow.map && !inArea(sc.area, c.ow.map) && !c.ow.pending) { S.side = null; S.sideAt = null; fx.push({ type: 'storyLeave', chapter: sc.id }); if (c.run) { c.ow = null; api.toWorld(false); } return; }
      if (sc && !B.done(sc, S)) { if (!c.ow.player.walk && !c.ow.pending) S.sideAt = { chapter: sc.id, map: { ...c.ow.map }, x: c.ow.player.x, y: c.ow.player.y, dir: c.ow.player.dir }; return; }
      S.sideAt = null;
      if (sc && !S.done.includes(sc.id)) S.done.push(sc.id);
      S.side = null;
      fx.push({ type: 'chapter', chapter: S.chapterId, side: sc ? sc.id : null });
      if (c.run) { c.ow = null; api.toWorld(false); }
      return;
    }
    if (!c.ow.player.walk && !c.ow.pending) S.at = { map: { ...c.ow.map }, x: c.ow.player.x, y: c.ow.player.y, dir: c.ow.player.dir };
    for (const ch of B.chapters) if (!ch.optional && !S.done.includes(ch.id) && B.done(ch, S)) S.done.push(ch.id);
    const a = B.active(S), aid = a ? a.id : null;
    if (aid === S.chapterId) return;
    S.chapterId = aid; S.chapter = a ? B.chapters.indexOf(a) : B.chapters.length;
    fx.push({ type: 'chapter', chapter: aid });
    if (!a) { if (c.run) { c.ow = null; api.toWorld(false); } return; }
    if (a.walk) {
      c.ow.area = a.area;
      if (a.start && !inArea(a.area, c.ow.map)) enterAt(c, a.start, a);
      card(c, a, 'ow');
    } else if (c.run) {
      c.run.at = a.node || c.run.at;
      c.ow = null;
      card(c, a, 'world');
    }
  }

  /* ---- [ow-wild] WILD POKEMON IN THE OVERWORLD (wild_ow.js: the ROM's tables and step rule) ---- */
  const wildOf = (S, c) => { if (!validWild(S.wild)) S.wild = { ...newWildState((((c && c.seed) | 0) ^ 0x6f77) >>> 0 || 1), ...(S.wild && S.wild.esc ? { esc: S.wild.esc } : {}) }; return S.wild; };
  const lead = (run) => (run.roster.find((m) => !Number.isInteger(m.hp) || m.hp > 0) || run.roster[0]);
  /** the header flag the Escape Rope reads (pokefirered MapHeader +0x19 bit 0 allowEscaping; expansion +0x1A bit 1, the bitfield after allowCycling) */
  function allowEscaping(mp) {
    const ptrOf = (o) => { const p = (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0; return p >= 0x08000000 && p - 0x08000000 < rom.length ? p - 0x08000000 : -1; };
    const arr = ptrOf(ops.mapGroups + 4 * mp.group), h = arr < 0 ? -1 : ptrOf(arr + 4 * mp.num);
    if (h < 0) return false;
    return engine === 'frlg' ? !!(rom[h + 0x19] & 1) : !!(rom[h + 0x1a] & 2);
  }
  const mapType = (mp) => { try { return world.map(mp.group, mp.num).mapType | 0; } catch (_e) { return 0; } };
  /** UpdateEscapeWarp (pokefirered overworld.c): leaving an outdoor map for one that is not, the escape warp is where you stood outside */
  function owMapChanged(c, e) {
    const S = cur.S; if (!S || c.replay || !S.at || !S.at.map) return;
    if (OUTDOORS.includes(mapType(S.at.map)) && !OUTDOORS.includes(mapType(e.map))) { const W = wildOf(S, c); W.esc = { map: { ...S.at.map }, x: S.at.x, y: S.at.y }; }
  }
  function canEscape(c) { const S = SOf(c); return !!(c.ow && S && allowEscaping(c.ow.map) && S.wild && S.wild.esc && inArea(c.ow.area, S.wild.esc.map)); }
  function escape(c, api, fx) {
    const S = SOf(c); bind(c, api, fx);
    const e = S.wild.esc;
    c.ow = town.enter(S, { map: { ...e.map }, x: e.x, y: e.y, dir: 'down' }, { area: c.ow.area, fadeIn: false });   // the ROM line shows over the place you are taken to
    c.ow.events = []; c.owMenu = null;
    S.at = { map: { ...e.map }, x: e.x, y: e.y, dir: 'down' };
  }
  /** one completed step: the Repel's steps (the ROM's VAR_REPEL_STEP_COUNT, here run.repel x 50 steps), then the ROM's wild check; -> true when a
   *  wild battle begins (its intro: c.owWild) */
  function owStep(c, e, api, fx) {
    if (c.replay || !c.run || !WILD || !c.run.roster.length || town.running(c.ow)) return false;
    const S = cur.S, W = wildOf(S, c);
    if (safariStep(c, S, api, fx)) return false;                      // (safari) the step's count first (the ROM's TryStartStepCountScript)
    if (c.owDexnav) return dexnavStep(c, e, api, fx);                 // (dexnav) a search under way: no other wild Pokemon
    if (c.run.repel > 0) {
      W.rs = (W.rs | 0) + 1;
      if (W.rs >= 50) { W.rs = 0; c.run.repel--; if (c.run.repel === 0) { const t = api.repelOffText ? api.repelOffText() : ''; if (t) c.owNote = { text: t, lines: api.lines ? api.lines(t) : [t] }; fx.push({ type: 'repelOff', ow: true }); W.prev = e.beh | 0; return false; } }
    }
    const m = world.map(e.map.group, e.map.num), kind = tileKind(engine, m, e.x, e.y);
    const tod = engine === 'emer' ? timeOfDay(api.hour ? api.hour() : 12) : 0;
    const h = wildHeader(rom, WILD, e.map.group, e.map.num, tod);
    const enc = stepCheck(engine, W, h, { kind, beh: e.beh, mode: api.encMode ? api.encMode() : 'rom', repel: c.run.repel | 0, lead: lead(c.run).level });
    if (!enc) return false;
    return wildStart(c, e, kind, enc, h, W, fx);
  }
  /** the wild battle's intro (c.owWild) for `enc` met at e's cell (a step's encounter, or (fish) the Pokemon on the hook) -> false when no field fits */
  function wildStart(c, e, kind, enc, h, W, fx) {
    const owf = owField(world, e.map, e.x, e.y, kind, engine);
    if (!owf) return false;
    c.ow.player.walk = null;                                          // the step the held key began this frame stops: the battle starts here
    const ld = lead(c.run).level, cave = mapType(e.map) === UNDERGROUND;
    // GetWildBattleTransition (pokefirered battle_setup.c): by the map (cave / normal) and whether the wild Pokemon is under the lead's level
    c.owWild = { phase: 'blink', t: 0, species: enc.species, level: enc.level, area: enc.area, slot: enc.slot, owf, seed: W.r >>> 0, fx: cave ? (enc.level < ld ? 'clock' : 'grid') : (enc.level < ld ? 'slice' : 'bars'),
      tod: h ? h.tod : 0, line: WILD.text ? wildLine(rom, WILD.text, speciesName(enc.species), decodeText) : '' };
    c.owWildTab = { table: enc.table, odds: enc.odds.slice() };
    fx.push({ type: 'owWild', species: enc.species, level: enc.level, area: enc.area, map: { ...e.map }, x: e.x, y: e.y, region: id });
    return true;
  }
  /* ---- [field] A FIELD MOVE FROM THE PARTY MENU (campaign.js partyMenuPress): the model is back on the field; the move does what the ROM's does, or
   *  says why not. kind: 'fly' (the WORLD MAP, as the START menu's row), 'escape' (DIG / TELEPORT: the Escape Rope's rule and warp), 'scent' (SWEET
   *  SCENT: a wild Pokemon of the tile's table at once), 'surf' (a step onto the water ahead), 'face' / 'cut' (the ROM's own A on what is ahead: the
   *  tree's, the boulder's, the rock's script asks its question). -> 'ok' | 'cantUse' | 'nothingToCut' | 'cantSurf' | 'alreadySurf' | 'nothing' */
  function fieldMove(c, kind, api, fx) {
    if (!c.ow || !c.run || c.replay) return 'cantUse';
    const S = bind(c, api, fx), p = c.ow.player, m = world.map(c.ow.map.group, c.ow.map.num);
    const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[p.dir] || [0, 1];
    if (kind === 'fly') { if (!S.side) S.at = { map: { ...c.ow.map }, x: p.x, y: p.y, dir: p.dir }; c.ow = null; api.toWorld(true); return 'ok'; }
    if (kind === 'escape') { if (!canEscape(c)) return 'cantUse'; escape(c, api, fx); return 'ok'; }
    if (kind === 'scent') {
      const k = tileKind(engine, m, p.x, p.y);
      if (!WILD || (k !== 'land' && k !== 'water')) return 'nothing';
      const W = wildOf(S, c), tod = engine === 'emer' ? timeOfDay(api.hour ? api.hour() : 12) : 0, h = wildHeader(rom, WILD, c.ow.map.group, c.ow.map.num, tod);
      const enc = scentEncounter(W, h, k);
      return enc && wildStart(c, { map: { ...c.ow.map }, x: p.x, y: p.y, beh: m.behavior[p.y * m.width + p.x] | 0 }, k, enc, h, W, fx) ? 'ok' : 'nothing';
    }
    if (kind === 'surf') {
      if (tileKind(engine, m, p.x, p.y) === 'water') return 'alreadySurf';
      const ok = ops.surfItem && S.items && (S.items[String(ops.surfItem)] | 0) > 0 && tileKind(engine, m, p.x + d[0], p.y + d[1]) === 'water';
      if (!ok) return 'cantSurf';
      handle(c, town.tick(c.ow, S, { b: false, start: false, dir: p.dir }), api, fx);   // the step onto the water (the engine's surf mount)
      return 'ok';
    }
    const evs = town.press(c.ow, S, 'a');
    handle(c, evs, api, fx);
    return c.scene !== 'ow' || (c.ow && town.running(c.ow)) ? 'ok' : kind === 'cut' ? 'nothingToCut' : 'cantUse';
  }
  /* ---- (fish) FISHING: A facing water, with nothing there for the ROM's own A, casts the best rod held (fishing.js) ---- */
  const FISHT = fishTexts(engine, rom, decodeText), FISHDOT = FISHT ? fishDot(engine, rom) : 0;
  function fishTry(c, api, fx) {
    if (!FISHT || !WILD || c.replay || !c.run || !c.run.roster.length || !c.ow || town.running(c.ow) || c.ow.player.walk || c.ow.pending) return false;
    const S = cur.S, rod = bestRod(engine, S && S.items);
    if (!rod) return false;
    const p = c.ow.player, d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[p.dir], m = world.map(c.ow.map.group, c.ow.map.num);
    if (!d || tileKind(engine, m, p.x + d[0], p.y + d[1]) !== 'water') return false;
    const W = wildOf(S, c), tod = engine === 'emer' ? timeOfDay(api.hour ? api.hour() : 12) : 0;
    const hd = wildHeader(rom, WILD, c.ow.map.group, c.ow.map.num, tod), sub = hd ? rodTable(hd.fish, rod) : null;
    c.owFish = fishStart(rod, wildRand(W), !!sub);
    fx.push({ type: 'fish', rod, item: rodItem(engine, rod), region: id });
    return true;
  }
  function fishTickOw(c, api, fx) {
    const F = c.owFish, S = cur.S, W = wildOf(S, c), ab = abilityIdOf(lead(c.run));
    const ph = fishTick(F, engine, () => wildRand(W), biteOdds(engine, F.rod, ab));
    if (ph) fx.push({ type: 'fish' + ph[0].toUpperCase() + ph.slice(1), rod: F.rod, region: id });
  }
  function fishPress(c, action, api, fx) {
    const F = c.owFish;
    if (!(action === 'a' || action === 'b')) return;
    if (F.phase === 'bite') { if (action === 'a') { F.phase = 'hook'; F.t = 0; fx.push({ type: 'fishHook', rod: F.rod, region: id }); } return; }   // SoulGold: A, no time limit
    if (F.phase === 'nibble') { c.owFish = null; return; }
    if (F.phase !== 'hook') return;
    const S = cur.S, W = wildOf(S, c), tod = engine === 'emer' ? timeOfDay(api.hour ? api.hour() : 12) : 0;
    const hd = wildHeader(rom, WILD, c.ow.map.group, c.ow.map.num, tod), sub = hd ? rodTable(hd.fish, F.rod) : null;
    c.owFish = null;
    if (!sub) return;
    const g = fishPick(sub, wildRand(W), wildRand(W)), p = c.ow.player;
    wildStart(c, { map: { ...c.ow.map }, x: p.x, y: p.y }, 'water', { area: 'fish', ...g, table: sub.table, odds: sub.odds }, hd, W, fx);
  }
  function fishView(c) {
    const F = c.owFish;
    if (F.phase === 'cast') return { dots: 0, glyph: FISHDOT, dotPx: FISH_ROM[engine].dotPx, lines: [] };
    if (F.phase === 'dots') return { dots: F.dots, glyph: FISHDOT, dotPx: FISH_ROM[engine].dotPx, lines: [] };
    if (F.phase === 'bite') return { dots: F.dots, glyph: FISHDOT, dotPx: FISH_ROM[engine].dotPx, lines: ['', FISHT.bite || ''] };
    return { dots: 0, glyph: FISHDOT, dotPx: FISH_ROM[engine].dotPx, lines: [F.phase === 'nibble' ? FISHT.nibble : FISHT.hook], more: true };
  }
  function wildTick(c, api, fx) {
    const w = c.owWild; w.t++;
    // [bintro] OPTIONS > BATTLE INTRO OFF (SoulGold's): the transition is skipped, the Pokemon is there (its cry) and A starts the battle at once
    if (w.phase !== 'appear' && api.battleIntro && !api.battleIntro() && !c.replay) { w.phase = 'appear'; w.t = WILD_INTRO.appear; fx.push({ type: 'owAudio', kind: 'cry', id: w.species, region: id }); return; }
    if (w.phase === 'blink' && w.t >= WILD_INTRO.blink) { w.phase = 'wipe'; w.t = 0; }
    else if (w.phase === 'wipe' && w.t >= WILD_INTRO.wipe) { w.phase = 'appear'; w.t = 0; fx.push({ type: 'owAudio', kind: 'cry', id: w.species, region: id }); }
  }
  function wildPress(c, action, api, fx) {
    const w = c.owWild;
    if (w.phase !== 'appear' || w.t < WILD_INTRO.appear || !(action === 'a' || action === 'b' || action === 'start')) return;
    const T = c.owWildTab; c.owWild = null; c.owWildTab = null;
    const S = SOf(c);
    if (SAF && S.safari && !c.replay) { safariBegin(c, w, S, fx); return; }   // (safari) in the SAFARI GAME: the ROM's safari battle, not the board
    S.at = { map: { ...c.ow.map }, x: c.ow.player.x, y: c.ow.player.y, dir: c.ow.player.dir };   // after the battle: back on this tile
    const foes = api.wildBattle({ first: { species: w.species, level: w.level }, table: T.table, odds: T.odds, owf: w.owf, seed: w.seed });
    fx.push({ type: 'wild', ow: true, foes: foes.map((f) => f.species) });
  }

  /* ---- the Chronicle ---- */
  function openChron(c, from) { c.chron = { tab: 0, cur: 0, top: 0, from }; c.scene = 'chron'; }
  function chronPress(c, action, api, fx) {
    const S = SOf(c), K = c.chron, rows = chronicleRows(rom, ops, B, S, K.tab, cur.names, (b) => beatScript(b, S));
    const ud = action === 'up' ? -1 : action === 'down' ? 1 : 0;
    if (action === 'left' || action === 'right') { K.tab = 1 - K.tab; K.cur = 0; K.top = 0; return; }
    if (ud && rows.length) { K.cur = Math.max(0, Math.min(rows.length - 1, K.cur + ud)); if (K.cur < K.top) K.top = K.cur; if (K.cur >= K.top + LOG_ROWS) K.top = K.cur - LOG_ROWS + 1; return; }
    if (action === 'b' || action === 'select') { const from = K.from; c.chron = null; if (from === 'world') api.toWorld(true); else { c.scene = 'ow'; if (from === 'owmenu') openMenu(c, 'chronicle'); } return; }
    if (action === 'a' && K.tab === 0 && rows[K.cur]) replay(c, rows[K.cur].beat, api, fx);
  }
  /** EVENTS -> A: the beat played again from the moment it began (the ROM state saved then; without one, the state now) -- nothing it does is kept */
  function replay(c, beatId, api, fx) {
    const S = SOf(c), b = B.byId(beatId); if (!b) return;
    const snap = S.snaps && S.snaps[beatId];
    const RS = { ...newStory(1), vars: clone(snap ? snap.vars : S.vars), flags: clone(snap ? snap.flags : S.flags), seen: [], items: clone(S.items || {}) };
    let trig = b.trigger;
    if (b.pick && c.run && b.pick[String(c.run.starter)] !== undefined) trig = { object: b.pick[String(c.run.starter)] };
    const addr = beatScript(b, RS, trig);
    if (addr <= 0) return;
    const at = snap ? snap.at : beatAt(b, trig);
    c.replay = { S: RS, beat: beatId, ow: c.ow, back: c.chron };
    cur.S = RS; cur.replay = true;
    c.ow = town.enter(RS, at, { area: [[b.map.group, b.map.num]] });
    const ctx = 'object' in trig ? { talked: trig.object, facing: 2 } : { facing: 2 };
    c.ow.events = [];
    town.play(c.ow, RS, addr, trig, ctx);
    c.scene = 'ow';
    fx.push({ type: 'replay', beat: beatId });
  }
  function replayEnd(c) {
    const r = c.replay; c.replay = null;
    c.ow = r.ow; c.chron = r.back; c.scene = 'chron';
  }

  /* ---- [credits] THE END CREDITS (credits.js): the Hall of Fame's special 0x12E waits (town.js ow.credits) while they play over the overworld ---- */
  let pagesMemo = null;
  const pages = () => (pagesMemo || (pagesMemo = ops.credits ? creditsPages(rom, ops.credits) : []));
  function startCredits(c, fx) {
    const roster = c.run && Array.isArray(c.run.roster) ? c.run.roster : [];
    c.owCredits = creditsStart(roster.map((m) => ({ species: m.species, level: m.level, name: m.nick || speciesName(m.species) })));
    c.owMenu = null; c.owNote = null;
    fx.push({ type: 'credits', region: id, party: c.owCredits.mons.length, pages: pages().length });
  }
  function creditsTick(c, held, api, fx) {
    const ev = creditsFrame(c.owCredits, held, pages().length);
    for (const e of ev) if (e.type === 'cry') fx.push({ type: 'owAudio', kind: 'cry', id: e.species, region: id });
    creditsCheck(c, api, fx);
  }
  /** the credits over: the ROM script goes on (waitstate) from where it waited -- releaseall, end, the chapter done */
  function creditsCheck(c, api, fx) {
    if (!creditsOver(c.owCredits)) return;
    c.owCredits = null;
    fx.push({ type: 'creditsEnd', region: id });
    if (c.ow) c.ow.credits = false;                                   // the next frame's tick resumes the wait
  }
  function creditsView(c, api) {
    const st = c.owCredits, P = pages(), pg = st.phase === 'roll' ? P[st.page] || [] : [];
    const words = { fame: api.word('creditsFame'), end: api.word('creditsEnd'), lv: api.word('creditsLv') };
    return { phase: st.phase, t: st.t, i: st.i, mons: st.mons.map((m) => ({ ...m })), player: names(c).player, words,
      page: st.page, pages: P.length, light: st.phase === 'roll' ? pageLight(st.t) : 16,
      lines: pg.map((e) => ({ title: e.title, text: e.addr > 0 ? textAt(e.addr) : '' })),
      walker: st.mons.length ? st.mons[st.page % st.mons.length].species : 0 };
  }

  /* ---- (slots) THE SLOT MACHINE (slots.js): playslotmachine waits (town.js ow.slots) while the player plays; the COIN CASE is the story's S.coins ---- */
  let slotMemo;
  const EMER = !!(ops.slots && ops.slots.kind === 'emer');           // (slots-emer) the Emerald machine (slots_emer.js), else Fire Red's (slots.js)
  const slotTab = () => (slotMemo !== undefined ? slotMemo : (slotMemo = !ops.slots ? null : EMER ? readSlotsEmer(rom, ops.slots) : readSlots(rom, ops.slots)));
  function startSlots(c, machine, fx) {
    const S = SOf(c);
    c.owSlots = EMER ? slotStartEmer(slotTab(), machine, S ? S.coins | 0 : 0, slotsRand(c)) : slotStart(machine, S ? S.coins | 0 : 0);
    c.owMenu = null; c.owNote = null;
    fx.push({ type: 'slots', region: id, machine: c.owSlots.machine, coins: c.owSlots.coins });
  }
  /** the case holds what the game holds (a bet leaves it at once, a win comes back coin by coin) */
  function slotsSync(c, ev, fx) {
    const G = c.owSlots, S = SOf(c);
    if (S && !c.replay) { if (G.coins > 0) S.coins = G.coins; else delete S.coins; }
    for (const e of ev) fx.push({ ...e, region: id });
    if (!G.done) return;
    c.owSlots = null;
    if (c.ow) c.ow.slots = false;                                     // the next frame's tick resumes the script
  }
  function slotsRand(c) { const S = SOf(c), W = wildOf(S, c); return () => wildRand(W); }
  /** (slots-emer) the Emerald machine's screen: the reels by their pixels, the lines the bet lights, the case, the bolts, the Reel Time window */
  function slotsViewEmer(c, api) {
    const G = c.owSlots, T = ops.slots, tab = slotTab(), R = G.rt;
    const word = (a) => (a > 0 ? textAt(a) : '');
    return { kind: 'emer', phase: G.phase, t: G.t, coins: G.coins, bet: G.bet, max: EMER_BET, pix: G.pix.slice(), shake: G.shake.slice(), reel: G.reel,
      moving: G.moving.slice(), cur: G.cur, reels: tab.reels.map((r) => r.slice()), lines: EMER_LINES.map((l) => ({ rows: l.rows.slice(), bet: l.bet })),
      payouts: tab.payouts.slice(), win: G.win ? { lines: G.win.lines.slice(), matches: G.win.matches, coins: G.win.coins } : null, owed: G.payout,
      bolts: G.bolts, maxBolts: MAX_BOLTS, rtLeft: G.rtLeft, sym: EMER_SYM, show: slotShowView(G.show), lineOffs: tab.show.linePalOffs.slice(), pikaTiles: tab.show.pikaTiles.map((p) => p.slice()), buttonOffs: tab.show.buttonOffs.slice(),
      // the reel symbols' sprites (SpriteCB_ReelSymbol: five a reel, 40 px apart from x 48, y 28 + the reel's pixels mod 120, shaken)
      reelSprites: [0, 1, 2].flatMap((r) => [0, 24, 48, 72, 96].map((j) => { const d = (G.pix[r] + j) % 120; return { x: 48 + 40 * r, y: (G.shake[r] | 0) + 28 + d, sym: emerSymbolAt(tab, G, r, Math.floor(d / 24)) }; })),
      rt: R ? { ph: R.ph, t: R.t, pix: R.pix, quake: R.quake | 0, draw: R.ph === 'react' || R.ph === 'clear' || R.ph === 'close' || R.ph === 'speed' ? R.draw : -1,
        nums: [-1, 0, 1, 2, 3].map((k) => rtSymbol(tab, R, k)) } : null,
      words: { coins: ops.boxText && ops.boxText.coins ? textAt(ops.boxText.coins).trim() : '', quit: word(T.quit), need3: word(T.need3), max: word(T.max),
        broke: word(T.broke), info: word(T.rtInfo), yes: api.word('yes'), no: api.word('no') } };
  }
  function slotsView(c, api) {
    const G = c.owSlots, T = ops.slots;
    if (EMER) return slotsViewEmer(c, api);                           // (slots-emer)
    const word = (a) => (a > 0 ? textAt(a) : '');
    // the ROM's controls bar: {LEFTRIGHT}COMBOS {DOWN}WAGER {A}STOP {B}EXIT, each word after its button (F8 nn)
    const help = []; { let a = T.help, k = -1, w = []; const flush = () => { if (k >= 0 || w.length) help.push({ key: k, text: romText(Uint8Array.from([...w, 0xff]), 0) }); w = []; };
      for (let n = 0; n < 64 && a < rom.length && rom[a] !== 0xff; n++) { if (rom[a] === 0xf8) { flush(); k = rom[a + 1]; a += 2; continue; } w.push(rom[a]); a++; } flush(); }
    const tab = slotTab();
    return { phase: G.phase, t: G.t, coins: G.coins, bet: G.bet, max: MAX_BET, pos: G.pos.slice(), off: G.off.slice(), reel: G.reel, cur: G.cur,
      reels: tab.reels.map((r) => r.slice()), lines: tab.lines.map((l) => ({ cells: l.cells.slice(), bet: l.bet })), payouts: tab.payouts.slice(),
      win: G.win ? { lines: G.win.lines.slice(), best: G.win.best } : null, owed: G.owed,
      words: { coins: word(ops.boxText && ops.boxText.coins), quit: word(T.quit), broke: word(T.broke), yes: api.word('yes'), no: api.word('no'), a: api.word('slotA'), b: api.word('slotB') }, help };
  }

  /* ---- (roulette) THE GOLDENROD ROULETTE (roulette.js): special 0xAD waits (town.js ow.roulette) while the player plays; the COIN CASE is the
   *  story's S.coins; VAR 0x8004 picks the table and comes back 1 when the case is left short of its wager ---- */
  let rlMemo;
  const rlTab = () => (rlMemo !== undefined ? rlMemo : (rlMemo = ops.roulette ? readRoulette(rom, ops.roulette) : null));
  function startRoulette(c, fx) {
    const S = SOf(c), T = rlTab(); if (!S || !T) { if (c.ow) c.ow.roulette = false; return; }
    const roster = (c.run && c.run.roster) || [], has = (n) => !!n && roster.some((m) => m && m.species === n);
    const sp = T.helpers ? T.helpers.species : {};                    // the ROM's own party check: SHROOMISH and TAILLOW by number (its code's literals)
    c.owRoulette = rouletteStart(T, varRaw(S, 0x8004), S.coins | 0, (c.hour | 0) || 12, { shroomish: has(sp.shroomish), taillow: has(sp.taillow) });
    c.owMenu = null; c.owNote = null;
    rouletteBox(c);
    fx.push({ type: 'roulette', region: id, table: c.owRoulette.table });
  }
  /** PlayRoulette's COINS box over the field (ShowCoinsWindow at tile 1, 1) while the wager is asked */
  function rouletteBox(c) {
    const G = c.owRoulette; if (!c.ow) return;
    const B = { ...(c.ow.boxes || {}) };
    if (G && G.coinsBox) B.coins = { x: 1, y: 1 }; else delete B.coins;
    c.ow.boxes = B;
  }
  function rouletteSync(c, ev, fx) {
    const G = c.owRoulette, S = SOf(c);
    if (S && !c.replay) { if (G.coins > 0) S.coins = G.coins; else delete S.coins; }
    for (const e of ev) fx.push({ ...e, region: id });
    rouletteBox(c);
    if (!G.done) return;
    if (S && G.v8004 !== null) varSet(S, 0x8004, G.v8004);         // a NO to the wager leaves VAR 0x8004 as the script set it
    c.owRoulette = null;
    if (!c.ow) return;
    if (G.field) { c.ow.roulette = false; return; }                   // the next frame's tick resumes the script
    c.ow.fade = { ...c.ow.fade, level: FADE_STEPS, target: 0, color: 'black' };   // back on the field: it fades in from black first
    c.ow.roulette = 'fade';
  }
  function rouletteRand(c) { const S = SOf(c); return () => { S.rng = (Math.imul(S.rng >>> 0 || 1, 1103515245) + 12345) >>> 0; return S.rng >>> 16; }; }
  function rouletteView(c, api) {
    const G = c.owRoulette, T = rlTab(), W = ops.roulette.words, L = rouletteLayout(G);
    const fill = (a, vals) => romFill(rom, a, vals).trim();
    const pal = {};                                                   // the faded colours the flashes left (palette offset -> [r, g, b])
    for (const k of Object.keys(G.fpal)) { const v = G.fpal[k]; pal[k] = [(v & 31) << 3, ((v >> 5) & 31) << 3, ((v >> 10) & 31) << 3]; }
    const img = (s) => ({ img: s.anim.img, hf: !!s.anim.hf });
    return { phase: G.phase, task: G.task, field: G.field, black: G.task === 'load', ff: G.ff ? { bg: G.ff.y2.bg, obj: G.ff.y2.obj } : null, bld: { ...G.bld },
      t: G.t, table: G.table, minBet: G.minBet, coins: G.coins, cur: G.cur, sel: G.sel, bet: G.bet, mult: G.mult, payout: G.payout,
      msg: G.msg, yesno: G.yesno, wheelAngle: G.wheelAngle, slots: T.slots.map((s) => s.square), grid: T.grid.map((g) => ({ x: g.x, y: g.y, tmo: g.tmo })),
      hitFlags: G.hitFlags, hitSquares: G.hitSquares.slice(), balls: RL_BALLS - G.ballNum, layout: L, multId: G.multId, head: G.head, hl: G.hl,
      rect: G.rect.shown, cursor: G.cursor, iconShow: G.iconShow.slice(), gridBalls: G.gridBalls.slice(), wheelIcons: G.wheelIcons.slice(),
      wheelBalls: G.wb.map((w) => ({ inv: w.inv, x2: w.x2, y2: w.y2, ...img(w) })), won: G.won, result: G.result, pal, bldalpha: G.bldalpha,
      helpers: G.H.map((s) => ({ kind: s.kind, x: s.x + s.x2, y: s.y + s.y2, inv: s.inv, off: s.off, blend: s.blend, ...img(s), aff: s.aff ? { x: s.aff.x, y: s.aff.y } : null })),
      words: { wager: fill(W.wager, [G.minBet]), short: fill(W.short), won: fill(W.won, [G.minBet * G.mult]), keep: fill(W.keep), jackpot: fill(W.jackpot),
        hit: fill(W.hit), miss: fill(W.miss), cleared: fill(W.cleared), full: fill(W.full), broke: fill(W.broke), yes: api.word('yes'), no: api.word('no') } };
  }


  /* ---- (vflip) VOLTORB FLIP (voltorb.js): special 0x08 waits (town.js ow.voltorb) while the player plays one board; the board's VARs (0x410C the
   *  level, 0x410E the session's coins, VAR_RESULT) are set as the ROM's routine sets them, and the script goes on ---- */
  const VF = ops.vflip && vflipOk(rom, ops.vflip) ? ops.vflip : null;
  let vfTab = null;
  function startVflip(c, fx) {
    const S = SOf(c); if (!VF || !S) { if (c.ow) c.ow.voltorb = false; return; }
    vfTab = vfTab || boardTable(rom, VF);
    const rnd = () => { S.rng = (Math.imul(S.rng >>> 0 || 1, 1103515245) + 12345) >>> 0; return S.rng >>> 0; };   // the story's Random()
    const lv = varRaw(S, VF.vars.level), b = deal(vfTab, lv, rnd);
    c.owVflip = vflipStart(b, varRaw(S, VF.vars.won), lv);
    c.owMenu = null; c.owNote = null;
    fx.push({ type: 'vflip', region: id, level: b.level });
  }
  function vflipSync(c, ev, fx) {
    const G = c.owVflip, S = SOf(c);
    for (const e of ev) fx.push({ ...e, region: id });
    if (G.phase !== 'done') return;
    if (S && G.result) { varSet(S, VAR.result, G.result.result); varSet(S, VF.vars.level, G.result.level); varSet(S, VF.vars.won, G.result.won); }
    fx.push({ type: 'vflipOver', region: id, result: G.result ? G.result.result : 0 });
    c.owVflip = null;
    if (c.ow) c.ow.voltorb = false;                                   // the next frame's tick resumes the script
  }
  function vflipView(c, api) {
    const G = c.owVflip;
    return { phase: G.phase, t: G.t, level: G.level, x: G.x, y: G.y, mode: G.mode, modes: VF_MODES, shown: G.shown, hit: G.hit,
      cells: G.cells.map((v, i) => (G.open[i] || G.phase !== 'play' ? v : -1)), open: G.open.slice(), memo: G.memo.map((m) => m.slice()), hints: hints(G.cells),
      words: { coins: ops.boxText && ops.boxText.coins ? textAt(ops.boxText.coins) : '', lv: api.word('creditsLv'), l: api.word('vflipL'), r: api.word('vflipR') } };
  }

  /* ---- (gear) THE POKeGEAR (gear.js): the START menu's row (flag 0x98E) opens it on its four apps (the map UP, the trophies DOWN, the radio LEFT;
   *  the Dexnav is not built yet); B goes back to them, B there closes it. The radio: the dial, the station's lines one at a time, its song (audio.js
   *  plays owGear.radio.song). The map: the region map with a cursor on the player's place. (trophy) The trophies (trophy.js): the ROM's list, each held
   *  or Locked, a counter's progress ---- */
  const GEAR = engine === 'emer' && ops.gear && gearOk(rom, ops.gear) ? ops.gear : null;
  const TRO = GEAR && ops.trophy && trophyOk(rom, ops.trophy) ? ops.trophy : null;
  const TROPHIES = TRO ? readTrophies(rom, TRO) : [];
  const DN = GEAR && ops.dexnav && WILD ? ops.dexnav : null;             // (dexnav)
  const dexnavOn = (c) => { const S = SOf(c); return !!DN && !!S && DN.flags.every((f) => flagGet(S, f)); };
  const gearHeld = (c) => { const S = SOf(c); return !!S && flagGet(S, GEAR.flag); };
  const gearText = (a, vals = []) => romFill(rom, a, vals).trim();
  const gearSlice = ([a, b]) => romFill(Uint8Array.from([...rom.subarray(a, b), 0xff]), 0).trim();
  const gearApps = (c) => { const S = SOf(c), A = GEAR.apps; return A.ids.map((app, i) => ({ app, key: A.keys[i], glyph: A.glyphs[i], name: gearText(A.names[i]) })).filter((r) => (r.app !== 'dexnav' || dexnavOn(c)) && (r.app !== 'trophy' || TRO) && (r.app !== 'map' || regionNodes().length)); };
  /** the region map's place the player is on: the node of the map's region section, else the node that holds the map */
  function hereNode(c) {
    const nodes = regionNodes(); if (!c.ow || !nodes.length) return -1;
    const m = world.map(c.ow.map.group, c.ow.map.num), sec = m ? m.regionSection : -1;
    let i = nodes.findIndex((n) => n && n.section === sec);
    if (i < 0) i = nodes.findIndex((n) => n && (n.maps || []).some((q) => q[0] === c.ow.map.group && q[1] === c.ow.map.num));
    return i;
  }
  function openGear(c, fx) {
    if (!GEAR || !c.ow) return;
    c.owGear = { app: 'home', radio: radioStart() };
    fx.push({ type: 'gear', region: id });
  }
  function openGearApp(c, app, api, fx) {
    const G = c.owGear;
    if (app === 'map') { const h = hereNode(c); G.map = { cur: Math.max(0, h), here: h }; }
    if (app === 'trophy') { trophyTick(c, api, fx); G.trophy = { cur: 0, top: 0 }; }
    if (app === 'dexnav') G.dexnav = { cur: 0 };
    G.app = app;
    if (app === 'radio') { G.radio = radioStart(); gearTune(c, api); }
    fx.push({ type: 'gearApp', app, region: id });
  }
  function gearTune(c, api) {
    const S = SOf(c), G = c.owGear.radio, R = GEAR.radio;
    const m = c.ow ? world.map(c.ow.map.group, c.ow.map.num) : null;
    const st = stationAt(R, G.dial, { section: m ? m.regionSection : -1, rocketVar: S ? varRaw(S, R.rocketVar) : 0 });
    if (st === G.state) return;
    const rand = () => { if (!S) return 0; S.rng = (Math.imul(S.rng >>> 0 || 1, 1103515245) + 12345) >>> 0; return S.rng >>> 0; };
    const t = tune(R, st, { rom, text: gearText, slice: gearSlice, rand, days: api.day ? api.day() : 0, hour: api.hour ? api.hour() : 12 });
    Object.assign(G, { state: st, lines: t.lines, line: 0, t: 0, song: t.song | 0 });
  }
  const TROPHY_ROWS = 5;
  function gearPress(c, action, api, fx) {
    const G = c.owGear;
    if (G.app === 'home') {
      if (action === 'b' || action === 'start') { c.owGear = null; fx.push({ type: 'gearClose', region: id }); return; }
      const r = gearApps(c).find((x) => x.key === action);
      if (r) openGearApp(c, r.app, api, fx);
      return;
    }
    if (action === 'b') { G.app = 'home'; G.radio = radioStart(); fx.push({ type: 'gearBack', region: id }); return; }
    if (action === 'start') { c.owGear = null; fx.push({ type: 'gearClose', region: id }); return; }
    if (G.app === 'map') { if (['up', 'down', 'left', 'right'].includes(action)) G.map.cur = nodeToward(regionNodes(), G.map.cur, action); return; }
    if (G.app === 'dexnav') { dexnavPress(c, action, api, fx); return; }
    if (G.app === 'trophy') {
      const T = G.trophy, n = TROPHIES.length;
      if (action === 'up' || action === 'down') T.cur = Math.max(0, Math.min(n - 1, T.cur + (action === 'up' ? -1 : 1)));
      else if (action === 'left' || action === 'right') T.cur = Math.max(0, Math.min(n - 1, T.cur + (action === 'left' ? -TROPHY_ROWS : TROPHY_ROWS)));
      else return;
      if (T.cur < T.top) T.top = T.cur; else if (T.cur >= T.top + TROPHY_ROWS) T.top = T.cur - TROPHY_ROWS + 1;
      return;
    }
    const R = GEAR.radio, D = G.radio;
    if (action === 'left' && D.dial > 0) D.dial--;
    else if (action === 'right' && D.dial < R.dialMax) D.dial++;
    else return;
    gearTune(c, api);
  }
  function gearTick(c) {
    if (c.owGear.app !== 'radio') return;
    const G = c.owGear.radio;
    if (G.state < 0) gearTune(c, cur0);
    if (G.lines.length > 1 && ++G.t >= GEAR.radio.lineFrames) { G.t = 0; G.line = (G.line + 1) % G.lines.length; }
  }
  /** (trophy) the conditions read from the run and the story state */
  function trophyCtx(c, S) {
    const run = c.run || {}, P = pack && pack.species ? pack.species : [];
    const caughtNo = new Set(), caughtIds = (run.dex && run.dex.caught) || [];
    for (const sp of caughtIds) { const e = P[sp]; if (e && e.natDex > 0) caughtNo.add(e.natDex | 0); }
    return {
      flag: (f) => flagGet(S, f), var: (v) => varRaw(S, v),
      caught: (sp) => { const e = P[sp]; return !!e && e.natDex > 0 && caughtNo.has(e.natDex | 0); },
      caughtCount: () => caughtNo.size,
      level100: () => (run.roster || []).some((m) => m && (m.level | 0) >= 100),
      starter: () => run.starter > 0,
      champion: () => (S.seen || []).includes('hall-of-fame'),
      beaten: (t) => !!ops.trainerFlag && flagGet(S, ops.trainerFlag(t)),
      tms: () => tmsHeld(TRO, run.bag, S.items),
    };
  }
  /** the trophies whose conditions now hold are held (and "Master of Johto" after them): each new one an effect */
  function trophyTick(c, api, fx) {
    const S = SOf(c); if (!TRO || !S || !c.run) return;
    for (const tid of trophyCheck(S, TROPHIES, trophyCtx(c, S))) fx.push({ type: 'trophy', id: tid, region: id });
  }
  /** (trophy) a counter of the record (campaign.js: a catch, an egg, an evolution, the money, a critical hit) */
  function trophyCount(c, counter, amount) { const S = SOf(c); if (TRO && S) trophyAdd(S, counter, amount); }
  /* ---- (dexnav) the area's Pokemon (dexnav.js): the map's land and water tables, each species once; A on one seen: the search ---- */
  function dexnavHeader(c, api) {
    if (!c.ow) return null;
    const tod = engine === 'emer' ? timeOfDay(api.hour ? api.hour() : 12) : 0;
    return wildHeader(rom, WILD, c.ow.map.group, c.ow.map.num, tod);
  }
  function dexnavRows(c, api) {
    const L = dexnavList(DN, dexnavHeader(c, api));
    return [...L.land.map((r) => ({ ...r, kind: 'land' })), ...L.water.map((r) => ({ ...r, kind: 'water' }))];
  }
  const dexSeen = (c, sp) => !!c.run && !!c.run.dex && (c.run.dex.seen || []).concat(c.run.dex.caught || []).includes(sp);
  const dexCaught = (c, sp) => !!c.run && !!c.run.dex && (c.run.dex.caught || []).includes(sp);
  function dexnavLine(c, api, at) { const t = romFill(rom, at, []).trim(); c.owNote = { text: t, lines: api.lines ? api.lines(t) : t.split('\n') }; }
  function dexnavPress(c, action, api, fx) {
    const G = c.owGear, D = G.dexnav, rows = dexnavRows(c, api), L = rows.filter((r) => r.kind === 'land').length;
    if (!rows.length) return;
    if (action === 'left' || action === 'right') D.cur = Math.max(0, Math.min(rows.length - 1, D.cur + (action === 'left' ? -1 : 1)));
    else if (action === 'up' || action === 'down') {
      const inLand = D.cur < L, col = inLand ? D.cur % 6 : D.cur - L;
      if (action === 'down') D.cur = inLand ? (D.cur + 6 < L ? D.cur + 6 : L < rows.length ? L + Math.min(col, rows.length - L - 1) : D.cur) : D.cur;
      else D.cur = inLand ? (D.cur >= 6 ? D.cur - 6 : D.cur) : (L ? Math.min(L - 1, (L > 6 ? 6 : 0) + col) : D.cur);
    } else if (action === 'a') {
      const r = rows[D.cur];
      if (!r || !dexSeen(c, r.species)) return;
      const S = SOf(c), m = world.map(c.ow.map.group, c.ow.map.num), p = c.ow.player;
      const rnd = () => { S.rng = (Math.imul(S.rng >>> 0 || 1, 1103515245) + 12345) >>> 0; return S.rng >>> 16; };
      const cell = hideCell(DN, p.x, p.y, (x, y) => m.inside(x, y) && tileKind(engine, m, x, y) === r.kind && !(c.ow.objs || []).some((o) => o.vis && o.x === x && o.y === y), rnd);
      c.owGear = null;
      fx.push({ type: 'gearClose', region: id });
      if (!cell) { dexnavLine(c, api, DN.lines.notFound); fx.push({ type: 'dexnavNone', species: r.species, region: id }); return; }
      c.owDexnav = searchStart(r.species, r.kind, cell, c.ow.map, r.min, r.max);
      fx.push({ type: 'dexnavSearch', species: r.species, x: cell.x, y: cell.y, region: id });
    }
  }
  /** a step during a search: on the cell, the wild battle; running near it, or another map: it is gone (the ROM's lines) -> true when a battle starts */
  function dexnavStep(c, e, api, fx) {
    const D = c.owDexnav, r = searchStep(DN, D, e, !!e.run);
    if (!r) return false;
    c.owDexnav = null;
    if (r === 'slowly' || r === 'away') { dexnavLine(c, api, r === 'slowly' ? DN.lines.slowly : DN.lines.away); fx.push({ type: 'dexnavLost', why: r, region: id }); return false; }
    const S = cur.S, W = wildOf(S, c), h = dexnavHeader(c, api), tab = h && h[D.kind];
    if (!tab) return false;
    const rnd = () => { S.rng = (Math.imul(S.rng >>> 0 || 1, 1103515245) + 12345) >>> 0; return S.rng >>> 16; };
    const slot = tab.slots.findIndex((s) => s && s.species === D.species);
    const enc = { area: D.kind, species: D.species, level: searchLevel(D, rnd), slot, table: tab, odds: D.kind === 'water' ? WATER_ODDS : LAND_ODDS };
    if (!S.dexnav || typeof S.dexnav !== 'object') S.dexnav = { lv: {} };
    S.dexnav.lv[String(D.species)] = Math.min(DN.levelMax, (S.dexnav.lv[String(D.species)] | 0) + 1);
    return wildStart(c, e, D.kind, enc, h, W, fx);
  }
  function dexnavView(c, api) {
    const rows = dexnavRows(c, api), D = c.owGear.dexnav, r = rows[D.cur], S = SOf(c);
    const seen = (sp) => dexSeen(c, sp), m = c.ow ? world.map(c.ow.map.group, c.ow.map.num) : null;
    return { app: 'dexnav', cur: D.cur, place: m ? sectionName(m.regionSection) : '',
      rows: rows.map((x) => ({ species: x.species, kind: x.kind, seen: seen(x.species) })),
      name: r && seen(r.species) ? speciesName(r.species) : romFill(rom, DN.none, []).trim(),
      level: r && seen(r.species) ? romFill(rom, DN.level, [String((S && S.dexnav && S.dexnav.lv && S.dexnav.lv[String(r.species)]) | 0)]).replace('{34}', api.word('creditsLv')).trim() : '',   // the ROM's Lv glyph (0x34): the ledger's Lv
      capture: r && seen(r.species) && !dexCaught(c, r.species) ? romFill(rom, DN.capture, []).trim() : '',
      words: { title: gearText(DN.title), back: romFill(noKeys(rom, GEAR.radio.back), 0).trim(), b: api.word('slotB'), unseen: api.word('dexnavUnseen') } };
  }
  function gearView(c, api) {
    const G = c.owGear, S = SOf(c), W = { title: gearText(GEAR.radio.title), back: romFill(noKeys(rom, GEAR.radio.back), 0).trim(), b: api.word('slotB'), gear: gearText(GEAR.name) };
    if (G.app === 'home') return { app: 'home', apps: gearApps(c), words: W };
    if (G.app === 'dexnav') return dexnavView(c, api);
    if (G.app === 'map') {
      const nodes = regionNodes(), n = nodes[G.map.cur];
      return { app: 'map', cur: G.map.cur, here: G.map.here, boxes: nodes.map((x) => (x ? x.box : null)), name: n ? (n.name || sectionName(n.section) || '') : '', words: W };
    }
    if (G.app === 'trophy') {
      const R = S ? trophyState(S) : { got: [], n: {} }, ctx = S ? trophyCtx(c, S) : null, T = G.trophy;
      const rows = TROPHIES.slice(T.top, T.top + TROPHY_ROWS).map((t, k) => {
        const got = R.got.includes(t.id), prog = !got && t.counter !== 0xff && ctx ? gearText(TRO.frac, [String(Math.min(counterValue(S, t.counter, ctx), t.goal)), String(t.goal)]) : '';
        return { i: T.top + k, name: gearText(t.name), tier: t.tier, got, right: got ? '' : prog || gearText(TRO.locked) };
      });
      const t = TROPHIES[T.cur];
      return { app: 'trophy', cur: T.cur, top: T.top, rows, desc: t ? gearText(t.desc).split('\n') : [], held: gearText(TRO.frac, [String(R.got.length), String(TROPHIES.length)]), words: { ...W, title: gearText(TRO.title) } };
    }
    const D = G.radio, Rr = GEAR.radio;
    return { app: 'radio', dial: D.dial, max: Rr.dialMax, state: D.state, name: D.state >= 0 ? gearText(Rr.names[D.state]) : '', line: D.lines[D.line] || '', song: D.song, words: W };
  }

  /* ---- (safari) THE SAFARI ZONE (safari.js): the entrance's own script takes the $500 and calls EnterSafariMode; each step counts down (S.safari);
   *  a wild Pokemon met with the game on is the ROM's safari battle (BALL BAIT / ROCK RUN), played here over the field; the PA's scripts end it ---- */
  const SAF = ops.safari && safariOk(rom, ops.safari) ? ops.safari : null;
  /** one step in the SAFARI GAME: the count down, and at 0 the PA's "Time's up!" script (it warps the player back to the entrance) -> true then */
  function safariStep(c, S, api, fx) {
    if (!SAF || !S || !S.safari || c.replay) return false;
    S.safari.steps = Math.max(0, (S.safari.steps | 0) - 1);
    if (S.safari.steps > 0) return false;
    fx.push({ type: 'safariOver', why: 'steps', region: id });
    handle(c, town.play(c.ow, S, SAF.timeUp), api, fx);
    return true;
  }
  function safariBegin(c, w, S, fx) {
    c.owSafari = safariStart({ species: w.species, level: w.level, balls: S.safari.balls, ...safariRates(rom, SAF, w.species) });
    c.owMenu = null; c.owNote = null;
    fx.push({ type: 'safari', region: id, species: w.species, level: w.level, balls: S.safari.balls });
  }
  function safariRand(c) { const S = SOf(c), W = wildOf(S, c); return () => wildRand(W); }
  /** after a press / a frame: the balls kept in the save; a catch adds the POKeDEX line when the species is new; the battle over hands back to the field */
  function safariSync(c, api, fx) {
    const G = c.owSafari, S = SOf(c);
    if (S && S.safari && !c.replay) S.safari.balls = G.balls;
    if (G.result === 'caught' && !G.dexAsked) { G.dexAsked = true; if (api.dexCaught && !api.dexCaught(G.species)) G.queue.push({ t: 'dex' }); }
    if (G.phase !== 'done') return;
    c.owSafari = null;
    fx.push({ type: 'safariEnd', region: id, result: G.result, species: G.species, level: G.level, balls: G.balls });
    if (api.safariSeen) api.safariSeen(G.species);
    if (G.result === 'noBalls') {                                     // CB2_EndSafariBattle: the out-of-balls script, then the field's own warp
      handle(c, town.play(c.ow, S, SAF.noBalls), api, fx);
      const dw = noBallsWarp(rom, SAF);
      if (dw && c.ow) c.ow.pending = { warp: dw };
    } else if (G.result === 'caught' && G.balls <= 0) handle(c, town.play(c.ow, S, SAF.lastBall), api, fx);   // the last ball caught it: the PA
    if (G.result === 'caught' && api.safariCatch) api.safariCatch(G.species, G.level);   // the CAUGHT screen (party or box, the nickname)
  }
  let safariMenu;
  const safariWords = () => safariMenu || (safariMenu = { menu: menuWords(rom, SAF.text.menu, decodeText, ops.textCodes.extLen), balls: menuWords(rom, SAF.text.balls, decodeText, ops.textCodes.extLen), left: menuWords(rom, SAF.text.left, decodeText, ops.textCodes.extLen) });
  const SAFKEY = { used: 'used', throw: 'used', gotcha: 'gotcha', over: 'over', bait: 'bait', rock: 'rock', watch: 'watch', angry: 'angry', eating: 'eating', fled: 'fled', away: 'away', dex: 'dex' };
  function safariView(c, api) {
    const G = c.owSafari, T = SAF.text, mon = speciesName(G.species), nm = names(c);
    const buf = { [SAF.buf.player]: nm.player, [SAF.buf.mon]: mon, [SAF.buf.one]: mon, [SAF.buf.item]: itemName(SAF.ballItem) };
    const say = (a) => textScreens(rom, ops, a, { player: nm.player, buf })[0].lines.slice(0, 2);
    const l = G.phase === 'msg' ? G.queue[0] : null;
    let lines;
    if (l) lines = say(l.t === 'broke' ? T.broke[Math.max(0, Math.min(3, l.k | 0))] : T[SAFKEY[l.t]]);
    else lines = say(T.what);
    const W = safariWords();
    return { phase: G.phase, cur: G.cur, species: G.species, level: G.level, balls: G.balls, lines, more: !!l && l.t !== 'throw',
      throw: l && l.t === 'throw' ? { t: G.wob, wob: l.wob } : null, caught: G.caught && (!l || l.t !== 'throw'),
      words: { menu: W.menu, balls: (W.balls[0] || [''])[0], left: (W.left[0] || [''])[0] } };
  }

  /* ---- (contest) THE BUG-CATCHING CONTEST (contest.js): the gate's own script holds the party and starts the clock (S.contest); the clock counts the
   *  frames the field runs (SITE CHOICE: a battle on the board takes far longer than the ROM's, so its time is not counted) and at 28800 runs the PA's
   *  script, which asks for the catch to keep; the judging, the prize and the party's return are the ROM's own scripts ---- */
  const CON = ops.contest && contestOk(rom, ops.contest) ? ops.contest : null;
  function contestOver(c, S, api, fx, why) {
    S.contest.on = 0;
    fx.push({ type: 'contestOver', why, region: id });
    handle(c, town.play(c.ow, S, CON.timeUp), api, fx);
  }
  /** one field frame of the contest: the clock; at the time, once the field is free, the PA's script -> true then */
  function contestClock(c, S, api, fx) {
    S.contest.t = Math.min(CON.frames, (S.contest.t | 0) + 1);
    if (S.contest.t < CON.frames || town.busy(c.ow) || c.ow.pending || (c.ow.fade && c.ow.fade.level)) return false;
    contestOver(c, S, api, fx, 'time');
    return true;
  }

  /* ---- entry points ---- */
  function press(c, action, api, fx) {
    const S = bind(c, api, fx);
    if (c.owWild) { wildPress(c, action, api, fx); return; }          // [ow-wild] the encounter's intro owns the buttons
    if (c.owCredits) { creditsPress(c.owCredits, action, pages().length); creditsCheck(c, api, fx); return; }   // [credits] the credits own the buttons
    if (c.owSlots) { slotsSync(c, (EMER ? slotPressEmer : slotPress)(c.owSlots, slotTab(), action, slotsRand(c)), fx); return; }
    if (c.owRoulette) { rouletteSync(c, roulettePress(c.owRoulette, rlTab(), action), fx); return; }   // (roulette) the table owns the buttons (read on its next frame)
    if (c.owVflip) { vflipSync(c, vflipPress(c.owVflip, action), fx); return; }   // (vflip) the board owns the buttons   // (slots) the slot machine owns the buttons
    if (c.owSafari) { safariPress(c.owSafari, action, safariRand(c)); safariSync(c, api, fx); return; }   // (safari) the safari battle owns the buttons
    if (c.owGear) { gearPress(c, action, api, fx); return; }        // (gear) the Pokégear owns the buttons
    if (c.scene === 'card') { if ((action === 'a' || action === 'start' || action === 'b') && c.card.t >= CARD_MIN) { const then = c.card.then; c.card = null; if (then === 'world') api.toWorld(false); else c.scene = 'ow'; } return; }
    if (c.scene === 'chron') { chronPress(c, action, api, fx); return; }
    if (c.owNote) { if (action === 'a' || action === 'b' || action === 'start') c.owNote = null; return; }
    if (c.owMenu) {
      const rows = menuRows(c), ud = action === 'up' ? -1 : action === 'down' ? 1 : 0;
      if (ud) { c.owMenu.cur = (c.owMenu.cur + rows.length + ud) % rows.length; return; }
      if (action === 'b' || action === 'start') { c.owMenu = null; return; }
      if (action !== 'a') return;
      const r = rows[c.owMenu.cur]; c.owMenu = null;
      if (r === 'chronicle') openChron(c, 'owmenu');
      else if (r === 'party' && c.run) { c.scene = 'party'; c.party = { cur: 0, hold: -1, from: 'ow' }; }
      else if (r === 'bag' && c.run && api.openBag) api.openBag();      // [ow-wild]
      else if (r === 'save' && c.run) { c.owNote = { text: api.word('saved') }; fx.push({ type: 'save' }); }
      // [playtest:sides] the place is the main story's: WORLD MAP from inside a side story (MEW, 4-POINTS ISLE...) kept the side's map as it, so the
      // next STORY / CONTINUE put the main chapter back at its start, or (a chapter with no start of its own) on the side story's island
      else if (r === 'world' && c.run) { if (!S.side) S.at = { map: { ...c.ow.map }, x: c.ow.player.x, y: c.ow.player.y, dir: c.ow.player.dir }; c.ow = null; api.toWorld(true); }
      else if (r === 'title') { c.ow = null; c.scene = 'title'; c.cur = 0; if (c.run) c.saved = { run: clone(c.run), battle: null, at: 0 }; c.pre = null; }
      else if (r === 'howto' && api.openTv) api.openTv();               // (teachy) HOW TO PLAY: the run has no TEACHY TV
      else if (r === 'dex' && api.openDex) api.openDex();               // (dex) the POKeDEX
      else if (r === 'card' && api.openCard) api.openCard();            // (card) the TRAINER CARD
      else if (r === 'gear') openGear(c, fx);                           // (gear) the Pokégear
      return;
    }
    if (c.replay && action === 'start') { replayEnd(c); return; }
    if (c.owFish) { fishPress(c, action, api, fx); return; }          // (fish) the cast owns the buttons
    const evs = town.press(c.ow, S, action);
    if (action === 'a' && c.scene === 'ow' && !evs.length && fishTry(c, api, fx)) return;   // (fish) nothing there for the ROM's A, and water ahead
    handle(c, evs, api, fx);
    if (c.replay && c.ow && !town.running(c.ow)) replayEnd(c);
  }
  // (teachy) + BAG after PARTY (the TEACHY TV is used from it; OW_MENU may already hold it: the overworld track's row) and HOW TO PLAY when the run has
  // no TEACHY TV (campaign.js storyApi owRows; cur0 is the api of the model's last press / tick)
  const menuRows = (c) => {
    const rows = OW_MENU.filter((r) => c.run || r === 'chronicle' || r === 'title');
    if (c.run && !rows.includes('bag')) rows.splice(rows.indexOf('party') + 1, 0, 'bag');
    if (c.run && GEAR && gearHeld(c)) rows.splice(rows.indexOf('bag') + 1, 0, 'gear');   // (gear) the ROM's Pokégear row, after the Bag, once flag 0x98E is set
    return [...rows, ...(cur0.owRows ? cur0.owRows(c) : [])];
  };
  /** the START menu open again with the cursor on `row` (back from the screen that row opened -- PARTY, the Chronicle -- as the ROM's START menu
   *  comes back after its POKeMON screen) */
  function openMenu(c, row) { const i = menuRows(c).indexOf(row); if (!c.ow || c.scene !== 'ow' || i < 0) return; c.owMenu = { cur: i }; }   // a row this menu does not have: the field
  function tick(c, held, api, fx) {
    const S = bind(c, api, fx);
    if (TRO && c.run && S && ((c.tick | 0) % 60) === 0) trophyTick(c, api, fx);   // (trophy) a trophy whose condition now holds is held, once a second
    if (c.scene === 'card') { c.card.t++; return; }
    if (c.owWild) { wildTick(c, api, fx); return; }                    // [ow-wild]
    if (c.owCredits) { creditsTick(c, held, api, fx); return; }        // [credits]
    if (c.owSlots) { slotsSync(c, EMER ? slotTickEmer(c.owSlots, slotTab(), slotsRand(c)) : slotTick(c.owSlots, slotTab()), fx); return; }   // (slots)
    if (c.owRoulette) { rouletteSync(c, rouletteTick(c.owRoulette, rlTab(), rouletteRand(c)), fx); return; }   // (roulette)
    if (c.ow && c.ow.roulette === 'fade' && c.ow.fade.level === c.ow.fade.target) c.ow.roulette = false;   // (roulette) the field faded back in: the script goes on
    if (c.owVflip) { vflipTick(c.owVflip); vflipSync(c, [], fx); return; }   // (vflip)
    if (c.owSafari) { safariTick(c.owSafari); safariSync(c, api, fx); return; }   // (safari)
    if (c.owGear) { gearTick(c); return; }                            // (gear)
    if (c.scene !== 'ow' || !c.ow || c.owMenu || c.owNote) return;
    if (c.owDexnav && !town.running(c.ow) && searchTick(DN, c.owDexnav) === 'lost') { c.owDexnav = null; dexnavLine(c, api, DN.lines.lost); fx.push({ type: 'dexnavLost', why: 'lost', region: id }); return; }   // (dexnav) the signal lost
    if (c.owFish) { fishTickOw(c, api, fx); return; }                 // (fish)
    if (town.setTextSpeed) town.setTextSpeed(api.textSpeed ? api.textSpeed() : 'mid');   // [options] TEXT SPEED
    if (town.setAutorun) town.setAutorun(api.autorun ? api.autorun() : false);   // [optguide] AUTORUN
    if (town.setOwSpeed) town.setOwSpeed(c.replay ? 1 : api.owSpeed ? api.owSpeed() : 1);   // [owspeed] OW SPEED (a replay plays at 1x)
    if (CON && S && S.contest && S.contest.on && !c.replay && contestClock(c, S, api, fx)) return;   // (contest)
    handle(c, town.tick(c.ow, S, held), api, fx);
    if (c.replay && c.ow && !town.running(c.ow) && !c.ow.pending && c.ow.fade.level === 0) replayEnd(c);
  }
  function battleDone(c, result, api, fx) {
    const S = bind(c, api, fx);
    if (result === 'won' && c.owBattle && S && !c.replay) markPost(S, c.owBattle.stage);    // the overworld's own script goes on into the post-battle script
    c.owBattle = null; c.scene = 'ow';
    // [story:k3] a wild Pokemon the player took into the roster after the win is CAUGHT for the ROM's script (LATIAS: caught -> LATIOS waits)
    const w = c.ow && c.ow.vm && c.ow.vm.wait, caught = result === 'won' && !!(w && w.wild) && c.caught === w.wild.species; c.caught = null;
    handle(c, town.battleDone(c.ow, S, result, caught), api, fx);
    // (contest) after a battle with the contest on and no SAFARI BALL left: the PA's "Time's up!" (the ROM's 0x2483C8 -> 0x0FD17C)
    if (CON && S && S.contest && S.contest.on && !c.replay && api.contest && !api.contest('balls', CON.ballItem) && c.ow && !town.busy(c.ow) && !c.ow.pending) contestOver(c, S, api, fx, 'balls');
  }
  function stageCleared(c, i, fromOw, fx = null) {
    const S = SOf(c); if (!S) return;
    bind(c, cur0, []);
    // [story:full-2] + (merge: the Pewter fix) a stage won on the world map runs its battle beats BEFORE its trainers' flags are set, as settle() does (the
    // leader's continue script: the badge); a replay runs the post-battle script only if it never ran
    const before = stageTrainers(i).length > 0 && stageTrainers(i).every((t) => flagGet(S, ops.trainerFlag(t)));
    if (fromOw) {
      // won in the overworld: the script that handed it off goes on by itself with the result (battleDone; a reload: repair). (ow-sight) When that
      // was another of the stage's trainers (a gym trainer who spotted the player), the stage's own battle beat (the leader: the badge, the TM) has not
      // run: it runs headless, as for a world-map win, before the trainers' flags are set
      const beats0 = B.beats.filter((b) => b.stage && stageIdx(b.stage) === i && b.kind === 'battle' && !S.seen.includes(b.id) && (b.requires || []).every((r) => S.seen.includes(r)));
      // (the full merge: story x ow-sight) a battle beat whose own trainer (its trigger or alt object) IS the trainer fought is played by that battle,
      // whatever script started it (the Cinnabar Gym's quiz machines start the room's trainer on a wrong answer): it is seen, not run again --
      // measured (story_k3_test): run headless as well, the quiz's door did not open after the won battle and the next rooms stayed shut
      const st = manifest.stages[i], fo = c.owBattle && c.owBattle.trainer, tObj = fo !== undefined && st && (st.trainers || []).find((t) => t && t.id === fo);
      const own = (b) => !!tObj && [b.trigger].concat(b.alt || []).some((t) => t && t.object === tObj.object);
      for (const b of beats0) if (own(b) && !S.seen.includes(b.id)) { S.seen.push(b.id); if (fx) fx.push({ type: 'storyBeat', beat: b.id, fought: true }); }
      const beats = beats0.filter((b) => !own(b));
      // (the full merge: story x ow-sight) the headless run is for a stage whose ONE battle beat is its own (a gym's leader: the badge, the TM). A
      // stage of several battle beats -- one per trainer, Johto's Rocket Hideout B3F, Route 43, the Radio Tower floors -- is as the story had it:
      // the others are beaten (their flags) and each is played by talking to it (the "already beaten" branch: B3F's grunts tell the passwords).
      // Measured (story_rockets_test): run headless, the B3F grunts' beats were seen with no password told, the door stayed shut and the play stalled
      const several = B.beats.filter((b) => b.stage && stageIdx(b.stage) === i && b.kind === 'battle').length > 1;
      // [playtest:gymbadge] a Gym won through one of its trainers (Morty's: a trainer spots the player on the way): that trainer's script went on, the
      // leader's never did, and the leader's beat was already seen (the trainer is one of its alt triggers) -- the badge and the TM were not given, so
      // Ecruteak's friend never came and the story stopped. The leader's own post-battle script runs now, headless, when its effects are missing.
      // (falkner-twice) Not when the leader's battle beat is about to run headless below (the beat not seen yet: Violet, a gym trainer beaten on the
      // way to Falkner): that run plays the same post-battle script, and both ran (the beat twice in the effects and the Chronicle's log)
      const boss = st && (st.trainers || []).find((t) => t && t.ai === 'boss');
      if (boss && tObj && boss !== tObj && !several) for (const p of postsOf(i, c.run.starter)) if (p.trig && p.trig.object === boss.object && !beats.some((b) => b.id === p.b.id) && postMissing(S, p)) { runPost(S, p); if (fx) fx.push({ type: 'storyBeat', beat: p.b.id, headless: true }); }
      if (!beats.length || several) { setStageFlags(S, i); return; }
      for (const b of beats) { runBeat(S, b, { pick: c.run.starter, won: (j) => j <= i, run: c.run }); if (fx) fx.push({ type: 'storyBeat', beat: b.id, headless: true }); }
      markPost(S, i);
    } else if (!before && !(S.post || []).includes(stageIds[i])) {
      // the first win, on the world map: each battle beat of the stage played headless with its battle WON (its trainers not beaten yet, so the
      // trainerbattle is fought and its continue script runs -- the flags set first sent it down the "already beaten" branch: the Pewter bug)
      for (const b of B.beats) if (b.stage && stageIdx(b.stage) === i && b.kind === 'battle') runBeat(S, b, { pick: c.run.starter, won: (j) => j <= i, run: c.run /* [story:full-2] the hooks see this run's party */ });
      markPost(S, i);
    } else ensurePost(S, i, c.run.starter);                         // a stage beaten before (a replay): its script only if it never ran
    setStageFlags(S, i);
    for (const ch of B.chapters) if (!S.done.includes(ch.id) && B.done(ch, S)) S.done.push(ch.id);
    const a = B.active(S); S.chapterId = a ? a.id : null; S.chapter = a ? B.chapters.indexOf(a) : B.chapters.length;
    if (a && a.start && !(S.at && inArea(a.area, S.at.map))) S.at = clone(a.start);
  }
  /** (v2 playtest) CONTINUE: a story stage the run has won whose battle beat was never played (a schema-7 Kanto save that beat the Route 22 rival on
   *  v1's world map, where he had no beat) has that beat run headless now, as stageCleared runs it for a stage won on the world map: its ROM effects
   *  in the vars, the beat in `seen` (the Chronicle). The chapter and the place stay as they were. -> the ids of the beats run */
  function catchUp(run) {
    const S = run && run.story && run.story[id], k = run ? run.cleared | 0 : 0, ran = [];
    if (!S || !Array.isArray(S.seen)) return ran;
    for (const b of B.chapters.filter((ch) => !ch.optional).flatMap((ch) => ch.beats || [])) {      // (a side chapter's beat is the player's to walk, as in settle)
      if (b.kind !== 'battle' || !b.stage || b.optional || S.seen.includes(b.id)) continue;
      const si = stageIdx(b.stage);
      if (si < 0 || si >= k) continue;
      runBeat(S, b, { pick: run.starter, won: (j) => j < k, run });
      ran.push(b.id);
    }
    if (ran.length && Array.isArray(S.done)) for (const ch of B.chapters) if (!S.done.includes(ch.id) && B.done(ch, S)) S.done.push(ch.id);
    return ran;
  }
  /** what campaign_screen.js draws for the story scenes (JSON) */
  function view(c, v, api) {
    const S = SOf(c);
    if (c.scene === 'card' && c.card) {
      v.card = { label: api.word('chapterNo', { n: c.card.n }), title: sectionName(c.card.section), t: c.card.t, ready: c.card.t >= CARD_MIN };
    }
    if ((c.scene === 'ow' || c.scene === 'card') && c.ow) {
      cur = { c, S, names: names(c), given: [], replay: !!c.replay };
      v.ow = town.view(c.ow, S);
      if (c.me && Number.isInteger(c.me.gfx)) v.look = { gfx: c.me.gfx, paint: c.me.paint, hair: c.me.hair };
      if (v.ow.choice && v.ow.choice.kind === 'yesno') v.ow.choice.labels = [api.word('yes'), api.word('no')];
      if (v.ow.choice && Array.isArray(v.ow.choice.texts)) {   // [story:parts] dynmultichoice rows; (corner) a row's CLEAR_TO column ("50 COINS" .. "$1,000")
        const rows = v.ow.choice.texts.map((t) => (t > 0 ? rowLabel(t) : { label: '' }));
        v.ow.choice.labels = rows.map((r) => r.label);
        if (rows.some((r) => r.tab)) v.ow.choice.tabs = rows.map((r) => r.tab | 0);
      }
      if (c.ow.boxes) v.ow.boxes = boxView(c);   // (corner) the MONEY / COINS boxes the script shows
      if (v.ow.choice && v.ow.choice.kind === 'starter') { v.ow.choice.labels = v.ow.choice.values.map((sp) => speciesName(sp)); v.ow.monpic = { species: v.ow.choice.values[v.ow.choice.cur], x: 10, y: 3 }; }
      if (c.owMenu) {
        const rows = menuRows(c), M = OW_MENU_BOX;
        v.owMenu = { rows: rows.map((r) => ({ id: r, label: api.word('ow_' + r) })), cursor: c.owMenu.cur, box: M };
        v.hits = rows.map((_, i) => ({ kind: 'owrow', i, x: M.x, y: M.y + i * M.pitch, w: M.w, h: M.pitch }));   // a tap on a row picks it
      }
      if (c.owNote) v.owNote = c.owNote.lines || [c.owNote.text];
      if (c.owFish) v.owFish = fishView(c);                           // (fish)
      if (c.owCredits) v.owCredits = creditsView(c, api);           // [credits]
      if (c.owSlots) v.owSlots = slotsView(c, api);                  // (slots)
      if (c.owRoulette) v.owRoulette = rouletteView(c, api);            // (roulette)
      if (c.owVflip) v.owVflip = vflipView(c, api);                  // (vflip)
      if (c.owSafari) v.owSafari = safariView(c, api);               // (safari)
      if (c.owGear) v.owGear = gearView(c, api);                     // (gear)
      if (c.owDexnav && c.ow && c.ow.map.group === c.owDexnav.map.group && c.ow.map.num === c.owDexnav.map.num) v.owDexnav = { x: c.owDexnav.x * 16, y: c.owDexnav.y * 16, kind: c.owDexnav.kind };   // (dexnav) the hiding cell
      if (c.owWild) { const w = c.owWild; v.owWild = { phase: w.phase, t: w.t, fx: w.fx, species: w.species, level: w.level, line: w.line, lines: api.lines ? api.lines(w.line) : [w.line], ready: w.phase === 'appear' && w.t >= WILD_INTRO.appear }; }   // [ow-wild]
      v.place = sectionName(world.map(c.ow.map.group, c.ow.map.num).regionSection);
      if (engine === 'emer' && OUTDOORS.includes(mapType(c.ow.map))) v.owTint = timeOfDay(api.hour ? api.hour() : 12);   // (daynight) Johto outdoors
      v.replaying = !!c.replay;
    }
    if (c.scene === 'chron' && c.chron) {
      const rows = chronicleRows(rom, ops, B, S, c.chron.tab, names(c), (b) => beatScript(b, S));
      v.chron = { tab: c.chron.tab, tabs: [api.word('chronEvents'), api.word('chronLog')], rows: rows.slice(c.chron.top, c.chron.top + LOG_ROWS), cursor: c.chron.cur - c.chron.top, total: rows.length, top: c.chron.top,
        empty: api.word('chronEmpty'), chapters: B.chapters.map((ch, i) => ({ n: i + 1, title: sectionName(ch.title.section), done: S.done.includes(ch.id), on: ch.id === S.chapterId })) };
    }
    return v;
  }
  return { id, B, town, ops, newGame, press, tick, view, battleDone, stageCleared, catchUp, stageOpen, storyRows, marks, enterNode, settle, freshStory, runBeat, beatScript, trainerStage, stageIdx, repair, postsOf,
    state: SOf, stops: () => stops.slice(), openMenu, fieldMove /* [field] */, owIdle: (c) => !!c.ow && !town.busy(c.ow) && !c.ow.pending && !c.replay && !c.owBattle && !c.owWild && !c.owCredits && !c.owFish && !c.owSafari && !c.owVflip && !c.owRoulette && !c.owGear, FADE_STEPS, canEscape, escape, engine /* [ow-wild] */, wildHeaderAt: (g, n, tod = 1) => (WILD ? wildHeader(rom, WILD, g, n, tod) : null) /* (fish) */, trainerBeaten, trainerSpec, trophyCount /* (trophy) */, trophyOn: !!TRO };
}
