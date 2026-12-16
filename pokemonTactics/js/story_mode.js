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
//   M.stageOpen(c, stageIndex) / M.storyRows(c, nodeId) / M.marks(c) / M.enterNode(c, nodeId, api, fx) / M.view(c) / M.settle(run) / M.state(c)
//
// api (campaign.js): { createRun(species, level, S), toDeploy(stageIndex), toWorld(openMenu), heal(), addMember(species, level), word }.
// Everything in the model is plain JSON (campaign.js clones it on every press). NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module.

import { createTown, newStory, inArea, FADE_STEPS } from './town.js';
import { loadBeats } from './beats.js';
import { flagSet, varRaw } from './script_vm.js';
import { chronicleRows, LOG_ROWS } from './chronicle.js';
import { levelUpMoves } from './units.js';                      // [story:k3] partyMove

const clone = (v) => JSON.parse(JSON.stringify(v));
const addrOf = (p) => (p >= 0x08000000 ? p - 0x08000000 : -1);
export const OW_MENU = Object.freeze(['chronicle', 'party', 'save', 'world', 'title']);
export const CARD_MIN = 30;          // ticks a chapter card stands before A dismisses it (site choice)

export function createStoryMode({ id, rom, ops, world, beatFile, manifest, sectionName = () => '', rivalName = () => '', speciesName = () => '', itemName = () => '', moveName = () => '', textAt = () => '', pack = null }) {
  const B = loadBeats(beatFile);
  const stageIds = manifest.stages.map((s) => s.id);
  const stageIdx = (sid) => stageIds.indexOf(sid);
  const trainerStage = new Map();
  manifest.stages.forEach((s, i) => { for (const t of s.trainers || []) for (const tid of t.rival ? manifest.rivals[t.rival].trainer : [t.id]) if (!trainerStage.has(tid)) trainerStage.set(tid, i); });
  // [story:side] a side stage (manifest stage `side: true`) is fought when a chapter that lists it is open, whatever `cleared` says (campaign.js)
  const sideOpen = (i, S) => !!(manifest.stages[i] && manifest.stages[i].side === true && S && B.chapters.some((ch) => (ch.stages || []).includes(stageIds[i]) && B.open(ch, S)));
  const stageTrainers = (i) => (manifest.stages[i].trainers || []).flatMap((t) => (t.rival ? manifest.rivals[t.rival].trainer : [t.id]));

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
        return '';
      },
      item: (op, item, n) => {
        if (!cur) return op === 'check' ? 0 : 1;
        const S = cur.S; S.items = S.items || {};
        const k = String(item), have = S.items[k] | 0;
        if (op === 'add') { if (!cur.replay) S.items[k] = have + (n | 0); return 1; }
        if (op === 'remove') { if (!cur.replay) { S.items[k] = Math.max(0, have - (n | 0)); if (!S.items[k]) delete S.items[k]; } return 1; }
        if (op === 'check') return have >= (n | 0) ? 1 : 0;
        return 1;                                                   // room in the bag: always
      },
      party: () => (cur && cur.c.run ? cur.c.run.roster.length : 0),
      // [story:k3] checkpartymove (a field move: STRENGTH, the 4-POINTS ISLE EARTHQUAKE): the first of the six deployable members that knows the
      // move at its level, or whose species the ROM lets learn it from a TM / HM the story bag holds (the ROM's TM/HM table); 6 = none
      partyMove: (move) => {
        if (!cur || !cur.c.run || !pack) return 6;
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
    const r = town.runHeadless(ow, S, addr, ctx, { trig, follow: false, battle: (w) => { const i = trainerStage.get(w.tb ? w.tb.trainer : -1); return i === undefined || won(i) ? 'won' : null; } });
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
    const openAt = B.chapters.findIndex((ch) => !ch.optional /* [story:side] a side chapter's stages never hold the main story */ && (ch.stages || []).some((sid) => stageIdx(sid) >= k));
    for (let ci = 0; ci < B.chapters.length; ci++) {
      const ch = B.chapters[ci];
      if (openAt >= 0 && ci > openAt) break;
      if (ch.optional) continue;                                   // [story:parts] a side chapter is never settled: it is the player's to walk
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
  function enterNode(c, nodeId, api, fx, chapterId = null) {
    const S = SOf(c); bind(c, api, fx);
    // [story:parts] a side chapter named by the STORY row: walked from its start; the world map again when its `until` holds (progress)
    const side = chapterId ? B.sides(S).find((ch) => ch.id === chapterId && ch.node === nodeId) : null;
    if (side) {
      S.side = side.id;
      enterAt(c, side.start || beatFile.start, side);
      c.scene = 'ow';
      if (!(S.carded || []).includes(side.id)) card(c, side, 'ow');
      fx.push({ type: 'storyEnter', chapter: side.id, side: true });
      return true;
    }
    S.side = null;
    const a = B.active(S);
    if (!a || !a.walk) return false;
    const at = S.at && inArea(a.area, S.at.map) ? S.at : a.start || S.at || beatFile.start;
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
      if (e.type === 'battle' && e.tb && e.tb.wild) {             // [story:legend] a legendary's battle (special 0x138): a WILD battle of that one Pokemon
        const node = (B.chapterOf(S.side || S.chapterId) || {}).node;
        if (c.replay) { handle(c, town.battleDone(c.ow, S, 'won'), api, fx); continue; }
        if (!c.run || !api.toWild || !node || !api.toWild(node, [{ species: e.tb.wild.species, level: e.tb.wild.level }], legendField(c.ow))) {   // [story:k3] (its own field)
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
        if (!c.run || i < 0 || (i > c.run.cleared && !sideOpen(i, S))) {   // [story:side]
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
      if (e.type === 'heal') api.heal();
      else if (e.type === 'menu') c.owMenu = { cur: 0 };
      else if (e.type === 'chronicle') openChron(c, 'ow');
      else if (e.type === 'audio') fx.push({ type: 'owAudio', kind: e.kind, id: e.id });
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
  /** after each step: a chapter whose ROM condition now holds is done; the next one's card shows (walked here, or on the world map) */
  function progress(c, api, fx) {
    if (c.replay || !c.ow || town.running(c.ow) || c.scene !== 'ow') return;
    const S = SOf(c);
    // [story:parts] a side chapter being walked: back to the world map once its own `until` holds (the main chapter's place is kept)
    if (S.side) {
      const sc = B.chapterOf(S.side);
      // [story:k3] a side chapter left by the ROM's own way out (the ferry home lands off its area): the world map again, not done
      if (sc && !B.done(sc, S) && sc.area && sc.area.length && c.ow.map && !inArea(sc.area, c.ow.map) && !c.ow.pending) { S.side = null; fx.push({ type: 'storyLeave', chapter: sc.id }); if (c.run) { c.ow = null; api.toWorld(false); } return; }
      if (sc && !B.done(sc, S)) return;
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
    if (c.scene !== 'ow' || !c.ow || c.owMenu || c.owNote) return;
    handle(c, town.tick(c.ow, S, held), api, fx);
    if (c.replay && c.ow && !town.running(c.ow) && !c.ow.pending && c.ow.fade.level === 0) replayEnd(c);
  }
  function battleDone(c, result, api, fx) {
    const S = bind(c, api, fx);
    c.owBattle = null; c.scene = 'ow';
    // [story:k3] a wild Pokemon the player took into the roster after the win is CAUGHT for the ROM's script (LATIAS: caught -> LATIOS waits)
    const w = c.ow && c.ow.vm && c.ow.vm.wait, caught = result === 'won' && !!(w && w.wild) && c.caught === w.wild.species; c.caught = null;
    handle(c, town.battleDone(c.ow, S, result, caught), api, fx);
  }
  function stageCleared(c, i, fromOw) {
    const S = SOf(c); if (!S) return;
    bind(c, cur0, []);
    if (fromOw) { setStageFlags(S, i); return; }
    // [story:k3] the boss scene runs BEFORE the stage's trainer flags are set: a leader's trainerbattle (type 1, GIOVANNI's) jumps to its
    // "already beaten" lines when its flag is set, which would skip the continuation that gives the badge (0x827) and moves the story (0x4054)
    for (const b of B.beats) if (b.stage && stageIdx(b.stage) === i && b.kind === 'battle') runBeat(S, b, { pick: c.run.starter, won: (j) => j <= i });
    setStageFlags(S, i);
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
      if (v.ow.choice && Array.isArray(v.ow.choice.texts)) v.ow.choice.labels = v.ow.choice.texts.map((t) => (t > 0 ? textAt(t) : ''));   // [story:parts] dynmultichoice rows
      if (c.owMenu) v.owMenu = { rows: menuRows(c).map((r) => ({ id: r, label: api.word('ow_' + r) })), cursor: c.owMenu.cur };
      if (c.owNote) v.owNote = c.owNote.text;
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
    state: SOf, stops: () => stops.slice(), owIdle: (c) => !!c.ow && !town.running(c.ow) && !c.ow.pending && !c.replay && !c.owBattle, FADE_STEPS };
}
