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
//                                                              (ow-sight) M.stageCleared(c, i, fromOw, fx): won in the overworld through another of the
//                                                              stage's trainers (one who spotted the player), its battle beat runs headless too
//   M.stageOpen(c, stageIndex) / M.storyRows(c, nodeId) / M.marks(c) / M.enterNode(c, nodeId, api, fx) / M.view(c) / M.settle(run) / M.state(c)
//
// api (campaign.js): { createRun(species, level, S), toDeploy(stageIndex), toTrainer(spec) (ow-sight), toWorld(openMenu), heal(), addMember(species, level), word }.
// (ow-sight) encounterMusic(trainerId) -> ROM song id, canFight(trainerId, scriptOffset) -> bool: the zone's trainer reader (campaign_game.js).
// Everything in the model is plain JSON (campaign.js clones it on every press). NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module.

import { createTown, newStory, inArea, FADE_STEPS } from './town.js';
import { loadBeats } from './beats.js';
import { flagSet, varRaw } from './script_vm.js';
import { chronicleRows, LOG_ROWS } from './chronicle.js';
import { decodeText } from '../../pokemonarena/js/charset.js';
import { wildHeader, timeOfDay, tileKind, newWildState, validWild, stepCheck, owField, wildLine } from './wild_ow.js';   // [ow-wild]
import { demoMon, caughtSong } from './catch_demo.js';   // [teach]

const clone = (v) => JSON.parse(JSON.stringify(v));
const addrOf = (p) => (p >= 0x08000000 ? p - 0x08000000 : -1);
export const OW_MENU = Object.freeze(['chronicle', 'party', 'bag', 'save', 'world', 'title']);   // [ow-wild] + BAG (Repel, Escape Rope, medicine in the overworld)
/** [ow-wild] the wild battle's intro on the overworld (frames): the ROM's two grey blinks (battle_transition.c CreateIntroTask(0, 0, 2, 2, 2): to
 *  RGB(11,11,11) and back, 2 steps of 16 a frame, twice = 32), then the transition (site length), then the wild Pokemon with its cry and the ROM line */
export const WILD_INTRO = Object.freeze({ blink: 32, wipe: 44, appear: 30 });
const OUTDOORS = [1, 2, 3, 5, 6];      // IsMapTypeOutdoors (pokefirered overworld.c): TOWN, CITY, ROUTE, UNDERWATER, OCEAN_ROUTE
const UNDERGROUND = 4;
export const CARD_MIN = 30;          // ticks a chapter card stands before A dismisses it (site choice)

/** bufferstdstring's text: the ROM offset its std string table (ops.stdStrings, an engine pointer table) holds for index v, or 0 (no table / out of range). */
export function stdAddr(rom, ops, v) {
  if (!ops || !ops.stdStrings || !(v >= 0 && v < (ops.stdStringCount | 0))) return 0;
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
export function createStoryMode({ id, rom, ops, world, beatFile, manifest, sectionName = () => '', rivalName = () => '', speciesName = () => '', itemName = () => '', bagItem = (it) => it, moveName = () => '', textAt = () => '', nodeOf = () => null, encounterMusic = () => 0, canFight = () => false }) {
  const B = loadBeats(beatFile);
  const stageIds = manifest.stages.map((s) => s.id);
  const stageIdx = (sid) => stageIds.indexOf(sid);
  const trainerStage = new Map();
  // a stage trainer's ROM trainer ids: a FireRed rival meeting (t.rival: its three ids), SoulGold's rival (id 0 with the region's one `rival`: his three
  // ids, one per starter -- story.js rivalFor), else the trainer itself
  const idsOf = (t) => (t.rival ? manifest.rivals[t.rival].trainer : t.id === 0 && manifest.rival ? manifest.rival.trainer : [t.id]);
  manifest.stages.forEach((s, i) => { for (const t of s.trainers || []) for (const tid of idsOf(t)) if (!trainerStage.has(tid)) trainerStage.set(tid, i); });
  // (integrated v1) a stage's `storyTrainers`: ROM trainers whose overworld battle hands off to the stage although its battle map does not field them
  // (Sprout Tower 2F: rules v3 fields Sage 491 alone -- the SEIZE stage -- while the story's alt trigger, object 2, is Sage 222)
  manifest.stages.forEach((s, i) => { for (const tid of s.storyTrainers || []) if (!trainerStage.has(tid)) trainerStage.set(tid, i); });
  const stageTrainers = (i) => (manifest.stages[i].trainers || []).flatMap(idsOf);
  // trainers whose scripted battle has no stage (beat file `noStage`: SoulGold's friend in New Bark): the ROM's script goes on as if won
  const noStage = new Set(beatFile.noStage || []);
  const starters = manifest.starters || null;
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
      givemon: (species, level) => { if (cur && !cur.replay) cur.given.push({ species, level }); return 0; },
      name: (b) => {
        if (b.species) return speciesName(b.species);
        if (b.item) return itemName(b.item);
        if (b.num !== undefined) return String(b.num);
        if ((b.lead || b.nick !== undefined) && cur && cur.c.run) { const m = cur.c.run.roster[b.lead ? 0 : b.nick | 0]; return m ? speciesName(m.species) : ''; }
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
      // a native starter screen (SoulGold's case: ops.natives) -> the site's choice of the region's three starters; the answer sets the vars the ROM's
      // script reads next (ops.starterVars) and gives the Pokemon (script_vm.js resume)
      special: (meaning) => {
        // [teach] the ROM's tutorial battle (FireRed's old man): the demonstration town.js plays -- its Pokemon read from the ROM's own routine
        if (meaning === 'catchDemo') { const mon = demo(); return mon ? { kind: 'demo', species: mon.species, level: mon.level, item: ops.catchDemo.ball, song: mon.song, text: { ...ops.catchDemo.text } } : 0; }
        if (meaning !== 'starter' || !starters || !ops.starterVars) return 0;
        return { kind: 'choice', choice: 'starter', values: starters.species.slice(), def: 0, noB: 1, give: starters.level || 5, sets: [[ops.starterVars.species, 'value'], [ops.starterVars.index, 'index']] };
      },
    },
  });
  const names = (c) => ({ player: (c.me && c.me.name) || cur0.word('playerDefault'), rival: rivalName() });
  let cur0 = { word: (k) => k };
  const SOf = (c) => (c.replay ? c.replay.S : c.run && c.run.story && c.run.story[id] ? c.run.story[id] : c.pre ? c.pre.S : null);
  function bind(c, api, fx) { cur0 = api; cur = { c, S: SOf(c), names: names(c), given: [], replay: !!c.replay, fx }; return cur.S; }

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
    let x = 0, y = 0;
    if ('object' in trig) { const o = ev.objects.find((q) => q.localId === trig.object); if (o) { x = o.x; y = o.y + 1; } }
    else if ('coord' in trig) { const o = ev.coords[trig.coord]; if (o) { x = o.x; y = o.y; } }
    else if ('bg' in trig) { const o = ev.bgs[trig.bg]; if (o) { x = o.x; y = o.y + 1; } }
    else if (ev.warps[0]) { x = ev.warps[0].x; y = ev.warps[0].y; }
    return { map: { ...b.map }, x, y, dir: 'up' };
  }
  const stops = [];                  // commands a headless run met that the VM does not know (the decode test wants none)
  /** a beat run to its end with nothing shown (settle / migration / world-map stage clears): battles answered by `won(stageIndex)` */
  function runBeat(S, b, { pick = null, won = () => true } = {}) {
    let trig = b.trigger;
    if (b.pick && pick !== null && b.pick[String(pick)] !== undefined) trig = { object: b.pick[String(pick)] };
    const addr = beatScript(b, S, trig);
    if (addr <= 0) return { stop: 'noscript' };
    const ow = town.enter(S, beatAt(b, trig), { fadeIn: false });
    const ctx = 'object' in trig ? { talked: trig.object, facing: 2 } : { facing: 2 };
    const answer = (w) => (w.choice === 'starter' ? Math.max(0, w.values.indexOf(pick)) : w.choice === 'yesno' ? 1 : w.def | 0);   // the run's own starter
    const r = town.runHeadless(ow, S, addr, ctx, { trig, follow: false, answer, battle: (w) => { const i = trainerStage.get(w.tb ? w.tb.trainer : -1); return i === undefined || won(i) ? 'won' : null; } });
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
  function setStageFlags(S, i) { for (const t of stageTrainers(i)) flagSet(S, ops.trainerFlag(t), true); }

  /** THE MIGRATION / SKIP: a run with `cleared` stages won and no story state (a save of schema 1-4) -> the story state a player who played to there
   *  would have: every beat before the first stage still to win, in order, run headless; the stages' trainers beaten. Pure (the ROM's scripts). */
  function settle(run) {
    const k = run.cleared | 0, S = freshStory(run.seed || 1);
    let lastAt = null;
    const openAt = B.chapters.findIndex((ch) => (ch.stages || []).some((sid) => stageIdx(sid) >= k));
    for (let ci = 0; ci < B.chapters.length; ci++) {
      const ch = B.chapters[ci];
      if (openAt >= 0 && ci > openAt) break;
      for (const b of ch.beats || []) {
        if (b.optional) continue;
        const si = b.stage ? stageIdx(b.stage) : -1;
        if (ci === openAt && si >= k) break;                       // the first battle still to win: the story stops before it
        const r = runBeat(S, b, { pick: run.starter, won: (i) => i < k });
        if (r && r.at) lastAt = { ch: ch.id, at: r.at };
      }
      if (ci !== openAt && B.done(ch, S) && !S.done.includes(ch.id)) S.done.push(ch.id);
    }
    for (let i = 0; i < k; i++) setStageFlags(S, i);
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
  /** the chapters that may be walked at a world node now (the world map's STORY row) */
  function storyRows(c, nodeId) {
    const S = SOf(c); if (!S) return [];
    const a = B.active(S);
    return a && a.walk && a.node === nodeId ? [a] : [];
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
    const w = (n.center && ws.find((q) => q.destGroup === n.center.group && q.destNum === n.center.num)) || ws[0];
    if (!w || !m.inside(w.x, w.y + 1) || m.collision[(w.y + 1) * m.width + w.x]) return null;
    return { map: mp, x: w.x, y: w.y + 1, dir: 'down' };
  }
  function enterNode(c, nodeId, api, fx, { atNode = false } = {}) {
    const S = SOf(c); bind(c, api, fx);
    const a = B.active(S);
    if (!a || !a.walk) return false;
    // only for a chapter with no start of its own (a chapter's designed start, e.g. Violet's gate with its EXP. SHARE scene, is never bypassed)
    const here = atNode && !a.start && S.at && inArea(a.area, S.at.map) && !(nodeOf(nodeId) || { maps: [] }).maps.some((q) => q[0] === S.at.map.group && q[1] === S.at.map.num) ? nodeSpot(a, nodeId) : null;
    const at = here || (S.at && inArea(a.area, S.at.map) ? S.at : a.start || S.at || beatFile.start);
    enterAt(c, at, a);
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

  /* ---- the events of the overworld ---- */
  function handle(c, evs, api, fx) {
    const S = cur.S;
    for (const e of evs) {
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
        if (!c.run || i < 0 || i > c.run.cleared) {
          const r = town.battleDone(c.ow, S, 'refuse');
          c.owNote = { text: api.word(i < 0 ? 'storyNoStage' : 'storyLater') };
          fx.push({ type: 'storyRefused', stage: i, trainer: e.tb.trainer });
          handle(c, r, api, fx); continue;
        }
        c.owBattle = { stage: i };
        api.toDeploy(i);
        fx.push({ type: 'storyBattle', stage: i, trainer: e.tb.trainer });
        return;
      }
      if (e.type === 'stepped') { if (owStep(c, e, api, fx)) return; continue; }   // [ow-wild]
      if (e.type === 'map') { owMapChanged(c, e); continue; }                    // [ow-wild] the escape warp
      if (e.type === 'heal') api.heal();
      else if (e.type === 'menu') c.owMenu = { cur: 0 };
      else if (e.type === 'chronicle') openChron(c, 'ow');
      else if (e.type === 'audio') fx.push({ type: 'owAudio', kind: e.kind, id: e.id, region: id });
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
    if (!c.ow.player.walk && !c.ow.pending) S.at = { map: { ...c.ow.map }, x: c.ow.player.x, y: c.ow.player.y, dir: c.ow.player.dir };
    for (const ch of B.chapters) if (!S.done.includes(ch.id) && B.done(ch, S)) S.done.push(ch.id);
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
    if (c.run.repel > 0) {
      W.rs = (W.rs | 0) + 1;
      if (W.rs >= 50) { W.rs = 0; c.run.repel--; if (c.run.repel === 0) { const t = api.repelOffText ? api.repelOffText() : ''; if (t) c.owNote = { text: t, lines: api.lines ? api.lines(t) : [t] }; fx.push({ type: 'repelOff', ow: true }); W.prev = e.beh | 0; return false; } }
    }
    const m = world.map(e.map.group, e.map.num), kind = tileKind(engine, m, e.x, e.y);
    const tod = engine === 'emer' ? timeOfDay(api.hour ? api.hour() : 12) : 0;
    const h = wildHeader(rom, WILD, e.map.group, e.map.num, tod);
    const enc = stepCheck(engine, W, h, { kind, beh: e.beh, mode: api.encMode ? api.encMode() : 'rom', repel: c.run.repel | 0, lead: lead(c.run).level });
    if (!enc) return false;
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
  function wildTick(c, api, fx) {
    const w = c.owWild; w.t++;
    if (w.phase === 'blink' && w.t >= WILD_INTRO.blink) { w.phase = 'wipe'; w.t = 0; }
    else if (w.phase === 'wipe' && w.t >= WILD_INTRO.wipe) { w.phase = 'appear'; w.t = 0; fx.push({ type: 'owAudio', kind: 'cry', id: w.species, region: id }); }
  }
  function wildPress(c, action, api, fx) {
    const w = c.owWild;
    if (w.phase !== 'appear' || w.t < WILD_INTRO.appear || !(action === 'a' || action === 'b' || action === 'start')) return;
    const T = c.owWildTab; c.owWild = null; c.owWildTab = null;
    const S = SOf(c);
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
    if (action === 'b' || action === 'select') { const from = K.from; c.chron = null; if (from === 'world') api.toWorld(true); else c.scene = 'ow'; return; }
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

  /* ---- entry points ---- */
  function press(c, action, api, fx) {
    const S = bind(c, api, fx);
    if (c.owWild) { wildPress(c, action, api, fx); return; }          // [ow-wild] the encounter's intro owns the buttons
    if (c.scene === 'card') { if ((action === 'a' || action === 'start' || action === 'b') && c.card.t >= CARD_MIN) { const then = c.card.then; c.card = null; if (then === 'world') api.toWorld(false); else c.scene = 'ow'; } return; }
    if (c.scene === 'chron') { chronPress(c, action, api, fx); return; }
    if (c.owNote) { if (action === 'a' || action === 'b' || action === 'start') c.owNote = null; return; }
    if (c.owMenu) {
      const rows = menuRows(c), ud = action === 'up' ? -1 : action === 'down' ? 1 : 0;
      if (ud) { c.owMenu.cur = (c.owMenu.cur + rows.length + ud) % rows.length; return; }
      if (action === 'b' || action === 'start') { c.owMenu = null; return; }
      if (action !== 'a') return;
      const r = rows[c.owMenu.cur]; c.owMenu = null;
      if (r === 'chronicle') openChron(c, 'ow');
      else if (r === 'party' && c.run) { c.scene = 'party'; c.party = { cur: 0, hold: -1, from: 'ow' }; }
      else if (r === 'bag' && c.run && api.openBag) api.openBag();      // [ow-wild]
      else if (r === 'save' && c.run) { c.owNote = { text: api.word('saved') }; fx.push({ type: 'save' }); }
      else if (r === 'world' && c.run) { S.at = { map: { ...c.ow.map }, x: c.ow.player.x, y: c.ow.player.y, dir: c.ow.player.dir }; c.ow = null; api.toWorld(true); }
      else if (r === 'title') { c.ow = null; c.scene = 'title'; c.cur = 0; if (c.run) c.saved = { run: clone(c.run), battle: null, at: 0 }; c.pre = null; }
      return;
    }
    if (c.replay && action === 'start') { replayEnd(c); return; }
    handle(c, town.press(c.ow, S, action), api, fx);
    if (c.replay && c.ow && !town.running(c.ow)) replayEnd(c);
  }
  const menuRows = (c) => OW_MENU.filter((r) => c.run || r === 'chronicle' || r === 'title');
  function tick(c, held, api, fx) {
    const S = bind(c, api, fx);
    if (c.scene === 'card') { c.card.t++; return; }
    if (c.owWild) { wildTick(c, api, fx); return; }                    // [ow-wild]
    if (c.scene !== 'ow' || !c.ow || c.owMenu || c.owNote) return;
    handle(c, town.tick(c.ow, S, held), api, fx);
    if (c.replay && c.ow && !town.running(c.ow) && !c.ow.pending && c.ow.fade.level === 0) replayEnd(c);
  }
  function battleDone(c, result, api, fx) {
    const S = bind(c, api, fx);
    c.owBattle = null; c.scene = 'ow';
    handle(c, town.battleDone(c.ow, S, result), api, fx);
  }
  function stageCleared(c, i, fromOw, fx = null) {
    const S = SOf(c); if (!S) return;
    bind(c, cur0, []);
    setStageFlags(S, i);
    // won in the overworld: the script that handed it off goes on by itself. (ow-sight) When that was another of the stage's trainers (a gym trainer
    // who spotted the player), the stage's own battle beat (the leader: the badge, the TM) has not run: it runs headless, as for a world-map win
    const beats = B.beats.filter((b) => b.stage && stageIdx(b.stage) === i && b.kind === 'battle' && (!fromOw || (!S.seen.includes(b.id) && (b.requires || []).every((r) => S.seen.includes(r)))));
    if (fromOw && !beats.length) return;
    for (const b of beats) { runBeat(S, b, { pick: c.run.starter, won: (j) => j <= i }); if (fromOw && fx) fx.push({ type: 'storyBeat', beat: b.id, headless: true }); }
    for (const ch of B.chapters) if (!S.done.includes(ch.id) && B.done(ch, S)) S.done.push(ch.id);
    const a = B.active(S); S.chapterId = a ? a.id : null; S.chapter = a ? B.chapters.indexOf(a) : B.chapters.length;
    if (a && a.start && !(S.at && inArea(a.area, S.at.map))) S.at = clone(a.start);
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
      if (v.ow.choice && v.ow.choice.kind === 'starter') { v.ow.choice.labels = v.ow.choice.values.map((sp) => speciesName(sp)); v.ow.monpic = { species: v.ow.choice.values[v.ow.choice.cur], x: 10, y: 3 }; }
      if (c.owMenu) v.owMenu = { rows: menuRows(c).map((r) => ({ id: r, label: api.word('ow_' + r) })), cursor: c.owMenu.cur };
      if (c.owNote) v.owNote = c.owNote.lines || [c.owNote.text];
      if (c.owWild) { const w = c.owWild; v.owWild = { phase: w.phase, t: w.t, fx: w.fx, species: w.species, level: w.level, line: w.line, lines: api.lines ? api.lines(w.line) : [w.line], ready: w.phase === 'appear' && w.t >= WILD_INTRO.appear }; }   // [ow-wild]
      v.place = sectionName(world.map(c.ow.map.group, c.ow.map.num).regionSection);
      v.replaying = !!c.replay;
    }
    if (c.scene === 'chron' && c.chron) {
      const rows = chronicleRows(rom, ops, B, S, c.chron.tab, names(c), (b) => beatScript(b, S));
      v.chron = { tab: c.chron.tab, tabs: [api.word('chronEvents'), api.word('chronLog')], rows: rows.slice(c.chron.top, c.chron.top + LOG_ROWS), cursor: c.chron.cur - c.chron.top, total: rows.length, top: c.chron.top,
        empty: api.word('chronEmpty'), chapters: B.chapters.map((ch, i) => ({ n: i + 1, title: sectionName(ch.title.section), done: S.done.includes(ch.id), on: ch.id === S.chapterId })) };
    }
    return v;
  }
  return { id, B, town, ops, newGame, press, tick, view, battleDone, stageCleared, stageOpen, storyRows, marks, enterNode, settle, freshStory, runBeat, beatScript, trainerStage, stageIdx,
    state: SOf, stops: () => stops.slice(), owIdle: (c) => !!c.ow && !town.busy(c.ow) && !c.ow.pending && !c.replay && !c.owBattle && !c.owWild, FADE_STEPS, canEscape, escape, engine /* [ow-wild] */, trainerBeaten, trainerSpec };
}
